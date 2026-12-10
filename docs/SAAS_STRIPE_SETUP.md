# Stripe Test Mode

Configure no processo da API `STRIPE_TEST_SECRET_KEY`, `STRIPE_TEST_WEBHOOK_SECRET`, `STRIPE_PREMIUM_MONTH_PRICE` e `STRIPE_PREMIUM_YEAR_PRICE`. Crie preços recorrentes em EUR de 599 cêntimos por mês e 5990 por ano no ambiente de testes. Configure o portal Stripe no mesmo ambiente e autorize os fluxos de gestão de pagamentos e cancelamento.

O webhook é `POST /commerce/billing/stripe-webhook`. Subscreva `customer.subscription.created`, `customer.subscription.updated` e `customer.subscription.deleted`. Use o segredo próprio do endpoint ou da sessão Stripe CLI. A assinatura usa o corpo bruto e cada evento processado é registado pela chave Stripe.

Abra `/subscription` para selecionar Checkout mensal ou anual. A confirmação utiliza o webhook e a leitura do estado canónico da assinatura. O portal serve para gerir a cobrança. Registe separadamente provas de pagamentos, recusa, renovação, alterações de período e cancelamento quando o ambiente Stripe Test Mode estiver disponível.

O adaptador está restrito a chaves de teste. A revisão de reconciliação financeira, histórico e operação de produção continua pendente.

[Stripe Checkout](https://docs.stripe.com/api/checkout/sessions/create) · [Webhooks Stripe](https://docs.stripe.com/webhooks) · [Stripe Node](https://github.com/stripe/stripe-node)

## Eventos comerciais adicionais

Além das atualizações de assinatura, subscreva invoice.finalized, invoice.paid, invoice.payment_failed, invoice.voided, invoice.marked_uncollectible, refund.created, refund.updated e refund.failed. A API consulta a versão canónica do objeto dentro do processamento, identifica o cliente local e usa os IDs Stripe para deduplicar. Um evento que falhe antes do commit pode ser reenviado ou reprocessado no painel pelo respetivo identificador. Eventos já concluídos permanecem idempotentes.

Os preços Stripe base nas variáveis STRIPE_PREMIUM_MONTH_PRICE e STRIPE_PREMIUM_YEAR_PRICE continuam a identificar os preços originais. A edição administrativa do Premium cria um preço Stripe Test Mode no produto original, associa o novo ID à versão e deixa as assinaturas existentes ligadas ao preço anterior. Sem credenciais, é possível gravar a versão local. Antes de oferecer esse preço no Checkout, volte a guardar a versão com o Stripe Test Mode configurado. O Checkout valida valor, moeda e periodicidade antes de criar a sessão.

Quando forem publicados novos preços Stripe, configure os preços elegíveis no Customer Portal para as mudanças autorizadas pelo operador. A aplicação não altera os itens das assinaturas em curso quando o catálogo é editado.
