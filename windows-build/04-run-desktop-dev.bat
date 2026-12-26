@echo off
setlocal EnableExtensions
chcp 65001 >nul
cd /d "%~dp0\.."

echo ============================================================================
echo   MAHARIF - Step 04: Launch Desktop Window in Live Dev Mode
echo ============================================================================
echo.

if exist "%USERPROFILE%\.cargo\bin\cargo.exe" (
  set "PATH=%USERPROFILE%\.cargo\bin;%PATH%"
)

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js not found. Please run 01-check-and-setup.bat first.
  pause
  exit /b 1
)

where cargo >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Rust ^(cargo^) not found. Please run 01-check-and-setup.bat first.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Installing npm dependencies...
  call npm install
  if errorlevel 1 (
    pause
    exit /b 1
  )
)

echo Starting MAHARIF inside native Windows Tauri v2 window...
call npm run tauri:dev
if errorlevel 1 (
  echo.
  echo [ERROR] Desktop dev session exited with an error.
  pause
  exit /b 1
)
exit /b 0
