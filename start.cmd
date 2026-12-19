@echo off
setlocal
cd /d "%~dp0"
if not exist "backend\.venv\Scripts\python.exe" (
  uv sync --project backend --frozen
  if errorlevel 1 goto :failed
)
if not exist "dist\index.html" (
  if not exist "node_modules" call npm.cmd ci
  if errorlevel 1 goto :failed
  call npm.cmd run build
  if errorlevel 1 goto :failed
)
echo http://127.0.0.1:8000/
"backend\.venv\Scripts\python.exe" -m uvicorn main:app --app-dir backend --host 127.0.0.1 --port 8000
if not errorlevel 1 exit /b 0
:failed
pause
exit /b 1
