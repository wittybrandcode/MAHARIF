@echo off
setlocal EnableExtensions EnableDelayedExpansion
chcp 65001 >nul
cd /d "%~dp0\.."

echo ============================================================================
echo   MAHARIF - Step 05: Sync Version and Trigger GitHub Windows Release
echo ============================================================================
echo.

where git >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Git is not installed or not in PATH.
  pause
  exit /b 1
)

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js is required.
  pause
  exit /b 1
)

findstr /c:"REPLACE_WITH_TAURI_SIGNER_PUBKEY" "src-tauri\tauri.conf.json" >nul 2>&1
if not errorlevel 1 (
  echo [WARNING] src-tauri\tauri.conf.json still contains REPLACE_WITH_TAURI_SIGNER_PUBKEY!
  echo           Run 02-generate-signing-key.bat first so auto-updates work properly.
  echo.
  set /p "CONT=Continue anyway? [Y/N]: "
  if /i not "!CONT!"=="Y" exit /b 1
)

set /p "NEXT_VER=Enter release version (example: 1.0.0 or 1.0.1): "
if "%NEXT_VER%"=="" (
  echo [ERROR] Version cannot be empty.
  pause
  exit /b 1
)

:: Strip leading v if user typed v1.0.1
if /i "%NEXT_VER:~0,1%"=="v" set "NEXT_VER=%NEXT_VER:~1%"

echo.
echo [1/4] Synchronizing version to %NEXT_VER% across Web, Tauri, and Cargo...
call npm run version:sync -- %NEXT_VER%
if errorlevel 1 (
  pause
  exit /b 1
)

echo.
echo [2/4] Running TypeScript check and unit tests before releasing...
call npm run lint
if errorlevel 1 (
  echo [ERROR] Lint failed. Release aborted.
  pause
  exit /b 1
)
call npm run test:unit
if errorlevel 1 (
  echo [ERROR] Unit tests failed. Release aborted.
  pause
  exit /b 1
)

echo.
echo [3/4] Creating git commit and tag v%NEXT_VER%...
git add package.json src-tauri/tauri.conf.json src-tauri/Cargo.toml src/domain/welcomeScreenModel.ts
git commit -m "release: v%NEXT_VER%"
git tag "v%NEXT_VER%"
if errorlevel 1 (
  echo [ERROR] Failed to create tag v%NEXT_VER% ^(maybe it already exists?^).
  pause
  exit /b 1
)

echo.
echo [4/4] Pushing main and tag v%NEXT_VER% to GitHub...
git push origin main
git push origin "v%NEXT_VER%"
if errorlevel 1 (
  echo [ERROR] git push failed. Check your GitHub credentials/remote.
  pause
  exit /b 1
)

echo.
echo ============================================================================
echo   Tag v%NEXT_VER% pushed to GitHub!
echo   Open GitHub Actions to watch the signed Windows .exe + latest.json build,
echo   then click "Publish release" on the created Draft Release.
echo ============================================================================
pause
exit /b 0
