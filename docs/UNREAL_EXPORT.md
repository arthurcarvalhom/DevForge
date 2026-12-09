# Exportacao e importacao para Unreal Engine 5.6

## Arquivos gerados

A pasta unreal/ dentro do ZIP contem:
- GameContent.csv: dados dos itens e colunas de referencias soft.
- FDevForgeGameContentRow.h: estrutura C++ derivada de FTableRowBase.
- AssetMapping.csv: IDs, versoes e caminhos relativos dos arquivos exportados.
- ImportDevForgePackage.py: instalador e importador automatizado.
- plugin/DevForgeImporter/: plugin C++ que fornece o tipo de linha.

## Fluxo de importacao

1. Extraia o ZIP inteiro. Preserve a relacao entre unreal/ e assets/.
2. Abra o projeto C++ no Unreal Engine 5.6.
3. Caso Execute Python Script nao apareca no menu File, habilite Python Editor Script Plugin em Edit > Plugins > Scripting e reinicie o Editor. O proprio script nao pode habilitar o recurso que o executa.
4. No menu File, escolha Execute Python Script e selecione unreal/ImportDevForgePackage.py.
5. Na primeira execucao, o script copia o plugin para Plugins/DevForgeImporter e habilita no .uproject as dependencias necessarias.
6. Feche e abra novamente o projeto. Aceite a compilacao do plugin.
7. Execute o mesmo script uma segunda vez. Os arquivos compativeis serao importados e a DataTable sera criada/atualizada.

O script usa as APIs oficiais do Unreal Python para tarefas de importacao, criacao de assets e preenchimento de DataTable por CSV. Os plugins Python Editor Script, Editor Scripting Utilities e Interchange sao habilitados no projeto pelo proprio script.

## Resultado no Content Browser

- Modelos GLB, FBX e OBJ: /Game/DevForge/Assets/Models/.
- Imagens PNG, JPG, JPEG, TGA e BMP: /Game/DevForge/Assets/Images/.
- DataTable: /Game/DevForge/Data/DT_DevForgeGameContent.
- CSV de origem com referencias resolvidas: Saved/DevForgeImport/GameContent_Resolved.csv.

A estrutura tem os campos ModelAsset (TSoftObjectPtr<UObject>), ImageAsset e GenerationBaseImageAsset (TSoftObjectPtr<UTexture2D>). O script preenche esses campos com os caminhos dos assets importados e mantem tambem os IDs de origem.

## Seguranca e limites

- O script faz backup do .uproject antes de alterar a lista de plugins.
- Um plugin ja existente nao e sobrescrito. O script interrompe a instalacao se encontrar uma pasta de plugin incompleta.
- Os assets nao sao apagados nem substituidos; ao repetir a importacao, meshes/texturas existentes nas pastas identificadas por ID sao reutilizados.
- Arquivos sem suporte nesta versao sao ignorados e informados no Output Log.
- O suporte GLB usa o Interchange. Modelos com dependencias externas no formato .gltf nao sao importados automaticamente nesta versao.
- A DataTable nao cria automaticamente Blueprints, atores, inventario, equipagem ou logica de jogo.
- A API Python do Unreal e experimental e so roda dentro do Editor.

## Formato DataTable

A primeira coluna e Name, usada como identificador de cada linha. Os demais cabecalhos correspondem as propriedades UPROPERTY da estrutura C++. O fluxo e compativel com DataTables baseadas em FTableRowBase.
