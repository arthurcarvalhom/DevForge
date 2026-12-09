$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$version = "0.3.0"
$expectedSha256 = "075924c84a7cbcc7ec45f5d9543754765684d94a8658532f8926bebf735342bc"
$downloadUrl = "https://github.com/alegauss/modelado/releases/download/v$version/Modelado-Setup-$version.exe"
$localAppData = if ($env:LOCALAPPDATA) { $env:LOCALAPPDATA } else { Join-Path $env:USERPROFILE "AppData\Local" }
$installDirectory = Join-Path $localAppData "Programs\Modelado"
$cliPath = Join-Path $installDirectory "modelado-cli.exe"

Write-Host ""
Write-Host "Instalador do motor 3D local Modelado" -ForegroundColor Cyan
Write-Host "Versao: $version"
Write-Host "O programa usa ONNX Runtime e DirectML quando a GPU e compativel."
Write-Host "O DevForge usara somente o CLI local; nao configurara chaves/API nem chamara servicos na nuvem."
Write-Host ""

if (Test-Path -LiteralPath $cliPath) {
    Write-Host "Modelado ja esta instalado: $cliPath" -ForegroundColor Green
    Write-Host "O DevForge pode localiza-lo automaticamente."
    exit 0
}

$tempDirectory = Join-Path $env:TEMP ("DevForge-Modelado-Install-" + [guid]::NewGuid().ToString("N"))
$installerPath = Join-Path $tempDirectory "Modelado-Setup-$version.exe"

try {
    New-Item -ItemType Directory -Path $tempDirectory -Force | Out-Null
    Write-Host "Baixando o instalador oficial do projeto..." -ForegroundColor Cyan
    Invoke-WebRequest -Uri $downloadUrl -OutFile $installerPath -UseBasicParsing

    $actualSha256 = (Get-FileHash -LiteralPath $installerPath -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($actualSha256 -ne $expectedSha256) {
        throw "A verificacao SHA-256 falhou. O instalador baixado nao sera executado."
    }

    Write-Host "SHA-256 conferido." -ForegroundColor Green
    Write-Host "O instalador pode exibir um aviso do SmartScreen porque o arquivo oficial nao e assinado digitalmente. Confira se o nome exibido e Modelado-Setup-$version.exe antes de decidir."
    Write-Host "Siga as etapas do instalador. A instalacao e por usuario e nao deve exigir administrador."
    $process = Start-Process -FilePath $installerPath -Wait -PassThru
    if ($process.ExitCode -ne 0) {
        throw "O instalador do Modelado terminou com codigo $($process.ExitCode)."
    }

    if (-not (Test-Path -LiteralPath $cliPath)) {
        throw "A instalacao terminou, mas nao encontrei modelado-cli.exe em '$installDirectory'. Confira se o Modelado foi instalado para este usuario."
    }

    Write-Host ""
    Write-Host "Modelado instalado e verificado." -ForegroundColor Green
    Write-Host "Executavel: $cliPath"
    Write-Host "Na primeira geracao, baixa cerca de 1,0 GB no modo GPU ou 1,85 GB no modo CPU."
    Write-Host "Esses arquivos ficam no computador e nao precisam ser baixados novamente a cada geracao."
}
finally {
    Remove-Item -LiteralPath $tempDirectory -Recurse -Force -ErrorAction SilentlyContinue
}
