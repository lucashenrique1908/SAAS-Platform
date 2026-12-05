# Sprint 10 — Relatórios empresariais

Branch `feature/barber-sprint-10` com base no commit validado `4dbffc0` da Sprint 9. Os requisitos da missão definem a aceitação. A base foi validada antes do início dos trabalhos.

## Entrega em validação

- Área Relatórios no workspace para Owner e Admin com filtro por módulo e período e comparação com o período anterior.
- `GET /organizations/:slug/reports`, protegido por sessão, membership, papel e estado ativo da organização.
- Financeiro usa a mesma consulta de agregação da Sprint 9 e o mesmo cálculo de recebimentos líquidos e resultado de caixa. Exportação usa o CSV financeiro com os limites do período aplicados.
- O adaptador operacional Barber consulta apenas o tenant solicitado e devolve métricas agregadas. As outras verticais podem integrar a interface do relatório quando dispuserem dos respetivos dados e políticas.
- Rankings operacionais, evolução por dia, procura por hora, profissionais, indivíduos associados a fichas de clientes e comparação de estados entre períodos.

```mermaid
flowchart LR
  Workspace --> Guard[Organização e papel]
  Guard --> Reports
  Reports --> Finance[Agregação Finance vinda da Sprint 9]
  Reports --> Source[Adaptador operacional Barber]
  Finance --> DB[(PostgreSQL)]
  Source --> DB
```

## Definições e limites

| Indicador                                | Definição                                                                                                                                               |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Recebimentos e reembolsos                | Movimentos efetivos no período, agregados por moeda e separados das pendências.                                                                         |
| Ranking por quantidade                   | Marcações com estado concluído, agrupadas pelo nome histórico do serviço.                                                                               |
| Procura                                  | Número de marcações com início no período, com os cancelamentos explícitos na vista operacional.                                                        |
| Recebimentos por serviço ou profissional | Movimento pago atribuído à marcação original pelo snapshot. Reembolsos apresentados em separado.                                                        |
| Criados                                  | Data de criação da marcação.                                                                                                                            |
| Restantes estados                        | Estado atual de cada marcação com início no período.                                                                                                    |
| Clientes recorrentes                     | Registos ligados a mais de um atendimento no período ou a um atendimento anterior. Contar fichas de cliente tem limites quando existem duplicados.      |
| Comparação                               | Janelas civis locais, semana começa à segunda-feira, limites customizados de até 366 dias. Para mês, trimestre e ano usa-se o período civil precedente. |

A capacidade histórica por profissional não está disponível quando os horários e as exceções foram alterados sem histórico. Por isso, a interface identifica a limitação de ocupação. A classificação por categoria é financeira. Atribuir uma categoria histórica aos serviços exige dados de catálogo que ainda não existem. Os rankings apresentam até 20 grupos e a série diária até 366 dias.

## Verificações executadas

- API e frontend com lint, typecheck e build aprovados.
- 101 testes unitários da API, 36 E2E na base isolada e 62 testes do frontend aprovados.
- Testes de integração reconciliaram os totais com a fonte financeira, validaram o dia na transição do horário de verão, o período anterior, o módulo de origem e o isolamento por organização e papel.
- A formatação global do frontend detetou os 53 avisos históricos e um no novo teste de totais. O ficheiro novo foi formatado. A formatação global da API passou.
- A Sprint 10 não introduz migrations. Os testes regressivos reaplicam as migrations relevantes na base isolada.

### Planos de consulta

O PostgreSQL gerou planos `EXPLAIN` em modo de só leitura na base `saas_auth_test`. No cenário operacional foram usados `uq_barber_appointment_org_id`, `ix_barber_payment_status` e `uq_barber_clients_org_id`. O plano financeiro combinou ramos da projeção com `Append` e usou índices de movimentos nativos, reversões e pagamentos Barber. Na agregação isolada de serviços, `organization_id` foi condição do índice e o intervalo temporal foi aplicado como filtro. Os planos são estimativas em dados sintéticos e não constituem medições de carga. Para tenants com mais volume, convém medir seletividade e considerar um índice que cubra tenant e data se o filtro temporal se tornar caro.

## Browser e permissão

Foram completadas 15 combinações de Owner, Admin e Member a 375, 390, 768, 1024 e 1440 px, no Edge com o backend e a base de testes locais. Owner e Admin viram o recebimento sintético reconciliado. Member viu a restrição de acesso e a API devolveu 403. O ensaio registou zero casos de overflow horizontal e zero combinações com violações axe-core. As 15 capturas e os resultados por perfil estão em `artifacts/sprint-10-visual/`.

A autenticação da inspeção visual usou sessões sintéticas emitidas pela API antes da abertura do Edge. A fronteira de acesso do frontend e as respostas HTTP foram verificadas na aplicação integrada.

**SPRINT APROVADA PARA PULL REQUEST**

## Validação independente na missão de finalização

A referência `4eb6722` foi exportada para um diretório temporário. Os resultados da nova execução e as evidências originais de browser estão relacionados no [relatório final](SAAS_SPRINTS_9_10_11_FINAL_VALIDATION.md).

## Evidência independente na missão definitiva da Sprint 11

O snapshot de `4eb6722` foi extraído sem mudar a branch de trabalho. O lockfile coincidiu com o da instalação local. A suíte unitária da API aprovou 101 casos em 11 ficheiros, sem falhas ou ignorados. A regressão restante, incluindo E2E independente com base descartável, continua pendente. [Registo da missão](BARBER_SPRINT_11_FINAL_REPORT.md#checkpoint-da-missão-definitiva)

O lint da API também passou no snapshot histórico.

O typecheck e o Prettier da API também passaram no snapshot.

## Regressão independente de 4 de dezembro de 2026

A referência histórica `4eb6722` e o lockfile foram confirmados. O código histórico conserva as verificações de identidade e do DataSource antes de migrations e limpeza dos dados de teste. A regressão E2E independente continua condicionada à recuperação da ligação PostgreSQL em 5433. Os resultados integrados da branch atual são acompanhados no [relatório da Sprint 11](BARBER_SPRINT_11_FINAL_REPORT.md).
