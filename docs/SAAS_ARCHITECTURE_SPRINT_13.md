# Sprint 13 — Shared Capabilities and Architecture Decoupling

## Mapa de partida

| Capacidade                          | Fronteira atual                                                                                                       | Contrato previsto                                                                                                                          |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Agendamento                         | Agendamento público mantém dependências diretas de entidades e políticas Barber.                                      | Comando e consulta por organização, recurso e contexto. A política da vertical define duração, confirmação, expiração e quota.             |
| Clientes e contactos                | Clientes Barber têm dados e relações próprios.                                                                        | Identidade comercial por organização, meios de contacto autorizados e relações específicas por módulo. Referências históricas preservadas. |
| Financeiro, pagamentos e reembolsos | Finance e Reporting já têm domínio organizacional. Pagamentos e reembolsos Barber mantêm origem e histórico próprios. | Consulta de movimentos por origem com chaves estáveis. Relatórios reutilizam os totais e as dimensões do Finance.                          |
| Notificações e comunicação          | Worker, templates e eventos operacionais Barber. Verificação pública com contrato próprio.                            | Evento, entrega, preferências e tentativas idempotentes, com adapters de canal registados na composição da aplicação.                      |
| Relatórios                          | Reporting instancia diretamente `BarberReportingSource`.                                                              | Registo de fontes operacionais autorizadas por capacidade, mantendo a fonte financeira única.                                              |
| Documentos e arquivos               | Contrato `DeveloperFileStorage` e regras de acesso no Developer.                                                      | Metadados com organização, tipo e recurso proprietário. Políticas de acesso por uso e armazenamento por adapter.                           |
| Projetos, tarefas e equipas         | Portfólio Developer existente. Recursos operacionais dependem da Sprint 12.                                           | Projetos com membros, recursos e operações por workspace. Extensões profissionais para referências de código e releases.                   |

O Core continua a fornecer sessões, organizações e permissões. As capacidades partilhadas utilizam identificadores e políticas do Core. Os módulos profissionais usam as capacidades. A composição em AppModule regista os adaptadores de reservas e relatórios. O agendamento de entrevistas deve provar que disponibilidade e conflitos funcionam com políticas diferentes das do Barber.

## Catálogo, acesso e dados

O catálogo deve fornecer o estado e a compatibilidade das capacidades, dependências, permissões e opções por workspace. Valores padrão ativam as capacidades compatíveis implementadas. O backend resolve disponibilidade e permissões em cada operação. As quatro áreas de navegação usam o contexto carregado para a organização atual. A ordem e a visibilidade persistidas do menu são preferências visuais independentes da ativação.

Na desativação, bloquear mutações pelo backend. Preservação bloqueada restringe consultas e exportações. Somente leitura continua a aplicar autorização por recurso. Exclusão elegível requer plano de dependências, confirmação explícita, auditoria e proteção de movimentos financeiros e registos históricos. A reativação recupera permissões sobre dados preservados e valida dependências.

## Compatibilidade e aceitação

A integração local depende da aprovação e do commit da Sprint 12. O desenho preserva identificadores e relações existentes e prevê migrations incrementais. Testar as operações e os estados do catálogo em dois workspaces, incluindo efeitos em dados, filas, permissões, navegação e reativação. A validação da agenda precisa cobrir concorrência e regras de pelo menos dois contextos.

Hairdresser deverá reutilizar recursos de agenda, clientes, recebimentos, arquivos e relatórios. Dentist deve manter dados clínicos num domínio próprio, com regras de acesso e auditoria específicas.

**Checkpoint da base.** A branch `feature/architecture-sprint-13` avançou localmente de `8743fb6` para `1543e56`, o commit validado da Sprint 12.

O checkpoint Developer acrescentou projetos operacionais, equipas por projeto, tarefas, entregas e um vínculo imutável a movimentos do Finance. A futura extração deve preservar as chaves compostas por organização, as permissões por associação e o acesso de leitura revogável do portal. A regra de três CVs permanece no Developer.

## Implementação na branch da Sprint 13

| Capacidade           | Código e comportamento                                                                                                                                                                                                                                                                                                                                                    |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Agenda               | `scheduling/schedule-time` e `schedule-availability` contêm conversão de fuso e cálculo de intervalos. O Barber mantém a política de 15 minutos. Entrevistas e reuniões usam reservas transacionais para o mesmo responsável e aceitam intervalos adjacentes. A agenda cruza fontes autorizadas e preserva o histórico de reuniões canceladas.                            |
| Reservas e catálogos | `BookingSource` resolve catálogo, profissionais, serviços, elegibilidade, timezone, escrita e cancelamento. O adaptador Barber fornece esses dados com IDs existentes. A vista `public_booking_appointment_states` suporta gestão pública sem importar entidades Barber no serviço principal. A quota Barber continua a contar reservas em todos os módulos do workspace. |
| Contactos            | A vista compartilhada lê contactos Barber e Developer do workspace. O Owner pode vincular ou desvincular as identidades de origem. A pesquisa exclui anotações profissionais e as identidades homónimas requerem associação explícita.                                                                                                                                    |
| Finance e relatórios | O Finance mantém a fonte de movimentos e liquidações, incluindo origens Barber e projeto Developer. Reporting regista fontes profissionais tipadas. A fonte Developer agrega projetos, tarefas, sprints e candidaturas sem transferir conteúdo privado.                                                                                                                   |
| Notificações         | A fila Barber reutiliza leasing, tentativas e política de entrega em `notifications`; eventos e templates profissionais continuam no adaptador existente. Menções autorizadas em tarefas criam notificações internas idempotentes, com preferência por utilizador e workspace.                                                                                            |
| Projetos e equipas   | `WorkProjects` reúne os serviços comuns e as regras de membro por projeto, tarefas, etapas, comentários e equipas. Os endpoints Developer mantêm a compatibilidade.                                                                                                                                                                                                       |
| Documentos           | `DocumentsModule` fornece armazenamento privado reutilizável e conserva a configuração existente. Portfólio e portal usam a mesma validação de assinatura PDF. Metadados e autorizações continuam nos recursos que os possuem.                                                                                                                                            |
| Catálogo e menu      | O servidor entrega compatibilidade, disponibilidade e visibilidade para cada workspace. O Owner configura grupo, posição e visibilidade. O menu separa workspace, capacidades gerais, funcionalidades específicas e administração.                                                                                                                                        |

## Migrations e compatibilidade

- `176567` cria reservas partilhadas e introduz as entrevistas existentes com responsável conhecido. O intervalo padrão de 30 minutos aplica-se apenas a entrevistas.
- `176568` cria a projeção de estados de reservas para gestão pública.
- `176569` persiste estado operacional e preferências do menu por organização.
- `176570` acrescenta vínculos de identidade e uma vista de contactos. Os registos históricos permanecem nos módulos de origem.
- `176571` acrescenta reuniões e conserva título e intervalos após cancelamento.
- `176572` cria preferências e uma caixa de notificações internas separada por destinatário e organização.

O destino de teste é `saas_auth_test`. Os testes de rollback das migrations Developer e Barber desfazem primeiro a vista de contactos dependente e reaplicam-na dentro da transação do teste. A prova de rollback da Sprint 11 também desfaz a vista de estados antes da coluna de expiração que a alimenta.

## Autorização e dados

`GET /organizations/:slug` fornece a configuração contextual do catálogo. `PATCH /organizations/:slug/capabilities/:key` exige Owner. Contactos, agenda, notificações, Finance, relatórios, projetos e reservas públicas verificam o estado no backend. O bloqueio do Finance oculta valores no portal e suspende relatórios dependentes. O modo de leitura dos projetos conserva a consulta e bloqueia novas entregas e mensagens. Os vínculos de contactos só podem ser alterados pelo Owner. Este pode conceder a consulta compartilhada a membros com `contacts:read`. A eliminação elegível exige confirmação e remove só os vínculos de contactos daquele workspace, mantendo os registos de origem. As mudanças de configuração e identidade ficam em `organization_activity`.

As novas rotas são `/workspace/[slug]/capabilities`, `/workspace/[slug]/contacts`, `/workspace/[slug]/schedule` e `/workspace/[slug]/notifications`. As operações passam pelo BFF e pelas sessões e guards existentes.

### Endpoints novos e ampliados

| Superfície                               | Operações                                                                                                 | Permissão                                                                 |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `/organizations/:slug/contacts`          | Consulta por nome e paginação. `PUT` e `DELETE` em `/:module/:id/identity` mantêm vínculos entre origens. | Gestão ou concessão de consulta pelo Owner. Vínculos reservados ao Owner. |
| `/organizations/:slug/schedule`          | Consulta por intervalo local. `POST /meetings` e `DELETE /meetings/:id` reservam e cancelam reuniões.     | Owner e Admin.                                                            |
| `/organizations/:slug/notifications`     | Caixa pessoal, `PUT /preferences` e `PUT /:id/read`.                                                      | O destinatário autenticado no workspace.                                  |
| `/organizations/:slug/capabilities/:key` | Alterar modo operacional, posição, grupo e visibilidade.                                                  | Owner.                                                                    |
| `/organizations/:slug/reports`           | Indicadores Barber e Developer por período, com os totais do Finance.                                     | Owner e Admin.                                                            |

## Extensão e limites

- A Sprint 14 pode registar adaptadores de agenda pública e relatórios e acrescentar as suas origens às vistas. Os dados clínicos do Dentist terão políticas e armazenamento próprios.
- O catálogo de compatibilidade identifica as superfícies operacionais registadas. Agenda, contactos, Finance, relatórios, projetos, notificações internas e reservas públicas podem ser bloqueados ou colocados em somente leitura. Os documentos têm a política do recurso que os contém. A ativação dos módulos profissionais continua na administração de módulos.
- O catálogo público de profissionais e serviços tem um adaptador funcional para Barber. A Sprint 13 conserva as tabelas operacionais da vertical e deixa os catálogos das novas verticais para a sua implementação.
- Os fornecedores externos ficam no backlog da Sprint 15. Os testes usam os provedores simulados já existentes.

## Validação desta execução

O primeiro teste focado revelou uma cláusula de entrevista malformada. O teste seguinte identificou a perda da quota Barber entre módulos. A correção passou nos três E2E focados de recrutamento e agenda, reservas públicas e fila de notificações. A regressão de 43 casos passou na base isolada em 441,67 s. Esta corrida incluiu os rollbacks históricos, a preservação da quota, as fronteiras de autorização, a agenda, os contactos, o portal e a entrega idempotente. Os unitários da API registaram 114 aprovações. A API e a web passaram em lint, typecheck e build. A web aprovou 62 unitários e o build gerou 47 páginas. O Chrome verificou as quatro páginas novas a 360 px e 1280 px. A troca para um workspace pessoal atualizou o seletor e removeu o recrutamento da navegação visível. O filtro repetido de contactos devolveu HTTP 400.
