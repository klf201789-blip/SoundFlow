@echo off
cd /d "%~dp0"
set ELECTRON_RUN_AS_NODE=
set PATH=C:\Program Files\nodejs;%PATH%
if not exist "dist\index.html" call npm.cmd run build
if not exist "dist-electron\main.cjs" call npm.cmd run build:electron
start "" "node_modules\electron\dist\electron.exe" .
