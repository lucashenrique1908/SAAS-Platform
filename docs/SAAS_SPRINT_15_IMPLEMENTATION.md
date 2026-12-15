# Sprint 15 — matriz e dependências

## Estabilização de 15 de dezembro de 2026

**B no âmbito local revisto.** O [relatório de estabilização](SAAS_SPRINT_15_FINAL_REPORT.md) prevalece sobre o histórico abaixo.

| Requisito                           | Estado                                 | Evidência ou condição                                                                                                                                 |
| ----------------------------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stripe sob reconciliação autorizada | Validado localmente                    | Associação condicionada à linha alterada, histórico e revisão de ambiguidades. Sem temporizador financeiro                                            |
| OTP SMS e WhatsApp                  | Validado localmente                    | Fila PostgreSQL cifrada, uma repetição máxima, concorrência, expiração, perda de autorização e interrupção simulada. Resultado incerto não é repetido |
| Portal freelance                    | Validado localmente                    | Quatro cenários dirigidos. Portal em 40,84 s. Suíte integral 63/63 em 2092,19 s na porta 5433                                                         |
| API                                 | Aprovada localmente                    | Formatação, lint com avisos, tipos, 162 testes e build. Frontend inalterado com evidência anterior                                                    |
| Autorizações                        | Revisão do inventário de 342 operações | Sem falha conhecida em aberto nesta revisão. Auditoria por objeto não concluída                                                                       |
| Sprint 17                           | Transferido, por concluir              | Cobertura complementar por objeto obrigatória antes do lançamento e recuperação financeira autónoma obrigatória para fluxos que dela dependam         |
| Fornecedores e produção             | Bloqueado                              | Validação oficial, ensaio entre réplicas, armazenamento, ClamAV, infraestrutura, decisões comerciais e jurídicas                                      |
| Revisão técnica de PR               | Sem bloqueio local identificado        | Sem autorização comercial ou criação de PR                                                                                                            |

## Histórico anterior à estabilização

## Revisão de 15 de dezembro de 2026

**C.** Esta revisão substitui o estado anterior dos seis bloqueios. O [relatório](SAAS_SPRINT_15_FINAL_REPORT.md) identifica ficheiros, testes, limitações e intervenções.

| Bloqueio        | Evidência local                                                                                    | Pendência                                                                                            |
| --------------- | -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Stripe          | Pesquisa paginada sob reconciliação autorizada, vínculo único, auditoria e revisão de ambiguidades | Recuperação sem intervenção e confirmação canónica após associação                                   |
| Comunicação     | Uma tentativa adicional condicionada para OTP Twilio, classificação e histórico                    | Coordenação entre réplicas e após reinício, prova de consentimento quando aplicável                  |
| IA              | Testes de acesso revogado, instruções, exposição e orçamento, filtragem de saída                   | Avaliação oficial de qualidade                                                                       |
| Disponibilidade | Sondas a pedido do administrador, quatro estados e data, duas larguras aprovadas                   | Validar comportamento nos destinos oficiais. A resposta de rede não comprova capacidade transacional |
| Objetos         | 342 operações inventariadas, 12 com novas referências de casos específicos                         | Classificação e evidência individual de todas as operações aplicáveis ainda sem prova suficiente     |
| E2E             | Concorrência normal aprovada isoladamente e na suíte                                               | Portal excedeu 120 s após 16 sucessos. Faltam 42 casos e aprovação integral normal                   |

As validações oficiais, o ClamAV real, a infraestrutura, as decisões comerciais e a revisão jurídica continuam obrigatórios para lançamento. A classificação C resulta das lacunas locais.

## Histórico de 14 de dezembro

## Execução em cinco blocos

**C em 14 de dezembro de 2026.** A tabela seguinte atualiza as classificações históricas. O [relatório dos cinco blocos](SAAS_SPRINT_15_FINAL_REPORT.md) identifica os ficheiros e, por requisito, a evidência, o motivo, o impacto e a ação necessária.

| Categoria                                      | Âmbito atual                                                                                                                                                                                                                                                                                     |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1. Implementado e validado localmente          | Contratos e testes dirigidos abaixo, quatro migrações em esquema temporário, 146 testes de backend e 63 de frontend. Preparação das cinco ligações verificada com cinco pedidos concorrentes.                                                                                                    |
| 2. Implementado, aguardando validação oficial  | Percursos delimitados de Stripe, Resend, Twilio, OpenAI, GitHub e GitLab. Armazenamento privado externo, ClamAV real e ativação da infraestrutura continuam a bloquear produção.                                                                                                                 |
| 3. Decisão comercial ou revisão jurídica       | Mandato de cobrança de taxas, montantes internos, reversões e responsabilidade por perdas, termos financeiros, tratamento de dados e retenção.                                                                                                                                                   |
| 4. Implementação ou validação local incompleta | Recuperação de ordens sem referência, recuperação de falhas tardias de comunicação, testes adversariais de IA, disponibilidade sem tráfego e provas por objeto. Os 59 E2E passaram em dois grupos de diagnóstico com limites temporários superiores. Falta a execução única com limites normais. |

1. Pagamentos. 13/13 contratos em 52,62 s. Checkout de plataforma, transferências separadas, vínculo ao profissional, reversão integral sob aprovação e histórico de movimentos. Aguardar Stripe Test e aprovação de compensação de taxas. Estorno parcial e disputa ficam em revisão.

2. Comunicação. 2/2 testes unitários em 20,58 s e 1/1 E2E em 117,55 s. Recibos Twilio e Resend assinados, armazenamento deduplicado, prioridade de estado e histórico por organização. Validação oficial de entrega pendente.

3. IA. 9/9 testes em 64,03 s. Seleção de projeto, roadmap ou vaga, autorização no servidor, competências filtradas, histórico opcional e ligação ao apoio humano em Developer e Assinatura. Aguarda validação de qualidade na OpenAI.

4. Monitorização. 2/2 testes em 25,12 s. O painel protegido mostra observações reais, incidentes e consumo. O CI assina os resultados semanais e mensais quando configurado. Faltam execuções oficiais e revisão humana de custos.

5. Autorizações. 2/2 E2E em 146,18 s. 342 operações, incluindo as 333 originais. Verificação dos guards registados, âmbito de contexto e acesso entre organizações. A evidência de guard não substitui provas de autorização por objeto nos serviços.

## Histórico anterior aos cinco blocos

### Revisão dos bloqueios locais

Esta secção substitui as classificações anteriores. Cada linha classifica apenas o âmbito descrito. O relatório separa a sequência consolidada dos ensaios dirigidos. As áreas sem prova de fluxo completo permanecem na categoria 4.

### 1. Implementado e validado localmente

| Âmbito                    | Evidência                                                                                                                                                             | Limite                                                                         |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Fixtures e isolamento     | O cenário CSV individual passou com scanner simulado. A consulta posterior encontrou zero outras sessões em saas_auth_test                                            | A pressão de memória pode voltar a afetar a abertura de ligações               |
| Direitos de acesso        | O novo E2E cobre acesso cruzado a contactos, canais, Connect e Developer, pedidos de encerramento, consentimento, exportação e restrições administrativas             | O inventário inclui mais operações do que os casos E2E                         |
| Contratos de integração   | Seis testes com duplos verificam âmbito de checkout, repetição, estornos parciais, taxas, disputa, código de verificação, projeto alheio e instruções de recrutamento | Nenhum pagamento, envio ou processamento externo                               |
| Inventário de autorização | [333 operações declaradas](SAAS_SPRINT_15_AUTHORIZATIONS.csv), geradas da árvore sintática e comparadas em CI                                                         | A alteração deliberada da matriz exige revisão de permissões e dos filtros SQL |

### 2. Implementado, aguardando validação oficial do fornecedor

| Requisito delimitado                                                                            | Motivo e impacto                                                                                                                                          | Ação                                                                                                                                        |
| ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Billing em modo de teste, incluindo cancelamento no fim do período e alteração de periodicidade | Falta comprovar estados assíncronos e valores reais de prorrata. Há risco de divergência entre acesso e fatura                                            | Exercitar os relógios de teste, portal, falha, carência, reativação e eventos fora de ordem na sandbox                                      |
| Checkout central Connect em PT, EUR e cartão                                                    | A reserva local precede a criação de sessão direta na conta conectada. Falta comprovar disponibilidade de métodos, tarifas e eventos                      | Testar onboarding Standard, configuração por país, comissão de 2%, assinatura de eventos Connect, reconciliação e reembolsos em Stripe Test |
| Verificação de reservas por SMS, WhatsApp e email, recuperação por email                        | O envio está desligado por omissão. A aceitação pela API não prova entrega                                                                                | Validar em ambiente autorizado os remetentes, o template OTP aprovado, consentimento e Resend. Não usar dados de clientes nos ensaios       |
| GitHub e GitLab públicos                                                                        | Há consulta e atualização explícita do nome de projeto próprio associado ao URL público. A renovação condicional impede regravar uma autorização removida | Confirmar rotação, revogação, limites, escopos e identidade em contas de teste de ambos os fornecedores                                     |
| OpenAI, classificação de suporte e guia por competência                                         | Os pedidos usam apenas vocabulário ou valores enumerados, sem currículo ou código fonte. Falta medir qualidade e consumo                                  | Validar modelo, custos, respostas e recusa de classificação de pessoas com dados sintéticos                                                 |
| Gateway de objetos privados                                                                     | Contrato HTTPS com criação exclusiva, autenticação no servidor e tamanho limitado. O download verifica tamanho e tipo                                     | Ensaiar a política de acesso, falha e recuperação com o gateway contratado antes de ativar                                                  |

### 3. Dependente de decisão comercial ou revisão jurídica

| Requisito                                               | Motivo e impacto                                                                                                                                        | Ação                                                                                                                                   |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Trial de sete dias sem cartão e conservação por 90 dias | O plano Free não expira. Não está decidido se o fim do trial reduz funcionalidades ou encerra acesso                                                    | Aprovar transição, início da contagem, notificações e exceções. Não apagar automaticamente                                             |
| Repartição e custos dos pagamentos                      | Só estão aprovados os 2% SaaS e as taxas suportadas pelo estabelecimento. Não está aprovada a repartição interna nem o acerto de custos do profissional | Definir contrato de repartição, responsabilidade por estornos, disputas e recuperação de saldos                                        |
| Fornecedor SMS e WhatsApp                               | Twilio é uma implementação opcional. Não houve seleção contratual, registo ou compra de números                                                         | Aprovar fornecedor, orçamento, remetentes e tratamento de dados por país antes de fornecer configuração                                |
| Privacidade, retenção e fornecedores                    | A vista de revisão aos 12 meses não executa uma purga. A exportação não esgota os direitos do titular                                                   | Validar bases jurídicas, conservação, exceções, transferências internacionais, subcontratantes, exercício de direitos e revisão humana |
| Repositórios privados                                   | Os escopos existentes são mínimos e os projetos públicos. Não houve autorização para alargar acesso                                                     | Definir se são necessários projetos privados e consentimento granular antes de ativar novos escopos                                    |

### 4. Implementação local incompleta

| Requisito                                    | Motivo e impacto                                                                                                                                                                    | Ação local necessária                                                                                                                                                                                               |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Autorização por objeto em todas as operações | A inventariação não exercita todas as combinações de pessoa, perfil, projeto, ficheiro e organização                                                                                | Completar testes negativos por operação e rever as consultas e mutações dos serviços, incluindo revogação concorrente                                                                                               |
| Connect individual e repartido               | O simulador não executa transferências, onboarding de profissional ou compensação de custos                                                                                         | Implementar vínculos de beneficiário, transferência, anulação, estornos e reconciliação após definir regras                                                                                                         |
| Recuperação financeira                       | O histórico de checkout central é separado. Reservas sem sessão após falha prolongada exigem intervenção. Eventos anteriores à associação do intento podem não ser registados       | Implementar reconciliação periódica, recuperação de reservas, nova tentativa após expiração, integração do saldo Barber e gestão completa de disputas                                                               |
| Métodos por país                             | Só o cartão PT está ligado à criação de checkout. A lista de candidatos não ativa as carteiras ou métodos locais                                                                    | Verificar elegibilidade por conta, modalidade e moeda. Implementar estados assíncronos de MB WAY e Multibanco e regras de carteiras                                                                                 |
| Mensagens                                    | Códigos e recuperação têm transporte. A fila de disputa continua simulada. Faltam estados finais de entrega e lembretes multicanal                                                  | Ligar eventos reais ao envio, callbacks assinados e deduplicados, opt-out, orçamento monetário, repetição controlada e histórico. Alertas de renovação de teste continuam suprimidos                                |
| IA e apoio                                   | O guia por competência não analisa um projeto ou currículo individual. Não há garantia de cobertura humana permanente                                                               | Completar base documental versionada, avaliação de respostas e escalonamento operacional com SLA de 24 horas. Não automatizar contratação                                                                           |
| Developer                                    | A sincronização explícita cobre o nome e os primeiros 100 projetos. A falha de revogação remota não tem fila persistente                                                            | Adicionar paginação, sincronização seletiva adicional e repetição remota segura sem reter tokens desnecessários                                                                                                     |
| Segurança de ficheiros                       | Sem imagem ClamAV local e com cerca de 279 MiB livres, não foi viável executar o daemon com assinaturas. A verificação de cabeçalhos não garante descodificação integral            | Validar ClamAV real e atualização de assinaturas num ambiente isolado com memória suficiente. Testar ficheiros limpos, rejeitados e indisponibilidade, endurecer descodificação e verificar integridade de conteúdo |
| Operações e limites                          | A API administrativa agrega sinais dos últimos 30 dias. Não há ciclo completo de incidente nem orçamento por fornecedor. Testes locais de autenticação excecionam parte dos limites | Completar persistência de incidentes, alertas, resultados de CI, carga concorrente em várias réplicas e controlo de custos                                                                                          |
| Direitos dos titulares                       | Exportação individual ampliada com faturação, entregas e respostas. Pedidos não executam todo o processo de resposta                                                                | Cobrir os restantes módulos, autorização e rastreio de resolução e aplicação das políticas aprovadas                                                                                                                |
| Interfaces                                   | As novas operações são de backend. Não foram alteradas interfaces nesta execução                                                                                                    | Ligar as ações novas ao frontend e validar acessibilidade, consentimento e confirmações antes da ativação                                                                                                           |

## Histórico da matriz

## Continuação de 14 de dezembro de 2026

Esta matriz substitui o estado anterior nos pontos abaixo. O relatório final regista os resultados da execução.

| Área                  | Implementação local                                                                                                                                                                                                            | Condição em aberto                                                                                                                                                         |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Segurança             | Limites partilhados em PostgreSQL, MFA de lançamento para Owners e administração, registos de acesso e vista de revisão aos 12 meses                                                                                           | Exercitar recuperação, revogação, abuso e matriz completa de autorizações por rota. A vista não elimina registos                                                           |
| Billing               | Histórico, webhook assinado, carência de 72 h, mudança Premium mensal/anual com atualização pendente e prorrata                                                                                                                | Validar ciclo completo em Stripe Test. Trial de 7 dias sem cartão e conservação por 90 dias ficam inativos até decidir coexistência com Free. Sem purga automática         |
| Connect               | Apenas em test/development com CONNECT_SIMULATOR=true. Owner, marcação e profissional da mesma empresa, EUR em cêntimos, 2% sobre bruto, taxas a cargo da empresa, repartição em valor explícito, estados e histórico próprios | A simulação não movimenta fundos. Falta onboarding individual real, execução, estornos contabilísticos e reconciliação do fornecedor. Pagamentos manuais fora do simulador |
| Métodos               | Super Admin configura candidatos por país em /super-admin/payment-methods. Para PT considerar card, apple_pay, google_pay, mb_way e multibanco                                                                                 | Ativação bloqueada até confirmar conta, moeda, capacidade, carteira, dispositivo e modalidade. Não tratar Multibanco como confirmação imediata                             |
| Comunicação           | Resend e fila local de disputas simuladas com preferências, consentimento, tentativa inicial e até duas repetições, remetente WhatsApp próprio ou da plataforma                                                                | Sem ligação SMS/WhatsApp a números reais, validação de fornecedores, webhooks ou entrega externa                                                                           |
| IA                    | Classificação de palavras autorizadas, respostas fixas incluindo Developer, estudos e recrutamento, reserva de consumo, histórico manual consentido e SLA de 24 h corridas                                                     | Sem análise individual de projetos, currículos ou decisões sobre candidatos. Falta validar disponibilidade, qualidade, equipa humana e orçamento externo                   |
| Developer e ficheiros | OAuth e seleção pública, quarentena, scanner local obrigatório, autorização de acesso                                                                                                                                          | Projetos privados, renovação e revogação remota, ClamAV real e armazenamento gerido pendentes                                                                              |
| Clientes              | CSV Barber do Owner até 256 KiB e 500 linhas, prévia, reenvio com resumo igual, confirmação, histórico, desfazer e exportação                                                                                                  | Validar com scanner real. Sem migração financeira ou de marcações                                                                                                          |
| Operação              | Vercel Pro, Render Starter e Neon Launch previstos. TLS verificado em staging/produção, pool de cinco ligações por processo, CI semanal e mensal, métricas administrativas                                                     | Dimensionar pool agregado, configurar ambientes separados, alertas, incidentes e revisão mensal de custos e desempenho antes de lançar                                     |
| Dados pessoais        | Exportação individual, pedidos e registo de consentimentos. Revisão de acessos e auditoria administrativa aos 12 meses                                                                                                         | Rever bases legais, prazos, subcontratantes, transferências, resposta a titulares, backups e exceções com assessoria jurídica                                              |

## Registo da primeira fase

O GitLab.com usa [OAuth](https://docs.gitlab.com/api/oauth2/) com read_user, GITLAB_CLIENT_ID e GITLAB_CLIENT_SECRET no backend, callback /integrations/oauth/gitlab/callback e cifragem já usada pelo Developer. A lista de projetos usa pedido público sem bearer a partir da identidade verificada. Não há acesso a projetos privados. Revalidar desconexão remota e renovação de tokens em sandbox. O rollback da constraint de fornecedor falha se existirem linhas GitLab. Preservar expansão nesse caso.

| Requisitos | Trabalho                                                  | Depende de                          |
| ---------- | --------------------------------------------------------- | ----------------------------------- |
| 1–4        | Inventário de contratos, branch e auditorias              | 8f24858                             |
| A 5–10     | Dependências, segredos, isolamento, DTO, limites, sessões | inventário                          |
| B 11–16    | Ambientes, Neon, CI, rollback e restauro                  | A e banco isolado                   |
| C 17–25    | Billing, carência, Connect, comissão e eventos            | A, B e Stripe                       |
| D 26–29    | Canais e preferências                                     | outbox e limites                    |
| E 30–34    | IA, consumo e suporte                                     | limites e privacidade               |
| F 35–37    | Chamados e supervisão                                     | D, E e permissões                   |
| G 38–40    | Repositórios e API externa                                | Developer e credenciais por projeto |
| H 41–42    | Objetos e quarentena                                      | isolamento e scanner                |
| I 43–45    | Planos e administração                                    | MFA e entitlements                  |
| J 46–49    | Direitos, registos e documentos                           | inventário de dados                 |
| K 50–54    | Saúde, alertas, auditoria semanal e incidentes            | B e eventos                         |
| L 55       | Interfaces                                                | contratos A–K                       |
| M 56–60    | Regressão, segurança e evidência                          | banco confirmado e builds           |
| N 61–66    | Documentação e veredito                                   | resultados M                        |
