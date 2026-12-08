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
- Histórico de versões e licenças em uma etapa posterior.
- Metadados técnicos: formato, tamanho, resolução, escala, software de origem e compatibilidade.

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
- Habilidades e efeitos.
- Inimigos e criaturas.
- Missões, diálogos e lore.
- Raridades, tabelas de loot e receitas.
- Referências cruzadas com assets do Asset Manager.
- Exportação de dados em JSON/CSV e formatos planejados para Unreal Engine e Unity.

### 4. Export Center

- Pacotes de arquivos por projeto.
- Exportação de metadados e dados de jogo.
- Presets por engine.
- Futuramente, plugins de integração para Unreal Engine e Unity.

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
