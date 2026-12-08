# DevForge — MVP 0.2.0

Workspace local para desenvolvedores de jogos. A versão atual concentra-se no **Asset Manager** e possui integração experimental com o ATLAS local.

## Executar no Windows

1. Instale Node.js 20 ou superior: https://nodejs.org/
2. Clone ou atualize o repositório.
3. Execute `INICIAR_DEVFORGE.bat`.
4. Acesse http://127.0.0.1:4173.

Não é necessário executar `npm install`: esta versão usa APIs nativas do Node.js.

## Correção 0.1.2

- Desabilitado o cache de arquivos estáticos durante o protótipo local, evitando que o navegador mantenha JavaScript/CSS antigos após atualizações.
- Adicionada proteção de CSS para garantir que diálogos fechados permaneçam ocultos.

## Novidades 0.2.0

- Ficha detalhada para cada asset, com extensão, tipo MIME, tamanho, data, tags e descrição.
- Pré-visualização interativa de modelos GLB e glTF (o carregamento do visualizador usa a CDN oficial do Google e requer internet).
- Histórico de versões: enviar uma nova versão sem apagar a anterior, selecionar versões antigas e baixar versões anteriores.
- Assets já existentes no banco local continuam compatíveis; a versão inicial é reconstruída automaticamente quando o histórico ainda não existe.

### Limites do visualizador 3D

- Visualização web direta: GLB e glTF.
- Arquivos glTF com referências externas a .bin ou texturas podem precisar ser reunidos/exportados como GLB.
- FBX, OBJ, STL, DAE e BLEND continuam armazenáveis e baixáveis, mas ainda precisam ser convertidos para GLB para visualização 3D no navegador.

## O que funciona

- Projetos de jogos.
- Upload de arquivos e organização por categoria, descrição e tags.
- Busca e filtros na biblioteca.
- Pré-visualização de imagens e vídeos compatíveis.
- Integração experimental com ATLAS/Ollama local.

## Correção 0.1.2

Os botões **Cancelar** e **Fechar** dos formulários agora fecham os modais sem tentar enviar o formulário nem exigir um arquivo. A validação continua ativa nos botões de criação e envio.

Consulte [CHANGELOG.md](CHANGELOG.md) e [docs/TESTE_INICIAL.md](docs/TESTE_INICIAL.md).

## Dados e privacidade

Projetos e metadados ficam em `data/db.json`; uploads em `storage/uploads/`; configurações locais em `.env`. Esses arquivos não devem ser enviados ao Git. Faça backup de `data/` e `storage/` antes de atualizar a pasta de trabalho.

O servidor escuta somente em `127.0.0.1`. Esta versão é um protótipo local, não exponha diretamente à internet. A integração com ATLAS exige que ele esteja aberto nesta mesma máquina. O DevForge não aprova nem executa automaticamente propostas de ações locais do ATLAS.

## Planejamento

- [Plano do produto](docs/PLANO_DO_PRODUTO.md)
- [Arquitetura atual e futura](docs/ARQUITETURA_ATUAL_E_FUTURA.md)
- [Teste inicial](docs/TESTE_INICIAL.md)

Ainda não há autenticação, armazenamento em nuvem, colaboração multiusuário, geração de imagens/modelos 3D, Game Content Studio ou pagamentos. O visualizador 3D desta versão apenas exibe modelos existentes; ele não cria nem converte modelos.
