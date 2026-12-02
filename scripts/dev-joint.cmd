@echo off
setlocal
cd /d "%~dp0.."
node scripts\dev-joint.mjs %*
if errorlevel 1 pause
endlocal
