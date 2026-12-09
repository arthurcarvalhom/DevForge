# Game Content Studio — versão 0.5.6

O módulo cadastra dados de gameplay sem misturá-los aos arquivos do Asset Manager.

## Disponível nesta versão

- Armas: espada, espadão, adagas, arco, cajado, lança, machado, maça e outro.
- Armaduras: capacete, peitoral, luvas, calças, botas, escudo e outro.
- Raridades: comum, incomum, raro, épico e lendário.
- Edição e exclusão dos registros.
- Busca e filtros por projeto e tipo.

## Atributos

Armas: dano, velocidade de ataque, alcance, peso e chance crítica.

Armaduras: defesa, peso, resistência física e resistência mágica.

## Ficha visual e requisitos de uso

- Materiais, cores e descrição da aparência são campos visuais separados da descrição geral do item.
- Nível, força, destreza e inteligência podem ser definidos como requisitos mínimos opcionais.
- As imagens de referência aparecem em tamanho maior nos cards.
- O contexto textual de projeto enviado ao ATLAS inclui esses metadados, mas não transmite os arquivos de imagem ou modelos 3D. Quando um item tem modelo 3D e imagem de referência associados, a imagem funciona como capa do modelo na Biblioteca de assets e deixa de aparecer como um card separado enquanto o vínculo existir.

Os valores são dados de projeto. A versão atual não impõe fórmulas de balanceamento nem define como a engine deverá interpretar cada atributo. Requisitos em branco significam que o item não possui aquela exigência.

## Persistência

Os registros ficam em `gameContent` dentro de `data/db.json`, vinculados a um projeto por `projectId`. A coleção é independente de `assets` e não depende da existência de um arquivo GLB/FBX.

O Asset Manager também oferece navegação pelas pastas virtuais dos arquivos. Os caminhos são metadados, não diretórios físicos; mover um asset não altera seu conteúdo binário nem suas versões.

## Criação assistida por IA (0.4.9)

- No formulário de arma/armadura, a seção recolhível "Criar rascunho com IA" recebe uma descrição do item.
- O DevForge envia o pedido ao provedor local já configurado e solicita uma ficha em JSON.
- A resposta aparece em uma prévia; o usuário escolhe quando aplicá-la ao formulário.
- Aplicar a sugestão não salva o registro. É necessário revisar os campos e clicar em "Salvar item".
- Os números são sugestões iniciais, não uma fórmula de balanceamento. Projeto, categoria e tipo continuam definidos pelo usuário.
- A funcionalidade não cria imagens/modelos 3D e não modifica o repositório do ATLAS.

## Geração por descrição ou ideia aleatória e sessões separadas (0.5.0)

- O usuário pode gerar uma sugestão baseada em sua descrição ou pedir uma ideia aleatória para o tipo e categoria selecionados.
- O prompt informa ao modelo os itens já cadastrados no projeto para reduzir repetições.
- Cada sessão de criação usa uma conversa própria do ATLAS, separada da conversa geral do Assistente IA e das outras sessões de criação.
- Os identificadores de sessões recentes são mantidos no banco local do DevForge; o histórico das conversas continua no ATLAS. O mapa local é limitado às 40 sessões mais recentes.
- Aplicar uma sugestão apenas preenche o formulário; salvar continua sendo uma ação explícita.

## Catálogo compacto e detalhes sob demanda (0.5.1)

- Os cards do catálogo mostram somente miniatura, nome, categoria/tipo, raridade e projeto.
- Clicar em um card abre a ficha detalhada em uma janela separada.
- A ficha diferencia a imagem de referência (intenção visual) da prévia do modelo 3D associado (resultado atual).
- A prévia 3D web funciona para GLB/glTF. Outros formatos continuam associados e podem ser abertos pelo Asset Manager.
- A geração de imagens de referência 2D já está integrada ao ComfyUI local; a geração de malhas/modelos 3D ainda depende de uma integração específica.

## Imagem de referência e modelo 3D (0.5.6)

- A imagem de referência 2D e o modelo 3D são tarefas separadas. O usuário escolhe quando executar cada etapa.
- A geração de imagem usa exclusivamente o ComfyUI local em `http://127.0.0.1:8188`, pela GPU DirectML disponível no computador. Nenhuma API de imagem é chamada.
- O checkpoint local é detectado automaticamente quando `COMFYUI_CHECKPOINT_NAME` está vazio ou não corresponde a um checkpoint instalado.
- A imagem aprovada fica salva no Asset Manager e ligada ao item. A etapa 3D deve receber exatamente essa imagem como entrada e salvar o modelo em um asset separado, sem substituir a referência.
- A integração 3D local no ComfyUI ainda está em preparação e precisa ser validada neste computador antes de habilitar o botão. Até lá, o DevForge não envia imagens para serviços externos e não solicita chaves de API.
- O fluxo atual não possui serviços de geração em nuvem, chaves de API ou cobrança por geração.

### Fluxo planejado

1. Escolha **Gerar imagem de referência** para criar a referência no ComfyUI local.
2. Revise e aprove a imagem salva na ficha do item.
3. Escolha **Gerar modelo 3D a partir da referência**.
4. O DevForge enviará a referência aprovada ao modelo 3D local integrado ao ComfyUI.
5. O resultado GLB/mesh será salvo como asset separado, vinculado ao item e versionado sem modificar a referência.

### Configuração local

1. Inicie o ComfyUI DirectML no computador e mantenha o processo aberto.
2. Confirme que `http://127.0.0.1:8188` abre no navegador.
3. Confira se o checkpoint de imagem está em `ComfyUI/models/checkpoints/` e aparece em `Load Checkpoint`.
4. No DevForge, a geração de referência fica disponível quando o servidor e o checkpoint local estiverem prontos.

O endereço, o nome do checkpoint e o tempo máximo podem ser alterados no `.env` usando `COMFYUI_BASE_URL`, `COMFYUI_CHECKPOINT_NAME` e `COMFYUI_GENERATION_TIMEOUT_MS`. Não são necessárias chaves de API.

## Próximas etapas planejadas

1. Vincular um registro de conteúdo a um asset 3D.
2. Adicionar personagens, habilidades, inimigos, itens e missões.
3. Definir um esquema de exportação estável em JSON.
4. Criar adaptadores para Unreal Engine e Unity.

A exportação ainda não está implementada.
