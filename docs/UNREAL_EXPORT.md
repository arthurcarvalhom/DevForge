# Exportação para Unreal Engine 5

## Arquivos gerados

A pasta `unreal/` dentro do ZIP contém:

- `GameContent.csv`: CSV para importar como DataTable.
- `FDevForgeGameContentRow.h`: estrutura C++ correspondente às colunas.
- `AssetMapping.csv`: IDs, versões e caminhos relativos dos arquivos exportados.
- `README-IMPORT.txt`: instruções de importação.

## Modelo da DataTable

A primeira coluna é `Name`, usada como identificador da linha. As demais colunas têm os mesmos nomes das propriedades UPROPERTY de `FDevForgeGameContentRow`, que deriva de `FTableRowBase`.

## Importação inicial

1. Feche o Unreal Editor.
2. Copie `FDevForgeGameContentRow.h` para `Source/<SeuModulo>/Public/`.
3. Compile o projeto C++ e abra novamente o editor.
4. Importe `GameContent.csv` pelo Content Browser como DataTable.
5. Selecione `FDevForgeGameContentRow` como Row Type.

## Limites

- O CSV cria dados de DataTable; não cria Blueprint, Item Definition, Actor, inventário ou lógica de gameplay.
- `ModelAssetId` e `ImageAssetId` são IDs do DevForge, não caminhos `/Game/` e não criam referências a Static Mesh/Texture automaticamente.
- Use `AssetMapping.csv` e a pasta `assets/` para importar arquivos ao Content Browser e localizar seus IDs.
- A associação a referências UAsset, a importação automática e o plugin para Unreal são próximas etapas.
- Campos de requisitos opcionais são exportados como zero.

## Compatibilidade

O formato segue o fluxo DataTable documentado pela Epic: linha derivada de `FTableRowBase`, cabeçalhos que correspondem às propriedades da struct e primeira coluna chamada `Name`.
