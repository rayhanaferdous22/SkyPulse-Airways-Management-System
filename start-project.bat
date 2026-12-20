@echo off
title SkyPulse Airlines - Project Launcher
echo Starting SkyPulse Backend Server...
start "Backend Server" cmd /k "cd /d C:\laragon\www\air-ticket-system\airline-backend && php artisan serve"

echo Starting SkyPulse Frontend Server...
start "Frontend Server" cmd /k "cd /d C:\laragon\www\air-ticket-system\airline-frontend && npm.cmd run dev"

timeout /t 3 /nobreak > nul
start http://localhost:5173