# Comunicação

Os avisos de primeira falha de renovação e de resposta a chamados entram em account_mail na transação de origem. O worker reutiliza notification-queue e notification-delivery em lotes até dez a cada 30 segundos, com bloqueio de linha, histórico, cinco tentativas no máximo e chave de idempotência por aviso. Requer produção, ACCOUNT_MAIL_ENABLED explícito, remetente e credencial do Resend. Apenas avisos de suporte a destinatários verificados são elegíveis. Eventos de renovação são de Stripe Test Mode e ficam sem envio. O identificador do provedor indica aceitação, sem confirmação de entrega. A resposta integral permanece na aplicação.

Preservar outbox, e-mail transacional e notificações existentes. A renovação falhada precisa de enfileiramento único por episódio de carência. Associar entregas ao evento, destinatário, organização e canal. Verificar assinatura e deduplicar recibos antes de alterar o estado. Prever retentativas limitadas, custos e supressão por preferência. Não guardar códigos legíveis em logs.

Resend requer domínio e remetente verificados. WhatsApp Business requer conta, templates e consentimento. SMS requer seleção de fornecedor, limites de tentativa, expiração e intervalo de reenvio. Estes fluxos não foram validados externamente.
