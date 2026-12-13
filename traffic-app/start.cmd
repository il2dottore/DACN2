@echo off
setlocal
cd /d "%~dp0"
rem Address of the lab VM. Override with: set DACN2_VM=user@address
if "%DACN2_VM%"=="" set "DACN2_VM=dacn2-target@100.109.115.56"

where node >nul 2>nul
if errorlevel 1 (
  echo Chua co Node.js 22 tro len. Cai bang lenh: winget install OpenJS.NodeJS.LTS
  pause
  exit /b 1
)
if not exist "node_modules\playwright-core\package.json" call npm ci --no-audit --no-fund
if not exist "node_modules\playwright-core\package.json" (
  echo Khong cai duoc playwright-core.
  pause
  exit /b 1
)

rem This window holds the SSH tunnel and the lab session: type the VM password there, Ctrl+C there ends the session.
start "DACN2 - may lab" cmd /k ssh -t -o ServerAliveInterval=15 -L 18447:127.0.0.1:18447 -L 5173:127.0.0.1:5173 -L 3300:127.0.0.1:3300 %DACN2_VM% bash DACN2/scripts/defense-lab.sh host
node server.cjs
pause
