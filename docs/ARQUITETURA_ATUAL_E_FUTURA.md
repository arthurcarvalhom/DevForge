# Arquitetura — atual e futura

## Arquitetura do protótipo local

```text
Navegador
   |
   | HTTP local
   v
Servidor Node.js (127.0.0.1:4173)
   |                         |
   | metadados               | chat local
   v                         v
 data/db.json          ATLAS (127.0.0.1:3210)
   |
   | arquivos
   v
 storage/uploads/
```

### Decisões

- Sem framework e sem dependências npm nesta primeira prova: reduz instalação e consumo de recursos.
- O servidor nativo do Node.js entrega a interface e as rotas da API.
- Os metadados ficam em JSON para validar o fluxo. Isso não deve ser usado como banco de dados de uma plataforma pública multiusuário.
- Os arquivos são salvos em disco. O armazenamento será abstraído antes de migrar para nuvem.
- O DevForge chama o ATLAS pelo servidor local, não diretamente do navegador.
- O DevForge não chama a rota de aprovação/execução de ações do ATLAS.

## Próxima arquitetura para um SaaS hospedado

```text
Navegador / aplicação
        |
        v
Frontend + API autenticada
        |
        +---- Autenticação e organizações
        |
        +---- Banco de dados relacional
        |
        +---- Armazenamento de objetos para arquivos
        |
        +---- Fila de tarefas de processamento
        |
        +---- Adaptadores de IA
                    |
                    +---- ATLAS local / conector do usuário
                    +---- Provedor externo opcional
                    +---- Modelo local opcional
```

A plataforma hospedada não pode acessar `127.0.0.1` do computador do usuário diretamente. Para usar o ATLAS que está na máquina de cada cliente, será necessário um conector local iniciado pelo próprio usuário, com autenticação forte, escopo limitado e conexões de saída seguras. Alternativamente, o usuário poderá informar uma chave de API de um provedor externo ou instalar um modelo em infraestrutura própria.

## Migração recomendada

1. Validar o fluxo local e o modelo de metadados.
2. Separar domínio da aplicação, persistência e armazenamento em módulos.
3. Adicionar testes para API e upload.
4. Migrar metadados para PostgreSQL ou serviço equivalente.
5. Migrar arquivos para armazenamento de objetos compatível com S3.
6. Implementar autenticação, autorização e organizações.
7. Criar conector de IA local e adaptadores de provedores externos.
8. Só então abrir testes públicos e planos pagos.

## Limites conhecidos

- JSON local não suporta concorrência multiusuário de maneira robusta.
- O upload atual não possui antivírus, deduplicação, checksum ou versionamento.
- O protótipo não verifica licenças nem direitos autorais dos assets.
- Visualização no navegador depende do formato e do navegador.
- A integração com ATLAS depende de a instância local estar ativa e preservar as rotas utilizadas pelo conector.
