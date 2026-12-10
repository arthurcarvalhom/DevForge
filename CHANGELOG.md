# 0.5.75 — 10/12/2026

- Adiciona carteira persistente de moedas separada do estoque de itens, com saldo e histórico de até 100 movimentações por projeto.
- A recompensa em moedas da missão é creditada junto com XP, itens e conclusão da missão, em uma única gravação; missões não repetíveis não pagam duas vezes.
- O endpoint de inventário retorna saldo e histórico; um endpoint de ajuste manual aceita créditos e débitos, valida limite e impede saldo negativo.
- A interface mostra carteira, histórico e controles de ajuste no painel Inventário e Fabricação.
- Projetos e backups antigos continuam compatíveis: a carteira começa com saldo zero quando ainda não existe.

# 0.5.74 — 10/12/2026

- Missões agora podem vincular até 20 itens do catálogo como recompensas, cada um com quantidade de 1 a 9.999.
- Concluir uma missão pelo fluxo de XP entrega os itens ao inventário do projeto na mesma gravação que registra XP e conclusão, respeitando missões não repetíveis.
- Referências são validadas por projeto; renomeações sincronizam as fichas; itens vinculados ou com estoque não podem ser excluídos, convertidos ou movidos de projeto.
- CSV geral exporta as referências estruturadas e a interface permite selecionar itens, quantidades e visualizar as recompensas recebidas.
- Testes cobrem validação, duplicação, edição parcial, exportação, renomeação, proteção de vínculo e entrega ao inventário.

# 0.5.73 — 10/12/2026

- Adiciona diálogos e entradas de lore como tipos próprios do Game Content Studio, com categorias e formulários estruturados.
- Integra sugestões revisáveis do ATLAS, busca, visualização, duplicação e edição dos dados narrativos.
- Valida limites de texto e listas, preserva PATCH parcial e exporta os novos campos no CSV geral.
- Bloqueia geração automática de referência visual para conteúdo narrativo e mantém esses registros fora do preset Unreal.
- Acrescenta testes de integração para persistência, validação de listas, exportação e duplicação independente.

# 0.5.72 — 10/12/2026

- Adicionados atributos secundários derivados e retornados pela API do perfil: vida máxima, stamina máxima, defesa, mana, ataque físico, poder mágico e chance crítica.
- Fórmulas iniciais: cada ponto distribuído em Força concede +5 vida máxima, +1 defesa e +2 ataque físico; Destreza concede +3 stamina e +0,5% chance crítica; Inteligência concede +5 mana e +2 poder mágico.
- Os cálculos usam somente os pontos distribuídos; os valores-base cadastrados permanecem intactos.
- A interface mostra os valores derivados e atualiza os números após a distribuição de atributos.
- Corrigida a apresentação de pontos quando o usuário seleciona outro personagem no editor antes de salvar: alocações de um personagem não são exibidas como se pertencessem a outro.
- Perfis existentes continuam compatíveis e recebem valores derivados calculados sem migração de banco.

# 0.5.71 — 10/12/2026

- Cada nível conquistado concede 3 pontos de atributo, acumulados no perfil.
- Adicionada API para distribuir pontos entre força, destreza e inteligência, com validação de saldo e limite por atributo.
- O perfil guarda pontos disponíveis e alocações sem modificar a ficha-base do personagem.
- Requisitos de habilidades consideram atributos efetivos (base + pontos distribuídos), tanto na interface quanto no servidor.
- A interface exibe atributos-base, bônus distribuído, valor efetivo e controles de +1 ponto.
- Perfis antigos são compatíveis: começam com zero pontos disponíveis e zero distribuídos.

# 0.5.70 — 10/12/2026

- Adicionado endpoint para conceder XP a partir de inimigos derrotados e missões concluídas, usando `xpReward` e `experienceReward`.
- Progressão automática: cada próximo nível exige nível atual × 100 XP; o excedente é transportado para o próximo nível, até o limite 9.999.
- Perfil armazena XP parcial, XP total, histórico recente e IDs de missões não repetíveis já recompensadas.
- Missões não repetíveis não concedem a recompensa duas vezes; missões repetíveis e inimigos podem conceder XP em novas ocorrências.
- Interface mostra barra de progresso, XP total e histórico e inclui simulação de recompensas antes da ligação com eventos da Unreal.
- Alterar o nível manualmente continua disponível para testes e reinicia o XP parcial quando o personagem ou nível é trocado.

# 0.5.69 — 10/12/2026

- Adicionado perfil de personagem persistente por projeto, com personagem jogável ativo, nível configurável e lista de habilidades aprendidas.
- A API valida os requisitos de nível e atributos-base de cada habilidade antes de permitir que ela seja marcada como aprendida.
- A fabricação exige nível mínimo e habilidade aprendida quando a receita define esses requisitos; a regra é aplicada no servidor.
- A prévia informa bloqueios de progressão e desativa a fabricação quando o perfil não atende aos requisitos.
- O histórico registra personagem e nível usados na operação. Personagens ativos e habilidades aprendidas ficam protegidos contra exclusão ou conversão acidental.
- Nível é manual; XP e distribuição automática de atributos ainda não estão implementados. Estação física e tempo continuam informativos.

# 0.5.68 — 10/12/2026

- Adicionada janela de Inventário e Fabricação ao Game Content Studio, com seleção de projeto, estoque atual, ajuste manual de quantidades e atalhos de entrada/saída de uma unidade.
- A tela de fabricação permite selecionar receita, definir lote de 1 a 999, conferir ingredientes disponíveis/necessários e visualizar os resultados antes de fabricar.
- O histórico recente de fabricação agora fica visível na interface. O estoque e as operações continuam salvos por projeto.
- Requisitos de estação, habilidade, nível e tempo aparecem como informação; não são aplicados como bloqueio até existir um perfil de personagem integrado.
- O preset Unreal permanece inalterado e reservado para a etapa final.

# 0.5.67 — 10/12/2026

- Adicionado inventário persistente por projeto, com consulta e ajuste de quantidades de itens do catálogo.
- Adicionada execução de receitas por API, com fabricação em lote, validação de estoque, consumo de ingredientes e entrega de resultados.
- Cada fabricação registra materiais consumidos, resultados produzidos, receita, quantidade e data; histórico limitado às últimas 500 operações.
- Estoque insuficiente e limites excedidos são rejeitados sem gravar uma fabricação parcial. Bancos existentes recebem os novos campos automaticamente.
- A execução considera materiais e quantidades; requisitos de nível/habilidade e tempo ainda dependem de um futuro perfil de personagem e sistema de fabricação em runtime.

# 0.5.66 — 10/12/2026

- Adicionado o tipo Receita ao Game Content Studio, com categorias de ferraria, alquimia, culinária, refinamento e encantamento.
- Receitas vinculam até 20 ingredientes e 10 resultados a itens do mesmo projeto, com quantidades, estação, habilidade exigida, nível mínimo e tempo de fabricação validados no servidor.
- Renomear itens e habilidades sincroniza os nomes salvos nas receitas; exclusão, conversão de tipo ou mudança de projeto de referências em uso é bloqueada.
- O CSV geral exporta ingredientes, resultados e requisitos. O consumo automático do inventário e a execução das receitas permanecem planejados para etapa posterior.
- O preset Unreal continua restrito a armas e armaduras.

# 0.5.65 — 10/12/2026

- Adicionado o tipo Item ao Game Content Studio, com categorias para materiais, consumíveis, itens de missão, moedas e outros itens.
- Cada item registra empilhamento, limite de pilha, peso e valores de compra/venda com validação no servidor.
- As tabelas de loot aceitam referências por ID para itens do mesmo projeto; renomear um item mantém o nome da referência sincronizado, e itens em uso não podem ser excluídos ou movidos/conversões de tipo.
- Compatibilidade mantida com drops anteriores sem `itemId`; o CSV geral exporta os metadados de item e a relação de loot.
- O preset Unreal permanece inalterado e continua restrito a armas e armaduras.

# 0.5.64 — 10/12/2026

- O Game Content Studio permite cadastrar uma tabela de até 20 drops por inimigo, com nome, chance percentual e quantidades mínima/máxima.
- A API valida chance entre 0 e 100%, quantidades inteiras entre 1 e 9.999 e máximo não inferior ao mínimo; fichas antigas permanecem compatíveis.
- A ficha do inimigo exibe o loot e o CSV geral exporta a estrutura. Os drops são nomes textuais, sem vínculo por ID a itens do catálogo.
- O preset Unreal não foi alterado e continua restrito a armas e armaduras.

# 0.5.63 — 10/12/2026

- O Game Content Studio agora cadastra missões principais, secundárias, diárias, semanais, contratos, eventos e tutoriais.
- Fichas de missão estruturam objetivos, pré-requisitos, recompensas, nível recomendado, XP, moedas e repetibilidade, com validação de limites no servidor.
- O ATLAS gera sugestões revisáveis; o gerador local cria ícones 2D isolados para missões, sem reconstrução 3D.
- O CSV geral exporta a estrutura narrativa; o preset Unreal continua restrito a armas e armaduras até a fase final.
- O teste Windows verifica limites, persistência parcial, CSV, duplicação independente e exclusão do preset Unreal.

# 0.5.62 — 10/12/2026

- O Game Content Studio agora cadastra habilidades e efeitos, com categorias de ativas, passivas, definitivas, bônus, penalidades, cura, dano contínuo, controle, escudos e mobilidade.
- Habilidades têm atributos específicos: potência, custo de recurso, recarga, duração, alcance, raio de área, tempo de conjuração, intervalo entre pulsos e acúmulos máximos, todos validados pela API.
- Sugestões do ATLAS, ícones visuais, fichas, filtros, pastas e CSV geral reconhecem Habilidades / efeitos.
- Habilidades não usam associação/reconstrução de modelo 3D. O preset Unreal permanece limitado a armas e armaduras até a fase final.
- O teste Windows verifica cadastro, limites, exportação CSV, duplicação independente e preservação do preset Unreal.

# 0.5.61 — 10/12/2026

- O Game Content Studio agora cadastra inimigos e criaturas, com categorias de feras, mortos-vivos, humanoides, demônios, chefes e construtos.
- Inimigos têm atributos próprios de vida, dano, velocidade de ataque, defesa, movimento, detecção, alcance de ataque e recompensa de XP, validados pela API.
- Fichas, filtros, pastas virtuais, sugestões do ATLAS, geração local de imagem de referência e CSV reconhecem o tipo Inimigo.
- O preset Unreal continua exportando apenas armas e armaduras; novos tipos seguem reservados para a fase final de integração.
- O teste Windows verifica cadastro, limites, pastas, CSV, duplicação independente e preservação do preset Unreal.

# 0.5.60 — 09/12/2026

- O Game Content Studio agora cadastra personagens jogáveis, NPCs, companheiros, comerciantes e habitantes, além de armas e armaduras.
- Personagens possuem atributos próprios: vida máxima, stamina máxima, força, destreza, inteligência, defesa e velocidade de movimento, com limites validados pela API.
- A ficha, filtros, pastas virtuais, sugestões do ATLAS e geração local de imagem de referência reconhecem o tipo Personagem.
- O CSV geral do Game Content exporta os novos atributos; personagens ficam fora do preset Unreal até a fase final, preservando o formato atualmente suportado para armas e armaduras.
- O teste Windows verifica cadastro, limites, exportação CSV, duplicação e independência dos atributos de personagens.

# 0.5.59 — 10/12/2026

- Adicionada ação para duplicar armas e armaduras a partir da ficha do Game Content Studio.
- A cópia recebe novo identificador, nome exclusivo no projeto, pasta virtual própria e timestamps novos.
- Atributos, requisitos, descrição, detalhes visuais e vínculos com modelo, imagem e imagem-base são copiados.
- Os arquivos do Asset Manager permanecem compartilhados por referência; duplicar um item não duplica arquivos nem move as pastas do item original.
- O teste Windows verifica cópias sucessivas, nomes únicos, preservação dos vínculos e independência ao editar atributos da cópia.

# 0.5.58 — 09/12/2026

- Adicionada validação de backup ZIP antes da restauração: estrutura permitida, caminhos seguros, manifesto, tamanho e SHA-256 de todos os arquivos.
- Adicionada restauração do workspace com substituição de db.json e storage/uploads após validação completa; arquivos .env, ATLAS e ComfyUI permanecem fora do processo.
- A restauração prepara cópias temporárias e usa rollback para recuperar o banco e o armazenamento anteriores em caso de falha durante a troca.
- A interface permite selecionar, verificar e confirmar a restauração; o ZIP é validado novamente antes de aplicar.
- O servidor bloqueia outras chamadas da API durante a troca para reduzir conflitos com operações simultâneas.
- O teste Windows valida backup legítimo, rejeição de ZIP adulterado, preservação do estado atual e recuperação de arquivos removidos após o backup.

# 0.5.57 — 09/12/2026

- Adicionada extração automática de metadados técnicos por versão para imagens PNG, JPEG, WebP, GIF e BMP: largura, altura, proporção e quantidade de pixels.
- Adicionada leitura de metadados de modelos GLB/glTF: versão, meshes, primitives, nós, materiais, animações e vértices.
- A extração ocorre no upload de arquivos e versões; assets anteriores são enriquecidos gradualmente quando a biblioteca é carregada.
- Metadados inválidos não bloqueiam o upload, e a leitura de documentos glTF/GLB é limitada a 8 MB para evitar consumo excessivo de memória.
- A interface mostra os dados da versão selecionada. O teste de integração valida dimensões PNG e contagens de geometria GLB.

# 0.5.56 — 09/12/2026

- Adicionado backup completo do workspace com cópia do banco local, todos os arquivos de storage/uploads e manifesto com tamanho e SHA-256.
- O backup preserva arquivos sem vínculo para não descartar resíduos recuperáveis e exclui .env e dados externos do ATLAS/ComfyUI.
- Adicionado resumo prévio com contagem e tamanho estimado; o botão é bloqueado quando o ambiente não é compatível ou o backup ultrapassa 2 GB.
- Teste de integração valida banco, arquivos vinculados e órfãos, manifesto, hashes e preservação das fontes.

# 0.5.55 — 09/12/2026

- Adicionada auditoria de arquivos sem vínculo no armazenamento do Asset Manager.
- A verificação compara os arquivos físicos com todas as referências de assets e versões, informando nome, quantidade e espaço ocupado por resíduos.
- A análise é somente leitura e abrange o armazenamento completo, pois arquivos órfãos não possuem projeto associado.
- O teste de integração cria um arquivo isolado e confirma sua detecção, tamanho e preservação.

# 0.5.54 — 09/12/2026

- Adicionada busca de arquivos duplicados no Asset Manager usando hash SHA-256, comparando o conteúdo real de todas as versões armazenadas.
- O relatório agrupa cópias idênticas, informa assets/versões envolvidos e estima o espaço potencialmente recuperável.
- A análise pode ser limitada ao projeto selecionado e é somente leitura: nenhum arquivo é excluído ou alterado.
- O teste de integração cria conteúdo repetido em versões diferentes e confere a detecção, quantidade de cópias e cálculo de espaço.

# 0.5.53 — 09/12/2026

- Adicionada auditoria de integridade do Asset Manager para verificar a existência e o tamanho de cada versão armazenada.
- A verificação pode abranger toda a biblioteca ou somente o projeto selecionado; o relatório identifica o asset, a versão e o tipo do problema.
- A auditoria é somente leitura e não altera nem remove arquivos. O teste de integração simula um arquivo ausente e confirma sua detecção.

# 0.5.52 — 10/12/2026

- Adicionada restauração segura de versões do Asset Manager: a versão escolhida é copiada para um novo arquivo e registrada como nova versão atual, sem sobrescrever nem apagar o histórico.
- A interface mostra a ação somente quando a versão selecionada não é a atual e pede confirmação antes de restaurar.
- A API valida versão, existência do asset/arquivo e evita restaurar novamente a versão já ativa.
- O teste de integração Windows verifica bytes, histórico, versão atual e resposta HTTP 409 para restauração duplicada.

# 0.5.51 — 09/12/2026

- Adicionado importador para Unreal Engine 5.6 ao pacote ZIP: script Python, plugin C++ e estrutura de DataTable com referencias soft para modelos e texturas.
- O script instala o plugin no projeto, habilita Python Editor Script, Editor Scripting Utilities e Interchange, importa GLB/FBX/OBJ e imagens compativeis e cria/atualiza a DataTable.
- Referencias reais sao preenchidas quando o importador reconhece o mesh ou a textura; os IDs originais do DevForge continuam preservados.
- Adicionados testes estaticos e de transformacao CSV com Unreal simulado. A execucao dentro do Unreal Editor ainda precisa ser validada no projeto local.

# 0.5.50 — 09/12/2026

- Adicionado preset Unreal Engine 5 ao ZIP do Export Center: CSV para DataTable, estrutura C++ `FDevForgeGameContentRow`, mapa CSV de assets e guia de importação.
- Os cabeçalhos correspondem às propriedades UPROPERTY do header e a primeira coluna `Name` gera identificadores estáveis por item.
- IDs de assets e caminhos relativos são preservados; associação automática a UObjects/UAssets não é prometida.

# 0.5.49 — 09/12/2026

- Adicionado o Export Center com pacote ZIP contendo `manifest.json`, `game-content.csv`, `README.txt` e os arquivos binários do projeto.
- A exportação preserva IDs e vínculos entre itens, imagens de referência e modelos 3D; por padrão inclui somente a versão atual, com opção para incluir o histórico.
- O pacote é criado em pasta temporária, sem modificar os dados originais, e não inclui configurações privadas, `.env`, banco local ou histórico do ATLAS.
- Adicionada validação automática de sintaxe para o servidor Node.js e a interface do workspace.

# 0.5.48 — 09/12/2026

- Corrigida a regressão do fechamento 3×3 global da 0.5.47: o reparo 3×3 agora é aplicado somente à faixa geométrica estimada da lâmina, sem modificar guarda, cabo, pomo ou fundo externo.
- O perfil da lâmina usa uma faixa de amostragem vertical mais precisa (±7,5% da altura), aceita colunas com dois pixels reconhecidos, usa percentis 5/95 e suavização de 5 amostras para recuperar pequenas falhas sem incorporar fragmentos distantes.
- O alpha mantém antialiasing externo, mas todos os pixels reconhecidos como parte da espada são forçados a opacidade total, evitando transparência parcial sobre os metais.
- Mantidos prompt, denoise 0,42, CFG 5,2, 22 passos e resolução 640×384. O separador genérico e a configuração das luvas não foram alterados.

# 0.5.47 — 09/12/2026

- Adicionado fechamento morfológico final 3×3 na máscara alfa especializada da espada para selar microporos e pequenas rachaduras diagonais residuais de 1–2 pixels.
- O ajuste atua apenas na máscara após os fechamentos horizontal e vertical já existentes e antes do preenchimento de furos internos.
- Prompt, denoise 0,42, CFG 5,2, 22 passos, resolução 640×384, preservação do cabo e algoritmo de outras categorias não foram alterados.
- Nenhuma alteração nas luvas.

# 0.5.46 — 09/12/2026

- Refinada a máscara alfa da espada com dois fechamentos direcionais: 5×15 para falhas horizontais da lâmina e 9×3 para pequenas interrupções verticais. A operação ocorre depois da separação do fundo e antes da criação do alpha final.
- Mantida toda a lógica de segmentação, reconstrução do cabo, perfil da lâmina e preenchimento de furos da versão 0.5.45.
- Prompt, denoise 0,42, CFG 5,2, 22 passos e resolução 640×384 permanecem inalterados.
- Nenhuma alteração no separador genérico ou no fluxo das luvas.

# 0.5.45 — 09/12/2026

- Corrigidas áreas transparentes dentro da lâmina: o separador reconstrói a faixa contínua entre a ponta e a guarda usando o perfil superior/inferior estimado das colunas ainda visíveis.
- Pequenos trechos em que a reflexão do aço foi confundida com o fundo são preenchidos por interpolação do perfil da lâmina, sem expandir a máscara para o cenário.
- Buracos completamente internos à silhueta da espada são preenchidos por flood fill a partir do exterior; o fundo externo continua transparente.
- Prompt, resolução, CFG, passos e denoise permanecem iguais ao resultado de boa geometria da versão 0.5.44. O fluxo das luvas permanece inalterado.

# 0.5.44 — 09/12/2026

- Corrigida a máscara que confundia o cabo de couro escuro com o fundo: o separador detecta a guarda transversal e preserva um corredor estreito e contínuo da guarda até a extremidade do pomo.
- A máscara fecha pequenas interrupções horizontais na lâmina e no cabo com um kernel de 3×9, sem reabrir o fundo removido.
- Denoise reduzido de 0,55 para 0,42, priorizando continuidade da lâmina e componentes do cabo.
- Prompt positivo reforça lâmina sólida e contínua, cabo cilíndrico de couro com comprimento definido e pomo visível; lista negativa passa a excluir buracos, falhas e cabo ausente.
- Nenhuma alteração no prompt ou no fluxo das luvas.

# 0.5.43 — 09/12/2026

- Corrigida a falha que deixava fundos escuros/ovais dentro da máscara da espada: pixels próximos da cor de fundo agora são marcados como fundo definitivo, não apenas provável fundo.
- Adicionado o nó especializado DevForgeIsolateSword, com faixa de busca horizontal, sementes de primeiro plano ao longo da espada e retenção do componente conectado principal.
- A geração é interrompida caso a máscara cubra mais de 30% da imagem, evitando enviar uma base claramente contaminada ao img2img.
- O workflow da espada usa o novo nó antes e depois da geração. O separador genérico dos demais itens e o prompt das luvas permanecem inalterados.
- O inicializador sincroniza o arquivo Python do nó com a instalação local do ComfyUI; o processo do ComfyUI precisa ser reiniciado para carregar a alteração.
- Nenhum modelo ou pacote Python novo foi adicionado.

# 0.5.42 — 09/12/2026

- Espada: a imagem-base agora passa pelo nó DevForgeIsolateObject antes da codificação VAE. A máscara separa o objeto e o workflow o compõe em uma tela cinza uniforme 640×384 usando os nós nativos EmptyImage e ImageCompositeMasked.
- O modelo deixa de receber diretamente o fundo, a mesa, o papel, sombras e demais elementos presentes na imagem original.
- O prompt orienta uma nova renderização inspirada somente na espada isolada, proibindo copiar a fotografia original, o fundo e os defeitos ou omissões da base.
- Denoise aumentado de 0,38 para 0,55 para reduzir a cópia literal e permitir reconstrução, mantendo 22 passos e a resolução 640×384.
- Nenhuma alteração no prompt ou no fluxo de geração das luvas.

# 0.5.41 — 09/12/2026

- Espada: corrigido o prompt img2img para aproveitar materiais, cores, detalhes visuais e descrição cadastrados no item, que antes eram ignorados.
- A imagem-base passa a orientar o estilo e a aparência, mas as instruções exigem reconstruir a ponta, a lâmina, a guarda, a empunhadura de couro e o pomo quando qualquer parte estiver ausente ou incompleta.
- Ajustado o img2img de denoise 0,22 / CFG 4,5 / 20 passos para denoise 0,38 / CFG 5,2 / 22 passos, mantendo a resolução para não aumentar a carga de memória.
- Nenhuma alteração no prompt ou no fluxo de geração das luvas.

# 0.5.40 — 09/12/2026

- Corrigida a habilitação do botão de gerar imagem: o estado de conexão/checkpoint do ComfyUI não o deixa permanentemente cinza. Ele permanece acionável e, ao clicar, atualiza o status e explica se o ComfyUI está fechado ou se falta checkpoint.
- A imagem-base confirmada não bloqueia a geração. O botão só fica desabilitado durante processamento; no workspace, também exige item selecionado.
- A validação da imagem-base da espada agora ocorre antes da checagem do ComfyUI, dando a mensagem correta para cada etapa.
- Nenhuma alteração no prompt ou no fluxo de geração das luvas.

# 0.5.39 — 09/12/2026

- Corrigido o inicializador Windows: compara a versão de /api/health com APP_VERSION dos arquivos locais. Só reutiliza instância na versão correta; se um servidor antigo estiver registrado no PID do DevForge, encerra apenas esse processo e reinicia. Se não puder identificar com segurança o dono da porta, interrompe sem encerrar outro Node.js.
- O fluxo de confirmação da imagem-base consulta /api/health quando o retorno não contém o ID esperado e informa quando a interface e o servidor estão em versões diferentes.
- Adicionada meta tag da versão do cliente para diagnóstico.
- Nenhuma alteração nos prompts ou no fluxo das luvas.

# 0.5.38 — 09/12/2026

- Tornada permanente a confirmação da imagem-base: feedback visual fixo e botão com estado "IMAGEM-BASE CONFIRMADA ✓" após o servidor retornar o vínculo esperado.
- Durante a gravação, o botão e a área de status exibem "Confirmando"; em erro, a tela apresenta "NÃO CONFIRMADA" e permite tentar novamente.
- A seleção atualiza o estado do botão: imagem ativa fica bloqueada como confirmada; outra imagem exige nova confirmação.
- O botão usa atribuição direta de evento onclick para tornar explícita a ligação do clique. Nenhum prompt ou fluxo das luvas foi alterado.

# 0.5.37 — 09/12/2026

- Corrigido o fluxo de confirmar imagem-base: o cliente não recarrega todos os assets nem reabre o modal já aberto; atualiza o registro ativo e a prévia diretamente com o item confirmado pelo servidor.
- A confirmação exige imagem selecionada e válida do mesmo projeto. Um seletor vazio não remove nem desassocia a base atual.
- O upload também atualiza a prévia sem reabrir o modal. O prompt e o fluxo das luvas continuam inalterados.

# 0.5.36 — 09/12/2026

- A área de imagem-base da espada agora exibe uma miniatura persistente da imagem armazenada.
- O seletor diferencia visualmente uma imagem apenas selecionada de uma imagem-base salva e ativa; o status explica que o campo de arquivo limpa após upload, sem apagar o asset.
- A interface atualiza assets e item após confirmar uma base e bloqueia o início da geração da espada enquanto não houver base confirmada.
- Nenhuma alteração no prompt ou no fluxo de geração das luvas.

# 0.5.35 — 09/12/2026

- Corrigida a normalização do nome de arquivo temporário usado pelo workflow img2img. Nenhuma mudança nos prompts, na composição ou no fluxo das luvas.

# 0.5.34 — 09/12/2026

- Corrigidos os índices de saída dos nós CLIPTextEncode no workflow img2img para espada. O condicionamento positivo e negativo agora chega corretamente ao KSampler.
- Nenhuma alteração no prompt das luvas ou nos parâmetros de preservação da imagem-base.

# 0.5.33 — 09/12/2026

- Espadas: geração passa a usar uma imagem-base original enviada pelo usuário e ComfyUI img2img com denoise 0,22, baixa CFG e resolução controlada para priorizar a preservação da silhueta e das proporções.
- A imagem-base é armazenada como asset separado em Referências/Base; a imagem gerada continua tendo seu próprio histórico e não sobrescreve a base.
- Adicionados controles para selecionar uma imagem existente ou enviar PNG/JPG/WEBP de até 10 MB. A geração de espada por texto puro é bloqueada para evitar novos resultados sem a forma correta.
- Luvas de ferro espinhoso e as demais categorias mantêm seu fluxo anterior.

# 0.5.32 — 09/12/2026

- Espada: substituído o prompt longo por uma descrição compacta da espada inteira, começando pela silhueta completa e pela lâmina longa; guarda, cabo curto de couro e pomo aparecem na ordem correta e no mesmo eixo.
- Simplificada a lista negativa para reduzir a sobrecarga de termos e bloquear principalmente peças isoladas, lâminas extras e categorias incompatíveis.
- Prompt das luvas de ferro espinhoso não foi alterado.

# 0.5.31 — 09/12/2026

- Espada: reforçado o cabo como uma empunhadura cilíndrica revestida por tiras de couro escuro enroladas em espiral, com textura fosca, visualmente distinta do aço polido da lâmina, guarda e pomo.
- Simplificado o acabamento da espada com proporções clássicas, fuller discreto e decoração contida. Incluídas exclusões para empunhadura de metal sem revestimento.
- Prompt das luvas de ferro e espinhos não foi alterado.

# 0.5.30 — 09/12/2026

- Espada: removida a contradição que excluía genericamente objetos/tiras de couro, o que também podia inibir a empunhadura revestida. O punho é solicitado como peça grossa, visível, com cerca de 20% do comprimento, entre guarda e pomo.
- Mantidas exclusões específicas para cabos soltos, bolsas, cintos, roupas, armaduras, bainhas e objetos de couro sem relação.
- Prompt das luvas de aço e espinhos preservado integralmente nesta versão.

# 0.5.29 — 09/12/2026

- Espada: o prompt curto agora começa pela lâmina longa, larga e pontiaguda de aço prateado (aprox. 75% do comprimento), com guarda e cabo curto como elementos secundários. São excluídas saídas contendo apenas objetos de couro, tiras, bolsas ou o punho isolado.
- Luvas: mantida a composição de duas manoplas e sua silhueta prática; reforçadas placas sobrepostas de metal, dedos segmentados de aço, polegar, placa dorsal e punho em aço cinza-prateado. Couro, camurça, tecido, borracha e superfícies totalmente pretas não metálicas são excluídos.
- Mantidos os espinhos metálicos nas duas luvas; sem aumento de resolução, novos modelos ou dependências.

# 0.5.28 — 09/12/2026

- Reduzido drasticamente o texto enviado para espada e luva espinhosa: esses subtipos passam a usar prompts positivos e negativos compactos, priorizando a silhueta e as peças essenciais no início do texto.
- Espada: exatamente uma lâmina longa de aço, guarda perpendicular, empunhadura de couro e pomo, na horizontal e conectados. A saída contendo só lâmina, só cabo ou lâminas cruzadas é excluída.
- Luva de Ferro Espinhoso: exatamente duas manoplas completas em ferro/aço cinza-prateado, cada uma com dedos articulados, punho medieval simples e espinhos físicos nos nós dos dedos e dorso. Tecido colorido, borracha preta, relógio, neon e componentes eletrônicos são excluídos.
- Os prompts genéricos dos demais subtipos, a resolução, os modelos locais e o recorte transparente não foram alterados.

# 0.5.27 — 09/12/2026

- Espada: reforçada a lâmina longa de aço como 70–75% do comprimento total, com o cabo completo ocupando os 25–28% restantes. Incluídas exclusões para saídas contendo somente o cabo/guarnição e uma verificação final para exigir lâmina e cabo juntos.
- Luvas: aumentado o destaque de metal cinza-prateado; preto liso, borracha, plástico, neon, LEDs, relógios, telas e dispositivos eletrônicos no punho são excluídos.
- Luva de Ferro Espinhoso: três a cinco espinhos cônicos de aço em cada fileira de nós dos dedos e placa do dorso, presos por bases metálicas; punho permanece uma braçadeira histórica de placas de ferro, sem aparência de relógio.
- Sem aumento de resolução, modelos ou dependências.

# 0.5.26 — 09/12/2026

- Corrigida a instrução final genérica de “um único equipamento”, que podia contradizer a composição de pares. Luvas, adagas, pernas e botas agora são descritas como conjuntos com duas peças visíveis.
- Itens de luva com indicação de “espinhos” no nome ou descrição recebem espinhos curtos de ferro presos às placas dos nós dos dedos, dorso e punhos; os espinhos não devem cobrir os dedos.
- Espada: reforçada a empunhadura cilíndrica de couro como parte separada e obrigatória entre a guarda e o pomo, com proporção de cabo explícita. Removida a expressão negativa “sword blade without hilt”.
- Sem aumento de resolução, novos modelos ou dependências.

# 0.5.25 — 09/12/2026

- Luvas: prioridade explícita para ferro/aço em cinza frio e gunmetal, removendo ouro, dourado, latão, bronze e cobre da geração desse subtipo, inclusive quando citados nos detalhes decorativos.
- Espada: reforçada como uma única espada horizontal, com uma lâmina reta, guarda perpendicular curta, empunhadura alinhada e pomo; composições de duas espadas, lâminas cruzadas e formato em X são excluídas sem remover a guarda normal.
- Mantidos os tamanhos de imagem locais da 0.5.24 e o recorte transparente existente.

# 0.5.24 — 09/12/2026

- Corrigido o conflito entre prompts de pares (principalmente luvas) e a exclusão global de múltiplos objetos/duplicatas. Categorias em pares agora excluem apenas uma terceira peça ou pares extras.
- Reforçada a composição das luvas para manter as duas peças completas, equivalentes em escala e na mesma distância da câmera.
- A espada agora usa um canvas horizontal 640×384 com menos pixels que 512×512, para favorecer a orientação deitada sem elevar o consumo de memória; o prompt também reforça lâmina, guarda, empunhadura e pomo como uma espada completa.
- O algoritmo de recorte transparente e os modelos locais não foram alterados.

# 0.5.23 — 09/12/2026

- Corrigido um apóstrofo não escapado no texto do prompt da geração de referências, que causava `SyntaxError` e impedia a inicialização do servidor Node.js.
- Mantidas as alterações de geração e segmentação da versão 0.5.22; sem mudanças em modelos, dependências ou dados locais.

# 0.5.22 — 09/12/2026

- Simplificado o prompt de espada para recuperar a leitura de uma espada medieval convencional: lâmina longa, guarda, empunhadura de couro separada e pomo. Mantida a vista horizontal com ponta à esquerda.
- Reescritas as instruções de luvas para descrever duas peças completas e conectadas; removidas proibições negativas que citavam dedos humanos e dedos ausentes/fundidos.
- Reduzido o descarte de componentes pequenos na máscara alfa de 0,3% para 0,02% da maior região (mínimo de 12 pixels), preservando detalhes separados sem alterar a geração nem instalar dependências.

# 0.5.21 — 09/12/2026

- Reforçadas instruções finais específicas para garantir que a espada mostre a empunhadura de couro separada da lâmina, além da guarda e do pomo.
- Adicionada verificação visual explícita para luvas: cinco dedos articulados por peça, polegar, nós dos dedos, placas do dorso, juntas, rebites e punho em camadas.
- Mantida a correção de 0.5.20 que removeu a proibição global de mãos/dedos e passou a aplicar exclusões humanas específicas por categoria.

# 0.5.20 — 09/12/2026

- Reforçada a construção física das espadas: lâmina metálica longa (cerca de 70% do comprimento), guarda, empunhadura texturizada separada e pomo devem aparecer completos e em sequência.
- Luvas/braceletes agora exigem cinco dedos segmentados por peça, polegar, articulações, placas dos nós dos dedos, proteção do dorso e punho em camadas.
- Corrigido conflito no prompt negativo: a lista global não proíbe mais mãos/dedos de forma genérica; luvas recebem exclusões específicas para pele humana, braços e mãos extras.
- Mantida a separação e permitida leve inclinação natural das duas luvas, sem sobreposição. Não foram adicionados modelos, dependências ou aumento de resolução.

# 0.5.19 — 09/12/2026

- Removido o nome do item do prompt visual. O título continua usado nos metadados e no nome do arquivo, mas não interfere na categoria física.
- Padronizada a câmera por subtipo: espada em perfil lateral horizontal; espadão horizontal; arco, cajado e lança verticais; armaduras em vistas frontais; pares de luvas, adagas, pernas e botas alinhados.
- A silhueta/categoria e a vista de catálogo são repetidas no final do prompt como regra prioritária. Incluídas exclusões para ângulos dramáticos, inclinação e perspectiva excessiva.
- Mantidos os ajustes de recorte transparente e geração local das versões 0.5.17–0.5.18.

# 0.5.18 — 09/12/2026

- Corrigida a confusão de categoria na geração de referência: cada subtipo agora tem uma descrição física obrigatória e termos de exclusão específicos.
- O nome do item é tratado como título do equipamento e não pode substituir sua forma física cadastrada. Uma espada exige lâmina, guarda, cabo e pomo; para espadas, pistolas, armas de fogo, canos, gatilhos e carregadores são explicitamente proibidos.
- Mantidos o fundo chroma uniforme, o recorte transparente, a geração local e os ajustes visuais da versão 0.5.17.

# 0.5.17 — 09/12/2026

- Melhorado o isolamento das imagens de referência: o workflow pede fundo chroma green uniforme e sem papel, textura ou sombras externas; a máscara local aprende a cor do fundo pelas bordas em LAB e inicializa o GrabCut com regiões de fundo/objeto mais precisas.
- Melhorada a qualidade do render 2D com DPM++ 2M Karras, 24 passos e orientação mais específica para materiais, detalhes e silhueta.
- As referências seguem sendo salvas em PNG transparente e processadas localmente, sem APIs ou serviços em nuvem.

# 0.5.16 — 09/12/2026

- Corrigida a liberação efetiva de memória do ComfyUI 0.3.26 antes de executar o Modelado. O DevForge agora acorda o worker ocioso com uma tarefa de prévia 8×8 temporária, aguarda o processamento das flags `unload_models` e `free_memory` e só então inicia a reconstrução.
- A tarefa de manutenção não usa checkpoint nem modifica imagens do Game Content.
- Mantida a proteção contra gerações simultâneas.

# 0.5.15 — 09/12/2026

- Adicionado o Modelado como motor 3D local independente, integrado pelo CLI oficial com ONNX Runtime/DirectML.
- Mantido o ComfyUI com TripoSR como alternativa; a geração das imagens de referência continua usando o ComfyUI.
- A referência original é mantida e o resultado GLB é salvo separadamente no Asset Manager.
- Incluído instalador do Modelado com conferência do SHA-256 antes da execução.
- Antes de executar o Modelado, o DevForge verifica a fila do ComfyUI e descarrega os modelos da memória quando o ComfyUI está ocioso; tarefas 2D ativas impedem a execução simultânea.

# 0.5.14 — 09/12/2026

- Corrigido o erro de sintaxe do instalador 3D: removido o bloco duplicado que permanecia após o encerramento correto do script.
- Mantida a verificação segura das dependências por lista de permissões, sem alterar a configuração PyTorch/DirectML.
- Atualizadas a versão da aplicação, a documentação e as chaves de cache.

# 0.5.13 — 09/12/2026

- Corrigido o instalador para aceitar somente os nomes de pacotes explicitamente permitidos e ignorar saídas inesperadas, como `-`, antes de chamar o pip.
- Mantida a detecção condicional de OpenCV sem substituir PyTorch/DirectML.
- Atualizada a numeração da aplicação, documentação e identificadores de cache.

# 0.5.12 — 09/12/2026

- Corrigida a filtragem da saída do verificador Python para impedir que linhas de separação sejam confundidas com nomes de pacotes pelo pip.
- Mantida a instalação condicional de OpenCV, sem atualização ou substituição do PyTorch/DirectML.
- Atualizados a versão da aplicação e os identificadores de cache da interface.

# 0.5.11 — 09/12/2026

- As imagens de referência passam pelo nó local `DevForgeIsolateObject`, que tenta separar o equipamento do fundo e salva PNG com transparência.
- O workflow TripoSR usa a máscara alfa ao reconstruir o modelo; referências antigas sem transparência tentam a separação local antes da geração 3D.
- Incluído OpenCV como dependência detectada pelo instalador, sem atualizar PyTorch ou DirectML.
- Atualizados os números de versão e os identificadores de cache da interface.

# 0.5.10 — 09/12/2026

- Corrigidos os números de versão antigos que ainda apareciam na barra lateral e no rodapé da interface.
- Atualizados os identificadores de cache do favicon, CSS e JavaScript para a versão 0.5.10.
- Documentado que o estado de conexão do ComfyUI (geração 2D) e a prontidão do TripoSR (geração 3D) aparecem em indicadores separados.

# 0.5.9 — 09/12/2026

- Corrigida a compatibilidade do nó TripoSR com ComfyUI 0.3.x, removendo a dependência de `comfy_api.latest`.
- O Sampler agora transmite objetos `trimesh` pelo tipo legado `MESH`; o exportador GLB aceita tanto a lista `trimesh` quanto o objeto MESH baseado em tensores.
- A correção não atualiza nem substitui PyTorch/DirectML do ambiente ComfyUI existente.

# 0.5.8 — 09/12/2026

- O inicializador do DevForge verifica se o ComfyUI local já está respondendo e, caso contrário, inicia-o em segundo plano com DirectML.
- Adicionados scripts para iniciar e encerrar com segurança somente a instância do ComfyUI gerenciada pelo DevForge.
- Os logs do ComfyUI iniciado pelo DevForge ficam em `data/comfyui.log` e `data/comfyui-error.log`.

# 0.5.7 — 08/12/2026

- Integrada a reconstrução de imagem para 3D com TripoSR dentro do ComfyUI local.
- O DevForge verifica a presença dos nós TripoSR/GLB exporter e dos pesos antes de habilitar a geração.
- A referência aprovada é enviada somente ao ComfyUI local; o GLB resultante é validado e salvo como asset separado, com referência de origem e histórico de versões.
- Adicionado o instalador `INSTALAR_3D_LOCAL.bat`, que instala o nó e baixa os pesos TripoSR sem configurar APIs.
- O checkpoint TripoSR é mantido em subpasta e excluído da seleção automática do checkpoint de imagem.
- O workflow inicial usa chunk 512 e resolução 128 para reduzir memória; a compatibilidade final com DirectML/RX 580 ainda depende do teste no PC.

# 0.5.6 — 08/12/2026

- Removidas da interface todas as opções de geração por serviços externos e os geradores 3D em nuvem.
- Removidas do servidor as chamadas às APIs de geração em nuvem e a leitura de COMFY_API_KEY/STABILITY_API_KEY.
- A geração de referência 2D passa a usar exclusivamente o ComfyUI local.
- O botão de modelo 3D deixa de depender de uma chave de nuvem. A integração 3D local ainda está em preparação e o sistema informa isso sem enviar arquivos para terceiros.
- Mantida a separação: a referência aprovada será a entrada do gerador 3D local, e o modelo gerado será salvo como asset independente.

# 0.5.5 — 08/12/2026

- Separadas as operações de gerar imagem de referência 2D e gerar modelo 3D; nenhuma delas dispara automaticamente a outra.
- Adicionado gerador de modelo GLB por imagem (Stable Fast 3D ou SPAR3D), usando a imagem de referência atual como entrada e preservando-a intacta.
- Modelos 3D gerados são salvos no Asset Manager, associados ao item e versionados separadamente da imagem de referência.
- A geração em nuvem agora aceita COMFY_API_KEY e a URL de compatibilidade da Comfy; a chave antiga da Stability permanece como fallback de transição.
- Corrigido o status do ComfyUI local: servidor fechado, checkpoint ausente e falta de chave de nuvem são apresentados como situações diferentes.
- O ComfyUI local passa a detectar automaticamente um checkpoint instalado quando COMFYUI_CHECKPOINT_NAME está vazio ou não corresponde ao modelo instalado.

# 0.5.4 — 08/12/2026

- Integrada a geração local de imagens pelo ComfyUI, com workflow montado e enviado automaticamente pelo DevForge.
- Adicionado seletor explícito entre ComfyUI local (DirectML) e Stability AI em nuvem; a geração local é a opção padrão e não consome créditos da API.
- O DevForge verifica a conexão com o ComfyUI e a presença do checkpoint configurado antes de habilitar a geração.
- As imagens retornadas pelo ComfyUI são salvas no Asset Manager, associadas ao item e mantêm o histórico de versões.
- A Stability AI continua disponível como alternativa opcional, com confirmação explícita antes de qualquer solicitação que possa consumir créditos.

## 0.5.3 — 08/12/2026

- Adicionada ação "Excluir projeto" na página de Projetos e nos cards da Visão geral.
- A exclusão solicita confirmação e informa quantos assets, versões e itens de Game Content associados serão removidos.
- A API exclui os registros do projeto, seus assets, todas as versões de arquivos armazenadas e os itens de Game Content vinculados; bloqueia a exclusão enquanto uma imagem daquele projeto estiver sendo gerada.
- A geração de imagens por IA ganhou um painel permanente e visível no Game Content Studio.
- O usuário escolhe um item salvo em uma lista com projeto e nome, pode complementar a orientação visual e iniciar a geração sem abrir a ficha detalhada.
- O status da Stability AI é exibido no painel, incluindo instrução objetiva quando STABILITY_API_KEY não é encontrada.
- O carregamento de .env agora remove BOM UTF-8 inicial, evitando que o nome da variável seja interpretado incorretamente em alguns editores do Windows.
- Atualizados package.json, API, rodapé e cache do JavaScript para 0.5.3.

# Histórico de versões

## 0.5.2 — 08/12/2026

- Ajustada a correspondência da rota POST de geração de referência para reconhecer o sufixo `/generate-reference`, mantendo separadas as rotas de edição e exclusão da ficha.

- Integrada a geração de imagem de referência com Stability AI Stable Image Core, opcional por `STABILITY_API_KEY` no `.env` local.
- A ficha do item gera a imagem a partir dos campos de descrição, categoria e aparência, com direção de render isolado para asset de jogo.
- A chamada ao provedor ocorre no servidor; a chave não é enviada ao navegador nem armazenada em `data/db.json`.
- O DevForge pede confirmação antes de cada geração porque o provedor consome créditos.
- A imagem gerada é salva localmente como asset na pasta virtual de referências e associada ao item.
- Ao gerar novamente, o arquivo é acrescentado como nova versão do asset de referência, preservando o histórico anterior.
- Adicionado status de configuração do provedor e instruções de setup no `.env.example` e na documentação.
- A geração de malha/modelo 3D continua separada e não é simulada por esta funcionalidade.
- Atualizados package.json, API, terminal e cache para 0.5.2.

## 0.5.1 — 08/12/2026

- Ajustados os valores percentuais na ficha detalhada e o fechamento da janela após exclusão de item.

- Simplificados os cards do Game Content Studio: miniatura, nome, tipo/categoria, raridade e projeto.
- A ficha completa agora abre somente ao clicar no item, mantendo a grade mais compacta.
- Criada uma janela de detalhes que separa a imagem de referência (como deveria ficar) da prévia do modelo 3D (como está no arquivo real).
- GLB/glTF associados podem ser inspecionados com controles e rotação dentro da ficha do item; outros formatos seguem disponíveis no Asset Manager.
- Documentada a dependência de um provedor externo/local para geração automática de imagens e modelos 3D; nenhum botão de geração fictício foi adicionado.
- Atualizados package.json, API, terminal, identificadores de cache e documentação para 0.5.1.

## 0.5.0 — 08/12/2026

- Adicionado o modo "Gerar ideia aleatória" no Game Content Studio, além da sugestão baseada em descrição.
- As ideias aleatórias respeitam o tipo e a categoria selecionados e recebem os nomes dos itens do projeto para reduzir repetições.
- Criadas sessões/conversas exclusivas no ATLAS para as tarefas de sugestão, separadas da conversa geral do Assistente IA.
- O DevForge mantém no banco local o mapeamento das até 40 sessões de tarefa mais recentes; o histórico de conversa fica no ATLAS.
- Alterar projeto, tipo ou categoria inicia uma nova sessão; aplicar uma sugestão continua sem salvar automaticamente.
- Atualizados package.json, versão da API, terminal, identificadores de cache e documentação para 0.5.0.

## 0.4.9 — 08/12/2026

- Canceladas respostas de geração antigas quando o projeto, tipo, categoria, descrição ou formulário muda durante a solicitação.

- Adicionada seção recolhível para gerar rascunhos de armas e armaduras com o provedor local de IA já configurado.
- A IA sugere nome, raridade, descrição, aparência, requisitos e atributos adequados ao tipo selecionado.
- A sugestão aparece em uma prévia; o usuário escolhe quando aplicá-la ao formulário e ainda precisa salvar manualmente.
- Incluída validação e limitação dos campos recebidos da IA; números são apresentados como sugestões iniciais.
- Corrigida a versão anunciada no terminal do servidor para acompanhar a versão da aplicação e da API.
- Atualizados package.json, identificadores de cache e documentação para 0.4.9.

## 0.4.8 — 08/12/2026

- Imagens de referência associadas a itens com modelo 3D passam a funcionar como capa do modelo na Biblioteca de assets.
- Essas imagens deixam de aparecer como cards independentes enquanto forem usadas como prévia de um modelo.
- Arquivos GLB sem imagem associada recebem pré-visualização 3D no próprio card da biblioteca.
- Reduzido o tamanho das imagens de referência nos cards do Game Content Studio, com enquadramento mais limpo.
- A imagem continua armazenada como asset do projeto e permanece associada ao item; não há duplicação do arquivo.

## Ajuste visual 0.4.7 — 08/12/2026

- Removido o painel lateral grande de pastas da biblioteca.
- O filtro de pasta agora fica junto aos demais filtros, com níveis identificados por recuo e contagem de arquivos.
- Corrigida a versão no rodapé da barra lateral, que mostrava 0.4.0 em vez de 0.4.7.

## 0.4.7 — 08/12/2026

- Adicionado navegador hierárquico das pastas virtuais com contagem de assets por pasta e subpastas.
- A seleção de uma pasta filtra seus arquivos e todo o conteúdo abaixo dela.
- Adicionada opção para exibir assets sem pasta.
- A ficha do asset permite mover o arquivo para pastas existentes ou informar um novo caminho virtual.
- A movimentação altera somente metadados: o arquivo original e o histórico de versões são preservados.

## 0.4.6 — 08/12/2026

- Adicionados campos visuais separados da descrição geral: materiais, cores e detalhes da aparência.
- Adicionados requisitos mínimos opcionais de nível, força, destreza e inteligência.
- Os cards exibem os detalhes visuais e requisitos cadastrados; imagens de referência aparecem em tamanho maior.
- O contexto textual de projeto enviado ao ATLAS agora inclui os novos metadados, sem transmitir arquivos de imagem ou modelos 3D.
- Dados antigos continuam compatíveis; requisitos em branco são armazenados como não definidos.

## 0.4.5 — 08/12/2026

- Adicionado seletor de projeto para o contexto do assistente.
- O DevForge inclui no prompt do ATLAS os itens cadastrados, classificações, atributos, caminhos de pasta e nomes dos assets associados.
- Incluído resumo limitado dos demais assets do projeto.
- O conteúdo binário/visual dos modelos e imagens não é transmitido ao assistente.


## 0.4.4 — 08/12/2026

- Corrigida a sanitização dos nomes e caminhos das pastas virtuais.
- A ficha técnica do Asset Manager agora exibe o caminho da pasta do arquivo.
- Atualizada a versão do aplicativo para 0.4.4.


## 0.4.3 — 08/12/2026

- Adicionado botão para enviar imagem diretamente pelo formulário de arma/armadura e associá-la automaticamente.
- Imagens de referência são salvas na pasta virtual de referências do item, limitadas a 10 MB e formatos PNG/JPG/WEBP/GIF/SVG.
- Cada item ganha uma pasta virtual por projeto, tipo, categoria e nome, como `Itens do Jogo/Armas/Espadas/Espada do Guardião`.
- Modelo 3D e imagem associados recebem subpastas; o catálogo permite filtrar por pasta.
- A ficha dos assets registra o caminho da pasta virtual; arquivos físicos não são duplicados.


## 0.4.2 — 08/12/2026

- Adicionada imagem de referência opcional para cada arma ou armadura, selecionada entre imagens do Asset Manager no mesmo projeto.
- A imagem é exibida como miniatura no card do item, sem duplicar o arquivo original.
- A API valida projeto e formato da imagem e remove a referência automaticamente quando o asset é excluído.
- Atualizada a versão do aplicativo para 0.4.2.


## 0.4.1 — 08/12/2026

- Adicionado vínculo opcional entre armas/armaduras e um modelo 3D já cadastrado no Asset Manager.
- A API valida se o modelo existe, pertence ao mesmo projeto e tem extensão 3D compatível.
- O card do item mostra o asset vinculado e permite abrir seus detalhes/visualização.
- Ao excluir um asset vinculado, a referência é removida automaticamente dos itens de jogo associados.
- Atualizada a versão do aplicativo para 0.4.1.


## 0.4.0 — 08/12/2026

- Iniciado o Game Content Studio como módulo separado do Asset Manager.
- Adicionado cadastro, edição, listagem, filtros e exclusão de armas e armaduras.
- Definidos atributos próprios para cada tipo e validação dos valores na API.
- Dados de gameplay ficam em uma coleção própria em data/db.json e são vinculados a um projeto.
- Exportação para Unreal Engine e Unity permanece planejada.

## 0.3.6 — 08/12/2026

- Adicionada alternância entre visualização em grade e lista na biblioteca.
- A preferência de visualização fica salva no navegador.
- A lista compacta mantém acesso à prévia, detalhes, download, favoritos e exclusão.

## 0.3.5 — 08/12/2026

- Adicionada ordenação da biblioteca por data, nome, tamanho do arquivo e quantidade de versões.
- Incluído contador dos resultados exibidos em relação ao total de assets.
- A ordenação funciona junto com a busca, os filtros de projeto/categoria e os favoritos.

## 0.3.4 — 08/12/2026

- Adicionados favoritos persistentes para cada asset.
- Incluído filtro para exibir somente os assets favoritos.
- É possível marcar ou desmarcar favoritos diretamente nos cards ou na ficha do asset.
- Assets existentes continuam compatíveis e começam sem favorito.

## 0.3.3 — 08/12/2026

- Adicionada edição dos metadados de assets existentes, sem reenviar o arquivo.
- Incluído nome de exibição separado do nome do arquivo original.
- A edição preserva os arquivos e o histórico de versões.

## 0.3.2 — 08/12/2026

- Adicionados campos opcionais de autor/criador, origem e licença no envio de assets.
- A ficha técnica agora apresenta essas informações e destaca licenças ausentes ou não verificadas.
- A busca da biblioteca também considera autor, origem e licença.
- Assets antigos continuam compatíveis e são exibidos como informações não cadastradas.

## 0.3.1 — 08/12/2026

- O inicializador agora inicia o servidor em segundo plano e abre automaticamente a Home no navegador.
- Adicionado ENCERRAR_DEVFORGE.bat, que encerra apenas o processo do servidor iniciado pelo próprio DevForge.
- Adicionados logs locais para facilitar a identificação de falhas ao iniciar.
- Documentada a primeira proposta de conteúdo e licenciamento da biblioteca inicial compartilhada.

## 0.3.0 — 08/12/2026

- Criada uma página inicial pública para apresentar o DevForge, seus módulos e os planos planejados.
- A página inicial agora abre em `/`; o workspace local existente continua disponível em `/app`.
- Incluída uma proposta inicial de planos e preços, identificada como planejamento e sem cobrança ativa.
- Documentado o conceito de perfil individual e biblioteca inicial compartilhada para todas as contas futuras.

## 0.2.0 — 08/12/2026

- Adicionada ficha técnica dos assets com formato, extensão, MIME, tamanho, data, tags e descrição.
- Adicionado visualizador 3D interativo no navegador para arquivos GLB e glTF usando o componente oficial <model-viewer> carregado por CDN.
- Adicionado histórico de versões por asset.
- É possível enviar uma nova versão sem perder a anterior, selecionar versões antigas e baixar cada uma.
- Ativos antigos sem histórico de versões são compatibilizados como versão 1.
- Ao excluir um asset, todos os arquivos de suas versões são removidos do armazenamento.

## 0.1.2 — 08/12/2026

- Desabilitado o cache de arquivos estáticos no servidor local para que correções em JavaScript e CSS sejam carregadas após atualizações.
- Adicionada regra explícita para manter diálogos fechados ocultos.
- Incluída versão de cache nos caminhos do CSS, JavaScript e favicon.

## 0.1.1 — 08/12/2026

- Corrigido o fechamento do modal de upload: Cancelar e Fechar não tentam mais enviar o formulário nem exigem que um arquivo seja selecionado.
- Aplicada a mesma correção ao modal de criação de projetos.
- Mantida a validação obrigatória ao clicar em Enviar arquivo ou Criar projeto.

## 0.1.0 — 08/12/2026

- Primeira versão local do Asset Manager com projetos, upload, categorias, filtros e integração experimental com ATLAS local.
