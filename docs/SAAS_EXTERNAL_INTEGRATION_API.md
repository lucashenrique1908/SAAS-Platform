# API de projetos externos

1. Como Owner, abra `/workspace/<slug>/external-projects` e crie um projeto Ensino.
2. Emita uma credencial com `events:write` para ingestão e `events:read` para consulta. Guarde-a no backend externo.
3. Envie `POST /api/v1/integrations/events` com autenticação Bearer e um identificador estável no negócio externo.

```json
{
  "externalId": "english-payment-001",
  "kind": "student.payment-recorded",
  "reference": "student-demo-01",
  "amountCents": 2500
}
```

```powershell
$headers = @{ Authorization = "Bearer $env:SAAS_INTEGRATION_TEST_KEY" }
$event = @{ externalId = 'english-payment-001'; kind = 'student.payment-recorded'; amountCents = 2500 }
Invoke-RestMethod -Method Post -Uri 'http://localhost:3001/api/v1/integrations/events' -Headers $headers -ContentType 'application/json' -Body ($event | ConvertTo-Json)
```

A consulta GET ao mesmo caminho devolve até 50 eventos do projeto. Use `?before=<id>` com o ID da última linha para consultar a página seguinte. Repetir o mesmo identificador e conteúdo devolve `duplicate: true`. Alterar o conteúdo com o mesmo identificador devolve 409. Credenciais inválidas, expiradas ou revogadas devolvem 401 e escopos insuficientes devolvem 403.

O Owner pode revogar chaves via `POST /organizations/:slug/external-projects/:id/credentials/:credential/revoke` ou substituí-las ao emitir uma nova credencial com o campo `replaces`. O valor integral é entregue apenas na emissão. Pagamentos de alunos são eventos operacionais e não são lançados no Finance nem na cobrança do SaaS.

## Simulação de ensino

Na demo, entre como `english-teacher`, abra English Studio Demo e emita uma credencial `events:write`. No PowerShell local, defina `NODE_ENV=development` e coloque a credencial na variável de processo `SAAS_INTEGRATION_TEST_KEY`. Execute:

```powershell
.\apps\api\src\local-demo\simulate-education.ps1 -Scenario sample
Remove-Item Env:\SAAS_INTEGRATION_TEST_KEY
```

Atualize a página do projeto. Deverá ver uma inscrição adicional e 2500 unidades mínimas recebidas. Reutilize o mesmo cenário para verificar a idempotência. Dados de cancelamento, renovação e valores pendentes dependem de eventos ainda por implementar.

## Estados do projeto de ensino

Os novos eventos student.status, subscription.status e payment.status exigem reference, sequence positiva crescente por referência e status. Alunos aceitam active ou inactive. Assinaturas aceitam active ou canceled e podem indicar renewalOn em YYYY-MM-DD. Pagamentos aceitam pending, paid ou refused e exigem amountCents positivo. Use identifiers externos distintos para eventos distintos. A mesma referência, tipo e sequência só pode representar um evento. O painel usa a maior sequência por referência e mantém histórico financeiro recente. A janela de renovação é de 30 dias em UTC.

O simulador aceita -RenewalOn. Utilize a mesma data e o mesmo cenário para verificar repetição idempotente. Os valores do projeto permanecem separados da cobrança SaaS e do financeiro do workspace.

## Escopo das categorias e diagnóstico

O registo de projetos aceita `education`, `retail`, `services`, `booking` e `custom`. A identificação do projeto, as credenciais com escopos e a receção idempotente de eventos são comuns. O modelo de estados e as projeções específicas de alunos e pagamentos pertencem à categoria de ensino. Outras categorias podem usar o envelope comum quando compatível com os eventos oferecidos. Novas projeções sectoriais requerem um contrato próprio.

As falhas de eventos depois de resolver a credencial registam categoria, status HTTP e correlação no projeto. O histórico administrativo exclui credenciais, corpos de pedidos e payloads dos eventos. A rejeição de um token inválido ou a validação de DTO anterior à resolução da credencial não produz uma entrada por projeto.

A listagem de eventos devolve as 50 ocorrências mais recentes do projeto, ordenadas por identificador decrescente. Para continuar, envie o identificador do último elemento devolvido como `before`. O limite do cursor é exclusivo. Uma lista curta marca o fim das ocorrências disponíveis, e um cursor malformado devolve HTTP 400. Credenciais de um projeto continuam a devolver exclusivamente ocorrências desse projeto, independentemente do cursor utilizado.
