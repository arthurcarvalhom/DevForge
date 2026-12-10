# DevForge — Preview 0.5.75

Protótipo local de um workspace para desenvolvedores de jogos. A página inicial apresenta a visão do produto e os planos em estudo; o workspace reúne o **Asset Manager**, o **Game Content Studio**, o **Export Center** e a integração local com o ATLAS. O Game Content Studio cadastra armas, armaduras, personagens, inimigos, habilidades/efeitos, missões com recompensas de itens e moedas vinculadas ao inventário, carteira de moedas por projeto, itens/materiais, receitas, diálogos e lore. Itens possuem dados de empilhamento e economia; loot e receitas podem apontar para registros reais do catálogo por ID. As sugestões são revisadas antes de salvar. O catálogo de Game Content exibe cards compactos e abre a ficha completa apenas quando selecionada, incluindo a referência visual e a prévia do modelo 3D. A geração das imagens de referência usa o ComfyUI local. A reconstrução 3D oferece dois motores locais: Modelado (ONNX/DirectML) e o TripoSR integrado ao ComfyUI. O Modelado usa a mesma família TripoSR com um runtime separado e não chama serviços em nuvem pelo DevForge.

## Novidades 0.5.75
- Carteira persistente de moedas separada do estoque de itens, com saldo e histórico por projeto.
- Ao concluir uma missão pelo fluxo de XP, as moedas da ficha são creditadas junto com XP e itens, na mesma gravação.
- O inventário mostra o saldo e as últimas movimentações; ajustes manuais positivos e negativos são validados e não permitem saldo negativo.
- A carteira é compatível com bancos e backups anteriores, que começam com saldo zero; excluir um projeto também remove sua carteira.

## Novidades 0.5.74
- Missões aceitam itens de recompensa vinculados ao catálogo por ID e quantidade.
- Ao receber XP por concluir uma missão, os itens são adicionados ao inventário do projeto na mesma operação.
- A API valida referências, preserva vínculos em edições parciais, atualiza nomes após renomeação e impede exclusão ou mudança de projeto de itens vinculados ou ainda presentes no inventário.
- CSV geral inclui os itens de recompensa; o preset Unreal continua sem receber missões antes da etapa final.

## Novidades 0.5.73
- O Game Content Studio agora cadastra diálogos e entradas de lore com categorias próprias.
- Diálogos incluem falante, texto, tom, gatilho, condições e escolhas; lore inclui autor, época, local, conteúdo e termos relacionados.
- O ATLAS gera rascunhos revisáveis; a API valida limites, preserva edições parciais e exporta os campos no CSV.
- Conteúdo narrativo não recebe geração automática de imagem/modelo 3D e permanece fora do preset Unreal.

## Novidades 0.5.72
- Atributos secundários calculados a partir dos pontos distribuídos: Força concede vida máxima, defesa e ataque físico; Destreza concede stamina e chance crítica; Inteligência concede mana e poder mágico.
- Fórmulas iniciais documentadas na interface: +5 vida máxima, +1 defesa e +2 ataque físico por ponto de Força; +3 stamina e +0,5% chance crítica por ponto de Destreza; +5 mana e +2 poder mágico por ponto de Inteligência.
- Os bônus derivados são retornados pela API do perfil e nunca sobrescrevem a ficha-base do personagem.
- A interface apresenta os valores secundários atualizados conforme a distribuição de pontos.

## Novidades 0.5.71
- Cada nível conquistado concede 3 pontos para distribuir entre força, destreza e inteligência.
- Os pontos distribuídos ficam no perfil e atualizam atributos efetivos sem alterar os valores-base do personagem.
- Requisitos das habilidades consideram atributos-base somados aos pontos distribuídos.
- A API valida saldo e limites antes de aceitar a distribuição ou o aprendizado de habilidades.
- Recompensas de XP concedidas a partir de inimigos e missões cadastrados no projeto.
- Progressão automática: cada próximo nível exige nível atual × 100 XP, com transporte de excedente.
- Perfil armazena XP parcial, XP total, histórico recente e missões não repetíveis já recompensadas.
- Inventário mostra barra de progresso, XP total e histórico, além de um controle para simular recompensas. O endpoint fica preparado para integração com eventos do runtime Unreal.
- Alterar o nível manualmente continua disponível para testes e reinicia o XP parcial.
- Perfil de personagem persistente por projeto: personagem jogável ativo, nível atual e habilidades aprendidas.
- Habilidades só podem ser aprendidas quando nível e atributos efetivos (atributos-base + pontos distribuídos) cumprem seus requisitos.
- Receitas com nível mínimo ou habilidade exigida bloqueiam a fabricação no servidor quando o perfil não atende aos requisitos; a prévia informa o motivo.
- O histórico registra personagem e nível usados na fabricação. Personagens e habilidades em uso ficam protegidos contra exclusão ou conversão.
- O nível também pode ser ajustado manualmente para testes; a progressão por XP e os pontos de atributos são registrados no perfil.
- Nova janela de Inventário e Fabricação dentro do Game Content Studio.
- Estoque por projeto com ajustes de quantidade, visão dos itens armazenados e acesso rápido para adicionar/remover unidades.
- Fabricação em lotes de 1 a 999, prévia de materiais disponíveis e necessários, resultados esperados e histórico recente.
- A janela usa as APIs de inventário e fabricação já existentes; perfil de personagem, nível e habilidades já são validados; a estação física e o tempo continuam informativos.

## Novidades 0.5.67
- Inventário persistente por projeto: consulta e ajuste manual de quantidades por item.
- Fabricação executável por API: verifica estoque, consome ingredientes e adiciona os resultados em uma única operação salva.
- Quantidade de fabricação em lote (1 a 999), bloqueio de estoque insuficiente, limite de estoque e histórico das últimas 500 operações.
- Os dados de inventário são migrados de forma compatível em bancos existentes; nenhuma alteração no preset Unreal.

## Novidades 0.5.66
- Novo tipo Receita, com categorias de ferraria, alquimia, culinária, refinamento e encantamento.
- Cada receita vincula até 20 ingredientes e 10 resultados a Itens do mesmo projeto, com quantidades individuais.
- Estação, habilidade exigida, nível mínimo e tempo de fabricação são dados estruturados e validados.
- Renomear item ou habilidade sincroniza os nomes nas receitas; exclusão, mudança de projeto ou conversão de tipo de referências em uso é bloqueada.
- O CSV geral exporta ingredientes, resultados e requisitos. O consumo do inventário e a execução da fabricação dentro do jogo continuam para uma etapa posterior; o preset Unreal permanece sem alterações.

## Executar no Windows

1. Instale Node.js 20 ou superior: https://nodejs.org/
2. Clone ou atualize o repositório.
3. Para instalar o motor 3D adicional, clique duas vezes em `INSTALAR_MODELADO_3D.bat` (opcional; a instalação atual do ComfyUI permanece como alternativa). Na primeira geração, o Modelado baixa cerca de 1,0 GB de modelos no modo GPU ou 1,85 GB no modo CPU.
4. Clique duas vezes em `INICIAR_DEVFORGE.bat`. O inicializador verifica se o ComfyUI local já está ativo e, se necessário, inicia-o em segundo plano com DirectML; depois inicia o servidor e abre a Home no navegador. O DevForge continua abrindo mesmo se o ComfyUI não estiver instalado ou iniciar com erro.
5. A Home fica em http://127.0.0.1:4173; o workspace demonstrativo fica em http://127.0.0.1:4173/app.
6. Para encerrar, clique duas vezes em `ENCERRAR_DEVFORGE.bat`.

O encerrador valida os processos e para somente o servidor DevForge e a instância do ComfyUI iniciada pelo próprio DevForge; instâncias do ComfyUI abertas manualmente, o ATLAS e outros processos Node.js não são encerrados. Os registros e logs ficam na pasta local `data/`. Não é necessário executar `npm install`.

## Novidades 0.5.65
- Novo tipo de conteúdo Item, com categorias de minérios, madeira, pedra, couro, ervas, gemas, essências, materiais processados, consumíveis, itens de missão e moedas.
- Fichas de item incluem empilhamento, limite por pilha, peso e valores de compra/venda, todos validados pela API.
- Drops de inimigos podem referenciar itens do mesmo projeto por ID; renomeações atualizam o nome exibido e exclusões/conversões de itens em uso são bloqueadas.
- Drops antigos sem ID continuam preservados como texto. O CSV geral exporta os dados de item e as referências de loot.
- O preset Unreal continua restrito a armas e armaduras e não foi expandido nesta etapa.

## Novidades 0.5.64
- Cada inimigo pode ter uma tabela de até 20 drops, com nome, chance percentual e faixa de quantidade.
- A API valida a chance entre 0 e 100%, as quantidades inteiras e a relação entre mínimo e máximo; registros antigos continuam compatíveis.
- A ficha do inimigo exibe a tabela e o CSV geral exporta os drops estruturados. Os nomes dos drops são descrições em texto, ainda sem vínculo por ID a itens do catálogo.
- O preset Unreal permanece inalterado e continua limitado a armas e armaduras nesta etapa.

## Novidades 0.5.63
- O Game Content Studio cadastra missões principais, secundárias, diárias, semanais, contratos, eventos e tutoriais.
- As fichas incluem objetivos, pré-requisitos, recompensas, nível recomendado, XP, moedas e opção de repetição; a API limita cada lista a 20 linhas.
- O ATLAS sugere missões em prévia revisável, o DevForge gera ícones 2D de missão e o CSV geral exporta todos esses dados.
- Missões não recebem vínculo ou reconstrução 3D; permanecem fora do preset Unreal até a etapa final.

## Novidades 0.5.62
- O Game Content Studio cadastra habilidades e efeitos: ativas, passivas, definitivas, bônus, penalidades, cura, dano contínuo, controle, escudos e mobilidade.
- As fichas incluem potência, custo de recurso, recarga, duração, alcance, raio de área, tempo de conjuração, intervalo de pulsos e acúmulos máximos.
- O ATLAS gera sugestões e ícones visuais; habilidades não usam reconstrução de modelos 3D.
- O CSV geral inclui os novos atributos; o preset Unreal continua limitado a armas e armaduras até a fase final.

## Novidades 0.5.61
- O Game Content Studio cadastra inimigos e criaturas com categorias e atributos próprios de combate e comportamento.
- A geração local de referência cria uma criatura completa e isolada; o CSV geral exporta os novos atributos.
- O preset Unreal permanece limitado a armas e armaduras até a fase final de integração.

## Novidades 0.5.60
- O Game Content Studio cadastra personagens jogáveis, NPCs, companheiros, comerciantes e habitantes.
- Personagens possuem atributos próprios e validação, e seus dados entram no CSV geral.

## Novidades 0.5.59
- O Game Content Studio permite duplicar uma arma ou armadura pela ficha do item.
- A cópia ganha nome e pasta próprios, preserva os atributos e mantém referências aos mesmos arquivos sem criar cópias físicas.

## Novidades 0.5.58
- O Export Center valida backups completos, confere estrutura e SHA-256 e permite restaurar o banco local e todos os arquivos do workspace.
- A restauração exige verificação e confirmação, revalida o ZIP antes de aplicar e prepara rollback em caso de erro. Não altera .env, ATLAS nem ComfyUI.

## Novidades 0.5.57
- O Asset Manager identifica automaticamente dimensões e proporção de imagens PNG, JPEG, WebP, GIF e BMP.
- Para modelos GLB/glTF, mostra meshes, primitives, nós, materiais, animações e contagem de vértices, por versão.
- A leitura de metadados é limitada e não impede o upload quando o arquivo é inválido ou usa formato não suportado.

## Novidades 0.5.56
- O Export Center pode gerar um backup completo do workspace com banco local, todos os arquivos armazenados e manifesto SHA-256.
- O backup preserva também arquivos sem vínculo e não inclui .env, modelos locais de IA ou dados externos do ComfyUI/ATLAS. Limite de 2 GB.

## Novidades 0.5.55
- O Asset Manager pode localizar arquivos no armazenamento que não estão vinculados a nenhum asset ou versão.
- O relatório mostra nome e tamanho dos arquivos sem vínculo e estima o espaço ocupado. A verificação abrange o armazenamento completo e não apaga arquivos.

## Novidades 0.5.54
- O Asset Manager pode localizar arquivos duplicados comparando o conteúdo real (SHA-256) de todas as versões armazenadas.
- O relatório informa os assets e versões repetidos, a quantidade de cópias e o espaço potencialmente recuperável. A análise é somente leitura e não remove arquivos.

## Novidades 0.5.53
- Adicionada auditoria de integridade para conferir se cada versão cadastrada existe e mantém o tamanho esperado.
- A verificação pode abranger toda a biblioteca ou somente o projeto selecionado, sem alterar os arquivos.

## Novidades 0.5.52
- O Asset Manager permite restaurar qualquer versão anterior como uma nova versão atual, sem sobrescrever o arquivo nem apagar o histórico.
- A restauração preserva os bytes originais, registra a versão de origem e pede confirmação antes de executar.

## Novidades 0.5.51
- O ZIP do Export Center agora inclui o importador Unreal 5.6 e o plugin C++ DevForgeImporter.
- Antes da primeira execucao, habilite Python Editor Script Plugin em Edit > Plugins > Scripting caso Execute Python Script nao apareca no menu File.
- O script habilita dependencias, instala o plugin, importa modelos/imagens compativeis e cria/atualiza a DataTable.
- A DataTable recebe referencias soft para modelos e texturas importados e preserva os IDs originais do DevForge.

## Novidades 0.5.50
- O Export Center inclui um preset Unreal Engine 5 com `unreal/GameContent.csv` para DataTable, `FDevForgeGameContentRow.h`, `AssetMapping.csv` e instruções.
- O CSV começa com `Name` e usa cabeçalhos alinhados às propriedades da estrutura C++ derivada de `FTableRowBase`.
- IDs de modelos e imagens são preservados e mapeados aos arquivos; associação automática a UAssets continua sendo etapa futura.

## Novidades 0.5.49
- Adicionado o Export Center: gera um pacote ZIP portátil com manifesto JSON, planilha CSV, arquivos do projeto e vínculos entre Game Content e assets.
- Por padrão, exporta apenas a versão atual de cada asset; o histórico completo pode ser incluído opcionalmente.
- A exportação usa compactação sem recomprimir os arquivos e limita o tamanho bruto do pacote a 2 GB. Arquivos originais e dados locais não são alterados.

## Novidades 0.5.48
- Espada: removido o fechamento 3×3 aplicado ao objeto inteiro na 0.5.47, que podia alterar guarda e cabo. O mesmo reparo agora atua somente dentro da faixa medida da lâmina.
- O perfil da lâmina usa uma faixa vertical mais precisa, aceita colunas com apenas dois pixels reconhecidos e estima as bordas por percentis 5/95 para fechar falhas curtas sem puxar ruído do fundo.
- Pixels reconhecidos como parte da espada agora ficam totalmente opacos; o suavizado permanece apenas na borda externa.
- Prompt e parâmetros de geração da versão aprovada (denoise 0,42, CFG 5,2, 22 passos, 640×384) permanecem inalterados. Luvas não foram alteradas.

## Novidades 0.5.47
- Espada: adicionado um fechamento morfológico final 3×3 na máscara para selar os últimos microporos e pequenas rachaduras diagonais de 1–2 pixels.
- O ajuste é deliberadamente pequeno para preservar o contorno que já está funcionando; prompt, geometria, resolução, CFG, passos e denoise permanecem inalterados.
- Separador genérico e luvas permanecem intactos.

## Novidades 0.5.46
- Espada: refinada apenas a máscara alfa final, com fechamento morfológico horizontal (5×15) e vertical (9×3) para eliminar pequenos cortes transparentes na lâmina.
- A correção atua na máscara isolada; o prompt, o denoise 0,42, a resolução, CFG e passos da geração permanecem iguais ao resultado aprovado.
- O separador genérico e o prompt/fluxo das luvas permanecem inalterados.

## Novidades 0.5.45
- Espada: o separador reconstrói a faixa contínua da lâmina a partir das colunas preservadas, interpolando pequenas áreas em que reflexos de aço foram confundidos com o fundo.
- Buracos totalmente internos à silhueta da espada agora são preenchidos antes de gerar a transparência final, mantendo lâmina, guarda e cabo opacos.
- A correção atua apenas na máscara alfa; o prompt e o denoise 0,42 que produziram a boa geometria permanecem iguais. Luvas não foram alteradas.

## Novidades 0.5.44
- Espada: o separador agora preserva explicitamente o cabo escuro. Ele identifica a guarda transversal e mantém uma faixa cilíndrica contínua até o pomo, mesmo quando o couro tem cor próxima à do fundo.
- A máscara fecha pequenas interrupções horizontais sem expandir novamente o fundo grande.
- Denoise reduzido de 0,55 para 0,42 para manter melhor a geometria da espada e diminuir falhas na lâmina.
- Prompt reforçado para exigir uma lâmina sólida sem buracos, cabo de couro contínuo e pomo visível. Luvas permanecem inalteradas.

## Novidades 0.5.43
- Espada: substituído o isolamento genérico por um separador próprio para espadas horizontais. Pixels próximos da cor do fundo agora são marcados como fundo definitivo; a busca fica limitada à faixa central da arma e mantém apenas o componente principal.
- Se a máscara ainda incluir uma área excessiva, o DevForge interrompe a geração com uma mensagem clara em vez de enviar o fundo misturado ao modelo.
- O inicializador sincroniza o nó Python atualizado com a instalação local do ComfyUI; é necessário reiniciar o ComfyUI para carregar o novo nó.
- Nenhum modelo ou pacote Python novo foi adicionado. Luvas e demais itens permanecem no separador genérico.

## Novidades 0.5.42
- Espada: a imagem-base é isolada do fundo antes do img2img com o separador OpenCV já incluído no DevForge. O objeto é colocado em um fundo cinza uniforme; cenário, papel, sombras e itens ao redor deixam de entrar diretamente na entrada do modelo.
- O prompt passa a pedir uma nova renderização inspirada apenas na espada isolada, sem copiar a fotografia, o fundo, o enquadramento ou defeitos da base.
- Denoise aumentado de 0,38 para 0,55 para permitir mais reconstrução visual, mantendo 640×384 e 22 passos.
- O prompt e o fluxo das luvas permanecem inalterados.

## Novidades 0.5.41
- Espada: a imagem-base agora orienta estilo e aparência, mas não impede o modelo de reconstruir peças ausentes. O prompt exige ponta afiada, lâmina longa, guarda, empunhadura de couro e pomo, nessa ordem.
- A geração também usa materiais, cores, detalhes e descrição cadastrados para o item, que antes eram descartados pelo prompt específico da espada.
- Img2img ajustado de denoise 0,22 para 0,38, CFG 5,2 e 22 passos, dando mais influência às instruções sem aumentar a resolução.
- O prompt e o workflow das luvas permanecem inalterados.

## Novidades 0.5.40
- O botão "Gerar imagem de referência" não fica mais desabilitado pela falta de conexão com o ComfyUI. A imagem-base confirmada não bloqueia a ação; o botão fica desabilitado somente durante processamento ou quando não há item no seletor do workspace.
- Ao clicar sem ComfyUI/checkpoint disponível, o DevForge atualiza o status, informa o requisito exato e mostra um aviso em vez de deixar o botão cinza sem explicação.
- A verificação da imagem-base da espada acontece antes da checagem de disponibilidade do ComfyUI, para explicar corretamente a etapa que falta.

## Novidades 0.5.39
- Corrigido o inicializador para comparar a versão da API ativa com a versão dos arquivos locais. Se detectar um servidor antigo gerenciado pelo DevForge, encerra apenas esse processo e inicia a versão atualizada; nunca encerra outro Node.js/ATLAS.
- A confirmação da imagem-base agora detecta e explica explicitamente quando a interface e o servidor estão em versões diferentes, em vez de exibir um erro genérico.
- A versão da interface fica identificada em uma meta tag para comparação com /api/health.

## Novidades 0.5.38
- A confirmação da imagem-base agora apresenta um estado permanente e explícito na tela, além do aviso temporário.
- O botão muda para "IMAGEM-BASE CONFIRMADA" e fica bloqueado quando a imagem está realmente vinculada. Ao escolher outra imagem, volta a pedir confirmação.
- A ação usa o vínculo retornado pelo servidor, mostra estado durante o salvamento e apresenta erro persistente quando não consegue confirmar.
- O botão crítico passa a usar uma atribuição direta de clique para facilitar a verificação da ligação do evento. O fluxo das luvas não foi alterado.

## Novidades 0.5.37
- Corrigido o botão de confirmação da imagem-base: agora salva o vínculo e atualiza apenas o item e a miniatura, sem recarregar e reabrir o modal aberto.
- O botão não remove mais a base quando o menu está vazio; exige uma imagem válida do mesmo projeto e confirma o vínculo retornado pelo servidor.
- O upload também atualiza a miniatura sem reiniciar a janela. O fluxo das luvas permanece inalterado.

## Novidades 0.5.36
- A área de imagem-base agora exibe uma miniatura persistente da imagem salva e diferencia claramente uma seleção provisória de uma base realmente ativa.
- Corrigidos os estados visuais após salvar ou enviar a imagem: o campo de arquivo pode limpar, mas a base salva continua aparecendo na prévia.
- A geração da espada é bloqueada na interface enquanto não houver uma imagem-base confirmada. As luvas permanecem sem alterações.

## Novidades 0.5.35
- Ajustado o nome do arquivo temporário enviado ao ComfyUI para normalizar corretamente espaços no nome do item.

## Novidades 0.5.34
- Revisado o workflow img2img: as conexões de condicionamento positivo e negativo agora apontam para a saída correta dos nós CLIPTextEncode. Nenhuma alteração no prompt das luvas.

## Novidades 0.5.33
- Espadas passam a exigir uma imagem-base original e usam ComfyUI em modo img2img com baixa intensidade de alteração, preservando silhueta, proporções, orientação, lâmina, guarda, empunhadura e pomo. A referência-base fica guardada separadamente da imagem gerada.
- Adicionados controles para selecionar uma imagem do projeto ou enviar uma imagem-base PNG/JPG/WEBP de até 10 MB.
- Luvas e demais categorias continuam usando o fluxo anterior; o prompt específico das luvas de ferro espinhoso permanece inalterado.

## Novidades 0.5.32
- Espada: substituído o prompt extenso por uma instrução curta que começa pela arma completa, com lâmina longa à esquerda, guarda, empunhadura curta de couro e pomo à direita. O objetivo é manter todos os componentes dentro do limite de texto do modelo local.
- A lista negativa também foi simplificada para bloquear apenas peças isoladas e categorias erradas, sem sobrecarregar o prompt.
- O prompt das luvas de ferro espinhoso permanece inalterado.

## Novidades 0.5.31
- Espada: cabo reforçado como um cilindro revestido por tiras de couro escuro em espiral, com textura fosca e contraste claro com a lâmina e a guarda de aço.
- A espada recebe proporções limpas e decoração discreta para evitar acabamento exagerado. A configuração da luva de ferro espinhoso foi mantida intacta.

## Novidades 0.5.30
- Corrigida uma contradição no prompt da espada: a lista negativa não proíbe mais genericamente objetos/tiras de couro, o que podia suprimir a empunhadura revestida de couro.
- Cabo pedido como uma seção visível de aproximadamente 20% do comprimento, depois da guarda e antes do pomo. Continuam excluídos cabos soltos, bolsas, cintos, bainhas e peças de couro sem relação.
- Configuração das luvas de ferro e espinhos preservada sem alterações.

## Novidades 0.5.29
- Espada prioriza uma lâmina longa e larga de aço prateado (cerca de 75% do comprimento); o cabo escuro fica curto e secundário, evitando que a imagem seja interpretada como peça de couro.
- Luvas preservam a silhueta aprovada, mas descrevem placas sobrepostas de aço cinza-prateado, dedos segmentados de metal e espinhos fixados nas placas. Couro, tecido, camurça e superfícies de borracha são excluídos.

## Novidades 0.5.28
- Espada e luva espinhosa usam prompts compactos específicos para evitar que instruções longas diluam ou sejam cortadas pelo checkpoint local.
- Espada descreve uma única lâmina longa, guarda, empunhadura e pomo em ordem; a luva exige duas manoplas completas de ferro cinza-prateado, com espinhos em ambas e sem tecido, relógio ou neon.
- Outros subtipos continuam usando o prompt geral anterior. Não foram adicionados modelos nem aumentada a resolução.

## Novidades 0.5.27
- Espada: prioriza a lâmina longa como 70–75% do comprimento e o conjunto do cabo (guarda, empunhadura de couro e pomo) como o restante; também exclui o resultado contendo só o cabo.
- Luvas: prioriza placas em ferro/aço cinza-prateado em vez de preto, e exclui neon, LEDs, relógios, telas e acessórios eletrônicos no punho.
- Luva de Ferro Espinhoso: reforça três a cinco espinhos metálicos presos às placas dos nós dos dedos e do dorso em cada luva, mantendo os dedos visíveis.

## Novidades 0.5.26
- A composição final agora respeita o tipo de item: luvas, botas, pernas e adagas são apresentadas como pares reunidos em um único conjunto, sem a instrução contraditória de gerar um único objeto.
- Luvas cujo nome/descrição indiquem espinhos recebem espinhos de ferro visíveis nos nós dos dedos, dorso e punhos, mantendo os dedos livres.
- Espada exige empunhadura cilíndrica de couro, separada e visível entre a guarda e o pomo; removida uma expressão negativa que mencionava lâmina sem punho.

## Novidades 0.5.25
- Luvas priorizam ferro/aço em tons cinza-prateados e gunmetal; dourado, latão, bronze e cobre são excluídos para esse subtipo.
- Espada reforçada como uma única lâmina reta e horizontal com guarda transversal normal, empunhadura e pomo alinhados; espadas cruzadas e composição em X são excluídas.

## Novidades 0.5.24
- A espada usa um quadro horizontal (640×384), com menos pixels que o quadro quadrado anterior, para favorecer a silhueta sem aumentar o consumo de memória.
- O prompt não proíbe mais múltiplos objetos nas categorias que precisam de pares; luvas, adagas, pernas e botas têm exclusões específicas apenas para peças extras.
- As duas luvas precisam ter o mesmo tamanho, escala e distância da câmera. A segmentação transparente permanece inalterada.

## Novidades 0.5.23
- Corrigido erro de sintaxe no texto do prompt que impedia o Node.js de iniciar o servidor. Nenhuma dependência ou configuração local foi alterada.

## Novidades 0.5.22
- Simplificado o prompt da espada para priorizar o formato reconhecível de uma espada medieval comum, sem proporções rígidas nem instruções repetitivas.
- Removidos termos negativos que poderiam inibir os dedos das luvas; cada luva é descrita como uma peça completa, com dedos ligados à palma.
- O recorte transparente preserva componentes pequenos e separados em vez de descartá-los agressivamente.

## Novidades 0.5.20
- Reforçada a construção completa de espadas: lâmina metálica longa, guarda, empunhadura texturizada e pomo, todos visíveis e proporcionais.
- Luvas agora exigem dedos segmentados, polegar, placas dos nós dos dedos, dorso articulado e punho blindado; a vista permite leve inclinação independente para separar melhor as peças.
- Corrigida a lista negativa das luvas: termos genéricos que bloqueavam dedos foram removidos para não apagar partes essenciais do equipamento.

## Novidades 0.5.19

- O nome do item deixa de ser enviado ao prompt visual, evitando que títulos como "Espada do Silêncio" contaminem a forma gerada. O nome continua no cadastro e no arquivo.
- Adicionadas vistas de catálogo específicas por subtipo: espada horizontal em perfil lateral, arco/cajado/lança verticais, armaduras frontais e pares de luvas/botas alinhados.
- A orientação e a silhueta agora recebem prioridade final sobre detalhes decorativos e instruções extras; a perspectiva dramática, inclinação e foreshortening são excluídos.

- A geração de referências agora recebe instruções anatômicas específicas por categoria e subtipo (espada, espadão, adagas, arco, cajado, lança, machado, maça, armaduras e escudo). O nome do item é tratado como título e não substitui a forma física obrigatória.
- Cada categoria inclui exclusões explícitas de silhuetas incompatíveis; por exemplo, espadas excluem pistolas e componentes de armas de fogo.

- Melhorado o isolamento das imagens de referência: o fundo de estúdio passa a ser uniforme e a máscara usa amostras das bordas em LAB antes do GrabCut, reduzindo a chance de incluir papel e fundo na silhueta.
- Melhorada a apresentação do equipamento com amostragem DPM++ 2M Karras, 24 passos e instruções visuais mais específicas para materiais, nitidez e silhueta.
- A referência continua sendo salva em PNG com transparência; nenhuma API ou serviço em nuvem é utilizado.

- Corrigida a liberação real de memória antes do Modelado: no ComfyUI 0.3.26, o endpoint `/free` só é processado depois que o worker conclui uma tarefa da fila. O DevForge agora envia uma imagem temporária mínima, aguarda sua conclusão e então inicia o Modelado.
- A tarefa de manutenção usa uma prévia de 8×8 pixels na pasta temporária do ComfyUI; não gera nem substitui a referência do item.
- Mantida a proteção contra tarefas 2D/3D simultâneas.

## Novidades 0.5.15

- Adicionado o Modelado como segundo motor 3D local, com chamada ao executável de linha de comando e runtime ONNX/DirectML.
- Mantido o ComfyUI/TripoSR como alternativa para comparação; a geração da imagem de referência continua no ComfyUI.
- A referência aprovada é processada em uma pasta temporária e preservada; o GLB gerado é salvo separadamente no Asset Manager.
- No teste publicado pelo Modelado em outro PC, a reconstrução padrão via DirectML usou cerca de 1,8 GB de RAM e 2,5 GB de VRAM; no modo CPU, o pico de RAM medido foi cerca de 4,2 GB. São medições de referência, não garantias para a RX 580/i7-870.
- Adicionado instalador oficial do Modelado com verificação SHA-256 antes de executar o instalador upstream.
- A integração do DevForge chama somente o comando local de reconstrução; não usa as opções de nuvem do Modelado.
- Antes de rodar o Modelado, o DevForge confere se a fila do ComfyUI está vazia e solicita a liberação dos modelos carregados; gerações 2D ativas são protegidas para evitar disputa de memória.

## Novidades 0.5.13

- Corrigido o instalador para aceitar somente nomes de pacotes explicitamente permitidos; saídas inesperadas como `-` são ignoradas e não chegam ao pip.
- Mantida a instalação condicional de OpenCV e sem atualização/substituição de PyTorch ou DirectML.
- Atualizados os números de versão e os identificadores de cache.

## Novidades 0.5.12

- Corrigida a filtragem do verificador de dependências do instalador: somente especificadores válidos de pacotes são enviados ao pip.
- O instalador continua adicionando OpenCV somente quando `cv2` não está presente e não altera PyTorch/DirectML.

## Novidades 0.5.11

- As imagens de referência do Game Content Studio passam por isolamento local do objeto e são salvas como PNG com transparência, sem cenário, chão ou areia.
- A etapa TripoSR recebe a máscara do objeto; referências antigas sem transparência passam por uma tentativa local de separação do fundo.
- Adicionado o nó local de isolamento com OpenCV; o instalador instala a dependência somente quando ela estiver ausente.
- Atualizados servidor, package.json, barra lateral, rodapé e identificadores de cache para 0.5.11.

## Novidades 0.5.10

- Corrigida a numeração de versão visível na barra lateral e no rodapé, que permanecia em versões antigas.
- Atualizados os identificadores de cache do favicon, CSS e JavaScript para evitar que o navegador mantenha referências antigas.
- A prontidão do TripoSR é exibida separadamente do estado de conexão do ComfyUI: o estado 3D aparece na seção de geração de modelo dentro da ficha do item.

## Novidades 0.5.9

- Corrigida a compatibilidade do TripoSR com ComfyUI 0.3.x, que não possui `comfy_api.latest`.
- O nó TripoSR passa objetos `trimesh` pelo tipo legado `MESH`; o exportador GLB aceita tanto essa saída quanto o objeto de geometria das versões recentes.
- O script mantém o ComfyUI existente e não altera a versão do PyTorch/DirectML.

## Novidades 0.5.8

- O inicializador do DevForge verifica e inicia automaticamente o ComfyUI local com DirectML quando necessário.
- A instância iniciada pelo DevForge roda em segundo plano; logs ficam em `data/comfyui.log` e `data/comfyui-error.log`.
- O encerrador fecha somente a instância do ComfyUI que o próprio DevForge iniciou; instâncias abertas manualmente permanecem abertas.

## Novidades 0.5.7

- Adicionada integração local de imagem para 3D com TripoSR no ComfyUI.
- O DevForge envia somente a imagem de referência aprovada ao ComfyUI local e salva o GLB como asset separado.
- Adicionado o instalador `INSTALAR_3D_LOCAL.bat`, que prepara o nó, as dependências e os pesos públicos do TripoSR.
- O status verifica os nós e os pesos antes de habilitar o botão 3D; a instalação inclui compatibilidade com ComfyUI 0.3.x e versões recentes, sem alterar a versão do PyTorch/DirectML. Nenhuma API ou chave paga é utilizada.
- O checkpoint TripoSR fica em subpasta própria e não pode ser escolhido automaticamente como checkpoint de imagem.

## Novidades 0.5.3

- Adicionada exclusão de projetos com confirmação e remoção dos assets, versões e itens de Game Content associados.
- A geração de imagens por IA agora fica visível diretamente no Game Content Studio: escolha um item salvo, informe uma orientação opcional e gere a referência sem procurar o botão dentro da ficha.
- O painel informa quando a Stability AI foi encontrada e mostra onde configurar STABILITY_API_KEY quando a chave não é detectada.
- Corrigido o carregamento de arquivos .env com BOM UTF-8, comum em arquivos salvos por editores do Windows.

## Novidades 0.3.6

- Visualização da biblioteca em grade ou lista compacta.
- O modo de visualização escolhido fica salvo no navegador.

## Novidades 0.3.5

- Ordenação dos assets por data, nome, tamanho e quantidade de versões.

## Novidades 0.3.4

- Favoritos persistentes para assets, com botão na grade e na ficha técnica.
- Filtro para exibir somente os assets favoritos.

## Novidades 0.3.3

- Edição dos metadados de um asset existente, sem alterar o arquivo ou o histórico de versões.

## Novidades 0.3.0

- Nova Home com apresentação da plataforma, módulos planejados, biblioteca inicial compartilhada e preços estimados.
- O endereço raiz (`/`) abre a Home.
- O workspace existente foi mantido em `/app`.
- A proposta de planos está identificada como futura: não há cadastro, assinatura nem cobrança nesta versão.
- O Game Content Studio permite cadastrar armas e armaduras localmente; exportação para engines, personagens e demais categorias ainda não estão disponíveis.

## Novidades 0.4.7

- Adicionado navegador em árvore das pastas virtuais do Asset Manager, com contagem de assets por pasta e subpastas.
- Clique em uma pasta para filtrar os arquivos dela e de suas subpastas; há também filtros para todas as pastas e assets sem pasta.
- A ficha do asset permite movê-lo para uma pasta existente ou digitar um novo caminho.
- A movimentação altera somente o caminho virtual no projeto; o arquivo armazenado e o histórico de versões permanecem intactos.

## Novidades 0.4.8

- Imagens de referência associadas a itens com modelo 3D agora aparecem como capa do modelo na biblioteca.
- A imagem usada como capa deixa de ocupar um card separado enquanto o vínculo existir.
- Modelos GLB sem imagem associada são renderizados diretamente em 3D nos cards.
- As miniaturas do Game Content Studio ficaram menores e usam enquadramento sem cortes.
- FBX, OBJ, STL e outros formatos sem suporte nativo continuam exigindo conversão para GLB para preview 3D no navegador.

## Ajuste visual da biblioteca — 0.4.7

- O navegador de pastas foi integrado aos filtros da biblioteca em um seletor compacto.
- A versão exibida no rodapé da barra lateral foi corrigida para 0.4.7.

## Novidades 0.4.6

- As fichas de armas e armaduras agora separam a descrição de gameplay dos detalhes visuais.
- Campos opcionais para materiais, cores e descrição da aparência.
- Requisitos de uso opcionais: nível, força, destreza e inteligência.
- Os cards mostram os detalhes cadastrados e ampliam a imagem de referência.
- O contexto textual enviado ao ATLAS passa a incluir esses metadados; arquivos visuais continuam sem ser transmitidos.

## Novidades 0.4.5

- O assistente permite selecionar um projeto como contexto.
- Ao conversar com o ATLAS, o DevForge inclui os itens do Game Content Studio, suas categorias, raridades, atributos, pastas e nomes dos modelos/imagens associados.
- Também inclui um resumo limitado dos demais assets do projeto.
- O conteúdo visual dos arquivos não é enviado ao ATLAS; somente metadados e nomes.

## Novidades 0.4.4

- Corrigido o tratamento dos nomes das pastas para preservar corretamente caracteres e espaços.
- A ficha técnica dos assets agora mostra em qual pasta virtual do projeto o arquivo está organizado.

## Novidades 0.4.3

- O formulário de armas e armaduras agora permite escolher uma imagem do computador e enviá-la diretamente, sem sair do Game Content Studio.
- O envio coloca a imagem na pasta virtual de referências do item, dentro do projeto, e a associa automaticamente ao cadastro.
- Cada item recebe uma pasta virtual organizada por projeto, tipo, categoria e nome, por exemplo: `Itens do Jogo/Armas/Espadas/Espada do Guardião`.
- Modelo 3D e imagem associados passam a ficar organizados dentro da pasta virtual do item; a interface permite filtrar o catálogo por pasta.

## Novidades 0.4.2

- Armas e armaduras podem receber uma imagem de referência selecionada entre as imagens do Asset Manager do mesmo projeto.
- A imagem aparece como miniatura no card do item; o arquivo original não é duplicado.
- Ao excluir a imagem referenciada, o vínculo é removido automaticamente.

## Novidades 0.4.1

- Armas e armaduras podem apontar para um modelo 3D já cadastrado no Asset Manager e pertencente ao mesmo projeto.
- O vínculo é uma referência ao asset existente; o arquivo não é duplicado.
- O card do item mostra o modelo associado e abre sua ficha/visualização no Asset Manager.
- Ao excluir um modelo 3D, o vínculo é removido do item de jogo para evitar referências quebradas.

## Novidades 0.4.0

- Primeiro módulo do Game Content Studio para cadastro de armas e armaduras.
- Atributos de gameplay, raridade e vínculo com projeto.
- Dados de conteúdo separados dos arquivos 3D do Asset Manager.

## Funcionalidades do workspace

- Projetos de jogos.
- Upload e organização de arquivos por categoria, descrição e tags.
- Metadados de origem, autor/criador e licença, exibidos na ficha técnica.
- Edição de nome de exibição, categoria, descrição, tags e informações de licença sem reenviar o arquivo.
- Busca e filtros por projeto, categoria, favoritos e pastas virtuais; navegador hierárquico de pastas; ordenação por data, nome, tamanho e quantidade de versões; visualização em grade ou lista.
- Visualização de imagens e vídeos compatíveis.
- Pré-visualização interativa de modelos GLB e glTF.
- Ficha técnica e histórico de versões.
- Game Content Studio para armas e armaduras, com atributos, detalhes visuais, requisitos de uso, modelos 3D, imagens de referência como capas e pastas virtuais por item.
- Integração experimental com ATLAS/Ollama local.

### Limites do visualizador 3D

- Visualização web direta: GLB e glTF. O visualizador é carregado pela CDN oficial do Google e requer internet.
- glTF com referências externas a arquivos .bin ou texturas pode precisar ser reunido/exportado como GLB.
- FBX, OBJ, STL, DAE e BLEND continuam armazenáveis e baixáveis, mas precisam ser convertidos para GLB para visualização 3D no navegador.

## Visão futura de contas e biblioteca

- Cada pessoa terá um perfil e um espaço pessoal para seus projetos e assets.
- Todas as contas terão acesso à mesma biblioteca oficial de assets iniciais, com licenças identificadas.
- Os arquivos oficiais serão armazenados uma única vez e compartilhados por referência; assets pessoais continuarão separados.
- A Home apresenta valores ilustrativos para ajudar no planejamento. Preços, armazenamento e limites dependem de custos reais ainda não medidos.

## Dados e privacidade do protótipo

Projetos e metadados (incluindo favoritos) ficam em `data/db.json`; uploads em `storage/uploads/`; configurações locais em `.env`. Esses arquivos não devem ser enviados ao Git. Faça backup de `data/` e `storage/` antes de atualizar a pasta de trabalho. Nesta versão local de usuário único, os favoritos são salvos junto aos assets; quando houver contas, eles deverão ser associados ao perfil de cada pessoa.

O servidor escuta somente em `127.0.0.1`. Esta versão é um protótipo local de usuário único, não exponha diretamente à internet. Ainda não existem autenticação, perfis reais, armazenamento em nuvem, colaboração multiusuário ou pagamentos. A integração com ATLAS exige que ele esteja aberto nesta mesma máquina.

## Planejamento

- [Plano do produto](docs/PLANO_DO_PRODUTO.md)
- [Arquitetura atual e futura](docs/ARQUITETURA_ATUAL_E_FUTURA.md)
- [Teste inicial](docs/TESTE_INICIAL.md)
- [Histórico de versões](CHANGELOG.md)


## Geração local de referência e 3D (0.5.7)

A referência 2D é gerada pelo ComfyUI local. Antes de ser salva, o DevForge tenta isolar automaticamente o equipamento e grava a imagem como PNG transparente. A reconstrução 3D usa TripoSR com a máscara do objeto; referências antigas sem transparência também passam por uma tentativa local de separação do fundo. Execute `INSTALAR_3D_LOCAL.bat` com o ComfyUI fechado, depois reinicie o ComfyUI e o DevForge. O fluxo inicial usa resolução 128 e chunk 512 para reduzir memória; a compatibilidade efetiva com RX 580/DirectML e 8 GB de RAM ainda precisa ser confirmada no primeiro teste. Nenhuma API paga é usada.


## Equipe de agentes Codex

Este repositório inclui agentes especializados para investigar máscaras de imagem, auditar o workflow ComfyUI, criar testes OpenCV e revisar regressões. Consulte docs/CODEX_AGENTS.md para instalação e uso.
