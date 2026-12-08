# Game Content Studio — versão inicial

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

Os valores são dados de projeto. A versão atual não impõe fórmulas de balanceamento nem define como a engine deverá interpretar cada atributo.

## Persistência

Os registros ficam em `gameContent` dentro de `data/db.json`, vinculados a um projeto por `projectId`. A coleção é independente de `assets` e não depende da existência de um arquivo GLB/FBX.

## Próximas etapas planejadas

1. Vincular um registro de conteúdo a um asset 3D.
2. Adicionar personagens, habilidades, inimigos, itens e missões.
3. Definir um esquema de exportação estável em JSON.
4. Criar adaptadores para Unreal Engine e Unity.

A exportação ainda não está implementada.
