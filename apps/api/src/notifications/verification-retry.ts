import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
} from 'node:crypto';
import type { DataSource, EntityManager } from 'typeorm';
type Job = {
  reference: string;
  organization_id: string;
  flow_hash: string;
  channel: 'sms' | 'whatsapp';
  sender: string;
};
type Content = { destination: string; code: string; from: string };
function key() {
  const secret = process.env.PUBLIC_BOOKING_VERIFICATION_KEY;
  if (!secret || Buffer.byteLength(secret) < 32)
    throw new Error('Verification unavailable');
  return createHmac('sha256', secret).update('booking-retry-v1').digest();
}
function binding(j: Job) {
  return Buffer.from(
    JSON.stringify([
      j.reference,
      j.organization_id,
      j.flow_hash,
      j.channel,
      j.sender,
    ]),
  );
}
export function seal(j: Job, content: Content) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  cipher.setAAD(binding(j));
  return Buffer.concat([
    iv,
    cipher.update(JSON.stringify(content)),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
}
export function open(j: Job, payload: Buffer) {
  const cipher = createDecipheriv(
    'aes-256-gcm',
    key(),
    payload.subarray(0, 12),
  );
  cipher.setAAD(binding(j));
  cipher.setAuthTag(payload.subarray(-16));
  return JSON.parse(
    Buffer.concat([
      cipher.update(payload.subarray(12, -16)),
      cipher.final(),
    ]).toString(),
  ) as Content;
}
export async function enqueue(m: EntityManager, j: Job, content: Content) {
  await m.query(
    `INSERT INTO verification_retry(reference,organization_id,flow_hash,channel,sender,payload,expires_at)
 SELECT $1,organization_id,flow_hash::text,$4,$5,$6,expires_at FROM public_booking_verifications
 WHERE organization_id=$2 AND flow_hash=$3 AND phone_verified_at IS NULL AND expires_at>now() ON CONFLICT DO NOTHING`,
    [
      j.reference,
      j.organization_id,
      j.flow_hash,
      j.channel,
      j.sender,
      seal(j, content),
    ],
  );
}
export async function drain(
  data: DataSource,
  send: (j: Job, c: Content) => Promise<void>,
) {
  await data.query(`UPDATE verification_retry SET payload=NULL,state=CASE WHEN state='claimed' THEN 'unconfirmed' ELSE 'suppressed' END,updated_at=now()
 WHERE (state='claimed' AND updated_at<now()-interval '1 minute') OR (state='waiting' AND expires_at<=now()+interval '30 seconds')`);
  const [job] = await data.query<
    (Job & { payload: Buffer })[]
  >(`WITH candidate AS (
 SELECT j.* FROM verification_retry j JOIN provider_dispatch d ON d.provider='twilio' AND d.reference=j.reference AND d.organization_id=j.organization_id AND d.channel=j.channel
 JOIN provider_receipt e ON e.provider=d.provider AND e.reference=j.reference AND e.state='retry_temporary'
 WHERE j.state='waiting' AND j.expires_at>now()+interval '30 seconds'
 ORDER BY j.expires_at LIMIT 1 FOR UPDATE OF j SKIP LOCKED
 ),claimed AS (UPDATE verification_retry j SET state='claimed',payload=NULL,updated_at=now() FROM candidate c WHERE j.reference=c.reference RETURNING c.*)
 SELECT * FROM claimed`);
  if (!job) return;
  let outcome = 'suppressed';
  try {
    const content = open(job, job.payload);
    const allowed = await data.query<unknown[]>(
      `SELECT 1 FROM public_booking_verifications v
 JOIN organizations o ON o.id=v.organization_id AND o.is_active
 JOIN channel_preferences p ON p.organization_id=v.organization_id AND p.channel=$3 AND p.enabled AND p.sender=$4
 JOIN provider_latest l ON l.reference=$5 AND l.provider='twilio' AND l.state IN ('failed','undelivered')
 JOIN public_booking_pages b ON b.organization_id=v.organization_id AND b.module_key=v.module_key AND b.enabled
 JOIN organization_modules a ON a.organization_id=b.organization_id AND a.key=b.module_key AND a.enabled
 WHERE v.organization_id=$1 AND v.flow_hash=$2 AND v.phone_verified_at IS NULL AND v.phone_attempts<5 AND v.expires_at>now()+interval '30 seconds'
 AND NOT EXISTS(SELECT 1 FROM provider_receipt WHERE provider='twilio' AND reference=$5 AND state='retry_blocked')`,
      [
        job.organization_id,
        job.flow_hash,
        job.channel,
        job.sender,
        job.reference,
      ],
    );
    if (allowed.length) {
      outcome = 'unconfirmed';
      await send(job, content);
      outcome = 'accepted';
    }
  } catch {
    /* Never replay an indeterminate send. */
  }
  await data.transaction(async (m) => {
    await m.query(
      "UPDATE verification_retry SET state=$2,updated_at=now() WHERE reference=$1 AND state='claimed'",
      [job.reference, outcome],
    );
    await m.query(
      "INSERT INTO provider_receipt(provider,reference,state,rank) VALUES('twilio',$1,$2,0) ON CONFLICT DO NOTHING",
      [job.reference, 'retry_' + outcome],
    );
  });
}
