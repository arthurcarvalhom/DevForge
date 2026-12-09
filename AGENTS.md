# DevForge — regras para agentes

Trabalhe em português do Brasil. Faça mudanças pequenas, justificadas, reversíveis e testáveis.

## Orquestração
Em problemas de imagem, máscara alfa, OpenCV ou ComfyUI:
1. Delegue quatro análises em paralelo: mask_diagnostician, comfyui_auditor, opencv_test_engineer e regression_guard.
2. Aguarde os quatro relatórios e compare evidências.
3. Só então delegue uma implementação localizada ao fix_worker.
4. Apenas o fix_worker pode alterar código de produção, um por vez. Agentes de análise e revisão não editam; opencv_test_engineer só pode alterar testes em tests/ quando autorizado.
5. Não crie commits automaticamente. Mostre mudanças, resultados e limitações antes de publicar.

## Regras da espada
- Diagnostique separadamente RGB gerado, máscara binária, canal alfa final e PNG salvo.
- Rastreie o caminho LoadImage -> isolamento da base -> composição -> VAE/KSampler -> isolamento final -> RGBA -> SaveImage.
- Conte pixels transparentes e semitransparentes dentro da lâmina, guarda, cabo e pomo; diferencie buracos internos de antialiasing externo.
- Use a imagem-base e a última saída real do ComfyUI como fixtures locais, se existirem. Não sobrescreva, renomeie, publique ou adicione imagens do usuário ao Git.
- Antes de mudar a máscara, gere diagnóstico de RGB, máscara, alpha ampliado e composição xadrez. Não julgue transparência só pelo preview preto.
- Não aplique filtros globais para corrigir defeitos locais.
- Não altere prompt, denoise, CFG, passos, resolução ou geometria para resolver defeito puramente alfa sem evidência independente.
- Se a última saída não estiver disponível ou não houver caso reproduzível, interrompa a implementação e identifique o arquivo local exato necessário.

## Invariantes
- O prompt e o fluxo das luvas de ferro espinhoso não podem ser alterados em uma tarefa da espada.
- Preserve cabo, guarda, ponta e pomo; não deixe o fundo oval/escuro voltar.
- Mantenha compatibilidade ComfyUI DirectML e o PC de baixa memória. Não instalar modelos ou pacotes pesados sem autorização.
- Diferencie testes estáticos, sintéticos e geração real. Nunca diga que testou ComfyUI se não executou uma geração real.

## Publicação
Leia main e git status antes de editar. Adicione testes para furos, riscos diagonais, cabo escuro, fundo grande e preservação do contorno. Rode testes, sintaxe e revisão completa do diff. Não alegue imagem perfeita sem abrir o PNG final em fundo xadrez e confirmar o alpha.
