import type { EntityManager } from 'typeorm';

export async function lockBarberProviderEvent(
  manager: EntityManager,
  providerId: string,
) {
  await manager.query(
    "SELECT pg_advisory_xact_lock(hashtextextended('barber-webhook:' || $1, 0))",
    [providerId],
  );
}

export async function applyBarberProviderEvent(
  manager: EntityManager,
  providerId: string,
) {
  await manager.query(
    `WITH matched AS (
       SELECT n.id, i.event_type FROM barber_notifications n
       JOIN barber_webhook_inbox i ON i.provider_id = n.provider_id
       WHERE n.provider_id = $1
     ), changed AS (
       UPDATE barber_notifications n
       SET status = CASE WHEN m.event_type = 'email.delivered' THEN 'DELIVERED' ELSE 'FAILED' END,
           reason = CASE WHEN m.event_type = 'email.delivered' THEN NULL ELSE m.event_type END,
           updated_at = now()
       FROM matched m WHERE n.id = m.id AND
         (n.status = 'SENT' OR (n.status = 'FAILED' AND m.event_type = 'email.delivered'))
     )
     DELETE FROM barber_webhook_inbox
     WHERE provider_id = $1 AND EXISTS (SELECT 1 FROM matched)`,
    [providerId],
  );
}
