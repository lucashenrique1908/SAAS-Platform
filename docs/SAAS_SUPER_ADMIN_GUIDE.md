# Administração global

No ambiente demo, o seed atribui o papel `platform_admin` e inclui a conta `super-admin@launch-demo.example.test` na lista autorizada. Consulte o arquivo local indicado no [guia de demonstração](SAAS_DEMO_TESTING_GUIDE.md).

1. Entre em `/login` com essa conta e abra `/super-admin`.
2. Consulte os totais reais de contas e workspaces.
3. No plano pretendido, selecione o limite, introduza a nova quantidade e justifique a alteração.
4. Confirme o impacto e a sua senha atual. O backend regista o valor anterior e o novo.
5. Concessões com prazo podem ser criadas via `POST /super-admin/accounts/:user/grants` com `plan`, `days`, `reason` e `password`. Use a sessão autorizada e o mecanismo CSRF existente.

A área global está limitada a development e test. O papel de produção depende de MFA e de um procedimento operacional de concessão revisto. A página também permite suspender e reativar contas comuns com motivo e senha. A suspensão revoga as sessões. As receitas e a gestão completa de empresas, preços e auditorias continuam pendentes.

A secção de auditoria mostra as 50 operações mais recentes. A API `GET /super-admin/audit?before=<id>` permite consultar páginas anteriores. A revogação está disponível em `POST /super-admin/accounts/:user/grants/:grant/revoke`, com senha atual e motivo.

A secção Empresas pesquisa pelo nome e lista o estado, o Owner ativo, os módulos ativos e o número de membros. Est? disponível em `GET /super-admin/companies?search=<nome>`.

Em Benefícios manuais, escolha a conta, o plano e a duração para conceder acesso. Para revogar, escolha a conta e a concessão correspondente. Ambas as operações exigem confirmação, motivo e senha atual, e geram um evento de auditoria.

## Preços, planos privados, financeiro e segundo fator

Os valores de abertura do Premium são 599 cêntimos por mês e 5990 por ano. Em Preços, escolha o plano e o período, indique os cêntimos, motivo e senha. Consulte o histórico no próprio painel. As versões anteriores são preservadas. Em Planos privados, crie ou edite catálogo, associação e benefícios. A secção de limites modifica as quotas. Em Benefícios manuais, escolha a conta e a duração ou acesso permanente. A suspensão do plano retira o benefício enquanto estiver suspenso. A revogação encerra a concessão escolhida.

Financeiro do SaaS apresenta faturas e reembolsos Stripe recebidos por webhook, pagamentos avulsos de planos privados registados com referência única e receita recorrente estimada de assinaturas reconciliadas. O CSV exporta as linhas da consulta, até 500. O período usa a data de pagamento quando disponível e a data do registo nos restantes casos. O registo privado documenta um pagamento externo já recebido. A operação não executa uma cobrança.

Para configurar o MFA, disponibilize PLATFORM_MFA_KEY na API com 32 bytes aleatórios codificados em hexadecimal e proteja-o na gestão de segredos. Em ambiente gerido, o primeiro cadastro exige também PLATFORM_MFA_BOOTSTRAP com 32 bytes aleatórios em hexadecimal, fornecido por canal administrativo separado. A configuração requer a senha atual e a confirmação por TOTP. A autenticação administrativa dura 30 minutos por sessão. Guarde os códigos de recuperação quando forem apresentados. Cada código pode ser usado uma vez com a senha, revoga as outras sessões e permite substituir o fator. Em caso de perda da chave de cifragem, recupere-a da cópia protegida. A configuração inicial não reabre um fator já cadastrado.

## Diretórios e operações da Sprint 14

O dashboard permite seleccionar um período de 4, 12 ou 24 semanas e consultar a distribuição por módulo, plano efetivo e estado. As áreas de contas, empresas, assinaturas e projetos externos têm rotas próprias sob `/super-admin`. A ficha da conta reúne memberships e concessões. A ficha da empresa mostra a utilização face às quotas do patrocinador e o histórico de operações. O Owner mantém o acesso à sua conta pessoal durante uma suspensão administrativa da empresa. A reativação administrativa requer o Super Admin.

As operações críticas utilizam reautenticação e auditoria. As credenciais aparecem apenas como metadados. O histórico de integração pesquisa a categoria e o identificador de correlação de falhas de um projeto.

Na listagem **Assinaturas e concessões**, abra **Consultar detalhes** para ver o histórico do titular selecionado. A ficha mostra os snapshots Stripe e de simulação disponíveis, o estado atual, períodos de tolerância registados, movimentos no livro SaaS, concessões e revogações. O livro contém as faturas, falhas de cobrança e reembolsos que foram persistidos. Os identificadores do cliente e da assinatura Stripe são apresentados quando existem. A tabela de idempotência guarda o tipo e o ID do evento Stripe sem uma associação ao titular. Por esse motivo o histórico individual apresenta apenas os dados de faturação e as transições com associação persistida.
