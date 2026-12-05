import type { EntityManager } from 'typeorm';

export async function lockSchedule(
  manager: EntityManager,
  scope: string,
  organizationId: string,
) {
  await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
    scope + ':' + organizationId,
  ]);
}
