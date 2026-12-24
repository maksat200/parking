import configparser
from getpass import getpass
from pathlib import Path
import psycopg
from psycopg import sql

root = Path(__file__).resolve().parent
host = input("Адрес PostgreSQL [localhost]: ").strip() or "localhost"
port = input("Порт [5432]: ").strip() or "5432"
user = input("Пользователь [postgres]: ").strip() or "postgres"
password = getpass("Пароль PostgreSQL: ")
name = input("Имя базы [parkflow]: ").strip() or "parkflow"
params = dict(host=host, port=port, user=user, password=password)
try:
    with psycopg.connect(
        dbname="postgres", autocommit=True, connect_timeout=5, **params
    ) as conn:
        if not conn.execute(
            "SELECT 1 FROM pg_database WHERE datname=%s", (name,)
        ).fetchone():
            conn.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(name)))
    with psycopg.connect(dbname=name, connect_timeout=5, **params) as conn:
        conn.execute("SELECT 1")
except psycopg.Error as e:
    print(
        "Подключение не выполнено. Проверьте сервер, пароль и права на создание базы."
    )
    print(e)
    raise SystemExit(1)
config = configparser.ConfigParser(interpolation=None)
config["postgres"] = {**params, "dbname": name}
with (root / "config.ini").open("w", encoding="utf-8") as f:
    config.write(f)
print("Настройки сохранены в config.ini. Запустите server.py.")
