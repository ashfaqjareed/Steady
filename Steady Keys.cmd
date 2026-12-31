@echo off
title Steady Keys
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is not installed. Open HOW-TO-RELEASE.md, part 8. & pause & exit /b 1)
node scripts\keys.mjs
echo.
pause
