# Barber — Sprint 6

## Objetivo

Reforçar a integridade do agendamento, a retenção do histórico, a validação dos filtros e o isolamento por organização. Melhorar também o calendário, a responsividade e o feedback acessível do módulo Barber.

## Alterações

### BARBER-13 — Intervalos de agendamento

- A API centraliza a validação de início em grelha de 15 minutos, usando a hora civil da organização.
- A disponibilidade alinha o primeiro slot ao próximo quarto de hora quando o período de trabalho começa fora da grelha.
- A conversão local continua a rejeitar horas inexistentes ou ambíguas nas transições de DST de `Europe/Lisbon`.
- Criação e edição/reagendamento validam a grelha, o expediente e os bloqueios no backend.

### BARBER-14 — Conflitos do mesmo cliente

- A disponibilidade e a gravação verificam sobreposição por cliente, organização e duração real, além do conflito por profissional.
- Criação e reagendamento ficam sob o lock advisory transacional já usado pelo calendário; estados `PENDING` e `CONFIRMED` bloqueiam a agenda.
- Os testes E2E cobrem sobreposição, adjacência, cancelamento, tenants diferentes e pedidos simultâneos.

### BARBER-15 — Alterações aos horários

- A substituição de horários é serializada com as restantes escritas do calendário.
- Marcações futuras ativas são reavaliadas contra horários gerais e individuais e indisponibilidades; conflitos devolvem `409` com identificadores, cliente e período, sem alterar os horários existentes.
- Marcações canceladas e concluídas não bloqueiam a alteração.

### BARBER-16 — Filtros

- DTOs validam os filtros de marcações, exceções, disponibilidade e consulta de horários: datas, UUIDs e estados.
- Intervalos com início igual ou posterior ao fim são recusados com `400`; todas as consultas mantêm o escopo de organização e as restrições de Member.
- Não existem filtros de paginação ou ordenação nestes endpoints.

### BARBER-17 — Retenção histórica

- A migration `1763900000000-PreserveBarberAppointmentHistory` torna as referências operacionais a profissional, cliente e serviço anuláveis e troca `ON DELETE CASCADE` por `ON DELETE SET NULL` apenas nessas colunas.
- Snapshots de cliente, profissional, serviço, preço, duração, data/hora e estado ficam na marcação.
- O rollback recusa-se a restaurar referências obrigatórias enquanto houver marcações destacadas, evitando apagar ou corromper histórico.

### BARBER-18 — Segurança e isolamento

- Leituras de horários, disponibilidade e exceções respeitam profissionais diretamente associados ou atribuídos aos Members.
- Consultas por ID continuam limitadas à organização e às permissões do utilizador; as escritas mantêm as verificações existentes.
- Os E2E adicionam cobertura para escopo de agenda/dashboard, IDs, filtros, escrita e isolamento entre organizações.

### BARBER-19 a BARBER-21 — Calendário, responsividade e acessibilidade

- O calendário apresenta estados com etiquetas e estilos distintos, navegação para dia anterior/seguinte, filtros, estados vazios, carregamento e erro.
- A interface mantém a listagem em cartões e grelhas responsivas, aplica foco visível, nomes acessíveis nos controlos e feedback com regiões `status`/`alert`.
- A seleção de cliente alimenta a disponibilidade filtrada; as ações de escrita ficam desativadas enquanto há uma operação em curso.
- Testes de browser, inspeção visual nas larguras pedidas e auditoria automática de acessibilidade não estão configurados na suite disponível e não são declarados como executados.

## Ficheiros principais

- API: `apps/api/src/barber/barber-scheduling.service.ts`, `barber-time.utils.ts`, `barber.dto.ts`, `barber.controller.ts`, `barber.entities.ts` e `barber.service.ts`.
- Base de dados: `apps/api/src/database/migrations/1763900000000-PreserveBarberAppointmentHistory.ts`.
- Testes: `apps/api/src/barber/barber-time.utils.spec.ts`, `apps/api/test/app.e2e-spec.ts` e `apps/web/src/components/barber/barber-calendar.utils.spec.tsx`.
- Interface: `apps/web/src/components/barber/barber-operations.tsx` e `barber-calendar.utils.ts`.

## Regras e decisões técnicas

- Fuso horário organizacional, por omissão `Europe/Lisbon`; horas civis inexistentes ou ambíguas durante DST são rejeitadas.
- Intervalos de marcação são semiabertos. Marcações adjacentes são permitidas.
- O lock advisory transacional por organização serializa as operações concorrentes de agenda.
- Cancelamentos e conclusões não bloqueiam horários. Exclusão de registos operacionais preserva snapshots e chaves de marcação.
- Não foram adicionadas dependências.

## Base de dados

- Foi adicionada uma migration para retenção histórica, com `up` e `down` protegidos.
- A suite E2E faz bootstrap das migrations e testa o rollback/avanço dentro de transação.
- A ligação E2E foi identificada através de consulta read-only a `current_database()` e `inet_server_port()`: `saas_auth_test`, porta PostgreSQL 5432 no serviço mapeado para `127.0.0.1:5433`.
- Não foram executadas migrations em bases de desenvolvimento ou produção.

## Validações

Resultados registados durante a implementação:

- API unitária: **89 testes passaram em 9 ficheiros**.
- Frontend: **33 testes passaram em 2 ficheiros**.
- Typecheck API e frontend: **passou**.
- Lint API e frontend: **passou**. O aviso de comparador no teste concorrente foi corrigido e a API lint voltou a passar.
- Build API: **passou**.
- E2E API completo: **30 testes passaram em 1 ficheiro**; inclui concorrência, permissões, filtros, horários, snapshots e rollback da migration.
- Build frontend: **passou**.
- `git diff --check`: **passou**.
- Prettier nos ficheiros alterados nesta Sprint: **passou**.
- `format:check` global do frontend: **falhou** por avisos preexistentes em cerca de 50 ficheiros, incluindo o route Barber não alterado e ficheiros dos módulos Developer e Shared.

## Estado das tarefas

| Código    | Estado                 | Evidência                                                                          |
| --------- | ---------------------- | ---------------------------------------------------------------------------------- |
| BARBER-13 | CONCLUÍDA              | Testes de grelha/DST e E2E de criação/edição                                       |
| BARBER-14 | CONCLUÍDA              | E2E de sobreposição, adjacência, cancelamento, tenant e concorrência               |
| BARBER-15 | CONCLUÍDA              | E2E de alterações com marcações futuras e estados terminais                        |
| BARBER-16 | CONCLUÍDA              | E2E de datas, UUIDs, estados e intervalos                                          |
| BARBER-17 | CONCLUÍDA              | E2E de snapshots e rollback/avanço da migration                                    |
| BARBER-18 | CONCLUÍDA              | E2E de Owner/Admin/Member, ID, dashboard e tenant                                  |
| BARBER-19 | PARCIALMENTE CONCLUÍDA | Interface e utilitários cobertos; sem testes visuais de browser                    |
| BARBER-20 | PARCIALMENTE CONCLUÍDA | Classes responsivas revistas; larguras 375–1440 px sem validação visual            |
| BARBER-21 | PARCIALMENTE CONCLUÍDA | Labels, foco e anúncios implementados; teclado/auditoria automática não executados |
| BARBER-22 | PARCIALMENTE CONCLUÍDA | API/web testados e compilados; validação visual e a11y em browser indisponível     |

## Limitações conhecidas

- A validação visual em browser e a auditoria automatizada WCAG não foram executadas porque não existe um fluxo de browser/a11y configurado nos scripts do módulo.
- O check global de formatação frontend continua vermelho por ficheiros preexistentes fora das alterações desta Sprint; os ficheiros alterados nesta Sprint passaram no check direcionado.
- A primeira execução E2E foi concorrente com outras verificações e excedeu os timeouts; a repetição serial completa passou sem falhas.

## Reavaliação final — 26/11/2026

Esta reavaliação foi feita sobre as alterações locais existentes, sem executar commit, push, merge ou migrations fora dos testes. A pasta artifacts/ foi preservada.

### Estado atualizado

| Código    | Estado                 | Evidência desta reavaliação                                                                                                                            |
| --------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| BARBER-13 | CONCLUÍDA              | Implementação existente preservada; API lint, typecheck e 89 testes unitários passaram. E2E não repetido.                                              |
| BARBER-14 | CONCLUÍDA              | Implementação existente preservada; API lint, typecheck e 89 testes unitários passaram. E2E não repetido.                                              |
| BARBER-15 | CONCLUÍDA              | Implementação existente preservada; API lint, typecheck e 89 testes unitários passaram. E2E/migration não repetidos nesta reavaliação.                 |
| BARBER-16 | CONCLUÍDA              | Implementação existente preservada; API lint, typecheck e 89 testes unitários passaram. E2E não repetido.                                              |
| BARBER-17 | CONCLUÍDA              | Migration existente preservada; não foi executada nesta reavaliação. E2E não repetido.                                                                 |
| BARBER-18 | CONCLUÍDA              | Implementação existente preservada; API lint, typecheck e 89 testes unitários passaram. E2E não repetido.                                              |
| BARBER-19 | PARCIALMENTE CONCLUÍDA | Revisão estática do componente e testes unitários do frontend passaram; browser, fluxos CRUD e atualização visual não foram validados.                 |
| BARBER-20 | PARCIALMENTE CONCLUÍDA | Revisão estática das classes responsivas; nenhuma largura foi inspecionada visualmente.                                                                |
| BARBER-21 | PARCIALMENTE CONCLUÍDA | Revisão estática de nomes acessíveis, estados status/alert e foco visível; navegação por teclado e auditoria não executadas.                           |
| BARBER-22 | PARCIALMENTE CONCLUÍDA | Prettier direcionado passou em todos os ficheiros Sprint 6; o check global continua a falhar em 47 ficheiros web preexistentes. E2E não foi executado. |

### Validações executadas

- API lint: passou.
- Frontend lint: passou.
- Typecheck API: passou.
- Typecheck frontend: passou.
- Testes unitários API: 89 passaram em 9 ficheiros.
- Testes frontend: 33 passaram em 2 ficheiros.
- Build API: passou.
- Build frontend: passou.
- Prettier direcionado aos ficheiros locais da Sprint 6: passou.
- git diff --check: passou.
- format:check global: falhou no workspace web com 47 ficheiros. O route Barber apps/web/src/app/workspace/[slug]/barber/page.tsx não está alterado no Git; nenhum ficheiro da Sprint foi formatado fora do escopo.

Ficheiros assinalados pelo check global (não modificados nesta reavaliação):

```text
apps/web/src/app/api/customer/me/route.ts
apps/web/src/app/api/developers/[publicId]/files/[fileId]/route.ts
apps/web/src/app/api/developers/[publicId]/route.ts
apps/web/src/app/api/organizations/[...path]/route.ts
apps/web/src/app/customer/page.tsx
apps/web/src/app/developers/[publicId]/page.tsx
apps/web/src/app/globals.css
apps/web/src/app/layout.tsx
apps/web/src/app/login/page.tsx
apps/web/src/app/page.tsx
apps/web/src/app/register/page.tsx
apps/web/src/app/workspace/[slug]/barber/page.tsx
apps/web/src/app/workspace/[slug]/developer/certifications/page.tsx
apps/web/src/app/workspace/[slug]/developer/cv/page.tsx
apps/web/src/app/workspace/[slug]/developer/education/page.tsx
apps/web/src/app/workspace/[slug]/developer/experiences/page.tsx
apps/web/src/app/workspace/[slug]/developer/integrations/page.tsx
apps/web/src/app/workspace/[slug]/developer/jobs/page.tsx
apps/web/src/app/workspace/[slug]/developer/page.tsx
apps/web/src/app/workspace/[slug]/developer/profile/page.tsx
apps/web/src/app/workspace/[slug]/developer/profiles/[publicId]/page.tsx
apps/web/src/app/workspace/[slug]/developer/projects/page.tsx
apps/web/src/app/workspace/[slug]/developer/roadmap/page.tsx
apps/web/src/app/workspace/[slug]/developer/search/page.tsx
apps/web/src/app/workspace/[slug]/developer/skills/page.tsx
apps/web/src/app/workspace/[slug]/modules/[key]/page.tsx
apps/web/src/components/auth/auth-form.tsx
apps/web/src/components/auth/auth-links.tsx
apps/web/src/components/auth/reset-password-flow.tsx
apps/web/src/components/auth/verify-email-flow.tsx
apps/web/src/components/developer/developer-cv.tsx
apps/web/src/components/developer/developer-dashboard-summary.tsx
apps/web/src/components/developer/developer-integrations.tsx
apps/web/src/components/developer/developer-jobs.tsx
apps/web/src/components/developer/developer-profile-editor.tsx
apps/web/src/components/developer/developer-record-editor.tsx
apps/web/src/components/developer/developer-roadmaps.tsx
apps/web/src/components/developer/developer-search.tsx
apps/web/src/components/developer/developer-skills-editor.tsx
apps/web/src/components/developer/organization-profile.tsx
apps/web/src/components/developer/public-profile.tsx
apps/web/src/components/shared/value-fields.tsx
apps/web/src/components/workspace/workspace-shell.tsx
apps/web/src/lib/auth-api.ts
apps/web/src/lib/value-format.spec.ts
apps/web/src/lib/value-format.ts
apps/web/next.config.ts
```

### Browser, acessibilidade e E2E

- Resoluções visualmente testadas: nenhuma (375, 390, 768, 1024 e 1440 px pendentes). Não foi feita inspeção visual em browser.
- Teclado: nenhum ensaio de Tab, Shift+Tab, Enter, Espaço ou Escape foi executado. A revisão de código não constitui teste de teclado nem certifica conformidade WCAG.
- Auditoria automática de acessibilidade: não executada; não foi adicionada dependência.
- E2E: não executado. O .env local aponta para saas_db na porta 5432. A consulta read-only ao destino exigido 127.0.0.1:5433/saas_auth_test falhou por autenticação do utilizador saas_user. Como a suite executa migrations e TRUNCATE, não foi apontada para outra base.

### Limitações e veredito

BARBER-19 a BARBER-21 continuam sem comprovação visual/interativa; BARBER-22 tem check global pendente devido aos 47 ficheiros enumerados e E2E indisponível. Não foram identificadas regressões por execução de browser, pois essa inspeção não foi possível. O veredito desta reavaliação é **NÃO APROVADA PARA PR**.

## Validação adicional — 26/11/2026

### Resultados repetidos nesta validação

- API lint: passou.
- Frontend lint: passou.
- Typecheck API e frontend: passaram.
- Testes unitários API: **89 passaram em 9 ficheiros**.
- Testes frontend: **33 passaram em 2 ficheiros**.
- Build API: passou.
- Build frontend: passou; compilação e geração das 35 páginas concluídas.
- Prettier direcionado a todos os ficheiros da Sprint 6: passou (API e frontend).
- `git diff --check`: passou, sem erros de whitespace (Git emitiu apenas o aviso de conversão LF/CRLF já associado ao componente Barber modificado).
- `format:check` global: falhou novamente nos **47 ficheiros** listados acima. São ficheiros preexistentes e não modificados nesta Sprint; a página Barber `apps/web/src/app/workspace/[slug]/barber/page.tsx` também não está alterada.

### Validações não concluídas

- E2E API: não executado. A consulta read-only ao destino obrigatório `127.0.0.1:5433/saas_auth_test` falhou com erro de autenticação PostgreSQL `28P01`. O `.env` local aponta para `saas_db` na porta `5432`; não foi usado para E2E e nenhuma migration foi executada.
- Browser: Chrome e Edge estão instalados, mas a tentativa de captura headless nas cinco larguras não produziu imagens. Não foi possível confirmar a página Barber autenticada nem inspecionar estados com dados. Resoluções efetivamente inspecionadas: **nenhuma** (375, 390, 768, 1024 e 1440 px continuam pendentes).
- Teclado: não foram executados ensaios de Tab, Shift+Tab, Enter, Espaço ou Escape.
- Auditoria automática de acessibilidade: não executada; não foi adicionada dependência.

### Estado e veredito

BARBER-13 a BARBER-18 mantêm o estado previamente documentado; nesta validação passaram lint, typecheck e testes unitários, mas o E2E não pôde ser repetido. BARBER-19, BARBER-20 e BARBER-21 continuam parcialmente concluídas por falta de validação visual e interativa. BARBER-22 continua parcialmente concluída: o Prettier dirigido passou e o global falhou apenas nos 47 ficheiros listados. Como E2E, inspeção visual e teclado permanecem sem comprovação, o veredito mantém-se **NÃO APROVADA PARA PR**.

## Validação final iniciada em 30/11/2026

### PostgreSQL e segurança

O container `saas-platform-postgres-test-1` estava parado com código 255. Foi iniciado diretamente e ficou saudável. O serviço de testes usa `tmpfs` para os dados e publica a porta interna 5432 apenas em `127.0.0.1:5433`. O volume persistente do PostgreSQL de desenvolvimento pertence ao outro serviço.

A configuração de desenvolvimento usa a conta `saas_user`. O serviço de testes usa `saas_test` e a credencial própria do Compose. A execução recebeu essas configurações apenas no processo de validação. Antes de iniciar o E2E, uma ligação com o cliente PostgreSQL confirmou, em transação read-only, `current_database() = saas_auth_test` e `inet_server_port() = 5432`, pelo endereço `127.0.0.1:5433`. A suite correu isoladamente e passou os 30 testes com código 0, incluindo as migrations e os TRUNCATE previstos. As credenciais de desenvolvimento ficaram intactas.

### Correções do calendário

- A data inicial usa a hora civil da organização. Respostas anteriores são descartadas quando uma atualização mais recente substitui a consulta.
- A agenda mantém os controlos montados durante a atualização e anuncia o carregamento numa região `status`.
- A disponibilidade é identificada pelos critérios da consulta e volta a ser carregada após operações que a afetam. A lista descarta opções do pedido anterior e anuncia o carregamento e a ausência de horários.
- A gravação bloqueia uma segunda submissão enquanto o primeiro pedido está em curso. Ao iniciar ou terminar uma edição, o campo de observações assume o valor da marcação em edição ou do formulário novo.
- O feedback de alteração de estado usa as etiquetas em português.

### Validações técnicas

| Comando                                         | Código | Resultado                                                                                       |
| ----------------------------------------------- | -----: | ----------------------------------------------------------------------------------------------- |
| `npm.cmd run lint --workspace=apps/api`         |      0 | Passou                                                                                          |
| `npm.cmd run typecheck --workspace=apps/api`    |      0 | Passou                                                                                          |
| `npm.cmd run test --workspace=apps/api`         |      0 | 89 testes em 9 ficheiros                                                                        |
| `npm.cmd run build --workspace=apps/api`        |      0 | Passou                                                                                          |
| `npm.cmd run test:e2e --workspace=apps/api`     |      0 | 30 testes em 1 ficheiro                                                                         |
| `npm.cmd run lint --workspace=apps/web`         |      0 | Passou na repetição após a correção de foco                                                     |
| `npm.cmd run typecheck --workspace=apps/web`    |      0 | Passou, incluindo a verificação feita pelo build                                                |
| `npm.cmd run test --workspace=apps/web`         |      0 | 33 testes em 2 ficheiros                                                                        |
| `npm.cmd run build --workspace=apps/web`        |      0 | 35 páginas geradas                                                                              |
| `npm.cmd run format:check --workspace=apps/web` |      1 | 45 dos 47 ficheiros da referência. A rota Barber e o shell da área de trabalho saíram da lista. |
| Prettier direcionado aos 15 ficheiros da Sprint |      0 | Passou                                                                                          |
| `git branch --show-current`                     |      0 | `feature/barber-sprint-6`                                                                       |
| `git status --short`                            |      0 | Alterações locais sem staging                                                                   |
| `git diff --stat`                               |      0 | 11 ficheiros rastreados modificados                                                             |
| `git diff --check`                              |      0 | Sem erros de whitespace                                                                         |
| `git diff --cached --check`                     |      0 | Sem alterações staged                                                                           |

A página Barber, o componente `barber-operations.tsx` e o shell da área de trabalho têm LF no Git e na cópia de trabalho. O aviso descreve uma conversão futura porque o Git para Windows tem `core.autocrlf=true` e o ficheiro não tem um atributo EOL específico. A configuração e os demais ficheiros foram preservados.

### Primeira sessão autenticada no Chrome

Foram usados a API e o PostgreSQL isolados e o seed local `barber-demo`. O frontend local precisou de `FRONTEND_BASE_URL` igual à origem autorizada pelo backend para o SSR poder selecionar a organização ativa. Essa configuração ficou apenas nos processos de validação. Uma indisponibilidade intermédia do Docker devolveu HTTP 500 em consultas de diagnóstico. O serviço recuperou e uma nova consulta read-only confirmou o mesmo destino de testes. Os logs recuperados registam o arranque atual, mas não permitem atribuir uma causa ao código 255 inicial.

| Largura | Inspeção visual inicial com agenda vazia                                                                |
| ------: | ------------------------------------------------------------------------------------------------------- |
|  375 px | Dashboard, agenda, formulários e menu compacto renderizados. O seletor Member saía do cartão.           |
|  390 px | Dashboard, agenda, formulários e menu compacto renderizados. O seletor Member saía do cartão.           |
|  768 px | Cartões e formulário de marcação em duas colunas. Filtros quebram linha.                                |
| 1024 px | Navegação lateral e métricas em linha. O formulário de serviços tinha campos sobrepostos.               |
| 1440 px | Navegação lateral, calendário e próximas marcações em paralelo. Formulário de marcação em três colunas. |

Na auditoria inicial da rota inteira, o axe-core registou 39 regras aprovadas, 3 verificações incompletas e 2 regras com violações. `select-name` assinalou quatro seletores da administração Barber. `color-contrast` assinalou nove elementos, incluindo ações primárias e destrutivas. A rota ganhou nomes acessíveis e limites de largura nos seletores de associação e atribuição. As grelhas passam a usar três colunas e cartões lado a lado apenas quando há mais espaço. As ações do Barber receberam cores de texto e fundo com maior contraste, e o botão de marcação desativado ganhou diferenciação visual.

### Repetição na compilação final

O Chrome renderizou dashboard, agenda, horários e formulários autenticados nas cinco larguras após as correções. A largura de scroll do documento coincidiu com a largura útil em todas as medições.

| Viewport | Largura útil | Largura de scroll | Resultado                                                                                               |
| -------: | -----------: | ----------------: | ------------------------------------------------------------------------------------------------------- |
|   375 px |       360 px |            360 px | Sem overflow horizontal. Formulário de marcação em coluna única.                                        |
|   390 px |       375 px |            375 px | Sem overflow horizontal. Controlos e cartões em coluna única.                                           |
|   768 px |       753 px |            753 px | Sem overflow horizontal. Grelhas de duas colunas para os formulários principais.                        |
|  1024 px |      1009 px |           1009 px | Sem overflow horizontal. A gestão de profissionais e serviços deixa de disputar duas colunas estreitas. |
|  1440 px |      1425 px |           1425 px | Sem overflow horizontal. A grelha de três colunas da marcação e a navegação lateral estão visíveis.     |

No Chrome, Enter e Espaço avançaram a data a partir do botão Dia seguinte. Tab moveu o foco para o filtro de profissional e Shift+Tab devolveu-o ao botão Dia seguinte, com indicador de foco visível. Escape foi enviado com o foco nesse botão, fora de um menu ou modal.

O axe-core repetido na rota autenticada registou 39 regras aprovadas, 0 regras com violações e 3 verificações incompletas. O resultado refere-se à página e ao estado auditados.

### Fluxos de marcação

A sessão autenticada avançou de 1 para 2 e 3 de dezembro usando os controlos da agenda. Com horários de demonstração preparados pela API no banco de testes, o formulário mostrou 31 opções. A criação produziu uma única marcação após duas tentativas de submissão consecutivas e retirou o horário ocupado da lista. Foram exercitados os três filtros. A edição das observações e o reagendamento ficaram visíveis na agenda após guardar. A confirmação, o cancelamento e a conclusão foram executados pelo frontend com a API real. O cancelamento libertou o horário. As quatro etiquetas foram observadas durante o fluxo e os dois estados terminais tinham estilos distintos.

A configuração dos horários de demonstração foi preparada diretamente na API depois de uma tentativa de preparação pelo proxy web devolver HTTP 502. As operações de marcação, filtros e verificações de disponibilidades foram feitas na página Barber.

### Fecho em 01/12/2026

- A agenda foi inspecionada com duas marcações nas cinco larguras após o build final. A largura de scroll excedeu a largura útil em 0 px em cada uma.
- A seleção direta no campo de data mudou de 3 para 4 de dezembro e acionou o anúncio de carregamento. O horário inválido produziu um `alert` junto ao campo, associado por `aria-describedby` e `aria-invalid`. A correção e a gravação produziram o anúncio de sucesso em `status`.
- A gaveta móvel partilhada falhava ao receber Escape. Foi migrada para o Dialog do Base UI já instalado. No Chrome, Enter e Espaço abriram a gaveta, Tab e Shift+Tab mantiveram o foco no painel, Escape fechou-a e o foco regressou ao botão de abertura depois da transição. O painel fechou também ao passar de 390 para 1024 px.
- O axe-core da rota autenticada teve 0 violações detetadas. Na sessão com marcações, o teste com menu fechado teve 40 regras aprovadas e 3 verificações incompletas. O teste com o menu aberto no build final teve 33 regras aprovadas e 3 incompletas. Estes resultados descrevem os estados auditados.
- A segunda comparação de formatação retirou a página Barber e o shell da área de trabalho da lista original. Os 45 avisos restantes são dívida técnica preexistente. Nenhum aviso novo entrou na lista.
- A branch permanece `feature/barber-sprint-6` no commit `5144b4a`. As alterações estão locais e sem staging. A pasta `artifacts/` foi preservada. As operações Git foram apenas de leitura.

| Tarefa    | Estado final | Evidência                                                                                                                |
| --------- | ------------ | ------------------------------------------------------------------------------------------------------------------------ |
| BARBER-13 | Concluída    | Testes de grelha de 15 minutos, fuso da organização, DST, criação e reagendamento.                                       |
| BARBER-14 | Concluída    | E2E de sobreposição por profissional e cliente, adjacência, tenant e pedidos simultâneos.                                |
| BARBER-15 | Concluída    | E2E de validação de horários, marcações futuras e estados terminais.                                                     |
| BARBER-16 | Concluída    | E2E de filtros, datas, UUIDs, intervalos e estados.                                                                      |
| BARBER-17 | Concluída    | E2E de retenção histórica, snapshots e rollback e avanço da migration.                                                   |
| BARBER-18 | Concluída    | E2E de Owner, Admin, Member, leitura e escrita por ID e isolamento por organização.                                      |
| BARBER-19 | Concluída    | Agenda autenticada com API real, filtros, quatro estados, fluxo de marcações, disponibilidade e submissões consecutivas. |
| BARBER-20 | Concluída    | Chrome em 375, 390, 768, 1024 e 1440 px, com agenda vazia e preenchida.                                                  |
| BARBER-21 | Concluída    | Teclado, foco, mensagens e auditorias axe-core na rota e na gaveta móvel.                                                |
| BARBER-22 | Concluída    | Validações técnicas, 152 testes aprovados, Prettier direcionado e comparação global.                                     |

**SPRINT 6 APROVADA PARA PULL REQUEST**
