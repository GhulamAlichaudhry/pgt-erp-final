@echo off
title PGT International ERP — Setup
color 0A
echo.
echo  ╔═══════════════════════════════════════════════════╗
echo  ║   PGT International ERP — First Time Setup       ║
echo  ║   This will install and start the system          ║
echo  ╚═══════════════════════════════════════════════════╝
echo.

:: Check Node.js
node --version >nul 2>&1
if errorlevel 1 (
    echo  ❌ Node.js is NOT installed!
    echo.
    echo  Please download and install Node.js from:
    echo  https://nodejs.org  (choose the LTS version)
    echo.
    echo  After installing Node.js, run this script again.
    pause
    exit /b 1
)

echo  ✅ Node.js found: 
node --version
echo.

:: Setup Backend
echo  📦 Installing backend dependencies...
cd backend
call npm install
if errorlevel 1 ( echo ❌ Backend install failed & pause & exit /b 1 )

:: Copy .env if not exists
if not exist .env (
    copy .env.example .env
    echo  ✅ Created backend/.env from template
)

:: Setup database
echo.
echo  🗄️  Setting up database...
call npm run db:push
if errorlevel 1 ( echo ❌ Database setup failed & pause & exit /b 1 )

echo.
echo  🌱 Loading initial data...
call npm run db:seed
if errorlevel 1 ( echo ❌ Seeding failed & pause & exit /b 1 )
cd ..

:: Setup Frontend
echo.
echo  🎨 Installing frontend dependencies...
cd frontend
call npm install
if errorlevel 1 ( echo ❌ Frontend install failed & pause & exit /b 1 )
cd ..

echo.
echo  ╔═══════════════════════════════════════════════════╗
echo  ║   ✅  Setup complete!                             ║
echo  ╠═══════════════════════════════════════════════════╣
echo  ║   Run: start.bat to launch the application       ║
echo  ╚═══════════════════════════════════════════════════╝
echo.
pause
