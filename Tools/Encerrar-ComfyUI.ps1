$ErrorActionPreference = 'Stop'
$ProjectRoot = Split-Path -Parent $PSScriptRoot
$PidFile = Join-Path $ProjectRoot 'data\comfyui.pid'
$Python = if ($env:DEVFORGE_COMFYUI_PYTHON) { $env:DEVFORGE_COMFYUI_PYTHON } else { Join-Path $env:USERPROFILE 'ComfyUI-DirectML\Scripts\python.exe' }

if (-not (Test-Path -LiteralPath $PidFile)) {
    Write-Host 'O ComfyUI não foi iniciado pelo DevForge; não encerrei nenhum processo.'
    return
}

$savedPid = 0
$rawPid = (Get-Content -LiteralPath $PidFile -Raw).Trim()
if (-not [int]::TryParse($rawPid, [ref]$savedPid) -or $savedPid -le 0) {
    Remove-Item -LiteralPath $PidFile -Force -ErrorAction SilentlyContinue
    Write-Host 'Registro antigo do ComfyUI removido.'
    return
}

$candidate = Get-CimInstance Win32_Process -Filter "ProcessId = $savedPid" -ErrorAction SilentlyContinue
$isManagedComfy = $candidate -and
    $candidate.ExecutablePath -and
    $candidate.ExecutablePath.Equals($Python, [StringComparison]::OrdinalIgnoreCase) -and
    $candidate.CommandLine -and
    $candidate.CommandLine.IndexOf('main.py', [StringComparison]::OrdinalIgnoreCase) -ge 0 -and
    $candidate.CommandLine.IndexOf('--directml', [StringComparison]::OrdinalIgnoreCase) -ge 0

if (-not $isManagedComfy) {
    Remove-Item -LiteralPath $PidFile -Force -ErrorAction SilentlyContinue
    Write-Host 'O PID registrado não corresponde ao ComfyUI iniciado pelo DevForge. Por segurança, não encerrei nenhum processo.' -ForegroundColor Yellow
    return
}

Stop-Process -Id $savedPid -Force
Remove-Item -LiteralPath $PidFile -Force -ErrorAction SilentlyContinue
Write-Host 'ComfyUI encerrado. Os logs foram mantidos em data\.' -ForegroundColor Green