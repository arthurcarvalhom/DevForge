@echo off
setlocal
title Instalar gerador 3D local do DevForge
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Tools\Instalar-3D-Local.ps1" -ComfyRoot "%USERPROFILE%\ComfyUI-DirectML\ComfyUI"
if errorlevel 1 (
  echo.
  echo A instalacao nao foi concluida. Leia a mensagem acima.
) else (
  echo.
  echo Instalacao finalizada. Reinicie o ComfyUI e o DevForge.
)
pause
endlocal
