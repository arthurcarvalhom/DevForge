# Game Content Studio — versão 0.5.5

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

## Imagem de referência e geração de modelo 3D (0.5.5)

- A imagem de referência e o modelo 3D são operações separadas; o usuário escolhe quando executar cada uma.
- A geração 2D permite selecionar ComfyUI local (DirectML) ou Stable Image Core em nuvem.
- A geração 3D exige uma imagem de referência salva. O DevForge envia os bytes da versão atual dessa imagem a Stable Fast 3D ou SPAR3D; não envia um prompt para criar outra referência.
- O retorno 3D precisa ser um GLB válido. A imagem permanece vinculada a `linkedImageAssetId`; o modelo é salvo em um asset separado e vinculado a `linkedAssetId`.
- Regenerar um modelo GLB acrescenta uma versão ao asset 3D existente. Regenerar a imagem altera somente a referência; não regenera o GLB.
- A geração 3D em nuvem pode consumir créditos e exige confirmação. Não há repetição automática após timeout, para reduzir risco de cobrança duplicada.
- A API em nuvem aceita `COMFY_API_KEY` (Comfy Platform) e usa `COMFY_API_BASE_URL` (`https://stability.comfy.org`). `STABILITY_API_KEY` é aceita como chave legada durante a migração. As chaves são lidas somente no servidor e nunca retornadas ao navegador.
- Se `COMFYUI_CHECKPOINT_NAME` estiver vazio ou não corresponder a um checkpoint instalado, o servidor seleciona automaticamente o primeiro checkpoint listado pelo ComfyUI local.

### Fluxo 3D

1. Gere ou associe a imagem de referência do item.
2. Revise a imagem e mantenha-a como referência aprovada.
3. Clique em `Gerar modelo 3D a partir da referência`.
4. Escolha Stable Fast 3D ou SPAR3D e confirme a geração em nuvem.
5. O GLB retorna ao Asset Manager, é associado à ficha e aparece na prévia 3D. A imagem PNG/JPG/WEBP continua intacta.

### Configuração da API em nuvem

1. Crie uma chave na Comfy Platform e salve-a no `.env` como `COMFY_API_KEY`.
2. A URL padrão de compatibilidade é `https://stability.comfy.org`.
3. A chave antiga `STABILITY_API_KEY` é mantida temporariamente como fallback de migração; prefira a nova chave Comfy.
4. Não envie a chave em conversas nem ao navegador.

## Geração de imagem de referência (0.5.4)

- O painel do Game Content Studio oferece um seletor entre `ComfyUI local` e `Stability AI`.
- ComfyUI é o provedor padrão. O DevForge verifica o servidor local em `http://127.0.0.1:8188` e o checkpoint `v1-5-pruned-emaonly-fp16.safetensors`.
- Ao gerar, o servidor do DevForge monta um workflow API (checkpoint, prompts positivo/negativo, latent 512×512, KSampler, VAE Decode e Save Image), envia-o ao ComfyUI, acompanha a execução e baixa a imagem final. Não é necessário montar nós manualmente na interface do ComfyUI.
- Para usar DirectML, mantenha o ComfyUI iniciado com `main.py --directml 0`. A geração local não consome créditos da Stability AI.
- A Stability AI continua como alternativa opcional em nuvem; só é chamada quando escolhida explicitamente e após confirmação de possível consumo de créditos.
- Os arquivos de ambos os provedores são salvos em `storage/uploads`, cadastrados como assets na categoria Imagens, guardados na pasta virtual `Referências` e associados ao item. Novas gerações preservam as versões anteriores.

### Configuração local

1. Inicie o ComfyUI DirectML no computador e mantenha o processo aberto.
2. Confirme que `http://127.0.0.1:8188` abre no navegador.
3. Confira se o checkpoint existe em `ComfyUI/models/checkpoints/` e se aparece em `Load Checkpoint`.
4. No DevForge, selecione `Local — ComfyUI / RX 580` no painel de geração.

O endereço, o nome do checkpoint e o tempo máximo podem ser alterados no `.env` usando `COMFYUI_BASE_URL`, `COMFYUI_CHECKPOINT_NAME` e `COMFYUI_GENERATION_TIMEOUT_MS`. Os valores padrão atendem à instalação local descrita neste guia.

- Disponível na ficha detalhada de cada item já salvo.
- Usa a ficha (nome, tipo, categoria, descrição, materiais, cores e aparência) para montar um prompt de render isolado de asset 3D.
- A alternativa em nuvem é Stability AI Stable Image Core; o botão só fica disponível quando `STABILITY_API_KEY` estiver configurada no `.env` local.
- Cada geração na nuvem exige confirmação, pois pode consumir créditos da conta Stability AI.
- A imagem gerada é salva em `storage/uploads`, cadastrada como asset na categoria Imagens, guardada na pasta virtual `Referências` e associada ao item.
- Se já houver uma imagem de referência, a geração cria uma nova versão do mesmo asset, preservando versões anteriores.
- A API key não é exposta ao navegador nem armazenada no banco de dados. `.env` é ignorado pelo Git.
- Esta etapa gera apenas a imagem de referência 2D. A geração de malha/modelo 3D continua sendo uma integração separada.

### Configuração

1. Para geração local, inicie o ComfyUI DirectML e mantenha a janela aberta; a integração padrão usa `http://127.0.0.1:8188`.
2. Para geração em nuvem, crie uma chave na plataforma da Stability AI e preencha `STABILITY_API_KEY=sua_chave` no `.env` local.
3. Reinicie o DevForge após alterar `.env`. O painel mostrará o estado de conexão dos provedores.

## Próximas etapas planejadas

1. Vincular um registro de conteúdo a um asset 3D.
2. Adicionar personagens, habilidades, inimigos, itens e missões.
3. Definir um esquema de exportação estável em JSON.
4. Criar adaptadores para Unreal Engine e Unity.

A exportação ainda não está implementada.
