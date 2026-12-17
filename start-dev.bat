@echo off
setlocal
cd /d "%~dp0"
title Drawizz - Development

where node >nul 2>nul
if errorlevel 1 goto no_node

if exist "node_modules" goto run_app

echo Installing dependencies...
call npm install
if errorlevel 1 goto install_failed

:run_app
echo.
echo Starting Drawizz in development mode...
echo The first launch compiles Rust and can take a few minutes.
echo Closing this window also closes the app.
echo.
call npm run tauri:dev
if errorlevel 1 goto run_failed
goto end

:no_node
echo.
echo Node.js was not found. Install Node.js 20+ from https://nodejs.org and try again.
echo.
pause
exit /b 1

:install_failed
echo.
echo npm install failed. Check your internet connection and try again.
echo.
pause
exit /b 1

:run_failed
echo.
echo Drawizz could not start.
echo Make sure Rust (rustup) and the Visual Studio C++ build tools are installed.
echo See README.md for details.
echo.
pause
exit /b 1

:end
endlocal
