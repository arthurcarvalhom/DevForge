$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$testRoot = Join-Path $env:TEMP ('DevForge-Export-' + [guid]::NewGuid().ToString('N'))
$dataRoot = Join-Path $testRoot 'data'
$storageRoot = Join-Path $testRoot 'uploads'
$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 0)
$server = $null
$oldHost = $env:HOST
$oldPort = $env:PORT
$oldData = $env:DEVFORGE_DATA_DIR
$oldStorage = $env:DEVFORGE_STORAGE_DIR

function Assert-True([bool]$condition, [string]$message) {
  if (-not $condition) { throw $message }
}


function New-GlbFixture([string]$Json) {
  $jsonBytes = [System.Text.Encoding]::UTF8.GetBytes($Json)
  $padding = (4 - ($jsonBytes.Length % 4)) % 4
  if ($padding -gt 0) { $jsonBytes = $jsonBytes + [byte[]](@(32) * $padding) }
  $glb = New-Object byte[] (20 + $jsonBytes.Length)
  [byte[]]$magic = [System.Text.Encoding]::ASCII.GetBytes('glTF')
  [Array]::Copy($magic, 0, $glb, 0, 4)
  [Array]::Copy([BitConverter]::GetBytes([UInt32]2), 0, $glb, 4, 4)
  [Array]::Copy([BitConverter]::GetBytes([UInt32]$glb.Length), 0, $glb, 8, 4)
  [Array]::Copy([BitConverter]::GetBytes([UInt32]$jsonBytes.Length), 0, $glb, 12, 4)
  $glb[16] = 0x4A
  $glb[17] = 0x53
  $glb[18] = 0x4F
  $glb[19] = 0x4E
  [Array]::Copy($jsonBytes, 0, $glb, 20, $jsonBytes.Length)
  return ,$glb
}

function Upload-Asset([string]$baseUrl, [string]$projectId, [string]$path, [string]$name, [string]$category, [string]$mime) {
  $headers = @{ 'x-file-name' = $name; 'x-asset-category' = $category; 'x-asset-description' = 'Asset criado pelo teste automatizado.' }
  $result = Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/projects/' + $projectId + '/assets') -Headers $headers -ContentType $mime -InFile $path
  return $result.asset
}

try {
  New-Item -ItemType Directory -Force -Path $testRoot, $dataRoot, $storageRoot | Out-Null
  $listener.Start()
  $port = $listener.LocalEndpoint.Port
  $listener.Stop()
  $env:HOST = '127.0.0.1'
  $env:PORT = [string]$port
  $env:DEVFORGE_DATA_DIR = $dataRoot
  $env:DEVFORGE_STORAGE_DIR = $storageRoot
  $baseUrl = 'http://127.0.0.1:' + $port

  $stdout = Join-Path $testRoot 'server.stdout.log'
  $stderr = Join-Path $testRoot 'server.stderr.log'
  $node = (Get-Command node).Source
  $serverFile = Join-Path $repoRoot 'src\server.js'
  $server = Start-Process -FilePath $node -ArgumentList @('"' + $serverFile + '"') -WorkingDirectory $repoRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput $stdout -RedirectStandardError $stderr

  $ready = $false
  for ($i = 0; $i -lt 40; $i++) {
    if ($server.HasExited) {
      $details = if (Test-Path $stderr) { Get-Content $stderr -Raw } else { '' }
      throw ('O servidor encerrou antes de iniciar. ' + $details)
    }
    try {
      $health = Invoke-RestMethod -Uri ($baseUrl + '/api/health') -TimeoutSec 2
      if ($health.name -eq 'DevForge') { $ready = $true; break }
    } catch {
      Start-Sleep -Milliseconds 400
    }
  }
  Assert-True $ready 'O servidor de teste não ficou pronto.'
  Assert-True ((Invoke-RestMethod -Uri ($baseUrl + '/api/health')).version -eq '0.5.68') 'A API não informou a versão 0.5.68.'
  $dialogueHtml = Get-Content (Join-Path $repoRoot 'public\index.html') -Raw
  $dialogueScript = Get-Content (Join-Path $repoRoot 'public\app.js') -Raw
  Assert-True ($dialogueHtml.Contains('id="content-dialogue-nodes"')) 'O formulário não contém a lista visual de falas.'
  Assert-True ($dialogueHtml.Contains('id="content-dialogue-participants"')) 'O formulário não contém a lista de participantes.'
  Assert-True ($dialogueHtml.Contains('id="content-dialogue-flow"')) 'O formulário não contém o mapa visual das ramificações.'
  Assert-True ($dialogueHtml.Contains('id="content-dialogue-analysis"')) 'O formulário não contém a análise automática do diálogo.'
  Assert-True ($dialogueHtml.Contains('id="content-dialogue-preview-start"')) 'O formulário não contém o botão de prévia jogável.'
  Assert-True ($dialogueHtml.Contains('id="content-dialogue-preview"')) 'O formulário não contém o painel da prévia jogável.'
  Assert-True ($dialogueScript.Contains('function startDialoguePreview')) 'A interface não inicia a prévia de diálogos.'
  Assert-True ($dialogueScript.Contains('function handleDialoguePreviewAction')) 'A interface não trata escolhas e navegação da prévia.'
  Assert-True ($dialogueScript.Contains('function resetDialoguePreview')) 'A interface não limpa o estado da prévia ao fechar ou trocar de conteúdo.'
  Assert-True ($dialogueScript.Contains('function renderDialogueFlowAnalysis')) 'A interface não possui a análise automática do fluxo.'
  Assert-True ($dialogueScript.Contains('function handleDialogueAnalysisNavigation')) 'A análise não permite localizar os campos com problemas.'
  Assert-True ($dialogueScript.Contains('function renderDialogueFlowGraph')) 'A interface não possui o renderizador do mapa de fluxo.'
  Assert-True ($dialogueScript.Contains('function handleDialogueFlowNavigation')) 'O mapa não permite localizar uma fala no editor.'
  Assert-True ($dialogueScript.Contains('function renderDialogueEditor')) 'A interface não possui o renderizador visual de diálogos.'
  Assert-True ($dialogueScript.Contains('function handleDialogueEditorAction')) 'A interface não possui ações para adicionar/remover nós e escolhas.'
  Assert-True ($dialogueScript.Contains('function readDialogueEditorData')) 'A interface não coleta dados dos cartões visuais.'


  $projectJson = @{ name = 'Export Smoke'; description = 'Projeto temporário para validar o ZIP.' } | ConvertTo-Json -Compress
  $projectResult = Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/projects') -ContentType 'application/json' -Body $projectJson
  $projectId = $projectResult.project.id
  Assert-True ([bool]$projectId) 'O projeto temporário não foi criado.'

  $modelV1Path = Join-Path $testRoot 'model-v1.glb'
  $modelV2Path = Join-Path $testRoot 'model-v2.glb'
  $imagePath = Join-Path $testRoot 'reference.png'
  $modelV1Json = '{"asset":{"version":"2.0"},"scene":0,"scenes":[{"nodes":[0]}],"nodes":[{"mesh":0}],"meshes":[{"primitives":[{"attributes":{"POSITION":0}}]}],"accessors":[{"count":3,"type":"VEC3","componentType":5126}],"materials":[{}]}'
  $modelV2Json = '{"asset":{"version":"2.0"},"scene":0,"scenes":[{"nodes":[0,1]}],"nodes":[{"mesh":0},{"mesh":1}],"meshes":[{"primitives":[{"attributes":{"POSITION":0}}]},{"primitives":[{"attributes":{"POSITION":0}}]}],"accessors":[{"count":6,"type":"VEC3","componentType":5126}],"materials":[{},{}]}'
  $modelV1 = New-GlbFixture $modelV1Json
  $modelV2 = New-GlbFixture $modelV2Json
  $image = [byte[]](137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 128, 0, 0, 0, 64)
  [System.IO.File]::WriteAllBytes($modelV1Path, $modelV1)
  [System.IO.File]::WriteAllBytes($modelV2Path, $modelV2)
  [System.IO.File]::WriteAllBytes($imagePath, $image)

  $modelAsset = Upload-Asset $baseUrl $projectId $modelV1Path 'smoke-model.glb' 'Modelos 3D' 'model/gltf-binary'
  $imageAsset = Upload-Asset $baseUrl $projectId $imagePath 'smoke-reference.png' 'Imagens' 'image/png'
  Assert-True ([bool]$modelAsset.id) 'O upload do modelo falhou.'
  Assert-True ([bool]$imageAsset.id) 'O upload da imagem falhou.'
  Assert-True ([bool]$modelAsset.versions[0].technicalMetadata.available) 'O upload não extraiu os metadados do GLB inicial.'
  Assert-True ([int]$modelAsset.versions[0].technicalMetadata.meshCount -eq 1) 'A contagem de meshes do GLB inicial está incorreta.'
  Assert-True ([int]$modelAsset.versions[0].technicalMetadata.vertexCount -eq 3) 'A contagem de vértices do GLB inicial está incorreta.'
  Assert-True ([int]$imageAsset.versions[0].technicalMetadata.width -eq 128) 'A largura da imagem PNG não foi identificada.'
  Assert-True ([int]$imageAsset.versions[0].technicalMetadata.height -eq 64) 'A altura da imagem PNG não foi identificada.'

  $versionHeaders = @{ 'x-file-name' = 'smoke-model-v2.glb'; 'x-version-note' = 'Versao atual de teste' }
  $versionResult = Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/assets/' + $modelAsset.id + '/versions') -Headers $versionHeaders -ContentType 'model/gltf-binary' -InFile $modelV2Path
  Assert-True ([int]$versionResult.asset.currentVersion -eq 2) 'A segunda versão não ficou ativa.'
  Assert-True ([int]$versionResult.version.technicalMetadata.meshCount -eq 2) 'Os metadados da segunda versão do GLB não foram atualizados.'
  Assert-True ([int]$versionResult.version.technicalMetadata.vertexCount -eq 6) 'A contagem de vértices da segunda versão está incorreta.'

  $itemObject = @{
    projectId = $projectId
    type = 'weapon'
    subtype = 'sword'
    name = 'Espada Export Smoke'
    description = 'Item de teste do Export Center.'
    rarity = 'rare'
    stats = @{ damage = 42; attackSpeed = 1.25; range = 1.8; weight = 3.5; criticalChance = 10 }
    visual = @{ materials = 'Aço'; colors = 'Prateado'; details = 'Teste automatizado' }
    requirements = @{ level = 1; strength = 2; dexterity = 0; intelligence = 0 }
    linkedAssetId = $modelAsset.id
    linkedImageAssetId = $imageAsset.id
    generationBaseImageAssetId = $imageAsset.id
  }
  $itemJson = $itemObject | ConvertTo-Json -Depth 8 -Compress
  $itemResult = Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content') -ContentType 'application/json' -Body $itemJson
  Assert-True ([bool]$itemResult.item.id) 'O item de Game Content não foi criado.'


  $duplicateOne = Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content/' + $itemResult.item.id + '/duplicate')
  Assert-True ([bool]$duplicateOne.item.id) 'A duplicação não criou um identificador.'
  Assert-True ($duplicateOne.item.id -ne $itemResult.item.id) 'A cópia reutilizou o identificador do item original.'
  Assert-True ($duplicateOne.item.name -eq 'Espada Export Smoke (Cópia)') 'O nome da primeira cópia está incorreto.'
  Assert-True ($duplicateOne.item.folderPath -ne $itemResult.item.folderPath) 'A cópia não recebeu uma pasta própria.'
  Assert-True ([int]$duplicateOne.item.stats.damage -eq 42) 'A cópia não preservou os atributos de gameplay.'
  Assert-True ($duplicateOne.item.visual.materials -eq 'Aço') 'A cópia não preservou os detalhes visuais.'
  Assert-True ($duplicateOne.item.linkedAssetId -eq $modelAsset.id) 'A cópia perdeu o vínculo com o modelo.'
  Assert-True ($duplicateOne.item.linkedImageAssetId -eq $imageAsset.id) 'A cópia perdeu o vínculo com a imagem.'
  Assert-True ($duplicateOne.item.generationBaseImageAssetId -eq $imageAsset.id) 'A cópia perdeu o vínculo com a imagem-base.'

  $duplicateTwo = Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content/' + $itemResult.item.id + '/duplicate')
  Assert-True ($duplicateTwo.item.name -eq 'Espada Export Smoke (Cópia 2)') 'A duplicação não criou um nome exclusivo para a cópia seguinte.'
  $cloneUpdate = @{ stats = @{ damage = 55 } } | ConvertTo-Json -Depth 5 -Compress
  Invoke-RestMethod -Method Patch -Uri ($baseUrl + '/api/game-content/' + $duplicateOne.item.id) -ContentType 'application/json' -Body $cloneUpdate | Out-Null
  $itemsAfterCloneEdit = Invoke-RestMethod -Uri ($baseUrl + '/api/game-content')
  $originalAfterCloneEdit = @($itemsAfterCloneEdit.items | Where-Object { $_.id -eq $itemResult.item.id })[0]
  $cloneAfterEdit = @($itemsAfterCloneEdit.items | Where-Object { $_.id -eq $duplicateOne.item.id })[0]
  Assert-True ([int]$originalAfterCloneEdit.stats.damage -eq 42) 'Editar a cópia alterou o dano do item original.'
  Assert-True ([int]$cloneAfterEdit.stats.damage -eq 55) 'A alteração de dano da cópia não foi salva.'
  Assert-True ($originalAfterCloneEdit.name -eq 'Espada Export Smoke') 'O nome do item original foi alterado durante a duplicação.'
  Invoke-RestMethod -Method Delete -Uri ($baseUrl + '/api/game-content/' + $duplicateOne.item.id) | Out-Null
  Invoke-RestMethod -Method Delete -Uri ($baseUrl + '/api/game-content/' + $duplicateTwo.item.id) | Out-Null
  $itemsAfterCloneCleanup = Invoke-RestMethod -Uri ($baseUrl + '/api/game-content')
  Assert-True (@($itemsAfterCloneCleanup.items).Count -eq 1) 'A limpeza das cópias de teste alterou o catálogo original.'

  Add-Type -AssemblyName System.IO.Compression.FileSystem

  $defaultZip = Join-Path $testRoot 'current-only.zip'
  Invoke-WebRequest -UseBasicParsing -Uri ($baseUrl + '/api/projects/' + $projectId + '/export') -OutFile $defaultZip | Out-Null
  Assert-True (Test-Path $defaultZip) 'A exportação padrão não criou o ZIP.'

  $defaultFolder = Join-Path $testRoot 'default'
  [System.IO.Compression.ZipFile]::ExtractToDirectory($defaultZip, $defaultFolder)
  $manifestPath = Join-Path $defaultFolder 'manifest.json'
  $manifest = Get-Content $manifestPath -Raw | ConvertFrom-Json
  Assert-True ($manifest.format -eq 'devforge-project-package') 'Formato do manifesto inválido.'
  Assert-True ([int]$manifest.summary.gameContentCount -eq 1) 'O manifesto não incluiu o item de jogo.'
  Assert-True ([int]$manifest.summary.assetCount -eq 2) 'O manifesto não incluiu os dois assets.'
  Assert-True ([bool]$manifest.summary.binaryFilesIncluded) 'O manifesto não confirmou os arquivos binários.'

  $defaultModel = @($manifest.assets | Where-Object { $_.id -eq $modelAsset.id })[0]
  Assert-True (@($defaultModel.versions).Count -eq 1) 'A exportação padrão incluiu mais de uma versão.'
  Assert-True ([int]$defaultModel.versions[0].version -eq 2) 'A exportação padrão não selecionou a versão atual.'
  $exportedModelPath = Join-Path $defaultFolder ($defaultModel.versions[0].file -replace '/', '\')
  Assert-True (Test-Path $exportedModelPath) 'O arquivo GLB não está dentro do pacote.'
  $exportedBytes = [System.IO.File]::ReadAllBytes($exportedModelPath)
  Assert-True ([Convert]::ToBase64String($exportedBytes) -eq [Convert]::ToBase64String($modelV2)) 'O conteúdo do GLB exportado foi alterado.'

  $exportedItem = @($manifest.gameContent | Where-Object { $_.id -eq $itemResult.item.id })[0]
  Assert-True ($exportedItem.linkedAssetId -eq $modelAsset.id) 'O vínculo com o modelo 3D foi perdido.'
  Assert-True ($exportedItem.linkedImageAssetId -eq $imageAsset.id) 'O vínculo com a imagem foi perdido.'
  Assert-True ($exportedItem.generationBaseImageAssetId -eq $imageAsset.id) 'O vínculo com a imagem-base foi perdido.'
  Assert-True (Test-Path (Join-Path $defaultFolder 'game-content.csv')) 'O CSV não foi incluído.'
  Assert-True (Test-Path (Join-Path $defaultFolder 'README.txt')) 'O README do pacote não foi incluído.'

  $unrealFolder = Join-Path $defaultFolder 'unreal'
  $unrealCsvPath = Join-Path $unrealFolder 'GameContent.csv'
  $unrealHeaderPath = Join-Path $unrealFolder 'FDevForgeGameContentRow.h'
  $unrealMapPath = Join-Path $unrealFolder 'AssetMapping.csv'
  $unrealGuidePath = Join-Path $unrealFolder 'README-IMPORT.txt'
  $unrealImporterPath = Join-Path $unrealFolder 'ImportDevForgePackage.py'
  $pluginRoot = Join-Path $unrealFolder 'plugin\DevForgeImporter'
  $pluginDescriptorPath = Join-Path $pluginRoot 'DevForgeImporter.uplugin'
  $pluginHeaderPath = Join-Path $pluginRoot 'Source\DevForgeImporter\Public\FDevForgeGameContentRow.h'
  Assert-True (Test-Path $unrealCsvPath) 'O preset Unreal não incluiu GameContent.csv.'
  Assert-True (Test-Path $unrealHeaderPath) 'O preset Unreal não incluiu o header C++.'
  Assert-True (Test-Path $unrealMapPath) 'O preset Unreal não incluiu o mapa dos assets.'
  Assert-True (Test-Path $unrealGuidePath) 'O preset Unreal não incluiu as instruções.'
  Assert-True (Test-Path $unrealImporterPath) 'O preset Unreal não incluiu o importador Python.'
  Assert-True (Test-Path $pluginDescriptorPath) 'O preset Unreal não incluiu o plugin C++.'
  Assert-True (Test-Path $pluginHeaderPath) 'O plugin Unreal não incluiu a estrutura C++ da DataTable.'

  $pluginDescriptor = Get-Content $pluginDescriptorPath -Raw | ConvertFrom-Json
  Assert-True ($pluginDescriptor.Modules[0].Name -eq 'DevForgeImporter') 'O plugin Unreal está com módulo incorreto.'
  $pluginHeader = Get-Content $pluginHeaderPath -Raw
  Assert-True ($pluginHeader.Contains('TSoftObjectPtr<UObject> ModelAsset')) 'A estrutura não declara a referência soft do modelo.'
  Assert-True ($pluginHeader.Contains('TSoftObjectPtr<UTexture2D> ImageAsset')) 'A estrutura não declara a referência soft da imagem.'
  $unrealHeader = Get-Content $unrealHeaderPath -Raw
  Assert-True ($unrealHeader.Contains('FTableRowBase')) 'O header exportado não deriva de FTableRowBase.'
  Assert-True ($unrealHeader.Contains('TSoftObjectPtr<UObject> ModelAsset')) 'O header exportado não declara a referência soft do modelo.'
  $normalizedPluginHeader = $pluginHeader.Replace(([string][char]13 + [string][char]10), [string][char]10)
  $normalizedExportHeader = $unrealHeader.Replace(([string][char]13 + [string][char]10), [string][char]10)
  Assert-True ($normalizedPluginHeader -eq $normalizedExportHeader) 'O header do plugin difere do header exportado.'
  $importerSource = Get-Content $unrealImporterPath -Raw
  Assert-True ($importerSource.Contains('fill_from_csv_file')) 'O importador não cria/preenche a DataTable.'
  Assert-True ($importerSource.Contains('import_asset_tasks')) 'O importador não usa tarefas de importação de assets.'

  $unrealRows = @(Import-Csv -Path $unrealCsvPath -Delimiter ',' -Encoding utf8)
  Assert-True ($unrealRows.Count -eq 1) 'O CSV da Unreal não tem uma linha por item.'
  Assert-True ($unrealRows[0].Name -like 'Espada_Export_Smoke_*') 'A coluna Name não gerou a chave estável esperada.'
  Assert-True ($unrealRows[0].DevForgeId -eq $itemResult.item.id) 'DevForgeId não corresponde ao item original.'
  Assert-True ([double]::Parse($unrealRows[0].Damage, [Globalization.CultureInfo]::InvariantCulture) -eq 42) 'O dano não foi exportado corretamente.'
  Assert-True ($unrealRows[0].ModelAssetId -eq $modelAsset.id) 'O CSV da Unreal perdeu o ID do modelo.'
  Assert-True ($unrealRows[0].ImageAssetId -eq $imageAsset.id) 'O CSV da Unreal perdeu o ID da imagem.'
  Assert-True ($unrealRows[0].PSObject.Properties.Name -contains 'ModelAsset') 'O CSV da Unreal nao incluiu ModelAsset.'
  Assert-True ($unrealRows[0].PSObject.Properties.Name -contains 'GenerationBaseImageAsset') 'O CSV da Unreal nao incluiu GenerationBaseImageAsset.'

  $unrealHeader = Get-Content $unrealHeaderPath -Raw
  Assert-True ($unrealHeader.Contains('struct DEVFORGEIMPORTER_API FDevForgeGameContentRow : public FTableRowBase')) 'O header Unreal não deriva de FTableRowBase.'
  Assert-True ($unrealHeader.Contains('float Damage')) 'O header Unreal não declara o campo Damage.'
  Assert-True ($unrealHeader.Contains('FString ModelAssetId')) 'O header Unreal não declara o campo ModelAssetId.'

  $unrealMapRows = @(Import-Csv -Path $unrealMapPath -Delimiter ',' -Encoding utf8)
  Assert-True (($unrealMapRows | Where-Object { $_.AssetId -eq $modelAsset.id -and $_.IsCurrent -eq 'true' }).Count -eq 1) 'O mapa Unreal não identifica a versão atual do modelo.'
  Assert-True (($unrealMapRows | Where-Object { $_.AssetId -eq $imageAsset.id }).Count -eq 1) 'O mapa Unreal não inclui a imagem de referência.'
  $csv = [System.IO.File]::ReadAllText((Join-Path $defaultFolder 'game-content.csv'))
  Assert-True ($csv.Contains('Espada Export Smoke')) 'O CSV não contém o item de teste.'

  $historyZip = Join-Path $testRoot 'with-history.zip'
  Invoke-WebRequest -UseBasicParsing -Uri ($baseUrl + '/api/projects/' + $projectId + '/export?history=true') -OutFile $historyZip | Out-Null
  $historyFolder = Join-Path $testRoot 'history'
  [System.IO.Compression.ZipFile]::ExtractToDirectory($historyZip, $historyFolder)
  $historyManifest = Get-Content (Join-Path $historyFolder 'manifest.json') -Raw | ConvertFrom-Json
  $historyModel = @($historyManifest.assets | Where-Object { $_.id -eq $modelAsset.id })[0]
  Assert-True (@($historyModel.versions).Count -eq 2) 'O histórico completo não incluiu as duas versões.'
  Assert-True ([bool]$historyManifest.summary.includesVersionHistory) 'O manifesto não registrou a opção de histórico.'
  foreach ($version in @($historyModel.versions)) {
    $versionFile = Join-Path $historyFolder ($version.file -replace '/', '\')
    Assert-True (Test-Path $versionFile) ('Arquivo de versão ausente: ' + $version.file)
  }

  $archive = [System.IO.Compression.ZipFile]::OpenRead($defaultZip)
  try {
    $entryNames = @($archive.Entries | ForEach-Object { $_.FullName })
    Assert-True ($entryNames -notcontains '.env') 'O ZIP incluiu .env indevidamente.'
    Assert-True ($entryNames -notcontains 'data/db.json') 'O ZIP incluiu o banco local indevidamente.'
  } finally {
    $archive.Dispose()
  }

  $restorePayload = @{ version = 1 } | ConvertTo-Json -Compress
  $restored = Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/assets/' + $modelAsset.id + '/restore-version') -ContentType 'application/json' -Body $restorePayload
  Assert-True ([int]$restored.asset.currentVersion -eq 3) 'A restauração não criou uma nova versão atual.'
  Assert-True ([int]$restored.asset.versionCount -eq 3) 'A restauração não preservou o histórico completo.'
  Assert-True ([int]$restored.restoredFromVersion -eq 1) 'A resposta não identificou a versão de origem.'
  Assert-True ($restored.version.note -eq 'Restaurada a partir da v1') 'A nota da versão restaurada está incorreta.'
  $restoredPath = Join-Path $storageRoot $restored.version.storageName
  Assert-True (Test-Path $restoredPath) 'O arquivo restaurado não foi criado no armazenamento.'
  $restoredBytes = [System.IO.File]::ReadAllBytes($restoredPath)
  Assert-True ([Convert]::ToBase64String($restoredBytes) -eq [Convert]::ToBase64String($modelV1)) 'A restauração não preservou os bytes da versão original.'
  $duplicateRestorePayload = @{ version = 3 } | ConvertTo-Json -Compress
  try {
    Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/assets/' + $modelAsset.id + '/restore-version') -ContentType 'application/json' -Body $duplicateRestorePayload | Out-Null
    throw 'A API aceitou restaurar a versão que já está ativa.'
  } catch {
    if ($_.Exception.Message -eq 'A API aceitou restaurar a versão que já está ativa.') { throw }
    Assert-True ($_.Exception.Response.StatusCode.value__ -eq 409) 'A restauração da versão já ativa deveria retornar HTTP 409.'
  }

  $duplicates = Invoke-RestMethod -Uri ($baseUrl + '/api/assets/duplicates?projectId=' + $projectId)
  Assert-True ([int]$duplicates.summary.filesScanned -eq 4) 'A comparação não verificou todas as quatro versões/arquivos.'
  Assert-True ([int]$duplicates.summary.duplicateGroups -eq 1) 'A comparação não identificou o grupo de arquivos idênticos.'
  Assert-True ([int]$duplicates.summary.duplicateCopies -eq 1) 'A comparação calculou incorretamente as cópias redundantes.'
  Assert-True ([long]$duplicates.summary.reclaimableBytes -eq $modelV1.Length) 'O espaço potencialmente recuperável foi calculado incorretamente.'
  Assert-True (@($duplicates.duplicates[0].copies | Where-Object { $_.assetId -eq $modelAsset.id }).Count -eq 2) 'O relatório não identificou as duas versões duplicadas do mesmo asset.'
  $orphanPath = Join-Path $storageRoot 'orphan-smoke.bin'
  $orphanBytes = [byte[]](0x4F, 0x52, 0x50, 0x48, 0x41, 0x4E)
  [System.IO.File]::WriteAllBytes($orphanPath, $orphanBytes)
  $orphanReport = Invoke-RestMethod -Uri ($baseUrl + '/api/assets/orphans')
  Assert-True ([int]$orphanReport.summary.filesScanned -eq 5) 'A auditoria não contou todos os arquivos no armazenamento.'
  Assert-True ([int]$orphanReport.summary.orphanCount -eq 1) 'A auditoria não identificou o arquivo sem vínculo.'
  Assert-True ([long]$orphanReport.summary.orphanBytes -eq $orphanBytes.Length) 'A auditoria calculou incorretamente o tamanho dos arquivos sem vínculo.'
  Assert-True ($orphanReport.orphans[0].fileName -eq 'orphan-smoke.bin') 'A auditoria retornou o arquivo incorreto.'
  Assert-True (Test-Path $orphanPath) 'A auditoria de órfãos alterou ou removeu o arquivo original.'
  $backupSummary = Invoke-RestMethod -Uri ($baseUrl + '/api/backup/summary')
  Assert-True ([int]$backupSummary.summary.projectCount -eq 1) 'O resumo do backup não contou o projeto.'
  Assert-True ([int]$backupSummary.summary.assetCount -eq 2) 'O resumo do backup não contou os assets.'
  Assert-True ([int]$backupSummary.summary.gameContentCount -eq 1) 'O resumo do backup não contou o Game Content.'
  Assert-True ([int]$backupSummary.summary.storageFileCount -eq 5) 'O resumo do backup não contou todos os arquivos físicos.'
  Assert-True ([bool]$backupSummary.summary.withinLimit) 'O backup de teste deveria ficar abaixo de 2 GB.'
  $expectedStorageBytes = $modelV1.Length + $modelV2.Length + $image.Length + $modelV1.Length + $orphanBytes.Length
  Assert-True ([long]$backupSummary.summary.storageBytes -eq $expectedStorageBytes) 'O resumo do backup calculou incorretamente o tamanho do armazenamento.'

  $backupZip = Join-Path $testRoot 'workspace-backup.zip'
  Invoke-WebRequest -UseBasicParsing -Uri ($baseUrl + '/api/backup') -OutFile $backupZip | Out-Null
  Assert-True (Test-Path $backupZip) 'O backup completo não criou o ZIP.'
  $backupFolder = Join-Path $testRoot 'backup-extracted'
  [System.IO.Compression.ZipFile]::ExtractToDirectory($backupZip, $backupFolder)
  $backupManifestPath = Join-Path $backupFolder 'backup-manifest.json'
  Assert-True (Test-Path $backupManifestPath) 'O backup não incluiu o manifesto de integridade.'
  Assert-True (Test-Path (Join-Path $backupFolder 'data\db.json')) 'O backup não incluiu o banco local.'
  Assert-True (Test-Path (Join-Path $backupFolder 'storage\uploads\orphan-smoke.bin')) 'O backup não preservou o arquivo sem vínculo.'
  Assert-True (Test-Path (Join-Path $backupFolder ('storage\uploads\' + $modelAsset.versions[0].storageName))) 'O backup não incluiu a versão inicial do modelo.'
  Assert-True (Test-Path (Join-Path $backupFolder ('storage\uploads\' + $versionResult.version.storageName))) 'O backup não incluiu a segunda versão do modelo.'
  Assert-True (Test-Path (Join-Path $backupFolder ('storage\uploads\' + $restored.version.storageName))) 'O backup não incluiu a versão restaurada do modelo.'
  Assert-True (Test-Path (Join-Path $backupFolder ('storage\uploads\' + $imageAsset.storageName))) 'O backup não incluiu a imagem de referência.'
  $backupManifest = Get-Content $backupManifestPath -Raw | ConvertFrom-Json
  Assert-True ($backupManifest.format -eq 'devforge-full-workspace-backup') 'O formato do backup está incorreto.'
  Assert-True ([int]$backupManifest.summary.assetCount -eq 2) 'O manifesto do backup perdeu os assets.'
  Assert-True (@($backupManifest.files).Count -eq 6) 'O manifesto não listou o banco e todos os cinco arquivos.'
  foreach ($backupFile in @($backupManifest.files)) {
    $relativePath = $backupFile.path -replace '/', '\'
    $copiedFile = Join-Path $backupFolder $relativePath
    Assert-True (Test-Path $copiedFile) ('Arquivo ausente no backup: ' + $backupFile.path)
    $actualHash = (Get-FileHash -LiteralPath $copiedFile -Algorithm SHA256).Hash.ToLowerInvariant()
    Assert-True ($actualHash -eq $backupFile.sha256) ('SHA-256 divergente no backup: ' + $backupFile.path)
  }
  $backupArchive = [System.IO.Compression.ZipFile]::OpenRead($backupZip)
  try {
    $backupEntryNames = @($backupArchive.Entries | ForEach-Object { $_.FullName })
    Assert-True ($backupEntryNames -notcontains '.env') 'O backup incluiu .env indevidamente.'
  } finally {
    $backupArchive.Dispose()
  }
  Assert-True (Test-Path $orphanPath) 'A geração do backup alterou ou removeu o arquivo original.'

  $missingVersionPath = Join-Path $storageRoot $modelAsset.versions[0].storageName
  Assert-True (Test-Path $missingVersionPath) 'A comparação de duplicados alterou ou removeu um arquivo.'
  $integrity = Invoke-RestMethod -Uri ($baseUrl + '/api/assets/integrity?projectId=' + $projectId)
  Assert-True ([bool]$integrity.summary.healthy) 'A auditoria sinalizou problema em arquivos íntegros.'
  Assert-True ([int]$integrity.summary.assetsChecked -eq 2) 'A auditoria não contou os dois assets do projeto.'
  Assert-True ([int]$integrity.summary.filesChecked -eq 4) 'A auditoria não verificou todas as versões dos assets.'
  Assert-True ([int]$integrity.summary.issueCount -eq 0) 'A auditoria encontrou problemas inesperados.'
  $missingVersionPath = Join-Path $storageRoot $modelAsset.versions[0].storageName
  Remove-Item $missingVersionPath -Force
  $integrityAfterRemoval = Invoke-RestMethod -Uri ($baseUrl + '/api/assets/integrity?projectId=' + $projectId)
  Assert-True ([int]$integrityAfterRemoval.summary.issueCount -eq 1) 'A auditoria não detectou o arquivo ausente.'
  Assert-True ($integrityAfterRemoval.issues[0].type -eq 'missing-file') 'A auditoria classificou incorretamente o arquivo ausente.'


  $backupValidation = Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/backup/validate') -ContentType 'application/zip' -InFile $backupZip
  Assert-True ([bool]$backupValidation.valid) 'A API não aprovou um backup íntegro.'
  Assert-True ([int]$backupValidation.summary.projectCount -eq 1) 'A validação contou incorretamente os projetos.'
  Assert-True ([int]$backupValidation.summary.assetCount -eq 2) 'A validação contou incorretamente os assets.'
  Assert-True ([int]$backupValidation.summary.verifiedFiles -eq 6) 'A validação não conferiu todos os arquivos do manifesto.'

  $tamperedFolder = Join-Path $testRoot 'tampered-backup'
  New-Item -ItemType Directory -Force -Path $tamperedFolder | Out-Null
  Copy-Item -Path (Join-Path $backupFolder '*') -Destination $tamperedFolder -Recurse -Force
  $tamperedFile = Join-Path $tamperedFolder ('storage\uploads\' + $orphanPath.Split('\')[-1])
  [System.IO.File]::WriteAllBytes($tamperedFile, [byte[]](0x42, 0x41, 0x44, 0x42, 0x41, 0x44))
  $tamperedZip = Join-Path $testRoot 'tampered-backup.zip'
  Compress-Archive -Path (Join-Path $tamperedFolder '*') -DestinationPath $tamperedZip -CompressionLevel NoCompression
  $tamperedRejected = $false
  try {
    Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/backup/validate') -ContentType 'application/zip' -InFile $tamperedZip -ErrorAction Stop | Out-Null
  } catch {
    $tamperedRejected = $true
    Assert-True ($_.Exception.Response.StatusCode.value__ -eq 400) 'O backup adulterado deveria retornar HTTP 400.'
  }
  Assert-True $tamperedRejected 'A API aceitou um backup cujo conteúdo não corresponde ao SHA-256.'
  $projectsBeforeRestore = Invoke-RestMethod -Uri ($baseUrl + '/api/projects')
  Assert-True (@($projectsBeforeRestore.projects).Count -eq 1) 'A tentativa de validar backup adulterado alterou os projetos.'

  $extraProject = @{ name = 'Projeto depois do backup'; description = 'Deve desaparecer após restaurar.' } | ConvertTo-Json -Compress
  Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/projects') -ContentType 'application/json' -Body $extraProject | Out-Null
  $restoreResult = Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/backup/restore') -ContentType 'application/zip' -InFile $backupZip
  Assert-True ([bool]$restoreResult.restored) 'A API não confirmou a restauração.'
  Assert-True ([int]$restoreResult.summary.projectCount -eq 1) 'A restauração retornou quantidade incorreta de projetos.'
  $restoredProjects = Invoke-RestMethod -Uri ($baseUrl + '/api/projects')
  Assert-True (@($restoredProjects.projects).Count -eq 1) 'A restauração não substituiu o estado posterior ao backup.'
  Assert-True ($restoredProjects.projects[0].name -eq 'Export Smoke') 'A restauração não recuperou o nome do projeto do backup.'
  $restoredAssets = Invoke-RestMethod -Uri ($baseUrl + '/api/assets?projectId=' + $projectId)
  Assert-True (@($restoredAssets.assets).Count -eq 2) 'A restauração não recuperou os assets.'
  Assert-True (Test-Path $missingVersionPath) 'A restauração não recuperou um arquivo removido após o backup.'
  Assert-True (Test-Path $orphanPath) 'A restauração não recuperou o arquivo sem vínculo.'
  $restoredBackupSummary = Invoke-RestMethod -Uri ($baseUrl + '/api/backup/summary')
  Assert-True ([int]$restoredBackupSummary.summary.storageFileCount -eq 5) 'A restauração não recuperou todos os cinco arquivos armazenados.'

  $characterObject = @{
    projectId = $projectId
    type = 'character'
    subtype = 'playable'
    name = 'Guardião da Aurora'
    description = 'Personagem jogável de teste.'
    rarity = 'epic'
    stats = @{ health = 1250; stamina = 220; strength = 52; dexterity = 38; intelligence = 41; defense = 65; movementSpeed = 1.15 }
    visual = @{ materials = 'Couro e aço'; colors = 'Azul e prata'; details = 'Manto curto e armadura leve.' }
    requirements = @{ level = $null; strength = $null; dexterity = $null; intelligence = $null }
  }
  $characterJson = $characterObject | ConvertTo-Json -Depth 8 -Compress
  $characterResult = Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content') -ContentType 'application/json' -Body $characterJson
  Assert-True ($characterResult.item.type -eq 'character') 'A API não aceitou o tipo Personagem.'
  Assert-True ($characterResult.item.subtype -eq 'playable') 'A API não preservou a categoria do personagem.'
  Assert-True ($characterResult.item.folderPath -like 'Itens do Jogo/Personagens/Jogáveis/*') 'O personagem não recebeu uma pasta própria da categoria.'
  Assert-True ([int]$characterResult.item.stats.health -eq 1250) 'A vida máxima do personagem não foi salva.'
  Assert-True ([int]$characterResult.item.stats.stamina -eq 220) 'A stamina máxima do personagem não foi salva.'
  Assert-True ([int]$characterResult.item.stats.strength -eq 52) 'A força do personagem não foi salva.'
  Assert-True ([int]$characterResult.item.stats.dexterity -eq 38) 'A destreza do personagem não foi salva.'
  Assert-True ([int]$characterResult.item.stats.intelligence -eq 41) 'A inteligência do personagem não foi salva.'
  Assert-True ([int]$characterResult.item.stats.defense -eq 65) 'A defesa do personagem não foi salva.'
  Assert-True ([double]$characterResult.item.stats.movementSpeed -eq 1.15) 'A velocidade de movimento do personagem não foi salva.'

  $invalidCharacter = $characterObject.Clone()
  $invalidCharacter.name = 'Personagem com atributo inválido'
  $invalidCharacter.stats = @{ health = 100001 }
  $invalidCharacterJson = $invalidCharacter | ConvertTo-Json -Depth 8 -Compress
  $invalidCharacterRejected = $false
  try {
    Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content') -ContentType 'application/json' -Body $invalidCharacterJson -ErrorAction Stop | Out-Null
  } catch {
    $invalidCharacterRejected = $true
    Assert-True ($_.Exception.Response.StatusCode.value__ -eq 400) 'A vida máxima acima do limite deveria retornar HTTP 400.'
  }
  Assert-True $invalidCharacterRejected 'A API aceitou um atributo de personagem acima do limite.'

  $characterExportZip = Join-Path $testRoot 'character-export.zip'
  Invoke-WebRequest -UseBasicParsing -Uri ($baseUrl + '/api/projects/' + $projectId + '/export') -OutFile $characterExportZip | Out-Null
  $characterExportFolder = Join-Path $testRoot 'character-export'
  [System.IO.Compression.ZipFile]::ExtractToDirectory($characterExportZip, $characterExportFolder)
  $characterCsvRows = @(Import-Csv -Path (Join-Path $characterExportFolder 'game-content.csv') -Delimiter ';' -Encoding utf8)
  $characterCsvRow = @($characterCsvRows | Where-Object { $_.id -eq $characterResult.item.id })[0]
  Assert-True ([bool]$characterCsvRow) 'A exportação CSV não incluiu o personagem.'
  Assert-True ($characterCsvRow.tipo -eq 'character') 'O CSV não identificou o tipo do conteúdo como character.'
  Assert-True ([int]$characterCsvRow.vida_maxima -eq 1250) 'O CSV não exportou a vida máxima do personagem.'
  Assert-True ([int]$characterCsvRow.stamina_maxima -eq 220) 'O CSV não exportou a stamina máxima do personagem.'
  Assert-True ([int]$characterCsvRow.forca -eq 52) 'O CSV não exportou a força do personagem.'
  Assert-True ([int]$characterCsvRow.destreza -eq 38) 'O CSV não exportou a destreza do personagem.'
  Assert-True ([int]$characterCsvRow.inteligencia -eq 41) 'O CSV não exportou a inteligência do personagem.'
  Assert-True ([double]$characterCsvRow.velocidade_movimento -eq 1.15) 'O CSV não exportou a velocidade de movimento do personagem.'
  $characterUnrealRows = @(Import-Csv -Path (Join-Path $characterExportFolder 'unreal\GameContent.csv') -Delimiter ',' -Encoding utf8)
  Assert-True ($characterUnrealRows.Count -eq 1) 'O preset Unreal recebeu um personagem antes da fase de integração.'
  Assert-True ($characterUnrealRows[0].DevForgeId -eq $itemResult.item.id) 'O preset Unreal deixou de exportar a arma que já era suportada.'

  $characterDuplicate = Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content/' + $characterResult.item.id + '/duplicate')
  Assert-True ($characterDuplicate.item.type -eq 'character') 'A duplicação não preservou o tipo Personagem.'
  Assert-True ([int]$characterDuplicate.item.stats.health -eq 1250) 'A duplicação não preservou os atributos do personagem.'
  $characterCloneUpdate = @{ stats = @{ health = 999 } } | ConvertTo-Json -Depth 5 -Compress
  Invoke-RestMethod -Method Patch -Uri ($baseUrl + '/api/game-content/' + $characterDuplicate.item.id) -ContentType 'application/json' -Body $characterCloneUpdate | Out-Null
  $characterItemsAfterEdit = Invoke-RestMethod -Uri ($baseUrl + '/api/game-content')
  $originalCharacterAfterEdit = @($characterItemsAfterEdit.items | Where-Object { $_.id -eq $characterResult.item.id })[0]
  $characterCloneAfterEdit = @($characterItemsAfterEdit.items | Where-Object { $_.id -eq $characterDuplicate.item.id })[0]
  Assert-True ([int]$originalCharacterAfterEdit.stats.health -eq 1250) 'Editar a cópia alterou a vida do personagem original.'
  Assert-True ([int]$characterCloneAfterEdit.stats.health -eq 999) 'A vida da cópia do personagem não foi atualizada.'
  Invoke-RestMethod -Method Delete -Uri ($baseUrl + '/api/game-content/' + $characterDuplicate.item.id) | Out-Null
  Invoke-RestMethod -Method Delete -Uri ($baseUrl + '/api/game-content/' + $characterResult.item.id) | Out-Null


  $enemyObject = @{
    projectId = $projectId
    type = 'enemy'
    subtype = 'demon'
    name = 'Arauto das Cinzas'
    description = 'Demônio de elite de teste.'
    rarity = 'epic'
    stats = @{ enemyHealth = 3400; enemyDamage = 85; enemyAttackSpeed = 0.8; enemyDefense = 42; enemyMovementSpeed = 1.25; detectionRange = 1800; attackRange = 250; xpReward = 320 }
    visual = @{ materials = 'Pele rochosa e placas de obsidiana'; colors = 'Carvão e vermelho'; details = 'Chifres curvos e marcas incandescentes.' }
    requirements = @{ level = $null; strength = $null; dexterity = $null; intelligence = $null }
  }
  $enemyJson = $enemyObject | ConvertTo-Json -Depth 8 -Compress
  $enemyResult = Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content') -ContentType 'application/json' -Body $enemyJson
  Assert-True ($enemyResult.item.type -eq 'enemy') 'A API não aceitou o tipo Inimigo.'
  Assert-True ($enemyResult.item.subtype -eq 'demon') 'A API não preservou a categoria Demônio.'
  Assert-True ($enemyResult.item.folderPath -like 'Itens do Jogo/Inimigos/Demônios/*') 'O inimigo não recebeu pasta própria.'
  Assert-True ([int]$enemyResult.item.stats.enemyHealth -eq 3400) 'A vida do inimigo não foi salva.'
  Assert-True ([int]$enemyResult.item.stats.enemyDamage -eq 85) 'O dano do inimigo não foi salvo.'
  Assert-True ([double]$enemyResult.item.stats.enemyMovementSpeed -eq 1.25) 'A velocidade do inimigo não foi salva.'
  Assert-True ([int]$enemyResult.item.stats.detectionRange -eq 1800) 'O alcance de detecção não foi salvo.'
  Assert-True ([int]$enemyResult.item.stats.attackRange -eq 250) 'O alcance de ataque não foi salvo.'
  Assert-True ([int]$enemyResult.item.stats.xpReward -eq 320) 'A recompensa de XP não foi salva.'

  $invalidEnemy = $enemyObject.Clone()
  $invalidEnemy.name = 'Inimigo com atributo inválido'
  $invalidEnemy.stats = @{ enemyHealth = 100001 }
  $invalidEnemyJson = $invalidEnemy | ConvertTo-Json -Depth 8 -Compress
  $invalidEnemyRejected = $false
  try {
    Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content') -ContentType 'application/json' -Body $invalidEnemyJson -ErrorAction Stop | Out-Null
  } catch {
    $invalidEnemyRejected = $true
    Assert-True ($_.Exception.Response.StatusCode.value__ -eq 400) 'Vida do inimigo acima do limite deveria retornar HTTP 400.'
  }
  Assert-True $invalidEnemyRejected 'A API aceitou vida de inimigo acima do limite.'

  $enemyExportZip = Join-Path $testRoot 'enemy-export.zip'
  Invoke-WebRequest -UseBasicParsing -Uri ($baseUrl + '/api/projects/' + $projectId + '/export') -OutFile $enemyExportZip | Out-Null
  $enemyExportFolder = Join-Path $testRoot 'enemy-export'
  [System.IO.Compression.ZipFile]::ExtractToDirectory($enemyExportZip, $enemyExportFolder)
  $enemyCsvRows = @(Import-Csv -Path (Join-Path $enemyExportFolder 'game-content.csv') -Delimiter ';' -Encoding utf8)
  $enemyCsvRow = @($enemyCsvRows | Where-Object { $_.id -eq $enemyResult.item.id })[0]
  Assert-True ([bool]$enemyCsvRow) 'A exportação CSV não incluiu o inimigo.'
  Assert-True ($enemyCsvRow.tipo -eq 'enemy') 'O CSV não identificou o tipo como enemy.'
  Assert-True ([int]$enemyCsvRow.vida_inimigo -eq 3400) 'O CSV não exportou a vida do inimigo.'
  Assert-True ([int]$enemyCsvRow.dano_inimigo -eq 85) 'O CSV não exportou o dano do inimigo.'
  Assert-True ([int]$enemyCsvRow.alcance_deteccao -eq 1800) 'O CSV não exportou detecção.'
  Assert-True ([int]$enemyCsvRow.alcance_ataque -eq 250) 'O CSV não exportou alcance de ataque.'
  Assert-True ([int]$enemyCsvRow.recompensa_xp -eq 320) 'O CSV não exportou recompensa de XP.'
  $enemyUnrealRows = @(Import-Csv -Path (Join-Path $enemyExportFolder 'unreal\GameContent.csv') -Delimiter ',' -Encoding utf8)
  Assert-True ($enemyUnrealRows.Count -eq 1) 'O preset Unreal recebeu inimigo antes da fase final.'
  Assert-True ($enemyUnrealRows[0].DevForgeId -eq $itemResult.item.id) 'O preset Unreal deixou de exportar a arma suportada.'

  $enemyDuplicate = Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content/' + $enemyResult.item.id + '/duplicate')
  Assert-True ($enemyDuplicate.item.type -eq 'enemy') 'A duplicação não preservou o tipo Inimigo.'
  Assert-True ([int]$enemyDuplicate.item.stats.enemyHealth -eq 3400) 'A duplicação não preservou atributos do inimigo.'
  $enemyCloneUpdate = @{ stats = @{ enemyHealth = 999 } } | ConvertTo-Json -Depth 5 -Compress
  Invoke-RestMethod -Method Patch -Uri ($baseUrl + '/api/game-content/' + $enemyDuplicate.item.id) -ContentType 'application/json' -Body $enemyCloneUpdate | Out-Null
  $enemyItemsAfterEdit = Invoke-RestMethod -Uri ($baseUrl + '/api/game-content')
  $originalEnemyAfterEdit = @($enemyItemsAfterEdit.items | Where-Object { $_.id -eq $enemyResult.item.id })[0]
  $enemyCloneAfterEdit = @($enemyItemsAfterEdit.items | Where-Object { $_.id -eq $enemyDuplicate.item.id })[0]
  Assert-True ([int]$originalEnemyAfterEdit.stats.enemyHealth -eq 3400) 'Editar a cópia alterou a vida original.'
  Assert-True ([int]$enemyCloneAfterEdit.stats.enemyHealth -eq 999) 'A vida da cópia não foi atualizada.'
  Invoke-RestMethod -Method Delete -Uri ($baseUrl + '/api/game-content/' + $enemyDuplicate.item.id) | Out-Null
  Invoke-RestMethod -Method Delete -Uri ($baseUrl + '/api/game-content/' + $enemyResult.item.id) | Out-Null


  $skillObject = @{
    projectId = $projectId
    type = 'skill'
    subtype = 'buff'
    name = 'Marca do Vento'
    description = 'Aumenta temporariamente a velocidade de movimento do alvo.'
    rarity = 'rare'
    stats = @{ power = 25; resourceCost = 35; cooldown = 18; duration = 8; range = 1200; areaRadius = 450; castTime = 0.5; tickInterval = 1; maxStacks = 3 }
    visual = @{ materials = 'Energia translúcida'; colors = 'Ciano e prata'; details = 'Runas de vento em espiral ao redor de um selo luminoso.' }
    requirements = @{ level = 12; strength = $null; dexterity = 8; intelligence = 14 }
    linkedAssetId = $modelAsset.id
  }
  $skillJson = $skillObject | ConvertTo-Json -Depth 8 -Compress
  $skillResult = Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content') -ContentType 'application/json' -Body $skillJson
  Assert-True ($skillResult.item.type -eq 'skill') 'A API não aceitou o tipo Habilidade / efeito.'
  Assert-True ($skillResult.item.subtype -eq 'buff') 'A API não preservou a categoria Bônus.'
  Assert-True ($skillResult.item.folderPath -like 'Itens do Jogo/Habilidades e Efeitos/Bônus/*') 'A habilidade não recebeu uma pasta própria.'
  Assert-True ([double]$skillResult.item.stats.power -eq 25) 'A potência da habilidade não foi salva.'
  Assert-True ([double]$skillResult.item.stats.resourceCost -eq 35) 'O custo de recurso não foi salvo.'
  Assert-True ([double]$skillResult.item.stats.cooldown -eq 18) 'A recarga não foi salva.'
  Assert-True ([double]$skillResult.item.stats.duration -eq 8) 'A duração não foi salva.'
  Assert-True ([double]$skillResult.item.stats.range -eq 1200) 'O alcance da habilidade não foi salvo.'
  Assert-True ([double]$skillResult.item.stats.areaRadius -eq 450) 'O raio da área não foi salvo.'
  Assert-True ([double]$skillResult.item.stats.castTime -eq 0.5) 'O tempo de conjuração não foi salvo.'
  Assert-True ([double]$skillResult.item.stats.tickInterval -eq 1) 'O intervalo entre pulsos não foi salvo.'
  Assert-True ([int]$skillResult.item.stats.maxStacks -eq 3) 'O limite de acúmulos não foi salvo.'
  Assert-True ($null -eq $skillResult.item.linkedAssetId) 'Uma habilidade não deveria manter vínculo com modelo 3D.'

  $invalidSkill = $skillObject.Clone()
  $invalidSkill.name = 'Habilidade com recarga inválida'
  $invalidSkill.stats = @{ cooldown = 86401 }
  $invalidSkillJson = $invalidSkill | ConvertTo-Json -Depth 8 -Compress
  $invalidSkillRejected = $false
  try {
    Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content') -ContentType 'application/json' -Body $invalidSkillJson -ErrorAction Stop | Out-Null
  } catch {
    $invalidSkillRejected = $true
    Assert-True ($_.Exception.Response.StatusCode.value__ -eq 400) 'Recarga acima do limite deveria retornar HTTP 400.'
  }
  Assert-True $invalidSkillRejected 'A API aceitou uma recarga acima do limite.'
  $invalidSkillStacks = $skillObject.Clone()
  $invalidSkillStacks.name = 'Habilidade com acúmulos fracionários'
  $invalidSkillStacks.stats = @{ maxStacks = 2.5 }
  $invalidSkillStacksJson = $invalidSkillStacks | ConvertTo-Json -Depth 8 -Compress
  $invalidSkillStacksRejected = $false
  try {
    Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content') -ContentType 'application/json' -Body $invalidSkillStacksJson -ErrorAction Stop | Out-Null
  } catch {
    $invalidSkillStacksRejected = $true
    Assert-True ($_.Exception.Response.StatusCode.value__ -eq 400) 'Acúmulos fracionários deveriam retornar HTTP 400.'
  }
  Assert-True $invalidSkillStacksRejected 'A API aceitou acúmulos fracionários.'

  $skillExportZip = Join-Path $testRoot 'skill-export.zip'
  Invoke-WebRequest -UseBasicParsing -Uri ($baseUrl + '/api/projects/' + $projectId + '/export') -OutFile $skillExportZip | Out-Null
  $skillExportFolder = Join-Path $testRoot 'skill-export'
  [System.IO.Compression.ZipFile]::ExtractToDirectory($skillExportZip, $skillExportFolder)
  $skillCsvRows = @(Import-Csv -Path (Join-Path $skillExportFolder 'game-content.csv') -Delimiter ';' -Encoding utf8)
  $skillCsvRow = @($skillCsvRows | Where-Object { $_.id -eq $skillResult.item.id })[0]
  Assert-True ([bool]$skillCsvRow) 'A exportação CSV não incluiu a habilidade.'
  Assert-True ($skillCsvRow.tipo -eq 'skill') 'O CSV não identificou o tipo como skill.'
  Assert-True ($skillCsvRow.categoria -eq 'buff') 'O CSV não exportou a categoria da habilidade.'
  Assert-True ([double]$skillCsvRow.potencia_habilidade -eq 25) 'O CSV não exportou a potência.'
  Assert-True ([double]$skillCsvRow.custo_recurso -eq 35) 'O CSV não exportou o custo de recurso.'
  Assert-True ([double]$skillCsvRow.recarga_segundos -eq 18) 'O CSV não exportou a recarga.'
  Assert-True ([double]$skillCsvRow.duracao_segundos -eq 8) 'O CSV não exportou a duração.'
  Assert-True ([double]$skillCsvRow.alcance_habilidade -eq 1200) 'O CSV não exportou o alcance.'
  Assert-True ([double]$skillCsvRow.raio_area -eq 450) 'O CSV não exportou o raio.'
  Assert-True ([double]$skillCsvRow.conjuracao_segundos -eq 0.5) 'O CSV não exportou a conjuração.'
  Assert-True ([double]$skillCsvRow.intervalo_pulsos -eq 1) 'O CSV não exportou o intervalo de pulsos.'
  Assert-True ([int]$skillCsvRow.maximo_acumulos -eq 3) 'O CSV não exportou os acúmulos máximos.'
  $skillUnrealRows = @(Import-Csv -Path (Join-Path $skillExportFolder 'unreal\GameContent.csv') -Delimiter ',' -Encoding utf8)
  Assert-True ($skillUnrealRows.Count -eq 1) 'O preset Unreal recebeu uma habilidade antes da fase final.'
  Assert-True ($skillUnrealRows[0].DevForgeId -eq $itemResult.item.id) 'O preset Unreal deixou de exportar a arma suportada.'

  $skillDuplicate = Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content/' + $skillResult.item.id + '/duplicate')
  Assert-True ($skillDuplicate.item.type -eq 'skill') 'A duplicação não preservou o tipo Habilidade.'
  Assert-True ([double]$skillDuplicate.item.stats.cooldown -eq 18) 'A duplicação não preservou a recarga.'
  $skillCloneUpdate = @{ stats = @{ cooldown = 5 } } | ConvertTo-Json -Depth 5 -Compress
  Invoke-RestMethod -Method Patch -Uri ($baseUrl + '/api/game-content/' + $skillDuplicate.item.id) -ContentType 'application/json' -Body $skillCloneUpdate | Out-Null
  $skillItemsAfterEdit = Invoke-RestMethod -Uri ($baseUrl + '/api/game-content')
  $originalSkillAfterEdit = @($skillItemsAfterEdit.items | Where-Object { $_.id -eq $skillResult.item.id })[0]
  $skillCloneAfterEdit = @($skillItemsAfterEdit.items | Where-Object { $_.id -eq $skillDuplicate.item.id })[0]
  Assert-True ([double]$originalSkillAfterEdit.stats.cooldown -eq 18) 'Editar a cópia alterou a recarga original.'
  Assert-True ([double]$skillCloneAfterEdit.stats.cooldown -eq 5) 'A recarga da cópia não foi atualizada.'
  Invoke-RestMethod -Method Delete -Uri ($baseUrl + '/api/game-content/' + $skillDuplicate.item.id) | Out-Null
  Invoke-RestMethod -Method Delete -Uri ($baseUrl + '/api/game-content/' + $skillResult.item.id) | Out-Null

  $questObject = @{
    projectId = $projectId
    type = 'quest'
    subtype = 'side'
    name = 'O Eco da Mina'
    description = 'Investigue os túneis esquecidos e descubra o que interrompeu as escavações.'
    rarity = 'rare'
    questData = @{
      objectives = @('Investigar a mina abandonada', 'Derrotar o guardião subterrâneo')
      prerequisites = @('Concluir O Chamado do Vilarejo')
      rewards = @('Chave da galeria antiga', 'Acesso à região subterrânea')
      recommendedLevel = 18
      experienceReward = 850
      currencyReward = 120
      repeatable = $false
    }
    linkedAssetId = $modelAsset.id
  }
  $questJson = $questObject | ConvertTo-Json -Depth 8 -Compress
  $questResult = Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content') -ContentType 'application/json' -Body $questJson
  Assert-True ($questResult.item.type -eq 'quest') 'A API não aceitou o tipo Missão.'
  Assert-True ($questResult.item.subtype -eq 'side') 'A API não preservou a categoria Secundária.'
  Assert-True ($questResult.item.folderPath -like 'Itens do Jogo/Missões/Secundárias/*') 'A missão não recebeu uma pasta própria.'
  Assert-True ($questResult.item.questData.objectives.Count -eq 2) 'Os objetivos da missão não foram salvos.'
  Assert-True ($questResult.item.questData.objectives[0] -eq 'Investigar a mina abandonada') 'O primeiro objetivo foi alterado.'
  Assert-True ($questResult.item.questData.prerequisites[0] -eq 'Concluir O Chamado do Vilarejo') 'O pré-requisito não foi salvo.'
  Assert-True ($questResult.item.questData.rewards.Count -eq 2) 'As recompensas adicionais não foram salvas.'
  Assert-True ([int]$questResult.item.questData.recommendedLevel -eq 18) 'O nível recomendado não foi salvo.'
  Assert-True ([int]$questResult.item.questData.experienceReward -eq 850) 'A recompensa de XP não foi salva.'
  Assert-True ([int]$questResult.item.questData.currencyReward -eq 120) 'A recompensa em moedas não foi salva.'
  Assert-True ($questResult.item.questData.repeatable -eq $false) 'A opção de repetição não foi preservada.'
  Assert-True ($null -eq $questResult.item.linkedAssetId) 'Uma missão não deveria manter vínculo com modelo 3D.'

  $invalidQuest = $questObject.Clone()
  $invalidQuest.name = 'Missão com objetivos demais'
  $invalidQuest.questData = @{
    objectives = @(1..21 | ForEach-Object { "Objetivo $_" })
    prerequisites = @()
    rewards = @()
    recommendedLevel = 1
    experienceReward = 0
    currencyReward = 0
    repeatable = $false
  }
  $invalidQuestJson = $invalidQuest | ConvertTo-Json -Depth 8 -Compress
  $invalidQuestRejected = $false
  try {
    Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content') -ContentType 'application/json' -Body $invalidQuestJson -ErrorAction Stop | Out-Null
  } catch {
    $invalidQuestRejected = $true
    Assert-True ($_.Exception.Response.StatusCode.value__ -eq 400) 'Mais de 20 objetivos deveriam retornar HTTP 400.'
  }
  Assert-True $invalidQuestRejected 'A API aceitou mais de 20 objetivos.'

  $questExportZip = Join-Path $testRoot 'quest-export.zip'
  Invoke-WebRequest -UseBasicParsing -Uri ($baseUrl + '/api/projects/' + $projectId + '/export') -OutFile $questExportZip | Out-Null
  $questExportFolder = Join-Path $testRoot 'quest-export'
  [System.IO.Compression.ZipFile]::ExtractToDirectory($questExportZip, $questExportFolder)
  $questCsvRows = @(Import-Csv -Path (Join-Path $questExportFolder 'game-content.csv') -Delimiter ';' -Encoding utf8)
  $questCsvRow = @($questCsvRows | Where-Object { $_.id -eq $questResult.item.id })[0]
  Assert-True ([bool]$questCsvRow) 'A exportação CSV não incluiu a missão.'
  Assert-True ($questCsvRow.tipo -eq 'quest') 'O CSV não identificou o tipo como quest.'
  Assert-True ($questCsvRow.categoria -eq 'side') 'O CSV não exportou a categoria da missão.'
  Assert-True ($questCsvRow.objetivos_missao -like '*Investigar a mina abandonada*') 'O CSV não exportou os objetivos.'
  Assert-True ($questCsvRow.pre_requisitos_missao -like '*O Chamado do Vilarejo*') 'O CSV não exportou os pré-requisitos.'
  Assert-True ($questCsvRow.recompensas_missao -like '*Chave da galeria antiga*') 'O CSV não exportou as recompensas adicionais.'
  Assert-True ([int]$questCsvRow.nivel_recomendado -eq 18) 'O CSV não exportou o nível recomendado.'
  Assert-True ([int]$questCsvRow.recompensa_xp_missao -eq 850) 'O CSV não exportou a recompensa de XP.'
  Assert-True ([int]$questCsvRow.recompensa_moeda_missao -eq 120) 'O CSV não exportou a recompensa em moedas.'
  Assert-True ($questCsvRow.missao_repetivel -eq 'False') 'O CSV não exportou a opção de repetição.'
  $questUnrealRows = @(Import-Csv -Path (Join-Path $questExportFolder 'unreal\\GameContent.csv') -Delimiter ',' -Encoding utf8)
  Assert-True ($questUnrealRows.Count -eq 1) 'O preset Unreal recebeu uma missão antes da fase final.'
  Assert-True ($questUnrealRows[0].DevForgeId -eq $itemResult.item.id) 'A inclusão de missão alterou a arma exportada pelo preset Unreal.'

  $questDuplicate = Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content/' + $questResult.item.id + '/duplicate')
  Assert-True ($questDuplicate.item.type -eq 'quest') 'A duplicação não preservou o tipo Missão.'
  Assert-True ($questDuplicate.item.questData.objectives.Count -eq 2) 'A duplicação não preservou os objetivos.'
  $questCloneUpdate = @{ questData = @{ rewards = @('Recompensa exclusiva da cópia') } } | ConvertTo-Json -Depth 5 -Compress
  Invoke-RestMethod -Method Patch -Uri ($baseUrl + '/api/game-content/' + $questDuplicate.item.id) -ContentType 'application/json' -Body $questCloneUpdate | Out-Null
  $questItemsAfterEdit = Invoke-RestMethod -Uri ($baseUrl + '/api/game-content')
  $originalQuestAfterEdit = @($questItemsAfterEdit.items | Where-Object { $_.id -eq $questResult.item.id })[0]
  $questCloneAfterEdit = @($questItemsAfterEdit.items | Where-Object { $_.id -eq $questDuplicate.item.id })[0]
  Assert-True ($originalQuestAfterEdit.questData.rewards[0] -eq 'Chave da galeria antiga') 'Editar a cópia alterou as recompensas da missão original.'
  Assert-True ($questCloneAfterEdit.questData.rewards[0] -eq 'Recompensa exclusiva da cópia') 'As recompensas da cópia não foram atualizadas.'
  Invoke-RestMethod -Method Delete -Uri ($baseUrl + '/api/game-content/' + $questDuplicate.item.id) | Out-Null
  Invoke-RestMethod -Method Delete -Uri ($baseUrl + '/api/game-content/' + $questResult.item.id) | Out-Null

  $loreObject = @{
    projectId = $projectId
    type = 'lore'
    subtype = 'historical_event'
    name = 'A Queda da Lua Rubra'
    description = 'O acontecimento que encerrou a Segunda Era.'
    rarity = 'common'
    loreData = @{
      summary = 'Uma noite de eclipse marcou o fim da Segunda Era.'
      content = "Naquela noite, a lua ficou vermelha.`nAs cidades apagaram suas forjas e os antigos pactos foram quebrados."
      relatedEntries = @('A Segunda Era', 'Ordem do Véu')
      tags = @('origem', 'eclipse', 'história antiga')
    }
    linkedAssetId = $modelAsset.id
  }
  $loreJson = $loreObject | ConvertTo-Json -Depth 8 -Compress
  $loreResult = Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content') -ContentType 'application/json' -Body $loreJson
  Assert-True ($loreResult.item.type -eq 'lore') 'A API não aceitou o tipo Lore.'
  Assert-True ($loreResult.item.subtype -eq 'historical_event') 'A API não preservou a categoria Evento histórico.'
  Assert-True ($loreResult.item.folderPath -like 'Itens do Jogo/Lore e História/Eventos Históricos/*') 'A entrada de lore não recebeu pasta própria.'
  Assert-True ($loreResult.item.loreData.summary -like '*Segunda Era*') 'O resumo da entrada de lore não foi salvo.'
  Assert-True ($loreResult.item.loreData.content -like '*pactos foram quebrados*') 'O texto completo da entrada de lore não foi salvo.'
  Assert-True ($loreResult.item.loreData.relatedEntries.Count -eq 2) 'As referências relacionadas não foram salvas.'
  Assert-True ($loreResult.item.loreData.tags.Count -eq 3) 'As etiquetas de lore não foram salvas.'
  Assert-True ($null -eq $loreResult.item.linkedAssetId) 'Uma entrada de lore não deveria manter vínculo com modelo 3D.'
  Assert-True ($null -eq $loreResult.item.generationBaseImageAssetId) 'Uma entrada de lore não deveria manter imagem-base de reconstrução 3D.'

  $invalidLore = $loreObject.Clone()
  $invalidLore.name = 'Lore com referências demais'
  $invalidLore.loreData = @{
    summary = 'Teste de limite.'
    content = 'Conteúdo de teste.'
    relatedEntries = @(1..21 | ForEach-Object { "Referência $_" })
    tags = @()
  }
  $invalidLoreJson = $invalidLore | ConvertTo-Json -Depth 8 -Compress
  $invalidLoreRejected = $false
  try {
    Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content') -ContentType 'application/json' -Body $invalidLoreJson -ErrorAction Stop | Out-Null
  } catch {
    $invalidLoreRejected = $true
    Assert-True ($_.Exception.Response.StatusCode.value__ -eq 400) 'Mais de 20 referências deveriam retornar HTTP 400.'
  }
  Assert-True $invalidLoreRejected 'A API aceitou mais de 20 referências relacionadas.'

  $loreExportZip = Join-Path $testRoot 'lore-export.zip'
  Invoke-WebRequest -UseBasicParsing -Uri ($baseUrl + '/api/projects/' + $projectId + '/export') -OutFile $loreExportZip | Out-Null
  $loreExportFolder = Join-Path $testRoot 'lore-export'
  [System.IO.Compression.ZipFile]::ExtractToDirectory($loreExportZip, $loreExportFolder)
  $loreCsvRows = @(Import-Csv -Path (Join-Path $loreExportFolder 'game-content.csv') -Delimiter ';' -Encoding utf8)
  $loreCsvRow = @($loreCsvRows | Where-Object { $_.id -eq $loreResult.item.id })[0]
  Assert-True ([bool]$loreCsvRow) 'A exportação CSV não incluiu a entrada de lore.'
  Assert-True ($loreCsvRow.tipo -eq 'lore') 'O CSV não identificou o tipo como lore.'
  Assert-True ($loreCsvRow.categoria -eq 'historical_event') 'O CSV não exportou a categoria de lore.'
  Assert-True ($loreCsvRow.resumo_lore -like '*Segunda Era*') 'O CSV não exportou o resumo.'
  Assert-True ($loreCsvRow.texto_lore -like '*pactos foram quebrados*') 'O CSV não exportou o texto completo.'
  Assert-True ($loreCsvRow.referencias_relacionadas_lore -like '*Ordem do Véu*') 'O CSV não exportou as referências relacionadas.'
  Assert-True ($loreCsvRow.tags_lore -like '*história antiga*') 'O CSV não exportou as etiquetas.'
  $loreUnrealRows = @(Import-Csv -Path (Join-Path $loreExportFolder 'unreal\GameContent.csv') -Delimiter ',' -Encoding utf8)
  Assert-True ($loreUnrealRows.Count -eq 1) 'O preset Unreal recebeu uma entrada de lore antes da fase final.'
  Assert-True ($loreUnrealRows[0].DevForgeId -eq $itemResult.item.id) 'A inclusão de lore alterou a arma exportada pelo preset Unreal.'

  $loreDuplicate = Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content/' + $loreResult.item.id + '/duplicate')
  Assert-True ($loreDuplicate.item.type -eq 'lore') 'A duplicação não preservou o tipo Lore.'
  Assert-True ($loreDuplicate.item.loreData.content -eq $loreResult.item.loreData.content) 'A duplicação não preservou o texto completo de lore.'
  $loreCloneUpdate = @{ loreData = @{ content = 'Texto exclusivo da cópia.'; relatedEntries = @('Referência exclusiva') } } | ConvertTo-Json -Depth 5 -Compress
  Invoke-RestMethod -Method Patch -Uri ($baseUrl + '/api/game-content/' + $loreDuplicate.item.id) -ContentType 'application/json' -Body $loreCloneUpdate | Out-Null
  $loreItemsAfterEdit = Invoke-RestMethod -Uri ($baseUrl + '/api/game-content')
  $originalLoreAfterEdit = @($loreItemsAfterEdit.items | Where-Object { $_.id -eq $loreResult.item.id })[0]
  $loreCloneAfterEdit = @($loreItemsAfterEdit.items | Where-Object { $_.id -eq $loreDuplicate.item.id })[0]
  Assert-True ($originalLoreAfterEdit.loreData.content -eq $loreResult.item.loreData.content) 'Editar a cópia alterou o texto original de lore.'
  Assert-True ($loreCloneAfterEdit.loreData.content -eq 'Texto exclusivo da cópia.') 'O texto da cópia não foi atualizado.'
  Assert-True ($loreCloneAfterEdit.loreData.relatedEntries[0] -eq 'Referência exclusiva') 'As referências da cópia não foram atualizadas.'
  Invoke-RestMethod -Method Delete -Uri ($baseUrl + '/api/game-content/' + $loreDuplicate.item.id) | Out-Null
  Invoke-RestMethod -Method Delete -Uri ($baseUrl + '/api/game-content/' + $loreResult.item.id) | Out-Null

  $dialogueObject = @{
    projectId = $projectId
    type = 'dialogue'
    subtype = 'conversation'
    name = 'A Guarda do Portão'
    description = 'Conversa ramificada com um guarda da cidade.'
    dialogueData = @{
      startNodeId = 'inicio'
      participants = @('Guarda', 'Jogador')
      nodes = @(
        @{ id = 'inicio'; speaker = 'Guarda'; text = 'O que deseja?'; choices = @(
          @{ text = 'Pedir passagem'; nextNodeId = 'autorizado' },
          @{ text = 'Ameaçar o guarda'; nextNodeId = 'hostil' }
        ) },
        @{ id = 'autorizado'; speaker = 'Guarda'; text = 'Pode entrar.'; choices = @() },
        @{ id = 'hostil'; speaker = 'Guarda'; text = 'Afaste-se!'; choices = @(
          @{ text = 'Recuar'; nextNodeId = $null }
        ) }
      )
    }
    linkedAssetId = $modelAsset.id
  }
  $dialogueJson = $dialogueObject | ConvertTo-Json -Depth 10 -Compress
  $dialogueResult = Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content') -ContentType 'application/json' -Body $dialogueJson
  Assert-True ($dialogueResult.item.type -eq 'dialogue') 'A API não aceitou o tipo Diálogo.'
  Assert-True ($dialogueResult.item.dialogueData.nodes.Count -eq 3) 'Os nós do diálogo não foram salvos.'
  Assert-True ($dialogueResult.item.dialogueData.nodes[0].choices[1].nextNodeId -eq 'hostil') 'A ramificação do diálogo foi alterada.'
  Assert-True ($dialogueResult.item.folderPath -like 'Itens do Jogo/Diálogos/Conversas/*') 'O diálogo não recebeu uma pasta própria.'
  Assert-True ($null -eq $dialogueResult.item.linkedAssetId) 'Um diálogo não deveria manter vínculo com modelo 3D.'
  Assert-True ($null -eq $dialogueResult.item.generationBaseImageAssetId) 'Um diálogo não deveria manter imagem-base de reconstrução 3D.'

  $invalidDialogue = @{
    projectId = $projectId
    type = 'dialogue'
    subtype = 'conversation'
    name = 'Diálogo inválido'
    dialogueData = @{
      startNodeId = 'inicio'
      participants = @('Guarda')
      nodes = @(@{ id = 'inicio'; speaker = 'Guarda'; text = 'Escolha.'; choices = @(@{ text = 'Continuar'; nextNodeId = 'inexistente' }) })
    }
  } | ConvertTo-Json -Depth 8 -Compress
  $invalidDialogueRejected = $false
  try {
    Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content') -ContentType 'application/json' -Body $invalidDialogue -ErrorAction Stop | Out-Null
  } catch {
    $invalidDialogueRejected = $true
    Assert-True ($_.Exception.Response.StatusCode.value__ -eq 400) 'Destino inexistente deveria retornar HTTP 400.'
  }
  Assert-True $invalidDialogueRejected 'A API aceitou um diálogo com destino inexistente.'

  $dialogueExportZip = Join-Path $testRoot 'dialogue-export.zip'
  Invoke-WebRequest -UseBasicParsing -Uri ($baseUrl + '/api/projects/' + $projectId + '/export') -OutFile $dialogueExportZip | Out-Null
  $dialogueExportFolder = Join-Path $testRoot 'dialogue-export'
  [System.IO.Compression.ZipFile]::ExtractToDirectory($dialogueExportZip, $dialogueExportFolder)
  $dialogueCsvRows = @(Import-Csv -Path (Join-Path $dialogueExportFolder 'game-content.csv') -Delimiter ';' -Encoding utf8)
  $dialogueCsvRow = @($dialogueCsvRows | Where-Object { $_.id -eq $dialogueResult.item.id })[0]
  Assert-True ([bool]$dialogueCsvRow) 'A exportação CSV não incluiu o diálogo.'
  Assert-True ($dialogueCsvRow.inicio_dialogo -eq 'inicio') 'O CSV não exportou o nó inicial.'
  Assert-True ($dialogueCsvRow.nos_dialogo_json -like '*autorizado*') 'O CSV não exportou os nós e suas escolhas.'
  $dialogueUnrealRows = @(Import-Csv -Path (Join-Path $dialogueExportFolder 'unreal\\GameContent.csv') -Delimiter ',' -Encoding utf8)
  Assert-True ($dialogueUnrealRows.Count -eq 1) 'O preset Unreal recebeu um diálogo antes da fase final.'
  Invoke-RestMethod -Method Delete -Uri ($baseUrl + '/api/game-content/' + $dialogueResult.item.id) | Out-Null

  Write-Host 'PASS: personagens, inimigos, habilidades/efeitos, missões, lore e diálogos; editor visual, participantes, edição de nós e escolhas, limites, texto narrativo, referências, etiquetas, ramificações, destinos, CSV, duplicação independente, preset Unreal, backups, metadados, integridade e histórico validados.'
} finally {
  if ($server -and -not $server.HasExited) { Stop-Process -Id $server.Id -Force -ErrorAction SilentlyContinue }
  $env:HOST = $oldHost
  $env:PORT = $oldPort
  $env:DEVFORGE_DATA_DIR = $oldData
  $env:DEVFORGE_STORAGE_DIR = $oldStorage
  if ($listener) { $listener.Stop() }
  if (Test-Path $testRoot) { Remove-Item $testRoot -Recurse -Force -ErrorAction SilentlyContinue }
}
