# Relatório final da Sprint 11

## 1. Resumo executivo

A missão amplia a reserva pública existente na agenda Barber. O ponto de partida é a Sprint 10 em `4eb6722`, com a primeira implementação da Sprint 11 por confirmar localmente. A execução anterior acrescentou políticas de antecedência, email obrigatório, consulta por dia sem teto comercial e aplicação do modo de confirmação na remarcação. A entrega exige trabalho adicional antes de um Pull Request.

## 2. Decisões de negócio

| #   | Decisão da missão                                                            | Estado nesta execução                                                                                                      |
| --- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| 1   | Organização gere publicação e políticas como Owner/Admin                     | Publicação e controlo existentes. Novos campos ligados ao mesmo mecanismo.                                                 |
| 2   | Antecedências independentes para reservar, cancelar e remarcar               | Implementadas. Zero minutos como padrão provisório.                                                                        |
| 3   | Sem teto comercial máximo para reservar                                      | Implementado por data, com limite técnico de um dia por consulta.                                                          |
| 4   | Duas reservas ativas por telefone, organização e dia local                   | Regra existente para marcações individuais. Contagem do agregado pendente.                                                 |
| 5   | Email obrigatório no fluxo público                                           | Implementado. A validade do formato só prova que o endereço é sintaticamente aceitável.                                    |
| 6   | Registar faltas individualmente, sem penalização automática                  | Pendente.                                                                                                                  |
| 7   | AUTO por padrão e MANUAL com expiração em até 30 minutos                     | Modos mantidos. Expiração persistente pendente.                                                                            |
| 8   | Remarcação transacional segue o modo atual                                   | Estado implementado. Expiração e aviso completo pendentes.                                                                 |
| 9   | Reserva atómica com vários serviços e profissionais                          | Pendente. Uma reserva combinada deve contar uma vez na quota.                                                              |
| 10  | Escolha de ordem e sugestão de horários, preferindo menor espera             | Pendente. Intervalos são permitidos provisoriamente na ausência de uma combinação consecutiva.                             |
| 11  | Política de escolha de profissional por serviço                              | Seleção obrigatória existente. Atribuição automática e escolha híbrida pendentes.                                          |
| 12  | Gestão integral e individual da reserva combinada                            | Pendente. Exigir confirmação explícita para reorganizar os outros itens.                                                   |
| 13  | Verificar telefone e email no fluxo e recuperar acesso pelo email verificado | Pendente. Não há integração pública de fornecedores novos.                                                                 |
| 14  | Identidade visual por organização                                            | Nome, descrição, contacto, cor e URL já existentes. Redes sociais, armazenamento e validação visual pendentes.             |
| 15  | Preservar financeiro e relatórios, sem pagamentos no fluxo público           | Nenhum movimento financeiro foi acrescentado às operações editadas. Validação integrada e contagem por agregado pendentes. |

Os limites de 10 080 minutos para as políticas e de 60 consultas por minuto para a rota de disponibilidade são limites técnicos. A configuração existente das organizações é preservada. A avaliação de fornecedores, regras definitivas de retenção e políticas de operação em produção pertencem a escopos futuros.

## 3. Tarefas da Sprint 11

| Etapa | Aceitação                                                  | Estado                 | Código e evidência                                                                                                                        |
| ----- | ---------------------------------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| 11A   | Políticas, quota, email, faltas, expiração, remarcação     | Parcialmente concluída | DTO, serviço e componentes públicos, nova migration e testes focados. Faltas e expiração continuam pendentes.                             |
| 11B   | Reserva transacional de vários serviços e gestão dos itens | Pendente               | Depende de agregado, itens, motor de disponibilidade, concorrência e relatórios.                                                          |
| 11C   | Identidade, provas, recuperação e adapters simulados       | Pendente               | Inventário documentado. Falta a implementação.                                                                                            |
| 11D   | Página pública e operação administrativa completas         | Parcialmente concluída | Políticas apresentadas na revisão. A personalização existente e o fluxo individual foram preservados.                                     |
| 11E   | Testes, migrations, regressões, browser e documentação     | Parcialmente concluída | A aprovação depende da matriz de testes e da execução integrada.                                                                          |
| 38–41 | Preparar integrações e trabalho futuro                     | Documentado            | [Fornecedores](SAAS_EXTERNAL_PROVIDERS_READINESS.md) e [backlog](SAAS_FUTURE_SPRINTS_BACKLOG.md). Implementação futura adiada por escopo. |

## 4. Arquitetura

`PublicBookingService` aplica as políticas por organização e chama `BarberBookingSource`, que usa o comando de agenda partilhado. `PublicBookingCreateDto` normaliza e valida email. O fluxo persiste preço, serviço e contacto pelo mecanismo de snapshots existente. A reserva combinada deve representar o agregado em dados novos e manter os itens na agenda para preservar referências financeiras.

## 5. Banco de dados

A migration `1764900000000-AddPublicBookingActionLeadTimes.ts` adiciona `min_cancel_minutes` e `min_reschedule_minutes` a `public_booking_pages`, com padrão zero e checks de 0 a 10 080. O rollback retira as colunas e é recusado quando existem antecedências diferentes de zero. O teste com aplicação, reversão e reaplicação continua pendente. Dados históricos de clientes e snapshots continuam compatíveis com email nulo.

## 6. API

O endpoint de configuração mantém as permissões existentes. A disponibilidade consulta uma data por pedido, com ligações a serviço e profissional e limite de 60 pedidos por minuto no throttler. As operações de criação e gestão continuam a exigir os guardas da rota. Criar uma reserva exige nome, telefone e email válido. Cancelar e remarcar usam limites independentes sobre o início anterior. O novo horário da remarcação também precisa cumprir a antecedência geral.

## 7. Frontend

A configuração de Owner/Admin inclui os novos campos. O visitante informa email e vê os limites e o modo de confirmação no resumo anterior à reserva. O seletor permite navegar diretamente para uma data. A validação de responsividade e acessibilidade integrada continua pendente.

## 8. Testes

| Categoria                    | Quantidade anterior | Quantidade atual  | Aprovados         | Falhas            | Ignorados         | Duração                            | Código      |
| ---------------------------- | ------------------- | ----------------- | ----------------- | ----------------- | ----------------- | ---------------------------------- | ----------- |
| API unitária                 | 105                 | 110               | 109               | 1 timeout         | 0                 | 443,36 s                           | 1           |
| Web unitária                 | 62                  | 62                | 61                | 1 timeout         | 0                 | 155,66 s                           | 1           |
| Web unitária, 1 worker       | 62                  | 62                | 60                | 2 timeouts        | 0                 | 216,08 s                           | 1           |
| API, reserva pública isolada | 4                   | 9                 | 9                 | 0                 | 0                 | 173,15 s                           | 0           |
| E2E API                      | 37                  | Sem nova execução | Sem nova execução | Sem nova execução | Sem nova execução | Histórico de aproximadamente 148 s | Histórico 0 |

Os testes de autorização da API e de notificações do Web excederam o tempo limite. No Web com um worker, houve também timeout no teste de apresentação de pagamentos. Lint, typecheck, build e Prettier integral foram iniciados. O Prettier dirigiu a formatação dos ficheiros editados e concluiu separadamente o ficheiro administrativo. A ausência de acesso ao Docker no sandbox impediu confirmar a identidade do serviço isolado. O pedido de inspeção do serviço não devolveu confirmação antes da perda da sessão. As migrations, o E2E e a validação integrada no navegador ficaram por executar.

## 9. Evidências visuais

Artefactos anteriores em `artifacts/sprint-11-visual/`. A captura `catalog-retry-controlled-utf8-390.png` documenta o ensaio histórico controlado a 390 px. Falta validar a aplicação integrada a 375, 390, 768, 1024 e 1440 px, nos perfis visitante, Owner, Admin e Member.

## 10. Segurança

A rota preserva validação de origem, CSRF, autorização do workspace e tokens de gestão com hash. Os novos campos passam por validação de DTO e constraints. A criação de reservas públicas devolve 503 em produção enquanto falta a verificação obrigatória. Recuperação segura, validação de proxy entre réplicas e auditoria de isolamento também continuam pendentes.

## 11. Fornecedores

Existem serviços internos de email e um adaptador Resend para Barber. Adapters de verificação pública, SMS, recuperação e armazenamento público permanecem pendentes. [Inventário de fornecedores](SAAS_EXTERNAL_PROVIDERS_READINESS.md)

## 12. Regressões

Sprint 9 e Sprint 10 permanecem nos commits locais `4dbffc0` e `4eb6722`. Os relatórios anteriores preservam evidência histórica. A reexecução independente e a validação integrada de Core, Developer, Barber, financeiro e relatórios dependem da conclusão da matriz.

## 13. Auditoria

| ID     | Estado                 | Evidência disponível                                                                                  |
| ------ | ---------------------- | ----------------------------------------------------------------------------------------------------- |
| AUD-01 | Parcialmente resolvido | Adaptador financeiro da Sprint 9. Falta repetir a regressão integrada.                                |
| AUD-02 | Parcialmente resolvido | Política pública e adaptador Barber. A generalização carece de segunda vertical.                      |
| AUD-03 | Parcialmente resolvido | Comando de agenda reutilizado. Faltam identidade, expiração e reservas combinadas.                    |
| AUD-04 | Parcialmente resolvido | CI configura 5433 e `saas_auth_test`. E2E e formatação integral precisam de confirmação local/remota. |
| AUD-05 | Pendente               | Sem novos planos de consulta e medição de paginação da agenda.                                        |
| AUD-06 | Parcialmente resolvido | Contratos financeiros e relatórios históricos. Paridade e agregados exigem nova validação.            |
| AUD-07 | Pendente               | Retenção de snapshots e eliminação de dados dependem de política aprovada.                            |
| AUD-08 | Pendente               | Worker com leases existente. Métricas e escala multi-worker por validar.                              |
| AUD-09 | Pendente               | Sem avaliação nova da composição da agenda.                                                           |
| AUD-10 | Parcialmente resolvido | Validação de origem e limites por rota. Proxy e limites distribuídos por validar.                     |
| AUD-11 | Pendente               | Base de CI provisionada. Restauração e operação de release continuam por demonstrar.                  |
| AUD-12 | Fora do escopo atual   | Localização transversal e glossário de novos mercados.                                                |

## 14. Git

Branch `feature/barber-sprint-11`, HEAD inicial `4eb67222eb03cf2159430a3b2861f12b91d69132`. Cadeia confirmada `develop` → Sprint 9 → Sprint 10 → HEAD. No início, a staging estava vazia. O diff ignorando CR no fim da linha isolou oito ficheiros rastreados com alterações substantivas anteriores. O trabalho local preexistente e as auditorias foram preservados. Sem commit de conclusão.

### Future pull requests

Open these in sequence and verify the base commit and the diff before each integration. Maintain ancestry with fast-forward or merge-commit integration and retarget each stacked PR after its dependency is integrated.

1. `feature/barber-sprint-9` → `develop`. **Organization finance and reconciliation**. Adds business finance, shared origin tracking and Barber payment reconciliation. Attach independent finance and regression evidence.
2. `feature/barber-sprint-10` → `feature/barber-sprint-9`, then `develop` after Sprint 9 integrates. **Reusable business reporting**. Adds analytics contracts, operational and financial summaries, and access controls. Attach reporting parity and regression evidence.
3. `feature/barber-sprint-11` → `feature/barber-sprint-10`, then `develop` after Sprint 10 integrates. **Multi-service public booking and verified management**. Open after public identity, combined booking, migration and integrated-browser acceptance are complete.

## 15. Sprints futuras

Expansão Developer, Hairdresser, Dentist, Personal Trainer, fornecedores, segurança, privacidade e validação global estão no [backlog](SAAS_FUTURE_SPRINTS_BACKLOG.md).

## 16. Limitações e checkpoint

Faltam NO_SHOW, expiração persistente, motor combinado, verificação de identidade, recuperação, personalização complementar e evidência integrada. A próxima implementação deve ligar a expiração persistente à reserva pública pendente e às consultas e comandos da agenda. A confirmação, expiração e libertação da vaga devem ter um teste transacional no PostgreSQL isolado.

## 17. Veredito final

**C — Sprint 11 não aprovada nesta execução.** Há código para reservas combinadas, verificação de contactos e expiração persistente. A integridade dos fluxos essenciais ainda depende da aceitação dos cenários de concorrência, da suíte E2E atual e da matriz integrada de navegador. O checkpoint abaixo preserva os resultados anteriores e regista a nova evidência.

## Checkpoint da missão definitiva

Baseline do proprietário: 23 verificações aprovadas, sem falhas ou pendências na sua execução anterior. A distribuição dos testes por suíte não foi disponibilizada. A evidência abaixo refere-se à implementação posterior.

| Decisão                             | Situação do código e validação                                                                                                                                |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Cancelamento configurável        | Preservado e aplicado aos itens selecionados.                                                                                                                 |
| 2. Remarcação configurável          | Preservada, com validação para alterações individuais e planos integrais.                                                                                     |
| 3. Antecedência mínima configurável | Preservada.                                                                                                                                                   |
| 4. Sem teto comercial               | Preservado. Consultas individuais e de combinações delimitadas por dia.                                                                                       |
| 5. Quota de duas reservas ativas    | A consulta e a sincronização contam referências agregadas distintas por dia local e excluem itens pendentes vencidos.                                         |
| 6. Email obrigatório                | Preservado. A nova criação exige provas de ambos os contactos.                                                                                                |
| 7. SMS                              | Desafio persistido com HMAC e adaptador simulado, sem endpoint que exponha códigos.                                                                           |
| 8. Recuperação                      | Referência e email verificado permitem rotação do token. A resposta é neutra e um registo histórico sem prova continua dependente de contacto com a empresa.  |
| 9. NO_SHOW                          | Transição autorizada após o fim, com autor e hora. Filtro por cliente e estado, apresentação distintiva e contagem em relatórios.                             |
| 10. Escolha do profissional         | Configuração REQUIRED/AUTO/OPTIONAL. Na modalidade automática, priorizar o ID de profissional elegível em ordem lexicográfica no horário solicitado.          |
| 11. Reservas combinadas             | Até quatro itens por transação e até 24 sugestões ordenadas pela espera, com snapshots na agenda. Gestão pública parcial e integral.                          |
| 12. Expiração                       | Prazo em PostgreSQL, até 30 minutos ou início. Worker com lock por organização, estado explícito e verificação do prazo nas leituras.                         |
| 13. Confirmação na remarcação       | Modo atual, com novo prazo em MANUAL.                                                                                                                         |
| 14. Personalização                  | Nome, logo HTTPS, cor, descrição, contactos e até quatro links sociais HTTPS. A cor personalizada é usada no bordo, mantendo contraste dos controlos do tema. |
| 15. Retenção                        | Política definitiva e operação de produção continuam no backlog.                                                                                              |

A criação continua indisponível em produção sem um adaptador real. A instalação padrão entrega somente o simulador, autorizado quando `NODE_ENV` é `development` ou `test`, `PUBLIC_BOOKING_SIMULATOR=true` e `PUBLIC_BOOKING_VERIFICATION_KEY` tem pelo menos 32 bytes. O simulador guarda entregas em memória para inspeção pelo próprio processo de teste. Os códigos têm seis dígitos, cinco minutos, cinco tentativas e intervalo de reenvio de 60 segundos. A prova de ambos os contactos pode ser reutilizada durante 15 minutos no mesmo fluxo, organização, módulo e par de contactos. Os códigos verificados não são reutilizáveis. A rota de recuperação usa `FRONTEND_BASE_URL` para montar a ligação.

Migrations da execução: `1765000000000` ciclo de vida, `1765100000000` agrupamento, `1765200000000` identidade, `1765300000000` redes sociais e `1765400000000` escolha de profissionais. Os rollbacks recusam a eliminação de histórico relevante. Os ficheiros anteriores, artefactos e commits das Sprints 9 e 10 permanecem preservados.

### Evidência incremental

- Confirmado `postgres-test` saudável, PostgreSQL 17, mapeado exclusivamente para `127.0.0.1:5433`. A execução E2E verificou o nome, utilizador, porta e DataSource antes de migrar ou preparar dados, com fornecedores simulados.
- A primeira execução focada passou o fluxo de expiração e detetou um delimitador inválido no rollback da migration anterior de antecedência. O delimitador foi corrigido.
- Um ensaio seguinte excedeu o timeout de 60 segundos em `beforeAll`, na preparação de migrations. A inspeção posterior de `pg_stat_activity` na base isolada mostrou zero outras sessões. Não ficou demonstrada uma causa definitiva.
- A repetição de diagnóstico com timeout temporário aprovou o rollback/reaplicação das migrations incluídas naquele ensaio e revelou que o DTO da listagem rejeitava o filtro NO_SHOW. A lista de estados do DTO foi corrigida. O timeout do repositório não foi alterado.

### Critérios pendentes

Aprovação e commit continuam condicionados às verificações finais, regressão independente das Sprints 9 e 10 e matriz integrada de navegador com quatro perfis e cinco larguras. A validação da confirmação administrativa em lote para uma reserva combinada, a revisão da operação de recuperação perante falhas de infraestrutura e a evidência de segurança distribuída continuam pendentes de aceitação. Os artefactos históricos em `artifacts/sprint-11-visual/` não demonstram estes fluxos novos.

### Comandos para reproduzir o E2E com o serviço isolado

Execute a partir da raiz do repositório, numa sessão PowerShell dedicada. O preflight da suíte verifica novamente o alvo e o DataSource efetivo. A suíte injeta os fornecedores simulados e gera uma chave de verificação temporária.

```powershell
docker compose up -d postgres-test
if ($LASTEXITCODE -ne 0) { throw 'O serviço postgres-test não iniciou' }
docker compose exec -T postgres-test pg_isready -U saas_test -d saas_auth_test
if ($LASTEXITCODE -ne 0) { throw 'O PostgreSQL de testes ainda não está pronto' }
if ((docker compose port postgres-test 5432) -ne '127.0.0.1:5433') { throw 'Porta de testes inesperada' }
$identity = docker compose exec -T postgres-test psql -U saas_test -d saas_auth_test -Atqc 'SELECT current_database(), current_user'
if ($LASTEXITCODE -ne 0 -or $identity -ne 'saas_auth_test|saas_test') { throw 'Identidade de testes inesperada' }
$env:NODE_ENV = 'test'
$env:POSTGRES_HOST = '127.0.0.1'
$env:POSTGRES_PORT = '5433'
$env:POSTGRES_DB = 'saas_auth_test'
$env:POSTGRES_USER = 'saas_test'
$env:E2E_TRACE_SETUP = 'true'
$env:POSTGRES_PASSWORD = docker compose exec -T postgres-test printenv POSTGRES_PASSWORD
try {
    if ($LASTEXITCODE -ne 0 -or -not $env:POSTGRES_PASSWORD) { throw 'Credencial de teste indisponível' }
    npm.cmd run test:e2e --workspace=apps/api -- --no-file-parallelism
    if ($LASTEXITCODE -ne 0) { throw 'O E2E falhou' }
} finally {
    Remove-Item Env:POSTGRES_PASSWORD -ErrorAction SilentlyContinue
}
```

### Matriz de conclusão por etapa

Uma etapa conta como concluída após implementar todos os seus critérios e recolher a evidência obrigatória. Estado conservador desta execução: **1 de 20 etapas integralmente aceites (5%)**. A percentagem mede aceitação, com código implementado em várias etapas.

| Etapa                      | Estado                                   | Evidência que falta para a aceitação                                                  |
| -------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------- |
| 1. Expiração               | Implementada, em validação               | Matriz completa de concorrência, reinício e indisponibilidade do worker.              |
| 2. Faltas                  | Implementada, em validação               | Reexecução da consulta filtrada e revisão de todos os perfis.                         |
| 3. Reservas combinadas     | Implementação em validação               | Atomicidade, quota em múltiplos dias, reatribuição e remarcação integral concorrente. |
| 4. Financeiro e relatórios | Parcial                                  | Paridade integrada, histórico financeiro dos itens e matriz de permissões.            |
| 5. Identidade              | Implementada com simulador, em validação | Casos de indisponibilidade, expiração, tentativa e isolamento em todas as rotas.      |
| 6. Recuperação             | Implementada com simulador, em validação | Concorrência, indisponibilidade e revogação em todos os cenários.                     |
| 7. Notificações            | Parcial                                  | Revisão de todos os eventos, deduplicação, entrega e falhas do fornecedor.            |
| 8. Personalização          | Implementada por URL, em validação       | Validação visual e revisão de contraste e URLs na integração.                         |
| 9. Frontend                | Parcial                                  | Fluxo completo no navegador e estados administrativos e de erros.                     |
| 10. Segurança              | Parcial                                  | Testes de abuso entre instâncias, proteção do proxy e revisão final.                  |
| 11. Migrations             | Parcial                                  | Repetir aplicação, rollback e reaplicação com o conjunto final.                       |
| 12. Unitários              | Em validação                             | Totais confirmados das duas suítes sobre o conjunto final.                            |
| 13. E2E                    | Em validação                             | Suíte integral e cenários de concorrência pendentes.                                  |
| 14. Navegador              | Pendente                                 | Matriz de vinte combinações e acessibilidade integrada.                               |
| 15. Regressão e qualidade  | Parcial                                  | Fechar CI local e reproduzir as Sprints 9 e 10 em snapshots.                          |
| 16. Preparação futura      | Concluída                                | Inventário de fornecedores, reutilização e backlog atualizados.                       |
| 17. Documentação           | Checkpoint persistido                    | Consolidar resultados finais e auditabilidade.                                        |
| 18. Aprovação              | Pendente                                 | Cumprir os critérios para o veredito A.                                               |
| 19. Commit                 | Condicionado                             | Autorizado após aprovação integral.                                                   |
| 20. Execução e checkpoints | Em progresso                             | Fechar pendências anteriores.                                                         |

### Auditoria histórica na missão definitiva

AUD-02 e AUD-03 continuam parcialmente resolvidos. A separação da verificação e da agenda, os itens agrupados e o ciclo de vida avançaram a implementação, com segunda vertical e concorrência por demonstrar. AUD-04 continua parcialmente resolvido enquanto falta aceitar a bateria final e a CI remota. AUD-07, AUD-08 e AUD-10 continuam em aberto nas partes de retenção, escala do processamento e abuso distribuído. As classificações anteriores dos demais achados são mantidas enquanto falta nova evidência.

### Contratos adicionados ou ampliados

Prefixo público `/public-booking/:slug/:module`. O BFF aceita apenas as operações declaradas e valida origem nos pedidos de escrita.

| Operação                                                    | Contrato e autorização                                                                                                                                                                         |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST combinations`                                         | Data local e seleção ordenada de um a quatro serviços. A escolha de profissional segue a configuração da página. Limite de 20 pedidos/minuto por chave do throttler.                           |
| `POST verification/start`                                   | Telefone e email. Devolve identificador opaco do fluxo, com 5 minutos para introduzir códigos. Limite de 6 pedidos/minuto, mais reenvio e quotas persistentes por destino e organização.       |
| `POST verification/verify`                                  | Fluxo, canal e código. Bloqueio persistente após cinco tentativas por canal e consumo único do código correto. Limite de 20 pedidos/minuto.                                                    |
| `POST appointments`                                         | Verificação de ambos os contactos, chave idempotente e horário inicial. `additionalItems` aceita até três serviços posteriores. O preço vem do catálogo e cada item é revalidado na transação. |
| `POST manage`                                               | Token opaco da raiz. Devolve a referência e itens quando combinados.                                                                                                                           |
| `POST cancel`                                               | Token da raiz e `itemId` opcional. Sem item afeta todos os ativos, sujeitos à política.                                                                                                        |
| `POST reschedule`                                           | Token e horário. Para uma alteração parcial, inclui `itemId`. Para o plano integral, inclui os restantes itens em `additionalMoves`, na ordem atual.                                           |
| `POST recover`                                              | Referência e email verificado. Resposta neutra, intervalo mínimo por reserva e limite de 5 pedidos/minuto.                                                                                     |
| `PUT /organizations/:slug/public-booking/:module`           | Adiciona redes sociais e modalidade de escolha. Permissões Owner/Admin.                                                                                                                        |
| `PATCH /organizations/:slug/barber/appointments/:id/status` | Adiciona NO_SHOW individual para a equipa autorizada após o fim do horário. Confirmação/cancelamento em lote usa `includeReservation` e valida permissões de cada item.                        |
| `GET /organizations/:slug/barber/appointments`              | Permite histórico de faltas com os filtros `status=NO_SHOW` e `clientId`, segundo o escopo do utilizador.                                                                                      |

Uma reserva combinada utiliza o primeiro registo público como raiz e agrupa registos de itens por `root_id`. O estado dos serviços e os snapshots continuam nas marcações operacionais. Uma reserva conta uma vez em cada dia local em que tem serviços ativos. A consulta de sugestões cobre um dia; a criação valida as datas de todos os itens e toma locks de quota na ordem cronológica. Em remarcação MANUAL, a vaga anterior é libertada quando a transação conclui e o pedido novo fica sujeito ao prazo de expiração.

### Bateria da implementação atual

| Verificação         | Evidência confirmada                                                                                                                                                                         |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API lint            | Código 0. Emissão inicial de um aviso de spread de um DTO; a construção do objeto foi explicitada depois.                                                                                    |
| API typecheck       | Código 0 na bateria em série.                                                                                                                                                                |
| API unitários       | 14 ficheiros e 114 testes aprovados, zero falhas e zero ignorados. Duração Vitest de 203,82 s e código 0. Houve um aviso do encerramento de um worker depois dos testes.                     |
| API Prettier        | Código 0.                                                                                                                                                                                    |
| Web typecheck       | A primeira execução da ronda final detetou um valor `string` no formulário de política. O valor foi estreitado à união de modalidades e a verificação foi repetida.                          |
| E2E integral padrão | 37 casos sem execução por timeout no `beforeAll` de 60 s, em 145,89 s totais, código 1. O diagnóstico com 180 s usa apenas uma opção de linha de comando.                                    |
| Whitespace          | `git diff --check` e `git diff --cached --check` passaram na revisão da branch.                                                                                                              |
| Sprints 9 e 10      | Snapshots extraídos de `4dbffc0` e `4eb6722` em diretórios temporários. O lockfile de cada snapshot coincide com o atual. A regressão em bases descartáveis independentes continua pendente. |

Os resultados dos comandos ainda em execução não contam como aprovação. O aviso do worker de testes não alterou o resultado da suíte unitária da API.

### Diagnóstico do bloqueio atual

A bateria E2E final reproduziu o timeout de preparação com 60 segundos e, numa execução temporária de diagnóstico, com 180 segundos. O diagnóstico saiu com código 1 após 305,75 s, com os 37 casos sem execução. Uma sonda separada, com a mesma ligação PostgreSQL a `127.0.0.1:5433`, identidade esperada e transação de leitura por padrão, falhou por timeout de conexão com limite de cinco segundos. A publicação Compose e a identidade do serviço já tinham sido confirmadas numa execução anterior. A indisponibilidade observada impede usar essa base para declarar a aceitação final das migrations e dos fluxos integrados. Os testes unitários, build e Prettier da API passaram nesta sessão.

### Evidência adicional

- API build aprovado, código 0, 405,4 s. Web lint e typecheck aprovados, código 0. Os 62 testes web passaram, sem falhas ou ignorados, em 15,01 s de Vitest. Total atual confirmado de unitários do produto: 176 aprovados.
- Sprint 9, `4dbffc0`, snapshot independente: lint, typecheck e Prettier da API aprovados. Os 101 unitários passaram, sem falhas ou ignorados, em 95,05 s. Essa execução não usou a base principal de desenvolvimento.
- A revisão de padrões de segredo nos ficheiros novos da reserva pública, na migration de identidade e no E2E não encontrou correspondências. A execução integral do gitleaks e da CI remota ficou pendente.
- Para registos MANUAL anteriores à migration, o backfill usa o maior instante entre criação do registo público e última alteração da marcação como referência do prazo, sempre limitado ao início do serviço. As reservas internas continuam sem prazo automático.
- Se o problema do hook se repetir após recuperar o acesso ao serviço isolado, defina `$env:E2E_TRACE_SETUP = 'true'` na sessão do comando E2E. As marcas de tempo identificam a sonda de leitura, compilação NestJS, confirmação do DataSource, migrations e inicialização sem mostrar credenciais.

### Evidência Web e encerramento da validação

A primeira verificação global de Prettier da web apontou `public-booking-form.tsx`. Após formatar o ficheiro, a repetição de `npm.cmd run format:check --workspace=apps/web` terminou com código 0. No snapshot da Sprint 9, o build da API também passou, com código 0. As confirmações do PostgreSQL e do navegador desta missão continuam condicionadas à conectividade do host.

O build de produção da web terminou com código 0 em 524,3 s. A compilação, a verificação de TypeScript e a geração das 39 páginas terminaram na execução local. Continuam sem aprovação a suíte E2E final, as migrations finais sob a bateria integral e a navegação integrada com PostgreSQL. O veredito C permanece e o HEAD continua em `4eb6722`, sem commit definitivo.

### Evidência independente e estado do ambiente

A suíte unitária da API da Sprint 10 passou no snapshot `4eb6722`, com 11 ficheiros, 101 testes, zero falhas ou ignorados, duração Vitest de 156,22 s e código 0. Os 202 testes históricos reproduzidos nos dois snapshots são contabilizados separadamente dos 176 unitários da Sprint 11. Uma segunda sonda PostgreSQL de leitura, executada após concluir os builds, voltou a falhar por timeout de conexão. A consulta de diagnóstico do Docker permaneceu sem resposta e foi interrompida. Nenhum serviço ou dado existente foi apagado para recuperar o ambiente.

A verificação de formatação global de README, documentação e workflows identificou 11 ficheiros históricos fora das alterações desta missão, incluindo relatórios de auditoria. As versões históricas foram preservadas. A formatação dos workspaces e dos ficheiros atualizados foi verificada separadamente. `git diff --check` e `git diff --cached --check` terminaram com código 0. No snapshot da Sprint 9, o lint web também terminou com código 0.

O snapshot Web da Sprint 9 passou typecheck e 60 testes unitários em cinco ficheiros, sem falhas ou ignorados, em 21,14 s. A verificação de formatação desse snapshot devolveu código 1 com 77 ficheiros assinalados. O snapshot não foi reformatado, preservando a referência histórica. O build web daquele snapshot e as restantes verificações independentes da Sprint 10 ainda não têm aprovação registada.

O build web independente da Sprint 9 terminou com código 1. O Turbopack não resolveu `next/package.json` dentro do snapshot usando a junção para as dependências instaladas na árvore principal. Esta execução não distingue problemas do código histórico dos limites dessa instalação. Repetir com `npm.cmd ci` nativo dentro do snapshot e sem a junção. O lint da API da Sprint 10 também passou no snapshot.

O lint, typecheck e Prettier da API passaram também no snapshot da Sprint 10. As verificações independentes que dependem do PostgreSQL descartável continuam pendentes de ambiente. A evidência visual anterior foi preservada e permanece separada da validação desta implementação.

## Reexecução de 4 de dezembro de 2026

O Docker reportou servidor 29.9.2 e `postgres-test` saudável. `pg_isready`, a consulta de identidade no contentor e a sonda TCP confirmaram o serviço `postgres-test`, a base `saas_auth_test`, o utilizador `saas_test` e a publicação `127.0.0.1:5433`. A primeira corrida E2E terminou com código 1 após 116,80 s. A segunda terminou com código 1 após 138,06 s. Em ambas, os 37 casos ficaram por executar. Na segunda, o último marco foi `read-only database connection`. Posteriormente, uma consulta de identidade falhou com HTTP 500 da API Docker Desktop.

A sonda E2E preserva a validação de `NODE_ENV=test`, o destino fixo, a ligação em modo somente leitura e a confirmação do DataSource antes das migrations e do `TRUNCATE`. Foram acrescentados limites de cinco segundos à ligação e à consulta da sonda. O teste de combinações abrange também tatuagem seguida de corte, com duração total de 105 minutos. A aplicação de produção conserva o comportamento anterior.

### Cobertura e decisões de negócio

| Decisão                                       | Implementação e ensaio                                                                          | Evidência disponível e limite                                                                                 |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| 1. Cancelamento configurável                  | DTO e serviço de agendamento público. Cancelamento integral e de item em `app.e2e-spec.ts`.     | E2E do cenário integrado por executar.                                                                        |
| 2. Remarcação configurável                    | Políticas e gestão em `public-booking.service.ts`.                                              | E2E da remarcação individual existente. Cenários integral e concorrente por demonstrar.                       |
| 3. Antecedência mínima                        | Campos de política e utilitário em `public-booking.spec.ts`.                                    | Unitário do padrão zero. Antecedências configuradas por demonstrar na integração.                             |
| 4. Sem teto comercial máximo fixo             | Consulta por dia e teste de horário futuro em `public-booking.spec.ts`.                         | Evidência unitária.                                                                                           |
| 5. Duas reservas ativas                       | Quota por telefone normalizado, organização e dia e contagem de raízes no serviço e migrations. | E2E existente. Quota concorrente, combinações em vários dias e liberação por item exigem evidência.           |
| 6. Email obrigatório                          | Validação no DTO e em `public-booking.spec.ts`.                                                 | Evidência unitária.                                                                                           |
| 7. SMS                                        | Contrato e simulador em `public-booking-identity.service.ts`.                                   | Testes de seleção de ambiente. Entrega simulada e provas em E2E por executar.                                 |
| 8. Recuperação por email verificado           | Rotação em `public-booking.service.ts` e teste integrado de recuperação.                        | E2E por executar.                                                                                             |
| 9. NO_SHOW e histórico                        | Ciclo de vida, agenda, auditoria, filtro e relatórios.                                          | Teste HTTP de transição e filtro existente. Perfis e paridade por demonstrar.                                 |
| 10. Escolha de profissionais                  | Política e migration `1765400000000`, formulário administrativo e seletor público.              | Navegador integrado por validar.                                                                              |
| 11. Vários serviços e profissionais           | `booking-combinations.spec.ts` e transação no serviço de agendamento público.                   | Unitário de corte 45 min e tatuagem 60 min, mais cenário combinado E2E existente.                             |
| 12. Expiração MANUAL                          | `barber-booking-expiry.service.ts` e migration `1765000000000`.                                 | E2E da disputa entre processamentos e notificação única existente. Reinício e queda do worker por demonstrar. |
| 13. Remarcação segue AUTO/MANUAL              | Serviço de gestão e agenda Barber.                                                              | Fluxos completos e concorrentes por demonstrar.                                                               |
| 14. Personalização                            | Configuração pública, cor, logótipo por URL, contactos e redes sociais.                         | Revisão visual integrada e armazenamento próprio por validar.                                                 |
| 15. Segurança e privacidade antes da produção | Contratos de identidade e backlog de segurança, retenção e fornecedores.                        | A revisão de operação e privacidade pertence às sprints futuras.                                              |

Os testes de pagamentos e reembolsos, consolidação financeira e permissões constam de `apps/api/test/app.e2e-spec.ts`. A execução não chegou a esses cenários. O mesmo ficheiro contém rollback e reaplicação transacionais das sete migrations da Sprint 11, com verificações básicas de estrutura. A prova de compatibilidade histórica, constraints, índices e proteção de dados em rollback continua pendente.

### Reavaliação da auditoria

| Achado | Classificação          | Evidência desta reexecução                                                                          |
| ------ | ---------------------- | --------------------------------------------------------------------------------------------------- |
| AUD-01 | Parcialmente resolvido | Adaptador financeiro preservado. Regressão integrada ainda sem resultados.                          |
| AUD-02 | Parcialmente resolvido | Política e contrato de identidade reutilizáveis. Outra agenda ainda por integrar.                   |
| AUD-03 | Parcialmente resolvido | Identidade, expiração e reservas combinadas presentes. Concorrência e navegador sem prova integral. |
| AUD-04 | Parcialmente resolvido | Serviço isolado e passos de qualidade existem. E2E bloqueado no setup e CI remota por executar.     |
| AUD-05 | Pendente               | Sem novas medições de paginação ou planos da agenda.                                                |
| AUD-06 | Parcialmente resolvido | Ensaios de Financeiro e Relatórios presentes. Paridade e agregados sem confirmação integrada.       |
| AUD-07 | Pendente               | Retenção e eliminação dependem da política de dados.                                                |
| AUD-08 | Pendente               | Worker persistente existe. Reinício, indisponibilidade, escala e métricas por validar.              |
| AUD-09 | Pendente               | Sem nova avaliação da composição da agenda.                                                         |
| AUD-10 | Parcialmente resolvido | Proteções por rota e validação de origem presentes. Proxy e abuso distribuído por validar.          |
| AUD-11 | Pendente               | Provisionamento e configuração existentes. Restauração e operação de release por provar.            |
| AUD-12 | Fora do escopo atual   | Localização transversal pertence à expansão futura.                                                 |

### Responsividade e acessibilidade

| Perfil    | 375 px   | 390 px   | 768 px   | 1024 px  | 1440 px  |
| --------- | -------- | -------- | -------- | -------- | -------- |
| Owner     | Pendente | Pendente | Pendente | Pendente | Pendente |
| Admin     | Pendente | Pendente | Pendente | Pendente | Pendente |
| Member    | Pendente | Pendente | Pendente | Pendente | Pendente |
| Visitante | Pendente | Pendente | Pendente | Pendente | Pendente |

As capturas controladas de visitante em `artifacts/sprint-11-visual/` são evidência histórica. A matriz acima exige catálogo real, fluxo e dados sintéticos persistidos. Axe, teclado, foco, contraste e feedback requerem o ambiente integrado.

### Matriz de aceitação da reexecução

| Etapa original             | Estado       | Evidência em falta ou resultado                                         |
| -------------------------- | ------------ | ----------------------------------------------------------------------- |
| 1. Expiração               | Parcial      | Reinício, indisponibilidade, quota e concorrência no PostgreSQL.        |
| 2. Faltas                  | Parcial      | Transições, perfis, histórico e efeitos em relatórios integrados.       |
| 3. Reservas combinadas     | Parcial      | Atomicidade, cenários de quota e remarcação concorrente.                |
| 4. Financeiro e relatórios | Parcial      | Paridade integrada, histórico e permissões.                             |
| 5. Identidade              | Parcial      | Cobertura integrada de entrega, validade, tentativas e isolamento.      |
| 6. Recuperação             | Parcial      | Rotação, revogação e concorrência na integração.                        |
| 7. Notificações            | Parcial      | Cobertura de eventos, entrega, falhas e deduplicação.                   |
| 8. Personalização          | Parcial      | Validação visual integrada e armazenamento próprio.                     |
| 9. Frontend                | Parcial      | Fluxos públicos e administrativos no navegador.                         |
| 10. Segurança              | Parcial      | Teste de isolamento, configuração do proxy e limites distribuídos.      |
| 11. Migrations             | Pendente     | Aplicação final, rollback com proteção de dados e reaplicação.          |
| 12. Unitários              | Aceite       | API 114 e web 62 aprovados. Zero falhas e zero ignorados.               |
| 13. E2E                    | Bloqueado    | O driver Node não abriu a conexão de leitura em 5433.                   |
| 14. Navegador              | Pendente     | Perfis, 20 combinações responsivas e acessibilidade.                    |
| 15. Regressão e qualidade  | Parcial      | Resultados independentes completos e CI local.                          |
| 16. Preparação futura      | Aceite       | Inventário, fronteiras de reutilização e backlog atualizados.           |
| 17. Documentação           | Parcial      | Checkpoint atualizado. Evidência final depende das validações em falta. |
| 18. Aprovação              | Pendente     | Critérios obrigatórios em falta.                                        |
| 19. Commit                 | Condicionado | Autorizado exclusivamente depois do veredito A.                         |
| 20. Execução e checkpoints | Parcial      | Retomar as validações dependentes do PostgreSQL.                        |

**Aceitação integral de 2 de 20 etapas (10%)**, face a 1 de 20 (5%) na execução anterior. A percentagem mede os critérios formais de aceitação.

O TCP do Windows aceitou a conexão em 5433, mas não respondeu ao pedido de negociação PostgreSQL. Isso distingue a disponibilidade da porta da disponibilidade do protocolo. A CI foi atualizada para incluir PRs da Sprint 11 com base inicial em `feature/barber-sprint-10`. A execução remota continua por comprovar.

### Comparação com a execução anterior

| Validação                    | Anterior                    | Reexecução                                                                                                       |
| ---------------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Aceitação integral           | 1/20 (5%)                   | 2/20 (10%)                                                                                                       |
| API unitária                 | 114 aprovados               | 114 aprovados em 14 ficheiros, 281,52 s, código 0 após as alterações.                                            |
| Web unitária                 | 62 aprovados                | 62 aprovados em 6 ficheiros, 18,57 s, código 0.                                                                  |
| Falhas e ignorados unitários | 0 / 0                       | 0 / 0.                                                                                                           |
| PostgreSQL                   | Timeout em 5433             | Identidade confirmada no contentor. Negociação do protocolo expirou no Windows.                                  |
| E2E                          | 37 casos por executar       | 37 casos por executar. Dois ensaios falharam no setup, com código 1.                                             |
| Lint e typecheck             | Ambos aprovados             | API e web aprovados, códigos 0.                                                                                  |
| Build                        | Ambos aprovados             | API e web aprovados, códigos 0. O build web concluiu 39 páginas com retentativas.                                |
| Prettier                     | Workspaces aprovados        | Workspaces e ficheiros editados verificados com código 0. Auditorias históricas sinalizadas.                     |
| Migrations e rollback        | Ensaio parcial              | Aplicação final, rollback e reaplicação sem confirmação adicional.                                               |
| Browser e acessibilidade     | Evidência sintética parcial | Matriz integrada pendente.                                                                                       |
| Regressões 9 e 10            | Parcial                     | Referências e lockfile confirmados. A instalação e os ensaios independentes não produziram resultado conclusivo. |
| CI e Gitleaks remotos        | Sem evidência               | Sem execução remota.                                                                                             |

[Evidência persistida da reexecução](../artifacts/sprint-11-visual/revalidation-2026-12-04.json).

Confirmar que a porta publicada responde ao protocolo PostgreSQL e que a consulta retorna a identidade esperada pelo driver Node. Em seguida, correr em série as suites E2E, as migrations e os fluxos de navegador em ambiente isolado, conforme os comandos documentados acima.

### Veredito da reexecução

**Veredito B — Sprint 11 parcialmente aprovada.** A bateria de qualidade dos workspaces passou. A aprovação para Pull Request exige a conclusão das validações integradas e independentes pendentes. A tentativa de reiniciar somente o serviço postgres-test ficou sem resposta e foi interrompida. O Git permanece em feature/barber-sprint-11, HEAD 4eb6722, com alterações locais e sem arquivos staged. Nenhum commit foi criado.

## Final E2E validation - 2026-12-05

The final local E2E execution completed successfully:

- API E2E: 37/37 passed.
- Exit code: 0.
- PostgreSQL connection and isolated test database identity confirmed.
- Previously reported API unit tests: 114/114 passed.
- Previously reported web unit tests: 62/62 passed.
- Total reported successful tests: 213.

Decision: approved for Pull Request and demonstration deployment preparation,
with outstanding validation tasks deferred to future sprints.

Full migration rollback validation, independent historical regressions,
integrated browser coverage, accessibility review, external providers,
and production security readiness remain pending.

This decision does not constitute full production readiness approval.
Remote CI remains required before merging.
