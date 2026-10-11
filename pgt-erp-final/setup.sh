#!/bin/bash
set -e

echo ""
echo "  ╔═══════════════════════════════════════════════════╗"
echo "  ║   PGT International ERP — First Time Setup       ║"
echo "  ╚═══════════════════════════════════════════════════╝"
echo ""

# Check Node.js
if ! command -v node &> /dev/null; then
    echo "  ❌ Node.js is not installed!"
    echo "  Install from: https://nodejs.org (LTS version)"
    exit 1
fi
echo "  ✅ Node.js: $(node --version)"

# Backend setup
echo ""
echo "  📦 Installing backend dependencies..."
cd backend
npm install

if [ ! -f .env ]; then
    cp .env.example .env
    echo "  ✅ Created backend/.env from template"
fi

# Prisma schema requires PostgreSQL — fail early with a clear message
if ! grep -qE '^DATABASE_URL=.*(postgresql|postgres)://' .env 2>/dev/null; then
    echo "  ❌ DATABASE_URL in backend/.env must be a PostgreSQL URL"
    echo "     Example: postgresql://pgt:pgt@localhost:5432/pgt_erp"
    echo "     (Schema provider is postgresql — SQLite file: URLs will not work)"
    exit 1
fi

echo ""
echo "  🗄️  Setting up database..."
npm run db:push

echo ""
echo "  🌱 Loading initial data..."
npm run db:seed
cd ..

# Frontend setup
echo ""
echo "  🎨 Installing frontend dependencies..."
cd frontend
npm install
cd ..

echo ""
echo "  ╔═══════════════════════════════════════════════════╗"
echo "  ║   ✅  Setup complete!                             ║"
echo "  ║   Run: ./start.sh to launch the application      ║"
echo "  ╚═══════════════════════════════════════════════════╝"
echo ""
