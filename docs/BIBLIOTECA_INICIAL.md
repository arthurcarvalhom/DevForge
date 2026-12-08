# Biblioteca inicial compartilhada — proposta

## Objetivo

Toda conta futura do DevForge terá acesso a uma coleção base de assets. A coleção deve ajudar alguém a prototipar um jogo sem precisar procurar arquivos básicos em vários sites.

Esta lista é uma proposta de conteúdo, não um pacote de arquivos já distribuído. Os itens só poderão ser publicados depois de obter os arquivos e verificar suas licenças.

## Primeiro pacote sugerido

Manter o primeiro pacote pequeno e coerente, com visual estilizado e leve para projetos independentes.

### Modelos 3D

| Asset | Uso principal | Formato de entrega |
|---|---|---|
| Caixa de madeira | Cenário e armazenamento | GLB |
| Barril | Cenário e decoração | GLB |
| Baú simples | Recompensas e loot | GLB |
| Rocha pequena | Cenário e natureza | GLB |
| Poção de vida | Item consumível | GLB |
| Espada básica | Equipamento e prototipagem | GLB |
| Escudo básico | Equipamento e prototipagem | GLB |

Quando houver arquivo-fonte editável, ele deve acompanhar o GLB (por exemplo, BLEND ou FBX). O GLB será a versão padrão para visualização no navegador; não substitui o arquivo-fonte quando ele existir.

### Materiais e texturas

Começar com seis conjuntos PBR simples: madeira, pedra, metal, couro, tecido e terra/grama. Cada conjunto deverá incluir apenas os mapas que realmente existirem, identificados corretamente (base color, normal, roughness, ambient occlusion etc.).

### Ícones de interface

Criar ou licenciar um conjunto consistente de ícones PNG/SVG para: espada, escudo, armadura, mochila, poção, coração, stamina, moeda, gema, inventário, mapa e configurações.

### Áudio

Um pequeno conjunto de sons de interface e prototipagem: clique, confirmação, erro, coleta de item, passos em superfície de pedra, madeira e grama. Áudio deverá ter formato, duração e volume percebido documentados.

### Animações

Deixar animações de personagem para uma etapa posterior. Elas dependem de rig, esqueleto e convenções de retarget; um arquivo que funciona em um personagem pode não funcionar em outro.

## Regras de licença e qualidade

1. Priorizar CC0 ou licenças que permitam uso comercial em jogos e redistribuição dentro da biblioteca do DevForge.
2. Não incluir arquivos que proíbam redistribuição do asset-fonte, mesmo que permitam usá-lo em um jogo final.
3. Registrar autor, página original, licença exata, data de obtenção e eventuais exigências de atribuição.
4. Exibir a licença na ficha de cada asset. Não usar um rótulo genérico como "grátis" sem explicar as condições.
5. Validar se o arquivo abre, se não está corrompido, se as texturas estão vinculadas e se a escala é razoável.
6. Manter os arquivos originais e gerar uma versão GLB para pré-visualização sempre que tecnicamente possível.
7. Não aceitar conteúdo copiado de jogos comerciais, marcas ou bibliotecas sem autorização.

## Como funcionará para as contas

- A coleção oficial será armazenada uma única vez no armazenamento central do DevForge.
- Todas as contas poderão consultar e baixar os mesmos assets oficiais.
- A biblioteca oficial será somente leitura.
- Para personalizar um asset oficial, a pessoa criará uma cópia privada no seu workspace.
- Assets enviados por usuários não serão automaticamente publicados para os demais.

## Critério para considerar o pacote pronto

O pacote inicial só será publicado quando cada item tiver arquivo real, pré-visualização testada, metadados mínimos e licença conferida. Esta especificação não cria nem promete arquivos que ainda não foram obtidos.
