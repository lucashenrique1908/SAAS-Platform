import type { EntityManager } from 'typeorm';

type Sql = Pick<EntityManager, 'query'>;

function identifier(name: string) {
  if (!/^[a-z][a-z0-9_]*$/.test(name))
    throw new Error('Invalid notification table name.');
  return '"' + name + '"';
}

export function claimNotificationJobs<Job>(
  sql: Sql,
  tableName: string,
  projection: string,
  maxAttempts: number,
) {
  const table = identifier(tableName);
  return sql.query<Job[]>(
    `
    WITH candidates AS (
      SELECT id FROM ${table}
      WHERE attempts<$1 AND (
        (status='QUEUED' AND due_at<=now()) OR
        (status='PROCESSING' AND lease_until<now())
      )
      ORDER BY due_at,id LIMIT 10 FOR UPDATE SKIP LOCKED
    ), claimed AS (
      UPDATE ${table} n SET status='PROCESSING',
        lease_token=gen_random_uuid(),lease_until=now()+interval '10 minutes',updated_at=now()
      FROM candidates WHERE n.id=candidates.id RETURNING n.*
    )
    SELECT ${projection} FROM claimed
  `,
    [maxAttempts],
  );
}

export function finishNotificationJob(
  sql: Sql,
  tables: { queue: string; attempts: string },
  result: {
    id: string;
    leaseToken: string;
    status: string;
    reason: string | null;
    providerId: string | null;
    delay: number;
  },
) {
  const queue = identifier(tables.queue);
  const attempts = identifier(tables.attempts);
  return sql.query(
    `
    WITH finished AS (
      UPDATE ${queue} SET status=$3,reason=$4,provider_id=$5,
        due_at=CASE WHEN $3='QUEUED' THEN now()+make_interval(secs=>$6) ELSE due_at END,
        lease_token=NULL,lease_until=NULL,updated_at=now(),attempts=attempts+1
      WHERE id=$1 AND lease_token=$2 AND status='PROCESSING'
      RETURNING id,attempts
    )
    INSERT INTO ${attempts}(notification_id,attempt,result)
    SELECT id,attempts,coalesce($4,$3) FROM finished WHERE $3 NOT IN ('SKIPPED','CANCELLED')
  `,
    [
      result.id,
      result.leaseToken,
      result.status,
      result.reason,
      result.providerId,
      result.delay,
    ],
  );
}
