# Demonstração local da Sprint 14

A demo usa `postgres-demo` em `127.0.0.1:5434`, com base e utilizador `saas_demo`. A regressão E2E utiliza outra base.

## Iniciar no PowerShell

```powershell
Set-Location C:\Users\conta\Desktop\SAAS\SAAS-Platform
git branch --show-current
$env:SAAS_DEMO_DATABASE_PASSWORD = (Get-Content -Raw -LiteralPath .env.sprint14-demo-db).Trim()
$env:NODE_ENV = 'development'
$env:POSTGRES_HOST = '127.0.0.1'
$env:POSTGRES_PORT = '5434'
$env:POSTGRES_DB = 'saas_demo'
$env:POSTGRES_USER = 'saas_demo'
$env:POSTGRES_PASSWORD = $env:SAAS_DEMO_DATABASE_PASSWORD
docker compose --profile demo up -d postgres-demo
docker compose --profile demo exec -T postgres-demo psql -U saas_demo -d saas_demo -Atqc 'SELECT current_database(),current_user'
npm.cmd run migration:run --workspace=apps/api
$env:SAAS_COMMERCIAL_DEMO = 'true'
npm.cmd run seed:demo --workspace=apps/api
npm.cmd run start:dev --workspace=apps/api
```

Num segundo terminal do repositório, execute `npm.cmd run dev --workspace=apps/web`. As URLs padrão são `http://localhost:3000` e `http://localhost:3001`. O arquivo do PostgreSQL é local e ignorado pelo Git.

## Inventário configurado pelo seed

Todos os logins usam o domínio `@launch-demo.example.test`. As senhas individuais ficam em `%USERPROFILE%\.saas-platform\sprint-14-demo\sprint-14-demo-credentials.json`. O seed reutiliza o arquivo e preserva senhas correspondentes em novas execuções.

Para abrir o arquivo protegido no seu computador, execute no PowerShell:

```powershell
notepad.exe (Join-Path $env:USERPROFILE '.saas-platform\sprint-14-demo\sprint-14-demo-credentials.json')
```

| Prefixo do email       | Papel e cenário                       | Workspace                 |
| ---------------------- | ------------------------------------- | ------------------------- |
| super-admin            | Super Admin local                     | Administração global      |
| developer-free         | Owner Free                            | Pessoal Developer         |
| developer-premium      | Owner Premium manual                  | Pessoal Developer         |
| developer-team-free    | Owner Free                            | Empresa Developer         |
| developer-team-premium | Owner Premium manual                  | Empresa Developer         |
| developer-admin        | Admin Free com benefício empresarial  | Empresa Developer Premium |
| developer-member       | Member Free com benefício empresarial | Empresa Developer Premium |
| barber-free            | Owner Free                            | Barber Free               |
| barber-free-member     | Member Free                           | Barber Free               |
| barber-premium         | Owner Premium manual                  | Barber Premium            |
| barber-admin           | Admin Free com benefício empresarial  | Barber Premium            |
| barber-member          | Member Free com benefício empresarial | Barber Premium            |
| customer               | Cliente final sem membership          | Barber Premium            |
| english-teacher        | Owner com plano privado de ensino     | English Studio Demo       |
| suspended              | Conta suspensa                        | Sem workspace             |
| unverified             | Conta com email por verificar         | Sem workspace             |

## Roteiro disponível

- Como `developer-free`, consulte `/subscription` e tente criar um segundo workspace. A API deve devolver o limite do Free.
- Como `developer-premium`, consulte a concessão manual e o limite de cinco workspaces.
- Como `super-admin`, abra `/super-admin` e verifique a edição auditada com senha atual.
- Como `english-teacher`, abra Projetos externos. A lista deverá incluir English Studio Demo e o evento sintético. Siga o cenário do [simulador no guia de integração](SAAS_EXTERNAL_INTEGRATION_API.md), depois atualize a página. O painel deverá mostrar mais uma inscrição e um recebimento de 2500 unidades mínimas.
- Use `/customer` para a conta `customer`. A conta `suspended` deve ter o login recusado.

O seed inicial cobre contas, workspaces, memberships, concessões manuais, contacto final e ensino. Os estados completos do Stripe, os dados profissionais restantes e a validação visual de todos os papéis continuam pendentes.

## Recuperação de contas demo

Em `/forgot-password`, solicite a recuperação de uma conta fictícia. O serviço de email do ambiente demo grava a mensagem mais recente num arquivo `mail-*.json` protegido no mesmo diretório das credenciais. Abra localmente o link do destinatário e use `/reset-password`. Para testar a alteração autenticada, use a secção Alterar senha em `/profile` e volte a entrar. Mantenha uma referência segura à senha alterada para conservar a capacidade de repetir o seed.

Para restaurar uma conta cujo valor no inventário ficou desatualizado, solicite um novo link em /forgot-password, abra o ficheiro de email da conta na caixa local e defina uma senha escolhida pelo proprietário. Depois de confirmar o login, atualize apenas o campo correspondente ao email no JSON protegido. O seed não redefine senhas de contas existentes.

Para listar os ficheiros de email de demonstração sem copiar o conteúdo para o terminal:

```powershell
Get-ChildItem -LiteralPath (Join-Path $env:USERPROFILE '.saas-platform\sprint-14-demo') -Filter 'mail-*.json' |
  Sort-Object LastWriteTime -Descending |
  Select-Object Name, LastWriteTime
```

Abra o ficheiro relevante no editor local e confirme o destinatário antes de utilizar o link.

## Nova validação comercial da Sprint 14

Após as migrations, para ativar a simulação na API e no terminal de comandos, use as mesmas variáveis da base demo documentadas acima e defina:

```powershell
$env:SAAS_COMMERCIAL_DEMO = 'true'
npm.cmd run simulate:commercial --workspace=apps/api -- premium-month
```

A simulação só funciona em development, com saas_demo/saas_demo em 127.0.0.1:5434. Consulte /subscription com developer-free. Cenários disponíveis: free, premium-month, premium-year, paid, refused, renewed, cancel-scheduled, canceled, grace, grace-expired, downgrade e reactivated. Cada comando substitui apenas o estado simulado dessa conta. Para conferir o plano privado já criado pelo seed, execute o cenário special e entre como english-teacher. Use free no fim para repor o cenário inicial. Nenhum cenário envia operações ao Stripe.

O painel administrativo está em http://localhost:3000/super-admin e o segundo fator em http://localhost:3000/super-admin/mfa. O catálogo público está em http://localhost:3000/pricing. O projeto do professor está em http://localhost:3000/workspace/launch-demo-english-teacher/external-projects.

## Roteiro de aceitação visual autenticada

Abra uma janela privada em http://localhost:3000/login. Use os logins sintéticos com o domínio @launch-demo.example.test e consulte a senha no ficheiro protegido. No navegador, use o modo responsivo a 360 px e confirme que cada formulário permite ler e operar os campos sem deslocamento horizontal. Use apenas dados demo.

| Página                       | Login                                              | Ação                                                                                                                                                                | Resultado esperado                                                                                                        |
| ---------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| /super-admin                 | super-admin                                        | A 360 px, abra os seletores de Conta, Benefício e Concessão.                                                                                                        | Os controlos cabem no ecrã, os rótulos são legíveis e as ações permanecem acessíveis.                                     |
| /super-admin                 | super-admin                                        | Crie um plano privado com código novo, grave dois preços mensais e abra o histórico.                                                                                | Aparecem os dois valores com a respetiva data.                                                                            |
| /super-admin e /subscription | super-admin e developer-free, em sessões separadas | Conceda o plano de teste a developer-free, confirme o plano na assinatura e revogue a concessão.                                                                    | O plano privado aparece durante a concessão e a conta volta a Free após revogar.                                          |
| /super-admin                 | super-admin                                        | Registe um recebimento fictício associado a uma concessão privada de teste com referência única. Filtre pela data de hoje e exporte o CSV.                          | Há uma única linha com a referência e o valor esperado. O CSV corresponde ao filtro.                                      |
| /super-admin/mfa             | super-admin                                        | Com a chave MFA da API configurada conforme o guia, configure TOTP e guarde os códigos de recuperação. Abra nova sessão privada e verifique um código da aplicação. | A sessão nova exige MFA antes de abrir o painel. Um código de recuperação usado com a senha não funciona uma segunda vez. |
| /subscription                | developer-free                                     | Execute premium-month, premium-year, grace, grace-expired e free num terminal demo, e atualize a página após cada comando.                                          | Premium aplica-se nas versões mensal, anual e na tolerância. A conta volta a Free após expirar e mantém os dados.         |

Utilize uma chave MFA estável entre reinícios. O segundo fator configurado permanece associado à conta de demonstração. Consulte SAAS_SUPER_ADMIN_GUIDE.md antes de iniciar este caso. O roteiro não pressupõe credenciais Stripe, e os recebimentos registados nele são fictícios.

## Dados profissionais sintéticos

O seed comercial mantém as 16 identidades sintéticas. A expansão do seed acrescenta cenários Developer e Barber aos workspaces de exemplo Free e Premium. São utilizados identificadores estáveis para os dados profissionais. O seed requer a migração de diagnóstico e suspensão administrativa no PostgreSQL demo isolado. Os testes regressivos utilizam outro PostgreSQL, em 5433.
