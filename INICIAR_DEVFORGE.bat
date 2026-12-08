@echo off
setlocal
cd /d "%~dp0"
echo =============================================
echo                 DEVFORGE
echo =============================================
echo.
where node >nul 2>nul
if errorlevel 1 (
  echo ERRO: Node.js nao foi encontrado.
  echo Instale a versao LTS em https://nodejs.org/ e abra este arquivo novamente.
  echo.
  pause
  exit /b 1
)
if not exist ".env" (
  copy ".env.example" ".env" >nul
  echo Arquivo .env criado com as configuracoes iniciais.
)
echo Iniciando o DevForge...
echo Pagina inicial: http://127.0.0.1:4173
echo Workspace:     http://127.0.0.1:4173/app
 echo Para encerrar, feche esta janela.
echo.
node src/server.js
if errorlevel 1 (
  echo.
  echo O DevForge foi encerrado com um erro. Veja a mensagem acima.
  pause
)
endlocal
