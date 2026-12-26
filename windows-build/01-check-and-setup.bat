@echo off
setlocal EnableExtensions EnableDelayedExpansion
chcp 65001 >nul
cd /d "%~dp0\.."

echo ============================================================================
echo   MAHARIF - Step 01: Check and Setup Windows Build Environment
echo ============================================================================
echo.

set "MISSING=0"

:: 1. Check Node.js
where node >nul 2>&1
if errorlevel 1 (
  echo [MISSING] Node.js 22+ is not installed.
  set "MISSING_NODE=1"
  set "MISSING=1"
) else (
  for /f "tokens=*" %%v in ('node -v') do echo [OK] Node.js: %%v
)

:: 2. Check Rust / Cargo
where cargo >nul 2>&1
if errorlevel 1 (
  if exist "%USERPROFILE%\.cargo\bin\cargo.exe" (
    set "PATH=%USERPROFILE%\.cargo\bin;%PATH%"
    for /f "tokens=*" %%v in ('cargo --version') do echo [OK] Rust Cargo: %%v
  ) else (
    echo [MISSING] Rust toolchain ^(cargo/rustc^) is not installed.
    set "MISSING_RUST=1"
    set "MISSING=1"
  )
) else (
  for /f "tokens=*" %%v in ('cargo --version') do echo [OK] Rust Cargo: %%v
)

:: 3. Check Visual Studio C++ Build Tools via vswhere
set "VSWHERE=%ProgramFiles(x86)%\Microsoft Visual Studio\Installer\vswhere.exe"
set "HAS_MSVC=0"
if exist "%VSWHERE%" (
  for /f "usebackq tokens=*" %%i in (`"%VSWHERE%" -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath`) do (
    if not "%%i"=="" set "HAS_MSVC=1"
  )
)
if "%HAS_MSVC%"=="1" (
  echo [OK] Visual Studio C++ Build Tools found.
) else (
  echo [MISSING] Visual Studio C++ Build Tools ^(MSVC^) not detected.
  set "MISSING_MSVC=1"
  set "MISSING=1"
)

echo.
if "%MISSING%"=="1" (
  where winget >nul 2>&1
  if not errorlevel 1 (
    echo Some required Windows build tools are missing.
    set /p "INSTALL_NOW=Install missing tools automatically with winget now? [Y/N]: "
    if /i "!INSTALL_NOW!"=="Y" (
      if defined MISSING_NODE (
        echo Installing Node.js LTS...
        winget install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements
      )
      if defined MISSING_RUST (
        echo Installing Rustup ^(MSVC toolchain^)...
        winget install -e --id Rustlang.Rustup --accept-package-agreements --accept-source-agreements
      )
      if defined MISSING_MSVC (
        echo Installing Visual Studio 2022 C++ Build Tools ^(this may take several minutes^)...
        winget install -e --id Microsoft.VisualStudio.2022.BuildTools --override "--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended" --accept-package-agreements --accept-source-agreements
      )
      echo.
      echo ========================================================================
      echo   Installation finished. Please CLOSE this window, open a NEW window,
      echo   and run 01-check-and-setup.bat again to confirm all tools are ready.
      echo ========================================================================
      pause
      exit /b 0
    )
  ) else (
    echo Please install the missing tools manually:
    if defined MISSING_NODE echo   - Node.js LTS: https://nodejs.org/
    if defined MISSING_RUST echo   - Rust ^(rustup^): https://rustup.rs/
    if defined MISSING_MSVC echo   - VS C++ Build Tools: https://visualstudio.microsoft.com/visual-cpp-build-tools/
  )
  echo.
  pause
  exit /b 1
)

where rustup >nul 2>&1
if not errorlevel 1 (
  echo Updating Rust stable toolchain ^(rustup update stable^)...
  call rustup update stable
)

echo Installing npm dependencies...
call npm install
if errorlevel 1 (
  echo.
  echo [ERROR] npm install failed. Check your internet connection and try again.
  pause
  exit /b 1
)

echo.
echo ============================================================================
echo   Environment is 100%% ready!
echo   Next: run 03-build-windows-exe.bat to build MAHARIF .exe installer.
echo ============================================================================
pause
exit /b 0
