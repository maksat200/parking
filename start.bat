@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  where py >nul 2>nul
  if errorlevel 1 (
    python -m venv .venv
  ) else (
    py -3 -m venv .venv
  )
  if errorlevel 1 goto failed
)
".venv\Scripts\python.exe" -c "import psycopg" >nul 2>nul
if errorlevel 1 (
  ".venv\Scripts\python.exe" -m pip install -r requirements.txt
  if errorlevel 1 goto failed
)
if not defined PARKING_DSN if not exist config.ini (
  ".venv\Scripts\python.exe" setup_db.py
  if errorlevel 1 goto failed
)
".venv\Scripts\python.exe" server.py --open
pause
exit /b
:failed
echo Setup failed. Check Python, Internet connection and PostgreSQL.
pause
exit /b 1

