# Equipe de agentes do DevForge

O projeto inclui agentes especializados para o Codex. Eles não são modelos instalados no PC: são subagentes coordenados pelo Codex, com contexto e instruções próprios. No modo This computer, comandos de teste e acesso a arquivos locais são executados no ambiente local. Subagentes consomem mais uso/tokens que uma única sessão; quatro agentes simultâneos são o limite configurado aqui.

## Instalação

1. Instale ou abra o aplicativo Codex para Windows ou use o Codex CLI.
2. Abra como projeto a pasta local do repositório DevForge.
3. Atualize o repositório com git pull para receber AGENTS.md e .codex/agents/.
4. Inicie uma sessão no projeto. O Codex lê as instruções do projeto e disponibiliza os agentes personalizados.
5. Use o modo This computer para o Codex acessar os arquivos locais e executar testes que dependem de OpenCV/ComfyUI.

No Windows, o aplicativo pode ser instalado pela Microsoft Store. Em PowerShell, se winget estiver disponível:

~~~powershell
winget install --id 9PLM9XGG6VKS -s msstore
~~~

Em Windows 10, mantenha o sistema atualizado. A documentação atual classifica Windows 10 recente como suporte best-effort; Windows 11 é a plataforma recomendada para o sandbox nativo.

## Agentes incluídos

| Agente | Função | Permissão de trabalho esperada |
|---|---|---|
| mask_diagnostician | Mede máscara binária, transparência e defeitos na imagem | Somente leitura |
| comfyui_auditor | Rastreia RGB, MASK e ALPHA no workflow ComfyUI | Somente leitura |
| opencv_test_engineer | Cria e executa testes de máscara em tests/ | Só altera testes quando autorizado |
| regression_guard | Revisa diff, luvas e invariantes | Somente leitura |
| fix_worker | Implementa uma correção aprovada pelo coordenador | Único escritor do código de produção |

O agente principal coordena os quatro diagnósticos em paralelo, recolhe evidências e só depois delega uma correção ao fix_worker. Assim, vários agentes não alteram simultaneamente o mesmo arquivo.

## Prompt de uso — defeito de transparência na espada

Cole este pedido no Codex quando abrir o DevForge:

~~~text
Investigue o problema restante de transparência na espada usando os subagentes do projeto.
Primeiro, não altere nenhum arquivo de produção.
Em paralelo, peça:
1. mask_diagnostician para medir o RGB e o canal alfa do PNG mais recente;
2. comfyui_auditor para rastrear RGB/MASK/ALPHA de LoadImage até SaveImage;
3. opencv_test_engineer para criar testes determinísticos de microporos, riscos e cabo escuro;
4. regression_guard para comparar a versão atual com a anterior e proteger as luvas.

Use a última imagem gerada que está na pasta local ComfyUI-DirectML/ComfyUI/output/DevForge, sem copiar o arquivo para o Git.
Aguarde todos os relatórios e compare as evidências.
Somente depois, delegue uma correção localizada ao fix_worker.
Não altere o prompt ou os parâmetros de geração: o defeito relatado é a transparência residual.
Execute os testes, revise o diff, confirme as luvas inalteradas e não publique/commite antes de me mostrar os resultados.
Se a última imagem não estiver disponível, identifique o arquivo exato que falta e pare sem improvisar.
~~~

## Como inspecionar os agentes

- /subagents abre a lista de subagentes da sessão.
- /review pede uma revisão independente das mudanças.
- Peça ao coordenador para esperar todos os relatórios antes de implementar.
- Mantenha o repositório limpo e faça um commit de segurança antes de uma correção grande.

## Limitação importante

Os agentes não garantem uma imagem perfeita automaticamente. Eles melhoram a investigação, criam testes e verificam regressões. A confirmação final ainda precisa usar o PNG real produzido pelo ComfyUI e inspecionar seu canal alfa, não apenas a aparência do preview.
