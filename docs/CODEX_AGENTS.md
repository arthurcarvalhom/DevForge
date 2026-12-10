# Equipe de agentes especializados do DevForge

O repositório contém perfis de agentes para o Codex. Eles são subagentes de revisão e execução do Codex, não processos autônomos que ficam rodando em segundo plano. Para executá-los, abra o repositório no Codex (aplicativo ou CLI) com suporte a subagentes habilitado. O plano gratuito do ChatGPT, por si só, não ativa esses perfis dentro desta conversa.

## Setores disponíveis

| Agente | Setor | Responsabilidade |
|---|---|---|
| backend_reviewer | Backend | APIs, servidor, persistência, arquivos e processos |
| frontend_reviewer | Frontend | Interface, estados, eventos, acessibilidade e responsividade |
| bug_hunter | Bugs | Reprodução ponta a ponta e causa raiz |
| image_pipeline_reviewer | Imagens | Geração 2D, prompts, máscaras, transparência e ComfyUI |
| three_d_reviewer | 3D | TripoSR, Modelado, malhas, materiais e GLB/glTF |
| security_reviewer | Segurança | Entradas, rede, uploads, processos e dependências |
| integration_reviewer | Integrações | DevForge, ATLAS/Ollama, ComfyUI e ferramentas |
| architecture_reviewer | Arquitetura | Módulos, dependências, acoplamento e evolução |
| qa_reviewer | QA | Testes funcionais, cobertura e release |
| opencv_test_engineer | Testes de imagem | Testes determinísticos de máscara e alpha |
| mask_diagnostician | Diagnóstico de máscara | Medições de RGB, máscara e canal alfa |
| comfyui_auditor | Workflow | Fluxo de nós e conexões RGB/MASK/ALPHA |
| regression_guard | Regressões | Invariantes e comparação de mudanças |
| fix_worker | Implementação | Correção localizada aprovada pelo coordenador |

## Como os agentes trabalham em conjunto

- O Codex suporta no máximo quatro subagentes simultâneos nesta configuração.
- Em auditorias gerais, os setores são chamados em rodadas de até quatro, sem tentar iniciar todos de uma vez.
- Cada revisor retorna achados com gravidade, arquivo/linhas, evidência, reprodução e recomendação.
- O coordenador compara os relatórios, resolve divergências e define o escopo da correção.
- Revisores são somente leitura. O fix_worker é o único autorizado a alterar código de produção durante a tarefa.
- QA e regression_guard revisam a correção depois da implementação.
- Não há commit ou publicação automática; o resultado deve ser apresentado antes.

## Instalação e ativação

1. Atualize o DevForge com `git pull`.
2. Abra a pasta do repositório no Codex para Windows ou Codex CLI.
3. Inicie uma sessão no projeto. O Codex lê `AGENTS.md` e os perfis em `.codex/agents/`.
4. Peça uma auditoria por setor ou uma auditoria geral; o coordenador deve seguir o fluxo descrito em `AGENTS.md`.
5. Para testes que dependem do ComfyUI, OpenCV ou arquivos locais, use o ambiente local e não substitua evidências reais por testes sintéticos.

## Prompt de auditoria geral

```text
Faça uma auditoria geral do DevForge usando os agentes especializados do projeto.
Revise backend, frontend, bugs, imagens/ComfyUI, 3D, segurança, integrações, arquitetura e QA.
Execute em rodadas de no máximo quatro revisores simultâneos. Todos os revisores devem ser somente leitura.
Consolide achados duplicados e classifique cada um como confirmado ou hipótese, com gravidade, arquivo/linhas e reprodução.
Não altere arquivos até apresentar o diagnóstico consolidado. Depois proponha um plano pequeno, com testes e riscos.
Não faça commit ou publicação sem autorização.
```

## Prompt para corrigir um defeito

```text
Investigue o defeito com os especialistas relacionados. Primeiro, somente leitura.
Aguarde os relatórios, compare evidências e peça ao QA um teste reproduzível.
Só depois delegue uma correção localizada ao fix_worker.
Execute testes, peça revisão independente do diff e informe claramente o que não foi possível testar.
Não faça commit ou publicação antes de apresentar os resultados.
```

## Limitações reais

Os perfis não ficam trabalhando continuamente em segundo plano e não são modelos independentes instalados no computador. São instruções para subagentes executados pelo Codex quando uma sessão os delega. No ChatGPT desta conversa, posso assumir e executar as perspectivas de cada setor em sequência, mas não afirmar que subagentes independentes foram iniciados. O uso do Codex pode consumir limites próprios de uso.

A auditoria não garante perfeição automática. A geração real precisa ser validada com os arquivos reais do ComfyUI; testes sintéticos não comprovam qualidade visual nem compatibilidade de hardware.
