# Barber — Sprint 7

Os resultados desta execução e as capturas autenticadas estão em [Validação atual](#validação-atual).

## Contexto e decisões

A Sprint acrescenta comunicação por email a cada organização Barber. O interruptor geral, a seleção de eventos e o worker começam desligados. As preferências de profissionais têm efeito dentro da política da organização. O email já existente do profissional pode ser usado mesmo quando este não tem conta. Os cadastros de clientes podem passar a exigir email, preservando fichas existentes.

O cadastro de uma ficha Barber não cria uma conta autenticável. O tipo e o template de boas-vindas ficam disponíveis para a futura criação efetiva de uma conta de cliente vinculada à organização. SMS, WhatsApp e ações públicas de agendamento ficam para Sprints futuras.

## Arquitetura

- `barber_notification_settings` guarda uma configuração por organização. Ausência de linha resolve para valores padrão. O primeiro PUT cria a configuração com upsert e as gravações seguintes usam a mesma chave.
- `barber_notification_preferences` tem chave composta por organização e profissional. A chave estrangeira composta impede preferências de outro tenant.
- `barber_notifications` é a fila persistente e o histórico. Tem chave única de evento, índice para trabalhos elegíveis, índice por organização/data e índice por marcação. `barber_notification_attempts` guarda resultados por número de tentativa. A aceitação do fornecedor é `SENT` e a entrega confirmada por webhook é `DELIVERED`.
- `barber_notification_templates` e `barber_notification_branding` guardam personalizações por organização. O fallback de templates está no serviço de renderização.
- DTOs validam configurações, preferências, branding, templates e consultas. Os controllers reutilizam os guards de autenticação, organização e módulo. As consultas de histórico do Member exigem associação direta ou delegada ao profissional.
- O adaptador Barber implementa o contrato de email usando o SDK Resend existente. A autenticação continua a usar o serviço de email original.
- O worker usa lotes de 10 e leases de 10 minutos. Resultados são gravados apenas se o token do lease continuar a corresponder. O identificador do trabalho é enviado como chave de idempotência ao Resend. A recuperação depende da janela e da semântica de idempotência do fornecedor. Não há garantia de entrega exatamente uma vez.
- O histórico limita a página a 25 registos e o CSV a 5.000 registos. O export aplica a mesma consulta e protege células de fórmulas. Reenvios de eventos elegíveis criam uma nova entrada vinculada à falha original.
- A retenção elimina no máximo 500 entradas terminais por passagem, de acordo com 30, 90, 180 ou 365 dias. Entradas em processamento ou fila são preservadas.
- O webhook Resend verifica o corpo original com o SDK. Um evento que chegue antes da persistência do identificador fica em `barber_webhook_inbox`. O webhook e o worker usam o mesmo bloqueio transacional por identificador do fornecedor e aplicam o evento assim que o identificador está associado à notificação. A confirmação de entrega prevalece sobre falhas fora de ordem. A URL do logotipo é incorporada no email e o servidor não descarrega imagens.

```mermaid
flowchart LR
  A[Operação de marcação] --> T[Transação PostgreSQL]
  T --> B[Marcação confirmada em base]
  T --> Q[Fila e lembretes persistidos]
  Q --> W[Worker com lease]
  W --> V[Revalida destinatário e consentimento]
  V --> P[Renderiza e envia pelo adaptador Resend]
  P --> H[Histórico e tentativa]
  P --> S[Webhook assinado]
  S --> H
```

```mermaid
stateDiagram-v2
  [*] --> QUEUED
  QUEUED --> PROCESSING
  PROCESSING --> QUEUED: erro transitório
  PROCESSING --> SENT: aceite
  PROCESSING --> FAILED: permanente ou limite
  PROCESSING --> SKIPPED: desativado ou destinatário ausente
  QUEUED --> CANCELLED: alteração de marcação
  PROCESSING --> CANCELLED: lembrete obsoleto
  SENT --> DELIVERED: webhook
  SENT --> FAILED: falha de entrega
  FAILED --> DELIVERED: confirmação do fornecedor
```

```mermaid
flowchart TD
  R[Reagendamento ou alteração de estado] --> C[Cancela lembretes em fila]
  C --> N[Recalcula lembretes futuros por estado]
  N --> F[Confirma data, estado e destinatário no worker]
  D[Hora civil da organização] --> M[Resumo dos agendamentos elegíveis]
  M --> U[Uma entrada por organização, profissional e data]
```

## Operação

- Configure `RESEND_API_KEY` e `EMAIL_FROM` com um remetente verificado. O contacto personalizado da organização é usado como Reply-To.
- Mantenha `BARBER_EMAIL_ENABLED=false` e `BARBER_NOTIFICATION_WORKER=false` em locais onde entregas reais não estejam autorizadas. O adaptador real recusa envios em `NODE_ENV=test`. O worker deve permanecer desligado enquanto o fornecedor não estiver preparado.
- O worker, quando ativado, consulta a base a cada 30 segundos. A chamada ao fornecedor tem timeout de 10 segundos. Falhas transitórias podem ser repetidas após 1, 5 e 15 minutos. Respostas permanentes encerram a execução automática.
- Configure `BARBER_RESEND_WEBHOOK_SECRET` e aponte o webhook para `POST /barber/webhooks/resend`. Assinatura ausente ou inválida é rejeitada. O endpoint não expõe ações de cliente.
- A migration `1764400000000` acrescenta a caixa de entrada de webhooks. A manutenção do worker expira eventos sem associação ao fim de sete dias, em lotes até 500. O rollback recusa remover eventos pendentes.
- Lembretes usam instantes de marcação e intervalos absolutos. O worker tolera 30 minutos de atraso e recusa marcações iniciadas. O resumo usa a data civil e a hora do perfil Barber, com `Europe/Lisbon` por omissão. Um horário repetido no fim do DST só pode gerar uma linha por dia. Num horário inexistente, a primeira passagem com hora civil posterior é elegível.
- Antes de ativar uma organização, reveja as preferências, os intervalos e o remetente. Para monitorizar, use contagens, histórico e motivos de falha. Se uma instância parar, um lease expirado disponibiliza o trabalho a uma instância ativa.
- As migrations são aditivas. O rollback recusa remover tabelas com dados da Sprint. O procedimento para ambiente populado exige exportação e plano de reversão explícitos.

## Limites técnicos

Uma alteração de configuração ou de marcação é reavaliada antes de entregar ao fornecedor. Um pedido já entregue ao fornecedor não pode ser revogado. O envio de teste foi limitado ao email do administrador autenticado. O resumo inclui até 100 marcações por email. O preview usa dados de exemplo e exibe assunto e texto escapádos pelo React.

## Validação anterior registada

### Ambiente

- Branch: `feature/barber-sprint-7`.
- Banco validado: Docker `postgres-test`, `127.0.0.1:5433`, base `saas_auth_test`, utilizador `saas_test`.
- Identidade read-only confirmada como `saas_auth_test` / `saas_test`.
- Worker real e entregas reais desativados; E2E usa fornecedor de email simulado.

### Correções desta retomada

- Corrigida a invalidação de lembretes em estado `QUEUED` ou `PROCESSING` após cancelamento, conclusão ou reagendamento.
- Adicionada validação da cor secundária do branding.
- Webhooks de falha passam a alterar apenas notificações em `SENT`, evitando que um evento repetido reverta uma entrega confirmada.
- Os dois ficheiros alterados pela Sprint foram formatados; não foram formatados indiscriminadamente os ficheiros preexistentes do frontend.

### Resultados

- API unitária: 92 testes aprovados.
- API E2E: 33 testes aprovados.
- Frontend: 33 testes aprovados.
- Teste isolado de permissões de Member: 1 aprovado, 32 excluídos pela seleção.
- Suite completa: o teste isolado de Member passou em 25,75 segundos e a suite completa passou em 222,20 segundos de testes.
- API lint, typecheck, build e Prettier aprovados.
- Web lint, typecheck, build e testes aprovados.
- O registo anterior do Prettier do frontend refere 49 ficheiros com avisos. A lista dessa execução não foi incluída no registo.
- `git diff --check` e `git diff --cached --check` sem erros.

### Timeout E2E

O timeout anterior não foi corrigido aumentando o limite. A causa não pôde ser atribuída a um deadlock ou bloqueio comprovado: o teste isolado passou uma vez que os testes pesados foram executados separadamente. A execução completa passou posteriormente no mesmo banco isolado. Não permanecem timers ou workers ativos no módulo Barber durante `NODE_ENV=test`.

### Limitações desta validação

- Não foi possível concluir a validação browser integrada: o browser existente não respondeu à ligação CDP e o servidor web já estava em uso numa instância preexistente.
- Por isso, não foram declaradas evidências reais de todas as resoluções responsivas nem da navegação por teclado/axe-core.
- A integração Resend foi validada pelo adaptador e pelos testes simulados; não foi feita entrega real.
- Não foram executados commit, push, merge ou alteração do volume PostgreSQL.

## Revalidação anterior de 1 de dezembro de 2026

### Correções e cobertura

- O histórico apresenta o estado de carregamento ao mudar de página ou de filtros. Os detalhes de tentativas são limpos quando muda a consulta. Reaplicar os mesmos filtros após uma falha volta a consultar a API.
- A paginação move o foco para o título do histórico enquanto carrega. O filtro do histórico inclui associações diretas e delegadas. A edição das preferências de Member continua limitada ao profissional associado à própria conta.
- O worker valida novamente o lease de um lembrete após renderizar o template e imediatamente antes de chamar o fornecedor. Um cancelamento ou reagendamento que já tenha revogado o lease impede o envio. Entre a última consulta e a aceitação pelo fornecedor permanece uma janela de concorrência. Uma entrega já aceite continua fora do controlo do worker. Ao reativar um lembrete para o mesmo horário, a fila atualiza o profissional e o cliente e limpa o motivo anterior.
- Os testes frontend cobrem a apresentação inicial para administradores e Member, o URL CSV, os intervalos dos lembretes, os pedidos de configurações, preferências, preview e histórico, e o tratamento de erros estruturados e indisponibilidade do proxy. A interação autenticada no browser continua pendente.
- O novo teste unitário do worker simula a revogação do lease durante a renderização. A suite E2E existente cobre isolamento das configurações, papéis, templates, reclamação concorrente de fila, webhook repetido, tentativas, reenvio, retenção e rollback e reaplicação das migrations. A execução nesta sessão depende da ligação ao PostgreSQL de testes.

### Browser e base isolada

O Chrome Headless respondeu a `GET /json/version` na porta CDP 9227 com o protocolo 1.3. As portas 3000 e 5433 tinham processos existentes. A porta 5433 pertence ao backend do Docker Desktop. As ligações PostgreSQL a `127.0.0.1:5433` expiraram dentro e fora da sandbox antes de devolverem a identidade de `saas_auth_test`. O motor Linux devolveu HTTP 502 inicialmente. Uma listagem com a API Docker 1.44 reportou o contentor de testes como saudável e com o mapeamento esperado. A ligação do host expirou outra vez e a tentativa de consultar o PostgreSQL a partir do contentor obteve HTTP 500 do motor. O pedido de reinício dirigido apenas ao contentor isolado obteve HTTP 502 e código 1. Os E2E e a configuração de dados para o browser ficaram bloqueados. A validação autenticada e as capturas da Sprint 7 continuam pendentes.

| Largura | Validação visual autenticada |
| ------: | ---------------------------- |
|  375 px | Pendente                     |
|  390 px | Pendente                     |
|  768 px | Pendente                     |
| 1024 px | Pendente                     |
| 1440 px | Pendente                     |

Tab, Shift+Tab, Enter, Espaço, Escape, foco e contraste continuam por validar no browser. O pacote `axe-core` está disponível localmente. A auditoria autenticada ficou pendente com a indisponibilidade da base. A verificação automatizada de markup cobre estados iniciais com `role="status"`. O registo anterior de rollback e reaplicação permanece histórico.

### Revisão defensiva

- O guard de CSRF mantém a verificação de origem e cabeçalho nas operações de escrita. A exceção tem metadata própria no handler Resend, cuja verificação exige o corpo bruto e os cabeçalhos assinados. O SDK verifica a janela temporal e as transições condicionais limitam os efeitos de uma repetição.
- As consultas de gestão restringem a organização. O histórico de Member exige vínculo direto ou delegado ao profissional. Configurações administrativas, monitorização e reenvio manual exigem Owner ou Admin. O teste de envio tem limite por janela e usa o email da sessão.
- A fila reclama trabalhos com `FOR UPDATE SKIP LOCKED`, associa resultados ao lease e usa uma chave de idempotência no fornecedor. A inserção de reenvio exige a organização, a política ativa e a falha elegível. Uma restrição de unicidade limita cada falha a um reenvio direto.
- Templates usam variáveis autorizadas e escape de HTML. O preview usa iframe com sandbox e política de conteúdo. O CSV usa os filtros do histórico, um limite de linhas e proteção contra fórmulas.

### Critérios e estado das tarefas

| Tarefa    | Estado da conclusão                          |
| --------- | -------------------------------------------- |
| BARBER-23 | Implementação reportada. Aprovação pendente. |
| BARBER-24 | Implementação reportada. Aprovação pendente. |
| BARBER-25 | Implementação reportada. Aprovação pendente. |
| BARBER-26 | Implementação reportada. Aprovação pendente. |
| BARBER-27 | Implementação reportada. Aprovação pendente. |

O documento inicial e o pedido identificam os cinco tickets em conjunto. Os enunciados individuais dos critérios de aceitação não constam do repositório, por isso a evidência está associada aos fluxos que puderam ser inspecionados.

- Configuração e preferências: DTOs, permissões e persistência por organização, com testes unitários de intervalos e testes do contrato dos pedidos no frontend.
- Fila e lembretes: gravação transacional, claims concorrentes, limite de tentativas, idempotência e verificação do lease antes de enviar.
- Templates e identidade visual: validação das variáveis, escape, preview e envio simulado nos testes E2E existentes.
- Histórico e gestão: filtros, paginação, tentativas, indicadores, reenvio, CSV e regras de visibilidade por papel.
- Webhook e operação: verificação da assinatura, transições condicionais, retenção e teste existente de rollback e reaplicação das migrations.

### Formatação

O check global do frontend reproduziu os 49 avisos, com código 1. A lista final da Sprint 6 pode ser reconstruída a partir dos 47 ficheiros enumerados no seu relatório, retirando a rota Barber e o shell conforme a comparação final documentada. Face a essa lista de 45, os quatro ficheiros adicionais são:

- `apps/web/src/components/barber/barber-calendar.utils.spec.tsx`
- `apps/web/src/components/barber/barber-calendar.utils.ts`
- `apps/web/src/components/barber/barber-operations.tsx`
- `apps/web/src/components/workspace/workspace-shell.tsx`

Os quatro caminhos já pertencem à Sprint 6 e estão sem diferenças no Git da Sprint 7. O Git mostra LF no índice e CRLF na cópia de trabalho dos quatro caminhos. O Prettier direcionado a estes ficheiros passou com código 0 ao preservar o fim de linha local com `--end-of-line auto`. A configuração usada pelo check global assinala essa diferença. Os quatro ficheiros ficam fora das alterações de formatação desta Sprint.

O Prettier direcionado devolveu código 0 para os ficheiros alterados e não rastreados com um formato suportado. O comando usou `npm.cmd exec` com `--ignore-unknown` para excluir os formatos sem parser, incluindo as capturas antigas.

### Resultados técnicos

| Validação                  | API                                       | Frontend        |
| -------------------------- | ----------------------------------------- | --------------- |
| Lint                       | 0                                         | 0               |
| Typecheck                  | 0                                         | 0               |
| Testes                     | 0, 93 aprovados                           | 0, 51 aprovados |
| Build                      | 0                                         | 0, 35 páginas   |
| Prettier global            | 0                                         | 1, 49 avisos    |
| E2E e rollback/reaplicação | Bloqueados. Pré-verificação com código 1. | —               |

O teste unitário do lease expirou na primeira tentativa com um módulo Nest de teste. A montagem foi substituída por doubles locais e a suite completa passou com 93 testes. Os 144 testes unitários e frontend aprovados nesta sessão representam mais 22 nesse subconjunto face à Sprint 6, que teve 89 testes de API e 33 de frontend. O total de 152 da Sprint 6 também inclui 30 E2E. As suites concluíram com zero falhas na revalidação final. Os 33 E2E registados na Sprint 7 ficaram por repetir. A configuração preexistente do Vitest web inclui `*.spec.ts` e deixa de fora a spec de calendário com extensão `.spec.tsx`.

### Inventário do Git

A branch é `feature/barber-sprint-7`. `git branch --show-current`, `git status --short`, `git diff --stat`, `git diff --check` e `git diff --cached --check` devolveram código 0. O diff de ficheiros rastreados tem 8 caminhos com alterações e o índice está vazio.

| Estado             | Ficheiro                                                                              |
| ------------------ | ------------------------------------------------------------------------------------- |
| Modificado         | `.env.example`                                                                        |
| Modificado         | `apps/api/src/auth/guards/csrf.guard.ts`                                              |
| Modificado         | `apps/api/src/barber/barber-scheduling.service.ts`                                    |
| Modificado         | `apps/api/src/barber/barber.module.ts`                                                |
| Modificado         | `apps/api/src/barber/barber.service.ts`                                               |
| Modificado         | `apps/api/src/main.ts`                                                                |
| Modificado         | `apps/api/test/app.e2e-spec.ts`                                                       |
| Modificado         | `apps/web/src/app/workspace/[slug]/barber/page.tsx`                                   |
| Novo               | `apps/api/src/barber/barber-email-provider.ts`                                        |
| Novo               | `apps/api/src/barber/barber-notification-events.service.ts`                           |
| Novo               | `apps/api/src/barber/barber-notification-management.controller.ts`                    |
| Novo               | `apps/api/src/barber/barber-notification-settings.controller.ts`                      |
| Novo               | `apps/api/src/barber/barber-notification-settings.dto.ts`                             |
| Novo               | `apps/api/src/barber/barber-notification-settings.service.ts`                         |
| Novo               | `apps/api/src/barber/barber-notification-templates.dto.ts`                            |
| Novo               | `apps/api/src/barber/barber-notification-templates.service.ts`                        |
| Novo               | `apps/api/src/barber/barber-notification-webhook.controller.ts`                       |
| Novo               | `apps/api/src/barber/barber-notification-worker.service.ts`                           |
| Novo               | `apps/api/src/barber/barber-notifications.spec.ts`                                    |
| Novo               | `apps/api/src/database/migrations/1764000000000-CreateBarberNotificationSettings.ts`  |
| Novo               | `apps/api/src/database/migrations/1764100000000-CreateBarberNotificationQueue.ts`     |
| Novo               | `apps/api/src/database/migrations/1764200000000-CreateBarberNotificationTemplates.ts` |
| Novo               | `apps/api/src/database/migrations/1764300000000-AddBarberPreviousAppointmentTime.ts`  |
| Novo               | `apps/web/src/components/barber/barber-notifications.spec.ts`                         |
| Novo               | `apps/web/src/components/barber/barber-notifications.tsx`                             |
| Artefacto anterior | `artifacts/sprint-3-visual/diagnostic.png`                                            |
| Artefacto anterior | `artifacts/sprint-3-visual/home-1024.png`                                             |
| Artefacto anterior | `artifacts/sprint-3-visual/home-1440.png`                                             |
| Artefacto anterior | `artifacts/sprint-3-visual/home-375-final.png`                                        |
| Artefacto anterior | `artifacts/sprint-3-visual/home-375-postfix.png`                                      |
| Artefacto anterior | `artifacts/sprint-3-visual/home-375-verified.png`                                     |
| Artefacto anterior | `artifacts/sprint-3-visual/home-375.png`                                              |
| Artefacto anterior | `artifacts/sprint-3-visual/home-768.png`                                              |
| Artefacto anterior | `artifacts/sprint-3-visual/login-1024.png`                                            |
| Artefacto anterior | `artifacts/sprint-3-visual/login-1440.png`                                            |
| Artefacto anterior | `artifacts/sprint-3-visual/login-375.png`                                             |
| Artefacto anterior | `artifacts/sprint-3-visual/login-768.png`                                             |
| Artefacto anterior | `artifacts/sprint-3-visual/register-1024.png`                                         |
| Artefacto anterior | `artifacts/sprint-3-visual/register-1440.png`                                         |
| Artefacto anterior | `artifacts/sprint-3-visual/register-375.png`                                          |
| Artefacto anterior | `artifacts/sprint-3-visual/register-768.png`                                          |
| Novo               | `docs/BARBER_SPRINT_7.md`                                                             |

## Validação atual

| Verificação                           | Código | Resultado                                                               |
| ------------------------------------- | -----: | ----------------------------------------------------------------------- |
| API lint, typecheck, build e Prettier |      0 | Aprovados após a correção do webhook                                    |
| API unitária                          |      0 | 93 testes aprovados                                                     |
| API E2E                               |      0 | 33 testes aprovados                                                     |
| Vitest frontend                       |      0 | 53 testes aprovados, incluindo os dois testes de calendário `.spec.tsx` |

O total desta execução é de 179 testes aprovados e zero falhas nas suites. O utilizador confirmou os checks frontend de lint, typecheck e build. A alteração ao Vitest afeta a descoberta dos testes. O Prettier global do frontend mantém o resultado conhecido de 49 avisos investigados no histórico acima.

A consulta de identidade confirmou `saas_auth_test` e `saas_test` em `127.0.0.1:5433` antes dos E2E. Os registos da tabela `migrations` confirmam as quatro migrations originais, de `1764000000000` até `1764300000000`, e a migration adicional `1764400000000`. O teste E2E executou o rollback e a reaplicação das cinco numa transação revertida ao terminar.

O E2E de fila recebeu uma falha assinada antes de o fornecedor simulado devolver o identificador ao worker. Confirmou que a falha ficou associada após a persistência, que o evento de entrega posterior atualizou o histórico e que a repetição da entrega e uma falha fora de ordem preservaram `DELIVERED`. Os E2E também cobriram a assinatura ausente, CSRF, a separação por organização e papel, reclamação concorrente, reenvio idempotente e retenção.

### Browser e responsividade

Foi usado Chrome Headless por CDP com uma instância Nest e uma instância Next locais, ligadas exclusivamente à base de testes. As sessões foram emitidas pela API com contas de demonstração e carregadas no Chrome. O fornecedor de email gravou em memória o envio de teste simulado.

A sessão Owner guardou configurações, intervalos de 30 e 120 minutos, horário do resumo diário às 08:15, preferências, branding e template. O browser abriu o preview, executou o envio simulado, paginou e filtrou o histórico, abriu a tentativa registada e solicitou um reenvio. A repetição obteve HTTP 409 e a exportação CSV filtrada incluiu o registo sintético.

Um ensaio separado introduziu uma marcação sintética para a data civil atual e executou o worker duas vezes com fornecedor em memória. O resumo incluiu a marcação esperada, com uma única entrega simulada e uma única tentativa persistida. Os lembretes foram verificados também nos E2E de fila, concorrência e cancelamento.

| Viewport | Largura útil do documento | Painel cliente/scroll | Captura do painel                                      |
| -------: | ------------------------: | --------------------: | ------------------------------------------------------ |
|   375 px |                    360 px |            326/326 px | [375 px](../artifacts/sprint-7-visual/owner-375.png)   |
|   390 px |                    375 px |            341/341 px | [390 px](../artifacts/sprint-7-visual/owner-390.png)   |
|   768 px |                    753 px |            703/703 px | [768 px](../artifacts/sprint-7-visual/owner-768.png)   |
|  1024 px |                   1009 px |            687/687 px | [1024 px](../artifacts/sprint-7-visual/owner-1024.png) |
|  1440 px |                   1425 px |          1103/1103 px | [1440 px](../artifacts/sprint-7-visual/owner-1440.png) |

O painel apresentado não teve overflow horizontal nas cinco medições. O axe-core executado no painel com regras WCAG 2 A/AA e WCAG 2.1 A/AA obteve 22 regras aprovadas, zero incompletas e zero violações em 390 e 1440 px. O teclado percorreu os botões com Tab e Shift+Tab e acionou o preview com Espaço e Enter. O foco ficou visível e a paginação transferiu o foco para o título do histórico. Um intervalo duplicado apresentou uma mensagem em `role="alert"`, e os controlos foram identificados pelas respetivas labels. Esta auditoria incide sobre o painel e os estados inspecionados no Chrome.

O Admin abriu o painel de configuração e obteve HTTP 200 para configurações, monitorização e histórico. O Member abriu o histórico e obteve HTTP 403 para configurações e monitorização. O HTML do preview com a marca e a saudação ficou visível na captura dedicada. [Admin](../artifacts/sprint-7-visual/admin-1440.png) · [Member](../artifacts/sprint-7-visual/professional-1440.png) · [Preview HTML](../artifacts/sprint-7-visual/owner-preview-1440.png)

### Estado das tarefas

| Tarefa    | Estado atual                                                                     |
| --------- | -------------------------------------------------------------------------------- |
| BARBER-23 | Implementação registada. Revalidação transversal concluída no escopo disponível. |
| BARBER-24 | Implementação registada. Revalidação transversal concluída no escopo disponível. |
| BARBER-25 | Implementação registada. Revalidação transversal concluída no escopo disponível. |
| BARBER-26 | Implementação registada. Revalidação transversal concluída no escopo disponível. |
| BARBER-27 | Implementação registada. Revalidação transversal concluída no escopo disponível. |

O repositório documenta os cinco tickets em conjunto. A evidência está organizada por fluxo, pois os enunciados individuais dos tickets não estão disponíveis. O email de boas-vindas de contas de clientes continua dependente do futuro fluxo de criação dessas contas.

## Veredito

**SPRINT 7 APROVADA PARA PULL REQUEST**

Validação concluída na branch `feature/barber-sprint-7`. Os checks de diferenças do Git passaram e o índice ficou vazio. A revisão do responsável pelo projeto precede qualquer publicação.
