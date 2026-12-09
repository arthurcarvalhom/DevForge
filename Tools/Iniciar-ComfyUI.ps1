$ErrorActionPreference = 'Stop'
$ProjectRoot = Split-Path -Parent $PSScriptRoot
$DataDir = Join-Path $ProjectRoot 'data'
$PidFile = Join-Path $DataDir 'comfyui.pid'
$StdoutLog = Join-Path $DataDir 'comfyui.log'
$StderrLog = Join-Path $DataDir 'comfyui-error.log'
$ComfyRoot = if ($env:DEVFORGE_COMFYUI_ROOT) { $env:DEVFORGE_COMFYUI_ROOT } else { Join-Path $env:USERPROFILE 'ComfyUI-DirectML\ComfyUI' }
$Python = if ($env:DEVFORGE_COMFYUI_PYTHON) { $env:DEVFORGE_COMFYUI_PYTHON } else { Join-Path $env:USERPROFILE 'ComfyUI-DirectML\Scripts\python.exe' }
$MainFile = Join-Path $ComfyRoot 'main.py'
$BaseUrl = 'http://127.0.0.1:8188'

function Test-ComfyUI {
    try {
        $null = Invoke-RestMethod -Uri "$BaseUrl/system_stats" -TimeoutSec 2
        return $true
    }
    catch {
        return $false
    }
}

New-Item -ItemType Directory -Force -Path $DataDir | Out-Null

# Keep the installed DevForge ComfyUI node in sync with this repository.
# The updated Python node is loaded on the next ComfyUI process start.
$DevForgeNodeSource = Join-Path $ProjectRoot 'Tools\ComfyUI-DevForge3D\__init__.py'
$DevForgeNodeFolder = Join-Path $ComfyRoot 'custom_nodes\ComfyUI-DevForge-TripoSR'
$DevForgeNodeTarget = Join-Path $DevForgeNodeFolder 'devforge_glb.py'
$DevForgeNodeUpdated = $false
if ((Test-Path -LiteralPath $DevForgeNodeSource) -and (Test-Path -LiteralPath $DevForgeNodeFolder)) {
    $sourceHash = (Get-FileHash -LiteralPath $DevForgeNodeSource -Algorithm SHA256).Hash
    $targetHash = if (Test-Path -LiteralPath $DevForgeNodeTarget) {
        (Get-FileHash -LiteralPath $DevForgeNodeTarget -Algorithm SHA256).Hash
    } else {
        ''
    }
    if ($sourceHash -ne $targetHash) {
        Copy-Item -LiteralPath $DevForgeNodeSource -Destination $DevForgeNodeTarget -Force
        $DevForgeNodeUpdated = $true
        Write-Host 'Nó de isolamento de espada atualizado. O ComfyUI precisa reiniciar para carregar a correção.' -ForegroundColor Yellow
    }
}

if (Test-ComfyUI) {
    if ($DevForgeNodeUpdated) {
        Write-Warning 'Feche e reinicie o ComfyUI para ativar o novo separador de espada.'
    } else {
        Write-Host 'ComfyUI já está aberto. Não iniciei outra instância.' -ForegroundColor Green
    }
    return
}

if (-not (Test-Path -LiteralPath $MainFile) -or -not (Test-Path -LiteralPath $Python)) {
    Write-Warning "Não encontrei o ComfyUI/Python em '$ComfyRoot' e '$Python'. O DevForge continuará iniciando normalmente."
    return
}

if (Test-Path -LiteralPath $PidFile) {
    $savedPid = 0
    $rawPid = (Get-Content -LiteralPath $PidFile -Raw).Trim()
    if ([int]::TryParse($rawPid, [ref]$savedPid) -and $savedPid -gt 0) {
        $candidate = Get-CimInstance Win32_Process -Filter "ProcessId = $savedPid" -ErrorAction SilentlyContinue
        $isManagedComfy = $candidate -and
            $candidate.ExecutablePath -and
            $candidate.ExecutablePath.Equals($Python, [StringComparison]::OrdinalIgnoreCase) -and
            $candidate.CommandLine -and
            $candidate.CommandLine.IndexOf('main.py', [StringComparison]::OrdinalIgnoreCase) -ge 0 -and
            $candidate.CommandLine.IndexOf('--directml', [StringComparison]::OrdinalIgnoreCase) -ge 0
        if ($isManagedComfy) {
            Write-Host "ComfyUI já está iniciando (PID $savedPid)." -ForegroundColor Green
            return
        }
    }
    Remove-Item -LiteralPath $PidFile -Force -ErrorAction SilentlyContinue
}

Write-Host 'Iniciando o ComfyUI local com DirectML...'
try {
    $process = Start-Process -FilePath $Python -ArgumentList @('main.py', '--directml', '0') -WorkingDirectory $ComfyRoot -WindowStyle Hidden -RedirectStandardOutput $StdoutLog -RedirectStandardError $StderrLog -PassThru
    Set-Content -LiteralPath $PidFile -Value $process.Id -Encoding ASCII
    Start-Sleep -Seconds 2

    if (Get-Process -Id $process.Id -ErrorAction SilentlyContinue) {
        if (Test-ComfyUI) {
            Write-Host 'ComfyUI iniciado e respondendo em http://127.0.0.1:8188.' -ForegroundColor Green
        }
        else {
            Write-Host 'ComfyUI está inicializando em segundo plano. O DevForge abrirá normalmente.' -ForegroundColor Yellow
        }
    }
    else {
        Remove-Item -LiteralPath $PidFile -Force -ErrorAction SilentlyContinue
        Write-Warning 'O processo do ComfyUI encerrou logo após iniciar. Confira data\comfyui-error.log.'
        if (Test-Path -LiteralPath $StderrLog) {
            Get-Content -LiteralPath $StderrLog -Tail 12
        }
    }
}
catch {
    Write-Warning "Não consegui iniciar o ComfyUI automaticamente: $($_.Exception.Message). O DevForge continuará iniciando normalmente."
}