$ErrorActionPreference = 'Stop'
$ProjectRoot = Split-Path -Parent $PSScriptRoot
$ServerFile = Join-Path $ProjectRoot 'src\server.js'
$DataDir = Join-Path $ProjectRoot 'data'
$PidFile = Join-Path $DataDir 'devforge.pid'
$StdoutLog = Join-Path $DataDir 'devforge.log'
$StderrLog = Join-Path $DataDir 'devforge-error.log'
$BaseUrl = 'http://127.0.0.1:4173'
$ServerSource = Get-Content -LiteralPath $ServerFile -Raw
$VersionMatch = [regex]::Match($ServerSource, "const APP_VERSION = '([^']+)'")
if (-not $VersionMatch.Success) {
    Write-Host 'Não consegui identificar a versão do servidor em src\server.js.' -ForegroundColor Red
    exit 1
}
$ExpectedVersion = $VersionMatch.Groups[1].Value

function Get-DevForgeHealth {
    try {
        return Invoke-RestMethod -Uri "$BaseUrl/api/health" -TimeoutSec 2
    } catch { return $null }
}

function Test-DevForgeHealth {
    $health = Get-DevForgeHealth
    return ($health -and $health.name -eq 'DevForge' -and $health.version -eq $ExpectedVersion)
}

if (-not (Test-Path $ServerFile)) {
    Write-Host 'Não encontrei src\server.js nesta pasta.' -ForegroundColor Red
    exit 1
}
New-Item -ItemType Directory -Force -Path $DataDir | Out-Null

# Inicia o ComfyUI local apenas quando ainda não estiver respondendo.
# Se a inicialização falhar, o DevForge continua funcionando normalmente.
$ComfyLauncher = Join-Path $PSScriptRoot 'Iniciar-ComfyUI.ps1'
if (Test-Path -LiteralPath $ComfyLauncher) {
    try { & $ComfyLauncher } catch { Write-Warning "A inicialização automática do ComfyUI falhou: $($_.Exception.Message)" }
}

# Só reutiliza o servidor quando a versão ativa é igual à versão dos arquivos locais.
$currentHealth = Get-DevForgeHealth
if ($currentHealth -and $currentHealth.name -eq 'DevForge' -and $currentHealth.version -ne $ExpectedVersion) {
    Write-Host "Servidor antigo detectado (versão $($currentHealth.version)); arquivos locais estão na $ExpectedVersion." -ForegroundColor Yellow
    $managedOldProcess = $false
    if (Test-Path $PidFile) {
        $savedPid = 0
        $rawPid = (Get-Content $PidFile -Raw).Trim()
        if ([int]::TryParse($rawPid, [ref]$savedPid) -and $savedPid -gt 0) {
            $candidate = Get-CimInstance Win32_Process -Filter "ProcessId = $savedPid" -ErrorAction SilentlyContinue
            if ($candidate -and $candidate.CommandLine -and $candidate.CommandLine.IndexOf($ServerFile, [StringComparison]::OrdinalIgnoreCase) -ge 0) {
                Stop-Process -Id $savedPid -Force
                $managedOldProcess = $true
                Write-Host 'Servidor antigo do DevForge encerrado com segurança.'
            }
        }
    }
    if (-not $managedOldProcess) {
        Write-Host 'O servidor antigo não está registrado como processo gerenciado. Por segurança, não encerrei nenhum processo.' -ForegroundColor Red
        Write-Host 'Feche o servidor antigo manualmente com ENCERRAR_DEVFORGE.bat ou encerre a janela do Node.js que o iniciou.'
        exit 1
    }
    Remove-Item $PidFile -Force -ErrorAction SilentlyContinue
    $stillResponding = $false
    for ($attempt = 0; $attempt -lt 10; $attempt++) {
        Start-Sleep -Milliseconds 500
        $healthAfterStop = Get-DevForgeHealth
        if (-not $healthAfterStop -or $healthAfterStop.name -ne 'DevForge') { break }
        $stillResponding = $true
    }
    if ($stillResponding) {
        Write-Host 'A porta 4173 continua ocupada por outro processo. Não iniciei uma segunda instância.' -ForegroundColor Red
        exit 1
    }
}

# Se o DevForge já estiver ativo e atualizado, apenas abre a página.
if (Test-DevForgeHealth) {
    Start-Process $BaseUrl
    Write-Host "DevForge $ExpectedVersion já estava iniciado. Abrindo a página no navegador."
    exit 0
}

$serverProcess = $null
if (Test-Path $PidFile) {
    $savedPid = 0
    $rawPid = (Get-Content $PidFile -Raw).Trim()
    if ([int]::TryParse($rawPid, [ref]$savedPid) -and $savedPid -gt 0) {
        $candidate = Get-CimInstance Win32_Process -Filter "ProcessId = $savedPid" -ErrorAction SilentlyContinue
        if ($candidate -and $candidate.CommandLine -and $candidate.CommandLine.IndexOf($ServerFile, [StringComparison]::OrdinalIgnoreCase) -ge 0) {
            $serverProcess = Get-Process -Id $savedPid -ErrorAction SilentlyContinue
        }
    }
    if (-not $serverProcess) { Remove-Item $PidFile -Force -ErrorAction SilentlyContinue }
}

if (-not $serverProcess) {
    $node = Get-Command node.exe -ErrorAction SilentlyContinue
    if (-not $node) {
        Write-Host 'Node.js não foi encontrado. Instale Node.js 20 ou superior.' -ForegroundColor Red
        exit 1
    }
    Write-Host 'Iniciando o servidor do DevForge...'
    $serverProcess = Start-Process -FilePath $node.Source -ArgumentList ('"{0}"' -f $ServerFile) -WorkingDirectory $ProjectRoot -WindowStyle Hidden -RedirectStandardOutput $StdoutLog -RedirectStandardError $StderrLog -PassThru
    Set-Content -Path $PidFile -Value $serverProcess.Id -Encoding ASCII
}

Write-Host 'Aguardando o servidor ficar pronto...'
$ready = $false
for ($attempt = 0; $attempt -lt 30; $attempt++) {
    Start-Sleep -Seconds 1
    if (Test-DevForgeHealth) { $ready = $true; break }
    if (-not (Get-Process -Id $serverProcess.Id -ErrorAction SilentlyContinue)) { break }
}
if ($ready) {
    Start-Process $BaseUrl
    Write-Host "DevForge $ExpectedVersion iniciado. A página foi aberta no navegador."
    exit 0
}
Write-Host 'Não foi possível iniciar o DevForge.' -ForegroundColor Red
if (Test-Path $StderrLog) {
    Write-Host 'Últimas mensagens de erro:'
    Get-Content $StderrLog -Tail 12
}
exit 1
