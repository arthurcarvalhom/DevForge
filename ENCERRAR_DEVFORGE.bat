@echo off
setlocal
cd /d "%~dp0"
echo =============================================
echo             ENCERRAR DEVFORGE
echo =============================================
echo.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Tools\Encerrar-DevForge.ps1"
if errorlevel 1 (
  echo.
  echo O encerramento encontrou um problema.
  pause
)
endlocal
