# DevForge — Plano do produto

## Visão

Criar uma plataforma de trabalho para desenvolvedores de jogos, começando por pessoas independentes e pequenos estúdios, mas com arquitetura preparada para equipes maiores.

A plataforma deve conectar três atividades que normalmente ficam espalhadas em ferramentas diferentes:

1. Organizar os arquivos e recursos do jogo.
2. Criar e manter os dados de conteúdo do jogo.
3. Usar IA como assistente para planejar, produzir, revisar e organizar esses recursos.

## Público inicial

- Desenvolvedores solo.
- Pessoas aprendendo desenvolvimento de jogos.
- Pequenas equipes independentes.
- Artistas técnicos e criadores de assets.

Empresas maiores entram como público futuro, depois que projetos, permissões, segurança, colaboração e infraestrutura estiverem preparados.

## Módulos planejados

### 1. Asset Manager — primeiro módulo

- Projetos separados por jogo.
- Upload e armazenamento de arquivos.
- Categorias, tags e descrições.
- Pesquisa e filtros.
- Pré-visualização de imagens, vídeos e formatos suportados.
- Histórico de versões e metadados de autor, origem e licença; a verificação dos direitos de redistribuição continua obrigatória antes de publicar assets na biblioteca oficial.
- Metadados técnicos: formato e tamanho; extração automática inicial de dimensões para imagens e estrutura geométrica para GLB/glTF. Escala, software de origem e compatibilidade continuam planejados.

### 2. AI Assistant — integração progressiva

- Assistente conectado ao ATLAS local na fase de protótipo.
- Ajuda para descrever assets e estruturar ideias.
- Sugestões de nomes, categorias, tags e metadados.
- Geração de prompts para referência visual.
- Futuramente, opção de provedores de IA externos ou modelos locais configurados pelo usuário.
- Limites de uso e créditos caso a plataforma utilize APIs pagas.

### 3. Game Content Studio — segundo módulo

- Itens, armas, armaduras e equipamentos.
- Personagens, atributos e classes.
- Habilidades e efeitos (fichas estruturadas adicionadas na versão 0.5.62).
- Inimigos e criaturas.
- Missões, diálogos e lore (missões adicionadas na 0.5.63; fichas estruturadas de diálogos e lore na 0.5.73; itens de recompensa vinculados ao inventário na 0.5.74; carteira de moedas persistente e pagamentos de missão na 0.5.75).
- Raridades, itens/materiais, tabelas de loot, receitas e execução de fabricação com inventário persistente por projeto (0.5.64–0.5.67). Interface visual do inventário e integração com personagem/progressão continuam planejadas.
- Referências cruzadas com assets do Asset Manager.
- Exportação de dados em JSON/CSV e formatos planejados para Unreal Engine e Unity.

### 4. Export Center

- Pacotes de arquivos por projeto.
- Exportação de metadados e dados de jogo.
- Presets por engine.
- Futuramente, plugins de integração para Unreal Engine e Unity.

**Primeira versão local (0.5.49):** o Export Center gera um ZIP com manifesto JSON, CSV do Game Content e arquivos binários do projeto. A exportação inclui a versão atual dos assets por padrão e pode incluir o histórico completo.

**Preset Unreal Engine 5 (0.5.50–0.5.51):** o ZIP inclui CSV para DataTable, estrutura C++ derivada de `FTableRowBase`, mapa de assets e plugin importador. O script instala o plugin, importa meshes/texturas compatíveis e associa referências soft na DataTable. A criação de Blueprints e lógica de gameplay continua planejada.

### 5. Team / Enterprise — etapa futura

- Organizações e equipes.
- Permissões por projeto e função.
- Comentários, revisões e aprovações.
- Auditoria e histórico de alterações.
- Armazenamento compartilhado e limites por plano.
- Segurança, backups e suporte administrativo.

## Princípios do produto

- Primeiro resolver um problema real, depois ampliar o escopo.
- Não depender de uma única API de IA.
- Permitir uso sem IA para que a plataforma continue útil mesmo sem créditos ou conexão.
- O usuário mantém controle dos arquivos e pode exportar seus dados.
- Não prometer que uma geração de IA produz automaticamente um asset pronto para produção.
- Construir recursos de equipe sem atrapalhar o fluxo de quem trabalha sozinho.

## Critérios para avançar do MVP

Antes de iniciar autenticação e nuvem, validar:

- O usuário consegue criar e encontrar projetos sem ajuda.
- Upload, filtros e visualizações funcionam com arquivos comuns de desenvolvimento.
- A biblioteca economiza tempo em comparação com pastas genéricas.
- Pelo menos alguns desenvolvedores externos conseguem testar o fluxo.
- As necessidades de armazenamento, formatos e colaboração estão mais claras.


## Home pública e planos em estudo

A página inicial apresenta a proposta do DevForge, os módulos planejados e uma primeira simulação de preços. A simulação atual é:

| Plano | Preço mensal proposto | Armazenamento | Limite inicial |
|---|---:|---:|---|
| Inicial | Gratuito | 2 GB | 1 projeto pessoal |
| Indie | R$ 24,90 | 25 GB | Projetos pessoais ilimitados |
| Studio | R$ 69,90 | 100 GB | Até 5 integrantes |
| Equipe | R$ 149,90 | 500 GB | Até 10 integrantes |

Esses números não são preços definitivos. Antes de vender, será necessário medir custo de armazenamento, tráfego de downloads, backups, processamento e suporte. IA com custo variável deverá ter limites ou cobrança de uso separada, em vez de prometer uso ilimitado dentro de qualquer plano.

## Contas, perfis e biblioteca inicial

- Cada conta terá um perfil individual com nome de exibição, avatar e apresentação dos projetos.
- Cada usuário terá sua própria área de projetos e assets privados.
- Todas as contas poderão consultar uma biblioteca oficial de assets iniciais, gratuita e com licença identificada.
- A biblioteca oficial será armazenada uma única vez; os usuários terão acesso por referência, evitando duplicar os mesmos arquivos para cada conta.
- Assets oficiais serão somente leitura. Para editar um asset base, o usuário poderá criar uma cópia na própria biblioteca.
- Assets enviados pelos usuários permanecerão separados da coleção oficial e sujeitos às permissões da conta ou equipe.

A Home e essa especificação são preparatórias. O protótipo atual ainda não possui cadastro, perfis, cobrança ou biblioteca inicial real.
