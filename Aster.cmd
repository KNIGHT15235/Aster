@echo off
setlocal
cd /d "%~dp0"
set "PATH=%CD%\.aster-tools;%PATH%"
set "NODE_ENV=production"
set "ELECTRON_START_URL="
set "ELECTRON_RUN_AS_NODE="
set "ASTER_DEV_USER_DATA_DIR="
if not exist "node_modules\electron\dist\electron.exe" goto missing
if not exist "dist\index.html" goto missing
start "" "node_modules\electron\dist\electron.exe" .
exit /b 0
:missing
echo Aster is not built. Run Setup-Aster.ps1 first.
pause
exit /b 1
