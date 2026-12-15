# Sprint 15 — relatório de revisão local

## Estabilização técnica de 15 de dezembro de 2026

**B — âmbito local revisto concluído.** Esta secção prevalece sobre o histórico. Não há autorização comercial. A recuperação financeira autónoma e a cobertura complementar por objeto foram transferidas por decisão de âmbito e continuam por implementar ou validar.

### Funcionalidades concluídas

- **Stripe.** Mantida a reconciliação autorizada. A primeira chamada pesquisa a conta correta e só vincula uma sessão inequívoca. Uma pesquisa inconclusiva grava revisão e evento na mesma transação. Não gera cobrança nem transferência. O driver PostgreSQL devolve um par de linhas e contagem em UPDATE, mesmo com zero alterações. Em commerce/recovery.ts, connect-orders.ts e distribution.ts a consulta passou a devolver apenas identificadores atualizados através de SELECT. Uma corrida perdida não regista associação nem devolve o checkout. Uma resposta de criação tardia não reabre ordens em revisão. Nenhum temporizador financeiro.
- **Comunicação.** A migração 1765900014000-VerificationRetry acrescenta a fila PostgreSQL do OTP solicitado na reserva pública. notifications/verification-retry.ts substitui a função temporária em memória. Destino, código e remetente ficam cifrados com AES-GCM e vinculados a organização, fluxo, canal e referência. As réplicas precisam da mesma chave de verificação. A fila de notificações existente pressupõe uma concessão de dez minutos e reexecução após expirar, incompatíveis com o OTP de cinco minutos e com um envio de resultado incerto. Reutilizou-se a seleção concorrente por FOR UPDATE SKIP LOCKED numa tabela própria.
- **Continuidade.** public-booking/booking-delivery.ts grava envio e tentativa na mesma transação local. notifications/receipts.ts grava recibo autenticado e classificação na mesma transação, mesmo que o callback preceda o registo local. Quando a entrega está ativada, o consumidor consulta a fila de cinco em cinco segundos. Só os códigos temporários 30001 e 30003 permitem uma tentativa adicional. Confere fluxo solicitado, organização, página, módulo, canal, preferência e remetente, telefone por confirmar, tentativas e margem de 30 segundos. O pedido público autoriza apenas este código e canal. Não se infere consentimento promocional. Uma recusa ou entrega registada impede repetição.
- **Limite de recuperação.** Antes da reserva da tentativa, qualquer réplica pode assumir o trabalho persistido. Ao reservar, elimina o conteúdo cifrado da linha. Se o processo cair depois disso, a tentativa passa a não confirmada após um minuto, sem repetir um envio potencialmente aceite. Pode ser necessário pedir novo código. A expiração também elimina o conteúdo durante o processamento da fila. A prova local usa consumidores concorrentes sobre a mesma base e simula interrupção por estado persistido. Não incluiu reinício físico de dois servidores nem envio real.

### Validações aprovadas e diagnóstico

- E2E apenas em saas_auth_test, 127.0.0.1:5433. O cenário original passou isolado em 108,47 s. O primeiro grupo após a separação passou, mas a primeira suíte de 62 casos voltou a atingir o limite no portal após 19 sucessos. A leitura simultânea de diagnóstico contou uma ligação e uma leitura posterior confirmou zero. O ensaio da fila também detetou um conflito entre char(64) e text, corrigido antes da aprovação.
- Havia cerca de 321 MiB livres no ensaio isolado e 277 MiB na primeira suíte, com compressão de memória, editor e Docker ativos. A amostra do portal mostrou cinco ligações sem sessão bloqueadora. Não se demonstrou consulta lenta dominante, esgotamento do pool, acumulação de ligações ou uma causa única de sistema. O cenário acumulava preparação e dezenas de pedidos independentes. Supertest abria e fechava o servidor para cada pedido. O teste agora reutiliza um único servidor em loopback até app.close() e separa os fixtures. Mantiveram-se as verificações de acesso, entradas privadas e publicadas e cinco pedidos concorrentes de limites comerciais.
- Em apps/api/test/app.e2e-spec.ts, contactos 24,07 s, tarefas e relatórios 60,04 s, orçamentos e pagamentos 42,57 s e portal revogável 40,84 s. A prova dirigida da fila passou em 45,31 s com duas chamadas concorrentes, inserção duplicada, interrupção, expiração e preferência desativada. A assinatura e as notificações repetidas passaram em 19,73 s.
- **npm run test:e2e passou 63/63 numa única execução em 2092,19 s**, código 0 e zero ligações residuais. Configuração normal, sem alterações de timeout ou de concorrência. Formatação dos ficheiros alterados, lint da API com avisos, typecheck, 162/162 testes unitários em 28 ficheiros e build da API aprovados. A nova migração foi aplicada pela preparação E2E. Não se repetiram os ensaios autónomos anteriores.
- Evidência reutilizada do frontend inalterado, 63/63 testes e build. Sem alterações de dependências, a auditoria anterior registou 11 ocorrências moderadas com desenvolvimento e zero sem desenvolvimento.

### Autorizações e requisitos obrigatórios da Sprint 17

O [inventário](SAAS_SPRINT_15_AUTHORIZATIONS.csv) tem 342 operações, 306 com sessão e 36 públicas. Por âmbito são 240 organizacionais, 32 de conta, 32 de plataforma, 13 públicas gerais, 6 eventos verificados, 2 de credenciais de projeto, 5 de portal, 2 com associação no serviço e 10 de organização ou módulo publicado. A revisão do inventário, a regressão das operações registadas e as provas específicas não identificaram nova falha de autorização pendente. **A auditoria integral continua aberta.**

1. Sprint 17 deve completar a classificação por objeto e as provas de acesso, revogação e ausência de efeitos laterais nas rotas restantes. Bloqueio obrigatório antes de lançamento.
2. Sprint 17 deve tratar a recuperação financeira autónoma avançada. Continua ausente. Bloquear lançamento de qualquer fluxo que dependa dela até validação e aprovação dos efeitos financeiros.

### Validações externas e bloqueios de lançamento

Permanecem obrigatórios os ensaios oficiais de Stripe, Twilio, Resend, OpenAI, GitHub e GitLab, armazenamento externo privado, ClamAV real, configuração da infraestrutura e chaves partilhadas, revisão jurídica e decisões de repartição, reversão e cobrança de taxas descritas abaixo. Manter controlos de ativação fechados nos fluxos afetados. Confirmar em ambiente de homologação o comportamento entre réplicas e a entrega efetiva.

### Revisão de PR

Sem bloqueio técnico local identificado para revisão no âmbito acordado. Não foi criado PR. Os ensaios de fornecedores e os requisitos transferidos não estão aprovados por esta validação.

## Histórico anterior à estabilização

## Seis bloqueios em 15 de dezembro de 2026

**C — requisitos locais e validação integral em aberto.** Esta revisão prevalece sobre o histórico. Branch `feature/integrations-sprint-15`. Os caminhos de código seguintes são relativos a `apps/api/src`, salvo indicação em contrário.

1. **Ordens sem referência.** O endpoint de reconciliação em commerce/connect.controller.ts chama commerce/recovery.ts para obter a reserva da organização e consultar páginas de sessões na conta conectada central ou na plataforma. Exige referência única, modo de pagamento, teste, EUR e montante exato. Pesquisa limitada a dez páginas, com margem temporal sobre a janela de idempotência. Ausência, ambiguidade, paginação incompleta ou erro ficam em revisão. A atualização condicional e o evento deduplicado partilham a transação. commerce/connect-orders.ts e distribution.ts impedem reabertura em revisão. Os contratos em commerce/closure.spec.ts cobrem paginação, divergência, duplicação, timeout e isolamento. A primeira chamada associa a referência e devolve reconciled=false. A seguinte usa a reconciliação existente. A revisão automática rejeitou o temporizador que também poderia executar liquidações. Falta a descoberta sem intervenção do operador. Uma execução automática com efeitos financeiros exige autorização explícita. Não houve operação real.

2. **Falha tardia.** notifications/receipts.ts, public-booking/booking-delivery.ts, public-booking/public-booking-identity.service.ts e commerce/channels.ts. Uma falha Twilio 30001 ou 30003 permite no máximo uma nova tentativa do OTP solicitado, sem mudar canal ou remetente. O código verifica organização ativa, fluxo ainda válido, telefone por confirmar, preferência e limite. Uma reserva única no histórico impede repetição. Recusa, entrega anterior, falha permanente e resultado desconhecido não originam envio. Resend mantém a gestão do atraso no fornecedor. Os testes simulam callbacks repetidos, entrega, falha permanente e perda de autorização. A referência à tentativa fica em memória até quatro minutos, limitada a mil entradas. Reinício, callback precoce ou noutra réplica podem impedir recuperação. Falta coordenar o pedido entre instâncias sem persistir códigos em claro e provar revogação de consentimento individual quando aplicável. Não há reenvio automático de links privados.

3. **IA.** commerce/closure.spec.ts e commerce/support-ai.ts. Testes de instruções forjadas, campos inválidos, privacidade, padrões de credenciais, orçamento recusado antes de acesso à rede, organização alheia e perda de autorização nas quatro finalidades antes de guardar. Respostas de orientação com padrões sensíveis reconhecidos passam a usar a resposta de segurança. A filtragem por padrões não garante deteção universal. Provas com dados sintéticos e sem utilização paga.

4. **Disponibilidade.** commerce/availability.ts, commerce/monitoring.ts e apps/web/src/app/super-admin/support/monitoring.tsx. A leitura administrativa inicia verificações GET independentes de atividade comercial, sem credenciais, com cache local de um minuto, sem redirecionamentos e com limite de 3,5 s. São verificados os pontos de acesso de Stripe, Twilio, Resend, OpenAI, GitHub e GitLab. Configuração ausente não produz pedido. HTTP 5xx indica indisponibilidade, ausência de resposta ou resposta inesperada fica desconhecida. HTTP 200 público ou 401 esperado em rota protegida demonstra apenas resposta do ponto de acesso. Não comprova saúde funcional da conta. A data corresponde à tentativa, sem histórico persistente de sondas. Contratos sintéticos e scripts/sprint-15-visual.cjs --availability aprovados a 390 e 1366 px em `artifacts/sprint-15-blocos-1797302092348`.

5. **Autorização por objeto.** scripts/sprint-15-authorizations.cjs e [inventário de 342 operações](SAAS_SPRINT_15_AUTHORIZATIONS.csv). Doze entradas têm referências específicas a casos de ordens, movimentos, reconciliação, CSV, suporte, privacidade, IA e projetos. Em apps/api/test/app.e2e-spec.ts dois titulares consultam a mesma ordem nos seus próprios espaços. O titular vê o movimento de 500 cêntimos e o outro recebe listas vazias. O inventário ainda não distingue individualmente todas as operações restantes sem objeto das que necessitam de provas adicionais. Falta cruzar os testes de serviços com cada rota aplicável e provar rejeição e ausência de mutação para identificadores subordinados, incluindo ficheiros e documentos. Não se atribuiu aprovação por mera presença de guardas.

6. **Estabilidade.** Mantidas as cinco ligações preparadas e os cinco pedidos concorrentes. Os dois cenários dirigidos passaram em 154,31 s. A execução integral normal em 127.0.0.1:5433 passou o cenário concorrente e parou após 16 sucessos no portal de projetos freelance, apps/api/test/app.e2e-spec.ts linha 1467. Timeout de 120 s, 42 casos sem execução, duração total de 859,80 s. O encerramento registou Driver not Connected e ficaram zero ligações na base isolada. Não se demonstrou falha de ligação como causa do timeout. Falta medir as etapas do cenário longo e corrigir o custo identificado antes de nova passagem integral normal. Não se alteraram limites nem concorrência.

### Validação desta revisão

Contratos dirigidos 25/25 em 97,38 s. Formatação, lint com avisos, typecheck, backend 161/161, frontend 63/63 e build aprovados. E2E integral reprovado. npm audit devolveu 1 com 11 ocorrências moderadas e npm audit --omit=dev devolveu 0 sem ocorrências. npm ls --depth=0, inventário e git diff --check aprovados. Sem repetição autónoma de backup, restauro, migrações ou Gitleaks. Mantêm-se os bloqueios de lançamento da secção de fornecedores e decisões abaixo, independentes da classificação técnica.

## Histórico até 14 de dezembro

## Conclusão dos cinco blocos em 14 de dezembro de 2026

**C — faltam validações locais e cobertura de operações sensíveis.** Esta secção e a abertura da [matriz](SAAS_SPRINT_15_IMPLEMENTATION.md) prevalecem sobre o histórico. O resultado de 57/57 pertence à versão anterior. Sem autorização de lançamento.

### 1. Implementado e validado localmente

Os caminhos de backend abaixo partem de `apps/api/src`. Cada migração está em `database/migrations`. Os testes de contrato usam respostas sintéticas. Nenhum resultado comprova liquidação ou entrega real.

| Bloco         | Ficheiros desta execução                                                                                                                                                                                                  | Comportamento e evidência dirigida                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pagamentos    | commerce/distribution.ts, distribution.spec.ts, connect.controller.ts, connect-orders.ts, external-projects.module.ts, provider-boundaries.spec.ts e 1765900010000-Distribution.ts                                        | Modelo central direto e checkout de plataforma individual ou repartido. Confirma titular ativo, reserva a ordem, consulta o estado Stripe, associa transferências à cobrança e regista movimentos por referência única. Nova tentativa verifica transferências existentes para recuperar falhas parciais. Comissão de 2%, parcela profissional em cêntimos e validação do saldo após taxas. 13/13 em distribution, provider-boundaries e connect. |
| Comunicação   | notifications/receipts.ts e receipts.spec.ts, public-booking/booking-delivery.ts, commerce/channels.ts, commerce/commerce.module.ts, 1765900011000-Receipts.ts e apps/api/test/app.e2e-spec.ts                            | Verificação da assinatura Twilio por URL e formulário e da Resend sobre corpo original. Associação à organização pelo envio registado. Chave por fornecedor, referência e estado impede duplicação. A vista privilegia o estado mais avançado. Mantidos limites e regras de remetente. 2/2 unitários e 1/1 E2E.                                                                                                                                   |
| IA            | commerce/guide-context.ts e guide-context.spec.ts, commerce/support-ai.ts, 1765900012000-GuideHistory.ts, apps/web/src/app/subscription/{actions.ts,page.tsx,support-form.tsx}, workspace/[slug]/developer/page.tsx e E2E | Apoio com respostas predefinidas e encaminhamento humano. Projeto, estudos, entrevista e recrutamento usam seleção autorizada, competências filtradas, orçamento e revalidação de acesso. Sem ferramentas de escrita, candidatos ou decisão de seleção. Histórico opcional limitado às respostas ainda acessíveis. 9/9 em guide-context, support-ai e provider-boundaries.                                                                        |
| Monitorização | commerce/monitoring.ts e monitoring.spec.ts, commerce/commerce.module.ts, commerce/support.ts, 1765900013000-Checks.ts, apps/web/src/app/super-admin/support/{page.tsx,monitoring.tsx} e .github/workflows/ci.yml         | Acesso administrativo protegido, consumo, limites, sinais de abuso, falhas e incidentes observados. Resultados semanais e mensais assinados com janela de cinco minutos e deduplicação por execução e tentativa. Sem dados, o painel indica ausência de evidência. 2/2 em monitoring.                                                                                                                                                             |
| Autorizações  | organizations/organizations.controller.ts, auth/guards/shared-limits.guard.ts, apps/api/test/app.e2e-spec.ts, scripts/sprint-15-authorizations.cjs, docs/SAAS_SPRINT_15_AUTHORIZATIONS.csv e SAAS_SECURITY_AUDIT.md       | Perfis explícitos na alteração e desativação da organização, limites partilhados de onboarding e teste dos handlers registados. 2/2 E2E dirigidos. Das 342 operações, 36 públicas e 306 com sessão, incluindo 240 organizacionais, 32 administrativas com três guardas, 5 de MFA e 29 de conta.                                                                                                                                                   |

### 2. Implementado, aguardando validação oficial do fornecedor

| Requisito                | Limite da evidência e ação obrigatória antes de produção                                                                                                                                                                                                            |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stripe Billing e Connect | Sem conta oficial de ensaio ligada. Verificar assinaturas, renovação, cancelamento, onboarding, capacidades, taxas, saldos, transferências e reversões em Stripe Test. Reproduzir notificações da plataforma e das contas conectadas separadamente.                 |
| Resend                   | Sem domínio e entrega verificados. Confirmar entrega, rejeição e repetição assinada contra uma mensagem de teste.                                                                                                                                                   |
| Twilio                   | Sem remetentes e modelos validados. Confirmar SMS e WhatsApp, números próprios e do SaaS, falhas e assinatura na URL pública exata.                                                                                                                                 |
| OpenAI                   | Sem ensaio remoto. Verificar qualidade, recusas, custo e minimização nos cinco contextos com dados fictícios.                                                                                                                                                       |
| GitHub e GitLab          | Sem aplicações OAuth oficiais ligadas. Validar em cada fornecedor consentimento, escopos mínimos, renovação, revogação e sincronização do projeto autorizado.                                                                                                       |
| Armazenamento externo    | Sem ambiente privado contratado e configurado. Demonstrar negação anónima, expiração de links, isolamento e quarentena no destino real.                                                                                                                             |
| ClamAV real              | Memória insuficiente para ensaio fiável nesta máquina e imagem indisponível na verificação anterior. Manter quarentena sem resultado limpo. Validar assinaturas atualizadas, ficheiro limpo, EICAR e indisponibilidade num ambiente isolado com memória suficiente. |
| Infraestrutura           | Sem ativação de ambiente remoto. Configurar destinos de callback, segredos, alertas e MAINTENANCE_CHECK_URL e MAINTENANCE_CHECK_KEY. Confirmar receção de ambas as periodicidades e registar a revisão humana.                                                      |

### 3. Dependente de decisão comercial ou revisão jurídica

- No modelo individual, a taxa suportada pelo estabelecimento é uma dívida registada em `fee_due`. Aprovar instrumento e mandato de cobrança antes de implementar liquidação automática. A dívida registada não prova pagamento.
- Aprovar responsabilidade pelos saldos negativos, montante profissional acordado, repartição de perdas por disputa e reembolso parcial e autorização de reversão integral. Sem aprovação, conservar a revisão manual e os controlos de ativação fechados. Não foi definida percentagem interna.
- Rever termos do processamento financeiro, subcontratantes, transferência de dados, bases de licitude, histórico de IA e retenção. Manter trial, retenção e planos vigentes até decisão expressa.

### 4. Implementação local incompleta

| Bloco         | Código ou prova em falta, consequência e intervenção                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pagamentos    | A recuperação consulta referências conhecidas. Se a criação remota ficar sem resposta e sem referência local, falta um reconciliador de reservas órfãs que procure a ordem por metadados e sinalize ambiguidades antes de permitir novo checkout. Repetir cegamente após expirar a idempotência pode duplicar cobranças. Adicionar teste de interrupção nesse ponto.                                                                                |
| Comunicação   | Os recibos guardam o histórico e o canal resume o estado mais recente. Uma falha tardia não desencadeia reenvio automático de OTP. A fila de correio e os limites de novos pedidos continuam ativos. Para recuperação automática segura, distinguir falha definitiva de resultado desconhecido e testar validade do código e orçamento antes de reemitir.                                                                                           |
| IA            | A base de suporte é estática. Os testes de autorização e filtragem não demonstram resistência de todas as respostas a instruções maliciosas. Faltam casos adversariais por finalidade e de perda de acesso durante a geração, com prova de ausência de gravação ou divulgação.                                                                                                                                                                      |
| Monitorização | O estado observado só reflete atividade interna. Uma integração sem tráfego pode estar indisponível. Faltam sondas sem efeitos comerciais e teste de expiração da última observação para distinguir indisponibilidade de ausência de dados. O resultado do CI também não comprova revisão humana de custos e privacidade.                                                                                                                           |
| Autorizações  | O [inventário](SAAS_SPRINT_15_AUTHORIZATIONS.csv) e os testes dos guardas verificam a entrada no controlador. A associação simulada não exercita todas as consultas de objetos subordinados. Para fechar a [auditoria](SAAS_SECURITY_AUDIT.md), associar a cada operação sem prova direta um caso com duas organizações e perfis distintos, incluindo objetos financeiros, ficheiros, CSV e suporte. Verificar também ausência de efeitos laterais. |

### Validação consolidada

Formatação aprovada após correção de distribution.spec.ts, lint, typecheck e build aprovados. Backend 146/146 em 27 ficheiros e frontend 63/63 em seis. Build com um trabalhador. Auditoria npm com dependências de desenvolvimento devolveu código 1 pelas 11 ocorrências moderadas já analisadas abaixo. Sem altas ou críticas. Auditoria sem desenvolvimento, npm ls --depth=0, verificação do inventário e git diff --check devolveram 0.

Em 127.0.0.1:5433, a primeira execução parou no cenário financeiro após dois sucessos e a segunda no portal de projetos após 16. Os limites de 120 segundos foram mantidos. Ambas terminaram sem ligações residuais. O cenário variável e a pressão de memória são compatíveis com contenção local, sem prova de causa única. A terceira execução usou um trabalhador em threads e synchronous_commit=off apenas nas sessões de teste, com menor garantia de durabilidade em caso de queda. Não se alterou a configuração persistente.

Na terceira tentativa o portal voltou a exceder 120 s após 16 sucessos. A confirmação assíncrona foi abandonada. Em diagnóstico com teto temporário de 600 s por cenário, o teste de cinco criações concorrentes devolveu dois sucessos e três erros de ligação após seis cenários aprovados. O fixture em apps/api/test/app.e2e-spec.ts preparava apenas duas das cinco ligações. Passou a abrir as cinco sequencialmente, verificando base e utilizador em cada uma e libertando-as no finally. Mantiveram-se o tamanho do pool, as cinco chamadas concorrentes e os limites do projeto. Isoladamente, o teste passou em 38,31 s com os limites originais.

Após essa correção, 25 cenários passaram em sequência, incluindo portal em 102,42 s e pagamentos e reembolsos em 124,65 s. A preparação do 26.º excedeu 60 s no TRUNCATE em cascata. Os 34 restantes passaram em 2260,32 s numa execução separada com teto de diagnóstico de 600 s por teste e 180 s por preparação. **59 casos com sucesso funcional em dois grupos, sem aprovação integral nos limites originais.** Zero ligações residuais. Falta medir a limpeza em ambiente sem pressão de memória e repetir a suíte normal. Não se alterou o timeout de ligação.

As quatro novas migrações foram aplicadas, revertidas e reaplicadas num esquema aleatório da base de teste, com três tabelas mínimas de referência. Foram observados 7, 0 e 7 objetos adicionais. A transação foi revertida e a ausência do esquema confirmada. Não se repetiram os ensaios autónomos de backup, restauro ou Gitleaks.

Na terceira tentativa o portal voltou a exceder 120 s após 16 sucessos. A confirmação assíncrona foi abandonada. Em diagnóstico com teto temporário de 600 s por cenário, o teste de cinco criações concorrentes devolveu dois sucessos e três erros de ligação após seis cenários aprovados. O fixture em apps/api/test/app.e2e-spec.ts preparava apenas duas das cinco ligações. Passou a abrir as cinco sequencialmente, verificando base e utilizador em cada uma e libertando-as no finally. Mantiveram-se o tamanho do pool, as cinco chamadas concorrentes e os limites do projeto. Isoladamente, o teste passou em 38,31 s com os limites originais.

Após essa correção, 25 cenários passaram em sequência, incluindo portal em 102,42 s e pagamentos e reembolsos em 124,65 s. A preparação do 26.º excedeu 60 s no TRUNCATE em cascata. Os 34 restantes passaram em 2260,32 s numa execução separada com teto de diagnóstico de 600 s por teste e 180 s por preparação. **59 casos com sucesso funcional em dois grupos, sem aprovação integral nos limites originais.** Zero ligações residuais. Falta medir a limpeza em ambiente sem pressão de memória e repetir a suíte normal. Não se alterou o timeout de ligação.

As quatro novas migrações foram aplicadas, revertidas e reaplicadas num esquema aleatório da base de teste, com três tabelas mínimas de referência. Foram observados 7, 0 e 7 objetos adicionais. A transação foi revertida e a ausência do esquema confirmada. Não se repetiram os ensaios autónomos de backup, restauro ou Gitleaks.

Verificação visual com scripts/sprint-15-visual.cjs --blocks e dados sintéticos. Após timeout do Chrome em Network.setCookie, a repetição passou nas três interfaces (Assinatura, Suporte administrativo e Developer) a 390 e 1366 px, com conteúdo esperado e sem excesso de largura. Seis PNG e synthetic.json em `artifacts/sprint-15-blocos-1797268073606`. Esta prova cobre apresentação e não substitui a navegação com serviços oficiais.

## Histórico preservado das execuções anteriores

## Revisão final dos bloqueios locais — 14 de dezembro de 2026

**C — implementação local incompleta.** O bloqueio E2E foi resolvido nesta máquina. O resultado não autoriza PR ou lançamento comercial. Esta secção prevalece sobre as execuções anteriores. A [matriz](SAAS_SPRINT_15_IMPLEMENTATION.md) detalha por requisito o motivo da pendência, o impacto e a ação necessária.

### 1. Implementado e validado localmente

- Cenário CSV isolado aprovado em 128,60 s. Cenário novo de autorizações aprovado em 178,62 s. Seis testes novos de contratos em 31,51 s com fornecedores substituídos por duplos em memória.
- [Inventário estático de 333 operações](SAAS_SPRINT_15_AUTHORIZATIONS.csv) com verificação de alterações no CI. A [auditoria](SAAS_SECURITY_AUDIT.md) descreve os perfis, verificações por serviço e limites da evidência.
- A paginação da API externa ordenava o alias textual de id enquanto aplicava o cursor em bigint. Foram devolvidas páginas de 50, 50 e 6 em vez de 50, 50 e 17. A consulta e o histórico de pagamentos ordenam agora pela coluna numérica. O teste força a passagem de 18 a 19 dígitos, rejeita overflow e compara 117 eventos distintos em dois projetos.
- A migração ConnectOrders1765900009000 foi validada num esquema isolado da ligação de teste. A sequência up/down/up produziu 2/0/2 tabelas. A transação foi revertida e a ausência do esquema confirmada. Código 0. Uma interrupção de comunicação obrigou a recolher novamente o resultado desta migração. Não foram repetidos o backup, restauro, rollback das migrações anteriores ou Gitleaks.

### 2. Implementado, aguardando validação oficial do fornecedor

As operações delimitadas na matriz incluem cancelamento no fim do período no Stripe Test, checkout direto central PT por cartão, leitura de estado canónico da sessão e taxas, verificação de reservas com Twilio e Resend, sincronização do nome de projeto público próprio, renovação OAuth condicional e guia OpenAI por competência. Não houve chamadas comerciais, pagamentos, envios reais ou certificação de entrega. Os testes unitários de contratos não cobrem todo o percurso da integração.

Referências técnicas usadas na implementação incluem [Checkout direto da Stripe](https://docs.stripe.com/connect/direct-charges.md?platform=web&ui=stripe-hosted), [Messages da Twilio](https://www.twilio.com/docs/messaging/api/message-resource), [templates WhatsApp](https://www.twilio.com/docs/whatsapp/tutorial/send-whatsapp-notification-messages-templates), [Resend](https://resend.com/docs/api-reference/emails/send-email), [GitHub](https://docs.github.com/en/rest/repos/repos) e [GitLab](https://docs.gitlab.com/api/projects/).

### 3. Dependente de decisão comercial ou revisão jurídica

Faltam aprovar as transições Free/trial e retenção, a distribuição interna e responsabilidades financeiras, o fornecedor de mensagens e respetivo custo, o âmbito de acesso a projetos privados e a revisão de privacidade. Twilio é uma opção técnica desativada por omissão. O envio de códigos requer BOOKING_DELIVERY_ENABLED, ambiente staging ou production, configuração Resend/Twilio, preferências da organização e, para WhatsApp, consentimento e template aprovado. Nenhuma contratação foi efetuada.

### 4. Implementação local incompleta

Falta demonstrar autorização por objeto em toda a superfície da API, completar o Connect individual e repartido, recuperar reservas financeiras interrompidas, consolidar reembolsos, disputas e saldos, ativar métodos elegíveis, tratar callbacks de entrega, orçamentos e lembretes, aprofundar IA contextual e sincronização, implementar o ciclo de incidentes e pedidos de privacidade e expor as novas operações nas interfaces. A validação real do ClamAV permanece obrigatória. Não havia imagem local e a memória livre era insuficiente para executar o daemon com as assinaturas. Ficheiros sem verificação positiva continuam bloqueados.

### Evidência de execução e isolamento

O diagnóstico Windows mediu inicialmente 285 644 KiB livres em 3 825 804 KiB e, durante a investigação, 127 504 KiB livres. O PostgreSQL estava saudável com limite de 100 ligações. A única sessão inicial era a de diagnóstico. O teste confirmou o serviço postgres-test, 127.0.0.1, porta 5433, saas_auth_test e saas_test. Durante a suíte foram observadas cinco sessões, uma ativa e quatro à espera do cliente. No final não restavam ligações de aplicação. Não se demonstrou esgotamento do limite do servidor. O timeout de abertura observado anteriormente é compatível com pressão de memória e elevada latência, sem prova de causa única.

O pool de testes conserva ligações durante a suíte. Dois runners são preparados e devolvidos ao pool antes dos fixtures. O encerramento do DataSource é verificado após app.close(). Os utilizadores sintéticos previamente verificados são inseridos com Argon2id de 4096 KiB e paralelismo 1. O login continua real. Os testes próprios de registo, verificação e recuperação mantêm a configuração da aplicação. Não foram aumentados os timeouts dos testes ou da ligação nesta revisão.

| Validação sequencial                                          | Resultado                                                                                                   |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Formatação, lint e typecheck                                  | 0 em cada comando                                                                                           |
| Unidade API                                                   | 138/138, 23 ficheiros, 241,38 s                                                                             |
| Unidade frontend                                              | 63/63, 6 ficheiros, 26,68 s                                                                                 |
| Build dos workspaces                                          | 0 com LOCAL_LOW_MEMORY_BUILD=1, RAYON_NUM_THREADS=1, UV_THREADPOOL_SIZE=2                                   |
| Primeiro E2E completo, interrupção na primeira falha          | 9 passaram, 1 falhou na paginação, 47 não executados, 671,57 s, código 1                                    |
| npm audit incluindo desenvolvimento                           | 11 moderadas, 0 altas e críticas, código 1. Duas causas em minimatch e dependentes. Sem atualização forçada |
| npm audit --omit=dev                                          | 0 ocorrências, código 0                                                                                     |
| npm ls --depth=0, git diff --check, verificação do inventário | 0 em cada comando                                                                                           |
| Repetição após alteração SQL                                  | 3 passaram, 1 excedeu 120 s no teste de quotas, 53 não executados, 344,87 s, código 1                       |
| Suíte completa após otimização de fixtures                    | **57/57 em 2122,45 s, código 0**                                                                            |
| Após as correções                                             | Prettier e ESLint nos dois ficheiros alterados, typecheck e build da API, todos com código 0                |

O resultado E2E final corresponde a uma execução integral. Os controlos anteriores não foram todos repetidos após a correção. A árvore de dependências permaneceu inalterada. Não houve alterações nas interfaces nesta revisão nem novas capturas. Permanecem preservadas as evidências anteriores.

### Alterações desta revisão

Os ficheiros novos incluem scripts/sprint-15-authorizations.cjs, docs/SAAS_SPRINT_15_AUTHORIZATIONS.csv e, em apps/api/src, commerce/connect-orders.ts, commerce/provider-boundaries.spec.ts, database/migrations/1765900009000-ConnectOrders.ts e public-booking/booking-delivery.ts. As alterações adicionais abrangem CI, ligação PostgreSQL, fixtures E2E, limites partilhados, pagamentos Barber, Connect, Billing, projetos externos, privacidade, suporte, IA, ficheiros e integrações Developer, reservas e documentação. Branch feature/integrations-sprint-15 em 8f24858, sem commit, push, merge, PR ou deploy.

## Histórico da execução anterior

## Resultado da continuação de 14 de dezembro de 2026

**C — validação local incompleta.** Não aprovar para PR ou produção. Este bloco e a [matriz atualizada](SAAS_SPRINT_15_IMPLEMENTATION.md) prevalecem sobre o registo histórico abaixo.

### Execução consolidada

Sem nova instalação. As dependências já tinham sido instaladas por npm ci e a continuação não alterou a árvore.

| Etapa                   | Resultado                                                                                                                                   |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| npm run format:check    | 0                                                                                                                                           |
| npm run lint            | 1, um erro do Next em support-form.tsx na ligação MFA, corrigido com Link                                                                   |
| npm run typecheck       | 0                                                                                                                                           |
| npm run test            | 0, API 132/132 em 22 ficheiros (326,96 s), web 63/63 em 6 (28,96 s)                                                                         |
| npm run build           | 1, API compilada. Next esgotou três tentativas de 60 s em /, /login, /pricing, /onboarding e /invite/accept                                 |
| npm run test:e2e        | 1, 55/56 em 273,91 s. Ligação PostgreSQL interrompida durante createVerifiedUser no cenário CSV, HTTP 500 em vez de 200 antes da importação |
| npm audit --include=dev | 1, 11 moderadas, zero altas ou críticas                                                                                                     |
| npm audit --omit=dev    | 0, nenhuma ocorrência                                                                                                                       |
| npm ls --depth=0        | 0                                                                                                                                           |
| git diff --check        | 0                                                                                                                                           |

O teste unitário do AppController gastava o tempo do hook a compilar um módulo Nest para uma delegação simples. Passou a instanciar o controlador com o serviço real. A suíte completa passou. No E2E, a compilação do Nest chegou a 57 s e as migrações limpas ultrapassaram 60 s. Separámos a inicialização (120 s) das migrações e arranque (300 s) e reservámos 20 s à ligação de teste. Os limites dos cenários mantêm-se. Foram observados erros 500 intermitentes na API local do Docker. A causa de todas as falhas de ligação ainda não está demonstrada.

Antes da sequência, passaram 3/3 E2E focados (53 excluídos, 159,16 s), incluindo o ciclo CSV com scanner simulado, isolamento do suporte e carência com rejeição de webhook inválido. Esse resultado não substitui o da suíte completa.

### Segurança e isolamento

Docker 29.9.2, postgres-test saudável em 127.0.0.1:5433. A sonda de leitura e a ligação efetiva da aplicação confirmaram saas_auth_test e saas_test antes das migrações. Não foram usados os serviços de desenvolvimento ou demonstração. O Gitleaks 8.30.1 verificou todas as referências com --all --full-history -m, incluindo diferenças de merges, sem rede e só com leitura. Reportou 46 commits analisados, 6 694 349 bytes, zero ocorrências finais, código 0. Duas impressões digitais em .gitleaksignore cobrem a mesma linha 25 de public-booking.spec.ts, um UUID de idempotência de teste verificado nos commits 840742a e 8743fb6. O resultado cobre o histórico Git, não certifica ficheiros externos.

Os 11 alertas de desenvolvimento afetam minimatch e a cadeia de @nestjs/cli, @ts-morph/common, ts-morph, shadcn, typescript-eslint e respetivos pacotes. Evitar padrões glob não fiáveis, isolar o CI, não distribuir dependências de desenvolvimento e acompanhar versões compatíveis. Não foi usada correção forçada. A autorização por objeto em todas as rotas, recuperação de MFA e limites sob concorrência continuam a exigir validação.

### Recuperação verificada

Após recuperar da indisponibilidade da API Docker, scripts/sprint-15-restore.cjs confirmou a base principal de teste e s15_6ffaac221e549f05_test no mesmo serviço. Aplicou 70 migrações, desfez as nove da sprint, verificou a ausência de support_tickets e reaplicou as nove. O pg_dump personalizado do esquema sintético restore_probe ficou em memória. SHA-256 68bfde221cfbc4a48ffe66b9aab4881f311411134febdfd14be64379a238c54b. Após renomear o esquema, a leitura falhou como previsto. O pg_restore transacional recuperou as duas linhas e as restrições de chave primária e CHECK. A base descartável foi removida, código 0. Nenhum volume foi removido. Este ensaio não mede recuperação integral de produção, PITR ou recuperação de anexos.

### Limites da entrega

A matriz distingue os fluxos internos dos simuladores. O cenário CSV substituiu o scanner por um duplo. O simulador Connect e as notificações de disputa não constituem prova de contas ligadas, pagamentos ou entrega. Não foram validados ClamAV real, OAuth privado, Stripe Test, OpenAI, Resend, SMS ou WhatsApp em sandbox oficial. Permanecem pendentes o ciclo financeiro completo, onboarding individual, validação de métodos por país, trial sem cartão, retenção pós-trial, IA contextual, incidentes e revisão mensal aprofundada. A revisão jurídica tem de cobrir conservação, consentimento, transferências, fornecedores e direitos dos titulares. Não há declaração de conformidade integral.

### Verificações posteriores e evidências

O lint dirigido ao formulário e ao next.config.ts passou (0). Com LOCAL_LOW_MEMORY_BUILD=1, RAYON_NUM_THREADS=1, UV_THREADPOOL_SIZE=2 e telemetria desativada, o build do workspace web terminou com código 0, compilação em 101 s e geração de 55/55 páginas em 17,5 min. O modo local optativo limita a geração a uma página de cada vez com 240 s por página. Estes resultados separados não substituem a sequência consolidada.

Capturas em Chrome com API e sessão sintéticas, sem acesso ao PostgreSQL. As primeiras tentativas sofreram timeouts de arranque e comunicação. A pasta artifacts/sprint-15-continuacao-visual conserva três imagens parciais. Com pré-carregamento, artifacts/sprint-15-validacao-visual registou 11/12 combinações (código 1). A assinatura a 1366 px continuava a carregar. A execução --subscription-desktop registou a combinação em falta em artifacts/sprint-15-assinatura-desktop (código 0). As verificações encontraram o conteúdo esperado e largura compatível a 390 e 1366 px para assinatura, suporte administrativo, preços, Connect, contactos CSV e Developer. A captura inicial do CSV mostra os controlos e a lista ainda em carregamento. Não foi feita uma revisão humana integral de acessibilidade ou dos fluxos externos.

### Estado da árvore de trabalho

Branch feature/integrations-sprint-15 em 8f24858. 0 ficheiros preparados para commit. Sem commit, push, merge, PR ou deploy. Inventário sem os diretórios de evidências, preservados à parte.

O estado Git assinala 44 ficheiros modificados. Sete não apresentam diferenças em git diff e foram mantidos intactos nesta revisão final. São README.md e, em docs, BARBER_SPRINT_5.md, BARBER_SPRINT_6.md, BARBER_SPRINT_7.md, BARBER_SPRINT_8.md, DEVELOPER_MODULE.md e SPRINT_4_5_BARBER_PLAN.md. Dos 129 ficheiros não rastreados, 75 estão em artifacts e incluem evidências anteriores.

Modificados (37)

```text
.github/workflows/ci.yml
apps/api/src/app.controller.spec.ts
apps/api/src/app.module.ts
apps/api/src/commerce/commerce.module.ts
apps/api/src/commerce/entitlements.ts
apps/api/src/commerce/external-projects.module.ts
apps/api/src/commerce/platform-admin.ts
apps/api/src/commerce/platform-mfa.ts
apps/api/src/commerce/stripe-billing.spec.ts
apps/api/src/commerce/stripe-billing.ts
apps/api/src/contacts/contacts.module.ts
apps/api/src/database/data-source.ts
apps/api/src/developers/developer-files.service.ts
apps/api/src/developers/developer-integration.entity.ts
apps/api/src/developers/developer-integrations.controller.ts
apps/api/src/developers/developer-integrations.service.ts
apps/api/src/developers/developer-operations.controller.ts
apps/api/src/developers/developer-operations.service.ts
apps/api/src/developers/developers.spec.ts
apps/api/src/documents/documents.module.ts
apps/api/src/documents/file-storage.ts
apps/api/src/local-demo/simulate-commercial.ts
apps/api/test/app.e2e-spec.ts
apps/web/next.config.ts
apps/web/package.json
apps/web/src/app/pricing/page.tsx
apps/web/src/app/subscription/actions.ts
apps/web/src/app/subscription/page.tsx
apps/web/src/app/super-admin/mfa/factor-form.tsx
apps/web/src/app/super-admin/mfa/page.tsx
apps/web/src/app/super-admin/page.tsx
apps/web/src/app/workspace/[slug]/contacts/page.tsx
apps/web/src/app/workspace/[slug]/settings/page.tsx
apps/web/src/components/developer/developer-integrations.tsx
docs/SAAS_FUTURE_SPRINTS_BACKLOG.md
docs/SAAS_PLANS_AND_SUBSCRIPTIONS.md
package-lock.json
```

Novos (54)

```text
.github/restore-drill.sh
.gitleaksignore
apps/api/src/auth/guards/launch-mfa.guard.ts
apps/api/src/auth/guards/shared-limits.guard.spec.ts
apps/api/src/auth/guards/shared-limits.guard.ts
apps/api/src/commerce/channels.ts
apps/api/src/commerce/connect.controller.ts
apps/api/src/commerce/connect.spec.ts
apps/api/src/commerce/connect.ts
apps/api/src/commerce/privacy.ts
apps/api/src/commerce/settlement.ts
apps/api/src/commerce/support-ai.spec.ts
apps/api/src/commerce/support-ai.ts
apps/api/src/commerce/support.ts
apps/api/src/contacts/client-import.controller.ts
apps/api/src/contacts/csv.spec.ts
apps/api/src/contacts/csv.ts
apps/api/src/database/connection.ts
apps/api/src/database/migrations/1765900000000-SupportTickets.ts
apps/api/src/database/migrations/1765900001000-AccountMail.ts
apps/api/src/database/migrations/1765900002000-GitlabProvider.ts
apps/api/src/database/migrations/1765900003000-ConnectAccounts.ts
apps/api/src/database/migrations/1765900004000-RequestLimits.ts
apps/api/src/database/migrations/1765900005000-ClientImports.ts
apps/api/src/database/migrations/1765900006000-OwnerAccess.ts
apps/api/src/database/migrations/1765900007000-LocalSettlement.ts
apps/api/src/database/migrations/1765900008000-DeliveryQueue.ts
apps/api/src/documents/clamd.ts
apps/api/src/documents/object-storage.spec.ts
apps/api/src/documents/object-storage.ts
apps/api/src/documents/quarantine.spec.ts
apps/api/src/documents/quarantine.ts
apps/api/src/health.controller.ts
apps/api/src/notifications/account-mail.ts
apps/web/src/app/privacy/export/route.ts
apps/web/src/app/subscription/support-form.tsx
apps/web/src/app/super-admin/support/actions.ts
apps/web/src/app/super-admin/support/page.tsx
apps/web/src/app/super-admin/support/reply-form.tsx
apps/web/src/app/workspace/[slug]/contacts/client-csv.tsx
docs/SAAS_AI_INTEGRATION.md
docs/SAAS_BACKUP_AND_RESTORE.md
docs/SAAS_COMMUNICATION_PROVIDERS.md
docs/SAAS_CUSTOMER_SUPPORT.md
docs/SAAS_DATA_PROTECTION.md
docs/SAAS_FILE_SECURITY.md
docs/SAAS_MONITORING_AND_MAINTENANCE.md
docs/SAAS_PRODUCTION_INFRASTRUCTURE.md
docs/SAAS_SECURITY_AUDIT.md
docs/SAAS_SPRINT_15_FINAL_REPORT.md
docs/SAAS_SPRINT_15_IMPLEMENTATION.md
docs/SAAS_STRIPE_CONNECT.md
scripts/sprint-15-restore.cjs
scripts/sprint-15-visual.cjs
```

### Registo da fase anterior

**C — Não aprovado.** A preparação local de integrações, segurança e operação está incompleta. Não promover para lançamento. Branch feature/integrations-sprint-15, origem 8f24858. Alterações locais sem commit, push, merge ou PR. Diretórios visuais anteriores preservados.

## Rastreabilidade

Os números remetem ao pedido e à [matriz](SAAS_SPRINT_15_IMPLEMENTATION.md). Os caminhos de código são relativos a apps/api/src e apps/web/src/app. Nos itens pendentes não há evidência de aceitação.

| IDs   | Estado e alterações                                                                                                                                               | Evidência e limites                                                                                                                                          |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1–4   | Preparação local e matriz                                                                                                                                         | Git, documentação e contratos revistos parcialmente                                                                                                          |
| 5     | apps/web/package.json e package-lock.json                                                                                                                         | Auditoria e instalação abaixo                                                                                                                                |
| 6–10  | Parcial. CI, sessão, DTO e guards em commerce/support.ts, auth/guards/shared-limits.guard.ts e migration RequestLimits                                            | [Auditoria](SAAS_SECURITY_AUDIT.md). Falta cobertura transversal                                                                                             |
| 11–13 | Parcial. app.module.ts, database/connection.ts e data-source.ts                                                                                                   | Teste de TLS local. [Infraestrutura](SAAS_PRODUCTION_INFRASTRUCTURE.md) sem deploy                                                                           |
| 14–16 | Parcial. .github/workflows/ci.yml e .github/restore-drill.sh                                                                                                      | [Restauro](SAAS_BACKUP_AND_RESTORE.md) e rollback por executar                                                                                               |
| 17–19 | Parcial. commerce/entitlements.ts, platform-admin.ts, stripe-billing.ts, local-demo/simulate-commercial.ts, pricing/page.tsx e SAAS_PLANS_AND_SUBSCRIPTIONS       | 72 horas. E2E em apps/api/test/app.e2e-spec.ts. Falta comprovar aviso e ciclo completo                                                                       |
| 20–25 | Parcial. commerce/connect.ts, connect.controller.ts, external-projects.module.ts e workspace/[slug]/settings                                                      | connect.spec.ts testa comissão e conta. [Connect](SAAS_STRIPE_CONNECT.md) persiste conta e eventos de teste pela migration ConnectAccounts. Sem movimentação |
| 26–29 | Parcial. notifications/account-mail.ts, migration AccountMail e teste stripe-billing.spec.ts. [Canais](SAAS_COMMUNICATION_PROVIDERS.md)                           | Sem novos envios reais                                                                                                                                       |
| 30–34 | Parcial. commerce/support-ai.ts e support-ai.spec.ts                                                                                                              | [IA](SAAS_AI_INTEGRATION.md). Sem validação paga ou uso profissional                                                                                         |
| 35–37 | Parcial. commerce/commerce.module.ts, support.ts e database/migrations/1765900000000-SupportTickets.ts                                                            | [Apoio](SAAS_CUSTOMER_SUPPORT.md), isolamento por conta e MFA. Sem prova E2E                                                                                 |
| 38–40 | Parcial. developers/developer-integrations.service.ts, controller, entidade, developers.spec.ts, migration GitlabProvider e componente developer-integrations.tsx | GitHub existente, GitLab com identidade e projetos públicos. API v1 preservada. Sem nova validação externa                                                   |
| 41–42 | Parcial. documents/file-storage.ts, documents.module.ts, object-storage.ts, clamd.ts, quarantine.ts, quarantine.spec.ts e uploads em developers                   | [Ficheiros](SAAS_FILE_SECURITY.md). Teste isolado, sem validação do daemon real                                                                              |
| 43–45 | Parcial. SAAS_FUTURE_SPRINTS_BACKLOG e guards no suporte                                                                                                          | Sem novos privilégios ou planos ativos                                                                                                                       |
| 46–49 | Parcial. Categoria privacidade e [procedimento](SAAS_DATA_PROTECTION.md)                                                                                          | Falta implementar direitos e versões legais                                                                                                                  |
| 50–54 | Parcial. health.controller.ts, app.module.ts e CI                                                                                                                 | [Operação](SAAS_MONITORING_AND_MAINTENANCE.md). Sem alertas reais                                                                                            |
| 55    | Parcial. subscription e super-admin/support, ligação em super-admin/page.tsx                                                                                      | Formulários e consulta via server actions. Faltam painéis de fornecedores, custos, alertas, quarentena e Connect                                             |
| 56–60 | Parcial                                                                                                                                                           | Ver validação abaixo                                                                                                                                         |
| 61–66 | Documentação e backlog locais                                                                                                                                     | Não iniciar Sprint 16 enquanto persistirem os bloqueios da 15                                                                                                |

## Matriz de serviços

A ativação cabe ao proprietário em todos os casos. Quando não indicado, plano, custo, modalidade de cobrança e limites do fornecedor estão por confirmar. Referências em dólares são estimativas de planeamento. Não houve contratação, ativação ou validação em sandbox oficial nesta execução.

| Serviço e finalidade          | Plano e modelo                                    | Implementação e validação                                 | Dependência, limite ou risco                                   |
| ----------------------------- | ------------------------------------------------- | --------------------------------------------------------- | -------------------------------------------------------------- |
| GitHub Actions, CI            | Por confirmar                                     | Workflow alterado sem execução remota                     | Proteger branches e ambientes                                  |
| Vercel, frontend              | Por confirmar                                     | Next local                                                | Confirmar plano, domínio e origens                             |
| Render, API                   | Starter, cerca de US$ 7/mês                       | Preparação parcial                                        | Configurar ambiente, memória e health check                    |
| Neon, PostgreSQL              | Launch, cerca de US$ 15/mês mais consumo variável | TLS local, sem banco remoto                               | Confirmar pooling, restauro e orçamento                        |
| Stripe Billing, assinaturas   | Por confirmar                                     | Existente em teste, eventos simulados                     | Configurar preços, portal, webhook e reconciliação             |
| Stripe Connect, intermediação | Comissão SaaS 2%, taxas separadas                 | Cálculo local e onboarding de teste sem validação externa | Aprovar destinos, taxas, elegibilidade e contas                |
| Resend, e-mail                | Por confirmar                                     | Adaptador anterior                                        | Validar domínio, limites e entregas                            |
| WhatsApp Business, avisos     | Por confirmar                                     | Sem novo adaptador                                        | Conta, consentimento e templates                               |
| SMS, códigos e avisos         | Fornecedor por decidir                            | Pendente                                                  | Aprovar fornecedor e limites                                   |
| OpenAI, apoio                 | Consumo de API                                    | Classificação limitada sem teste externo                  | Configurar modelo, limites e orçamento                         |
| GitHub, repositórios          | Por confirmar                                     | OAuth anterior, proteção contra redirects reforçada       | Validar aplicação, revogação e limite de leitura               |
| GitLab, projetos              | Por confirmar                                     | OAuth e lista pública sem sandbox                         | Registar aplicação, validar revogação e limite de 100 projetos |
| Objetos e antivírus           | Fornecedores por decidir                          | Interface local, scanner simulado                         | Armazenamento privado, residência, quotas e backups            |
| API externa, projetos         | Interna                                           | v1 existente                                              | Validar credenciais por projeto, rotação e abuso               |
| Atendimento humano            | Operação própria                                  | Pedidos pessoais e fila parcial                           | Dimensionar equipa, caixa de correio e prazo                   |
| Monitorização                 | Por decidir                                       | Saúde e rotina CI parcial                                 | Configurar destinos de alertas e custos                        |

## Validação de 13 de dezembro de 2026

| Comando ou verificação                                          | Saída              | Resultado                                                                                                                                              |
| --------------------------------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| npm ci --no-audit --prefer-offline                              | 0                  | 877 pacotes. Avisos de fim de suporte do ESLint 9.39.5 e de script pendente do unrs-resolver. Nenhum script adicional autorizado                       |
| npm run format:check                                            | 1 inicial, 0 final | Sete documentos com CRLF normalizados para LF, sem alteração de conteúdo                                                                               |
| npm run lint                                                    | 0                  | Ambos os workspaces                                                                                                                                    |
| npm run typecheck                                               | 0                  | Ambos os workspaces                                                                                                                                    |
| npm run test                                                    | 1                  | API 128/129, web 63/63. O beforeEach do controlador raiz excedeu 10 segundos                                                                           |
| npm run test --workspace=apps/api -- src/app.controller.spec.ts | 0                  | 1/1 em repetição isolada com o mesmo limite. 129 casos distintos da API tiveram sucesso entre as duas execuções. Não houve uma execução integral verde |
| npm run build                                                   | 0                  | API e web, 54 páginas geradas pelo Next.js                                                                                                             |
| docker compose ps                                               | 1                  | Docker Desktop Linux Engine indisponível. Sem identidade verificável do postgres-test. E2E, migrations, restauro e rollback não executados             |
| npm audit                                                       | 1                  | 17 antes, 11 moderadas depois. Zero altas ou críticas                                                                                                  |
| npm audit --omit=dev                                            | 0                  | Duas antes, zero depois                                                                                                                                |
| npm ls --depth=0                                                | 0                  | Desapareceram os seis pacotes extraneous de Tailwind e Lightning CSS após a instalação limpa                                                           |
| git diff --check                                                | 0                  | Aviso de normalização LF no lockfile                                                                                                                   |

O lockfile passou a resolver cross-spawn 7.1.2, Next.js e eslint-config-next 16.5.1, Vitest e mocker 4.1.12, Hono 4.13.26 e @hono/node-server 2.1.11. O npm não disponibilizou as versões consultadas 12.0.12 de @nestjs/cli, 8.72.3 de @typescript-eslint/typescript-estree, 4.23.1 de shadcn e 0.30.0 de @ts-morph/common. As dependências instaladas exigem minimatch 10, afetado pelo aviso de negação de serviço e escape de glob. Não forçar major 11 fora do contrato sem ensaio. Reavaliar as versões dos consumidores antes do PR.

Testes focados de comissão, configuração PostgreSQL, quarentena e Stripe passaram 7/7 antes da instalação. Estão incluídos na contagem consolidada. A suíte final também cobriu o filtro de IA, GitLab, recusa de quota, armazenamento privado e aviso de renovação. Não há evidência de concorrência em PostgreSQL ou de bloqueio IDOR em HTTP nesta execução. A varredura final por padrões com fronteira de identificador não encontrou correspondências em ficheiros, bundles, mapas, logs, fontes ou alterações acessíveis por git log --all. Não equivale a uma auditoria Gitleaks completa nem cobre serviços remotos.

Para a revisão Git, usar git diff --name-status e git ls-files --others --exclude-standard. Nenhum ficheiro foi preparado para commit. O lockfile tem 370 linhas acrescentadas e 398 removidas. Os ficheiros de teste visual são produzidos por scripts/sprint-15-visual.cjs e permanecem em artifacts/sprint-15-visual/. A API de apoio tem indicadores de fila, consumo e falhas. Os alertas são locais ao painel. Faltam envio e deduplicação operacional.

O ensaio visual terminou com saída 0 em dez combinações. Preços, assinatura, fila de apoio, Connect e integrações Developer foram avaliados com API sintética a 390 e 1366 px, sem excesso horizontal. Não verifica as credenciais ou entregas reais. A primeira rotina precisou de abrir a FAQ e aguardar os dados.

## Critérios de encerramento

Resolver falhas técnicas da Sprint 15, concluir integrações em falta e rever as permissões por recurso. Exigir testes isolados, restauro, reversão, revisão visual e auditoria final de segredos. A ativação externa exige aprovação do proprietário, validação jurídica e ensaios com credenciais específicas de teste. A Sprint 16 preserva as decisões comerciais e visuais descritas no backlog.

## Inventário Git fora das evidências visuais

### Modificados (30)

- `.github/workflows/ci.yml`
- `apps/api/src/app.module.ts`
- `apps/api/src/commerce/commerce.module.ts`
- `apps/api/src/commerce/entitlements.ts`
- `apps/api/src/commerce/external-projects.module.ts`
- `apps/api/src/commerce/platform-admin.ts`
- `apps/api/src/commerce/stripe-billing.spec.ts`
- `apps/api/src/commerce/stripe-billing.ts`
- `apps/api/src/database/data-source.ts`
- `apps/api/src/developers/developer-files.service.ts`
- `apps/api/src/developers/developer-integration.entity.ts`
- `apps/api/src/developers/developer-integrations.controller.ts`
- `apps/api/src/developers/developer-integrations.service.ts`
- `apps/api/src/developers/developer-operations.controller.ts`
- `apps/api/src/developers/developer-operations.service.ts`
- `apps/api/src/developers/developers.spec.ts`
- `apps/api/src/documents/documents.module.ts`
- `apps/api/src/documents/file-storage.ts`
- `apps/api/src/local-demo/simulate-commercial.ts`
- `apps/api/test/app.e2e-spec.ts`
- `apps/web/package.json`
- `apps/web/src/app/pricing/page.tsx`
- `apps/web/src/app/subscription/actions.ts`
- `apps/web/src/app/subscription/page.tsx`
- `apps/web/src/app/super-admin/page.tsx`
- `apps/web/src/app/workspace/[slug]/settings/page.tsx`
- `apps/web/src/components/developer/developer-integrations.tsx`
- `docs/SAAS_FUTURE_SPRINTS_BACKLOG.md`
- `docs/SAAS_PLANS_AND_SUBSCRIPTIONS.md`
- `package-lock.json`

### Novos (39)

- `.github/restore-drill.sh`
- `apps/api/src/auth/guards/shared-limits.guard.spec.ts`
- `apps/api/src/auth/guards/shared-limits.guard.ts`
- `apps/api/src/commerce/connect.controller.ts`
- `apps/api/src/commerce/connect.spec.ts`
- `apps/api/src/commerce/connect.ts`
- `apps/api/src/commerce/support-ai.spec.ts`
- `apps/api/src/commerce/support-ai.ts`
- `apps/api/src/commerce/support.ts`
- `apps/api/src/database/connection.ts`
- `apps/api/src/database/migrations/1765900000000-SupportTickets.ts`
- `apps/api/src/database/migrations/1765900001000-AccountMail.ts`
- `apps/api/src/database/migrations/1765900002000-GitlabProvider.ts`
- `apps/api/src/database/migrations/1765900003000-ConnectAccounts.ts`
- `apps/api/src/database/migrations/1765900004000-RequestLimits.ts`
- `apps/api/src/documents/clamd.ts`
- `apps/api/src/documents/object-storage.spec.ts`
- `apps/api/src/documents/object-storage.ts`
- `apps/api/src/documents/quarantine.spec.ts`
- `apps/api/src/documents/quarantine.ts`
- `apps/api/src/health.controller.ts`
- `apps/api/src/notifications/account-mail.ts`
- `apps/web/src/app/subscription/support-form.tsx`
- `apps/web/src/app/super-admin/support/actions.ts`
- `apps/web/src/app/super-admin/support/page.tsx`
- `apps/web/src/app/super-admin/support/reply-form.tsx`
- `docs/SAAS_AI_INTEGRATION.md`
- `docs/SAAS_BACKUP_AND_RESTORE.md`
- `docs/SAAS_COMMUNICATION_PROVIDERS.md`
- `docs/SAAS_CUSTOMER_SUPPORT.md`
- `docs/SAAS_DATA_PROTECTION.md`
- `docs/SAAS_FILE_SECURITY.md`
- `docs/SAAS_MONITORING_AND_MAINTENANCE.md`
- `docs/SAAS_PRODUCTION_INFRASTRUCTURE.md`
- `docs/SAAS_SECURITY_AUDIT.md`
- `docs/SAAS_SPRINT_15_FINAL_REPORT.md`
- `docs/SAAS_SPRINT_15_IMPLEMENTATION.md`
- `docs/SAAS_STRIPE_CONNECT.md`
- `scripts/sprint-15-visual.cjs`
