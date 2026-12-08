@echo off
setlocal
cd /d "%~dp0"
echo =============================================
echo             INICIAR DEVFORGE
echo =============================================
echo.
where node >nul 2>nul
if errorlevel 1 (
  echo ERRO: Node.js nao foi encontrado.
  echo Instale a versao LTS em https://nodejs.org/
  echo.
  pause
  exit /b 1
)
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Tools\Iniciar-DevForge.ps1"
if errorlevel 1 (
  echo.
  echo Nao foi possivel iniciar o DevForge. Confira o log em data\devforge-error.log.
  pause
)
endlocal
