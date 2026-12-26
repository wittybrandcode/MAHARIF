@echo off
setlocal EnableExtensions EnableDelayedExpansion
chcp 65001 >nul
cd /d "%~dp0\.."

echo ============================================================================
echo   MAHARIF - Step 03: Full Build to Windows Installer (.exe)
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
  echo [1/4] Installing npm dependencies...
  call npm install
  if errorlevel 1 (
    echo [ERROR] npm install failed.
    pause
    exit /b 1
  )
) else (
  echo [1/4] node_modules already present.
)

where rustup >nul 2>&1
if not errorlevel 1 (
  echo.
  echo Checking Rust toolchain updates ^(rustup update stable^)...
  call rustup update stable
)

echo.
echo [2/4] Running TypeScript check ^(npm run lint^)...
call npm run lint
if errorlevel 1 (
  echo [ERROR] TypeScript lint failed. Aborting build.
  pause
  exit /b 1
)

echo.
echo [3/4] Checking updater signing configuration...
set "EXTRA_TAURI_ARGS="
set "KEY_PATH=%USERPROFILE%\.tauri\maharif.key"
findstr /c:"REPLACE_WITH_TAURI_SIGNER_PUBKEY" "src-tauri\tauri.conf.json" >nul 2>&1
if not errorlevel 1 (
  echo [INFO] No updater pubkey configured yet.
  echo        Building local Windows NSIS .exe installer without updater signature.
  echo        ^(Run 02-generate-signing-key.bat later when ready for auto-updates.^)
  set "EXTRA_TAURI_ARGS=--config windows-build/tauri.local-unsigned.json"
) else (
  if exist "%KEY_PATH%" (
    echo [INFO] Found signing key at %KEY_PATH%
    set /p "USE_SIGN=Sign updater artifacts during this local build? [Y/N, default N]: "
    if /i "!USE_SIGN!"=="Y" (
      set "TAURI_SIGNING_PRIVATE_KEY_PATH=%KEY_PATH%"
      set /p "TAURI_SIGNING_PRIVATE_KEY_PASSWORD=Enter signing key password (leave blank if none): "
    ) else (
      set "EXTRA_TAURI_ARGS=--config windows-build/tauri.local-unsigned.json"
    )
  ) else (
    echo [INFO] Local signing key not found; building standard local .exe installer.
    set "EXTRA_TAURI_ARGS=--config windows-build/tauri.local-unsigned.json"
  )
)

echo.
echo [4/4] Building Frontend + Tauri v2 Windows NSIS Installer ^(.exe^)...
echo       First Rust compilation can take 5-10 minutes. Subsequent builds are fast.
echo.
call npx --yes @tauri-apps/cli@2 build --bundles nsis %EXTRA_TAURI_ARGS%
if errorlevel 1 (
  echo.
  echo [ERROR] Tauri Windows build failed. Review the error log above.
  pause
  exit /b 1
)

set "NSIS_DIR=src-tauri\target\release\bundle\nsis"
set "OUT_DIR=release-output"
if not exist "%OUT_DIR%" mkdir "%OUT_DIR%"

set "COPIED=0"
for %%f in ("%NSIS_DIR%\*.exe") do (
  copy /y "%%~ff" "%OUT_DIR%\" >nul
  echo [OK] Installer ready: %OUT_DIR%\%%~nxf
  set "COPIED=1"
)
for %%f in ("%NSIS_DIR%\*.sig") do (
  copy /y "%%~ff" "%OUT_DIR%\" >nul
)

echo.
if "%COPIED%"=="1" (
  echo ============================================================================
  echo   BUILD SUCCEEDED! Your Windows .exe installer is inside:
  echo     %CD%\%OUT_DIR%
  echo ============================================================================
  explorer "%CD%\%OUT_DIR%"
) else (
  echo [WARN] Build finished but no .exe was found in %NSIS_DIR%.
  explorer "%CD%\src-tauri\target\release\bundle"
)

pause
exit /b 0
