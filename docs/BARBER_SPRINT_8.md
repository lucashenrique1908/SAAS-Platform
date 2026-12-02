# Barber — Sprint 8

A Sprint 8 acrescenta um registo administrativo de recebimentos e reembolsos por marcação. Guardar um movimento não processa uma transação bancária. A interface suporta pagamentos integrais, parciais e por métodos diferentes. Os estados financeiros são independentes da agenda.

## Modelo e regras monetárias

- O PostgreSQL guarda todos os valores em cêntimos inteiros. A moeda inicial é EUR e cada movimento guarda o código da moeda.
- O preço da marcação é o snapshot do serviço nesse agendamento. Editar o serviço no catálogo ou reagendar a mesma marcação com o mesmo serviço não altera esse preço. O primeiro movimento fixa o valor devido do registo financeiro. Uma edição operacional posterior não reabre esse valor.
- O total líquido é o bruto recebido menos o reembolsado. O saldo é o valor devido menos o líquido. Recebimentos acima do saldo e reembolsos acima do remanescente do pagamento original são rejeitados.
- Sem recebimentos, uma marcação com valor devido está pendente. Se existir líquido positivo abaixo do devido, está parcialmente paga. O pagamento integral e a marcação gratuita ficam pagos. Um registo com recebimentos que foram integralmente devolvidos fica reembolsado.
- Cancelar preserva os movimentos anteriores. A API rejeita novos recebimentos e permite o reembolso autorizado. O saldo mostrado numa marcação cancelada não cria uma cobrança exigível.
- Os métodos predefinidos são Dinheiro, Cartão, Transferência bancária e MB WAY. Owner e Admin podem gerir a ordem, ativação e métodos personalizados. O histórico fixa o nome do método que constava no movimento original.
- Cada movimento guarda a data efetiva, a data de registo, o responsável, a referência e as observações. O reembolso guarda o motivo e o identificador do recebimento. Correções são movimentos compensatórios; a API não oferece edição ou eliminação de movimentos.
- Cliente e profissional no movimento são referências históricas copiadas da marcação bloqueada. Os vínculos vivos da marcação podem ser removidos pelas regras anteriores de retenção. As relações vivas de método, marcação e recebimento original são restritas pelas chaves compostas da organização.

```mermaid
erDiagram
  ORGANIZATIONS ||--o{ BARBER_PAYMENT_METHODS : configura
  ORGANIZATIONS ||--o{ BARBER_PAYMENT_MOVEMENTS : delimita
  BARBER_APPOINTMENTS ||--o{ BARBER_PAYMENT_MOVEMENTS : recebe
  BARBER_PAYMENT_METHODS ||--o{ BARBER_PAYMENT_MOVEMENTS : referencia
  BARBER_PAYMENT_MOVEMENTS o|--o{ BARBER_PAYMENT_MOVEMENTS : compensa
```

## Autorização e concorrência

| Perfil | Configurar métodos         | Consultar                                                      | Receber                   | Reembolsar |
| ------ | -------------------------- | -------------------------------------------------------------- | ------------------------- | ---------- |
| Owner  | Sim                        | Organização                                                    | Sim                       | Sim        |
| Admin  | Sim                        | Organização                                                    | Sim                       | Sim        |
| Member | Consulta de métodos ativos | Marcações associadas diretamente ou por delegação, com leitura | Mesmo âmbito, com escrita | —          |

A API reaproveita os guards de sessão, organização, permissões, módulo e CSRF. Uma operação de escrita bloqueia a chave de idempotência da organização e a linha da marcação. O pedido normalizado é identificado por hash. O replay idêntico devolve o mesmo identificador e uma reutilização incompatível devolve conflito. O método ativo é lido com um lock partilhado antes de persistir o recebimento. Os limites são calculados na mesma transação do movimento. O histórico usa uma leitura consistente e páginas de até 25 movimentos.

```mermaid
flowchart LR
  A[Pedido autenticado] --> B[Autorização e bloqueio]
  B --> C[Verificar idempotência e saldo]
  C --> D[Inserir movimento confirmado]
  D --> E[Atualizar histórico e estado derivado]
```

## Endpoints

Rotas relativas a /organizations/:slug/barber.

| Método | Caminho                                                  | Operação                              |
| ------ | -------------------------------------------------------- | ------------------------------------- |
| GET    | /payment-methods                                         | Listar métodos                        |
| POST   | /payment-methods                                         | Criar método personalizado            |
| PATCH  | /payment-methods/:methodId                               | Alterar método                        |
| GET    | /appointments/:appointmentId/payments?page=1             | Obter saldos e histórico              |
| POST   | /appointments/:appointmentId/payments                    | Guardar recebimento                   |
| POST   | /appointments/:appointmentId/payments/:paymentId/refunds | Guardar reembolso                     |
| GET    | /appointments?financialStatus=PARTIALLY_PAID             | Filtrar a agenda no âmbito autorizado |

## Operação e migrations

A migration `1764500000000` acrescenta métodos, movimentos e índices, mantendo `synchronize: false`. O rollback está guardado contra perda de movimentos ou configuração personalizada. Antes de E2E ou rollback, confirmar o contentor `saas-platform-postgres-test-1`, o mapeamento `127.0.0.1:5433` e a identidade efetiva `saas_auth_test` / `saas_test`. A suite confere também os parâmetros efetivos do TypeORM antes de aplicar migrations e limpar fixtures.

Na área Barber, Owner e Admin encontram os métodos junto das configurações. A agenda oferece um filtro financeiro e uma ação de pagamentos por marcação. O diálogo mostra o total, os recebimentos, reembolsos, saldo e movimentos. A interface antecipa o saldo após o movimento e volta a ler os dados da API após a submissão.

A Sprint não integra pagamentos online, bancos, cartões, emissão fiscal, notificações financeiras ou relatórios contabilísticos. A base suporta evolução para a gestão financeira da Sprint 9.

## Evidência automatizada

| Suite        | Testes aprovados | Código |
| ------------ | ---------------: | -----: |
| API unitária |              101 |      0 |
| API E2E      |               35 |      0 |
| Frontend     |               60 |      0 |
| Total        |              196 |      0 |

O total aumenta em 17 face aos 179 testes da Sprint 7. A descoberta de testes continua a incluir `.spec.ts` e `.spec.tsx`.

A migration foi aplicada pelo TypeORM e confirmada na tabela de migrations. A inspeção do catálogo PostgreSQL confirmou os limites de montante, tipos e estados, a unicidade da idempotência e as chaves compostas para marcação, método e recebimento original. A suite executou o rollback com tabelas vazias, a reaplicação e o rollback da transação de ensaio. A execução destrutiva ficou em `saas_auth_test`, com host `127.0.0.1`, porta `5433` e utilizador `saas_test`.

O E2E financeiro confirmou o registo como Owner, Admin e Member com escrita no próprio âmbito, a rejeição por falta de associação ou permissão, o bloqueio entre organizações, o módulo desativado e CSRF. Exercitou métodos mistos, histórico de método renomeado e desativado, múltiplos movimentos, marcações gratuitas, mudança de preço no catálogo e cancelamento. Em pares de operações concorrentes de recebimento ou reembolso, só uma operação acima do limite conjunto ficou confirmada. O mesmo pedido idempotente devolveu o identificador original e o payload diferente obteve conflito. A consulta final confirmou os totais após os conflitos.

## Browser, responsividade e acessibilidade

Usei sessões emitidas pela API para contas de teste, Chrome Headless por CDP e a API Nest na base isolada. Os fornecedores de email estavam simulados. A Owner criou um método personalizado, verificou o erro de montante excessivo, registou 10,00 € e 5,00 € em métodos diferentes e reembolsou 2,00 €. Um duplo clique no segundo recebimento produziu um único movimento. O histórico mostrou 15,00 € recebidos, 2,00 € reembolsados, 13,00 € líquidos e um saldo de 17,00 €. O Admin viu as ações administrativas. O Member não teve acesso a essas ações e registou 1,00 € na marcação do profissional a que estava associado.

| Viewport | Largura útil do documento | Diálogo cliente/scroll | axe-core                                 | Captura                                                |
| -------: | ------------------------: | ---------------------: | ---------------------------------------- | ------------------------------------------------------ |
|   375 px |                    360 px |             327/327 px | 21 aprovadas, 0 incompletas, 0 violações | [375 px](../artifacts/sprint-8-visual/owner-375.png)   |
|   390 px |                    375 px |             342/342 px | 21 aprovadas, 0 incompletas, 0 violações | [390 px](../artifacts/sprint-8-visual/owner-390.png)   |
|   768 px |                    753 px |             720/720 px | 21 aprovadas, 0 incompletas, 0 violações | [768 px](../artifacts/sprint-8-visual/owner-768.png)   |
|  1024 px |                   1009 px |             751/751 px | 21 aprovadas, 0 incompletas, 0 violações | [1024 px](../artifacts/sprint-8-visual/owner-1024.png) |
|  1440 px |                   1425 px |             751/751 px | 21 aprovadas, 0 incompletas, 0 violações | [1440 px](../artifacts/sprint-8-visual/owner-1440.png) |

O diálogo recebeu o foco ao abrir. Tab apresentou foco visível, Shift+Tab manteve o foco dentro dele e Escape fechou-o. Os montantes e estados tinham labels textuais, e o formulário apresentou uma mensagem acessível para o valor excessivo. A auditoria axe-core cobre o diálogo aberto no Chrome, com regras WCAG 2 A/AA e WCAG 2.1 A/AA. [Admin](../artifacts/sprint-8-visual/admin-1440.png) · [Member](../artifacts/sprint-8-visual/professional-1440.png) · [Medições e axe-core](../artifacts/sprint-8-visual/browser-results.json)

## Estado individual

| Tarefa    | Estado    | Implementação e evidência                                                                                                                                               |
| --------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BARBER-30 | Concluída | `barber-payment.entity.ts` e migration `1764500000000`. Schema, constraints, rollback e reaplicação verificados no PostgreSQL isolado.                                  |
| BARBER-31 | Concluída | `barber-payments.service.ts` e `barber-payments.tsx`. Criação no browser, duplicação, desativação, isolamento e preservação do nome histórico no E2E.                   |
| BARBER-32 | Concluída | Controller, DTOs e serviço de pagamentos. E2E de Owner, Admin, Member, CSRF, limites, idempotência e concorrência. Formulário e duplo clique verificados no Chrome.     |
| BARBER-33 | Concluída | `barber-payment-totals.ts` e vista de saldo. Unitários de saldo exato, métodos mistos no E2E e saldo atualizado no Chrome.                                              |
| BARBER-34 | Concluída | Estados derivados, reembolsos compensatórios e marcações gratuitas. E2E de limites, concorrência, reembolso integral e cancelamento. Reembolso parcial no Chrome.       |
| BARBER-35 | Concluída | Agenda, filtro de estado, diálogo e histórico. Ordem por data de registo e identificador. Snapshots verificados no E2E e histórico autenticado no Chrome.               |
| BARBER-36 | Concluída | `app.e2e-spec.ts`, specs API e frontend e auditorias no Chrome. A validação combina testes de contrato, casos de concorrência, regressão, permissões e inspeção visual. |

## Verificações técnicas finais

| Comando                  | API | Frontend |
| ------------------------ | --: | -------: |
| npm.cmd run lint         |   0 |        0 |
| npm.cmd run typecheck    |   0 |        0 |
| npm.cmd run test         |   0 |        0 |
| npm.cmd run build        |   0 |        0 |
| npm.cmd run format:check |   0 |        1 |
| npm.cmd run test:e2e     |   0 |        — |

O check global do frontend reportou 50 avisos, face aos 49 documentados na Sprint 7. A atualização de `barber-operations.tsx` retirou esse caminho da lista. `barber-notifications.tsx` e `barber-notifications.spec.ts` reapareceram por CRLF na cópia de trabalho. O Git confirmou que os dois caminhos coincidem com o commit de referência. Ambos passaram no check que preserva o fim de linha local. O Prettier direcionado aos formatos suportados nesta Sprint passou com código 0.

Após reconstruir a API com as entidades TypeORM finais, voltei ao browser autenticado. Os métodos e o saldo líquido de 14,00 € foram confirmados com o registo do Member, e fechar o diálogo devolveu o foco ao botão da marcação.

A branch é `feature/barber-sprint-8`, com referência inicial em `b0f3496`. Os comandos `git branch --show-current`, `git status --short`, `git diff --stat`, `git diff --check` e `git diff --cached --check` devolveram código 0. O índice ficou vazio. Os artefactos anteriores foram preservados.

### Ficheiros novos e alterados

- Modificado · `apps/api/src/barber/barber-scheduling.service.ts`
- Modificado · `apps/api/src/barber/barber.dto.ts`
- Modificado · `apps/api/src/barber/barber.module.ts`
- Modificado · `apps/api/test/app.e2e-spec.ts`
- Modificado · `apps/web/src/app/workspace/[slug]/barber/page.tsx`
- Modificado · `apps/web/src/components/barber/barber-operations.tsx`
- Modificado · `apps/web/vitest.config.ts`
- Novo · `apps/api/src/barber/barber-payment-totals.spec.ts`
- Novo · `apps/api/src/barber/barber-payment-totals.ts`
- Novo · `apps/api/src/barber/barber-payment.entity.ts`
- Novo · `apps/api/src/barber/barber-payments.controller.ts`
- Novo · `apps/api/src/barber/barber-payments.dto.ts`
- Novo · `apps/api/src/barber/barber-payments.service.ts`
- Novo · `apps/api/src/database/migrations/1764500000000-CreateBarberPayments.ts`
- Novo · `apps/web/src/components/barber/barber-payments.spec.tsx`
- Novo · `apps/web/src/components/barber/barber-payments.tsx`
- Novo · `artifacts/sprint-8-visual/admin-1440.png`
- Novo · `artifacts/sprint-8-visual/browser-results.json`
- Novo · `artifacts/sprint-8-visual/owner-1024.png`
- Novo · `artifacts/sprint-8-visual/owner-1440.png`
- Novo · `artifacts/sprint-8-visual/owner-375.png`
- Novo · `artifacts/sprint-8-visual/owner-390.png`
- Novo · `artifacts/sprint-8-visual/owner-768.png`
- Novo · `artifacts/sprint-8-visual/professional-1440.png`
- Novo · `docs/BARBER_SPRINT_8.md`

## Veredito

**SPRINT 8 APROVADA PARA PULL REQUEST**
