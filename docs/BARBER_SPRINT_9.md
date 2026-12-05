# Sprint 9 — Acompanhamento

Branch `feature/barber-sprint-9`, base `809ff4e` (PR #16). O commit `5149e64` da Sprint 8 é ancestral da base. Os requisitos da missão são a referência de aceitação usada neste acompanhamento.

| Achado | Evidência original no código                                                           | Prioridade | Impacto                                                    | Solução                                                                | Sprint                | Estado                                     | Teste associado                              |
| ------ | -------------------------------------------------------------------------------------- | ---------- | ---------------------------------------------------------- | ---------------------------------------------------------------------- | --------------------- | ------------------------------------------ | -------------------------------------------- |
| AUD-01 | `barber-payments.service.ts` e FK de marcação nos movimentos                           | P1         | Risco de duplicação e vínculo de receitas à agenda         | Contrato financeiro e fonte histórica única                            | 9                     | Implementado, em validação                 | Reconciliação, reembolso e consolidação      |
| AUD-02 | `organization-module.entity.ts` e `barber-access.guard.ts`                             | P1         | Extensão multiplica regras de integração                   | Compor capacidades tipadas sobre o contexto da organização             | 9–11                  | Pendente                                   | Contrato sintético de outra vertical         |
| AUD-03 | `barber-scheduling.service.ts` e autoria interna na migration de agenda                | P1         | Entrada pública exige política própria                     | Reusar motor e introduzir origem pública                               | 11                    | Pendente                                   | Reservas concorrentes, limite e autoria      |
| AUD-04 | Configuração de `ci.yml` e inicialização de `app.e2e-spec.ts`                          | P1         | E2E sem alvo CI compatível                                 | Alinhar Compose e CI e consultar identidade antes de iniciar Nest      | 9                     | Implementado, em validação                 | E2E e rejeição de alvo indevido              |
| AUD-05 | `barber-scheduling.service.ts`, lista sem paginação e consulta de permissões por linha | P2         | Custo em agendas extensas                                  | Limitar consultas de relatórios e medir SQL                            | 10                    | Pendente                                   | Paginação, autorização e perfil de consultas |
| AUD-06 | `barber-payment-totals.ts` e estado calculado também em SQL                            | P2         | Divergência de totais e moedas                             | Projetar valores em unidades mínimas e agrupar por moeda               | 9                     | Implementado, em validação                 | Paridade dos totais e moedas                 |
| AUD-07 | `organizations.service.ts`, FK em cascata e snapshots de contacto                      | P2         | Perda de histórico financeiro ou retenção excessiva de PII | Restringir eliminação com movimentos e definir retenção por finalidade | 9 e decisão posterior | Proteção Barber implementada, em validação | Eliminação com e sem movimentos              |
| AUD-08 | `barber-notification-worker.service.ts`, lease e processamento                         | P2         | Atrasos e observabilidade em várias réplicas               | Validar entrega simulada e acompanhar latência                         | 11                    | Pendente                                   | Claim concorrente e retry                    |
| AUD-09 | `barber-operations.tsx` detém vários fluxos                                            | P2         | Acoplamento de UI e terminologia                           | Área financeira e dashboard apropriados ao workspace                   | 9–10                  | Pendente                                   | Fluxo por papel, foco e larguras             |
| AUD-10 | Throttler global em `app.module.ts`                                                    | P2         | Exposição pública depende de limites de operação           | Política de limites por rota pública e contexto                        | 11                    | Pendente                                   | Limites, concorrência e tenant               |
| AUD-11 | Compose de banco e pipeline de CI                                                      | P2         | Release e recuperação operacional sem confirmação          | Validar migrações e documentar requisitos operacionais                 | 9–11                  | Pendente                                   | Migrações e recuperação em teste             |
| AUD-12 | `app/layout.tsx` declara inglês com interface Barber em português                      | P3         | Leitura assistiva e localização                            | Definir semântica de idioma nas áreas afetadas                         | 9–11                  | Pendente                                   | Inspeção de HTML e browser                   |

## Retenção

A migração de proteção troca a relação em cascata dos movimentos Barber por uma restrição de eliminação da organização. O endpoint devolve conflito quando o PostgreSQL recusa a operação. A desativação é a operação disponível para suspender o workspace, mantendo o histórico financeiro. A reversão da restrição é bloqueada pela migração. Qualquer estratégia futura de eliminação ou anonimização exige tratamento explícito do histórico e decisão de retenção.

## Financeiro empresarial

O módulo Nest `FinanceModule` depende de organização, autorização e PostgreSQL. As views `finance_movements` e `finance_reporting_zones` são a fronteira de leitura. `finance_entries` é o diário de lançamentos manuais, e `finance_categories` guarda categorias próprias da organização. O adaptador SQL lê pagamentos e reembolsos nas suas tabelas de origem. Marcações contribuem com o saldo pendente em separado. Não existe cópia dos movimentos Barber nem job de importação.

O valor líquido é recebido menos reembolsado. O resultado de caixa deduz ainda despesas pagas. Totais são agrupados por moeda e separados das pendências. EUR é a moeda operacional. Os períodos seguem o fuso empresarial quando configurado e Lisboa como fallback. Anular um movimento manual cria um lançamento vinculado e preserva o original. A anulação corrige o período efetivo original. Para corrigir dados, o operador pode registar um lançamento substituto. Os identificadores de pedido permitem repetição e detetam divergências de conteúdo.

### Endpoints e interface

- `GET /organizations/:slug/finance` devolve movimentos paginados e agrupamentos de totais.
- `GET /organizations/:slug/finance/export` exporta os filtros selecionados em CSV UTF-8, com limite de 5.000 registos e neutralização de fórmulas.
- `GET /organizations/:slug/finance/categories` lê as categorias disponíveis.
- `POST /organizations/:slug/finance/categories` acrescenta uma categoria.
- `POST /organizations/:slug/finance/entries` regista uma receita ou despesa.
- `POST /organizations/:slug/finance/entries/:id/void` anula um movimento manual.
- O workspace expõe a página Financeiro para Owner e Admin. O guard do backend aplica a autorização em todas as rotas do módulo. A autorização existente de Member continua nos pagamentos Barber.

```mermaid
flowchart LR
  UI[Workspace Financeiro] --> BFF[Proxy autenticado]
  BFF --> GUARD[Membership e papel Owner ou Admin]
  GUARD --> FIN[FinanceModule]
  FIN --> N[Diário empresarial]
  FIN --> V[Projeção SQL por organização]
  N --> V
  A[Agenda Barber] --> V
  P[Pagamentos e reembolsos Barber] --> V
```

As migrations são aditivas para as tabelas existentes. A alteração de retenção substitui a ação de eliminação da FK do movimento Barber. A migration do financeiro permite voltar atrás apenas com as tabelas novas vazias. O primeiro consumidor de outra vertical deve alimentar o contrato com identidade da organização, origem estável, módulo, data, estado, moeda e montante.

## Estado da validação

A identificação do contentor confirmou `127.0.0.1:5433` com o serviço `postgres-test`. Uma ligação com transações em modo de só leitura confirmou `saas_auth_test` e o papel `saas_test`. Os testes com migrations e TRUNCATE usaram esse alvo isolado.

A primeira execução E2E registou 33 casos aprovados e dois timeouts. O rerun focado teve três aprovações, incluindo os dois casos de timeout e o cenário alargado de pagamentos, reembolsos, reconciliação, idempotência, CSV e retenção financeira. O timeout configurado foi mantido. A execução integral em série terminou com 36 casos aprovados e zero falhas, incluindo o cenário multissetorial e a reaplicação das migrations. Os timeouts em execuções concorrentes chegaram a sobrepor um pedido à limpeza do caso seguinte. A suite passou a parar na primeira falha antes de avançar para outra limpeza. A validação em browser foi concluída em ambiente local com dados sintéticos.

A branch é feature/barber-sprint-9. A base Git é 809ff4e. Os quatro documentos originais continuam em docs/audits/.

### Verificações locais

| Verificação                      | API           | Frontend                       |
| -------------------------------- | ------------- | ------------------------------ |
| Lint                             | Aprovado      | Aprovado                       |
| Typecheck                        | Aprovado      | Aprovado                       |
| Unitários                        | 101 aprovados | 60 aprovados                   |
| Build                            | Aprovado      | Aprovado                       |
| Prettier global                  | Aprovado      | 53 avisos em ficheiros da base |
| Prettier nos ficheiros da Sprint | Aprovado      | Aprovado                       |

O valor global atual de 53 ficheiros difere dos 50 da auditoria histórica. O Git confirmou que nenhum dos 53 ficheiros tem alterações face a `809ff4e`. São candidatos a um ajuste de formatação dedicado, porque uma alteração transversal nesta Sprint dificultaria a revisão da funcionalidade. A diferença entre medições históricas não foi atribuída com segurança a uma causa específica. Na CI, a verificação de formatação ocorre depois dos E2E e do build.

Ficheiros assinalados no workspace web:

```text
src/app/api/customer/me/route.ts
src/app/api/developers/[publicId]/files/[fileId]/route.ts
src/app/api/developers/[publicId]/route.ts
src/app/api/organizations/[...path]/route.ts
src/app/customer/page.tsx
src/app/developers/[publicId]/page.tsx
src/app/globals.css
src/app/layout.tsx
src/app/login/page.tsx
src/app/page.tsx
src/app/register/page.tsx
src/app/workspace/[slug]/barber/page.tsx
src/app/workspace/[slug]/developer/certifications/page.tsx
src/app/workspace/[slug]/developer/cv/page.tsx
src/app/workspace/[slug]/developer/education/page.tsx
src/app/workspace/[slug]/developer/experiences/page.tsx
src/app/workspace/[slug]/developer/integrations/page.tsx
src/app/workspace/[slug]/developer/jobs/page.tsx
src/app/workspace/[slug]/developer/page.tsx
src/app/workspace/[slug]/developer/profile/page.tsx
src/app/workspace/[slug]/developer/profiles/[publicId]/page.tsx
src/app/workspace/[slug]/developer/projects/page.tsx
src/app/workspace/[slug]/developer/roadmap/page.tsx
src/app/workspace/[slug]/developer/search/page.tsx
src/app/workspace/[slug]/developer/skills/page.tsx
src/app/workspace/[slug]/modules/[key]/page.tsx
src/components/auth/auth-form.tsx
src/components/auth/auth-links.tsx
src/components/auth/reset-password-flow.tsx
src/components/auth/verify-email-flow.tsx
src/components/barber/barber-calendar.utils.spec.tsx
src/components/barber/barber-calendar.utils.ts
src/components/barber/barber-notifications.spec.ts
src/components/barber/barber-notifications.tsx
src/components/barber/barber-operations.tsx
src/components/barber/barber-payments.spec.tsx
src/components/barber/barber-payments.tsx
src/components/developer/developer-cv.tsx
src/components/developer/developer-dashboard-summary.tsx
src/components/developer/developer-integrations.tsx
src/components/developer/developer-jobs.tsx
src/components/developer/developer-profile-editor.tsx
src/components/developer/developer-record-editor.tsx
src/components/developer/developer-roadmaps.tsx
src/components/developer/developer-search.tsx
src/components/developer/developer-skills-editor.tsx
src/components/developer/organization-profile.tsx
src/components/developer/public-profile.tsx
src/components/shared/value-fields.tsx
src/lib/auth-api.ts
src/lib/value-format.spec.ts
src/lib/value-format.ts
next.config.ts
```

### Browser e acessibilidade

As capturas de Owner, Admin e Member no Edge foram guardadas em `artifacts/sprint-9-visual/`, às larguras de 375, 390, 768, 1024 e 1440 px. O perfil Owner registou um movimento sintético e a interface mostrou o valor obtido da API. O código de situação do endpoint foi 200 para Owner e Admin e 403 para Member. Nas dez combinações de Admin e Member, o foco por Tab ficou ativo e o axe-core não assinalou violações. O documento `browser-results.json` contém estes resultados. As métricas automatizadas do primeiro ensaio de Owner não foram persistidas após o teste ter excedido o tempo ao mudar de perfil. Foram revistas as capturas de Owner a 375 e 1440 px.

A validação usou os mesmos endereços de origem na API e no frontend. Foram usados perfis temporários e sessões emitidas pela API local. Esta validação de acessibilidade tem o âmbito das verificações registadas.

**SPRINT APROVADA PARA PULL REQUEST**

## Validação independente na missão de finalização

A referência `4dbffc0` foi exportada para um diretório temporário. Os resultados da nova execução e as evidências originais de browser estão relacionados no [relatório final](SAAS_SPRINTS_9_10_11_FINAL_VALIDATION.md).

## Evidência independente na missão definitiva da Sprint 11

O snapshot de `4dbffc0` foi extraído sem mudar a branch de trabalho. O lockfile coincidiu com o da instalação local. Lint, typecheck, Prettier e build da API e lint web passaram. A suíte unitária da API aprovou 101 casos em 11 ficheiros, sem falhas ou ignorados. A validação E2E independente com base descartável continua pendente. [Registo da missão](BARBER_SPRINT_11_FINAL_REPORT.md#checkpoint-da-missão-definitiva)

O typecheck web e os 60 testes unitários web passaram no mesmo snapshot. O Prettier web reportou 77 ficheiros com divergências de formatação. A referência histórica foi mantida.

O build web independente terminou com código 1 na resolução de `next/package.json` pelo Turbopack com dependências ligadas por junção. A repetição requer instalação própria dentro do snapshot.

## Regressão independente de 4 de dezembro de 2026

A referência histórica `4dbffc0` e o lockfile foram confirmados. O código histórico conserva as verificações de identidade e do DataSource antes de migrations e limpeza dos dados de teste. A regressão E2E independente continua condicionada à recuperação da ligação PostgreSQL em 5433. Os resultados integrados da branch atual são acompanhados no [relatório da Sprint 11](BARBER_SPRINT_11_FINAL_REPORT.md).
