# Relatório consolidado das Sprints 9, 10 e 11

## Resumo executivo

A missão partiu de `809ff4e`, merge da Sprint 8 em `develop` pelo PR #16. A operação Barber já tinha agenda, pagamentos e reembolsos, mas o caixa empresarial e os relatórios dependiam de contratos da vertical. O trabalho introduziu uma fonte de leitura financeira por organização, relatórios com adaptador operacional e agendamento público com regras e persistência próprias, integrado no motor Barber.

Os documentos da auditoria foram preservados. Os requisitos da missão definiram os critérios de aceitação usados no projeto, pois não foi usada uma fonte de backlog independente.

## Estado dos achados

| Achado | Estado                 | Evidência e alcance                                                                                                                                                                                                                             |
| ------ | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AUD-01 | Resolvido              | `FinanceModule` e `finance_entries` expõem caixa empresarial sem impor marcações a receitas e despesas gerais. Pagamentos e reembolsos históricos são lidos na origem.                                                                          |
| AUD-02 | Parcialmente resolvido | Finanças, relatórios e publicação agem como capacidades próprias, com fonte Barber. A ativação ainda usa catálogo, permissões e constraints tipadas do Core.                                                                                    |
| AUD-03 | Parcialmente resolvido | Motor Barber reutilizado em comandos públicos. Autoria pública explícita, confirmação configurável, catálogo publicado e quota transacional.                                                                                                    |
| AUD-04 | Parcialmente resolvido | CI alinhada com alvo descartável e suite valida identidade efetiva antes de alterações. A execução local anterior de E2E passou. O Prettier passou após normalização local dos fins de linha. Os workflows remotos aguardam execução no GitHub. |
| AUD-05 | Parcialmente resolvido | Relatórios têm agregações SQL, limites e planos EXPLAIN. A listagem operacional legada permanece como candidato a otimização independente.                                                                                                      |
| AUD-06 | Parcialmente resolvido | Origens financeiras agregadas por moeda, com fórmula partilhada pelo Financeiro e Relatórios. As projeções de estado legado permanecem nos fluxos Barber.                                                                                       |
| AUD-07 | Parcialmente resolvido | FKs restringem eliminação de organizações com histórico de pagamentos ou lançamentos empresariais. Políticas de retenção e anonimização ainda exigem decisão do operador.                                                                       |
| AUD-08 | Parcialmente resolvido | A publicação reaproveita a fila existente e testa tratamento de notificações sem email. Métricas e capacidade de múltiplas réplicas aguardam ensaios de operação.                                                                               |
| AUD-09 | Parcialmente resolvido | Financeiro, Relatórios e publicação têm áreas próprias. As restantes operações Barber mantêm a interface existente.                                                                                                                             |
| AUD-10 | Parcialmente resolvido | BFF verifica origem, limites por rota protegem pedidos públicos e a quota por telefone usa PostgreSQL. Limites distribuídos, encaminhamento de IP e políticas de logs dependem da implantação.                                                  |
| AUD-11 | Parcialmente resolvido | Migrations e compatibilidade foram testadas no PostgreSQL isolado. Backups e recuperação de produção aguardam teste operacional.                                                                                                                |
| AUD-12 | Parcialmente resolvido | Novas áreas têm idioma pt-PT nas suas regiões. Localização global permanece fora da alteração.                                                                                                                                                  |

## Entregas por Sprint

| Sprint | Branch e commit                                       | Funcionalidades                                                                                                                                                                | Relatório e evidência                                                                     |
| ------ | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| 9      | `feature/barber-sprint-9` · `4dbffc0`                 | Diário empresarial, movimentos Barber por proveniência, receitas/despesas, reversões, categorias, períodos locais, filtros, exportação CSV, autorização e retenção financeira. | [Relatório Sprint 9](BARBER_SPRINT_9.md), 15 capturas em `artifacts/sprint-9-visual/`.    |
| 10     | `feature/barber-sprint-10` · `4eb6722`                | Indicadores financeiros reconciliados, períodos comparáveis, módulos, rankings operacionais, clientes, profissionais e agenda.                                                 | [Relatório Sprint 10](BARBER_SPRINT_10.md), 15 capturas em `artifacts/sprint-10-visual/`. |
| 11     | `feature/barber-sprint-11` · `por validar e commitar` | Configuração Owner/Admin, reserva sem conta, disponibilidade transacional, limite por telefone, confirmação AUTO/MANUAL, gestão por token e notificações.                      | [Relatório Sprint 11](BARBER_SPRINT_11.md), Validação visual pendente.                    |

Os artefactos de Sprint contêm dados sintéticos e verificações de browser. A validação de acessibilidade tem o âmbito da navegação e das ferramentas usadas.

## Testes

| Execução                    | API unitários |                              API E2E | Frontend | Outras verificações                                                |
| --------------------------- | ------------: | -----------------------------------: | -------: | ------------------------------------------------------------------ |
| Auditoria global            |           101 | 35 casos identificados, sem execução |       60 | 50 avisos de formatação reportados na altura.                      |
| Linha de base E2E da missão |             — |             33 aprovados, 2 timeouts |        — | Primeira execução após alinhar alvo e proteção de identidade.      |
| Sprint 9                    |           101 |                                   36 |       60 | Lint, typecheck, builds, migrations e browser.                     |
| Sprint 10                   |           101 |                                   36 |       62 | Lint, typecheck, builds, EXPLAIN e browser.                        |
| Sprint 11                   |           105 |                                   37 |       62 | Lint, typecheck, builds e migrations aprovados. Browser bloqueado. |

As contagens de cada linha são de suites dessa etapa. A repetição da suite entre Sprints é regressão, pelo que a execução final tem **204 testes aprovados** antes das verificações de browser. Os 53 avisos globais atuais do Prettier foram comparados com a base. A verificação dos ficheiros da missão passou.

Os primeiros timeouts da Sprint 9 ocorreram durante verificações concorrentes, e um pedido ainda em curso sobrepôs-se à limpeza de outro caso. As suites E2E foram executadas em série depois de ajustar a execução para parar antes de uma nova limpeza quando ocorre uma falha. Os limites de tempo dos testes permaneceram os mesmos.

## Segurança e integridade

- Configuração do proprietário e administração usam sessão e membership. Member não pode ler totais consolidados, exportações ou configurações de publicação. Os pagamentos operacionais Barber conservam as suas regras de escopo.
- Endpoints de visitante mantêm verificação de origem nos pedidos de escrita, validação estrita do corpo, cache desativada e limites por endpoint. Tokens de gestão são opacos, guardados como hash e revogados quando aplicável. Nenhum token é necessário para descobrir serviços e recursos publicados.
- Quota por telefone normalizado, organização e dia está separada do mecanismo de sessão. O telefone não prova identidade. A criação e a remarcação passam pelo mesmo lock e pelas mesmas verificações de conflito do calendário Barber.
- Preços, durações, destino dos pagamentos e transições da marcação são determinados pelo servidor. Reservar não executa uma transação financeira. A exportação reutiliza a fronteira de acesso do Financeiro, respeita filtros e neutraliza valores interpretáveis como fórmulas.
- As migrations foram aplicadas na base isolada. Os ensaios de rollback e reaplicação usaram dados e estados sintéticos apropriados. Operações que perderiam registos protegidos são recusadas por design.

## Reutilização multissetorial

Barber continua com a sua agenda, snapshots, métodos de pagamento e worker. Os contratos comuns dão a Hairdresser e outras verticais uma forma de projetar os seus movimentos, acrescentar métricas próprias e publicar recursos sem partilhar indiscriminadamente as agendas. Dentist pode usar metadados administrativos e financeiros autorizados. Os dados clínicos continuam fora das tabelas e relatórios transversais. Developer mantém o portfólio, roadmaps e integrações existentes, com possibilidade de contribuir para as mesmas capacidades quando houver regras comerciais. [Guia de integração](SAAS_VERTICAL_INTEGRATION.md).

## Git e revisão no GitHub

Base comum `809ff4e`, seguida de `4dbffc0`, `4eb6722` e `por validar e commitar`. A implementação da Sprint 11 e a documentação consolidada estão no working tree de `feature/barber-sprint-11`. O HEAD continua em `4eb6722`, pois a validação de browser exigida ficou bloqueada. A auditoria em `docs/audits/` e os artefactos anteriores em `artifacts/sprint-3-visual/` permaneceram fora do âmbito dos commits. Consulte as listas por etapa com:

```powershell
git diff --name-status 809ff4e..4dbffc0
git diff --name-status 4dbffc0..4eb6722
git status --short --branch
# Após o commit da Sprint 11:
git diff --name-status 4eb6722..feature/barber-sprint-11
```

Após validar e commitar a Sprint 11, o procedimento para publicar as três branches é:

```powershell
git push -u origin feature/barber-sprint-9
git push -u origin feature/barber-sprint-10
git push -u origin feature/barber-sprint-11
```

1. Abra o PR 9 contra `develop`, o PR 10 inicialmente contra `feature/barber-sprint-9` e o PR 11 inicialmente contra `feature/barber-sprint-10`.
2. Prefira merges que preservem a ancestralidade. Depois de integrar o PR 9, altere a base do PR 10 para `develop` e confirme que o diff contém apenas a Sprint 10. Integre a Sprint 10 e repita o procedimento para o PR 11.
3. Se a integração usar squash ou rebase, as novas SHAs de `develop` podem ficar fora da cadeia das branches originais. Após integrar o PR 9, pode preparar uma branch limpa para o PR 10 a partir de `origin/develop`, aplicando só a alteração de `4eb6722`. Depois de integrar a Sprint 10, prepare uma branch de integração 11 da mesma forma, aplicando os commits de `feature/barber-sprint-10..feature/barber-sprint-11` em ordem. Preserve as branches de origem como referência de revisão.

Exemplo PowerShell para a alternativa com branches de integração:

```powershell
git fetch origin
git switch -c integration/sprint-10 origin/develop
git cherry-pick 4eb6722
git push -u origin integration/sprint-10
# Execute a parte seguinte depois de integrar a Sprint 10 em develop.
git fetch origin
git switch -c integration/sprint-11 origin/develop
git cherry-pick (git rev-list --reverse feature/barber-sprint-10..feature/barber-sprint-11)
git push -u origin integration/sprint-11
```

## Bloqueio da Sprint 11

A suite E2E completa passou com 37 casos. Depois dos ajustes pontuais finais, o caso público voltou a passar em execução serial, incluindo expiração de token. O Edge iniciou, recebeu os assets e o catálogo respondeu com HTTP 200 na API e no BFF. O HTML também confirmou o catálogo renderizado no servidor após o ajuste de SSR, mas a automação continuou a exceder o tempo ao aguardar a página carregada no Edge. A matriz visual e o fluxo interativo completo ficaram por comprovar. O relatório Sprint 11 conserva o checkpoint detalhado.

## Limitações

- A ocupação histórica e categorias históricas de serviços exigem dados que o modelo atual não regista. O relatório explicita essa limitação.
- A recuperação de uma ligação de gestão perdida depende de contacto com a empresa. Os restantes canais e procedimentos de verificação exigem decisões do operador.
- A publicação externa exige definir limites de abuso na camada de implantação, observabilidade, operação de backups e critérios de retenção. Os testes locais e o EXPLAIN em dados sintéticos não são evidência de capacidade de produção.
- A expansão funcional de Developer, Hairdresser e Dentist pertence a trabalho posterior.

**B — EXECUÇÃO PARCIALMENTE CONCLUÍDA, COM PENDÊNCIAS DOCUMENTADAS.**

## Evidências da missão de finalização

O [relatório de validação final](SAAS_SPRINTS_9_10_11_FINAL_VALIDATION.md) regista os resultados desta execução, a classificação atual dos achados, a matriz de browser e os rascunhos dos três PRs.

## Revisão da missão da Sprint 11

O histórico das Sprints 9 e 10 é preservado. A Sprint 11 ganhou políticas independentes, email obrigatório, consulta por dia e aplicação do modo de confirmação às remarcações. O veredito atual e as lacunas de implementação e evidência constam no [relatório final](BARBER_SPRINT_11_FINAL_REPORT.md).

## Missão definitiva da Sprint 11

A missão definitiva tem evidência incremental própria para as migrations e os fluxos públicos. [Checkpoint da Sprint 11](BARBER_SPRINT_11_FINAL_REPORT.md#checkpoint-da-missão-definitiva)

## Verificação de 4 de dezembro de 2026

A cadeia local foi confirmada em `809ff4e` → `4dbffc0` → `4eb6722`. A integração continua condicionada à evidência de regressão independente e aos critérios de aceitação da Sprint 11. Consultar o [relatório final](BARBER_SPRINT_11_FINAL_REPORT.md) e a [validação final](SAAS_SPRINTS_9_10_11_FINAL_VALIDATION.md).
