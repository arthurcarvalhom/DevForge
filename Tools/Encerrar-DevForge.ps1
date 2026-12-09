$ErrorActionPreference = 'Stop'
$ProjectRoot = Split-Path -Parent $PSScriptRoot
$ServerFile = Join-Path $ProjectRoot 'src\server.js'
$PidFile = Join-Path $ProjectRoot 'data\devforge.pid'

# Encerra somente o ComfyUI que foi iniciado pelo próprio DevForge.
# Instâncias abertas manualmente no PowerShell permanecem intocadas.
$ComfyStopper = Join-Path $PSScriptRoot 'Encerrar-ComfyUI.ps1'
if (Test-Path -LiteralPath $ComfyStopper) {
    try { & $ComfyStopper } catch { Write-Warning "Não consegui encerrar o ComfyUI gerenciado: $($_.Exception.Message)" }
}

if (-not (Test-Path $PidFile)) {
    Write-Host 'Não há um registro de inicialização do DevForge.'
    Write-Host 'Se ele foi iniciado manualmente pelo terminal, encerre essa janela do Node.js.'
    exit 0
}
$savedPid = 0
$rawPid = (Get-Content $PidFile -Raw).Trim()
if (-not [int]::TryParse($rawPid, [ref]$savedPid) -or $savedPid -le 0) {
    Remove-Item $PidFile -Force -ErrorAction SilentlyContinue
    Write-Host 'Registro antigo removido. Nenhum processo foi encerrado.'
    exit 0
}
$candidate = Get-CimInstance Win32_Process -Filter "ProcessId = $savedPid" -ErrorAction SilentlyContinue
if (-not $candidate) {
    Remove-Item $PidFile -Force -ErrorAction SilentlyContinue
    Write-Host 'O DevForge já estava encerrado.'
    exit 0
}
# Confere o caminho exato para nunca encerrar o ATLAS ou outro processo Node.js.
if (-not $candidate.CommandLine -or $candidate.CommandLine.IndexOf($ServerFile, [StringComparison]::OrdinalIgnoreCase) -lt 0) {
    Remove-Item $PidFile -Force -ErrorAction SilentlyContinue
    Write-Host 'O PID salvo não pertence ao servidor do DevForge. Por segurança, nada foi encerrado.' -ForegroundColor Yellow
    exit 0
}
Stop-Process -Id $savedPid -Force
Remove-Item $PidFile -Force -ErrorAction SilentlyContinue
Write-Host 'DevForge encerrado. O ATLAS e outros programas continuam abertos.' -ForegroundColor Green
