@echo off
rem Windows only shows the GUI. The app and all traffic run on dacn2-client; this window is the SSH link to it.
rem Override the address with: set DACN2_CLIENT=user@address
setlocal
if "%~1"=="open" goto open
if "%DACN2_CLIENT%"=="" set "DACN2_CLIENT=dacn2-client@192.168.145.20"

where ssh >nul 2>nul
if errorlevel 1 (
  echo Chua co OpenSSH Client. Bat trong Settings, muc Optional features.
  pause
  exit /b 1
)

echo Dang noi %DACN2_CLIENT%. Neu duoc hoi mat khau thi nhap mat khau may do.
for /f "tokens=2 delims=@" %%h in ("%DACN2_CLIENT%") do set "CLIENT_IP=%%h"
echo Trinh duyet tu mo http://%CLIENT_IP%:7070 khi san sang. Ctrl+C o cua so nay de ket thuc phien lab.
start "" /min cmd /c ""%~f0" open"
ssh -t -o ServerAliveInterval=15 %DACN2_CLIENT% bash DACN2-Traffic/traffic-app/start-lan.sh
pause
exit /b

:open
rem Waits up to 5 minutes for the GUI to answer on the client.
for /l %%i in (1,1,150) do (
  curl -fs -o nul http://%CLIENT_IP%:7070/ && goto show
  ping -n 3 127.0.0.1 >nul
)
exit /b 1
:show
start "" http://%CLIENT_IP%:7070
