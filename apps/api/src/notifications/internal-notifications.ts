import type { EntityManager } from 'typeorm';

export async function recordInternalNotification(
  manager: EntityManager,
  input: {
    organizationId: string;
    recipients: string[];
    kind: 'task-mention';
    eventKey: string;
  },
) {
  await manager.query('SELECT id FROM organizations WHERE id=$1 FOR SHARE', [
    input.organizationId,
  ]);
  return manager.query(
    `INSERT INTO workspace_notifications(organization_id,recipient_id,kind,event_key)
    SELECT $1,m.user_id,$3,$4
    FROM organization_memberships m
    LEFT JOIN workspace_notification_preferences p
      ON p.organization_id=m.organization_id AND p.recipient_id=m.user_id
    LEFT JOIN workspace_capabilities c
      ON c.organization_id=m.organization_id AND c.key='notifications'
    WHERE m.organization_id=$1 AND m.user_id=ANY($2::uuid[]) AND coalesce(p.mentions_enabled,true)
      AND coalesce(c.mode,'active')='active'
    ON CONFLICT (organization_id,recipient_id,event_key) DO NOTHING`,
    [input.organizationId, input.recipients, input.kind, input.eventKey],
  );
}
