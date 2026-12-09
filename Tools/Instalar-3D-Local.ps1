param(
    [string]$ComfyRoot = ""
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

function Find-ComfyPython([string]$Root) {
    $parent = Split-Path -Parent $Root
    $candidates = @(
        (Join-Path $Root ".venv\Scripts\python.exe"),
        (Join-Path $Root "venv\Scripts\python.exe"),
        (Join-Path $parent ".venv\Scripts\python.exe"),
        (Join-Path $parent "venv\Scripts\python.exe"),
        (Join-Path $parent "Scripts\python.exe"),
        (Join-Path $Root "python_embeded\python.exe")
    )

    $pathPython = Get-Command python.exe -ErrorAction SilentlyContinue
    if ($pathPython) { $candidates += $pathPython.Source }

    foreach ($candidate in ($candidates | Select-Object -Unique)) {
        if (-not (Test-Path -LiteralPath $candidate)) { continue }
        Push-Location $Root
        try {
            & $candidate -c "import sys; print(sys.executable)" *> $null
            if ($LASTEXITCODE -eq 0) { return $candidate }
        }
        catch {
            continue
        }
        finally {
            Pop-Location
        }
    }
    return $null
}

if ([string]::IsNullOrWhiteSpace($ComfyRoot)) {
    $ComfyRoot = Join-Path $env:USERPROFILE "ComfyUI-DirectML\ComfyUI"
}
$ComfyRoot = [System.IO.Path]::GetFullPath($ComfyRoot)

if (-not (Test-Path -LiteralPath (Join-Path $ComfyRoot "main.py"))) {
    throw "Não encontrei main.py em '$ComfyRoot'. Confira a pasta do ComfyUI-DirectML."
}
$customNodes = Join-Path $ComfyRoot "custom_nodes"
if (-not (Test-Path -LiteralPath $customNodes)) {
    New-Item -ItemType Directory -Path $customNodes -Force | Out-Null
}

Write-Host "Verificando o ComfyUI..." -ForegroundColor Cyan
try {
    $null = Invoke-RestMethod -Uri "http://127.0.0.1:8188/system_stats" -TimeoutSec 2
    throw "Feche o ComfyUI antes de instalar o gerador 3D e execute este instalador novamente."
}
catch {
    if ($_.Exception.Message -like "Feche o ComfyUI*") { throw }
}

$python = Find-ComfyPython $ComfyRoot
if (-not $python) {
    throw "Não encontrei o Python que inicia este ComfyUI. O instalador não alterou dependências. Configure o ambiente virtual do ComfyUI ou informe a pasta Python correta."
}
Write-Host "Python do ComfyUI: $python" -ForegroundColor Green

$ramBytes = (Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory
$ramGb = [math]::Round($ramBytes / 1GB, 1)
Write-Host "Memória RAM detectada: $ramGb GB"
if ($ramGb -le 8) {
    Write-Warning "Com 8 GB de RAM, o TripoSR pode ficar muito lento ou encerrar por falta de memória. Feche navegador, ATLAS e outros programas pesados antes de gerar."
}

$rootDrive = [System.IO.Path]::GetPathRoot($ComfyRoot).TrimEnd('\')
$driveName = $rootDrive.TrimEnd(':')
$freeGb = [math]::Round((Get-PSDrive -Name $driveName -ErrorAction Stop).Free / 1GB, 1)
Write-Host "Espaço livre no volume do ComfyUI: $freeGb GB"
if ($freeGb -lt 3) {
    throw "São necessários pelo menos 3 GB livres para os pesos e arquivos temporários do TripoSR."
}

Write-Host "Instalando dependências Python ausentes..." -ForegroundColor Cyan
# Run a temporary .py file instead of passing multiline/quoted code through
# PowerShell's native argument parser (which can split or rewrite Python -c).
$probePath = Join-Path $env:TEMP ("DevForge-Python-Probe-" + [guid]::NewGuid().ToString("N") + ".py")
$probeScript = @'
import importlib.util

modules = {
    "omegaconf": "omegaconf",
    "einops": "einops",
    "transformers": "transformers",
    "trimesh": "trimesh",
    "skimage": "scikit-image",
    "imageio": "imageio",
    "huggingface_hub": "huggingface-hub",
    "PIL": "pillow",
    "cv2": "opencv-python-headless==4.10.0.84",
}
missing = [
    package
    for module, package in modules.items()
    if importlib.util.find_spec(module) is None
]
print(" ".join(missing))
'@

try {
    [System.IO.File]::WriteAllText($probePath, $probeScript)
    Push-Location $ComfyRoot
    try {
        $probeOutput = @(& $python $probePath 2>&1)
        $probeExitCode = $LASTEXITCODE
        if ($probeExitCode -ne 0) {
            $probeError = ($probeOutput | ForEach-Object { [string]$_ }) -join "`n"
            throw "Não consegui verificar as dependências do Python do ComfyUI. Código: $probeExitCode. $probeError"
        }
        $missing = (($probeOutput | ForEach-Object { [string]$_ }) -join " ").Trim()
        # Accept only package names explicitly declared by this installer.
        $allowedPackages = @(
            "omegaconf",
            "einops",
            "transformers",
            "trimesh",
            "scikit-image",
            "imageio",
            "huggingface-hub",
            "pillow",
            "opencv-python-headless==4.10.0.84"
        )
        $probeTokens = $missing -split '\s+'
        $packages = @($probeTokens | Where-Object { $allowedPackages -contains $_ })
        $unexpected = @($probeTokens | Where-Object { $_ -and ($allowedPackages -notcontains $_) })
        if ($unexpected.Count -gt 0) {
            Write-Warning "A verificação retornou texto inesperado, que foi ignorado: $($unexpected -join ', ')"
        }
        if ($packages.Count -gt 0) {
            Write-Host "Instalando somente: $($packages -join ', ')"
            & $python -m pip install --disable-pip-version-check --upgrade-strategy only-if-needed @packages
            if ($LASTEXITCODE -ne 0) { throw "Falha ao instalar dependências. O ComfyUI original não foi removido." }
        }
        else {
            Write-Host "As dependências principais já estão instaladas." -ForegroundColor Green
        }
    }
    finally {
        Pop-Location
    }
}
finally {
    Remove-Item -LiteralPath $probePath -Force -ErrorAction SilentlyContinue
}

Write-Host "Instalando o nó local TripoSR..." -ForegroundColor Cyan
$nodePath = Join-Path $customNodes "ComfyUI-DevForge-TripoSR"
$marker = Join-Path $nodePath ".devforge-triposr-installed"
if ((Test-Path $nodePath) -and -not (Test-Path $marker)) {
    throw "A pasta '$nodePath' já existe e não foi criada por este instalador. Renomeie-a antes de continuar."
}
if (Test-Path $nodePath) {
    Remove-Item -LiteralPath $nodePath -Recurse -Force
}
New-Item -ItemType Directory -Path $nodePath -Force | Out-Null
# Mark the folder as managed before downloading so an interrupted install can be safely rerun.
Set-Content -LiteralPath $marker -Value "Managed by DevForge TripoSR installer" -Encoding UTF8

$tempRoot = Join-Path $env:TEMP ("DevForge-TripoSR-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $tempRoot -Force | Out-Null
$zipPath = Join-Path $tempRoot "triposr-node.zip"
try {
    $repoArchive = "https://codeload.github.com/RobertBeckebans/ComfyUI_TripoSR/zip/0f34b3b6b57296051a73a747dfd76006b022ad74"
    Invoke-WebRequest -Uri $repoArchive -OutFile $zipPath -UseBasicParsing
    Expand-Archive -LiteralPath $zipPath -DestinationPath $tempRoot -Force
    $sourceRoot = Get-ChildItem -LiteralPath $tempRoot -Directory | Where-Object { $_.Name -like "ComfyUI_TripoSR-*" } | Select-Object -First 1
    if (-not $sourceRoot) { throw "O pacote TripoSR baixado não contém a pasta esperada." }
    Copy-Item -Path (Join-Path $sourceRoot.FullName "*") -Destination $nodePath -Recurse -Force

    $nodeInit = Join-Path $nodePath "__init__.py"
    $initText = Get-Content -LiteralPath $nodeInit -Raw
    $cpuFallback = '(?m)^[ \t]*if not torch\.cuda\.is_available\(\):\r?\n[ \t]*device = "cpu"\r?\n'
    $fallbackCount = [regex]::Matches($initText, $cpuFallback).Count
    if ($fallbackCount -eq 2) {
        $initText = [regex]::Replace($initText, $cpuFallback, "")
        Set-Content -LiteralPath $nodeInit -Value $initText -Encoding UTF8
    }
    elseif ($fallbackCount -ne 0) {
        throw "A versão baixada do nó mudou e a adaptação DirectML não pôde ser aplicada com segurança."
    }

    # ComfyUI 0.3.x does not include comfy_api.latest. Use the legacy custom
    # node type protocol and pass trimesh objects directly to the GLB exporter.
    $meshImportPattern = '(?m)^from comfy_api\.latest\._util\.geometry_types import MESH\r?\n'
    $initText = [regex]::Replace($initText, $meshImportPattern, "")
    $initText = $initText.Replace("RETURN_TYPES = (MESH,)", 'RETURN_TYPES = ("MESH",)')
    $initText = $initText.Replace("return (mesh_out,)", "return (meshes,)")
    if ($initText.Contains("comfy_api.latest._util.geometry_types") -or
        $initText.Contains("RETURN_TYPES = (MESH,)") -or
        $initText.Contains("return (mesh_out,)")) {
        throw "Não consegui adaptar o nó TripoSR para a API legada do ComfyUI."
    }
    Set-Content -LiteralPath $nodeInit -Value $initText -Encoding UTF8

    $systemPath = Join-Path $nodePath "tsr\system.py"
    $systemText = Get-Content -LiteralPath $systemPath -Raw
    $systemText = [regex]::Replace($systemText, $meshImportPattern, "")
    $legacyMeshMethod = '(?ms)^    def trimesh_list_to_comfy_mesh\(self, meshes\):.*?(?=^    def trimesh_list_to_comfy_mesh_with_colors\(self, meshes\):)'
    if ([regex]::IsMatch($systemText, $legacyMeshMethod)) {
        $systemText = [regex]::Replace($systemText, $legacyMeshMethod, "    def trimesh_list_to_comfy_mesh(self, meshes):" + [Environment]::NewLine + "        return meshes" + [Environment]::NewLine + [Environment]::NewLine)
    }
    $legacyColorMethod = '(?ms)^    def trimesh_list_to_comfy_mesh_with_colors\(self, meshes\):.*\z'
    if ([regex]::IsMatch($systemText, $legacyColorMethod)) {
        $systemText = [regex]::Replace($systemText, $legacyColorMethod, "    def trimesh_list_to_comfy_mesh_with_colors(self, meshes):" + [Environment]::NewLine + "        return meshes" + [Environment]::NewLine)
    }
    if ($systemText.Contains("comfy_api.latest._util.geometry_types")) {
        throw "Não consegui remover a dependência da nova API de geometria do ComfyUI."
    }
    Set-Content -LiteralPath $systemPath -Value $systemText -Encoding UTF8

    $isoPath = Join-Path $nodePath "tsr\models\isosurface.py"
    $isoText = Get-Content -LiteralPath $isoPath -Raw
    $oldTensorConvert = "level.detach().cpu() if level.is_cuda else level.detach()"
    if ($isoText.Contains($oldTensorConvert)) {
        $isoText = $isoText.Replace($oldTensorConvert, "level.detach().cpu()")
        Set-Content -LiteralPath $isoPath -Value $isoText -Encoding UTF8
    }
    elseif (-not $isoText.Contains("level.detach().cpu().numpy()")) {
        throw "A conversão da malha mudou no nó baixado; não apliquei uma correção incerta."
    }

    $exportNodeSource = Join-Path (Split-Path -Parent $PSScriptRoot) "Tools\ComfyUI-DevForge3D\__init__.py"
    if (-not (Test-Path $exportNodeSource)) {
        throw "O nó exportador GLB do DevForge não foi encontrado: $exportNodeSource"
    }
    Copy-Item -LiteralPath $exportNodeSource -Destination (Join-Path $nodePath "devforge_glb.py") -Force

    $loader = Get-Content -LiteralPath $nodeInit -Raw
    if (-not $loader.Contains("from .devforge_glb import NODE_CLASS_MAPPINGS as DEVFORGE_GLB_NODES")) {
        $nl = [Environment]::NewLine
        $loader += $nl + "from .devforge_glb import NODE_CLASS_MAPPINGS as DEVFORGE_GLB_NODES" + $nl
        $loader += "from .devforge_glb import NODE_DISPLAY_NAME_MAPPINGS as DEVFORGE_GLB_NAMES" + $nl
        $loader += "NODE_CLASS_MAPPINGS.update(DEVFORGE_GLB_NODES)" + $nl
        $loader += "NODE_DISPLAY_NAME_MAPPINGS.update(DEVFORGE_GLB_NAMES)" + $nl
        Set-Content -LiteralPath $nodeInit -Value $loader -Encoding UTF8
    }
    Set-Content -LiteralPath $marker -Value "Installed by DevForge 0.5.7" -Encoding UTF8
}
finally {
    Remove-Item -LiteralPath $tempRoot -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host "Baixando os pesos TripoSR (1,68 GB)..." -ForegroundColor Cyan
$modelDirectory = Join-Path $ComfyRoot "models\checkpoints\TripoSR"
New-Item -ItemType Directory -Path $modelDirectory -Force | Out-Null
$modelPath = Join-Path $modelDirectory "model.ckpt"
$expectedSha = "429e2c6b22a0923967459de24d67f05962b235f79cde6b032aa7ed2ffcd970ee"
$expectedBytes = 1677246742

$needsDownload = $true
if (Test-Path $modelPath) {
    $existingLength = (Get-Item -LiteralPath $modelPath).Length
    if ($existingLength -eq $expectedBytes) {
        $existing = Get-FileHash -LiteralPath $modelPath -Algorithm SHA256
        if ($existing.Hash.ToLowerInvariant() -eq $expectedSha) {
            $needsDownload = $false
            Write-Host "Os pesos TripoSR já estão instalados e íntegros." -ForegroundColor Green
        }
        else {
            Write-Warning "O arquivo TripoSR existente não passou na verificação SHA-256. Ele será substituído."
            Remove-Item -LiteralPath $modelPath -Force
        }
    }
    elseif ($existingLength -gt $expectedBytes) {
        Write-Warning "O arquivo TripoSR é maior que o esperado e será baixado novamente."
        Remove-Item -LiteralPath $modelPath -Force
    }
    else {
        Write-Host "Foi encontrado um download parcial de $existingLength bytes. O curl tentará continuar de onde parou." -ForegroundColor Yellow
    }
}

if ($needsDownload) {
    $curl = Join-Path $env:SystemRoot "System32\curl.exe"
    if (-not (Test-Path $curl)) { throw "O curl.exe não foi encontrado no Windows. Não consegui baixar os pesos com retomada." }
    $modelUrl = "https://huggingface.co/stabilityai/TripoSR/resolve/main/model.ckpt"
    & $curl -L --fail --retry 5 --retry-delay 2 --continue-at - $modelUrl -o $modelPath
    if ($LASTEXITCODE -ne 0) { throw "O download dos pesos TripoSR falhou. Execute o instalador novamente para retomar." }
    $actualLength = (Get-Item -LiteralPath $modelPath).Length
    if ($actualLength -ne $expectedBytes) {
        throw "O arquivo baixado tem tamanho inesperado ($actualLength bytes). Execute o instalador novamente para retomar."
    }
    $actualSha = (Get-FileHash -LiteralPath $modelPath -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($actualSha -ne $expectedSha) {
        Remove-Item -LiteralPath $modelPath -Force
        throw "A verificação SHA-256 dos pesos falhou. O arquivo incompleto foi removido."
    }
}

Write-Host ""
Write-Host "Instalação concluída." -ForegroundColor Green
Write-Host "Nó local: $nodePath"
Write-Host "Pesos: $modelPath"
Write-Host "Feche e abra o ComfyUI novamente e depois reinicie o DevForge."
Write-Host "Na primeira geração, o TripoSR baixa pesos públicos do DINO ViT-B/16 do Hugging Face."
Write-Host "Nenhuma chave de API é usada."
if ($ramGb -le 8) {
    Write-Warning "No primeiro teste, gere com o navegador/ATLAS fechados e não execute a geração 2D ao mesmo tempo."
}
 }
        )
        if ($packages.Count -gt 0) {
            Write-Host "Instalando somente: $($packages -join ', ')"
            & $python -m pip install --disable-pip-version-check --upgrade-strategy only-if-needed @packages
            if ($LASTEXITCODE -ne 0) { throw "Falha ao instalar dependências. O ComfyUI original não foi removido." }
        }
        else {
            Write-Host "As dependências principais já estão instaladas." -ForegroundColor Green
        }
    }
    finally {
        Pop-Location
    }
}
finally {
    Remove-Item -LiteralPath $probePath -Force -ErrorAction SilentlyContinue
}

Write-Host "Instalando o nó local TripoSR..." -ForegroundColor Cyan
$nodePath = Join-Path $customNodes "ComfyUI-DevForge-TripoSR"
$marker = Join-Path $nodePath ".devforge-triposr-installed"
if ((Test-Path $nodePath) -and -not (Test-Path $marker)) {
    throw "A pasta '$nodePath' já existe e não foi criada por este instalador. Renomeie-a antes de continuar."
}
if (Test-Path $nodePath) {
    Remove-Item -LiteralPath $nodePath -Recurse -Force
}
New-Item -ItemType Directory -Path $nodePath -Force | Out-Null
# Mark the folder as managed before downloading so an interrupted install can be safely rerun.
Set-Content -LiteralPath $marker -Value "Managed by DevForge TripoSR installer" -Encoding UTF8

$tempRoot = Join-Path $env:TEMP ("DevForge-TripoSR-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $tempRoot -Force | Out-Null
$zipPath = Join-Path $tempRoot "triposr-node.zip"
try {
    $repoArchive = "https://codeload.github.com/RobertBeckebans/ComfyUI_TripoSR/zip/0f34b3b6b57296051a73a747dfd76006b022ad74"
    Invoke-WebRequest -Uri $repoArchive -OutFile $zipPath -UseBasicParsing
    Expand-Archive -LiteralPath $zipPath -DestinationPath $tempRoot -Force
    $sourceRoot = Get-ChildItem -LiteralPath $tempRoot -Directory | Where-Object { $_.Name -like "ComfyUI_TripoSR-*" } | Select-Object -First 1
    if (-not $sourceRoot) { throw "O pacote TripoSR baixado não contém a pasta esperada." }
    Copy-Item -Path (Join-Path $sourceRoot.FullName "*") -Destination $nodePath -Recurse -Force

    $nodeInit = Join-Path $nodePath "__init__.py"
    $initText = Get-Content -LiteralPath $nodeInit -Raw
    $cpuFallback = '(?m)^[ \t]*if not torch\.cuda\.is_available\(\):\r?\n[ \t]*device = "cpu"\r?\n'
    $fallbackCount = [regex]::Matches($initText, $cpuFallback).Count
    if ($fallbackCount -eq 2) {
        $initText = [regex]::Replace($initText, $cpuFallback, "")
        Set-Content -LiteralPath $nodeInit -Value $initText -Encoding UTF8
    }
    elseif ($fallbackCount -ne 0) {
        throw "A versão baixada do nó mudou e a adaptação DirectML não pôde ser aplicada com segurança."
    }

    # ComfyUI 0.3.x does not include comfy_api.latest. Use the legacy custom
    # node type protocol and pass trimesh objects directly to the GLB exporter.
    $meshImportPattern = '(?m)^from comfy_api\.latest\._util\.geometry_types import MESH\r?\n'
    $initText = [regex]::Replace($initText, $meshImportPattern, "")
    $initText = $initText.Replace("RETURN_TYPES = (MESH,)", 'RETURN_TYPES = ("MESH",)')
    $initText = $initText.Replace("return (mesh_out,)", "return (meshes,)")
    if ($initText.Contains("comfy_api.latest._util.geometry_types") -or
        $initText.Contains("RETURN_TYPES = (MESH,)") -or
        $initText.Contains("return (mesh_out,)")) {
        throw "Não consegui adaptar o nó TripoSR para a API legada do ComfyUI."
    }
    Set-Content -LiteralPath $nodeInit -Value $initText -Encoding UTF8

    $systemPath = Join-Path $nodePath "tsr\system.py"
    $systemText = Get-Content -LiteralPath $systemPath -Raw
    $systemText = [regex]::Replace($systemText, $meshImportPattern, "")
    $legacyMeshMethod = '(?ms)^    def trimesh_list_to_comfy_mesh\(self, meshes\):.*?(?=^    def trimesh_list_to_comfy_mesh_with_colors\(self, meshes\):)'
    if ([regex]::IsMatch($systemText, $legacyMeshMethod)) {
        $systemText = [regex]::Replace($systemText, $legacyMeshMethod, "    def trimesh_list_to_comfy_mesh(self, meshes):" + [Environment]::NewLine + "        return meshes" + [Environment]::NewLine + [Environment]::NewLine)
    }
    $legacyColorMethod = '(?ms)^    def trimesh_list_to_comfy_mesh_with_colors\(self, meshes\):.*\z'
    if ([regex]::IsMatch($systemText, $legacyColorMethod)) {
        $systemText = [regex]::Replace($systemText, $legacyColorMethod, "    def trimesh_list_to_comfy_mesh_with_colors(self, meshes):" + [Environment]::NewLine + "        return meshes" + [Environment]::NewLine)
    }
    if ($systemText.Contains("comfy_api.latest._util.geometry_types")) {
        throw "Não consegui remover a dependência da nova API de geometria do ComfyUI."
    }
    Set-Content -LiteralPath $systemPath -Value $systemText -Encoding UTF8

    $isoPath = Join-Path $nodePath "tsr\models\isosurface.py"
    $isoText = Get-Content -LiteralPath $isoPath -Raw
    $oldTensorConvert = "level.detach().cpu() if level.is_cuda else level.detach()"
    if ($isoText.Contains($oldTensorConvert)) {
        $isoText = $isoText.Replace($oldTensorConvert, "level.detach().cpu()")
        Set-Content -LiteralPath $isoPath -Value $isoText -Encoding UTF8
    }
    elseif (-not $isoText.Contains("level.detach().cpu().numpy()")) {
        throw "A conversão da malha mudou no nó baixado; não apliquei uma correção incerta."
    }

    $exportNodeSource = Join-Path (Split-Path -Parent $PSScriptRoot) "Tools\ComfyUI-DevForge3D\__init__.py"
    if (-not (Test-Path $exportNodeSource)) {
        throw "O nó exportador GLB do DevForge não foi encontrado: $exportNodeSource"
    }
    Copy-Item -LiteralPath $exportNodeSource -Destination (Join-Path $nodePath "devforge_glb.py") -Force

    $loader = Get-Content -LiteralPath $nodeInit -Raw
    if (-not $loader.Contains("from .devforge_glb import NODE_CLASS_MAPPINGS as DEVFORGE_GLB_NODES")) {
        $nl = [Environment]::NewLine
        $loader += $nl + "from .devforge_glb import NODE_CLASS_MAPPINGS as DEVFORGE_GLB_NODES" + $nl
        $loader += "from .devforge_glb import NODE_DISPLAY_NAME_MAPPINGS as DEVFORGE_GLB_NAMES" + $nl
        $loader += "NODE_CLASS_MAPPINGS.update(DEVFORGE_GLB_NODES)" + $nl
        $loader += "NODE_DISPLAY_NAME_MAPPINGS.update(DEVFORGE_GLB_NAMES)" + $nl
        Set-Content -LiteralPath $nodeInit -Value $loader -Encoding UTF8
    }
    Set-Content -LiteralPath $marker -Value "Installed by DevForge 0.5.7" -Encoding UTF8
}
finally {
    Remove-Item -LiteralPath $tempRoot -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host "Baixando os pesos TripoSR (1,68 GB)..." -ForegroundColor Cyan
$modelDirectory = Join-Path $ComfyRoot "models\checkpoints\TripoSR"
New-Item -ItemType Directory -Path $modelDirectory -Force | Out-Null
$modelPath = Join-Path $modelDirectory "model.ckpt"
$expectedSha = "429e2c6b22a0923967459de24d67f05962b235f79cde6b032aa7ed2ffcd970ee"
$expectedBytes = 1677246742

$needsDownload = $true
if (Test-Path $modelPath) {
    $existingLength = (Get-Item -LiteralPath $modelPath).Length
    if ($existingLength -eq $expectedBytes) {
        $existing = Get-FileHash -LiteralPath $modelPath -Algorithm SHA256
        if ($existing.Hash.ToLowerInvariant() -eq $expectedSha) {
            $needsDownload = $false
            Write-Host "Os pesos TripoSR já estão instalados e íntegros." -ForegroundColor Green
        }
        else {
            Write-Warning "O arquivo TripoSR existente não passou na verificação SHA-256. Ele será substituído."
            Remove-Item -LiteralPath $modelPath -Force
        }
    }
    elseif ($existingLength -gt $expectedBytes) {
        Write-Warning "O arquivo TripoSR é maior que o esperado e será baixado novamente."
        Remove-Item -LiteralPath $modelPath -Force
    }
    else {
        Write-Host "Foi encontrado um download parcial de $existingLength bytes. O curl tentará continuar de onde parou." -ForegroundColor Yellow
    }
}

if ($needsDownload) {
    $curl = Join-Path $env:SystemRoot "System32\curl.exe"
    if (-not (Test-Path $curl)) { throw "O curl.exe não foi encontrado no Windows. Não consegui baixar os pesos com retomada." }
    $modelUrl = "https://huggingface.co/stabilityai/TripoSR/resolve/main/model.ckpt"
    & $curl -L --fail --retry 5 --retry-delay 2 --continue-at - $modelUrl -o $modelPath
    if ($LASTEXITCODE -ne 0) { throw "O download dos pesos TripoSR falhou. Execute o instalador novamente para retomar." }
    $actualLength = (Get-Item -LiteralPath $modelPath).Length
    if ($actualLength -ne $expectedBytes) {
        throw "O arquivo baixado tem tamanho inesperado ($actualLength bytes). Execute o instalador novamente para retomar."
    }
    $actualSha = (Get-FileHash -LiteralPath $modelPath -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($actualSha -ne $expectedSha) {
        Remove-Item -LiteralPath $modelPath -Force
        throw "A verificação SHA-256 dos pesos falhou. O arquivo incompleto foi removido."
    }
}

Write-Host ""
Write-Host "Instalação concluída." -ForegroundColor Green
Write-Host "Nó local: $nodePath"
Write-Host "Pesos: $modelPath"
Write-Host "Feche e abra o ComfyUI novamente e depois reinicie o DevForge."
Write-Host "Na primeira geração, o TripoSR baixa pesos públicos do DINO ViT-B/16 do Hugging Face."
Write-Host "Nenhuma chave de API é usada."
if ($ramGb -le 8) {
    Write-Warning "No primeiro teste, gere com o navegador/ATLAS fechados e não execute a geração 2D ao mesmo tempo."
}
