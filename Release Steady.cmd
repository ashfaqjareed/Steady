@echo off
title Release Steady
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is not installed. Open HOW-TO-RELEASE.md, part 7. & pause & exit /b 1)
node scripts\release.mjs
echo.
pause
