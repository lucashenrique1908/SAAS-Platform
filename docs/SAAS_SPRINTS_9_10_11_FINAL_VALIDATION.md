# Validação final das Sprints 9, 10 e 11

## Estado inicial e âmbito

A cadeia Git foi confirmada em `809ff4e` → `4dbffc0` → `4eb6722`. A branch ativa `feature/barber-sprint-11` partiu de `4eb6722` com alterações locais já existentes. Os quatro documentos da auditoria e `artifacts/sprint-3-visual/` foram preservados.

## Diagnóstico do browser

O diagnóstico integrado confirmou que o carregamento HTTP independente via API e BFF devolvia 200 e que um pedido Node a Next incluía o catálogo publicado. O Edge apresentava «Agendamento indisponível», sem formulário. A condição de espera original procurava exclusivamente o título público e escondia o estado alternativo que o utilizador realmente via. O renderer também tratava falhas temporárias do catálogo como desativação da página.

A rota pública distingue agora 404 das falhas temporárias. Quando o catálogo fica temporariamente indisponível no SSR, o cliente tenta carregar novamente pelo proxy público e apresenta uma ação explícita de repetição se necessário. A gestão por token continua submetida aos endpoints protegidos e a desativação confirmada continua a apresentar o estado indisponível. O diagnóstico está em `artifacts/sprint-11-visual/catalog-load-diagnosis.json`.

## Formatação

O checkout Windows tinha `core.autocrlf=true`. O Git identificou LF nos blobs e 53 ficheiros web materializados com CRLF. A comparação directa com a mesma versão do Prettier passou para os blobs web de `5149e64` (75 ficheiros), `4dbffc0` (77) e `4eb6722` (80). Não surgiram divergências de estilo nos blobs. Após converter apenas os fins de linha desse conjunto, o script global de formatação do workspace web passou. A política LF foi declarada em `.gitattributes`, sem alterações de conteúdo a esses 53 ficheiros. A CI Linux trabalha com LF nos mesmos blobs.

## Cobertura acrescentada

Os números históricos dos relatórios individuais permanecem separados dos desta execução. Os novos ensaios incluem conflito no mesmo horário por outro telefone, rejeição de identificador alheio no payload de gestão e ausência de movimentos de pagamento provocados pelo agendamento público.

## Procedimento de integração e descrições dos PRs

| Sprint | Origem                     | Base inicial               | Referência                                             |
| ------ | -------------------------- | -------------------------- | ------------------------------------------------------ |
| 9      | `feature/barber-sprint-9`  | `develop`                  | `4dbffc0`                                              |
| 10     | `feature/barber-sprint-10` | `feature/barber-sprint-9`  | `4eb6722`                                              |
| 11     | `feature/barber-sprint-11` | `feature/barber-sprint-10` | HEAD de base `4eb6722`; alterações locais em validação |

Após uma publicação autorizada, integrar pela ordem 9 → 10 → 11, com merges que preservem a ancestralidade. Após cada merge, atualizar a base do PR seguinte para `develop` e inspecionar `git log` e `git diff` contra essa base antes da integração. O PR da Sprint 11 depende do commit local e da validação documentada neste relatório.

### Sprint 9 — Add organization-wide cash reporting and financial movements

Adds the enterprise Finance module, standalone income and expenses, categories, reversals, payment-method filters and CSV export. The source adapter reads Barber payments and refunds in place, keeping historical records and preventing double counting. Migration `1764700000000-CreateEnterpriseFinance` creates the shared ledger. Review tenant permissions, cash-result parity and historical payment provenance. Evidence is in `BARBER_SPRINT_9.md` and `artifacts/sprint-9-visual/`.

### Sprint 10 — Add organization reporting with Barber operational insights

Adds weekly and monthly reporting, comparison periods, service rankings and operational metrics. Reporting consumes the shared Finance contracts and uses an operational adapter for Barber metrics. No Sprint 10 migration. Review cash totals against Finance with equivalent period, module and currency filters. Evidence is in `BARBER_SPRINT_10.md` and `artifacts/sprint-10-visual/`. Operational metrics depend on available adapters.

### Sprint 11 — Add public booking and token-based appointment management

Adds configurable public booking, automatic or manual confirmation, catalogue and slots, per-phone quotas and token-based appointment management. A shared PublicBooking module delegates slot transactions to the Barber adapter and uses the existing notification infrastructure. Seven migrations starting at `1764800000000-CreatePublicBooking` persist publication settings, grouped appointments, expiry and no-show audit fields, verification and recovery state, social links and professional selection. The public flow requires verified contact details. Test providers capture deliveries in an explicitly enabled non-production environment. Review the browser lifecycle, tenant boundaries, concurrency, notification side effects and absence of financial movements. See `BARBER_SPRINT_11.md` and the evidence referenced here. Draft pending the remaining local approval gates.

```powershell
git push -u origin feature/barber-sprint-9
git push -u origin feature/barber-sprint-10
# Execute after Sprint 11 is locally approved and committed.
git push -u origin feature/barber-sprint-11
git fetch origin
git log --oneline origin/develop..origin/feature/barber-sprint-10
git diff --stat origin/develop...origin/feature/barber-sprint-10
git log --oneline origin/develop..origin/feature/barber-sprint-11
git diff --stat origin/develop...origin/feature/barber-sprint-11
```

Os comandos de comparação aplicam-se ao PR seguinte após a integração do seu predecessor. Os comandos de publicação foram preparados para utilização futura.

## Regressão, CI e critérios de aceitação

A CI declarada em `.github/workflows/ci.yml` usa Ubuntu, Node 24, `npm ci` e PostgreSQL 17 com serviço na porta 5433 e health check por `pg_isready`. Os jobs incluem lint, typecheck, unitários, E2E, build, Prettier, auditoria de dependências e Gitleaks. A configuração combina com o preflight e com a identidade esperada pelo DataSource efetivo da suite. A execução remota aguarda publicação autorizada.

| Perfil    | Configuração pública esperada          | 375      | 390      | 768      | 1024     | 1440     |
| --------- | -------------------------------------- | -------- | -------- | -------- | -------- | -------- |
| Owner     | Gerir e publicar                       | Pendente | Pendente | Pendente | Pendente | Pendente |
| Admin     | Gerir e publicar                       | Pendente | Pendente | Pendente | Pendente | Pendente |
| Member    | Acesso administrativo recusado         | Pendente | Pendente | Pendente | Pendente | Pendente |
| Visitante | Catálogo e gestão autorizada por token | Pendente | Pendente | Pendente | Pendente | Pendente |

As quinze capturas de cada Sprint 9 e 10 permanecem nos diretórios `artifacts/sprint-9-visual/` e `artifacts/sprint-10-visual/`. A evidência inicial da Sprint 11 documenta o estado exibido pelo Edge. No primeiro ensaio Chrome com a correção, o browser exibiu o estado temporário depois de duas tentativas pelo proxy. O ciclo público completo, a acessibilidade e as capturas das 20 combinações são critérios independentes de aprovação.

## Achados da auditoria

A classificação descreve as capacidades implementadas e a evidência de aceitação disponível. Os quatro relatórios originais mantêm a classificação e fundamentação da auditoria inicial.

| Achado | Estado                 | Evidência                                                                                                                                                     |
| ------ | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AUD-01 | Resolvido              | `FinanceModule`, diário empresarial e leitura de pagamentos e reembolsos Barber por proveniência.                                                             |
| AUD-02 | Parcialmente resolvido | Contratos de Finance, Reporting e PublicBooking com adaptadores Barber. Catálogo e permissões continuam tipados no Core.                                      |
| AUD-03 | Parcialmente resolvido | Motor Barber integrado com catálogo, quota e gestão por token. A aceitação integral pelo browser continua pendente.                                           |
| AUD-04 | Parcialmente resolvido | Preflight e identidade SQL do DataSource, workflow revisto e Prettier local com LF. CI remota aguarda publicação autorizada.                                  |
| AUD-05 | Parcialmente resolvido | Agregações e planos de consulta de Reporting. A listagem operacional legada aguarda otimização.                                                               |
| AUD-06 | Parcialmente resolvido | Finance e Reporting partilham a fórmula de caixa com agregação por moeda. Restam projeções de estado legadas Barber.                                          |
| AUD-07 | Parcialmente resolvido | Chaves estrangeiras protegem histórico financeiro. Retenção e anonimização completas exigem decisão operacional.                                              |
| AUD-08 | Parcialmente resolvido | PublicBooking usa a fila de notificações existente. Monitorização e operação em várias réplicas aguardam ensaios.                                             |
| AUD-09 | Parcialmente resolvido | Áreas próprias para Finance, Reporting e publicação. Revisão global da interface adiada.                                                                      |
| AUD-10 | Parcialmente resolvido | Validação de origem pelo BFF, limites de pedidos e quota no PostgreSQL. Coordenação distribuída e política de logs aguardam implantação.                      |
| AUD-11 | Parcialmente resolvido | Migrations Finance e PublicBooking exercitadas na validação anterior em PostgreSQL isolado. Backups e restauro operacional ficam para preparação de produção. |
| AUD-12 | Parcialmente resolvido | Novas áreas usam pt-PT. Localização global adiada.                                                                                                            |

## Alterações desta execução e segurança dos dados

- `apps/web/src/app/agendar/[slug]/[module]/page.tsx` deteta a diferença entre HTTP 404 e falha temporária ao carregar o catálogo.
- `apps/web/src/components/public-booking/public-booking-form.tsx` repete uma leitura temporariamente falhada pelo BFF e oferece nova tentativa explícita.
- `apps/api/test/app.e2e-spec.ts` reforça a regressão de conflito de horário, validação do payload de gestão e ausência de recebimento financeiro.
- `.gitattributes` define LF para novos checkouts. A comparação de conteúdo do Git confirmou que os 53 ficheiros web normalizados mantêm os mesmos blobs.
- Os relatórios das Sprints e o consolidado apontam para as evidências novas. A auditoria original e os artefactos da Sprint 3 estão preservados.

A suite E2E compara as opções do DataSource Nest efetivo com `127.0.0.1:5433`, base `saas_auth_test` e role `saas_test`. Confirma a base e a role em SQL na ligação efetiva antes de aplicar migrations e limpar fixtures. A configuração para parar na primeira falha impede que o caso seguinte limpe fixtures depois de um timeout. A API e o browser trabalharam com dados sintéticos e o ambiente de validação desativou entregas reais. A suite usa fornecedores simulados para email.

A Sprint 9 introduz `1764700000000-CreateEnterpriseFinance`. A Sprint 10 reutiliza essa estrutura. A Sprint 11 introduz `1764800000000-CreatePublicBooking`. A suite anterior confirmou aplicação, rollback permitido em vazio e reaplicação. O rollback destrutivo de marcações públicas e do histórico protegido é recusado por design. Os testes novos e as reexecuções independentes precisam do resultado integral para uma confirmação nesta execução.

## Pendências e riscos remanescentes

- **Aceitação atual.** Completar o fluxo público e a confirmação dos estados internos no browser, os 20 cruzamentos de perfil e largura, axe e evidências visuais. Distinguir resultados de regressão medidos dos resultados históricos.
- **Dívida técnica operacional.** Planos de carga, limites distribuídos, retenção e anonimização, observabilidade e localização global. AUD-05, AUD-07, AUD-08, AUD-10, AUD-11 e AUD-12 discriminam as lacunas.
- **Developer.** Revisão funcional posterior à missão atual.
- **Outras verticais.** Integrar Hairdresser e apenas os dados administrativos autorizados de Dentist quando aprovados. O desenho preserva a separação de dados clínicos.
- **Sprint de integração geral.** Validar contratos de integração após os PRs sequenciais.
- **Preparação para produção.** Executar CI remota, ensaios de carga e recuperação, validar logs e configuração de implantação e confirmar a operação das notificações.

## Resultados reproduzidos

| Referência             | API unitários           | Frontend                | E2E                     | Restantes verificações                                                                                                                                                      |
| ---------------------- | ----------------------- | ----------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `4dbffc0`              | 101 aprovados           | 60 aprovados            | Baseline anterior de 36 | Lint, typecheck e Prettier passaram. O Turbopack rejeitou o junction externo. O build independente passou com as mesmas dependências copiadas para o diretório do snapshot. |
| `4eb6722`              | Pendente nesta execução | Pendente nesta execução | Baseline anterior de 36 | Prettier global com LF passou.                                                                                                                                              |
| Working tree Sprint 11 | 104 aprovados, 1 falha  | 62 aprovados            | Baseline anterior de 37 | Build web e Prettier web passaram após a correção. Lint e typecheck API passaram.                                                                                           |

O unitário `AppController` excedeu o limite de 10 s do hook `beforeEach`, durante a compilação do módulo Nest. O ensaio Chrome instrumentado também abortou durante a preparação, após o Nest concluir a inicialização. A falha de catálogo em condições normais de browser ainda precisa de evidência conclusiva no BFF. Estas observações são específicas da execução local.

A execução histórica completa da Sprint 11 aprovou 105 testes da API, 37 E2E e 62 do frontend. Esses resultados antecedem as correções desta missão e servem de referência para a reexecução.

## Rastreabilidade de aceitação

| Verificação                      | Evidência funcional existente                                                                                                                                                | Lacuna desta missão                                                                                       |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Financeiro e integridade         | Suite de pagamentos, reembolsos, reversões, caixa e CSV em Sprint 9. Origem Barber mantida no histórico.                                                                     | Reexecução E2E e confirmação de impacto financeiro do agendamento público com as novas asserções.         |
| Relatórios e paridade            | Testes de cálculo financeiro partilhado e adaptador operacional. Evidência visual histórica em cinco larguras.                                                               | Reexecução independente da referência e da regressão integrada.                                           |
| Publicação, quota e concorrência | Caso E2E cobre publicação, telefone normalizado, duas aceitações concorrentes, uma rejeição, repetição idempotente, datas distintas e cancelamento.                          | Aprovação nesta execução e execução de concorrência no mesmo horário em duas transações distintas.        |
| Tokens e permissões              | Casos para token inválido, expirado e revogado, fronteiras de tenant, validação de origem e acesso do visitante.                                                             | Matriz integrada dos perfis no browser e confirmação dos casos administrativos após uma marcação pública. |
| Notificações                     | Infraestrutura existente com o trabalhador desativado na execução de browser e fornecedores simulados no E2E. Suite contempla eventos públicos e supressão de email ausente. | Nova execução E2E e confirmação de lembretes e deduplicação no fluxo de aceitação.                        |
| Migrações e isolamento           | Validação histórica em PostgreSQL 17 isolado e rollback transacional vazio. Guardas da suite verificam configuração e identidade efetiva.                                    | Nova reexecução independente das migrations em bases frescas.                                             |

## Estado de aceitação

A Sprint 8 está em `develop` no merge `809ff4e`. As Sprints 9 e 10 mantêm as referências locais anteriores e as suas aprovações históricas. A Sprint 11 permanece em revisão local no working tree de `feature/barber-sprint-11`, com HEAD em `4eb6722`. Os critérios de commit dependem da regressão, do ciclo público real no browser e da matriz visual. As referências remotas ficaram fora desta execução.

A primeira reexecução E2E da Sprint 11 saiu com código 1. O `beforeAll` atingiu 180 segundos e o Vitest marcou os 37 casos como ignorados por falha da preparação. Uma consulta de leitura posterior ao alvo isolado também atingiu o timeout. As leituras do estado do Docker ficaram bloqueadas por vários minutos e foram terminadas no passo de inspeção. O plano de bases descartáveis não chegou a parar o serviço de testes ou a criar containers. Estes ensaios não confirmaram aplicação, rollback ou reaplicação das migrations nesta execução. A compilação e a verificação de formatação da API passaram. O teste unitário de `AppController` voltou a atingir o timeout de 10 segundos mesmo isolado num worker. O mesmo caso passou num ensaio de diagnóstico com limite de 45 segundos, sem alteração ao teste ou à configuração do repositório.

O ensaio em Chrome tem evidência em `artifacts/sprint-11-visual/chromium-catalog-retry.json`. A página distinguiu a recuperação temporária e emitiu duas leituras do catálogo. O início de sessão instrumentado de seguimento excedeu o tempo limite antes de recolher os estados HTTP que permitiriam localizar a falha no proxy. Os resultados da matriz visual e do fluxo integrado continuam pendentes.

As quatro peças da auditoria e os artefactos de Sprints anteriores foram preservados. Os testes de whitespace do diff e da área preparada passaram. A CI remota, a publicação, os PRs, a integração e o deploy ficam para execução autorizada posterior.

## Ensaio controlado da recuperação do catálogo

O PowerShell 5.1 usava `us-ascii` no pipe para o Node. A verificação direta mostrou que `público` chegava como `p?blico`, afetando seletores de texto em português. O ensaio corrigido configurou `$OutputEncoding = [Text.UTF8Encoding]::new($false)`.

O Chrome carregou a rota Next real com um servidor HTTP sintético a devolver `503`, `503` e `200`. O estado temporário surgiu, o botão «Tentar novamente» iniciou o terceiro pedido e o formulário abriu, sem overflow a 390 px. Este ensaio prova a recuperação entre a rota, o proxy e o browser. A reserva, a gestão por token e a autorização dos perfis continuam dependentes da aplicação integrada com PostgreSQL.

Evidências em `artifacts/sprint-11-visual/catalog-retry-controlled-utf8.json` e `artifacts/sprint-11-visual/catalog-retry-controlled-utf8-390.png`.

## Evidência da missão atual

A tabela do [relatório final da Sprint 11](BARBER_SPRINT_11_FINAL_REPORT.md#8-testes) distingue as verificações desta execução das evidências históricas. A aprovação anterior de 37 testes E2E não abrange as alterações desta missão.

## Missão definitiva da Sprint 11

A validação da missão definitiva é registada após o baseline do proprietário e é distinta das verificações históricas. [Checkpoint e evidências](BARBER_SPRINT_11_FINAL_REPORT.md#checkpoint-da-missão-definitiva)

## Verificação de 4 de dezembro de 2026

Na reexecução, o serviço `postgres-test` apresentou a base e o utilizador esperados pelo socket interno, publicação em `127.0.0.1:5433` e porta TCP alcançável. O rastreio E2E parou na abertura da ligação PostgreSQL pelo cliente Node, antes de inicializar Nest ou aplicar migrations. A porta aberta confirma apenas o transporte TCP. O catálogo sintético anterior continua a ser evidência do tratamento de erros local. O estado atual das execuções consta do [relatório final](BARBER_SPRINT_11_FINAL_REPORT.md).
