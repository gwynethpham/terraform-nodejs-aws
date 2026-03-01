@echo off
cd /d "%~dp0"

echo [1/2] Starting PostgreSQL ^& Redis (docker-compose.dev.yml)...
docker compose -f docker-compose.dev.yml up -d --wait
if errorlevel 1 exit /b 1

echo [2/2] Starting dev servers in new windows...
start "Backend Dev (Port 3001)" cmd /k "cd backend && npm run start:dev"
start "Frontend Dev (Port 3000)" cmd /k "cd frontend && npm run dev"

echo.
echo Backend:  http://localhost:3001/api/docs
echo Frontend: http://localhost:3000
