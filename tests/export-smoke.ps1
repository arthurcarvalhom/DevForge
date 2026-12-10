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
  Assert-True ((Invoke-RestMethod -Uri ($baseUrl + '/api/health')).version -eq '0.5.74') 'A API não informou a versão 0.5.74.'
  $workspaceHtml = Get-Content (Join-Path $repoRoot 'public\index.html') -Raw
  $workspaceJs = Get-Content (Join-Path $repoRoot 'public\app.js') -Raw
  Assert-True ($workspaceHtml.Contains('id="game-content-inventory-open"') -and $workspaceHtml.Contains('id="game-content-inventory-modal"')) 'A janela de inventário não está disponível no Game Content Studio.'
  Assert-True ($workspaceHtml.Contains('id="inventory-adjust-form"') -and $workspaceHtml.Contains('id="inventory-craft-form"') -and $workspaceHtml.Contains('id="inventory-history"')) 'Os controles de estoque, fabricação ou histórico não foram incluídos.'
  Assert-True ($workspaceJs.Contains('/inventory/adjust') -and $workspaceJs.Contains('/craft') -and $workspaceJs.Contains('data-inventory-adjust')) 'A interface não está conectada às operações de estoque e fabricação.'
  Assert-True ($workspaceHtml.Contains('id="inventory-xp-source"') -and $workspaceHtml.Contains('id="inventory-profile-xp-progress"') -and $workspaceHtml.Contains('id="inventory-xp-award"')) 'Os controles visuais de experiência não foram incluídos.'
  Assert-True ($workspaceJs.Contains('/profile/experience') -and $workspaceJs.Contains('awardInventoryExperience')) 'A interface não está conectada à concessão de experiência.'
  Assert-True ($workspaceJs.Contains('/profile/attributes') -and $workspaceJs.Contains('allocateProfileAttribute') -and $workspaceHtml.Contains('inventory-profile-attributes')) 'A interface não está conectada à distribuição dos pontos de atributo.'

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


  $catalogItemObject = @{
    projectId = $projectId
    type = 'item'
    subtype = 'ore'
    name = 'Minério de Prata'
    description = 'Minério raro extraído de veios subterrâneos.'
    rarity = 'uncommon'
    itemData = @{ stackable = $true; maxStack = 50; weight = 0.7; buyPrice = 12; sellPrice = 5 }
    visual = @{ materials = 'Prata mineralizada'; colors = 'Prata e cinza'; details = 'Veios brilhantes em uma pedra irregular.' }
  }
  $catalogItemResult = Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content') -ContentType 'application/json' -Body ($catalogItemObject | ConvertTo-Json -Depth 8 -Compress)
  Assert-True ($catalogItemResult.item.type -eq 'item') 'A API não aceitou o tipo Item.'
  Assert-True ($catalogItemResult.item.subtype -eq 'ore') 'O cadastro não preservou a categoria Minério.'
  Assert-True ($catalogItemResult.item.folderPath -like 'Itens do Jogo/Itens/Minérios/*') 'O item não recebeu sua pasta virtual.'
  Assert-True ([int]$catalogItemResult.item.itemData.maxStack -eq 50) 'O limite de pilha não foi salvo.'
  Assert-True ([double]$catalogItemResult.item.itemData.weight -eq 0.7) 'O peso do item não foi salvo.'
  Assert-True ([double]$catalogItemResult.item.itemData.buyPrice -eq 12 -and [double]$catalogItemResult.item.itemData.sellPrice -eq 5) 'Os valores de compra/venda não foram salvos.'

  $secondCatalogItem = $catalogItemObject.Clone()
  $secondCatalogItem.name = 'Essência Sombria'
  $secondCatalogItem.subtype = 'essence'
  $secondCatalogItem.itemData = @{ stackable = $false; maxStack = 20; weight = 0.1; buyPrice = 40; sellPrice = 18 }
  $secondCatalogItemResult = Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content') -ContentType 'application/json' -Body ($secondCatalogItem | ConvertTo-Json -Depth 8 -Compress)
  Assert-True ($secondCatalogItemResult.item.itemData.stackable -eq $false -and [int]$secondCatalogItemResult.item.itemData.maxStack -eq 1) 'O item não empilhável não foi normalizado para uma unidade por pilha.'

  $invalidItem = $catalogItemObject.Clone()
  $invalidItem.name = 'Item com pilha inválida'
  $invalidItem.itemData = @{ stackable = $true; maxStack = 10000 }
  $invalidItemRejected = $false
  try {
    Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content') -ContentType 'application/json' -Body ($invalidItem | ConvertTo-Json -Depth 8 -Compress) -ErrorAction Stop | Out-Null
  } catch {
    $invalidItemRejected = $true
    Assert-True ($_.Exception.Response.StatusCode.value__ -eq 400) 'Limite de pilha acima de 9.999 deveria retornar HTTP 400.'
  }
  Assert-True $invalidItemRejected 'A API aceitou limite de pilha inválido.'

  $enemyObject = @{
    projectId = $projectId
    type = 'enemy'
    subtype = 'demon'
    name = 'Arauto das Cinzas'
    description = 'Demônio de elite de teste.'
    rarity = 'epic'
    stats = @{ enemyHealth = 3400; enemyDamage = 85; enemyAttackSpeed = 0.8; enemyDefense = 42; enemyMovementSpeed = 1.25; detectionRange = 1800; attackRange = 250; xpReward = 320 }
    enemyData = @{ lootDrops = @(
      @{ itemId = $catalogItemResult.item.id; chance = 100; minQuantity = 2; maxQuantity = 4 },
      @{ name = 'Fragmento legado'; chance = 12.5; minQuantity = 1; maxQuantity = 1 }
    ) }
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
  Assert-True ($enemyResult.item.enemyData.lootDrops.Count -eq 2) 'A tabela de loot não preservou os dois drops.'
  Assert-True ($enemyResult.item.enemyData.lootDrops[0].itemId -eq $catalogItemResult.item.id) 'O primeiro drop não referencia o ID do item cadastrado.'
  Assert-True ($enemyResult.item.enemyData.lootDrops[0].name -eq 'Minério de Prata') 'O primeiro drop não herdou o nome do item cadastrado.'
  $itemDeleteBlocked = $false
  try {
    Invoke-RestMethod -Method Delete -Uri ($baseUrl + '/api/game-content/' + $catalogItemResult.item.id) -ErrorAction Stop | Out-Null
  } catch {
    $itemDeleteBlocked = $true
    Assert-True ($_.Exception.Response.StatusCode.value__ -eq 409) 'Excluir item usado no loot deveria retornar HTTP 409.'
  }
  Assert-True $itemDeleteBlocked 'A API permitiu excluir um item referenciado pelo loot.'
  Invoke-RestMethod -Method Patch -Uri ($baseUrl + '/api/game-content/' + $catalogItemResult.item.id) -ContentType 'application/json' -Body (@{ name = 'Minério de Prata Refinado' } | ConvertTo-Json -Compress) | Out-Null
  $renamedEnemyItems = Invoke-RestMethod -Uri ($baseUrl + '/api/game-content')
  $renamedEnemy = @($renamedEnemyItems.items | Where-Object { $_.id -eq $enemyResult.item.id })[0]
  Assert-True ($renamedEnemy.enemyData.lootDrops[0].name -eq 'Minério de Prata Refinado') 'Renomear o item não atualizou o nome de referência no loot.'
  Assert-True ($null -eq $enemyResult.item.enemyData.lootDrops[1].itemId -and $enemyResult.item.enemyData.lootDrops[1].name -eq 'Fragmento legado') 'Um drop legado não foi preservado.'
  Assert-True ([double]$enemyResult.item.enemyData.lootDrops[1].chance -eq 12.5) 'A chance percentual do segundo drop foi alterada.'
  Assert-True ([int]$enemyResult.item.enemyData.lootDrops[0].minQuantity -eq 2 -and [int]$enemyResult.item.enemyData.lootDrops[0].maxQuantity -eq 4) 'A faixa de quantidade do primeiro drop foi alterada.'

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

  $invalidLoot = $enemyObject.Clone()
  $invalidLoot.name = 'Inimigo com chance de loot inválida'
  $invalidLoot.enemyData = @{ lootDrops = @(@{ name = 'Drop Inválido'; chance = 100.1; minQuantity = 1; maxQuantity = 1 }) }
  $invalidLootRejected = $false
  try {
    Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content') -ContentType 'application/json' -Body ($invalidLoot | ConvertTo-Json -Depth 8 -Compress) -ErrorAction Stop | Out-Null
  } catch {
    $invalidLootRejected = $true
    Assert-True ($_.Exception.Response.StatusCode.value__ -eq 400) 'Chance acima de 100% deveria retornar HTTP 400.'
  }
  Assert-True $invalidLootRejected 'A API aceitou chance de drop acima de 100%.'

  $invalidLootReference = $enemyObject.Clone()
  $invalidLootReference.name = 'Inimigo com referência de loot inválida'
  $invalidLootReference.enemyData = @{ lootDrops = @(@{ itemId = $itemResult.item.id; chance = 25; minQuantity = 1; maxQuantity = 1 }) }
  $invalidLootReferenceRejected = $false
  try {
    Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content') -ContentType 'application/json' -Body ($invalidLootReference | ConvertTo-Json -Depth 8 -Compress) -ErrorAction Stop | Out-Null
  } catch {
    $invalidLootReferenceRejected = $true
    Assert-True ($_.Exception.Response.StatusCode.value__ -eq 400) 'Referência para conteúdo que não é do tipo Item deveria retornar HTTP 400.'
  }
  Assert-True $invalidLootReferenceRejected 'A API aceitou referência de loot para uma arma em vez de um Item.'

  $tooManyLoot = $enemyObject.Clone()
  $tooManyLoot.name = 'Inimigo com drops demais'
  $tooManyLoot.enemyData = @{ lootDrops = @(1..21 | ForEach-Object { @{ name = "Drop $_"; chance = 10; minQuantity = 1; maxQuantity = 1 } }) }
  $tooManyLootRejected = $false
  try {
    Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content') -ContentType 'application/json' -Body ($tooManyLoot | ConvertTo-Json -Depth 8 -Compress) -ErrorAction Stop | Out-Null
  } catch {
    $tooManyLootRejected = $true
    Assert-True ($_.Exception.Response.StatusCode.value__ -eq 400) 'Mais de 20 drops deveriam retornar HTTP 400.'
  }
  Assert-True $tooManyLootRejected 'A API aceitou mais de 20 drops.'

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
  Assert-True ($enemyCsvRow.tabela_loot_inimigo -like '*Minério de Prata Refinado*' -and $enemyCsvRow.tabela_loot_inimigo -like '*itemId*') 'O CSV não exportou os nomes e IDs da tabela de loot.'
  $catalogCsvRows = @(Import-Csv -Path (Join-Path $enemyExportFolder 'game-content.csv') -Delimiter ';' -Encoding utf8)
  $catalogCsvRow = @($catalogCsvRows | Where-Object { $_.id -eq $catalogItemResult.item.id })[0]
  Assert-True ([bool]$catalogCsvRow) 'A exportação CSV não incluiu o cadastro de item.'
  Assert-True ($catalogCsvRow.tipo -eq 'item' -and [int]$catalogCsvRow.item_limite_pilha -eq 50) 'O CSV não exportou tipo e limite de pilha do item.'
  Assert-True ([double]$catalogCsvRow.item_peso -eq 0.7 -and [double]$catalogCsvRow.item_valor_compra -eq 12) 'O CSV não exportou peso e preço do item.'
  $enemyUnrealRows = @(Import-Csv -Path (Join-Path $enemyExportFolder 'unreal\GameContent.csv') -Delimiter ',' -Encoding utf8)
  Assert-True ($enemyUnrealRows.Count -eq 1) 'O preset Unreal recebeu inimigo antes da fase final.'
  Assert-True ($enemyUnrealRows[0].DevForgeId -eq $itemResult.item.id) 'O preset Unreal deixou de exportar a arma suportada.'

  $enemyDuplicate = Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content/' + $enemyResult.item.id + '/duplicate')
  Assert-True ($enemyDuplicate.item.type -eq 'enemy') 'A duplicação não preservou o tipo Inimigo.'
  Assert-True ([int]$enemyDuplicate.item.stats.enemyHealth -eq 3400) 'A duplicação não preservou atributos do inimigo.'
  $enemyCloneUpdate = @{ stats = @{ enemyHealth = 999 }; enemyData = @{ lootDrops = @(@{ itemId = $secondCatalogItemResult.item.id; chance = 7.5; minQuantity = 3; maxQuantity = 5 }) } } | ConvertTo-Json -Depth 5 -Compress
  Invoke-RestMethod -Method Patch -Uri ($baseUrl + '/api/game-content/' + $enemyDuplicate.item.id) -ContentType 'application/json' -Body $enemyCloneUpdate | Out-Null
  $enemyItemsAfterEdit = Invoke-RestMethod -Uri ($baseUrl + '/api/game-content')
  $originalEnemyAfterEdit = @($enemyItemsAfterEdit.items | Where-Object { $_.id -eq $enemyResult.item.id })[0]
  $enemyCloneAfterEdit = @($enemyItemsAfterEdit.items | Where-Object { $_.id -eq $enemyDuplicate.item.id })[0]
  Assert-True ([int]$originalEnemyAfterEdit.stats.enemyHealth -eq 3400) 'Editar a cópia alterou a vida original.'
  Assert-True ([int]$enemyCloneAfterEdit.stats.enemyHealth -eq 999) 'A vida da cópia não foi atualizada.'
  Assert-True ($originalEnemyAfterEdit.enemyData.lootDrops[0].itemId -eq $catalogItemResult.item.id) 'Editar o loot da cópia alterou a referência original.'
  Assert-True ($enemyCloneAfterEdit.enemyData.lootDrops.Count -eq 1 -and $enemyCloneAfterEdit.enemyData.lootDrops[0].itemId -eq $secondCatalogItemResult.item.id) 'A tabela de loot da cópia não foi atualizada independentemente.'
  Invoke-RestMethod -Method Delete -Uri ($baseUrl + '/api/game-content/' + $enemyDuplicate.item.id) | Out-Null
  Invoke-RestMethod -Method Delete -Uri ($baseUrl + '/api/game-content/' + $enemyResult.item.id) | Out-Null
  Invoke-RestMethod -Method Delete -Uri ($baseUrl + '/api/game-content/' + $catalogItemResult.item.id) | Out-Null
  Invoke-RestMethod -Method Delete -Uri ($baseUrl + '/api/game-content/' + $secondCatalogItemResult.item.id) | Out-Null



  $recipeIngredient = Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content') -ContentType 'application/json' -Body (@{
    projectId = $projectId; type = 'item'; subtype = 'ore'; name = 'Minério de Ferro';
    itemData = @{ stackable = $true; maxStack = 99; weight = 0.2; buyPrice = 5; sellPrice = 2 }
  } | ConvertTo-Json -Depth 8 -Compress)
  $recipeSecondIngredient = Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content') -ContentType 'application/json' -Body (@{
    projectId = $projectId; type = 'item'; subtype = 'wood'; name = 'Carvão Vegetal';
    itemData = @{ stackable = $true; maxStack = 99; weight = 0.1; buyPrice = 2; sellPrice = 1 }
  } | ConvertTo-Json -Depth 8 -Compress)
  $recipeOutput = Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content') -ContentType 'application/json' -Body (@{
    projectId = $projectId; type = 'item'; subtype = 'crafted_material'; name = 'Barra de Ferro';
    itemData = @{ stackable = $true; maxStack = 50; weight = 0.5; buyPrice = 12; sellPrice = 8 }
  } | ConvertTo-Json -Depth 8 -Compress)
  $recipeSkill = Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content') -ContentType 'application/json' -Body (@{
    projectId = $projectId; type = 'skill'; subtype = 'passive'; name = 'Metalurgia Básica';
    requirements = @{ level = 2; strength = 8; dexterity = 9; intelligence = $null }
  } | ConvertTo-Json -Depth 8 -Compress)
  $profileCharacter = Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content') -ContentType 'application/json' -Body (@{
    projectId = $projectId; type = 'character'; subtype = 'playable'; name = 'Ferreiro de Teste';
    stats = @{ health = 120; stamina = 100; strength = 10; dexterity = 8; intelligence = 6; defense = 5; movementSpeed = 1 }
  } | ConvertTo-Json -Depth 8 -Compress)
  $xpEnemy = Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content') -ContentType 'application/json' -Body (@{
    projectId = $projectId; type = 'enemy'; subtype = 'beast'; name = 'Lobo de Teste';
    stats = @{ enemyHealth = 80; enemyDamage = 10; enemyAttackSpeed = 1; enemyDefense = 0; enemyMovementSpeed = 1; detectionRange = 500; attackRange = 100; xpReward = 200 }
  } | ConvertTo-Json -Depth 8 -Compress)
  $xpQuest = Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content') -ContentType 'application/json' -Body (@{
    projectId = $projectId; type = 'quest'; subtype = 'side'; name = 'Entrega de Teste';
    questData = @{ objectives = @('Entregar o relatório'); prerequisites = @(); rewards = @(); recommendedLevel = 1; experienceReward = 250; currencyReward = 75; repeatable = $false }
  } | ConvertTo-Json -Depth 8 -Compress)

  $recipeObject = @{
    projectId = $projectId; type = 'recipe'; subtype = 'smithing'; name = 'Fundir Barra de Ferro';
    description = 'Receita de teste da ferraria.';
    recipeData = @{
      ingredients = @(@{ itemId = $recipeIngredient.item.id; quantity = 3 }, @{ itemId = $recipeSecondIngredient.item.id; quantity = 1 });
      outputs = @(@{ itemId = $recipeOutput.item.id; quantity = 1 });
      station = 'Forja'; requiredSkillId = $recipeSkill.item.id; minLevel = 5; craftingTimeSeconds = 4.5
    }
  }
  $recipeResult = Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content') -ContentType 'application/json' -Body ($recipeObject | ConvertTo-Json -Depth 8 -Compress)
  Assert-True ($recipeResult.item.type -eq 'recipe' -and $recipeResult.item.subtype -eq 'smithing') 'A API não cadastrou o novo tipo Receita.'
  Assert-True ($recipeResult.item.recipeData.ingredients.Count -eq 2 -and $recipeResult.item.recipeData.outputs[0].itemId -eq $recipeOutput.item.id) 'A receita não preservou materiais e resultados vinculados.'
  Assert-True ($recipeResult.item.recipeData.station -eq 'Forja' -and $recipeResult.item.recipeData.requiredSkillId -eq $recipeSkill.item.id -and [double]$recipeResult.item.recipeData.craftingTimeSeconds -eq 4.5) 'A receita não salvou estação, habilidade ou tempo.'

  $profileUrl = $baseUrl + '/api/projects/' + $projectId + '/profile'
  $emptyProfile = Invoke-RestMethod -Uri $profileUrl
  Assert-True ($null -eq $emptyProfile.profile) 'Um projeto novo deveria começar sem perfil ativo.'
  $invalidProfileRejected = $false
  try {
    Invoke-RestMethod -Method Put -Uri $profileUrl -ContentType 'application/json' -Body (@{ characterId = $profileCharacter.item.id; level = 1; skillIds = @($recipeSkill.item.id) } | ConvertTo-Json -Depth 8 -Compress) -ErrorAction Stop | Out-Null
  } catch {
    $invalidProfileRejected = $true
    Assert-True ($_.Exception.Response.StatusCode.value__ -eq 409) 'Habilidade acima do nível do perfil deveria retornar HTTP 409.'
  }
  Assert-True $invalidProfileRejected 'O perfil aprendeu uma habilidade sem cumprir o nível mínimo.'
  $profileSaved = Invoke-RestMethod -Method Put -Uri $profileUrl -ContentType 'application/json' -Body (@{ characterId = $profileCharacter.item.id; level = 3; skillIds = @() } | ConvertTo-Json -Depth 8 -Compress)
  Assert-True ($profileSaved.profile.characterId -eq $profileCharacter.item.id -and $profileSaved.profile.level -eq 3 -and $profileSaved.profile.skillIds.Count -eq 0) 'O perfil não salvou personagem e nível inicial.'
  $profileRead = Invoke-RestMethod -Uri $profileUrl
  Assert-True ($profileRead.character.name -eq 'Ferreiro de Teste' -and [int]$profileRead.character.stats.strength -eq 10) 'A consulta do perfil não retornou o personagem e seus atributos-base.'
  Assert-True ($profileRead.profile.attributePoints -eq 0 -and [int]$profileRead.effectiveStats.dexterity -eq 8) 'O perfil inicial deveria começar sem pontos e usar a destreza-base.'
  Assert-True ($profileRead.derivedStats.maxHealth -eq 120 -and $profileRead.derivedStats.maxStamina -eq 100 -and $profileRead.derivedStats.defense -eq 5) 'Os atributos secundários iniciais deveriam preservar vida, stamina e defesa-base.'
  Assert-True ($profileRead.derivedStats.mana -eq 0 -and $profileRead.derivedStats.physicalAttack -eq 0 -and $profileRead.derivedStats.magicPower -eq 0 -and $profileRead.derivedStats.criticalChance -eq 0) 'Um perfil sem pontos distribuídos não deveria receber bônus secundários.'
  $inventoryUrl = $baseUrl + '/api/projects/' + $projectId + '/inventory'
  $adjustUrl = $baseUrl + '/api/projects/' + $projectId + '/inventory/adjust'
  $currencyAdjustUrl = $baseUrl + '/api/projects/' + $projectId + '/inventory/currency/adjust'
  $craftUrl = $baseUrl + '/api/projects/' + $projectId + '/craft'

  $experienceUrl = $baseUrl + '/api/projects/' + $projectId + '/profile/experience'
  $questAward = Invoke-RestMethod -Method Post -Uri $experienceUrl -ContentType 'application/json' -Body (@{ sourceType = 'quest'; sourceId = $xpQuest.item.id } | ConvertTo-Json -Compress)
  Assert-True ($questAward.award.amount -eq 250 -and $questAward.profile.level -eq 3 -and $questAward.profile.experience -eq 250) 'A recompensa da missão não adicionou o XP esperado.'
  Assert-True ($questAward.currencyReward.amount -eq 75 -and $questAward.currencyReward.balance -eq 75) 'A recompensa da missão não creditou as 75 moedas esperadas.'
  $walletAfterQuestXp = Invoke-RestMethod -Uri $inventoryUrl
  Assert-True ($walletAfterQuestXp.currencyBalance -eq 75 -and $walletAfterQuestXp.currencyHistory.Count -eq 1) 'A carteira não persistiu o saldo e o histórico da missão.'
  $duplicateQuestAwardRejected = $false
  try {
    Invoke-RestMethod -Method Post -Uri $experienceUrl -ContentType 'application/json' -Body (@{ sourceType = 'quest'; sourceId = $xpQuest.item.id } | ConvertTo-Json -Compress) -ErrorAction Stop | Out-Null
  } catch {
    $duplicateQuestAwardRejected = $true
    Assert-True ($_.Exception.Response.StatusCode.value__ -eq 409) 'Missão não repetível concluída deveria retornar HTTP 409 na segunda recompensa.'
  }
  Assert-True $duplicateQuestAwardRejected 'A missão não repetível concedeu XP mais de uma vez.'

  $currencyCredit = Invoke-RestMethod -Method Post -Uri $currencyAdjustUrl -ContentType 'application/json' -Body (@{ delta = 25; note = 'Crédito de teste' } | ConvertTo-Json -Compress)
  Assert-True ($currencyCredit.balance -eq 100 -and $currencyCredit.transaction.amount -eq 25) 'O ajuste positivo não adicionou moedas.'
  $currencyDebit = Invoke-RestMethod -Method Post -Uri $currencyAdjustUrl -ContentType 'application/json' -Body (@{ delta = -10; note = 'Débito de teste' } | ConvertTo-Json -Compress)
  Assert-True ($currencyDebit.balance -eq 90 -and $currencyDebit.transaction.amount -eq -10) 'O ajuste negativo não retirou moedas.'
  $walletAfterAdjustments = Invoke-RestMethod -Uri $inventoryUrl
  Assert-True ($walletAfterAdjustments.currencyBalance -eq 90 -and $walletAfterAdjustments.currencyHistory.Count -eq 3) 'O histórico da carteira não registrou os ajustes manuais.'

  $currencyOverdrawRejected = $false
  try {
    Invoke-RestMethod -Method Post -Uri $currencyAdjustUrl -ContentType 'application/json' -Body (@{ delta = -100; note = 'Tentativa de saldo negativo' } | ConvertTo-Json -Compress) -ErrorAction Stop | Out-Null
  } catch {
    $currencyOverdrawRejected = $true
    Assert-True ($_.Exception.Response.StatusCode.value__ -eq 409) 'Retirar mais moedas que o saldo deveria retornar HTTP 409.'
  }
  Assert-True $currencyOverdrawRejected 'A carteira permitiu saldo negativo.'
  $walletAfterOverdraw = Invoke-RestMethod -Uri $inventoryUrl
  Assert-True ($walletAfterOverdraw.currencyBalance -eq 90) 'Uma retirada inválida alterou o saldo da carteira.'
  $enemyAwardOne = Invoke-RestMethod -Method Post -Uri $experienceUrl -ContentType 'application/json' -Body (@{ sourceType = 'enemy'; sourceId = $xpEnemy.item.id } | ConvertTo-Json -Compress)
  Assert-True ($enemyAwardOne.award.amount -eq 200 -and $enemyAwardOne.profile.level -eq 4 -and $enemyAwardOne.profile.experience -eq 150 -and $enemyAwardOne.award.levelsGained -eq 1) 'O primeiro inimigo não fez o personagem avançar ao nível 4 com XP excedente correto.'
  $enemyAwardTwo = Invoke-RestMethod -Method Post -Uri $experienceUrl -ContentType 'application/json' -Body (@{ sourceType = 'enemy'; sourceId = $xpEnemy.item.id } | ConvertTo-Json -Compress)
  Assert-True ($enemyAwardTwo.profile.level -eq 4 -and $enemyAwardTwo.profile.experience -eq 350) 'O acúmulo de XP no nível 4 está incorreto.'
  $enemyAwardThree = Invoke-RestMethod -Method Post -Uri $experienceUrl -ContentType 'application/json' -Body (@{ sourceType = 'enemy'; sourceId = $xpEnemy.item.id } | ConvertTo-Json -Compress)
  Assert-True ($enemyAwardThree.profile.level -eq 5 -and $enemyAwardThree.profile.experience -eq 150 -and $enemyAwardThree.award.levelsGained -eq 1) 'O personagem não evoluiu automaticamente ao nível 5.'
  $profileAfterExperience = Invoke-RestMethod -Uri $profileUrl
  Assert-True ($profileAfterExperience.profile.totalExperience -eq 850 -and $profileAfterExperience.profile.experienceHistory.Count -eq 4 -and $profileAfterExperience.profile.completedQuestIds.Count -eq 1) 'O total de XP, histórico ou registro de missão concluída não foi salvo.'
  Assert-True ($profileAfterExperience.profile.level -eq 5 -and $profileAfterExperience.profile.attributePoints -eq 6) 'Cada nível conquistado deveria conceder 3 pontos de atributo.'
  $attributesUrl = $baseUrl + '/api/projects/' + $projectId + '/profile/attributes'
  $excessAttributePointsRejected = $false
  try {
    Invoke-RestMethod -Method Post -Uri $attributesUrl -ContentType 'application/json' -Body (@{ attribute = 'dexterity'; points = 7 } | ConvertTo-Json -Compress) -ErrorAction Stop | Out-Null
  } catch {
    $excessAttributePointsRejected = $true
    Assert-True ($_.Exception.Response.StatusCode.value__ -eq 409) 'Distribuir mais pontos do que o saldo deveria retornar HTTP 409.'
  }
  Assert-True $excessAttributePointsRejected 'A API permitiu gastar pontos que o personagem não possui.'
  $attributeAllocation = Invoke-RestMethod -Method Post -Uri $attributesUrl -ContentType 'application/json' -Body (@{ attribute = 'dexterity'; points = 1 } | ConvertTo-Json -Compress)
  Assert-True ($attributeAllocation.profile.attributePoints -eq 5 -and $attributeAllocation.profile.allocatedAttributes.dexterity -eq 1 -and $attributeAllocation.effectiveStats.dexterity -eq 9) 'A distribuição de destreza não atualizou pontos disponíveis e atributo efetivo.'
  $strengthAllocation = Invoke-RestMethod -Method Post -Uri $attributesUrl -ContentType 'application/json' -Body (@{ attribute = 'strength'; points = 2 } | ConvertTo-Json -Compress)
  $intelligenceAllocation = Invoke-RestMethod -Method Post -Uri $attributesUrl -ContentType 'application/json' -Body (@{ attribute = 'intelligence'; points = 1 } | ConvertTo-Json -Compress)
  $derived = $intelligenceAllocation.derivedStats
  Assert-True ($intelligenceAllocation.profile.attributePoints -eq 2 -and $derived.maxHealth -eq 130 -and $derived.maxStamina -eq 103 -and $derived.defense -eq 7) 'Força e destreza não calcularam vida máxima, stamina e defesa corretamente.'
  Assert-True ($derived.mana -eq 5 -and $derived.physicalAttack -eq 4 -and $derived.magicPower -eq 2 -and [double]$derived.criticalChance -eq 0.5) 'Os bônus de mana, ataque físico, poder mágico ou chance crítica estão incorretos.'
  Assert-True ([int]$intelligenceAllocation.character.stats.health -eq 120 -and [int]$intelligenceAllocation.character.stats.stamina -eq 100 -and [int]$intelligenceAllocation.character.stats.defense -eq 5 -and [int]$intelligenceAllocation.character.stats.strength -eq 10) 'A distribuição alterou indevidamente os atributos-base do personagem.'
  $profileLearnedSkill = Invoke-RestMethod -Method Put -Uri $profileUrl -ContentType 'application/json' -Body (@{ characterId = $profileCharacter.item.id; level = 5; skillIds = @($recipeSkill.item.id) } | ConvertTo-Json -Depth 8 -Compress)
  Assert-True ($profileLearnedSkill.profile.skillIds.Count -eq 1 -and $profileLearnedSkill.effectiveStats.dexterity -eq 9) 'O perfil não liberou a habilidade após distribuir o atributo exigido.'


  $stockIron = Invoke-RestMethod -Method Post -Uri $adjustUrl -ContentType 'application/json' -Body (@{ itemId = $recipeIngredient.item.id; delta = 10 } | ConvertTo-Json -Compress)
  $stockCoal = Invoke-RestMethod -Method Post -Uri $adjustUrl -ContentType 'application/json' -Body (@{ itemId = $recipeSecondIngredient.item.id; delta = 5 } | ConvertTo-Json -Compress)
  Assert-True ($stockIron.quantity -eq 10 -and $stockCoal.quantity -eq 5) 'O ajuste de estoque não atualizou as quantidades.'
  $inventoryBeforeCraft = Invoke-RestMethod -Uri $inventoryUrl
  Assert-True ($inventoryBeforeCraft.items.Count -eq 2) 'A consulta de inventário não listou os itens adicionados.'
  Invoke-RestMethod -Method Put -Uri $profileUrl -ContentType 'application/json' -Body (@{ characterId = $profileCharacter.item.id; level = 5; skillIds = @($recipeSkill.item.id) } | ConvertTo-Json -Depth 8 -Compress) | Out-Null
  $insufficientCraftRejected = $false
  try {
    Invoke-RestMethod -Method Post -Uri $craftUrl -ContentType 'application/json' -Body (@{ recipeId = $recipeResult.item.id; quantity = 4 } | ConvertTo-Json -Compress) -ErrorAction Stop | Out-Null
  } catch {
    $insufficientCraftRejected = $true
    Assert-True ($_.Exception.Response.StatusCode.value__ -eq 409) 'Fabricação sem materiais deveria retornar HTTP 409.'
  }
  Assert-True $insufficientCraftRejected 'A fabricação ocorreu sem estoque suficiente.'
  Invoke-RestMethod -Method Put -Uri $profileUrl -ContentType 'application/json' -Body (@{ characterId = $profileCharacter.item.id; level = 3; skillIds = @($recipeSkill.item.id) } | ConvertTo-Json -Depth 8 -Compress) | Out-Null
  $levelCraftRejected = $false
  try {
    Invoke-RestMethod -Method Post -Uri $craftUrl -ContentType 'application/json' -Body (@{ recipeId = $recipeResult.item.id; quantity = 2 } | ConvertTo-Json -Compress) -ErrorAction Stop | Out-Null
  } catch {
    $levelCraftRejected = $true
    Assert-True ($_.Exception.Response.StatusCode.value__ -eq 409) 'Nível abaixo do requisito deveria retornar HTTP 409.'
  }
  Assert-True $levelCraftRejected 'A fabricação ignorou o nível mínimo da receita.'
  Invoke-RestMethod -Method Put -Uri $profileUrl -ContentType 'application/json' -Body (@{ characterId = $profileCharacter.item.id; level = 5; skillIds = @() } | ConvertTo-Json -Depth 8 -Compress) | Out-Null
  $skillCraftRejected = $false
  try {
    Invoke-RestMethod -Method Post -Uri $craftUrl -ContentType 'application/json' -Body (@{ recipeId = $recipeResult.item.id; quantity = 2 } | ConvertTo-Json -Compress) -ErrorAction Stop | Out-Null
  } catch {
    $skillCraftRejected = $true
    Assert-True ($_.Exception.Response.StatusCode.value__ -eq 409) 'Habilidade não aprendida deveria retornar HTTP 409.'
  }
  Assert-True $skillCraftRejected 'A fabricação ignorou a habilidade exigida.'
  Invoke-RestMethod -Method Put -Uri $profileUrl -ContentType 'application/json' -Body (@{ characterId = $profileCharacter.item.id; level = 5; skillIds = @($recipeSkill.item.id) } | ConvertTo-Json -Depth 8 -Compress) | Out-Null
  $craftResult = Invoke-RestMethod -Method Post -Uri $craftUrl -ContentType 'application/json' -Body (@{ recipeId = $recipeResult.item.id; quantity = 2 } | ConvertTo-Json -Compress)
  Assert-True ($craftResult.ok -and $craftResult.transaction.consumed.Count -eq 2 -and $craftResult.transaction.produced[0].quantity -eq 2) 'A fabricação não registrou o consumo e a produção corretos.'
  Assert-True ($craftResult.transaction.characterId -eq $profileCharacter.item.id -and $craftResult.transaction.characterName -eq 'Ferreiro de Teste' -and $craftResult.transaction.characterLevel -eq 5) 'O histórico não vinculou a fabricação ao perfil usado.'
  $inventoryAfterCraft = Invoke-RestMethod -Uri $inventoryUrl
  $ironAfterCraft = @($inventoryAfterCraft.items | Where-Object { $_.itemId -eq $recipeIngredient.item.id })[0]
  $coalAfterCraft = @($inventoryAfterCraft.items | Where-Object { $_.itemId -eq $recipeSecondIngredient.item.id })[0]
  $barsAfterCraft = @($inventoryAfterCraft.items | Where-Object { $_.itemId -eq $recipeOutput.item.id })[0]
  Assert-True ($ironAfterCraft.quantity -eq 4 -and $coalAfterCraft.quantity -eq 3 -and $barsAfterCraft.quantity -eq 2) 'O inventário final não corresponde aos ingredientes consumidos e resultados produzidos.'
  $noStockRemoval = $false
  try {
    Invoke-RestMethod -Method Post -Uri $adjustUrl -ContentType 'application/json' -Body (@{ itemId = $recipeIngredient.item.id; delta = -99 } | ConvertTo-Json -Compress) -ErrorAction Stop | Out-Null
  } catch {
    $noStockRemoval = $true
    Assert-True ($_.Exception.Response.StatusCode.value__ -eq 409) 'Retirada acima do estoque deveria retornar HTTP 409.'
  }
  Assert-True $noStockRemoval 'O inventário aceitou estoque negativo.'
  Assert-True ($inventoryAfterCraft.history.Count -ge 1) 'O histórico de fabricação não foi persistido.'
  Invoke-RestMethod -Method Put -Uri $profileUrl -ContentType 'application/json' -Body (@{ characterId = $profileCharacter.item.id; level = 5; skillIds = @() } | ConvertTo-Json -Depth 8 -Compress) | Out-Null
  Invoke-RestMethod -Method Post -Uri $adjustUrl -ContentType 'application/json' -Body (@{ itemId = $recipeIngredient.item.id; delta = -4 } | ConvertTo-Json -Compress) | Out-Null
  Invoke-RestMethod -Method Post -Uri $adjustUrl -ContentType 'application/json' -Body (@{ itemId = $recipeSecondIngredient.item.id; delta = -3 } | ConvertTo-Json -Compress) | Out-Null
  Invoke-RestMethod -Method Post -Uri $adjustUrl -ContentType 'application/json' -Body (@{ itemId = $recipeOutput.item.id; delta = -2 } | ConvertTo-Json -Compress) | Out-Null


  $invalidRecipe = $recipeObject.Clone()
  $invalidRecipe.name = 'Receita com material inválido'
  $invalidRecipe.recipeData = @{ ingredients = @(@{ itemId = $itemResult.item.id; quantity = 1 }); outputs = @(@{ itemId = $recipeOutput.item.id; quantity = 1 }) }
  $invalidRecipeRejected = $false
  try {
    Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content') -ContentType 'application/json' -Body ($invalidRecipe | ConvertTo-Json -Depth 8 -Compress) -ErrorAction Stop | Out-Null
  } catch {
    $invalidRecipeRejected = $true
    Assert-True ($_.Exception.Response.StatusCode.value__ -eq 400) 'Referência a arma em vez de Item deveria retornar HTTP 400 na receita.'
  }
  Assert-True $invalidRecipeRejected 'A API aceitou ingrediente que não é um Item do catálogo.'

  $lockedRecipeIngredient = $false
  try {
    Invoke-RestMethod -Method Delete -Uri ($baseUrl + '/api/game-content/' + $recipeIngredient.item.id) -ErrorAction Stop | Out-Null
  } catch {
    $lockedRecipeIngredient = $true
    Assert-True ($_.Exception.Response.StatusCode.value__ -eq 409) 'Item usado por receita deveria retornar HTTP 409 ao excluir.'
  }
  Assert-True $lockedRecipeIngredient 'A API permitiu excluir um ingrediente usado por receita.'
  $lockedRecipeSkill = $false
  try {
    Invoke-RestMethod -Method Delete -Uri ($baseUrl + '/api/game-content/' + $recipeSkill.item.id) -ErrorAction Stop | Out-Null
  } catch {
    $lockedRecipeSkill = $true
    Assert-True ($_.Exception.Response.StatusCode.value__ -eq 409) 'Habilidade usada por receita deveria retornar HTTP 409 ao excluir.'
  }
  Assert-True $lockedRecipeSkill 'A API permitiu excluir uma habilidade exigida por receita.'

  Invoke-RestMethod -Method Patch -Uri ($baseUrl + '/api/game-content/' + $recipeIngredient.item.id) -ContentType 'application/json' -Body (@{ name = 'Minério de Ferro Lavado' } | ConvertTo-Json -Compress) | Out-Null
  Invoke-RestMethod -Method Patch -Uri ($baseUrl + '/api/game-content/' + $recipeSkill.item.id) -ContentType 'application/json' -Body (@{ name = 'Metalurgia Intermediária' } | ConvertTo-Json -Compress) | Out-Null
  $recipeItemsAfterRename = Invoke-RestMethod -Uri ($baseUrl + '/api/game-content')
  $recipeAfterRename = @($recipeItemsAfterRename.items | Where-Object { $_.id -eq $recipeResult.item.id })[0]
  Assert-True ($recipeAfterRename.recipeData.ingredients[0].name -eq 'Minério de Ferro Lavado') 'Renomear ingrediente não atualizou seu nome salvo na receita.'
  Assert-True ($recipeAfterRename.recipeData.requiredSkillName -eq 'Metalurgia Intermediária') 'Renomear habilidade não atualizou o nome salvo na receita.'

  $recipeDuplicate = Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content/' + $recipeResult.item.id + '/duplicate')
  Assert-True ($recipeDuplicate.item.recipeData.ingredients.Count -eq 2 -and $recipeDuplicate.item.recipeData.outputs[0].itemId -eq $recipeOutput.item.id) 'A duplicação não preservou a receita.'
  $recipeCloneUpdate = @{ recipeData = @{
    ingredients = @(@{ itemId = $recipeSecondIngredient.item.id; quantity = 4 });
    outputs = @(@{ itemId = $recipeOutput.item.id; quantity = 2 });
    station = 'Forja Avançada'; requiredSkillId = $recipeSkill.item.id; minLevel = 9; craftingTimeSeconds = 8
  } } | ConvertTo-Json -Depth 8 -Compress
  Invoke-RestMethod -Method Patch -Uri ($baseUrl + '/api/game-content/' + $recipeDuplicate.item.id) -ContentType 'application/json' -Body $recipeCloneUpdate | Out-Null

  $recipeExportZip = Join-Path $testRoot 'recipe-export.zip'
  Invoke-WebRequest -UseBasicParsing -Uri ($baseUrl + '/api/projects/' + $projectId + '/export') -OutFile $recipeExportZip | Out-Null
  $recipeExportFolder = Join-Path $testRoot 'recipe-export'
  [System.IO.Compression.ZipFile]::ExtractToDirectory($recipeExportZip, $recipeExportFolder)
  $recipeCsvRows = @(Import-Csv -Path (Join-Path $recipeExportFolder 'game-content.csv') -Delimiter ';' -Encoding utf8)
  $recipeCsvRow = @($recipeCsvRows | Where-Object { $_.id -eq $recipeResult.item.id })[0]
  Assert-True ($recipeCsvRow.tipo -eq 'recipe' -and $recipeCsvRow.receita_ingredientes -like '*itemId*' -and $recipeCsvRow.receita_resultados -like '*Barra de Ferro*') 'O CSV não exportou as listas vinculadas da receita.'
  Assert-True ($recipeCsvRow.receita_estacao -eq 'Forja' -and [double]$recipeCsvRow.receita_tempo_segundos -eq 4.5) 'O CSV não exportou estação e tempo.'
  $recipeItemsAfterClone = Invoke-RestMethod -Uri ($baseUrl + '/api/game-content')
  $originalRecipeAfterClone = @($recipeItemsAfterClone.items | Where-Object { $_.id -eq $recipeResult.item.id })[0]
  $recipeCloneAfterEdit = @($recipeItemsAfterClone.items | Where-Object { $_.id -eq $recipeDuplicate.item.id })[0]
  Assert-True ($originalRecipeAfterClone.recipeData.ingredients[0].itemId -eq $recipeIngredient.item.id -and $originalRecipeAfterClone.recipeData.outputs[0].quantity -eq 1) 'Editar a cópia alterou a receita original.'
  Assert-True ($recipeCloneAfterEdit.recipeData.ingredients.Count -eq 1 -and $recipeCloneAfterEdit.recipeData.ingredients[0].itemId -eq $recipeSecondIngredient.item.id -and $recipeCloneAfterEdit.recipeData.outputs[0].quantity -eq 2) 'A cópia não recebeu alterações independentes.'
  Invoke-RestMethod -Method Delete -Uri ($baseUrl + '/api/game-content/' + $recipeDuplicate.item.id) | Out-Null
  Invoke-RestMethod -Method Delete -Uri ($baseUrl + '/api/game-content/' + $recipeResult.item.id) | Out-Null
  Invoke-RestMethod -Method Delete -Uri ($baseUrl + '/api/game-content/' + $recipeIngredient.item.id) | Out-Null
  Invoke-RestMethod -Method Delete -Uri ($baseUrl + '/api/game-content/' + $recipeSecondIngredient.item.id) | Out-Null
  Invoke-RestMethod -Method Delete -Uri ($baseUrl + '/api/game-content/' + $recipeOutput.item.id) | Out-Null
  Invoke-RestMethod -Method Delete -Uri ($baseUrl + '/api/game-content/' + $recipeSkill.item.id) | Out-Null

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

  $questRewardItemObject = @{
    projectId = $projectId
    type = 'item'
    subtype = 'potion'
    name = 'Poção da Mina'
    description = 'Poção reservada como recompensa da missão.'
    rarity = 'uncommon'
    itemData = @{ stackable = $true; maxStack = 20; weight = 0.5; buyPrice = 25; sellPrice = 10 }
  }
  $questRewardItemJson = $questRewardItemObject | ConvertTo-Json -Depth 8 -Compress
  $questRewardItemResult = Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content') -ContentType 'application/json' -Body $questRewardItemJson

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
      rewardItems = @(@{ itemId = $questRewardItemResult.item.id; quantity = 3 })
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
  Assert-True ($questResult.item.questData.rewardItems.Count -eq 1) 'A missão não preservou os itens vinculados de recompensa.'
  Assert-True ($questResult.item.questData.rewardItems[0].itemId -eq $questRewardItemResult.item.id) 'A recompensa não manteve o ID do item do catálogo.'
  Assert-True ($questResult.item.questData.rewardItems[0].name -eq 'Poção da Mina' -and [int]$questResult.item.questData.rewardItems[0].quantity -eq 3) 'Nome ou quantidade da recompensa estão incorretos.'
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

  $invalidQuestRewardReference = $questObject.Clone()
  $invalidQuestRewardReference.name = 'Missão com item inexistente'
  $invalidQuestRewardReference.questData = @{
    objectives = @('Objetivo válido')
    prerequisites = @()
    rewards = @()
    rewardItems = @(@{ itemId = '11111111-1111-4111-8111-111111111111'; quantity = 1 })
    recommendedLevel = 1
    experienceReward = 1
    currencyReward = 0
    repeatable = $false
  }
  $invalidRewardReferenceRejected = $false
  try {
    $badRewardJson = $invalidQuestRewardReference | ConvertTo-Json -Depth 8 -Compress
    Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content') -ContentType 'application/json' -Body $badRewardJson -ErrorAction Stop | Out-Null
  } catch {
    $invalidRewardReferenceRejected = $true
    Assert-True ($_.Exception.Response.StatusCode.value__ -eq 400) 'Referência de item inexistente deveria retornar HTTP 400.'
  }
  Assert-True $invalidRewardReferenceRejected 'A API aceitou um item de recompensa inexistente.'

  $invalidQuestRewardQuantity = $questObject.Clone()
  $invalidQuestRewardQuantity.name = 'Missão com quantidade inválida'
  $invalidQuestRewardQuantity.questData = @{
    objectives = @('Objetivo válido')
    prerequisites = @()
    rewards = @()
    rewardItems = @(@{ itemId = $questRewardItemResult.item.id; quantity = 10000 })
    recommendedLevel = 1
    experienceReward = 1
    currencyReward = 0
    repeatable = $false
  }
  $invalidRewardQuantityRejected = $false
  try {
    $badQuantityJson = $invalidQuestRewardQuantity | ConvertTo-Json -Depth 8 -Compress
    Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content') -ContentType 'application/json' -Body $badQuantityJson -ErrorAction Stop | Out-Null
  } catch {
    $invalidRewardQuantityRejected = $true
    Assert-True ($_.Exception.Response.StatusCode.value__ -eq 400) 'Quantidade acima de 9.999 deveria retornar HTTP 400.'
  }
  Assert-True $invalidRewardQuantityRejected 'A API aceitou quantidade inválida para a recompensa.'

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
  $questCsvRewardItems = @($questCsvRow.itens_recompensa_missao | ConvertFrom-Json)
  Assert-True ($questCsvRewardItems.Count -eq 1) 'O CSV não exportou os itens vinculados de recompensa.'
  Assert-True ($questCsvRewardItems[0].itemId -eq $questRewardItemResult.item.id -and [int]$questCsvRewardItems[0].quantity -eq 3) 'O CSV não exportou ID e quantidade do item de recompensa.'
  $questUnrealRows = @(Import-Csv -Path (Join-Path $questExportFolder 'unreal\\GameContent.csv') -Delimiter ',' -Encoding utf8)
  Assert-True ($questUnrealRows.Count -eq 1) 'O preset Unreal recebeu uma missão antes da fase final.'
  Assert-True ($questUnrealRows[0].DevForgeId -eq $itemResult.item.id) 'A inclusão de missão alterou a arma exportada pelo preset Unreal.'

  $questRewardRename = @{ name = 'Poção da Mina Aprimorada' } | ConvertTo-Json -Depth 5 -Compress
  Invoke-RestMethod -Method Patch -Uri ($baseUrl + '/api/game-content/' + $questRewardItemResult.item.id) -ContentType 'application/json' -Body $questRewardRename | Out-Null
  $questAfterRewardRename = Invoke-RestMethod -Uri ($baseUrl + '/api/game-content')
  $questRewardNameSync = @($questAfterRewardRename.items | Where-Object { $_.id -eq $questResult.item.id })[0]
  Assert-True ($questRewardNameSync.questData.rewardItems[0].name -eq 'Poção da Mina Aprimorada') 'Renomear o item não sincronizou o nome da recompensa da missão.'

  $questRewardAward = Invoke-RestMethod -Method Post -Uri $experienceUrl -ContentType 'application/json' -Body (@{ sourceType = 'quest'; sourceId = $questResult.item.id } | ConvertTo-Json -Compress)
  Assert-True ($questRewardAward.inventoryRewards.Count -eq 1 -and $questRewardAward.inventoryRewards[0].quantity -eq 3) 'Concluir a missão não retornou os itens recebidos.'
  Assert-True ($questRewardAward.currencyReward.amount -eq 120 -and $questRewardAward.currencyReward.balance -eq 210) 'Concluir a missão não creditou as 120 moedas ao saldo existente.'
  Assert-True ($questRewardAward.inventoryRewards[0].name -eq 'Poção da Mina Aprimorada') 'A recompensa concedida não usou o nome atualizado do item.'
  $inventoryAfterQuestReward = Invoke-RestMethod -Uri $inventoryUrl
  $questPotionStock = @($inventoryAfterQuestReward.items | Where-Object { $_.itemId -eq $questRewardItemResult.item.id })[0]
  Assert-True ([bool]$questPotionStock -and $questPotionStock.quantity -eq 3) 'Concluir a missão não adicionou a quantidade de itens ao inventário.'
  Assert-True ($inventoryAfterQuestReward.currencyBalance -eq 210 -and $inventoryAfterQuestReward.currencyHistory.Count -eq 4) 'O inventário não refletiu o novo saldo e histórico de moedas da missão.'
  $duplicateQuestItemRewardRejected = $false
  try {
    Invoke-RestMethod -Method Post -Uri $experienceUrl -ContentType 'application/json' -Body (@{ sourceType = 'quest'; sourceId = $questResult.item.id } | ConvertTo-Json -Compress) -ErrorAction Stop | Out-Null
  } catch {
    $duplicateQuestItemRewardRejected = $true
    Assert-True ($_.Exception.Response.StatusCode.value__ -eq 409) 'Receber novamente uma missão não repetível deveria retornar HTTP 409.'
  }
  Assert-True $duplicateQuestItemRewardRejected 'Uma missão não repetível entregou os itens duas vezes.'
  $walletAfterDuplicateMission = Invoke-RestMethod -Uri $inventoryUrl
  Assert-True ($walletAfterDuplicateMission.currencyBalance -eq 210) 'A segunda tentativa de concluir a missão duplicou o saldo de moedas.'

  $rewardItemDeleteBlocked = $false
  try {
    Invoke-RestMethod -Method Delete -Uri ($baseUrl + '/api/game-content/' + $questRewardItemResult.item.id) -ErrorAction Stop | Out-Null
  } catch {
    $rewardItemDeleteBlocked = $true
    Assert-True ($_.Exception.Response.StatusCode.value__ -eq 409) 'Excluir um item usado por uma missão deveria retornar HTTP 409.'
  }
  Assert-True $rewardItemDeleteBlocked 'A API permitiu excluir um item vinculado a uma missão.'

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
  Assert-True ($questCloneAfterEdit.questData.rewardItems[0].itemId -eq $questRewardItemResult.item.id -and [int]$questCloneAfterEdit.questData.rewardItems[0].quantity -eq 3) 'A edição parcial apagou os itens vinculados da cópia.'
  Invoke-RestMethod -Method Delete -Uri ($baseUrl + '/api/game-content/' + $questDuplicate.item.id) | Out-Null
  Invoke-RestMethod -Method Delete -Uri ($baseUrl + '/api/game-content/' + $questResult.item.id) | Out-Null
  $rewardItemStockDeleteBlocked = $false
  try {
    Invoke-RestMethod -Method Delete -Uri ($baseUrl + '/api/game-content/' + $questRewardItemResult.item.id) -ErrorAction Stop | Out-Null
  } catch {
    $rewardItemStockDeleteBlocked = $true
    Assert-True ($_.Exception.Response.StatusCode.value__ -eq 409) 'Excluir um item com estoque positivo deveria retornar HTTP 409.'
  }
  Assert-True $rewardItemStockDeleteBlocked 'A API permitiu excluir um item que ainda estava no inventário.'
  Invoke-RestMethod -Method Post -Uri $adjustUrl -ContentType 'application/json' -Body (@{ itemId = $questRewardItemResult.item.id; delta = -3 } | ConvertTo-Json -Compress) | Out-Null
  Invoke-RestMethod -Method Delete -Uri ($baseUrl + '/api/game-content/' + $questRewardItemResult.item.id) | Out-Null


  # Conteúdo narrativo: diálogos e lore
  $dialogueObject = @{
    projectId = $projectId
    type = 'dialogue'
    subtype = 'greeting'
    name = 'Primeiro encontro com Elara'
    description = 'Fala inicial da capitã no portão da cidade.'
    rarity = 'common'
    linkedAssetId = 'asset-link-should-be-ignored'
    dialogueData = @{
      speaker = 'Capitã Elara'
      text = "Alto!`nNinguém atravessa os portões depois do anoitecer."
      tone = 'Desconfiado e protetor'
      trigger = 'Primeiro encontro no portão'
      conditions = @('O jogador ainda não falou com Elara')
      choices = @('Quem é você?', 'O que aconteceu aqui?')
    }
  }
  $dialogueJson = $dialogueObject | ConvertTo-Json -Depth 8 -Compress
  $dialogueResult = Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content') -ContentType 'application/json' -Body $dialogueJson
  Assert-True ($dialogueResult.item.type -eq 'dialogue') 'A API não aceitou Diálogo.'
  Assert-True ($dialogueResult.item.folderPath -like 'Itens do Jogo/Diálogos/Saudações/*') 'A pasta do diálogo está incorreta.'
  Assert-True ($dialogueResult.item.dialogueData.speaker -eq 'Capitã Elara') 'O falante do diálogo não foi salvo.'
  Assert-True ($dialogueResult.item.dialogueData.choices.Count -eq 2) 'As escolhas do diálogo não foram salvas.'
  Assert-True ($null -eq $dialogueResult.item.linkedAssetId) 'Diálogo recebeu vínculo de modelo 3D.'
  Assert-True ($null -eq $dialogueResult.item.generationBaseImageAssetId) 'Diálogo recebeu imagem-base 3D.'

  $invalidDialogue = $dialogueObject.Clone()
  $invalidDialogue.name = 'Diálogo inválido'
  $invalidDialogue.dialogueData = @{ speaker = 'Teste'; text = 'Teste'; conditions = @(); choices = @(1..21 | ForEach-Object { "Escolha $_" }) }
  $invalidDialogueRejected = $false
  try {
    $badJson = $invalidDialogue | ConvertTo-Json -Depth 8 -Compress
    Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content') -ContentType 'application/json' -Body $badJson -ErrorAction Stop | Out-Null
  } catch {
    $invalidDialogueRejected = $true
    Assert-True ($_.Exception.Response.StatusCode.value__ -eq 400) 'Mais de 20 escolhas deveria retornar HTTP 400.'
  }
  Assert-True $invalidDialogueRejected 'A API aceitou mais de 20 escolhas.'

  $loreObject = @{
    projectId = $projectId
    type = 'lore'
    subtype = 'history'
    name = 'A queda de Aster'
    description = 'Registro histórico sobre a antiga capital.'
    rarity = 'common'
    loreData = @{
      author = 'Cronistas do Norte'
      era = 'Era das Cinzas'
      location = 'Aster'
      content = "A cidade resistiu por cem dias.`nQuando as muralhas caíram, os arquivos foram escondidos sob a biblioteca."
      relatedTerms = @('Aster', 'Guerra dos Três Reinos')
    }
  }
  $loreJson = $loreObject | ConvertTo-Json -Depth 8 -Compress
  $loreResult = Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content') -ContentType 'application/json' -Body $loreJson
  Assert-True ($loreResult.item.type -eq 'lore') 'A API não aceitou Lore.'
  Assert-True ($loreResult.item.folderPath -like 'Itens do Jogo/Lore/História/*') 'A pasta da lore está incorreta.'
  Assert-True ($loreResult.item.loreData.author -eq 'Cronistas do Norte') 'O autor da lore não foi salvo.'
  Assert-True ($loreResult.item.loreData.relatedTerms.Count -eq 2) 'Os termos relacionados não foram salvos.'

  $narrativeExportZip = Join-Path $testRoot 'narrative-export.zip'
  Invoke-WebRequest -UseBasicParsing -Uri ($baseUrl + '/api/projects/' + $projectId + '/export') -OutFile $narrativeExportZip | Out-Null
  $narrativeExportFolder = Join-Path $testRoot 'narrative-export'
  [System.IO.Compression.ZipFile]::ExtractToDirectory($narrativeExportZip, $narrativeExportFolder)
  $narrativeCsv = @(Import-Csv -Path (Join-Path $narrativeExportFolder 'game-content.csv') -Delimiter ';' -Encoding utf8)
  $dialogueCsvRow = @($narrativeCsv | Where-Object { $_.id -eq $dialogueResult.item.id })[0]
  $loreCsvRow = @($narrativeCsv | Where-Object { $_.id -eq $loreResult.item.id })[0]
  Assert-True ([bool]$dialogueCsvRow) 'O CSV não incluiu o diálogo.'
  Assert-True ($dialogueCsvRow.falante_dialogo -eq 'Capitã Elara') 'O CSV não exportou o falante.'
  Assert-True ($dialogueCsvRow.escolhas_dialogo -like '*Quem é você?*') 'O CSV não exportou as escolhas.'
  Assert-True ([bool]$loreCsvRow) 'O CSV não incluiu a lore.'
  Assert-True ($loreCsvRow.autor_lore -eq 'Cronistas do Norte') 'O CSV não exportou o autor da lore.'
  Assert-True ($loreCsvRow.conteudo_lore -like '*muralhas caíram*') 'O CSV não exportou o conteúdo da lore.'
  $unrealRows = @(Import-Csv -Path (Join-Path $narrativeExportFolder 'unreal\GameContent.csv') -Delimiter ',' -Encoding utf8)
  Assert-True (-not (@($unrealRows | Where-Object { $_.DevForgeId -eq $dialogueResult.item.id }).Count)) 'O preset Unreal incluiu o diálogo.'
  Assert-True (-not (@($unrealRows | Where-Object { $_.DevForgeId -eq $loreResult.item.id }).Count)) 'O preset Unreal incluiu a lore.'

  $dialogueDuplicate = Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content/' + $dialogueResult.item.id + '/duplicate')
  $dialoguePatch = @{ dialogueData = @{ text = 'Fala revisada apenas na cópia.' } } | ConvertTo-Json -Depth 5 -Compress
  Invoke-RestMethod -Method Patch -Uri ($baseUrl + '/api/game-content/' + $dialogueDuplicate.item.id) -ContentType 'application/json' -Body $dialoguePatch | Out-Null
  $loreDuplicate = Invoke-RestMethod -Method Post -Uri ($baseUrl + '/api/game-content/' + $loreResult.item.id + '/duplicate')
  $lorePatch = @{ loreData = @{ content = 'Texto revisado apenas na cópia.' } } | ConvertTo-Json -Depth 5 -Compress
  Invoke-RestMethod -Method Patch -Uri ($baseUrl + '/api/game-content/' + $loreDuplicate.item.id) -ContentType 'application/json' -Body $lorePatch | Out-Null
  $savedNarratives = Invoke-RestMethod -Uri ($baseUrl + '/api/game-content')
  $dialogueOriginal = @($savedNarratives.items | Where-Object { $_.id -eq $dialogueResult.item.id })[0]
  $dialogueClone = @($savedNarratives.items | Where-Object { $_.id -eq $dialogueDuplicate.item.id })[0]
  $loreOriginal = @($savedNarratives.items | Where-Object { $_.id -eq $loreResult.item.id })[0]
  $loreClone = @($savedNarratives.items | Where-Object { $_.id -eq $loreDuplicate.item.id })[0]
  Assert-True ($dialogueOriginal.dialogueData.text -like '*Ninguém atravessa*') 'Editar a cópia alterou o diálogo original.'
  Assert-True ($dialogueClone.dialogueData.text -eq 'Fala revisada apenas na cópia.') 'O PATCH parcial de diálogo falhou.'
  Assert-True ($dialogueClone.dialogueData.speaker -eq 'Capitã Elara') 'O PATCH parcial apagou o falante.'
  Assert-True ($loreOriginal.loreData.content -like '*muralhas caíram*') 'Editar a cópia alterou a lore original.'
  Assert-True ($loreClone.loreData.content -eq 'Texto revisado apenas na cópia.') 'O PATCH parcial de lore falhou.'
  Assert-True ($loreClone.loreData.author -eq 'Cronistas do Norte') 'O PATCH parcial apagou o autor.'
  Invoke-RestMethod -Method Delete -Uri ($baseUrl + '/api/game-content/' + $dialogueDuplicate.item.id) | Out-Null
  Invoke-RestMethod -Method Delete -Uri ($baseUrl + '/api/game-content/' + $loreDuplicate.item.id) | Out-Null
  Invoke-RestMethod -Method Delete -Uri ($baseUrl + '/api/game-content/' + $dialogueResult.item.id) | Out-Null
  Invoke-RestMethod -Method Delete -Uri ($baseUrl + '/api/game-content/' + $loreResult.item.id) | Out-Null


  Write-Host 'PASS: personagens, inimigos, habilidades/efeitos, missões, itens, receitas, inventário, diálogos e lore; fabricação, persistência narrativa parcial, validação de limites, CSV, duplicação, preset Unreal, backups e integridade validados.'
} finally {
  if ($server -and -not $server.HasExited) { Stop-Process -Id $server.Id -Force -ErrorAction SilentlyContinue }
  $env:HOST = $oldHost
  $env:PORT = $oldPort
  $env:DEVFORGE_DATA_DIR = $oldData
  $env:DEVFORGE_STORAGE_DIR = $oldStorage
  if ($listener) { $listener.Stop() }
  if (Test-Path $testRoot) { Remove-Item $testRoot -Recurse -Force -ErrorAction SilentlyContinue }
}
