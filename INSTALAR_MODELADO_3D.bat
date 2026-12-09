@echo off
setlocal
title Instalar Modelado - motor 3D local do DevForge
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Tools\Instalar-Modelado.ps1"
if errorlevel 1 (
  echo.
  echo A instalacao do Modelado nao foi concluida. Leia a mensagem acima.
) else (
  echo.
  echo Modelado pronto para ser usado pelo DevForge.
  echo Reinicie o DevForge para atualizar a deteccao do motor 3D.
)
pause
endlocal
