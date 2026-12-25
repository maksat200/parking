import os, time, uuid
import psycopg
from psycopg import sql
from app import database as db

dsn = db.connection_info()
schema = "demo_" + uuid.uuid4().hex[:12]
with psycopg.connect(dsn, autocommit=True) as conn:
    conn.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(schema)))
os.environ["PARKING_SCHEMA"] = schema
db.init()
db.perform("user", dict(name="Анна Смирнова", email="anna@example.org"))
db.perform("vehicle", dict(user_id=1, plate="А123ВС77", model="Toyota Corolla"))
t = db.now()
db.perform("reserve", dict(vehicle_id=1, space_id=1, starts=t, ends=t + 3600))
db.perform("enter", dict(id=1))
print("Клиент, автомобиль, бронь и въезд зарегистрированы. Ожидание 3 секунды.")
time.sleep(3)
db.perform("pay", dict(id=1, method="card"))
db.perform("exit", dict(id=1))
s = db.snapshot()
print(
    "Выезд:",
    s["reservations"][0]["status"],
    "Оплата:",
    s["reservations"][0]["amount_cents"] / 100,
    "сом.",
)
print("Отчёт:", s["report"])
print("Для просмотра в интерфейсе задайте PARKING_SCHEMA=" + schema)
