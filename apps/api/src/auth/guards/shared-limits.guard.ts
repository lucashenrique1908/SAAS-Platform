import { createHash, randomInt } from 'node:crypto';
import {
  HttpException,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import type { AuthenticatedRequest } from '../auth.types.js';
const defaults = {
  auth: 10,
  billing: 10,
  upload: 10,
  support: 10,
  booking: 20,
  integration: 30,
  repositories: 20,
  privacy: 5,
  verification: 5,
};
type Feature = keyof typeof defaults;
export async function consume(
  data: Pick<EntityManager, 'query'>,
  feature: Feature,
  identity: string,
) {
  const configured = Number(
    process.env['REQUEST_LIMIT_' + feature.toUpperCase()],
  );
  const maximum =
    Number.isSafeInteger(configured) && configured > 0
      ? Math.min(configured, defaults[feature])
      : defaults[feature];
  const digest = createHash('sha256')
    .update(feature + ':' + identity)
    .digest('hex');
  const rows = await data.query<unknown[]>(
    `INSERT INTO request_limits(digest,hits,expires_at)
 VALUES($1,1,statement_timestamp()+interval '60 seconds')
 ON CONFLICT(digest) DO UPDATE SET
 hits=CASE WHEN request_limits.expires_at<=statement_timestamp() THEN 1 ELSE request_limits.hits+1 END,
 expires_at=CASE WHEN request_limits.expires_at<=statement_timestamp() THEN excluded.expires_at ELSE request_limits.expires_at END
 WHERE request_limits.hits<$2 OR request_limits.expires_at<=statement_timestamp() RETURNING hits`,
    [digest, maximum],
  );
  if (!rows.length) throw new HttpException('Too many requests', 429);
  if (randomInt(100) === 0)
    await data.query(`DELETE FROM request_limits WHERE digest IN
 (SELECT digest FROM request_limits WHERE expires_at<now() LIMIT 200 FOR UPDATE SKIP LOCKED)`);
}

@Injectable()
export class SharedLimitsGuard implements CanActivate {
  constructor(private readonly data: DataSource) {}
  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const name = context.getClass().name;
    if (req.authUser && name === 'DeveloperIntegrationsController')
      await consume(this.data, 'repositories', 'user:' + req.authUser.id);
    if (req.authUser && name === 'PrivacyController')
      await consume(this.data, 'privacy', 'user:' + req.authUser.id);
    if (
      (process.env.NODE_ENV === 'test' && !process.env.TEST_SHARED_LIMITS) ||
      ['GET', 'OPTIONS', 'HEAD'].includes(req.method)
    )
      return true;
    const controller = context.getClass().name;
    const feature: Feature | undefined =
      controller === 'AuthController' || controller === 'PlatformMfaController'
        ? 'auth'
        : controller === 'ConnectController' ||
            controller === 'ProfessionalConnectController' ||
            controller === 'ChannelController' ||
            controller === 'SimulationController' ||
            (controller === 'StripeBillingController' &&
              context.getHandler().name !== 'webhook')
          ? 'billing'
          : controller.startsWith('Support')
            ? 'support'
            : controller.startsWith('PublicBooking')
              ? 'booking'
              : req.is('multipart/form-data')
                ? 'upload'
                : undefined;
    if (feature)
      await consume(
        this.data,
        feature,
        req.authUser ? 'user:' + req.authUser.id : 'ip:' + req.ip,
      );
    return true;
  }
}
