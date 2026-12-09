# Arquitetura — atual e futura

## Arquitetura do protótipo local

```text
Navegador
   |
   | HTTP local
   v
Servidor Node.js (127.0.0.1:4173)
   |                         |
   | metadados               | chat local
   v                         v
 data/db.json          ATLAS (127.0.0.1:3210)
   |
   | arquivos
   v
 storage/uploads/
```

### Decisões

- Sem framework e sem dependências npm nesta primeira prova: reduz instalação e consumo de recursos.
- O servidor nativo do Node.js entrega a interface e as rotas da API.
- Os metadados ficam em JSON para validar o fluxo. Isso não deve ser usado como banco de dados de uma plataforma pública multiusuário.
- Os arquivos são salvos em disco. Cada asset mantém uma lista de versões com metadados e arquivos imutáveis; o asset aponta para a versão atual.
- O visualizador web usa o componente model-viewer 4.4.0 via CDN para renderizar GLB/glTF. A dependência externa é necessária para a visualização 3D; os arquivos originais continuam armazenados localmente.
- O DevForge chama o ATLAS pelo servidor local, não diretamente do navegador.
- O DevForge não chama a rota de aprovação/execução de ações do ATLAS.

## Próxima arquitetura para um SaaS hospedado

```text
Navegador / aplicação
        |
        v
Frontend + API autenticada
        |
        +---- Autenticação e organizações
        |
        +---- Banco de dados relacional
        |
        +---- Armazenamento de objetos para arquivos
        |
        +---- Fila de tarefas de processamento
        |
        +---- Adaptadores de IA
                    |
                    +---- ATLAS local / conector do usuário
                    +---- Provedor externo opcional
                    +---- Modelo local opcional
```

A plataforma hospedada não pode acessar `127.0.0.1` do computador do usuário diretamente. Para usar o ATLAS que está na máquina de cada cliente, será necessário um conector local iniciado pelo próprio usuário, com autenticação forte, escopo limitado e conexões de saída seguras. Alternativamente, o usuário poderá informar uma chave de API de um provedor externo ou instalar um modelo em infraestrutura própria.

## Migração recomendada

1. Validar o fluxo local e o modelo de metadados.
2. Separar domínio da aplicação, persistência e armazenamento em módulos.
3. Adicionar testes para API e upload.
4. Migrar metadados para PostgreSQL ou serviço equivalente.
5. Migrar arquivos para armazenamento de objetos compatível com S3.
6. Implementar autenticação, autorização e organizações.
7. Criar conector de IA local e adaptadores de provedores externos.
8. Só então abrir testes públicos e planos pagos.

## Limites conhecidos

- JSON local não suporta concorrência multiusuário de maneira robusta.
- O upload atual não possui antivírus, deduplicação, checksum ou versionamento.
- O protótipo não verifica licenças nem direitos autorais dos assets.
- Visualização no navegador depende do formato e do navegador.
- A integração com ATLAS depende de a instância local estar ativa e preservar as rotas utilizadas pelo conector.


## Asset Manager 0.2.0

- A API GET /api/assets retorna versões normalizadas. Assets antigos, sem a propriedade versions, são apresentados com uma versão inicial virtual sem alterar o banco na leitura.
- POST /api/assets/:id/versions recebe um arquivo binário no corpo da requisição e cria uma nova versão.
- GET /api/assets/:id/file?version=N entrega a versão selecionada; sem o parâmetro, entrega a versão atual.
- A exclusão de um asset remove todos os arquivos associados às versões.
- O visualizador atual cobre GLB e glTF. A conversão de formatos como FBX/OBJ para GLB é uma etapa futura.


## Home pública e planejamento de SaaS

- `/` entrega a página pública de apresentação.
- `/app` mantém o workspace local demonstrativo atual.
- Os preços exibidos na Home são uma hipótese inicial, não uma oferta ativa. Não há cadastro, cobrança ou assinatura no protótipo.
- A versão online deverá separar o site público da aplicação autenticada.

## Modelo futuro de contas e assets compartilhados

A versão SaaS deverá considerar pelo menos estas entidades:

- `users`: identidade da conta e dados do perfil.
- `workspaces`: espaço pessoal ou de equipe, com proprietário e membros.
- `projects`: pertencem a um workspace.
- `assets`: pertencem a um usuário/workspace ou à biblioteca oficial.
- `starter_assets`: catálogo oficial e somente leitura, com licença, versão, categoria e referência para o arquivo armazenado.

A biblioteca inicial não deve ser copiada fisicamente para cada conta. Os arquivos oficiais ficam em um armazenamento central e todas as contas recebem permissão de leitura. Quando alguém precisar modificar um item oficial, o sistema cria uma cópia independente na biblioteca daquele usuário/workspace. Assim, os arquivos pessoais não alteram o catálogo comum e o armazenamento não é desperdiçado com duplicatas.

## Limites da versão 0.3.0

A Home já existe, mas o workspace continua sendo local e de usuário único. Perfis, autenticação, permissões, biblioteca oficial de arquivos, hospedagem e pagamentos são apenas planejamento; não devem ser tratados como recursos disponíveis.


## Metadados de origem e licença (0.3.2)

Cada asset pode registrar `creator`, `source` e `license`. Esses campos são opcionais no upload para manter o fluxo simples, mas a ficha técnica exibe quando estão ausentes ou não verificados. A busca também considera esses metadados.

Na futura biblioteca oficial, o cadastro de cada recurso deverá exigir autor, origem, licença exata, evidência dos direitos de redistribuição e eventuais exigências de atribuição. Um campo preenchido pelo usuário não substitui a conferência jurídica dos termos da licença. Assets antigos permanecem compatíveis e aparecem como "não informado".


## Contexto do projeto no assistente (0.4.5)

A tela do assistente oferece um seletor de projeto. Quando definido, o DevForge cria um resumo textual dos dados do projeto: descrição, itens cadastrados, tipo/categoria, raridade, atributos, caminho de pasta, nomes dos modelos e imagens associados, além de uma amostra de outros assets. Esse resumo é anexado à cópia da mensagem enviada ao endpoint do ATLAS; o histórico visível do usuário continua guardando somente o texto original.

O limite atual é de 3.500 caracteres por contexto e até 12 itens de Game Content e 8 assets adicionais. O ATLAS recebe nomes e metadados, não o conteúdo visual ou binário de imagens/modelos. Para interpretação visual será necessária uma etapa futura de envio/visão de imagens compatível com o modelo local.

## Game Content Studio 0.4.0

O Game Content Studio mantém os dados de gameplay separados dos arquivos binários do Asset Manager.

Coleção persistida: `gameContent` em `data/db.json`.

Formato inicial de cada registro:

```json
{
  "id": "identificador",
  "projectId": "projeto",
  "type": "weapon",
  "subtype": "sword",
  "name": "Espada do Guardião",
  "description": "",
  "rarity": "rare",
  "stats": {
    "damage": 25,
    "attackSpeed": 1.2,
    "range": 1.5,
    "weight": 4,
    "criticalChance": 5
  },
  "createdAt": "data ISO 8601",
  "updatedAt": "data ISO 8601"
}
```

Armaduras usam `type: "armor"` e atributos `defense`, `weight`, `physicalResistance` e `magicResistance`. O campo `subtype` identifica a categoria específica, como peitoral, capacete ou escudo.

A API local fornece operações GET, POST, PATCH e DELETE em `/api/game-content`. A coleção é inicializada automaticamente como vazia ao ler um banco antigo, sem modificar nem descartar projetos e assets existentes.

### Referência a modelos 3D (0.4.1)

### Pastas virtuais por item (0.4.3)

Cada registro de Game Content recebe um caminho lógico com projeto separado do caminho: `Itens do Jogo/{Armas|Armaduras}/{Categoria}/{Nome do item}`. Os assets vinculados são organizados em subpastas `Modelo 3D` e `Referências`. Esses caminhos são metadados dentro do workspace; não correspondem a diretórios físicos no disco. A tela do Game Content Studio filtra os itens por pasta, e a ficha técnica de cada asset mostra seu caminho virtual.

### Envio direto de imagem (0.4.3)

O formulário permite enviar PNG, JPG, WEBP, GIF ou SVG até 10 MB. O upload cria um asset da categoria Imagens no projeto, grava o caminho virtual de referências e seleciona automaticamente a imagem no item. O arquivo é armazenado uma única vez.

### Imagem de referência (0.4.2)

Os registros também podem incluir `linkedImageAssetId`, apontando para uma imagem PNG, JPG, JPEG, WEBP, GIF ou SVG no mesmo projeto. A interface exibe essa imagem como miniatura do item no catálogo. O arquivo continua armazenado uma única vez no Asset Manager. A API valida projeto e extensão e remove a referência automaticamente se o asset de imagem for excluído.


O registro de conteúdo pode conter `linkedAssetId`, opcional, apontando para um asset já existente no Asset Manager. A API exige que o asset exista, pertença ao mesmo projeto e use uma extensão 3D suportada (GLB, glTF, FBX, OBJ, STL, DAE, BLEND, USD ou USDZ). O arquivo não é duplicado. Se o asset for excluído, a API limpa automaticamente os vínculos correspondentes.

A interface permite selecionar o modelo no formulário, visualizar qual asset está associado no card e abrir sua ficha técnica/visualizador. A exportação Unreal/Unity continua planejada; o vínculo atual ainda não gera automaticamente um prefab, Blueprint ou item dentro da engine.

O formato é uma base estruturada para futuros adaptadores de exportação. Não existe exportador Unreal/Unity nesta versão.


## Criação assistida de conteúdo (0.4.9)

O formulário do Game Content Studio permite solicitar uma ficha preliminar de arma/armadura ao provedor local já configurado. O retorno é interpretado e limitado no cliente antes de ser exibido. Aplicar a sugestão só preenche os campos do formulário; o registro só é persistido após o usuário revisar e acionar o salvamento normal. A integração reutiliza o endpoint de IA existente no DevForge. Nenhum arquivo, configuração ou código do repositório ATLAS é alterado.


## Sessões de IA por tarefa (0.5.0)

O endpoint `/api/ai/chat` aceita `sessionKey` opcional. Quando fornecida, a sessão é mapeada em `atlasTaskConversations` no `data/db.json` e usa uma conversa exclusiva do ATLAS. A conversa geral mantém `atlasConversationId`, portanto tarefas de sugestão não são misturadas com o Assistente IA geral. O mapa local mantém até 40 sessões mais recentes; mensagens e históricos completos permanecem sob o gerenciamento do ATLAS. Sem `sessionKey`, o comportamento anterior do chat geral é preservado.

O gerador do Game Content Studio oferece modo baseado em descrição e modo de ideia aleatória. Ambos respeitam tipo e categoria selecionados, consideram nomes de itens existentes e exigem revisão e salvamento manuais. A sessão é renovada ao abrir o formulário e ao mudar projeto/tipo/categoria.


## Catálogo de conteúdo compacto (0.5.1)

A grade do Game Content Studio exibe metadados essenciais e abre uma janela de detalhes por item. A janela separa a imagem de referência da prévia de modelo 3D real associada. GLB/glTF são mostrados com model-viewer; outros formatos permanecem associados e podem ser abertos no Asset Manager. Geração de imagens de referência e geração de malhas 3D permanecem dependentes de integração futura com provedores compatíveis.

## Geração local de referência e reconstrução 3D (0.5.7)

A geração 2D permanece no ComfyUI local. O workflow passa a imagem decodificada pelo nó `DevForgeIsolateObject`, que usa OpenCV/GrabCut para calcular uma máscara de primeiro plano e salva PNG RGBA transparente. A reconstrução 3D é executada por TripoSR dentro do mesmo ComfyUI, através dos nós `TripoSRModelLoader`, `TripoSRSampler`, `DevForgeIsolateObject` e `DevForgeSaveMeshGLB`. O DevForge consulta `/object_info` para verificar a disponibilidade dos nós e o checkpoint `TripoSR/model.ckpt`, faz upload local da referência aprovada para `/upload/image`, executa novamente o isolamento (usando o alfa já existente quando há transparência), liga a máscara ao parâmetro `reference_mask` do TripoSR, enfileira o workflow em `/prompt`, acompanha `/history/:prompt_id` e recupera o GLB por `/view`. O arquivo é validado pelo cabeçalho GLB e salvo como asset distinto, com vínculo à imagem e versão de origem. O checkpoint 3D é guardado em subpasta para não ser selecionado como checkpoint de imagem. Não há provedores externos, chaves nem chamadas de API pagas.

O workflow inicial usa `chunk_size=512` e `geometry_resolution=128` como configuração conservadora. A máscara alfa evita que fundos e superfícies do cenário sejam tratados como parte da malha; referências antigas sem transparência dependem da segmentação heurística local e podem precisar de margem/contraste adequados. O instalador `INSTALAR_3D_LOCAL.bat` prepara o nó e os pesos públicos; no primeiro uso, o DINO ViT-B/16 pode ser baixado do Hugging Face. A execução DirectML na RX 580 e o consumo de RAM precisam ser confirmados no computador; erros de memória ou de operação são devolvidos ao usuário sem fallback de nuvem.
