import os, unittest, uuid
import psycopg
from psycopg import sql
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from unittest.mock import patch
from app import database as db


class ParkingTests(unittest.TestCase):
    def setUp(self):
        self.dsn = os.environ.get("PARKING_TEST_DSN")
        if not self.dsn:
            self.skipTest(
                "Укажите PARKING_TEST_DSN для отдельной тестовой базы PostgreSQL"
            )
        self.schema = "test_" + uuid.uuid4().hex
        with psycopg.connect(self.dsn, autocommit=True) as conn:
            conn.execute(
                sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(self.schema))
            )
        self.path = patch.dict(
            os.environ, {"PARKING_DSN": self.dsn, "PARKING_SCHEMA": self.schema}
        )
        self.path.start()
        self.clock = patch.object(db, "now", return_value=2000000000)
        self.clock.start()
        db.init()
        db.perform("user", dict(name="Тест", email="test@example.org"))
        db.perform("vehicle", dict(user_id=1, plate="A001AA", model="Test"))

    def tearDown(self):
        self.clock.stop()
        self.path.stop()
        with psycopg.connect(self.dsn, autocommit=True) as conn:
            conn.execute(
                sql.SQL("DROP SCHEMA {} CASCADE").format(sql.Identifier(self.schema))
            )

    def reserve(self, start=2000000000, end=2000003600):
        db.perform("reserve", dict(vehicle_id=1, space_id=1, starts=start, ends=end))

    def test_lifecycle(self):
        self.reserve()
        db.perform("enter", dict(id=1))
        db.now.return_value = 2000001801
        db.perform("pay", dict(id=1, method="card"))
        s = db.snapshot()
        self.assertEqual(s["reservations"][0]["amount_cents"], 9005)
        self.assertEqual(s["report"][0]["revenue"], 9005)
        with self.assertRaises(ValueError):
            db.perform("pay", dict(id=1, method="cash"))
        db.perform("exit", dict(id=1))
        self.assertEqual(db.snapshot()["reservations"][0]["status"], "completed")

    def test_overlap_and_adjacent(self):
        self.reserve()
        with self.assertRaises(psycopg.errors.ExclusionViolation):
            self.reserve(2000000100, 2000004000)
        self.reserve(2000003600, 2000007200)
        self.assertEqual(len(db.snapshot()["reservations"]), 2)

    def test_cancel_and_expire(self):
        self.reserve()
        db.perform("cancel", dict(id=1))
        self.reserve()
        db.now.return_value = 2000003600
        self.assertEqual(db.snapshot()["reservations"][0]["status"], "expired")

    def test_invalid_transitions_and_rollback(self):
        self.reserve()
        with self.assertRaises(ValueError):
            db.perform("exit", dict(id=1))
        db.perform("enter", dict(id=1))
        with self.assertRaises(ValueError):
            db.perform("pay", dict(id=1, method="bad"))
        self.assertIsNone(db.snapshot()["reservations"][0]["amount_cents"])

    def test_constraints(self):
        with self.assertRaises(psycopg.IntegrityError):
            db.perform("vehicle", dict(user_id=999, plate="X", model="X"))
        with self.assertRaises(psycopg.IntegrityError):
            db.perform("user", dict(name="Другой", email="TEST@example.org"))
        with self.assertRaises(psycopg.IntegrityError):
            db.perform("zone", dict(name="X", rate_cents=0))

    def test_cost(self):
        self.assertEqual(db.cost(3600, 18000), 18000)
        self.assertEqual(db.cost(1, 18000), 5)
        self.assertEqual(db.cost(0, 18000), 0)

    def test_register_with_reservation(self):
        data = dict(
            vehicle_id="new",
            user_id="new",
            name="Новый",
            email="new@example.org",
            plate="B002BB",
            model="Test",
            space_id=1,
            starts=2000000000,
            ends=2000003600,
        )
        db.perform("reserve", data)
        s = db.snapshot()
        self.assertEqual(len(s["users"]), 2)
        self.assertEqual(len(s["vehicles"]), 2)
        self.assertEqual(s["reservations"][0]["vehicle_id"], s["vehicles"][0]["id"])
        data.update(email="other@example.org", plate="C003CC")
        with self.assertRaises(psycopg.IntegrityError):
            db.perform("reserve", data)
        self.assertEqual(len(db.snapshot()["users"]), 2)

    def test_register_vehicle_for_existing_owner(self):
        db.perform(
            "reserve",
            dict(
                vehicle_id="new",
                user_id=1,
                plate="D004DD",
                model="Test",
                space_id=1,
                starts=2000000000,
                ends=2000003600,
            ),
        )
        self.assertEqual(len(db.snapshot()["users"]), 1)
        self.assertEqual(len(db.snapshot()["vehicles"]), 2)

    def test_database_exclusion_constraint(self):
        self.reserve()
        with db.connection(True) as c:
            with self.assertRaises(psycopg.IntegrityError):
                c.execute(
                    "INSERT INTO reservations(vehicle_id,space_id,starts,ends,rate_cents,status) VALUES(1,1,2000000001,2000000100,18000,'reserved')"
                )

    def test_simultaneous_reservations(self):
        db.perform("vehicle", dict(user_id=1, plate="B002BB", model="Test"))
        barrier = Barrier(2)

        def reserve_for(vehicle):
            barrier.wait(timeout=5)
            try:
                db.perform(
                    "reserve",
                    dict(
                        vehicle_id=vehicle,
                        space_id=1,
                        starts=2000000000,
                        ends=2000003600,
                    ),
                )
                return True
            except psycopg.errors.ExclusionViolation:
                return False

        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(reserve_for, [1, 2]))
        self.assertEqual(sum(results), 1)
        self.assertEqual(len(db.snapshot()["reservations"]), 1)


if __name__ == "__main__":
    unittest.main()
