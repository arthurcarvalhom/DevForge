# Game Content Studio — versão 0.4.9

O módulo cadastra dados de gameplay sem misturá-los aos arquivos do Asset Manager.

## Disponível nesta versão

- Armas: espada, espadão, adagas, arco, cajado, lança, machado, maça e outro.
- Armaduras: capacete, peitoral, luvas, calças, botas, escudo e outro.
- Raridades: comum, incomum, raro, épico e lendário.
- Edição e exclusão dos registros.
- Busca e filtros por projeto e tipo.

## Atributos

Armas: dano, velocidade de ataque, alcance, peso e chance crítica.

Armaduras: defesa, peso, resistência física e resistência mágica.

## Ficha visual e requisitos de uso

- Materiais, cores e descrição da aparência são campos visuais separados da descrição geral do item.
- Nível, força, destreza e inteligência podem ser definidos como requisitos mínimos opcionais.
- As imagens de referência aparecem em tamanho maior nos cards.
- O contexto textual de projeto enviado ao ATLAS inclui esses metadados, mas não transmite os arquivos de imagem ou modelos 3D. Quando um item tem modelo 3D e imagem de referência associados, a imagem funciona como capa do modelo na Biblioteca de assets e deixa de aparecer como um card separado enquanto o vínculo existir.

Os valores são dados de projeto. A versão atual não impõe fórmulas de balanceamento nem define como a engine deverá interpretar cada atributo. Requisitos em branco significam que o item não possui aquela exigência.

## Persistência

Os registros ficam em `gameContent` dentro de `data/db.json`, vinculados a um projeto por `projectId`. A coleção é independente de `assets` e não depende da existência de um arquivo GLB/FBX.

O Asset Manager também oferece navegação pelas pastas virtuais dos arquivos. Os caminhos são metadados, não diretórios físicos; mover um asset não altera seu conteúdo binário nem suas versões.

## Criação assistida por IA (0.4.9)

- No formulário de arma/armadura, a seção recolhível "Criar rascunho com IA" recebe uma descrição do item.
- O DevForge envia o pedido ao provedor local já configurado e solicita uma ficha em JSON.
- A resposta aparece em uma prévia; o usuário escolhe quando aplicá-la ao formulário.
- Aplicar a sugestão não salva o registro. É necessário revisar os campos e clicar em "Salvar item".
- Os números são sugestões iniciais, não uma fórmula de balanceamento. Projeto, categoria e tipo continuam definidos pelo usuário.
- A funcionalidade não cria imagens/modelos 3D e não modifica o repositório do ATLAS.

## Próximas etapas planejadas

1. Vincular um registro de conteúdo a um asset 3D.
2. Adicionar personagens, habilidades, inimigos, itens e missões.
3. Definir um esquema de exportação estável em JSON.
4. Criar adaptadores para Unreal Engine e Unity.

A exportação ainda não está implementada.
