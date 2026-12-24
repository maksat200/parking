import configparser
import os
import re
import time
from contextlib import contextmanager
from pathlib import Path

import psycopg
from psycopg import sql
from psycopg.conninfo import make_conninfo
from psycopg.rows import dict_row

ROOT = Path(__file__).resolve().parent.parent


def connection_info():
    if os.environ.get("PARKING_DSN"):
        return os.environ["PARKING_DSN"]
    config = configparser.ConfigParser(interpolation=None)
    config.read(ROOT / "config.ini", encoding="utf-8")
    if "postgres" not in config:
        raise RuntimeError(
            "Настройте PostgreSQL: запустите setup_db.py или задайте PARKING_DSN."
        )
    return make_conninfo(**dict(config["postgres"]))


@contextmanager
def connection(write=False):

    with psycopg.connect(
        connection_info(), row_factory=dict_row, connect_timeout=5
    ) as db:
        schema = os.environ.get("PARKING_SCHEMA")
        if schema:
            db.execute(
                sql.SQL("SET LOCAL search_path TO {}, public").format(
                    sql.Identifier(schema)
                )
            )
        yield db


def init():
    with connection(True) as db:
        db.execute("SELECT pg_advisory_xact_lock(70420311)")
        db.execute(
            (ROOT / "database" / "schema.sql").read_text(encoding="utf-8-sig"),
            prepare=False,
        )
        if not db.execute("SELECT 1 FROM zones LIMIT 1").fetchone():
            for name, rate, prefix in [("Центр", 18000, "A"), ("Север", 12000, "B")]:
                zid = db.execute(
                    "INSERT INTO zones(name,rate_cents) VALUES(%s,%s) RETURNING id",
                    (name, rate),
                ).fetchone()["id"]
                with db.cursor() as cur:
                    cur.executemany(
                        "INSERT INTO spaces(zone_id,code) VALUES(%s,%s)",
                        [(zid, f"{prefix}{i:02}") for i in range(1, 13)],
                    )


def now():
    return int(time.time())


def cost(seconds, rate):
    return (max(0, seconds) * rate + 3599) // 3600


def expire(db, t):
    db.execute(
        "UPDATE reservations SET status='expired' WHERE status='reserved' AND ends<=%s",
        (t,),
    )


def snapshot():
    with connection(True) as db:
        t = now()
        expire(db, t)

        def rows(sql, args=None):
            return db.execute(sql, args).fetchall()

        return dict(
            time=t,
            users=rows("SELECT * FROM users ORDER BY id DESC"),
            vehicles=rows(
                "SELECT v.*,u.name owner FROM vehicles v JOIN users u ON u.id=v.user_id ORDER BY v.id DESC"
            ),
            zones=rows("SELECT * FROM zones ORDER BY id"),
            spaces=rows(
                """SELECT s.*,z.name zone,z.rate_cents,
          (SELECT r.id FROM reservations r WHERE r.space_id=s.id AND r.status IN('active','paid') LIMIT 1) occupied,
          (SELECT r.id FROM reservations r WHERE r.space_id=s.id AND r.status='reserved' AND r.starts<=%s AND r.ends>%s LIMIT 1) held
          FROM spaces s JOIN zones z ON z.id=s.zone_id ORDER BY s.code""",
                (t, t),
            ),
            reservations=rows("""SELECT r.*,s.code,z.name zone,v.plate,u.name owner,p.amount_cents,p.paid_at,p.method
          FROM reservations r JOIN spaces s ON s.id=r.space_id JOIN zones z ON z.id=s.zone_id
          JOIN vehicles v ON v.id=r.vehicle_id JOIN users u ON u.id=v.user_id LEFT JOIN payments p ON p.reservation_id=r.id ORDER BY r.id DESC"""),
            report=rows("""SELECT z.name zone,COUNT(p.id) payments,COALESCE(SUM(p.amount_cents),0)::bigint revenue
          FROM zones z LEFT JOIN spaces s ON s.zone_id=z.id LEFT JOIN reservations r ON r.space_id=s.id
          LEFT JOIN payments p ON p.reservation_id=r.id GROUP BY z.id,z.name ORDER BY z.id"""),
        )


def perform(action, d):
    with connection(True) as db:
        t = now()
        expire(db, t)

        def val(k):
            x = str(d.get(k, "")).strip()
            if not x:
                raise ValueError("Заполните поле: " + k)
            return x

        def num(k):
            try:
                return int(d[k])
            except (ValueError, KeyError, TypeError):
                raise ValueError("Некорректное число: " + k)

        def one(sql, args):
            r = db.execute(sql, args).fetchone()
            if not r:
                raise ValueError("Запись не найдена")
            return r

        def create_user():
            email = val("email").lower()
            if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
                raise ValueError("Некорректный email")
            return db.execute(
                "INSERT INTO users(name,email,created_at) VALUES(%s,%s,%s) RETURNING id",
                (val("name"), email, t),
            ).fetchone()["id"]

        def create_vehicle(uid):
            plate = re.sub(r"\s+", "", val("plate")).upper()
            return db.execute(
                "INSERT INTO vehicles(user_id,plate,model) VALUES(%s,%s,%s) RETURNING id",
                (uid, plate, val("model")),
            ).fetchone()["id"]

        if action == "user":
            create_user()
        elif action == "vehicle":
            create_vehicle(num("user_id"))
        elif action == "zone":
            db.execute(
                "INSERT INTO zones(name,rate_cents) VALUES(%s,%s)",
                (val("name"), num("rate_cents")),
            )
        elif action == "space":
            db.execute(
                "INSERT INTO spaces(zone_id,code) VALUES(%s,%s)",
                (num("zone_id"), val("code").upper()),
            )
        elif action == "toggle":
            sid = num("id")
            s = one("SELECT * FROM spaces WHERE id=%s FOR UPDATE", (sid,))
            if (
                s["enabled"]
                and db.execute(
                    "SELECT 1 FROM reservations WHERE space_id=%s AND status IN('reserved','active','paid')",
                    (sid,),
                ).fetchone()
            ):
                raise ValueError("Сначала завершите или отмените бронирования")
            db.execute("UPDATE spaces SET enabled=1-enabled WHERE id=%s", (sid,))
        elif action == "reserve":
            sid = num("space_id")
            start = num("starts")
            end = num("ends")
            if d.get("vehicle_id") == "new":
                uid = create_user() if d.get("user_id") == "new" else num("user_id")
                vid = create_vehicle(uid)
            else:
                vid = num("vehicle_id")
            if start < t - 60 or end <= start or end - start > 30 * 86400:
                raise ValueError("Проверьте время бронирования (до 30 дней)")
            start = max(start, t)
            s = one(
                "SELECT s.enabled,z.rate_cents FROM spaces s JOIN zones z ON z.id=s.zone_id WHERE s.id=%s FOR UPDATE OF s",
                (sid,),
            )
            if not s["enabled"]:
                raise ValueError("Место отключено")
            if db.execute(
                "SELECT 1 FROM reservations WHERE space_id=%s AND status IN('active','paid') AND ends<=%s",
                (sid, t),
            ).fetchone():
                raise ValueError("Место занято сверх запланированного времени")
            db.execute(
                "INSERT INTO reservations(vehicle_id,space_id,starts,ends,rate_cents,status) VALUES(%s,%s,%s,%s,%s,'reserved')",
                (vid, sid, start, end, s["rate_cents"]),
            )
        elif action in ("cancel", "enter", "pay", "exit"):
            rid = num("id")
            r = one("SELECT * FROM reservations WHERE id=%s FOR UPDATE", (rid,))
            t = now()
            if action == "cancel":
                if r["status"] != "reserved":
                    raise ValueError("Отменить можно только бронь")
                db.execute(
                    "UPDATE reservations SET status='cancelled' WHERE id=%s", (rid,)
                )
            elif action == "enter":
                if r["status"] != "reserved" or not r["starts"] <= t < r["ends"]:
                    raise ValueError("Въезд доступен в период бронирования")
                if db.execute(
                    "SELECT 1 FROM reservations WHERE status IN('active','paid') AND (space_id=%s OR vehicle_id=%s)",
                    (r["space_id"], r["vehicle_id"]),
                ).fetchone():
                    raise ValueError("Место или автомобиль уже заняты")
                db.execute(
                    "UPDATE reservations SET status='active',entered=%s WHERE id=%s",
                    (t, rid),
                )
            elif action == "pay":
                if r["status"] != "active":
                    raise ValueError("Оплата доступна после въезда")
                method = val("method")
                if method not in ("cash", "card"):
                    raise ValueError("Неизвестный способ оплаты")
                amount = cost(t - r["entered"], r["rate_cents"])
                db.execute(
                    "INSERT INTO payments(reservation_id,amount_cents,paid_at,method) VALUES(%s,%s,%s,%s)",
                    (rid, amount, t, method),
                )
                db.execute("UPDATE reservations SET status='paid' WHERE id=%s", (rid,))
            else:
                if r["status"] != "paid":
                    raise ValueError("Для выезда сначала оплатите стоянку")
                db.execute(
                    "UPDATE reservations SET status='completed',exited=%s WHERE id=%s",
                    (max(t, r["entered"]), rid),
                )
        else:
            raise ValueError("Неизвестная операция")
