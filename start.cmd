@echo off
setlocal
cd /d "%~dp0"
set "WORKBENCH_DATA="
set "PYTHONUTF8=1"
set "PY=python"
if exist ".venv\Scripts\python.exe" set "PY=.venv\Scripts\python.exe"
%PY% -c "import fastapi,uvicorn,httpx,pydantic; assert pydantic.VERSION.startswith('2.')" >nul 2>&1
if errorlevel 1 (
    python -m venv .venv || goto fail
    .venv\Scripts\python.exe -m pip install -r requirements.txt || goto fail
    set "PY=.venv\Scripts\python.exe"
)
if not exist dist\index.html (
    call npm.cmd ci --ignore-scripts || goto fail
    call npm.cmd run build || goto fail
)
%PY% -c "from indexer import initialize,db; initialize(); exit(0 if db().execute('select count(*) from docs').fetchone()[0] else 1)"
if errorlevel 1 (
    %PY% bootstrap.py || goto fail
    %PY% images.py || goto fail
)
echo Open http://127.0.0.1:8787 in your browser. Press Ctrl+C to stop.
%PY% -m uvicorn server:app --host 127.0.0.1 --port 8787
if errorlevel 1 goto fail
exit /b 0
:fail
echo Startup failed. See the error above and README.md.
pause
exit /b 1
