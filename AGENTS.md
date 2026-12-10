# DevForge — regras para agentes

Trabalhe em português do Brasil. Faça mudanças pequenas, justificadas, reversíveis e testáveis.

## Equipe e orquestração geral
O projeto disponibiliza revisores especializados em backend, frontend, bugs, imagens/ComfyUI, 3D, segurança, integrações, arquitetura, QA e testes OpenCV, além de implementadores controlados.

Ao receber uma tarefa:
1. Leia o estado atual do repositório, git status e os arquivos afetados antes de delegar.
2. Escolha os especialistas relacionados ao escopo. Para auditoria ampla, cubra todos os setores em rodadas de até quatro subagentes simultâneos.
3. Peça relatórios independentes, com achados, evidências (arquivo/linhas), gravidade, reprodução e recomendação.
4. O coordenador consolida duplicidades e conflitos; não trate hipótese como defeito confirmado.
5. QA/testes validam o diagnóstico. Só então um implementador recebe escopo fechado.
6. Depois da implementação, rode revisão independente e testes de regressão.
7. Não publique/commite automaticamente; apresente diff e resultados antes de qualquer publicação.

## Divisão de responsabilidades
- backend_reviewer: APIs, servidor, persistência, arquivos, processos e erros.
- frontend_reviewer: interface, eventos, estados, acessibilidade e responsividade.
- bug_hunter: reprodução ponta a ponta e causa raiz.
- image_pipeline_reviewer: geração 2D, prompts, RGB, máscara, alpha e ComfyUI.
- three_d_reviewer: TripoSR, Modelado, malhas, materiais e GLB/glTF.
- security_reviewer: entradas, rede, uploads, processos, segredos e dependências.
- integration_reviewer: contratos entre DevForge, ATLAS/Ollama, ComfyUI e ferramentas.
- architecture_reviewer: módulos, acoplamento, dívida técnica e consistência.
- qa_reviewer / opencv_test_engineer: cobertura, testes, validação e regressões.
- regression_guard: invariantes e regressões de mudanças.
- fix_worker: único escritor de código de produção durante uma tarefa coordenada.

## Escrita e concorrência
Revisores são somente leitura. opencv_test_engineer só altera testes em tests/ quando autorizado explicitamente. Apenas um implementador pode alterar código de produção por vez. Não permita que revisores e implementadores disputem os mesmos arquivos.

## Regras especiais de imagem e espada
- Diagnostique separadamente RGB gerado, máscara binária, canal alfa final e PNG salvo.
- Rastreie LoadImage -> isolamento da base -> composição -> VAE/KSampler -> isolamento final -> RGBA -> SaveImage.
- Conte pixels transparentes e semitransparentes na lâmina, guarda, cabo e pomo; diferencie buracos internos de antialiasing externo.
- Use imagem-base e última saída real do ComfyUI como fixtures locais, se existirem. Não sobrescreva, renomeie, publique ou adicione imagens do usuário ao Git.
- Antes de mudar a máscara, gere diagnóstico de RGB, máscara, alpha ampliado e composição xadrez.
- Não aplique filtros globais para corrigir defeitos locais.
- Não altere prompt, denoise, CFG, passos, resolução ou geometria para resolver defeito puramente alfa sem evidência independente.
- Se a última saída não estiver disponível ou não houver caso reproduzível, interrompa e identifique o arquivo exato necessário.

## Invariantes
- O prompt e o fluxo das luvas de ferro espinhoso não podem ser alterados em uma tarefa da espada.
- Preserve cabo, guarda, ponta e pomo; não deixe o fundo oval/escuro voltar.
- Mantenha compatibilidade ComfyUI DirectML e o PC de baixa memória. Não instalar modelos ou pacotes pesados sem autorização.
- Diferencie testes estáticos, sintéticos e geração real. Nunca diga que testou ComfyUI se não executou uma geração real.

## Publicação
Leia main e git status antes de editar. Adicione testes para falhas relevantes. Rode testes, sintaxe e revisão completa do diff. Não alegue imagem perfeita sem abrir o PNG final em fundo xadrez e confirmar o alpha.
