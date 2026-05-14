@echo off
title PGT ERP — Fixing Login Issue
color 0A
echo.
echo  Fixing login issue (installing missing dotenv package)...
echo.
cd backend
call npm install dotenv
echo.
echo  ✅ Fixed! Now run start.bat to launch the app.
echo.
pause
