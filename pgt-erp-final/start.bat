@echo off
title PGT International ERP
echo.
echo  ========================================================
echo   PGT International ERP  -  Starting Up...
echo  ========================================================
echo.

cd /d "%~dp0"

:: ── KILL ANY OLD INSTANCES FIRST ─────────────────────────────
echo  Stopping any old running instances...
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":3001 "') do taskkill /F /PID %%a >nul 2>&1
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":5173 "') do taskkill /F /PID %%a >nul 2>&1
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":5174 "') do taskkill /F /PID %%a >nul 2>&1
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":5175 "') do taskkill /F /PID %%a >nul 2>&1
timeout /t 2 /nobreak >nul
echo  Ports cleared.
echo.

:: ── CHECK NODE ───────────────────────────────────────────────
where node >nul 2>&1
if errorlevel 1 (
  echo  ERROR: Node.js not found!
  echo  Please install Node.js from https://nodejs.org
  pause & exit /b 1
)

:: ── CREATE .ENV IF MISSING ───────────────────────────────────
if not exist "backend\.env" (
  echo  Creating backend\.env file...
  (
    echo DATABASE_URL="postgresql://pgt:pgt@localhost:5432/pgt_erp"
    echo JWT_SECRET="pgt-erp-jwt-secret-2024-change-in-prod"
    echo JWT_REFRESH_SECRET="pgt-erp-refresh-secret-2024-change-in-prod"
    echo PORT=3001
    echo CORS_ORIGIN="http://localhost:5173"
    echo NODE_ENV="development"
  ) > backend\.env
  echo  .env created!
)

:: ── INSTALL BACKEND DEPS ─────────────────────────────────────
if not exist "backend\node_modules" (
  echo  Installing backend dependencies...
  cd backend && npm install && cd ..
)

:: ── INSTALL FRONTEND DEPS ────────────────────────────────────
if not exist "frontend\node_modules" (
  echo  Installing frontend dependencies...
  cd frontend && npm install && cd ..
)

:: ── SETUP DATABASE ───────────────────────────────────────────
echo  Setting up database...
cd backend
node prisma/prepare.js && npx prisma db push --skip-generate 2>nul || (npx prisma generate && node prisma/prepare.js && npx prisma db push)
echo  Seeding default users...
node prisma/seed.js
cd ..

:: ── START BACKEND ────────────────────────────────────────────
echo  Starting backend on http://localhost:3001 ...
start "PGT Backend" cmd /k "cd /d "%~dp0backend" && node server.js"
timeout /t 3 /nobreak >nul

:: ── START FRONTEND ───────────────────────────────────────────
echo  Starting frontend on http://localhost:5173 ...
start "PGT Frontend" cmd /k "cd /d "%~dp0frontend" && npm run dev"
timeout /t 4 /nobreak >nul

:: ── OPEN BROWSER ─────────────────────────────────────────────
start http://localhost:5173

echo.
echo  ========================================================
echo   PGT ERP is RUNNING!
echo   App:      http://localhost:5173
echo   Backend:  http://localhost:3001/health
echo   Sign in with your own account. A new empty database prints a one-time password from the seed.
echo  ========================================================
echo.
pause
