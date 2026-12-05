# Integração de uma vertical na SaaS Platform

## Contratos e fronteiras

O Core resolve identidade, organização, membership, papel e ativação de módulos. A vertical conserva regras específicas, entidades setoriais e permissões de acesso a dados sensíveis. Registe a chave da nova vertical no catálogo tipado, nas permissões e nas constraints de SQL de forma compatível com os ambientes existentes. Documente os fluxos efetivamente habilitados pela nova integração.

```mermaid
flowchart TD
  Workspace --> Core[Identidade, tenant, papéis e módulos]
  Core --> Finance[FinanceModule]
  Core --> Reports[ReportingModule]
  Visitor[Visitante] --> Public[PublicBookingModule]
  Public --> BookingSource[Adaptador de agenda autorizado]
  Reports --> ReportSource[Adaptador operacional]
  Reports --> Finance
  BookingSource --> Notifications[Eventos de notificação]
  Finance --> Ledger[Projeção de movimentos e diário empresarial]
```

## Financeiro e relatórios

1. Preserve a fonte de verdade de cada recebimento ou reembolso. Para uma vertical com um diário próprio, projete movimentos pelo identificador estável, tenant, módulo, data efetiva, estado e moeda. A projeção existente lê os movimentos Barber. Use-a como exemplo de integração sem copiar lançamentos.
2. Use unidades inteiras mínimas, mantenha snapshots e associe reversões e reembolsos ao original. Mantenha uma chave de idempotência por pedido e preserve a autorização da operação de origem. Valide o impacto de eliminação da organização antes de acrescentar FKs.
3. Reutilize `FinanceService.summary` e a fórmula partilhada no frontend para resultado de caixa. Acrescente um adaptador operacional quando houver dados do segmento. Determine em que data cada evento conta, a granularidade, a identidade do agrupamento e o modo de comparação. Exiba uma indicação de indisponibilidade quando o dado não existir.
4. Teste totais de origem contra a projeção, reembolsos e pagamentos parciais, moedas separadas, períodos locais e visibilidade Owner/Admin/Member. Mantenha aquisição de subscrições da plataforma no domínio comercial do SaaS.

```mermaid
sequenceDiagram
  participant Operator as Operador autorizado
  participant Vertical as Fonte financeira da vertical
  participant Projection as Projeção financeira
  participant Report as Relatório do workspace
  Operator->>Vertical: Registar recebimento ou reembolso com referência
  Vertical->>Vertical: Validar escopo, montante, concorrência e idempotência
  Report->>Projection: Agregar por organização, módulo, período e moeda
  Projection->>Vertical: Ler movimentos e snapshots originais
  Projection-->>Report: Totais, pendências e reembolsos
```

## Agenda pública

1. Integre catálogo e disponibilidade publicados como um adaptador. Aplique a política de granularidade, duração, recursos e transições da própria vertical. O adaptador Barber usa o motor existente.
2. Separe identidade administrativa do cliente e conta autenticável. Obtenha organização, módulo, catálogo, preço e estado no servidor. Minimize contactos e evite usar o telefone como prova de propriedade.
3. Registe origem, quota, referência de operação e hash de token no domínio público. Num fluxo concorrente, coordene o lock de agenda com o lock partilhado de quota do tenant, telefone normalizado e dia local. Sincronize cancelamentos, mudanças de dia e conclusão da fonte com a projeção de quota. Um token é atribuído à reserva e tem validade limitada. Guarde apenas o hash.
4. Preserve o guard CSRF, valide a origem no BFF, limite o tamanho dos pedidos e mantenha cache desativada em operações públicas. Aplique limites de abuso na camada de implantação para várias réplicas ou quando o proxy esconder o endereço do visitante.
5. Valide isolamento por tenant e módulo, concorrência, idempotência, publicação desativada, tokens inválidos, quota entre verticais e ausência de dados administrativos nas respostas públicas.

```mermaid
flowchart LR
  Request[Pedido] --> Route{Tipo de rota}
  Route -->|Workspace| Session[Sessão válida]
  Session --> Member[Membership no tenant]
  Member --> Role[Papel e módulo autorizado]
  Route -->|Reserva pública| Publication[Publicação ativa e recursos permitidos]
  Publication --> Capability[Quota e autorização por token quando aplicável]
  Role --> Tenant[Consulta ou transação com escopo de organização]
  Capability --> Tenant
```

## Notificações e dados especializados

Grave eventos de agenda dentro da transação do domínio. Use a fila existente com preferências e templates resolvidos pelo tenant. Permita entrega somente para contactos fornecidos e válidos. Automatize verificação de estado e retenção em dados sintéticos. Verifique a estratégia de observabilidade e segredos antes de publicar uma infraestrutura com vários workers.

```mermaid
flowchart LR
  Command[Criação, confirmação, alteração ou cancelamento] --> Transaction[Transação de agenda]
  Transaction --> Queue[Fila persistente]
  Queue --> Worker[Worker e lease]
  Worker --> Recipient{Canal e destinatário válidos?}
  Recipient -->|Sim| Delivery[Entrega com fornecedor configurado]
  Recipient -->|Não| Skip[Registo de entrega ignorada]
```

Dentist pode integrar dados administrativos e totais financeiros aprovados. Prontuários, tratamentos e demais dados clínicos exigem armazenamento, permissões e políticas específicas. Para Developer, o catálogo e os contratos de origem permitem uma integração futura sem alterar o portfólio ou as integrações existentes. Hairdresser pode reutilizar os mesmos contratos com uma fonte própria de profissionais, serviços e agenda.

Consulte os relatórios das [Sprints 9](BARBER_SPRINT_9.md), [10](BARBER_SPRINT_10.md) e [11](BARBER_SPRINT_11.md) para detalhes de validação.

## Evolução da reserva pública

A política por organização e o adaptador para a agenda são os pontos de extensão para Hairdresser, Personal Trainer e outras verticais. A autorização e o contexto de organização devem preceder consultas a profissionais, serviços, reservas e tokens. O motor combinado futuro pode manter a agenda como fonte dos itens, com agregado próprio para quota e gestão. O domínio clínico de Dentist precisa de fronteira de acesso separada. Developer mantém o próprio ciclo funcional. [Backlog futuro](SAAS_FUTURE_SPRINTS_BACKLOG.md)

## Missão definitiva da Sprint 11

A API reutiliza agendamentos operacionais como itens e liga os registos públicos ao agregado pelo identificador raiz. O solver de horários e o contrato de entrega de códigos são separados da configuração de página. O teste para uma segunda vertical continua pendente.

## Verificação de 4 de dezembro de 2026

O agendamento público agrupa referências a marcações da agenda, que mantém os horários e snapshots por serviço. A prova de contacto e o transporte de verificação têm contrato próprio. A implementação atual consulta entidades Barber em caminhos de ciclo de vida e gestão. A adoção por Hairdresser, Personal Trainer ou Dentist exige validar a fronteira com outra agenda. Dentist mantém dados clínicos no seu domínio próprio. A integração de Developer continua independente.
