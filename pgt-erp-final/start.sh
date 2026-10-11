#!/bin/bash

echo ""
echo "  ╔═══════════════════════════════════════════════════╗"
echo "  ║   PGT International ERP — Starting...            ║"
echo "  ╚═══════════════════════════════════════════════════╝"
echo ""

# Start backend in background
cd backend
npm run dev &
BACKEND_PID=$!
cd ..

sleep 3

# Start frontend in background
cd frontend
npm run dev &
FRONTEND_PID=$!
cd ..

sleep 3

echo ""
echo "  ╔═══════════════════════════════════════════════════════╗"
echo "  ║   🚀 PGT ERP is running!                             ║"
echo "  ╠═══════════════════════════════════════════════════════╣"
echo "  ║   Open: http://localhost:5173                        ║"
echo "  ║   Login: ceo@pgtinternational.com                    ║"
echo "  ║   Password: admin123                                  ║"
echo "  ║                                                       ║"
echo "  ║   Press Ctrl+C to stop                               ║"
echo "  ╚═══════════════════════════════════════════════════════╝"
echo ""

# Open browser (macOS)
if [[ "$OSTYPE" == "darwin"* ]]; then
    open "http://localhost:5173"
fi

# Wait for Ctrl+C
trap "kill $BACKEND_PID $FRONTEND_PID 2>/dev/null; echo 'Stopped.'" EXIT
wait
