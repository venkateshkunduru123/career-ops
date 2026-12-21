@echo off
rem Double-click to start Career Ops UI. It builds on first run, starts the local
rem server and opens your browser. Close this window to stop the app.
cd /d "%~dp0"
if not exist node_modules (
  echo Installing dependencies, this takes a minute the first time...
  call npm install || goto :error
)
call npm run app
goto :eof
:error
echo.
echo Could not install dependencies. Is Node.js 24 or newer installed?
pause
