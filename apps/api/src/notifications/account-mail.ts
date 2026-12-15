import {
  attemptDelivery,
  type NotificationProvider,
} from './notification-delivery.js';
import {
  claimNotificationJobs,
  finishNotificationJob,
} from './notification-queue.js';
import {
  Injectable,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Resend } from 'resend';
type Mail = {
  id: string;
  email: string | null;
  lease_token: string;
  kind: 'renewal' | 'support';
  attempts: number;
};
export const accountMessage = {
  renewal: {
    subject: 'Falha na renovação',
    text: 'A renovação falhou. Tem três dias desde a primeira falha para regularizar o pagamento em Assinatura. Os dados serão preservados.',
  },
  support: {
    subject: 'Resposta ao pedido de apoio',
    text: 'Tem uma resposta disponível. Inicie sessão e consulte os pedidos em Assinatura.',
  },
};
@Injectable()
export class AccountMailWorker implements OnModuleInit, OnModuleDestroy {
  constructor(private readonly data: DataSource) {}
  private timer?: NodeJS.Timeout;
  private busy = false;
  onModuleInit() {
    if (!this.enabled()) return;
    this.timer = setInterval(() => {
      void this.tick().catch(() => console.error('Account mail unavailable'));
    }, 30000);
    this.timer.unref();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }
  private enabled() {
    return (
      process.env.NODE_ENV === 'production' &&
      process.env.ACCOUNT_MAIL_ENABLED === 'true' &&
      Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM)
    );
  }
  async tick() {
    if (this.busy || !this.enabled()) return;
    this.busy = true;
    try {
      const jobs = await claimNotificationJobs<Mail>(
        this.data,
        'account_mail',
        "id,lease_token,kind,attempts,(SELECT u.email FROM users u WHERE u.id=claimed.user_id AND u.email_verified_at IS NOT NULL AND claimed.created_at>now()-interval '12 hours' AND claimed.kind='support') AS email",
        5,
      );
      for (const job of jobs) {
        const result = job.email
          ? await attemptDelivery(
              provider,
              { to: job.email, ...accountMessage[job.kind] },
              'account/' + job.id,
              job.attempts,
              [60, 120, 240, 480],
            )
          : {
              status: 'SKIPPED',
              reason: 'UNAVAILABLE_RECIPIENT_OR_TEST_EVENT',
              providerId: null,
              delay: 0,
            };
        await finishNotificationJob(
          this.data,
          { queue: 'account_mail', attempts: 'account_mail_attempts' },
          {
            id: job.id,
            leaseToken: job.lease_token,
            ...result,
            delay: result.delay ?? 0,
          },
        );
      }
    } finally {
      this.busy = false;
    }
  }
}
const provider: NotificationProvider<{
  to: string;
  text: string;
  subject: string;
}> = {
  async send(message, idempotencyKey) {
    const result = await new Resend(process.env.RESEND_API_KEY).emails.send(
      {
        from: process.env.EMAIL_FROM!,
        ...message,
      },
      { idempotencyKey, signal: AbortSignal.timeout(10000) },
    );
    if (result.data) return { providerId: result.data.id };
    const status = result.error?.statusCode ?? 0;
    return {
      reason: 'PROVIDER_ERROR',
      retryable: !status || status === 429 || status >= 500,
    };
  },
};
