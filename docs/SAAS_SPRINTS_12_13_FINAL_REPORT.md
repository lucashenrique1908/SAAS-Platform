# Sprints 12 e 13 — estado da implementação

## Checkpoint atual

| Sprint | Branch                           | Commit e estado                                                                                                                                      |
| ------ | -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| 12     | `feature/developer-sprint-12`    | `1543e56`, aprovada para revisão de PR após a validação técnica.                                                                                     |
| 13     | `feature/architecture-sprint-13` | A, aprovada para revisão de PR. O commit `refactor(core): decouple shared capabilities and contextual workspace architecture` descende de `1543e56`. |

A Sprint 12 passou lint, typecheck e build na API e na web. Passaram 114 unitários da API, 62 da web e 43 E2E no PostgreSQL isolado. O build web gerou 43 páginas. A revisão visual em navegador ficou pendente. A partilha de CVs com empregadores é feita pela candidatura, e os PDFs do portal são carregados pela equipa.

O código da Sprint 13 introduz seis migrations incrementais, fontes operacionais de Barber e Developer, agenda de reuniões e entrevistas, vínculos de contactos, caixa interna de notificações e administração de capacidades. As verificações focadas confirmaram as regras de sobreposição e a compatibilidade das reservas públicas após repor a quota diária por contacto em toda a organização. A regressão completa aprovou 43 E2E no PostgreSQL isolado. Passaram 114 unitários da API, 62 da web, lint, typecheck e build. O build web gerou 47 páginas. O Chrome verificou as quatro páginas novas a 360 e 1280 px e a atualização do menu visível ao trocar de workspace. A arquitetura, endpoints, decisões e fronteiras estão no [checkpoint da Sprint 13](SAAS_ARCHITECTURE_SPRINT_13.md).

### Cobertura da continuação

As oito frentes da Sprint 12 e as doze prioridades da Sprint 13 receberam código funcional ou, para a preparação da Sprint 14, adaptadores e contratos exercitados pelos módulos existentes. A matriz mede frentes atendidas e mantém os limites de cada implementação. O registo de cobertura por frente é 8/8 na Sprint 12 e 12/12 na Sprint 13. Os resultados da regressão são registados separadamente.

## Base e ordem de integração

As duas branches previstas já existiam no merge `8743fb6` de `develop`. Esse merge contém as Sprints 9, 10 e 11. A branch de trabalho é `feature/developer-sprint-12`. Os artefactos locais preexistentes das Sprints 3 e 11 foram preservados.

A Sprint 13 depende do checkpoint aprovado da Sprint 12. A arquitetura pretendida mantém autenticação, organizações e permissões no Core, capacidades genéricas em módulos independentes e regras específicas nas verticais. A validação deve demonstrar a utilização das capacidades através de pelo menos dois contextos com políticas diferentes.

## Decisões de negócio

| Decisão                                                 | Estado                                                                                                                                                                                      |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Carreira, freelance, equipas e aprendizagem          | Fluxos persistidos nas quatro áreas, com regressão da Sprint 12 aprovada.                                                                                                                   |
| 2. Workspaces pessoais e empresariais                   | Tipo persistido, escolha no onboarding e indicadores Developer contextualizados.                                                                                                            |
| 3. Gestão de carreira e máximo de três CVs              | CVs editáveis, limite global com controlo de concorrência e partilha na candidatura.                                                                                                        |
| 4. Freelance sem controlo de horas                      | Projetos, clientes, tarefas, entregas, propostas, orçamentos, contratos e Finance centralizado.                                                                                             |
| 5. Equipas                                              | Equipas empresariais, atribuições, sprints, releases, comentários, menções e progresso.                                                                                                     |
| 6. Roadmaps, planeamento, questionários e recomendações | Planos e histórico persistidos, testes corrigidos no backend e sugestões determinísticas configuráveis. A integração IA pertence à Sprint 15.                                               |
| 7. Privacidade e visibilidade personalizável            | Perfil privado por padrão, ligação revogável e publicação opcional. CV partilhado explicitamente na candidatura.                                                                            |
| 8. Pesquisa, vagas, candidaturas e mensagens            | Pesquisa de perfis públicos, vagas, registo e submissão de candidaturas, mensagens e convites com escopo de acesso.                                                                         |
| 9. Processo seletivo                                    | Etapas, entrevistas, avaliações e notas privadas, recomendações explicáveis e configuráveis.                                                                                                |
| 10. Portal do cliente                                   | Entregas partilhadas, aprovações, pedidos de alteração, mensagens, PDFs autorizados e valores selecionados.                                                                                 |
| 11. Capacidades genéricas compartilhadas                | Agenda, reservas, contactos, Finance, relatórios, notificações, projetos e arquivos têm código partilhado. A cobertura dos estados operacionais ainda é parcial.                            |
| 12. Ativação automática e desativação                   | As capacidades compatíveis estão ativas por padrão. O Owner pode mudar estados operacionais de contactos, agenda, notificações internas, Finance, relatórios, projetos e reservas públicas. |
| 13. Dados gerais com permissões configuráveis           | A autorização central inclui o grant de consulta de contactos e os estados no backend. As restantes capacidades mantêm as permissões por recurso existentes.                                |
| 14. Exclusão elegível, bloqueio e somente leitura       | Contactos suportam os três modos e reativação. A eliminação confirmada afeta apenas vínculos elegíveis.                                                                                     |
| 15. Menu híbrido, dinâmico e personalizável             | Pendente na Sprint 13.                                                                                                                                                                      |

O [checkpoint da Sprint 12](DEVELOPER_SPRINT_12.md) descreve as migrations, endpoints, páginas, permissões e critérios em aberto. As integrações reais pertencem à Sprint 15. As verticais Hairdresser e Dentist dependem da consolidação das capacidades da Sprint 13.

O [mapa arquitetural](SAAS_ARCHITECTURE_SPRINT_13.md) regista as dependências atuais e as fronteiras propostas. O [inventário de integrações](SAAS_EXTERNAL_INTEGRATIONS_BACKLOG.md) e o [roadmap](SAAS_FUTURE_SPRINTS_BACKLOG.md) descrevem as sprints futuras.

## Vereditos do checkpoint anterior

- **Sprint 12 — C, não aprovada.** A expansão entregue cobre tipos de workspace, privacidade e personalização de perfil, CVs e acompanhamento manual de candidaturas. Freelance, equipas, portal do cliente, candidaturas internas e recrutamento ainda têm requisitos essenciais em aberto.
- **Sprint 13 — C, não aprovada.** O mapa de contratos e dependências foi preparado. O fast-forward e a implementação aguardam a aprovação da Sprint 12.

As branches locais permanecem no HEAD comum `8743fb6` e nenhum commit foi criado. A implementação atual permanece como alterações locais em `feature/developer-sprint-12`.

O checkpoint inicial registou 114 unitários da API e 62 da web aprovados. A última execução E2E registou 39 aprovados e as cinco migrations no PostgreSQL isolado. O build web terminou com código 0. O checkpoint individual contém a evidência e as limitações.

## Vereditos da continuação anterior

**Sprint 12 — B, parcialmente concluída.** A continuação acrescentou as operações de freelance, clientes, tarefas, equipas, histórico, portal de acompanhamento, Finance por projeto e progressão de candidaturas externas. Três das doze secções funcionais da continuação estão implementadas (25%). O [checkpoint da Sprint 12](DEVELOPER_SPRINT_12.md) mapeia as secções e os limites.

**Sprint 13 — C, não aprovada.** Foram implementados 0 dos 12 grupos de desacoplamento e interface das secções 22 a 33. A branch permanece no mesmo commit de `develop`, sem extrações ou remoções de dependências.

O trabalho permanece local em `feature/developer-sprint-12` sobre `8743fb6`. A abertura dos PRs depende da conclusão dos requisitos essenciais e dos commits locais separados.

## Descrições de PR em inglês

### feat(developer): complete career, freelance and recruitment workspace

Base `develop`, compare `feature/developer-sprint-12`.

**Summary and features.** Expands the Developer workspace with CV management, freelance projects, commercial documents, project teams, tasks and releases. Adds partial payments, an external client portal, recruitment and private study plans and quizzes.

**Architecture and database.** Reuses organizations, module guards, the BFF, career profiles and the Finance ledger. Incremental PostgreSQL migrations add private project data, settlement links, opt-in portal sharing, recruitment history and study records.

**Security.** Profile and file access follow persisted visibility. The client portal uses scoped, expiring links. Recruitment separates applicant-visible information from private reviews. Financial settlements are atomic and idempotent.

**Compatibility.** Existing profiles, memberships, Barber operations and Finance records retain their identifiers. The production web build generated 43 pages.

**Testing and known limitations.** API and web lint, typecheck and builds passed. 114 API unit tests, 62 web unit tests, and all 43 E2E tests passed against the isolated PostgreSQL database. The production web build generated 43 routes. Visual browser review remains pending. The portal presents team-published PDFs and CV sharing is scoped to applications.

**Follow-up work.** Sprint 15 handles external AI, repository providers, file storage and messaging integrations.

### refactor(core): decouple shared capabilities and contextual workspace architecture

Initial base `feature/developer-sprint-12`, compare `feature/architecture-sprint-13`.

**Summary and features.** Adds reusable scheduling, public booking adapters, cross-module contact links, operational reporting, workspace notifications, project collaboration, and private storage. Gives workspace owners a contextual capability catalog and navigation settings.

**Architecture and database.** Registers Barber and Developer sources for shared reporting, preserves the Finance ledger, and moves scheduling, project, file-storage, and notification delivery logic behind shared contracts. Migrations 176567 through 176572 add reservations, booking projections, capability settings, contact links, meetings, and notification preferences and history.

**Security and authorization.** Keeps tenant and resource checks on the server. Owners can grant shared contact access, set capability modes, and explicitly remove eligible contact links. Project mentions go to authorized recipients on the workspace and contain no comment text.

**Compatibility.** Preserves historical Barber appointments, cross-module telephone limits, existing Developer routes, stored file paths, and ledger identifiers. Developer interviews and meetings use a different resource policy.

**Testing and known limitations.** All 43 E2E tests passed on isolated PostgreSQL. API and web lint, type checks, and builds passed, along with 114 API and 62 web unit tests. Browser checks covered the four new pages at 360 and 1280 pixels and the contextual workspace switch. The operational configuration covers the general capabilities listed in the Sprint 13 report.

**Follow-up work.** Sprint 14 adds Hairdresser and Dentist adapters and isolates clinical data. Sprint 15 connects external storage, messaging, AI and payment providers.
