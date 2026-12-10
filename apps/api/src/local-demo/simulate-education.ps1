param(
  [ValidateRange(1, 65535)][int]$Port = 3001,
  [ValidatePattern('^[a-zA-Z0-9-]{1,30}$')][string]$Scenario = 'sample',
  [ValidatePattern('^\d{4}-\d{2}-\d{2}$')][string]$RenewalOn = ([DateTime]::UtcNow.AddDays(10).ToString('yyyy-MM-dd'))
)

$ErrorActionPreference = 'Stop'
if ($env:NODE_ENV -ne 'development') { throw 'Use the local development demo.' }
if ($env:SAAS_INTEGRATION_TEST_KEY -notmatch '^[A-Za-z0-9_-]{43}$') {
  throw 'Set SAAS_INTEGRATION_TEST_KEY to the credential of the synthetic education project.'
}
$headers = @{ Authorization = "Bearer $env:SAAS_INTEGRATION_TEST_KEY" }
$endpoint = "http://127.0.0.1:$Port/api/v1/integrations/events"
$events = @(
  @{ externalId = "demo-enrollment-$Scenario"; kind = 'student.enrolled'; reference = "demo-student-$Scenario" },
  @{ externalId = "demo-lesson-$Scenario"; kind = 'lesson.completed'; reference = "demo-student-$Scenario" },
  @{ externalId = "demo-payment-$Scenario"; kind = 'student.payment-recorded'; reference = "demo-student-$Scenario"; amountCents = 2500 },
  @{ externalId = "demo-student-active-$Scenario"; kind = 'student.status'; reference = "demo-student-$Scenario"; sequence = 1; status = 'active' },
  @{ externalId = "demo-subscription-active-$Scenario"; kind = 'subscription.status'; reference = "demo-subscription-$Scenario"; sequence = 1; status = 'active'; renewalOn = $RenewalOn },
  @{ externalId = "demo-subscription-canceled-$Scenario"; kind = 'subscription.status'; reference = "demo-former-subscription-$Scenario"; sequence = 1; status = 'canceled' },
  @{ externalId = "demo-payment-pending-$Scenario"; kind = 'payment.status'; reference = "demo-invoice-$Scenario"; sequence = 1; status = 'pending'; amountCents = 1400 }
)
foreach ($event in $events) {
  $result = Invoke-RestMethod -Method Post -Uri $endpoint -Headers $headers -ContentType 'application/json' -Body ($event | ConvertTo-Json -Compress) -TimeoutSec 30 -MaximumRedirection 0
  [pscustomobject]@{ Event = $event.externalId; Id = $result.id; Duplicate = $result.duplicate }
}
