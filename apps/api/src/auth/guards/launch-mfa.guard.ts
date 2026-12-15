import {
  Injectable,
  ForbiddenException,
  type ExecutionContext,
  type CanActivate,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { AuthenticatedRequest } from '../auth.types.js';
import { platformMfaKey } from '../../commerce/platform-mfa-crypto.js';
@Injectable()
export class LaunchMfaGuard implements CanActivate {
  constructor(private readonly data: DataSource) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    if (
      !req.authUser ||
      !['production', 'staging'].includes(
        process.env.NODE_ENV?.toLowerCase() ?? '',
      )
    )
      return true;
    const controller = ctx.getClass().name,
      handler = ctx.getHandler().name;
    if (
      controller === 'PlatformMfaController' ||
      (controller === 'AuthController' &&
        ['logout', 'logoutAll'].includes(handler))
    )
      return true;
    const user = req.authUser.id;
    const [status] = await this.data.query<
      { required: boolean; verified: boolean }[]
    >(
      `SELECT
 (EXISTS(SELECT 1 FROM organization_memberships WHERE user_id=$1 AND role='owner') OR
 EXISTS(SELECT 1 FROM platform_administrators WHERE user_id=$1) OR EXISTS(SELECT 1 FROM platform_mfa WHERE user_id=$1 AND secret IS NOT NULL)) AS required,
 EXISTS(SELECT 1 FROM auth_sessions s JOIN platform_mfa m ON s.user_id=m.user_id WHERE s.user_id=$1 AND s.id=$2
 AND m.secret IS NOT NULL AND s.revoked_at IS NULL AND s.expires_at>now() AND s.platform_mfa_at>now()-interval '30 minutes') AS verified`,
      [user, req.authSession!.id],
    );
    const denied = status.required && (!status.verified || !platformMfaKey());
    await this.data.query(
      'INSERT INTO access_audit(actor_id,action) VALUES($1,$2)',
      [
        user,
        (denied ? 'mfa_required:' : 'request:') + controller + '.' + handler,
      ],
    );
    if (denied)
      throw new ForbiddenException({
        code: 'MFA_REQUIRED',
        message: 'Verify your second factor at /super-admin/mfa.',
      });
    return true;
  }
}
