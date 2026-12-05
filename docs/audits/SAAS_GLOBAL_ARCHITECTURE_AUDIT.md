# Auditoria global da SaaS Platform

## Resumo executivo

O repositório contém um Core de identidade e workspaces, o módulo Developer com percursos próprios e Barber como primeira vertical comercial. Hairdresser e Dentist estão registados como chaves e permissões. A plataforma já suporta ativação de vários módulos por organização, mas as capacidades comerciais são consumidas através de Barber e da sua persistência. A barreira principal está nas dependências entre agenda, autoria, notificações e pagamentos. O vocabulário de barbeiro pode continuar na interface da vertical.

Recomenda-se manter o monólito modular e preparar, antes da Sprint 9, uma fronteira de leitura financeira com proveniência, autorização, reconciliação e testes isolados. O histórico de movimentos atual pode alimentar o caixa empresarial. A Sprint 10 depende da semântica dos indicadores e a 11 requer autoria pública, política de contacto e validação de concorrência. A arquitetura permite a sequência depois desses ajustes e sem uma conversão global de dados.

## Contexto, escopo e metodologia

- Repositório `SAAS-Platform`, branch efetiva `feature/barber-sprint-8`, HEAD `5149e6493eb38561239f666648b636b1265c0c25`. A branch esperada `feature/barber-sprint-9` não foi encontrada entre as branches locais. Existia um artefacto não rastreado em `artifacts/sprint-3-visual/`.
- Histórico de base `18bddb7` monorepo, `3c157fc` apps, `1072573` PostgreSQL, `c08048f` ambientes, `d881b88` qualidade, `3833fa5` auth, `e33e321` organizações e `fedd230` finalização da Sprint 3. Barber evoluiu em `6cb2a0f` (4), `f3bb6e9` (5), `f6707d4` (6), `a8e5708` (7), `5149e64` (8).
- Triangulação por histórico Git, documentação, rotas, guards, serviços, migrations, testes e scripts. A revisão estática suporta as conclusões arquiteturais. Verificações locais e limitações encontram-se abaixo. `apps/web/AGENTS.md` orienta alterações Next.js e a inspeção não requer alterações na aplicação.

## Inventário e modularidade

| Registo     | Estado e capacidades                                                                                                                                  | Dependência                                                                                                     |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Developer   | Implementado. Perfis internos e públicos, competências, experiência, educação, certificações, portfólio, CV, pesquisa, roadmaps, vagas e integrações. | Perfil por organização e utilizador. Google Calendar, GitHub e fornecedores opcionais nos fluxos de IA e vagas. |
| Barber      | Implementado. Base de empresa, profissionais, serviços, clientes, agenda, comunicação e registo de pagamentos/reembolsos.                             | Guards, snapshots e tabelas da vertical. Resend para entrega quando configurado.                                |
| Hairdresser | Registado. Chave e permissões reservadas.                                                                                                             | Sem implementação operacional identificada.                                                                     |
| Dentist     | Registado. Chave e permissões reservadas.                                                                                                             | Sem implementação clínica ou agenda própria identificada.                                                       |

Personal Trainer, Marketing, estética e outros segmentos são cenários de produto fora do catálogo atual. O inventário inclui 35 linhas de capacidades ou lacunas com aplicabilidade por segmento, na [matriz de reutilização](SAAS_MODULE_REUSE_MATRIX.md).

- **A · Core** — utilizadores, autenticação, sessões, segurança, membership, organizações, convites, atividade e ativação de módulos. A faturação e os direitos comerciais do SaaS são futuros.
- **B · Capacidades comerciais** — cliente, profissional, equipa delegada, catálogo, horários, agenda, calendário, comunicação e movimentos de caixa. Implementação atualmente materializada em Barber. Receitas/despesas gerais, analytics e agendamento público estão planeados.
- **C · Segmento** — portfólio, CV e competências Developer, experiência e termos Barber, extensões clínicas e de treino futuras.
- **D · Infraestrutura** — PostgreSQL, transações e locks, envio de email, fila e inbox, fuso, moeda, paginação e ficheiros. Ficheiros são especializados em Developer, fila operacional em Barber. Infraestrutura de armazenamento é transversal enquanto a sua autorização e finalidade seguem o domínio.

## Arquitetura atual e recomendada

O monorepo possui workspaces npm `apps/api` e `apps/web`. O manifesto reserva `packages/*`. A raiz centraliza lockfile, qualidade, Docker Compose, CI e documentação. A API NestJS é um monólito modular com repositórios TypeORM e SQL parametrizado onde o controlo transacional exige. Next, React, Tailwind, Base UI e Lucide suportam o frontend. A evolução recomendada mantém a implantação conjunta, introduz contratos tipados onde existe consumo real e conserva a proveniência do histórico. [Alternativas, diagramas Mermaid e plano incremental](SAAS_ARCHITECTURE_EVOLUTION_PLAN.md).

## Backend

- `app.module.ts:32–75` compõe configuração, TypeORM, auth, organizações, Developer e Barber. `main.ts:23–40` concentra CORS, cookies e validação. Os guards globais aplicam sessão, CSRF e throttling. Decorators marcam rotas públicas e requisitos de autorização. A revisão focou caminhos ativos e não encontrou evidência de acoplamento circular Nest por `forwardRef`.
- Auth e Sessions cobrem login, logout, verificação de email, recuperação, expiração e envio transacional. Organizations gere membros, convites, seleção, módulos e trilho de atividade. O acesso às organizações é reaproveitado por Developer e Barber.
- Developer divide perfis e registos, ficheiros, integrações, vagas, IA e roadmaps em serviços. Há áreas de responsabilidade amplas no serviço de perfis e no de integrações. Privacidade de perfil e ficheiro deve evoluir em conjunto.
- Barber separa base comercial, agenda, pagamentos, configurações de comunicação, templates, eventos, worker e webhook. `barber-scheduling.service.ts` concentra horários, disponibilidade, marcações, autorização por profissional e projeção financeira. `barber-notification-management.controller.ts:306–348` faz consultas de histórico diretamente no controller. É uma fronteira útil para separar transporte de consultas quando surgir outro consumidor.
- Guards, controllers de pagamento, serviços e constraints cooperam na autorização e integridade. O estado financeiro aparece em SQL e TypeScript, o que exige paridade explícita. [Inventário de problemas e referências](SAAS_AUDIT_FINDINGS.md).

## Frontend, UX e acessibilidade

Foram identificados 30 ficheiros de página do App Router. O App Router separa login, registo e recuperação, onboarding, convite, workspace, módulos, portal de cliente e perfis públicos. `workspace/[slug]/layout.tsx` e `workspace-shell.tsx` dão contexto e navegação. `auth-session.ts`, `auth-api.ts`, `workspace-api.ts` e rotas `app/api` concentram sessão e proxy para a API. Os componentes usam estado React local e contexto do workspace. Botões, campos monetários, formatação, shell, formulários e estados de carregamento são pontos naturais de composição.

Barber chega pelo workspace e reúne agenda, gestão e operação financeira numa superfície extensa. Indicadores operacionais ajudam a localizar tarefas, mas fluxos mais frequentes devem manter navegação direta e instruções orientadas à ação. Labels, alertas, `aria-describedby` e estado de carregamento estão presentes na agenda. A revisão estática não mede cliques, contraste efetivo, ordem de tabulação, leitores de ecrã, foco em modais ou regressões mobile. O HTML declara inglês, incluindo nas rotas Barber com interface em português. A inspeção autenticada atual ficou sem validação de ambiente isolado. O vocabulário comercial deve ser resolvido na apresentação por módulo, incluindo cliente/paciente e profissional/dentista, com contratos estáveis.

## Base de dados

O diretório de migrations contém 18 ficheiros versionados.

| Grupo de migrations   | Modelo, integridade e impacto                                                                                                                                                                                                                                                                                                                    |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `176273…` e `176290…` | Identidade, sessão, token, organização, membership, convite, atividade e configuração de módulo. Composição de utilizador/organização representa associação e delimita escopo. A chave de módulo tem lista fechada no esquema.                                                                                                                   |
| `176300…`–`176350…`   | Perfil Developer composto por tenant/utilizador, ID público único e registos filhos. FKs do perfil, checks de data, níveis, estados e disponibilidade, índices de pesquisa, ficheiros com metadados e tamanho, OAuth por membership e prefs de divulgação. Cascades de metadados requerem política de reparação da storagem externa à transação. |
| `176360…`–`176390…`   | Perfil empresarial por tenant, UUIDs de profissionais/serviços/clientes, relações explícitas e FKs compostas em caminhos importantes. Agenda com checks de tempo/estado e índices tenant/profissional/data. A alteração de histórico torna referências operacionais anuláveis e mantém snapshots de serviço, profissional e contacto.            |
| `176400…`–`176440…`   | Preferências e configurações por organização e profissional, retenção enumerada, fila e tentativas, branding, templates, horário anterior e inbox webhook. Índices para filas elegíveis, agenda e histórico. A identidade de eventos e o lease são parte da entrega confiável.                                                                   |
| `176450…`             | Métodos ativáveis, valores inteiros com checks, movimentos com moeda, referência ao original e integridade composta com marcação e método. Índices para queries por data, cliente, profissional, método e estado. Snapshots de montante devido e nome do método conservam contexto histórico.                                                    |

`synchronize:false` delega evolução a migrations explícitas. Locks da aplicação protegem conflitos na agenda; não foi demonstrado um limite de sobreposição ao nível do banco. As FKs compostas constituem defesa adicional à filtragem por tenant. O custo de partilhar fisicamente as tabelas é maior que o de partilhar contratos. A estratégia de compatibilidade e rollback está no [plano de evolução](SAAS_ARCHITECTURE_EVOLUTION_PLAN.md).

## Regras de negócio

| Tema                     | Regra observada e limite recomendado                                                                                                                                                                                                                                                                         |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Agenda                   | Duração por serviço de 1 a 1440 minutos no esquema. Passo inicial fixo de 15 minutos. Horários e exceções por profissional, configuração empresarial de fuso e fallback Lisboa. Manter duração, passo e recursos como políticas independentes. Casos de DST e fim de horário merecem validação por vertical. |
| Integridade              | Verificar conflito transacionalmente, respeitando a relação profissional–serviço e o escopo do cliente. Estados pendente, confirmado, concluído e cancelado. Transições internas explícitas. Manter regras de integridade comuns e políticas de confirmação pública configuráveis.                           |
| Clientes e profissionais | Telefone de cliente e validação de contacto precisam de semântica comum por canal. Associação de utilizador a profissional está ligada à membership. Delegação complementa os papéis organizacionais. Permitir requisitos verticais adicionais com autorização definida.                                     |
| Comunicação              | Templates e branding organizacionais, preferências profissionais, notificações por email e retenção em janelas discretas. Localização atual combina textos de produto e padrões portugueses. Variáveis permitidas, minimização de dados e escaping devem permanecer invariantes.                             |
| Dinheiro                 | Cêntimos inteiros, EUR na implementação e snapshots de obrigação. Reembolso refere movimento original. Preços e métodos configuráveis dentro de limites. Tendências e resultados só devem somar valores comparáveis por moeda.                                                                               |
| Retenção                 | Separar histórico comercial e financeiro, contactos em snapshots, inbox e logs por finalidades. Direitos e prazos exigem decisão do operador e validação especializada.                                                                                                                                      |

## Multi-tenancy

Uma organização pode ter um único módulo ou vários ativos. Um utilizador pode pertencer a várias organizações e ter relações profissionais independentes. Developer e Barber verificam as suas próprias fronteiras. Profissional associado em simultâneo a vários módulos comerciais e estabelecimentos não dispõe de um modelo comum implementado. Configuração organizacional, configuração por módulo e preferência profissional são níveis distintos. A estrutura atual não oferece uma entidade comercial única para empresas com barbearia, cabeleireiro e estética.

Num workspace misto, partilhar contacto comercial e identidade profissional apenas com associação explícita e quando a operação justificar. Preservar catálogo, marcação e notificações com a origem e o contexto de uso. Partilhar projeções financeiras conforme a unidade de caixa e as permissões. Prontuário, histórico de tratamentos e metadados clínicos exigem isolamento dedicado. Cruzar resultados por organização sem escopo de capacidade ampliaria o acesso de forma indevida.

## Financeiro

O produto regista pagamentos e reembolsos de clientes finais. Planos, cobrança de subscrição, mensalidades e direitos de faturação da plataforma ficam num domínio futuro separado. O método de pagamento é uma referência operacional, e o registo atual não representa captura em gateway. O histórico é aditivo pelas operações da API inspecionadas. Snapshots, transação de registo, locks, chave única de idempotência e verificação de montante/reembolso dão base defensiva. A eliminação permanente do tenant pode remover os movimentos por cascata. Definir retenção antes de ampliar o financeiro. A imutabilidade perante administradores de banco e a concorrência num banco ativo ficaram por verificar.

A Sprint 9 deve projetar o histórico pelo identificador de origem, somar recebimentos efetivos e subtrair reembolsos e despesas de caixa. Separar data de ocorrência, registo e período, conforme a finalidade. Exibir **resultado de caixa**, com valor positivo ou negativo. Lucro contabilístico depende de competência, reconhecimento e outros lançamentos fora do âmbito atual. Receitas avulsas e despesas não devem adquirir marcações artificiais.

## Segurança e privacidade

- **Autenticação e sessão:** Argon2id para palavras-passe e cookies HttpOnly, SameSite=Lax e Secure fora dos ambientes locais, expiração, tokens de ação e guard global. Rever a efetividade dos atributos e do transporte atrás do proxy em ambiente isolado.
- **CSRF, CORS e limites:** guard CSRF, origens configuradas, throttling global e encaminhamento pelo BFF. Validar origens, cabeçalhos, rate limiting distribuído e configuração de implantação antes de endpoints públicos.
- **Owner, Admin, Member:** o backend verifica membership e módulo. Owner/Admin obtêm direitos conforme os decorators. Member precisa de permissões e, em fluxos Barber, limitações de autoria ou responsabilidade. Gestão de métodos e reembolso têm verificações específicas. Permissões por capacidade e localização exigiriam aumentar o catálogo de escopo e manter restrições nos repositórios.
- **Entradas, injeção e XSS:** DTOs e validação global limitam propriedades. SQL parametrizado e escaping de templates são controlos observáveis nos caminhos inspecionados. A revisão não executou ataques ou validação exaustiva de cada endpoint.
- **Ficheiros, downloads e URLs públicas:** Developer diferencia perfil público, membros e proprietário. Ficheiros autorizados seguem finalidade e campos públicos. Validar content type, cache e retirada de publicação no proxy/CDN quando existir.
- **Webhooks e segredos:** inbox e validação de fornecedor protegem receção e deduplicação no desenho. Confirmar no ambiente isolado assinatura, retenção e observabilidade sanitizada. Configuração local, segredo operacional e chave de OAuth devem ter gestão independente.
- **Privacidade:** snapshots incluem telefone e podem conter email. Limitar exposição em exportações, logs, backups e fornecedores. Prever exportação por titular, anonimização operacional onde autorizada e restauração controlada. Validar papéis, base de tratamento, direitos, retenção e condições para dados de saúde com especialista conforme o mercado. [RGPD, texto oficial](https://eur-lex.europa.eu/eli/reg/2016/679/oj).

## Escala e operação

| Cenário             | Estimativa arquitetural e verificação necessária                                                                                                              |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 10 organizações     | Medir baseline de agenda, autenticação, envio e relatório com volume por organização e carga realista.                                                        |
| 100 organizações    | Observar tamanho dos resultados, N+1 de autorização, leases, atrasos e latência por tenant. Medir carga desproporcional de um cliente.                        |
| 1.000 organizações  | Validar planos de SQL e índices de relatórios, cardinalidade profissional, lock por organização, pool e filas sob concorrência.                               |
| 10.000 organizações | Medir distribuição de tenants, capacidade por worker, partilha de ficheiros, crescimento e restauração. Arquivo e projeções devem responder a dados de carga. |

A listagem de agenda pode crescer sem paginação. O dashboard executa contagens separadas. A fila usa lotes e `SKIP LOCKED`, possui índices e faz trabalho transversal nos resumos. A capacidade depende de distribuição, cardinalidade e latência dos fornecedores. Sem ensaio de carga ou `EXPLAIN` medido. O monorepo e monólito permanecem adequados neste estágio. A decisão de separar processos ou introduzir cache depende de evidência.

Compose diferencia os bancos local e de testes, com health checks de PostgreSQL. GitHub Actions define lint, format, typecheck, unitários, E2E, build, audit e scan de segredos. A CI tem divergência com o alvo esperado pelos E2E. `data-source.ts` carrega configuração declarada, executa migrations explícitas e depende do layout de ficheiros do ambiente. Antes de disponibilização, validar fluxo de release e restauração, backup, readiness, métricas e armazenamento durável em réplicas. O repositório evidencia qualidade e configuração local. Operação de produção, topologia, segredos e backups efetivos ficaram fora da validação.

## Testes e qualidade

Os E2E inspecionados cobrem auth, acesso multi-tenant e funções operacionais, inclusive pagamentos e migrations. O código de teste contém `TRUNCATE` e casos que executam `down()`. Acesso ao Docker foi recusado, a identidade do alvo não foi comprovada e os rollbacks foram proibidos no escopo. A contagem histórica de 35 E2E não é resultado desta auditoria. Os testes unitários de datas, guards, totais, ficheiros, templates e interfaces oferecem proteção localizada. Uma extração comercial precisa de testes HTTP e PostgreSQL isolados que cubram simultaneidade, autorização entre módulos, retries e paridade de histórico. Teclado, foco e layouts mobile precisam de validação visual autenticada.

| Verificação com npm.cmd | API                                                | Web                          |
| ----------------------- | -------------------------------------------------- | ---------------------------- |
| lint                    | 0 · aprovado                                       | 0 · aprovado                 |
| typecheck               | 0 · aprovado                                       | 0 · aprovado                 |
| test                    | 0 · 101 testes em 11 ficheiros                     | 0 · 60 testes em 5 ficheiros |
| format:check            | 0 · aprovado                                       | 1 · 50 ficheiros sinalizados |
| build                   | 0 · aprovado                                       | 0 · aprovado                 |
| E2E                     | Não executado · 35 casos identificados no ficheiro | Não aplicável                |

Total de testes executados: **161 aprovados e 0 falhas**. O frontend emitiu um aviso do Vite sobre futura mudança do carregador de configuração. Os 196 testes aprovados reportados historicamente incluem os E2E. Nesta execução, a comparação confirma as duas contagens unitárias e os 50 ficheiros de formatação. O Compose declara postgres-test em 127.0.0.1:5433, mas a consulta de identidade do servidor não foi realizada. A CI fornece uma configuração divergente e a suite valida o DataSource depois de inicializar a aplicação. O isolamento futuro deve ser confirmado antes do arranque da suite.

## Maturidade

Escala indicativa. 0–2 representa base ausente ou experimental, 3–4 capacidade parcial, 5–6 base funcional com lacunas de prontidão, 7–8 implementação consistente com proteções e 9–10 capacidade com evidência operacional e testes de risco. Quando a evidência essencial é visual ou externa, usa-se «Não avaliado».

| Dimensão                          |         Nota | Evidência                                                                         |
| --------------------------------- | -----------: | --------------------------------------------------------------------------------- |
| Arquitetura                       |            7 | Monólito modular e fronteiras explícitas.                                         |
| Modularidade                      |            6 | Catálogo multi-módulo com enum e guards por vertical.                             |
| Reutilização                      |            5 | Core e UI reaproveitáveis, composição operacional acoplada.                       |
| Regras de negócio                 |            6 | Checks e transições explícitos, políticas fixas de passo e moeda.                 |
| Backend                           |            7 | Serviços, DTOs, autorização e SQL transacional.                                   |
| Frontend                          |            6 | App Router e shell, elevada concentração em operações.                            |
| Base de dados                     |            7 | Migrations, FKs compostas e histórico.                                            |
| Segurança                         |            6 | Controlos defensivos observáveis, implantação e E2E pendentes.                    |
| Multi-tenancy                     |            6 | Membership múltipla, escopo e catálogo. Partilha comercial por desenhar.          |
| Gestão financeira                 |            5 | Movimentos e reembolsos por marcação.                                             |
| Escalabilidade                    |            5 | Índices e lease, com consulta por linha e sem medição.                            |
| Testes                            |            6 | Unitários e E2E implementados, isolamento local não confirmado.                   |
| Documentação                      |            7 | Guias por domínio e Sprint, divergência entre CI e suite.                         |
| Infraestrutura                    |            5 | Ambiente local e CI versionados, recuperação operacional por provar.              |
| UX/UI                             |            6 | Evidência estática de operações e navegação integrada.                            |
| Acessibilidade visual e assistiva | Não avaliado | Evidência estática de semântica, validação em browser indisponível.               |
| Preparação para expansão          |            5 | Terceiras verticais usam Core, capacidades exigem contratos.                      |
| Preparação comercial              |            4 | Primeira vertical funcional em código, falta evidência de operação e recuperação. |

## Problemas, dívida e próximas Sprints

Foram inventariados 12 problemas e oportunidades, com 0 P0, 4 P1, 7 P2 e 1 P3. A dívida prioritária é a vinculação do financeiro às marcações, seguida de ausência de uma execução E2E operável no contexto observado e da duplicação de políticas e consultas. [Inventário com evidências](SAAS_AUDIT_FINDINGS.md).

| Sprint                   | Dependências, partilha e riscos                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Ordem                                                                            |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| 9 · Financeiro           | Contrato de origem, escopo, data e moeda. Extrair leitura e semântica financeira para receitas, despesas e resultado. O adaptador Barber fornece pagamentos, reembolsos e snapshots. Risco de dupla contagem e interpretação contabilística.                                                                                                                                                                                                                                                                                                 | Após linha de base reproduzível e contrato.                                      |
| 10 · Relatórios          | Período civil local, estados e semântica de «vendido». Consultas reutilizáveis e dimensões por capacidade. Deixar métricas de ocupação e serviços próprias de cada vertical. Risco de agrupar moeda, cancelamentos e reembolsos de forma incorreta.                                                                                                                                                                                                                                                                                          | Após definir projeções da 9.                                                     |
| 11 · Agendamento público | Nome e telefone, sem conta ou pagamento, confirmação automática/manual por empresa. Contrato público com tenant explícito, seleção de disponibilidade, validação transacional e limites de abuso. Reaproveitar eventos com dados mínimos. Agendamento exige ator interno hoje. A configuração requireClientEmail tem valor predefinido falso, mas quando ativa impede guardar um cliente sem email (barber.service.ts:329–339). O envio por email também precisa de endereço. A política pública tem de decidir o tratamento dos dois casos. | Após decidir contacto, autoria, alteração/cancelamento e validação de segurança. |

O plano descreve Hairdresser, Dentist e Personal Trainer, opções de persistência e compatibilidade. [Plano de evolução e simulações](SAAS_ARCHITECTURE_EVOLUTION_PLAN.md).

## Decisões que necessitam de aprovação do proprietário

| Decisão                                           | Alternativas, impactos e recomendação                                                                                                                                                                                                                                                                                                                                           | Bloqueio                                            |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Qual é a unidade do caixa?                        | Caixa por workspace simplifica total. Centro de caixa por localização ou vertical suporta reconciliação, mas aumenta permissões e atribuição. Recomenda-se workspace com proveniência e dimensão opcional. Decidir data efetiva, moedas e visibilidade financeira.                                                                                                              | Sprint 9, para fechar regras do relatório.          |
| Quando um serviço conta como vendido?             | Marcação confirmada mede intenção, concluída mede execução e pagamento mede recebimento. Recomenda-se publicar séries com rótulos explícitos e definir a métrica do ranking.                                                                                                                                                                                                    | Sprint 10, para validar a regra do dashboard.       |
| Como funciona a política de contacto público?     | Nome/telefone aplicados de forma uniforme simplificam a jornada, mas exigem lidar com clientes sem email e entrega indisponível. Permitir email obrigatório por empresa altera a decisão de produto. Recomenda-se manter nome/telefone como mínimo público e decidir o comportamento em empresas que exijam email. Definir regras de confirmação, cancelamento e reagendamento. | Sprint 11.                                          |
| Quais entidades podem ser partilhadas e por quem? | Partilha por consentimento administrativo e propósito reduz duplicação. Isolamento por módulo simplifica fronteiras, com custo de sincronizar. Recomenda-se partilha seletiva de contactos comerciais e dirigentes com acesso explícito, mantendo domínio clínico isolado.                                                                                                      | Segundo módulo comercial ou clínico.                |
| Que retenção e recuperação o produto promete?     | Janelas por finalidade limitam exposição. Janelas uniformes são mais simples e podem conflitar com finalidades do histórico. Definir metas de perda e reposição conforme operação e validação legal.                                                                                                                                                                            | Antes de lançamento comercial e tratamento clínico. |

## Limitações e veredito

A auditoria refere-se ao HEAD disponível da Sprint 8. Os builds pedidos regeneraram outputs locais ignorados pelo Git. O Nest CLI tem deleteOutDir ativo e a execução pode ter substituído outputs anteriores em apps/api/dist. Base em execução, planos SQL medidos, CI remota, dependências em fornecedores, acessibilidade assistiva, implantação e retenção operacional exigem evidência adicional. As prioridades e estimativas de escala não são certificação. A sequência 9 → 10 → 11 é viável após os controlos de entrada financeira e de testes. O modelo híbrido permite avançar com o legado intacto enquanto cada fronteira é validada pelo seu primeiro consumidor.

**B — ARQUITETURA APTA COM AJUSTES INCREMENTAIS**
