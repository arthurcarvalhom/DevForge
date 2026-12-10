## Carteira de moedas por projeto (0.5.75)

- Cada projeto possui uma carteira persistente independente, separada do estoque de itens. O saldo é um inteiro não negativo, limitado a 999.999.999 moedas.
- Ao receber XP pela conclusão de uma missão, o sistema credita também o campo `currencyReward` da missão, junto com os itens vinculados e o registro de conclusão, na mesma gravação.
- Missões não repetíveis não podem pagar moedas duas vezes; missões repetíveis pagam a cada conclusão registrada.
- `GET /api/projects/:projectId/inventory` retorna `currencyBalance` e `currencyHistory`, além do estoque e histórico de fabricação.
- `POST /api/projects/:projectId/inventory/currency/adjust` aceita `delta` inteiro positivo ou negativo (até 999.999 por operação) e uma observação opcional. O saldo nunca pode ficar negativo.
- A interface permite visualizar o saldo e as movimentações recentes e fazer ajustes manuais para testes.
- Projetos existentes ou backups anteriores não precisam de migração: a carteira ausente é interpretada como saldo zero. A exclusão do projeto também remove sua carteira.

## Recompensas de missão vinculadas (0.5.74)

- Cada missão pode apontar para até 20 registros do tipo Item do mesmo projeto, com quantidade inteira entre 1 e 9.999.
- Ao receber a recompensa de XP da missão no Inventário, os itens vinculados são adicionados ao estoque automaticamente. A entrega e a conclusão da missão são persistidas junto com o XP.
- Missões não repetíveis entregam os itens uma única vez; missões repetíveis entregam os itens a cada conclusão registrada.
- A API agrega linhas repetidas do mesmo item, valida o limite de estoque e impede a conclusão parcial quando a recompensa não é válida.
- Renomear um item atualiza as fichas de missão; itens vinculados ou ainda presentes no inventário não podem ser removidos, convertidos ou transferidos para outro projeto. Zere o estoque e remova vínculos antes de excluir ou transferir.
- Os vínculos estruturados são exportados em `itens_recompensa_missao` no CSV geral e continuam fora do preset Unreal até a etapa final.

## Diálogos e lore (0.5.73)

- Diálogos: saudações, falas de missão, comércio, combate, despedidas, falas ambientais e escolhas; cada ficha registra falante, texto, tom, gatilho, condições e respostas.
- Lore: mundo, história, locais, facções, culturas, artefatos, lendas e documentos; cada ficha registra autor/origem, época, local, conteúdo e termos relacionados.
- Os dois tipos aceitam busca, categorias, edição, duplicação, sugestões revisáveis do ATLAS e exportação no CSV geral.
- Não recebem modelo 3D nem geração automática de imagem de referência. Imagens de apoio podem ser associadas pelo Asset Manager.
- Permanecem fora do preset Unreal até a etapa final de integração.

## Inventário e fabricação (0.5.67)

- Cada projeto possui um inventário persistente separado, indexado pelo ID dos itens do catálogo.
- `GET /api/projects/:projectId/inventory` consulta as quantidades atuais, detalhes básicos dos itens e histórico recente de fabricação.
- `POST /api/projects/:projectId/inventory/adjust` recebe `itemId` e `delta` inteiro positivo ou negativo para adicionar/retirar estoque. Não permite quantidade negativa nem itens de outro projeto.
- `POST /api/projects/:projectId/craft` recebe `recipeId` e `quantity` (1 a 999). A API confere os ingredientes, consome as quantidades necessárias e entrega os resultados da receita; a operação só é persistida se todas as validações passarem.
- O histórico mantém até 500 operações, incluindo receita, lote, materiais consumidos, resultados e data. O inventário agrega unidades por item; o limite de pilha é metadado para a futura interface de inventário.
- Nesta etapa não há personagem ativo: nível mínimo, habilidade exigida, estação e duração ainda não bloqueiam a chamada de fabricação. Esses requisitos serão conectados quando existir perfil/progressão de personagem e execução de crafting no jogo.

## Receitas de fabricação (0.5.66)

- `recipe` é um tipo próprio do Game Content Studio, com categorias de ferraria, alquimia, culinária, refinamento e encantamento.
- Cada receita exige ao menos um ingrediente e um resultado. São aceitos até 20 ingredientes e 10 resultados; cada linha referencia um registro `item` do mesmo projeto e guarda quantidade inteira de 1 a 9.999.
- A ficha também registra estação de fabricação, habilidade exigida (referência opcional a uma `skill` do mesmo projeto), nível mínimo e tempo em segundos.
- O servidor sincroniza os nomes de ingredientes/resultados e da habilidade quando os registros vinculados são renomeados. Referências em uso impedem exclusão, troca de tipo ou mudança de projeto.
- O CSV geral exporta listas de ingredientes e resultados em JSON, IDs, estação, habilidade, nível e tempo. Duplicar uma receita cria uma ficha independente sem alterar os itens referenciados.
- Esta versão estrutura e exporta dados; ainda não consome itens do inventário nem executa a fabricação dentro do jogo. O preset Unreal segue limitado a armas e armaduras.

## Itens do catálogo e loot referenciado (0.5.65)

- O tipo `item` reúne minérios, madeira, pedra, couro, ervas, gemas, essências, materiais processados, poções, alimentos, pergaminhos, itens de missão, moedas e outros itens.
- Cada ficha registra se pode ser empilhada, o limite por pilha, peso por unidade e valores de compra/venda.
- Drops novos usam `itemId` para referenciar uma ficha `item` do mesmo projeto. O servidor confere tipo e projeto, sincroniza o nome quando o item é renomeado e bloqueia exclusão, mudança de projeto ou conversão de tipo enquanto houver inimigos usando a referência.
- Drops legados com apenas `name` continuam válidos até serem vinculados manualmente.
- O CSV geral inclui `itemData` em colunas próprias e mantém `itemId` dentro do JSON da tabela de loot. O preset Unreal continua sem exportar itens nesta etapa.

## Tabela de loot por inimigo (0.5.64)

- Cada ficha de inimigo pode armazenar até 20 drops, cada um com nome, chance percentual e quantidades mínima e máxima.
- O servidor normaliza os registros e valida chance de 0 a 100%, quantidades inteiras de 1 a 9.999 e quantidade máxima maior ou igual à mínima.
- Registros antigos sem `enemyData` continuam válidos. A duplicação cria uma tabela independente e o CSV geral inclui a estrutura dos drops.
- Os nomes são descrições textuais; vínculo por ID a itens, materiais ou receitas será tratado em uma etapa própria do catálogo.
- O preset Unreal permanece inalterado nesta etapa.

## Correção final e localizada da máscara da espada (0.5.48)

- O fechamento 3×3 que havia sido aplicado ao objeto inteiro na 0.5.47 foi removido. Ele agora atua apenas na região geométrica da lâmina entre a ponta e a guarda.
- O perfil é estimado numa faixa de ±7,5% da altura, aceita colunas com pelo menos dois pixels reconhecidos, usa percentis 5/95 e suavização de cinco amostras. Isso reconstrói falhas curtas sem usar fragmentos de fundo afastados como bordas.
- A máscara continua preservando o cabo, a guarda e o pomo; pixels selecionados como espada ficam totalmente opacos. O suavizado é mantido somente fora da seleção.
- Prompt, denoise 0,42, CFG 5,2, 22 passos e 640×384 são preservados. O separador genérico e o fluxo das luvas permanecem iguais.

## Selagem final de microporos na espada (0.5.47)

- Acrescentado fechamento morfológico 3×3 após os fechamentos horizontal 5×15 e vertical 9×3 para fechar os últimos microporos e pequenas rachaduras diagonais na máscara alfa.
- A intervenção é pequena e limitada à máscara; mantém a silhueta, o cabo, o perfil interpolado da lâmina, o preenchimento de furos e a remoção do fundo.
- Prompt e parâmetros de geração permanecem iguais aos da versão 0.5.46. O separador genérico e o fluxo das luvas não mudam.

## Acabamento da máscara alfa da espada (0.5.46)

- Depois de remover o fundo e reconstruir a faixa da lâmina, a máscara recebe fechamento morfológico horizontal 5×15 e vertical 9×3 para fechar pequenos cortes que ainda geravam transparência interna.
- A sequência conserva a preservação do cabo, a seleção do componente principal e o limite de rejeição para fundos contaminados da versão 0.5.45.
- Não altera prompt, geometria gerada, denoise ou resolução. O fluxo das luvas permanece inalterado.

## Continuidade opaca da lâmina na máscara alfa (0.5.45)

- O separador estima os limites superior e inferior da lâmina nas colunas ainda reconhecidas como objeto e interpola pequenas falhas até a guarda. Isso evita que reflexos de aço semelhantes ao fundo virem janelas transparentes.
- O perfil é suavizado antes de restaurar somente a faixa da lâmina; não altera prompt, denoise nem geometria produzida pelo modelo.
- Buracos internos fechados na silhueta são preenchidos por flood fill a partir do canto externo da imagem, preservando o fundo exterior transparente.
- O prompt e o fluxo das luvas permanecem inalterados. Parâmetros de geração preservados da 0.5.44.

## Preservação do cabo escuro e continuidade da lâmina (0.5.44)

- O separador da espada identifica a guarda transversal na faixa direita da arma e preserva um corredor estreito para o cabo até próximo da extremidade do pomo. Isso evita que o couro escuro seja confundido com um fundo igualmente escuro.
- O fechamento morfológico horizontal usa kernel 3×9 para unir pequenas falhas na máscara sem recuperar a área grande do fundo.
- Denoise reduzido para 0,42 (22 passos, CFG 5,2) para preservar melhor a geometria da espada isolada.
- O prompt pede lâmina contínua sem buracos ou pedaços ausentes, cabo cilíndrico de couro de 12 a 15% do comprimento total e pomo distinto. O fluxo das luvas permanece inalterado.

## Separador específico de espada e bloqueio de máscara contaminada (0.5.43)

- Adicionado DevForgeIsolateSword, separado do algoritmo genérico usado por armaduras e demais itens.
- A cor estimada do fundo é marcada como fundo definitivo; antes, o GrabCut podia reclassificar uma área de cenário como parte do objeto.
- A segmentação é restrita à faixa central horizontal esperada da espada, mantém o componente principal e descarta fragmentos desconectados.
- Máscaras com cobertura superior a 30% são rejeitadas; a geração é interrompida com uma mensagem em vez de produzir outra imagem com o fundo da base.
- O workflow usa o separador especializado antes da codificação VAE e após a geração. O nó genérico das outras categorias não muda.
- O inicializador copia a versão atual do nó Python para custom_nodes/ComfyUI-DevForge-TripoSR/devforge_glb.py; o ComfyUI precisa ser reiniciado para carregá-la. Nenhum novo modelo ou pacote Python.

## Separação do fundo e nova interpretação da espada (0.5.42)

- Antes do img2img, o DevForge usa o nó de isolamento OpenCV/GrabCut que já integra a instalação local para separar a espada da imagem-base.
- A espada isolada é composta sobre um fundo cinza uniforme de 640×384 com nós nativos do ComfyUI. O modelo não recebe diretamente cenário, papel, mesa, sombras ou objetos que estavam ao redor da base.
- O prompt trata a espada isolada como referência aproximada de categoria, proporções e linguagem visual; pede uma nova renderização e proíbe copiar a fotografia, o fundo, o enquadramento e defeitos da base.
- Denoise 0,55, CFG 5,2 e 22 passos; resolução mantida para controlar o uso de memória.
- O prompt e o fluxo das luvas permanecem inalterados.

## Reconstrução de espada a partir da imagem-base (0.5.41)

- A imagem-base é usada como referência de estilo, materiais e composição; ela não deve limitar a geometria quando estiver incompleta.
- O prompt prioriza a construção completa em uma ordem fixa: ponta afiada à esquerda, lâmina longa e afilada, guarda transversal, empunhadura cilíndrica separada revestida de couro e pomo à direita.
- Caso a base omita ou corte qualquer componente, o modelo recebe instrução explícita para reconstruí-lo, sem copiar a omissão.
- Corrigido um descarte de informações: materiais, cores, detalhes visuais, descrição do item e instruções adicionais agora são incluídos depois das regras essenciais de geometria.
- Img2img: denoise 0,38, CFG 5,2 e 22 passos. A resolução permanece 640×384 para controlar o uso de memória.
- O fluxo, o prompt e os parâmetros das luvas permanecem inalterados.

## Habilitação e diagnóstico do botão de geração (0.5.40)

- A existência de uma imagem-base confirmada não desabilita o botão "Gerar imagem de referência". O botão de detalhes fica bloqueado apenas durante processamento; o botão no workspace também exige item selecionado.
- Se o usuário clicar quando o ComfyUI estiver fechado ou sem checkpoint, a interface atualiza a checagem, apresenta o motivo preciso no status e exibe aviso. Assim, não há botão cinza sem explicação.
- A validação de imagem-base vem antes da disponibilidade do provedor, para uma mensagem clara sobre cada etapa.
- O fluxo das luvas permanece inalterado.

## Correção de versão cliente/servidor (0.5.39)

- A confirmação da imagem-base consulta /api/health caso o PATCH não devolva o ID esperado. Se interface e servidor estiverem em versões diferentes, mostra a versão de cada um e orienta a reinicialização.
- O inicializador PowerShell extrai APP_VERSION de src/server.js e só considera a instância pronta quando /api/health devolve a mesma versão.
- Se uma instância desatualizada for encontrada, somente o PID registrado e validado como o servidor exato do DevForge pode ser encerrado automaticamente. Se o processo não for identificado com segurança, o inicializador interrompe e orienta o encerramento manual.
- Prompts de espada/luvas e workflow img2img não foram alterados.

## Confirmação persistente da imagem-base (0.5.38)

- Após o PATCH, a interface exige que o servidor retorne o ID da imagem-base esperado. Se retornar, atualiza o item ativo, exibe feedback permanente "IMAGEM-BASE CONFIRMADA" e bloqueia o botão para a imagem já salva.
- Enquanto o PATCH está em curso, a interface mostra estado de confirmação. Em caso de erro, apresenta "NÃO CONFIRMADA" e permite tentar novamente.
- Alterar o seletor para outra imagem reabilita a confirmação; voltar à imagem salva mostra que ela já está ativa.
- A ligação do botão é feita explicitamente por onclick. O fluxo de geração das luvas não foi alterado.

## Correção da confirmação da imagem-base (0.5.37)

- Ao confirmar uma imagem existente, a interface usa a resposta PATCH para atualizar somente o item em edição e a miniatura. Não recarrega tudo nem chama novamente `showModal()` no diálogo que já está aberto.
- O botão exige uma imagem válida selecionada no mesmo projeto; deixar o menu vazio não remove a base.
- Ao enviar arquivo novo, a tela confirma o vínculo e atualiza a prévia sem reabrir o diálogo.

## Prévia e confirmação da imagem-base (0.5.36)

- A área de imagem-base exibe uma miniatura persistente da imagem escolhida. A seleção no menu aparece como “SELECIONADA · AINDA NÃO ATIVA” até ser confirmada.
- Após upload ou confirmação, a tela atualiza os assets e o cadastro do item e exibe “IMAGEM-BASE ATIVA”. O campo de arquivo é limpo após upload bem-sucedido, mas o asset fica salvo e continua visível.
- A geração da espada é bloqueada na interface enquanto o item não tiver uma imagem-base confirmada.
- O fluxo de geração das luvas permanece inalterado.

## Ajuste de arquivo temporário (0.5.35)

- Corrigida a normalização de espaços no nome de arquivo enviado ao ComfyUI no fluxo img2img.

## Correção do workflow img2img (0.5.34)

- Ajustados os índices de saída dos nós CLIPTextEncode usados pelo KSampler. O restante do fluxo, a imagem-base, a intensidade de alteração e os prompts de outras categorias permanecem inalterados.

# Game Content Studio — versão 0.5.48

## Geração de espada por imagem-base (0.5.33)

- Espadas usam ComfyUI img2img: a imagem original enviada ou selecionada no projeto é carregada como entrada, redimensionada para 640×384 e codificada pelo VAE antes do KSampler.
- O fluxo usa denoise 0,22 e CFG 4,5 para priorizar a preservação da silhueta e das proporções, ajustando principalmente materiais e acabamento. O fundo neutro da imagem-base é mantido para o isolamento automático posterior.
- A imagem-base fica em `Referências/Base`, separada da saída gerada em `Referências`. Ela não é sobrescrita por novas gerações.
- A geração de espada por texto puro é bloqueada quando não há base válida. Use PNG, JPG ou WEBP de até 10 MB.
- Luvas e outras categorias permanecem no fluxo anterior; o prompt das luvas de ferro espinhoso não foi alterado.

## Prompt compacto para espada completa (0.5.32)

- O prompt da espada foi reduzido para caber melhor no codificador do checkpoint local. A descrição começa pela espada inteira e pela lâmina longa; em seguida define guarda, empunhadura curta de couro e pomo, todos no mesmo eixo.
- A lista negativa foi simplificada para evitar excesso de termos. Não exige textura em espiral nem detalhes decorativos que possam disputar espaço com a silhueta principal.
- O prompt das luvas de ferro espinhoso permanece inalterado.

## Empunhadura de couro e acabamento clássico (0.5.31)

- Cabo da espada pedido como cilindro revestido por tiras de couro escuro em espiral, com textura fosca e contraste com o aço polido da lâmina, guarda e pomo.
- A espada usa proporções clássicas, decoração discreta e fuller sutil; são excluídas empunhaduras de metal sem revestimento.
- O prompt das luvas de ferro espinhoso permanece inalterado.

## Correção da empunhadura da espada (0.5.30)

- Removida a exclusão genérica de objetos de couro do prompt negativo da espada, que podia inibir o cabo revestido de couro.
- A empunhadura deve ficar claramente visível e ocupar cerca de 20% do comprimento, depois da guarda e antes do pomo. Bolsas, cintos, bainhas e couro isolado continuam excluídos.
- O prompt das luvas com material de ferro foi preservado sem alterações.

## Aço visível na espada e nas luvas (0.5.29)

- Espada: a lâmina de aço longa, larga e pontiaguda é a parte principal (aprox. 75% do comprimento); o cabo escuro e a guarda são menores. A lista negativa exclui imagens de couro isolado.
- Luvas: duas peças com a silhueta preservada, construídas com placas de aço sobrepostas, dedos articulados metálicos, polegar, dorso e punho em metal cinza-prateado. Couro, tecido, camurça e borracha são excluídos para evitar aparência de luva de tecido/couro.
- Espinhos continuam como peças físicas fixadas nas placas. Sem novos modelos ou aumento de resolução.

## Prompts compactos para espada e luvas (0.5.28)

- Espada e luva espinhosa usam prompts compactos específicos em vez do bloco longo de instruções. O objetivo é manter as instruções principais dentro do contexto do codificador CLIP do checkpoint local.
- Espada: lâmina longa e reta, guarda perpendicular, empunhadura de couro e pomo, uma única peça horizontal.
- Luvas: duas manoplas completas de ferro/aço cinza-prateado, dedos articulados, punho medieval simples e espinhos físicos em ambas. São excluídos tecido colorido, relógio, neon e eletrônicos.
- Outros subtipos continuam com o fluxo anterior. Sem novo modelo, dependência ou aumento de resolução.

## Lâmina completa e luvas sem elementos tecnológicos (0.5.27)

- A espada dá prioridade visual à lâmina longa de aço (70–75% do comprimento); o cabo com guarda, empunhadura de couro e pomo permanece obrigatório. O prompt também exclui imagens que mostrem somente o cabo.
- As luvas usam metal cinza-prateado com reflexos metálicos visíveis; são excluídos preto não metálico, neon, LEDs, telas, relógios e dispositivos eletrônicos no punho.
- Luvas espinhosas exigem três a cinco espinhos de aço presos aos nós dos dedos e ao dorso de cada peça. O punho é uma braçadeira medieval de placas metálicas.
- Sem aumento de resolução nem novos modelos.

## Empunhadura, pares e espinhos de ferro (0.5.26)

- A espada exige uma empunhadura cilíndrica de couro, visível e separada da lâmina, entre a guarda e o pomo. A expressão negativa que mencionava espada sem punho foi removida.
- A composição final varia por subtipo. Luvas, adagas, pernas e botas são descritas como pares; a instrução anterior de um único equipamento não pode mais reduzir o par a uma peça.
- Luvas com “espinho”/“espinhoso” no nome ou descrição recebem espinhos curtos de ferro nos nós dos dedos, dorso e punhos, preservando a leitura dos cinco dedos.
- Sem aumento de resolução ou novos modelos.

## Material de ferro e espada sem cruzamento (0.5.25)

- Luvas blindadas recebem um bloqueio de material: ferro/aço em cinza frio e gunmetal; ouro, dourado, latão, bronze e cobre são excluídos.
- Espada é descrita como uma única lâmina reta na horizontal, com guarda transversal normal, empunhadura e pomo no mesmo eixo. Lâminas extras, espadas cruzadas e composição em X são excluídas.
- Não foi aumentada a resolução nem adicionado modelo ou dependência.

## Consistência de espada e luvas (0.5.24)

- A espada usa um quadro horizontal 640×384, com área total menor que 512×512, e uma instrução curta para manter a lâmina, guarda, empunhadura e pomo conectados.
- Luvas deixam de sofrer o conflito em que o prompt pedia duas peças enquanto o negativo proibia múltiplos objetos. O par exige as duas luvas na mesma escala e distância da câmera.
- Adagas, luvas, pernas e botas podem formar os pares cadastrados; o negativo bloqueia peças extras, não os pares necessários.
- O recorte transparente não foi alterado, pois as imagens enviadas mostram os problemas principais já na forma gerada.

## Correção de inicialização (0.5.23)

- Corrigido o apóstrofo no texto do prompt para o Node.js interpretar o arquivo sem erro de sintaxe.
- Nenhuma mudança na geração de imagem, no recorte transparente ou nos modelos nesta correção.

## Silhueta mais simples e preservação de detalhes (0.5.22)

- O prompt de espada foi simplificado para uma espada medieval tradicional com lâmina, guarda, cabo de couro e pomo em perfil horizontal.
- O prompt de luvas não usa mais termos negativos como "human fingers"; cada peça é descrita como uma luva blindada inteira, com dedos presos à palma.
- A segmentação transparente mantém componentes menores, reduzindo o risco de apagar detalhes separados de armaduras.



## Estrutura completa de armas e armaduras (0.5.20)

- Espadas exigem lâmina metálica longa, guarda, empunhadura texturizada separada e pomo. A lâmina deve ocupar aproximadamente 70% do comprimento total; o cabo não pode se fundir à lâmina nem desaparecer.
- Luvas exigem dedos segmentados, polegar, articulações, placas dos nós dos dedos, proteção do dorso e punho em camadas. A lista negativa não bloqueia mais dedos de forma genérica.
- A vista das luvas mantém as peças separadas e permite leve inclinação independente para revelar volume e detalhes.
- A alteração é somente de prompt; não instala modelos, não aumenta resolução e mantém a geração local.



## Consistência da forma e orientação (0.5.19)

- O nome do item não é mais enviado ao gerador de imagens. Ele continua nos metadados e no arquivo salvo, mas não pode influenciar a forma gerada.
- Cada subtipo tem uma vista de catálogo fixa: espadas em perfil lateral horizontal; arco, cajado e lança verticais; capacete, peitoral, luvas, botas e escudo em vistas frontais.
- Inclinação dramática, diagonal, foreshortening e perspectiva exagerada são excluídos. A câmera e a silhueta são reforçadas no final do prompt.
- Descrição, materiais, cores e orientação adicional continuam sendo considerados como detalhes decorativos, sem permissão para alterar a categoria ou a câmera.


## Correspondência física da referência (0.5.18)

- Cada subtipo recebe uma instrução anatômica obrigatória: espadas com lâmina, guarda, cabo e pomo; arco com haste curva e corda; lança com haste e ponta; armaduras com a forma da peça correspondente.
- O nome do item é tratado como título do equipamento. O nome e a decoração não podem substituir a categoria física selecionada.
- Cada subtipo tem exclusões explícitas de formatos incompatíveis. Para espadas, a geração exclui pistolas, armas de fogo e componentes como cano, gatilho, carregador e empunhadura de pistola.
- Os campos visuais e a orientação adicional continuam sendo considerados, mas a silhueta da categoria cadastrada tem prioridade.


## Qualidade da imagem de referência (0.5.17)

- O prompt reforça a geração de um único equipamento inteiro, com fundo chroma green sólido e uniforme, sem papel, quadro, textura, chão, cenário ou sombra externa.
- O workflow usa DPM++ 2M Karras com 24 passos para melhorar o acabamento visual sem aumentar a resolução de 512×512.
- O nó `DevForgeIsolateObject` estima a cor do fundo a partir das bordas em LAB e combina essa informação com GrabCut. Regiões próximas ao fundo são marcadas como provável fundo; a borda externa é fundo certo e uma pequena região central ancora o equipamento.
- A imagem aprovada continua sendo salva como PNG RGBA transparente. O original é preservado quando uma nova versão é gerada.
- Nenhum modelo adicional pesado é instalado; a segmentação continua usando OpenCV já instalado no ambiente ComfyUI.


O módulo cadastra dados de gameplay sem misturá-los aos arquivos do Asset Manager.

## Reconstrução 3D local (0.5.15)

- A imagem de referência continua sendo gerada e aprovada pelo ComfyUI. Ela é a entrada dos motores 3D e não é substituída pelo GLB.
- **Modelado local — ONNX/DirectML:** opção recomendada quando instalado. O DevForge chama `%LOCALAPPDATA%\\Programs\\Modelado\\modelado-cli.exe` por linha de comando. O instalador fica em `INSTALAR_MODELADO_3D.bat`; a primeira geração baixa cerca de 1,0 GB de modelos no modo GPU ou 1,85 GB no modo CPU.
- **ComfyUI local — TripoSR:** alternativa já existente, mantida para comparar resultados.
- O Modelado executa a reconstrução TripoSR convertida para ONNX, com DirectML quando disponível e CPU como alternativa. Não é um modelo de IA diferente do TripoSR; a diferença principal é o runtime e a configuração da reconstrução.
- O DevForge chama somente o comando local `object` do Modelado. Não chama os comandos `cloud`, não utiliza chaves/API e não envia a referência a serviços externos.
- A medição publicada pelo projeto em outro PC indica aproximadamente 1,8 GB de RAM e 2,5 GB de VRAM no modo DirectML padrão; no modo CPU, cerca de 4,2 GB de RAM. O desempenho e o consumo exatos na RX 580/i7-870 ainda precisam ser testados.
- Os arquivos intermediários são criados em uma pasta temporária e removidos ao final. O GLB é versionado e salvo separadamente no Asset Manager.
- Antes da execução Modelado, o DevForge confere se a fila do ComfyUI está vazia, solicita a liberação dos modelos e executa uma prévia temporária de 8×8 pixels para acordar o worker ocioso e garantir que as flags de descarregamento sejam processadas. Se houver geração 2D em andamento ou pendente, a reconstrução 3D é recusada até a fila ficar livre.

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
- A geração de referências e a reconstrução 3D usam o ComfyUI local. As referências novas passam pelo isolamento automático do equipamento e são salvas em PNG com transparência.

## Isolamento da referência visual (0.5.11)

- O objetivo da referência é mostrar apenas um equipamento por imagem, inteiro, centralizado e com margem ao redor.
- O workflow 2D passa a usar o nó local `DevForgeIsolateObject`, baseado em OpenCV/GrabCut, para separar o objeto do fundo e salvar PNG RGBA com transparência.
- A reconstrução TripoSR recebe a máscara alfa separadamente em `reference_mask`; ela substitui a hipótese de tratar cenário, chão ou areia como geometria.
- Referências antigas sem canal alfa também passam pelo nó de isolamento antes do TripoSR. A segmentação automática depende de silhueta, contraste e margem livre; o resultado deve ser conferido na primeira utilização.
- O instalador verifica e instala OpenCV somente quando o módulo `cv2` está ausente; não substitui nem atualiza PyTorch/DirectML.

## Imagem de referência e modelo 3D local (0.5.7)

- A geração da referência 2D e a reconstrução 3D são operações independentes. O usuário aprova a imagem antes de iniciar o 3D.
- As referências 2D continuam sendo geradas exclusivamente pelo ComfyUI local em `http://127.0.0.1:8188`.
- A reconstrução 3D usa TripoSR dentro do ComfyUI, sem chamadas de API, contas ou créditos. O DevForge envia ao ComfyUI local os bytes da versão aprovada da referência.
- O workflow inicial usa resolução geométrica 128 e blocos menores para reduzir a pressão de memória. A qualidade e a velocidade dependem do DirectML e da memória disponível.
- O GLB é salvo como asset separado em `Modelo 3D`, associado a `linkedAssetId`, com histórico de versões e referência de origem. A imagem original permanece intacta.
- O nó comunitário TripoSR e os pesos do modelo são instalados localmente. O modelo TripoSR é publicado sob licença MIT; o nó ComfyUI utilizado possui licença GPL-3.0.
- A primeira reconstrução pode baixar o arquivo público de configuração do DINO ViT-B/16 pelo Hugging Face; os pesos do modelo TripoSR estão no arquivo `model.ckpt` já instalado. Isso é download de arquivos públicos, não uma chamada de API de geração.

### Instalação do gerador 3D

1. Feche o ComfyUI.
2. Na pasta do DevForge atualizada, execute `INSTALAR_3D_LOCAL.bat`.
3. O instalador detecta o Python usado pelo ComfyUI, instala apenas as dependências ausentes e baixa os pesos TripoSR (aproximadamente 1,68 GB).
4. Abra novamente o ComfyUI e depois o DevForge.
5. Abra a ficha de um item que já tenha imagem de referência. Quando os nós e os pesos forem detectados, o botão de geração 3D ficará habilitado.

O instalador guarda os pesos em `ComfyUI/models/checkpoints/TripoSR/model.ckpt`. O DevForge exclui essa pasta da seleção automática do checkpoint de imagem para não confundir o modelo 3D com o Stable Diffusion.

### Limites do primeiro teste

- O computador em uso tem RX 580 8 GB e 8 GB de RAM. O TripoSR indica cerca de 6 GB de VRAM para uma imagem em sua documentação; o uso com DirectML nessa máquina ainda precisa ser validado.
- Feche navegador, ATLAS e outros programas pesados antes da primeira reconstrução. Não gere uma imagem 2D ao mesmo tempo.
- O primeiro fluxo usa malha com cores por vértice; não promete ainda texturas PBR de qualidade final.
- Uma única imagem não mostra o verso nem toda a geometria do objeto. O modelo precisa inferir partes ocultas; por isso, use uma referência com silhueta clara, objeto inteiro e fundo simples.
- Se o DirectML não suportar alguma operação ou faltar memória, o DevForge exibirá o erro e preservará a imagem de referência. Nenhum fallback para a nuvem será acionado.

## Próximas etapas planejadas

1. Vincular um registro de conteúdo a um asset 3D.
2. Adicionar personagens, habilidades, inimigos, itens e missões.
3. Definir um esquema de exportação estável em JSON.
4. Criar adaptadores para Unreal Engine e Unity.

A exportação ainda não está implementada.


## Export Center (0.5.49)

O workspace inclui uma tela de exportação por projeto. O pacote ZIP contém:

- `manifest.json` com os metadados do projeto, registros de Game Content, assets, versões e caminhos relativos dos arquivos incluídos.
- `game-content.csv` com uma linha por item e colunas de atributos, requisitos, aparência e vínculos.
- `assets/` com os arquivos binários, separados por ID do asset e número da versão.
- `README.txt` com a explicação da estrutura.

Por padrão, somente a versão atual de cada asset é exportada. O histórico completo é opcional. O pacote não contém `.env`, banco local, conversas do ATLAS ou dados de outros projetos. A exportação cria cópias temporárias e não altera os arquivos originais. O limite bruto da exportação é de 2 GB por pacote.
