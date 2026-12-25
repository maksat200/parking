<div align="center">

# ParkFlow

### Parking management workspace

A PostgreSQL-backed application for managing parking spaces, vehicles, reservations, entry, exit, payments and reports.

[Quick start](#quick-start) · [Demo walkthrough](#demo-walkthrough) · [Database](#database-design) · [Technology](#technology)

</div>

---

## Overview

ParkFlow provides a live parking map, a reservation workflow, customer and vehicle records, payment accounting and CSV reports. Every operation reads from or writes to PostgreSQL. The interface is in Russian.

## Quick start

### Windows

1. Install **Python 3.10 or newer** and **PostgreSQL**. The [PostgreSQL Windows installer](https://www.postgresql.org/download/windows/) includes the server and pgAdmin.
2. Extract the entire ZIP into a folder.
3. Double-click **start.bat**.
4. On the first run, enter your PostgreSQL connection details. For a local installation, the defaults are usually `localhost`, port `5432`, user `postgres` and database `parkflow`. Enter the password chosen during PostgreSQL installation.
5. The browser opens at [http://127.0.0.1:8000](http://127.0.0.1:8000). Keep the terminal open while using the app.

The launcher creates a Python virtual environment and installs Psycopg. Internet access is needed for that first installation. The setup wizard creates the database if it does not exist and saves the connection in `config.ini`. The PostgreSQL account needs permission to create the database and install `btree_gist`. Keep the configuration file private because it contains the password.

### If something goes wrong

| Problem | What to do |
|---|---|
| Python was not found | Install Python and enable the option to add it to PATH. |
| PostgreSQL connection failed | Check that the PostgreSQL service is running and verify the host, port and password. |
| Incorrect saved password | Run `.\.venv\Scripts\python.exe setup_db.py` from the project folder. |
| Port 8000 is in use | Close the previous ParkFlow terminal or run `.\.venv\Scripts\python.exe server.py --port 8001 --open`. |
| PyCharm has no interpreter | Run the launcher first, then select `.venv\Scripts\python.exe` as the project interpreter. |

### Manual start

```powershell
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe setup_db.py
.\.venv\Scripts\python.exe server.py --open
```

Alternatively, set `PARKING_DSN` to a PostgreSQL connection string. This takes priority over `config.ini`.

## Demo walkthrough

1. Select **Новая бронь** on the overview page.
2. Choose **+ Зарегистрировать автомобиль**, then **+ Зарегистрировать клиента**. Enter the customer's name and email, the plate and vehicle model.
3. Choose a parking space and the time period. Leave **Начать сейчас** enabled for an immediate reservation. Select **Создать бронь**.
4. Open **Бронирования** and select **Въезд**.
5. Wait a few seconds and select **Оплатить**. The dialog shows the running cost. Choose a payment method and select **Учесть оплату**.
6. Select **Выезд**. The space becomes available again.
7. Open **Платежи** and **Отчёты** to review the payment and download CSV.
8. To demonstrate the overlap constraint, try to reserve the same space for an overlapping period using a different vehicle.

Create zones and spaces under **Места и зоны**. Select a space on the map to view its details or start a reservation.

## Architecture

![Application architecture](docs/architecture.svg)

The browser sends requests to the Python HTTP server. The application executes SQL through Psycopg and returns current PostgreSQL data. The initial database contains two zones and 24 spaces. Customers, vehicles, reservations and payments are created through the application.

## Database design

![Entity relationship diagram](docs/er-diagram.svg)

| Table | Contents |
|---|---|
| `users` | Customer names and email addresses |
| `vehicles` | License plates, models and references to owners |
| `zones` | Zone names and hourly rates |
| `spaces` | Space codes, zone references and availability flags |
| `reservations` | Vehicle and space references, time intervals, status, rate and entry/exit timestamps |
| `payments` | Reservation reference, amount, timestamp and payment method |

The schema uses primary keys, foreign keys, unique indexes and check constraints. Customer and zone data are stored separately to avoid repeating them in vehicle and space records. Reservations preserve the hourly rate at booking time. Payments preserve the final amount.

The complete DDL is in [database/schema.sql](database/schema.sql). The diagram uses PK for primary keys, FK for foreign keys and UQ for uniqueness. A reservation has at most one payment.

### Time conflicts

PostgreSQL uses `EXCLUDE USING gist` with `btree_gist` and `int8range` to reject overlapping reservations for the same space or vehicle. Intervals use the form `[start, end)`, so adjacent reservations are allowed. Partial unique indexes prevent two vehicles from physically occupying the same space and prevent one vehicle from occupying two spaces.

### Cost and payments

Time is stored as Unix seconds and money as integer tyiyn (1/100 of a Kyrgyz som). The server calculates the actual cost from entry to payment, using the rate saved on the reservation. The result is rounded up to the nearest tyiyn.

```text
cost_tyiyn = ceil(elapsed_seconds * hourly_rate_tyiyn / 3600)
```

At 180 som per hour, 30 minutes cost 90 som. Payment stops the cost clock. The space remains occupied until exit. Payment and status changes are committed together in a PostgreSQL transaction. A payment is an accounting record and does not charge a bank card.

### SQL examples

[database/queries.sql](database/queries.sql) contains executable PostgreSQL queries for available spaces, the reservation journal, revenue by zone, current occupancy and customers with above-average vehicle counts.

```sql
SELECT z.name,
       COUNT(p.id) AS payments,
       COALESCE(SUM(p.amount_cents), 0) AS revenue_cents
FROM zones z
LEFT JOIN spaces s ON s.zone_id = z.id
LEFT JOIN reservations r ON r.space_id = s.id
LEFT JOIN payments p ON p.reservation_id = r.id
GROUP BY z.id, z.name
ORDER BY revenue_cents DESC;
```

The application uses joins, subqueries, aggregate functions and transactions in [app/database.py](app/database.py). Row locks coordinate changes to spaces and reservations.

## Technology

| Technology | Purpose |
|---|---|
| PostgreSQL | Relational storage, constraints, range exclusions and transactions |
| Python | HTTP server and parking workflows |
| Psycopg 3 | PostgreSQL driver |
| `http.server` | Local HTTP server |
| `json` and `csv` | API responses and report export |
| `unittest` | Integration tests |
| HTML, CSS, JavaScript | Responsive interface, forms and parking map |

Psycopg is the only external Python dependency. The other Python modules are included with Python.

## Project layout

```text
ParkFlow/
  start.bat
  server.py
  setup_db.py
  requirements.txt
  app/
    database.py
    static/
      index.html
      style.css
      app.js
  database/
    schema.sql
    queries.sql
  docs/
    architecture.svg
    er-diagram.svg
  scripts/
    demo.py
  tests/
    test_parking.py
```

## Tests

Create a separate PostgreSQL database for testing and set `PARKING_TEST_DSN`. The test account needs permission to create schemas and install `btree_gist`. Tests create and remove their own `test_*` schemas.

```powershell
$env:PARKING_TEST_DSN = "host=localhost port=5432 dbname=parkflow_test user=postgres password=YOUR_PASSWORD"
.\.venv\Scripts\python.exe -m unittest discover -v
```

Without `PARKING_TEST_DSN`, integration tests are skipped. They cover the full lifecycle, cost calculation, constraints, rollback, adjacent intervals and simultaneous reservations.

To run an automatic demonstration against the configured database:

```powershell
.\.venv\Scripts\python.exe -m scripts.demo
```

The demonstration creates a separate `demo_*` schema and prints its name. Set `PARKING_SCHEMA` to that name before starting the server to view the demonstration data.

## Scope

ParkFlow is intended for a local educational presentation. Staff authentication and live bank integration are outside the project scope.
