# Teste inicial do DevForge

## Objetivo
Verificar se a primeira versão facilita a organização de arquivos de um projeto real.

## Roteiro
1. Iniciar o DevForge.
2. Abrir a tela **Projetos** e criar um projeto de teste.
3. Adicionar três ou mais arquivos de categorias diferentes (por exemplo, uma imagem, um áudio e um modelo 3D).
4. Preencher descrição e tags.
5. Usar pesquisa e filtros para localizar os arquivos.
6. Abrir uma imagem ou vídeo no navegador.
7. Excluir um arquivo de teste e confirmar que ele desapareceu da biblioteca.
8. Abrir **Assistente IA**, verificar a conexão com o ATLAS e enviar uma solicitação simples de planejamento, como: "Sugira os campos de dados para uma espada longa de RPG".

## Verificação dos formulários
- Abrir **Adicionar asset** sem selecionar arquivo e clicar em **Cancelar**: o modal deve fechar sem mostrar erro de validação.
- Abrir **Adicionar asset** e clicar no botão **×**: o modal deve fechar sem exigir arquivo.
- Repetir os dois testes no modal **Criar projeto**.
- Confirmar que **Enviar arquivo** continua exigindo um arquivo e **Criar projeto** continua exigindo um nome.

## O que observar
- A navegação está clara?
- As categorias são suficientes?
- Quais formatos precisam de pré-visualização?
- Quais metadados faltam para cada tipo de asset?
- O envio de arquivos grandes funciona bem no computador?
- A resposta do ATLAS chega corretamente?
- O que seria mais útil automatizar primeiro?

## Importante
Use cópias de arquivos de teste. O botão de excluir remove o arquivo salvo localmente pelo protótipo. Faça backup da pasta `storage/` antes de colocar arquivos importantes.


## Atualização 0.1.2

- Após atualizar com `git pull`, reinicie o servidor local.
- Abra o DevForge e faça uma recarga forçada com `Ctrl+F5` uma vez para limpar recursos que possam ter sido armazenados pelo navegador em versões anteriores.
- O servidor agora envia os recursos estáticos sem cache durante o protótipo.
