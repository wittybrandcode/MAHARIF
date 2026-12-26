@echo off
setlocal EnableExtensions EnableDelayedExpansion
chcp 65001 >nul
cd /d "%~dp0\.."

echo ============================================================================
echo   MAHARIF - Step 02: Generate Auto-Update Signing Key (One-Time Setup)
echo ============================================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js is required. Run 01-check-and-setup.bat first.
  pause
  exit /b 1
)

set "KEY_DIR=%USERPROFILE%\.tauri"
set "KEY_PATH=%KEY_DIR%\maharif.key"
set "PUB_PATH=%KEY_DIR%\maharif.key.pub"

if not exist "%KEY_DIR%" mkdir "%KEY_DIR%"

if exist "%KEY_PATH%" (
  echo A signing key already exists at:
  echo   %KEY_PATH%
  echo.
  set /p "OVERWRITE=Do you want to keep the existing key and only sync pubkey into tauri.conf.json? [Y/N]: "
  if /i "!OVERWRITE!"=="Y" goto :sync_pubkey
)

echo Generating Ed25519 signing key pair with Tauri CLI...
echo Choose a strong password and SAVE IT SAFELY!
echo.
call npx --yes @tauri-apps/cli@2 signer generate -w "%KEY_PATH%"
if errorlevel 1 (
  echo.
  echo [ERROR] Key generation failed.
  pause
  exit /b 1
)

:sync_pubkey
if not exist "%PUB_PATH%" (
  echo [ERROR] Public key file not found at %PUB_PATH%
  pause
  exit /b 1
)

echo.
echo Writing public key into src-tauri\tauri.conf.json ...
node -e "const fs=require('fs'); const pub=fs.readFileSync(process.env.PUB_PATH,'utf8').trim(); const p='src-tauri/tauri.conf.json'; const c=JSON.parse(fs.readFileSync(p,'utf8')); c.bundle=c.bundle||{}; c.bundle.createUpdaterArtifacts=true; c.plugins=c.plugins||{}; c.plugins.updater=c.plugins.updater||{}; c.plugins.updater.pubkey=pub; fs.writeFileSync(p, JSON.stringify(c,null,2)+'\n','utf8'); console.log('[OK] Updated src-tauri/tauri.conf.json pubkey and enabled updater artifacts.');"
if errorlevel 1 (
  echo [ERROR] Failed to update src-tauri\tauri.conf.json
  pause
  exit /b 1
)

echo.
echo ============================================================================
echo   DONE! Follow these 2 steps to activate GitHub Auto-Updates:
echo.
echo   1. Commit and push the updated src-tauri\tauri.conf.json to GitHub main.
echo   2. Open GitHub Repo -^> Settings -^> Secrets and variables -^> Actions
echo      and add TWO secrets:
echo        - TAURI_SIGNING_PRIVATE_KEY          = full contents of:
echo          %KEY_PATH%
echo        - TAURI_SIGNING_PRIVATE_KEY_PASSWORD = the password you chose
echo.
echo   NEVER commit or share %KEY_PATH% !
echo ============================================================================
echo.
set /p "OPEN_DIR=Open the .tauri key folder in Explorer now? [Y/N]: "
if /i "%OPEN_DIR%"=="Y" explorer "%KEY_DIR%"

pause
exit /b 0
