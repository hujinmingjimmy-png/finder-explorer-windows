@echo off
setlocal
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Node.js 18 or newer is required. Install Node.js, then run this file again.
  echo https://nodejs.org/
  pause
  exit /b 1
)
node "%~dp0scripts\install.mjs" %*
set "INSTALL_RESULT=%ERRORLEVEL%"
echo.
if "%INSTALL_RESULT%"=="0" (
  echo Installation completed. Restart Antigravity to load the plugin.
) else (
  echo Installation failed. Read the error above.
)
pause
exit /b %INSTALL_RESULT%
