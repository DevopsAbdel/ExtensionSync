@echo off
REM ============================================================
REM ExtensionSync - Auto-install selected extensions
REM ============================================================
REM
REM  1. In the ExtensionSync popup, search the Web Store, tick the
REM     extensions you want and click "Install Selected". This saves a
REM     list of extension IDs to:
REM        %USERPROFILE%\Downloads\extensionsync-install.json
REM
REM  2. Run this script. It will:
REM       - shut down your browser (so it cannot overwrite the install)
REM       - match each ID to <id>.crx inside the crx folder
REM       - register every CRX as a Developer Mode / unpacked extension
REM       - relaunch your browser with developer mode enabled
REM
REM  Prereqs:
REM   - Node.js on PATH
REM   - Your .crx files stored as <id>.crx in one folder (e.g. C:\crx)
REM
REM  Usage:
REM   install-extensions.cmd                       (Brave, crx folder C:\crx)
REM   install-extensions.cmd D:\my-crx             (custom crx folder)
REM   install-extensions.cmd D:\my-crx --browser chrome
REM   install-extensions.cmd --no-restart          (don't reopen the browser)
REM ============================================================

setlocal

set "SCRIPT_DIR=%~dp0"
set "EXPORT=%USERPROFILE%\Downloads\extensionsync-install.json"
set "CRX_DIR=C:\crx"
set "BROWSER=brave"
set "NO_RESTART="

REM ---- parse arguments ----
:parse
if "%~1"=="" goto parse_done
if /i "%~1"=="--browser" (
  set "BROWSER=%~2"
  shift
  shift
  goto parse
)
if /i "%~1"=="--no-restart" (
  set "NO_RESTART=1"
  shift
  goto parse
)
set "CRX_DIR=%~1"
shift
goto parse
:parse_done

set "EXE=%LOCALAPPDATA%\BraveSoftware\Brave-Browser\Application\brave.exe"
set "IMG=brave.exe"
if /i "%BROWSER%"=="chrome" (
  set "EXE=C:\Program Files\Google\Chrome\Application\chrome.exe"
  set "IMG=chrome.exe"
)
if /i not "%BROWSER%"=="chrome" if not exist "%EXE%" (
  set "EXE=C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe"
)

if not exist "%EXE%" (
  echo [ERROR] %BROWSER% executable not found. Use --browser chrome or brave.
  exit /b 1
)

if not exist "%SCRIPT_DIR%install-crx.js" (
  echo [ERROR] install-crx.js not found next to this script.
  exit /b 1
)

if not exist "%EXPORT%" (
  echo [ERROR] No export found at %EXPORT%
  echo          Open the ExtensionSync popup, select extensions in Search,
  echo          and click "Install Selected" first.
  exit /b 1
)

if not exist "%CRX_DIR%" (
  echo [WARN] crx folder not found: %CRX_DIR%
  echo        Store your .crx files as ^<id^>.crx in that folder, or pass a
  echo        different folder as the first argument.
)

echo Browser : %BROWSER%  ^(%EXE%^)
echo Profile : Default   Mode: INSTALL

REM ---- 1. shut down the browser so it can't overwrite Preferences ----
taskkill /IM "%IMG%" >nul 2>&1
timeout /t 2 /nobreak >nul
taskkill /F /IM "%IMG%" >nul 2>&1
echo Browser closed.

REM ---- 2. register every CRX in the profile preferences ----
node "%SCRIPT_DIR%install-crx.js" --file "%EXPORT%" --crx-dir "%CRX_DIR%" --browser %BROWSER% --profile Default
if errorlevel 1 (
  echo.
  echo [ERROR] Install finished with warnings. See messages above.
  exit /b 1
)

REM ---- 3. relaunch the browser ----
if not defined NO_RESTART start "" "%EXE%"
echo Done.

echo.
echo Your browser is relaunching with the extensions registered.
echo Open chrome://extensions ^(or brave://extensions^) and enable
echo "Allow extensions from other sources" if asked.
echo Note: signed Web Store .crx may be refused - use the store page for those.

endlocal
exit /b 0