# DevForge — MVP 0.2.0

Workspace local para desenvolvedores de jogos. A versão atual concentra-se no **Asset Manager** e possui integração experimental com o ATLAS local.

## Executar no Windows

1. Instale Node.js 20 ou superior: https://nodejs.org/
2. Clone ou atualize o repositório.
3. Execute `INICIAR_DEVFORGE.bat`.
4. Acesse http://127.0.0.1:4173.

Não é necessário executar `npm install`: esta versão usa APIs nativas do Node.js.

## Novidades 0.2.0

- Ficha técnica para cada asset: formato, tipo MIME, tamanho, data, tags e descrição.
- Pré-visualização interativa de modelos GLB e glTF.
- Histórico de versões: enviar uma nova versão sem apagar a anterior, selecionar versões antigas e baixar qualquer versão.
- Compatibilidade com assets já cadastrados: assets sem histórico são tratados como versão 1.

### Limites do visualizador 3D

- Visualização web direta: GLB e glTF. O visualizador é carregado pela CDN oficial do Google e requer internet.
- glTF com referências externas a arquivos .bin ou texturas pode precisar ser reunido/exportado como GLB.
- FBX, OBJ, STL, DAE e BLEND continuam armazenáveis e baixáveis, mas precisam ser convertidos para GLB para visualização 3D no navegador.

## Funcionalidades disponíveis

- Projetos de jogos.
- Upload e organização de arquivos por categoria, descrição e tags.
- Busca e filtros na biblioteca.
- Visualização de imagens e vídeos compatíveis.
- Ficha técnica e histórico de versões.
- Integração experimental com ATLAS/Ollama local.

## Dados e privacidade

Projetos e metadados ficam em `data/db.json`; uploads em `storage/uploads/`; configurações locais em `.env`. Esses arquivos não devem ser enviados ao Git. Faça backup de `data/` e `storage/` antes de atualizar a pasta de trabalho.

O servidor escuta somente em `127.0.0.1`. Esta versão é um protótipo local, não exponha diretamente à internet. A integração com ATLAS exige que ele esteja aberto nesta mesma máquina. O DevForge não aprova nem executa automaticamente propostas de ações locais do ATLAS.

## Planejamento

- [Plano do produto](docs/PLANO_DO_PRODUTO.md)
- [Arquitetura atual e futura](docs/ARQUITETURA_ATUAL_E_FUTURA.md)
- [Teste inicial](docs/TESTE_INICIAL.md)
- [Histórico de versões](CHANGELOG.md)

Ainda não há autenticação, armazenamento em nuvem, colaboração multiusuário, geração de imagens/modelos 3D, Game Content Studio ou pagamentos. O visualizador desta versão apenas exibe modelos existentes; ele não cria nem converte modelos.
