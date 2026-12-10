import { BadRequestException, ConflictException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { lockSchedule } from './schedule-lock.js';

type ReservationKey = {
  organizationId: string;
  source: string;
  sourceId: string;
};

type Reservation = {
  resourceId: string;
  startsAt: Date;
  endsAt: Date;
};

export async function saveScheduleReservation(
  manager: EntityManager,
  key: ReservationKey,
  reservation: Reservation | null,
) {
  await lockSchedule(manager, 'shared-scheduling', key.organizationId);
  const identity = [key.organizationId, key.source, key.sourceId];
  if (!reservation) {
    await manager.query(
      `DELETE FROM schedule_reservations
      WHERE organization_id=$1 AND source=$2 AND source_id=$3`,
      identity,
    );
    return;
  }
  const { resourceId, startsAt, endsAt } = reservation;
  if (!Number.isFinite(startsAt.getTime()) || !(endsAt > startsAt))
    throw new BadRequestException('The schedule time is invalid.');
  const params = [...identity, resourceId, startsAt, endsAt];
  const [conflict] = await manager.query<unknown[]>(
    `SELECT source_id FROM schedule_reservations
    WHERE organization_id=$1 AND resource_id=$4
      AND (source,source_id)<>($2,$3)
      AND starts_at<$6 AND ends_at>$5 LIMIT 1`,
    params,
  );
  if (conflict)
    throw new ConflictException('This resource is already reserved.');
  await manager.query(
    `INSERT INTO schedule_reservations
      (organization_id,source,source_id,resource_id,starts_at,ends_at)
    VALUES ($1,$2,$3,$4,$5,$6)
    ON CONFLICT (organization_id,source,source_id) DO UPDATE SET
    resource_id=excluded.resource_id,starts_at=excluded.starts_at,ends_at=excluded.ends_at`,
    params,
  );
}
