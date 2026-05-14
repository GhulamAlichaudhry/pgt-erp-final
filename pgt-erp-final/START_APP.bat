@echo off
echo Starting PGT ERP...
echo.
node --version
if %errorlevel% neq 0 goto nonode
echo Node.js found. Starting servers...
echo.
start "PGT Backend" cmd /k "cd /d %~dp0backend && npm install && node server.js"
timeout /t 5 /nobreak
start "PGT Frontend" cmd /k "cd /d %~dp0frontend && npm install && npm run dev"
timeout /t 6 /nobreak
start http://localhost:5173
echo.
echo App is running at http://localhost:5173
echo Close the Backend and Frontend windows to stop.
pause
goto end
:nonode
echo.
echo Node.js is NOT installed.
echo Please download and install it from: https://nodejs.org
echo Choose the LTS version.
echo.
echo After installing Node.js restart your computer then try again.
pause
:end
