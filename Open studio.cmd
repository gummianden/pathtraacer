@echo off
rem Starts the studio on this computer and opens it in your browser. Close this window to stop it.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "server\serve.ps1"
if errorlevel 1 pause
