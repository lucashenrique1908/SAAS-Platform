export interface NotificationEmail {
  to: string;
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
}

export type NotificationDelivery =
  | { providerId: string }
  | { reason: string; retryable: boolean; retryAfterSeconds?: number };

export interface NotificationProvider<Payload> {
  send(payload: Payload, idempotencyKey: string): Promise<NotificationDelivery>;
}

export async function attemptDelivery<Payload>(
  provider: NotificationProvider<Payload>,
  payload: Payload,
  idempotencyKey: string,
  attempts: number,
  retrySeconds: readonly number[],
) {
  let result: NotificationDelivery;
  try {
    result = await provider.send(payload, idempotencyKey);
  } catch {
    result = { reason: 'PROVIDER_UNAVAILABLE', retryable: true };
  }
  if ('providerId' in result)
    return {
      status: 'SENT',
      providerId: result.providerId,
      reason: null,
      delay: undefined,
    };
  const delay = result.retryable ? retrySeconds[attempts] : undefined;
  return {
    status: delay ? 'QUEUED' : 'FAILED',
    reason: result.reason,
    providerId: null,
    delay: delay ? Math.max(delay, result.retryAfterSeconds ?? 0) : undefined,
  };
}
