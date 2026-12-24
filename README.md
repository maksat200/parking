# ParkFlow
 
### A simple workspace for running a car park
 
ParkFlow helps you keep track of parking spaces, cars, bookings, entries, exits, payments and reports. All the data lives in PostgreSQL.
 
[Quick start](#quick-start) · [Demo walkthrough](#demo-walkthrough) · [Database](#database-design) · [Technology](#technology)
 
---
 
## Overview
 
With ParkFlow you can see which spaces are free on a live map, book one, keep records of customers and their cars, log payments and download reports as CSV. What you see on screen comes straight from the database, and what you change is saved there. The interface is in Russian.
 
## Quick start
 
### Windows
 
1. Install **Python 3.10 or newer** and **PostgreSQL**. The [PostgreSQL Windows installer](https://www.postgresql.org/download/windows/) gives you both the server and pgAdmin.
2. Unzip the whole archive into a folder.
3. Double-click **start.bat**.
4. The first time, you'll be asked how to connect to PostgreSQL. On your own computer it's usually host `localhost`, port `5432`, user `postgres` and database `parkflow`. The password is the one you chose while installing PostgreSQL.
5. Your browser will open [http://127.0.0.1:8000](http://127.0.0.1:8000). Keep the terminal window open while you use the app.
 
On the first run you'll need an internet connection, because the launcher sets up a Python virtual environment and installs Psycopg. The setup wizard then creates the database (if you don't have it yet) and saves your settings to `config.ini`. Your PostgreSQL account needs permission to create databases and install `btree_gist`.
 
**Don't share `config.ini`:** it contains your password.
 
### If something goes wrong
 
| Problem | What to do |
|---|---|
| Python was not found | Install Python and tick the option that adds it to PATH. |
| Can't connect to PostgreSQL | Make sure the PostgreSQL service is running, then check the host, port and password. |
| The saved password is wrong | Run `.\.venv\Scripts\python.exe setup_db.py` from the project folder. |
| Port 8000 is busy | Close the old ParkFlow terminal, or run `.\.venv\Scripts\python.exe server.py --port 8001 --open`. |
| PyCharm can't find an interpreter | Run the launcher once, then choose `.venv\Scripts\python.exe` as the project interpreter. |
 
### Manual start
 
If you'd rather do it by hand:
 
```powershell
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe setup_db.py
.\.venv\Scripts\python.exe server.py --open
```
 
You can also put a PostgreSQL connection string in `PARKING_DSN`. If it's set, it's used instead of `config.ini`.
 
## Demo walkthrough
 
Here's a quick tour of the whole process, from booking to report.
 
1. On the overview page, click **Новая бронь**.
2. Choose **+ Зарегистрировать автомобиль**, then **+ Зарегистрировать клиента**. Fill in the customer's name and email, the plate number and the car model.
3. Pick a space and a time. To book right away, leave **Начать сейчас** turned on. Click **Создать бронь**.
4. Go to **Бронирования** and click **Въезд**. The car is now parked.
5. Wait a few seconds and click **Оплатить**. You'll see the cost so far. Pick a payment method and click **Учесть оплату**.
6. Click **Выезд**. The space is free again.
7. Look at **Платежи** and **Отчёты** to find the payment and download the CSV.
8. Want to check the double-booking protection? Try booking the same space for an overlapping time with a different car. The app won't let you.
 
You can add zones and spaces under **Места и зоны**. Click any space on the map to see its details or book it.
 
## Architecture
 
![Application architecture](docs/architecture.svg)
 
The idea is straightforward: the browser sends a request to the Python server, the server runs SQL through Psycopg and returns fresh data from PostgreSQL.
 
A new database starts with two zones and 24 spaces. Everything else (customers, cars, bookings and payments) you add through the app.
 
## Database design
 
![Entity relationship diagram](docs/er-diagram.svg)
 
| Table | What's inside |
|---|---|
| `users` | Customer names and emails |
| `vehicles` | Plate numbers, models and owners |
| `zones` | Zone names and hourly rates |
| `spaces` | Space codes, their zones and whether they're available |
| `reservations` | Car, space, time slot, status, rate and entry/exit times |
| `payments` | Booking, amount, time and payment method |
 
The schema uses primary and foreign keys, unique indexes and check constraints. Customers and zones have their own tables, so their details aren't repeated for every car or space. Each booking remembers the hourly rate at the time it was made, and each payment stores the final amount.
 
The full schema is in [database/schema.sql](database/schema.sql). In the diagram, PK means primary key, FK means foreign key and UQ means unique. A booking can have no more than one payment.
 
### No double booking
 
PostgreSQL itself rejects overlapping bookings for the same space or the same car, using `EXCLUDE USING gist` with `btree_gist` and `int8range`. A time slot includes its start but not its end (`[start, end)`), so one booking can begin exactly when another finishes.
 
Partial unique indexes also make sure that two cars can't physically be in one space, and one car can't be in two spaces.
 
### How the cost is calculated
 
Time is stored as Unix seconds. Money is stored in soms as whole tyiyn (1 som = 100 tyiyn). The server counts the time from entry to payment, applies the rate saved with the booking and rounds up to the nearest tyiyn.
 
```text
cost_tyiyn = ceil(elapsed_seconds * hourly_rate_tyiyn / 3600)
```
 
For example, at 180 KGS per hour, 30 minutes costs 90 KGS.
 
Once you pay, the meter stops. The space stays occupied until the car leaves. The payment and the status change are saved together in one transaction. Note that ParkFlow only records payments: it doesn't charge any bank card.
 
### SQL examples
 
[database/queries.sql](database/queries.sql) has ready-to-run queries for free spaces, the booking journal, revenue by zone, current occupancy and customers with more cars than average. Here's revenue by zone:
 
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
 
The app's own queries are in [app/database.py](app/database.py). It uses joins, subqueries, aggregate functions and transactions, plus row locks so that simultaneous changes to spaces and bookings don't collide.
 
## Technology
 
| Technology | What it does here |
|---|---|
| PostgreSQL | Stores the data, enforces the rules and handles transactions |
| Python | Runs the server and the parking logic |
| Psycopg 3 | Connects Python to PostgreSQL |
| `http.server` | Serves the app locally |
| `json` and `csv` | API responses and report export |
| `unittest` | Integration tests |
| HTML, CSS, JavaScript | The interface, forms and parking map |
 
The only thing to install on the Python side is Psycopg. The other modules come with Python.
 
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
 
Create a separate database for testing and put its address in `PARKING_TEST_DSN`. The test account needs permission to create schemas and install `btree_gist`. The tests create their own `test_*` schemas and clean them up afterwards.
 
```powershell
$env:PARKING_TEST_DSN = "host=localhost port=5432 dbname=parkflow_test user=postgres password=YOUR_PASSWORD"
.\.venv\Scripts\python.exe -m unittest discover -v
```
 
If `PARKING_TEST_DSN` isn't set, the integration tests are skipped. They check the full parking cycle, cost calculation, constraints, rollback, back-to-back bookings and simultaneous bookings.
 
To run an automatic demo on your configured database:
 
```powershell
.\.venv\Scripts\python.exe -m scripts.demo
```
 
It creates a separate `demo_*` schema and prints its name. To see the demo data in the app, set `PARKING_SCHEMA` to that name before starting the server.
 
## Scope
 
ParkFlow is an educational project meant to run locally. It has no staff login and isn't connected to any bank.
 
