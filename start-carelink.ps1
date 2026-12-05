# One-click launcher for CareLink (Backend + Frontend)
Write-Host "Starting CareLink Backend (port 5000) and Frontend (port 5173)..." -ForegroundColor Cyan

Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$PSScriptRoot\backend'; npm run dev"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$PSScriptRoot\Frontend'; npm run dev"

Write-Host "CareLink is starting! Open http://localhost:5173 in your browser." -ForegroundColor Green
