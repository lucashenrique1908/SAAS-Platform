# Sprint 12 — Developer Module Expansion

## Auditoria da base

| Área                                                                     | Estado inicial                           | Código reaproveitado                                                     |
| ------------------------------------------------------------------------ | ---------------------------------------- | ------------------------------------------------------------------------ |
| Perfil, competências, experiências, formação e certificações             | Implementadas                            | CRUD associado ao perfil e à organização.                                |
| Projetos de portfólio                                                    | Implementados                            | Gestão individual e de equipa para apresentação profissional.            |
| Currículos                                                               | Parcial                                  | Composição de pré-visualização e geração via impressão do navegador.     |
| Arquivos                                                                 | Implementados para o escopo existente    | Fotografias, capas e certificados com permissões por recurso.            |
| Portfólio público                                                        | Parcial                                  | Publicação, campos selecionados e projetos visíveis.                     |
| Roadmaps                                                                 | Parcial                                  | Planos e conclusão de etapas.                                            |
| Pesquisa de profissionais                                                | Parcial                                  | Pesquisa paginada no workspace.                                          |
| Vagas                                                                    | Parcial                                  | Pesquisa de oportunidades.                                               |
| Integrações                                                              | Parcial                                  | Configuração e integração Developer existentes, dependentes do ambiente. |
| Perfil empresarial e dashboard                                           | Parciais                                 | Contexto de organização e resumo Developer.                              |
| Projetos operacionais, tarefas, recrutamento interno e portal de cliente | Ainda sem os fluxos pedidos nesta sprint | Organizações, memberships e Finance são as fronteiras de integração.     |

## Checkpoint de implementação

- O perfil mantém o comportamento público histórico e ganha uma opção de partilha por ligação com um identificador UUID distinto. Guardar o perfil como privado ou público revoga a ligação anterior. O modo privado é o padrão para perfis novos.
- O acesso a perfil, fotografia e capas partilhadas utiliza a visibilidade persistida e preserva a autorização por campo. A pesquisa e os detalhes da organização filtram perfis públicos. Os filtros de pesquisa também respeitam os campos que a pessoa autorizou partilhar.
- O portfólio apresenta uma cor de destaque, ordem de secções e contacto opcional autorizado por campo. O objetivo de carreira fica no perfil privado.
- O construtor de CV guarda configuração privada por perfil, com carregar, editar, duplicar e excluir. A tabela usa um intervalo de três slots e uma restrição única por utilizador. A criação em transação serializa pedidos de criação do mesmo utilizador, mesmo quando partem de workspaces diferentes.
- Os CVs reutilizam dados da carreira, guardam o resumo, o modelo e a ordem das secções, e permitem seleção e ordenação de competências, experiências e projetos. A exportação utiliza a renderização de impressão do navegador e gera o PDF sob demanda.
- O onboarding permite selecionar workspace pessoal ou empresarial. As organizações existentes conservam o tipo empresarial e as permissões e memberships existentes.
- O acompanhamento manual de candidaturas externas guarda empresa, vaga, ligação, localização, modalidade, data, CV associado, etapa, notas e próximos passos. A interface disponibiliza lista paginada e agrupamento por etapa. A eliminação do CV preserva a candidatura e remove a referência.

## Persistência e rotas

As migrations incrementais `1765500000000-AddDeveloperProfileSharing`, `1765510000000-CreateDeveloperResumes`, `1765520000000-AddWorkspaceKind`, `1765530000000-CreateDeveloperApplications` e `1765540000000-CustomizeDeveloperPortfolio` acrescentam a partilha, os CVs, o tipo de workspace, as candidaturas e os campos de carreira e portfólio. Os rollbacks de CVs e candidaturas bloqueiam a remoção de tabelas com dados guardados.

| Rota                                                                                                       | Permissão                                                                                                 |
| ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `PUT /organizations/:slug/developer/profile`                                                               | Membership com escrita Developer e perfil próprio.                                                        |
| `GET /developers/:publicId` e `GET /developers/:publicId/files/:fileId`                                    | Visibilidade da publicação ou ligação válida, campos autorizados e membership ativo do proprietário.      |
| `GET /organizations/:slug/developer/resumes`                                                               | Leitura Developer e perfil próprio.                                                                       |
| `POST /organizations/:slug/developer/resumes`                                                              | Escrita Developer no perfil próprio e limite global.                                                      |
| `PUT /organizations/:slug/developer/resumes/:id` e `DELETE /organizations/:slug/developer/resumes/:id`     | Escrita Developer e CV do próprio perfil no workspace da rota.                                            |
| `GET /organizations/:slug/developer/applications`                                                          | Leitura Developer e candidaturas do próprio perfil.                                                       |
| `POST /organizations/:slug/developer/applications` e `PUT /organizations/:slug/developer/applications/:id` | Escrita Developer. A candidatura e o CV associado pertencem ao perfil do utilizador no workspace da rota. |

As páginas existentes de perfil, CV e portfólio continuam a ser as entradas da interface. As operações de CV usam o BFF de organizações.

## Fronteiras para a Sprint 13

Usar organização e identidade do Core em cada operação. Projetos, tarefas e equipas precisam de contratos que aceitem extensões específicas do módulo. Relacionamentos com clientes e documentos devem apontar para recursos do mesmo workspace. A camada financeira deve referenciar os movimentos existentes. A seleção de candidato, os dados de carreira e as referências a código permanecem no domínio Developer. A criação de entrevistas deve delegar a conflitos e disponibilidade ao agendamento compartilhado.

## Validação executada

| Verificação                                  | Resultado                                                                                                                                             |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unitários, primeiro checkpoint               | API 114 aprovados em 14 ficheiros. Web 62 aprovados em 6 ficheiros.                                                                                   |
| E2E, checkpoint com candidaturas e portfólio | 39 aprovados, zero falhas, 295,01 s, código 0.                                                                                                        |
| PostgreSQL                                   | O driver Node confirmou `saas_auth_test` e `saas_test` em `127.0.0.1:5433`. Consulta de leitura à tabela de migrations confirmou as cinco migrations. |
| Lint, typecheck e build da API               | Três comandos com código 0 sobre o último conjunto de alterações.                                                                                     |
| Build web                                    | Código 0, 40 páginas geradas, incluindo candidaturas. Lint e typecheck passaram.                                                                      |
| Whitespace                                   | `git diff --check` e `git diff --cached --check` passaram.                                                                                            |

O E2E verificou leitura e revogação de perfil por ligação, ocultação de campos privados, associação de CV escolhido ao próprio workspace, limite global com quatro pedidos concorrentes, tipos de workspace e preservação da candidatura após exclusão do CV. A verificação visual em navegador e o rollback das migrations novas continuam pendentes.

## Critérios ainda em aberto

### Continuação do checkpoint de 215 testes

As alterações anteriores foram preservadas. O checkpoint fornecido pelo utilizador aprovou 114 unitários da API, 62 da web e 39 E2E, com 32 migrations aplicadas. Esses resultados descrevem a base da continuação.

- A área **Freelance** usa projetos operacionais privados, clientes, membros, tarefas e histórico. A lista e o Kanban alteram a mesma tarefa persistida. Owner e Admin gerem clientes, projetos, membros e movimentos financeiros. Member precisa de pertença ao projeto para o consultar e de escrita Developer para alterar tarefas.
- A ligação de movimentos por projeto referencia o registo financeiro existente. A chave única por organização e movimento impede duplicações. O relatório separa valores recebidos, pendentes e despesas em cêntimos, acompanha anulações e permite filtrar o período e o estado.
- O portal apresenta nome, progresso, estado, prazos e entregas marcadas como partilhadas. Cada ligação expira em 30 dias, pode ser rodada e revogada, e só o hash é guardado. Arquivar o projeto invalida a ligação.
- O dashboard conta projetos, tarefas, prazos, CVs e candidaturas com o âmbito de acesso do utilizador. A área de candidaturas acrescenta pesquisa, filtro, data de entrevista e histórico privado das etapas.
- `1765550000000-CreateDeveloperOperations` acrescenta as tabelas operacionais e as relações por organização. `1765560000000-TrackDeveloperApplicationProgress` acrescenta datas de entrevista e histórico. As duas migrations bloqueiam rollback destrutivo quando existe informação a preservar.

### Requisitos da continuação

| Secção                    | Estado       | Evidência ou requisito restante                                                                                  |
| ------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------- |
| 5. Dashboard              | Parcial      | Indicadores operacionais e de carreira disponíveis. Faltam indicadores financeiros e de recrutamento.            |
| 6. Projetos freelance     | Parcial      | Gestão operacional e histórico disponíveis. Falta a reutilização explícita de dados com o portfólio.             |
| 7. Clientes               | Parcial      | Gestão, contactos, notas e contagem de projetos disponíveis. Falta consulta dedicada do histórico por cliente.   |
| 8. Financeiro             | Parcial      | Movimentos e filtros integrados. Falta o fluxo explícito de pagamento parcial associado a um saldo.              |
| 9. Equipas                | Implementado | Composição por projeto, atribuição, remoção, permissões e progresso.                                             |
| 10. Tarefas               | Implementado | Criação, edição, estados, datas, posição, pesquisa, filtro de prioridade, quadro e histórico.                    |
| 11. Portal                | Parcial      | Consulta com publicação por entrega e revogação. Faltam documentos, aprovações, mensagens e valores partilhados. |
| 12. Candidaturas externas | Implementado | Registo, filtros, entrevista e histórico, com CV e dados privados no workspace.                                  |
| 13. Recrutamento interno  | Pendente     | Vagas, candidaturas internas, etapas e avaliações.                                                               |
| 14. Recomendações         | Pendente     | Critérios determinísticos, explicação e configuração.                                                            |
| 15. Aprendizagem          | Pendente     | Extensão dos roadmaps com estudos, histórico e recomendações.                                                    |
| 16. Automações            | Pendente     | Preferências persistentes e controlo de automações internas.                                                     |

O denominador considera as 12 secções funcionais da continuação. Três secções estão implementadas (25%), cinco estão parciais e quatro estão pendentes. Esta proporção mede secções completas da continuação.

A última corrida focada aprovou os três casos selecionados de 41, com 38 casos fora do filtro, código 0 e duração de 101,60 s. O rollback e a reaplicação das duas migrations ocorreram no PostgreSQL isolado, dentro de uma transação revertida ao final. A suite também verificou o escopo dos indicadores, a deduplicação no Finance, o filtro financeiro, a revogação do portal e o isolamento do histórico de candidaturas.

A sprint continua aberta nos pontos registados na tabela. Integrações reais com IA, GitHub e GitLab pertencem à Sprint 15.

Na continuação, lint, typecheck e build passaram na API e na web. O build web gerou 42 páginas. A leitura da tabela de migrations devolveu os dois registos esperados antes de o comando Docker terminar com HTTP 500. A regressão completa e a verificação visual em navegador ficaram por executar neste checkpoint.

## Continuação final do Developer

| Área                              | Alterações desta execução                                                                                                                                                                                                                                                                                                     |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Financeiro e portal               | Pagamentos parciais idempotentes criam movimentos no Finance e reduzem o saldo pendente. Anular um pagamento repõe o saldo. O portal aceita mensagens e decisões de entrega, permite downloads de PDFs publicados e apresenta rendimentos escolhidos pela equipa.                                                             |
| Freelance e documentos comerciais | Gestão de equipas, sprints e releases, subtarefas, dependências, comentários e menções internas. Propostas, orçamentos e contratos com valores em cêntimos, referências no mesmo projeto, histórico e exportação pelo navegador. Há consulta de projetos por cliente e criação explícita de um rascunho privado no portfólio. |
| Recrutamento                      | Vagas empresariais, candidaturas internas, CV autorizado, etapas, entrevistas, avaliações privadas, mensagens e convites com consentimento explícito. A recomendação explica as competências públicas que correspondem à vaga. Preferências do Owner e da vaga controlam as recomendações.                                    |
| Aprendizagem                      | Roadmaps com datas, competências, conteúdos HTTPS, exercícios, histórico de conclusão e questionários corrigidos no backend. Os planos sugeridos e a priorização de atividades podem ser desativados por perfil.                                                                                                              |
| Dashboard                         | Os indicadores financeiros e de recrutamento são condicionados pelas permissões. Os agregados de CVs, candidaturas e aprendizagem usam o perfil no workspace atual.                                                                                                                                                           |

As migrations incrementais vão de `1765570000000-CreateFinanceSettlements` a `1765660000000-CreateDeveloperRecruitmentPreferences`. Mantêm os movimentos financeiros históricos e as migrations anteriores. PDFs do portal ficam no PostgreSQL com limite de 5 MB por documento, dez documentos por projeto, acesso autenticado da equipa e partilha explícita por ligação revogável. Aprovar uma entrega ou marcar um contrato como ativo não cria pagamentos, assinaturas certificadas ou notificações externas.

O primeiro E2E focado encontrou um decorador de cabeçalho aplicado a uma classe. Depois da correção, uma corrida perdeu a conexão PostgreSQL no setup. A sonda Node confirmou posteriormente a identidade da base de testes. Na corrida seguinte, passou o fluxo de pagamentos e portal e falhou a mensagem de recrutamento por um parâmetro SQL com tipos conflitantes. Foi acrescentado um cast explícito. A regressão final aprovou os 43 E2E no PostgreSQL isolado saas_auth_test em 723,17 s. O lint, o typecheck e o build passaram na API e na web. A web aprovou 62 unitários e o build gerou 43 páginas. A primeira execução final dos unitários da API registou 113 aprovações e uma falha no mock transacional dos roadmaps, corrigida para refletir o bloqueio pessimista da consulta.

### Superfícies e autorização

| Fluxo                                                           | Superfície                                                                                  | Autorização                                                                                           |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Projetos, clientes, equipas, documentos comerciais e pagamentos | `/workspace/[slug]/developer/freelance` e API `organizations/:slug/developer/work`          | Membership no workspace e permissões da operação. As ações de projeto também verificam a atribuição.  |
| Portal externo                                                  | `/client-project/[token]` e API `developer-client-portal`                                   | Ligação revogável limitada a um projeto. Só expõe entregas, PDFs e receitas autorizados.              |
| Vagas, candidaturas, avaliações e convites                      | `/workspace/[slug]/developer/recruitment` e API `organizations/:slug/developer/recruitment` | A candidatura e as mensagens têm escopo próprio. Avaliações e notas exigem acesso empresarial à vaga. |
| Estudos                                                         | `/workspace/[slug]/developer/roadmap` e API Developer                                       | Preferências, planos, histórico e questionários pertencem ao perfil do utilizador no workspace.       |

A exportação de propostas e orçamentos usa o diálogo de impressão do navegador. Os PDFs do portal são carregados pela equipa e têm metadados de visibilidade explícitos. A partilha de CVs com recrutadores ocorre através da candidatura.

A repetição dos unitários da API aprovou os 114 casos. A verificação de interface neste ambiente cobriu o build e as rotas geradas. A revisão visual em navegador permanece por executar.
