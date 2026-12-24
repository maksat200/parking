Проверки
Тесты требуют отдельной тестовой базы PostgreSQL. Они создают и удаляют только собственные схемы test_*.

$env:PARKING_TEST_DSN = "host=localhost port=5432 dbname=parkflow_test user=postgres password=ваш_пароль"
.\.venv\Scripts\python.exe -m unittest discover -v
Создайте parkflow_test заранее в pgAdmin. Пользователь тестов должен иметь право создавать схемы и устанавливать btree_gist. Без PARKING_TEST_DSN интеграционные тесты пропускаются.

Файлы
server.py — HTTP-сервер и CSV.
database.py — запросы, транзакции и бизнес-процессы.
schema.sql — таблицы, ключи, индексы и ограничения PostgreSQL.
static/ — интерфейс.
setup_db.py, start.bat, requirements.txt — настройка и запуск.
test_parking.py, demo.py — проверки и демонстрация.
