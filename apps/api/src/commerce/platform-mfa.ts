import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Header,
  Injectable,
  Post,
  Req,
  UseGuards,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { randomBytes } from 'node:crypto';
import * as argon2 from 'argon2';
import { DataSource, type EntityManager } from 'typeorm';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import {
  decryptFactor,
  encodeBase32,
  encryptFactor,
  platformMfaKey,
  recoveryDigest,
  sameSecret,
  totpCode,
} from './platform-mfa-crypto.js';

const allowUnenrolledLocal = () =>
  ['development', 'test'].includes(process.env.NODE_ENV ?? '');
const factorQuery = `SELECT m.secret,m.pending_secret,m.last_step,m.recovery_digests,m.failed_attempts,
    m.blocked_until>statement_timestamp() AS blocked,
    m.pending_until>statement_timestamp() AND m.pending_session=$2 AS pending,
    EXISTS(SELECT 1 FROM auth_sessions s WHERE s.id=$2 AND s.user_id=$1 AND s.revoked_at IS NULL
      AND s.expires_at>statement_timestamp() AND s.platform_mfa_at>statement_timestamp()-interval '30 minutes') AS verified
  FROM platform_mfa m WHERE m.user_id=$1`;

type Factor = {
  secret: string | null;
  pending_secret: string | null;
  last_step: string | null;
  recovery_digests: string[];
  failed_attempts: number;
  blocked: boolean | null;
  pending: boolean | null;
  verified: boolean;
};

@Injectable()
export class PlatformMfaGuard implements CanActivate {
  constructor(private readonly data: DataSource) {}
  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const [factor] = await this.data.query<Factor[]>(factorQuery, [
      req.authUser!.id,
      req.authSession!.id,
    ]);
    if (!factor?.secret && allowUnenrolledLocal()) return true;
    if (!platformMfaKey() || !factor?.secret || !factor.verified)
      throw new ForbiddenException({
        code: 'PLATFORM_MFA_REQUIRED',
        message: 'Administrative second factor required.',
      });
    return true;
  }
}

class BeginFactor {
  @IsString()
  @MaxLength(1024)
  password!: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  bootstrap?: string;
}

class CodeInput {
  @Matches(/^[0-9]{6}$/)
  code!: string;
}

class RecoverFactor extends BeginFactor {
  @Matches(/^[A-Fa-f0-9]{32}$/)
  code!: string;
}

@Injectable()
export class EnrollmentGuard implements CanActivate {
  constructor(private readonly data: DataSource) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    const [row] = await this.data.query<{ admin: boolean; owner: boolean }[]>(
      `SELECT
 EXISTS(SELECT 1 FROM platform_administrators WHERE user_id=$1) AS admin,
 EXISTS(SELECT 1 FROM organization_memberships WHERE user_id=$1 AND role='owner') OR
 EXISTS(SELECT 1 FROM platform_mfa WHERE user_id=$1 AND secret IS NOT NULL) AS owner`,
      [req.authUser!.id],
    );
    if (row.admin) return req.authUser!.platformRole === 'platform_admin';
    return row.owner && req.authUser!.platformRole !== 'platform_admin';
  }
}
@Controller('super-admin/mfa')
@UseGuards(EnrollmentGuard)
@Throttle({ default: { limit: 8, ttl: 60000 } })
export class PlatformMfaController {
  constructor(private readonly data: DataSource) {}

  @Header('Cache-Control', 'private, no-store')
  @Get()
  async status(@Req() req: AuthenticatedRequest) {
    const [factor] = await this.data.query<Factor[]>(factorQuery, [
      req.authUser!.id,
      req.authSession!.id,
    ]);
    return {
      configured: Boolean(platformMfaKey()),
      enabled: Boolean(factor?.secret),
      verified: Boolean(factor?.verified),
      administrator: req.authUser!.platformRole === 'platform_admin',
      needsBootstrap:
        req.authUser!.platformRole === 'platform_admin' &&
        !allowUnenrolledLocal() &&
        !factor?.secret,
    };
  }

  @Header('Cache-Control', 'private, no-store')
  @Post('begin')
  async begin(@Req() req: AuthenticatedRequest, @Body() input: BeginFactor) {
    const key = this.requireKey();
    await this.verifyPassword(req, input.password);
    const userId = req.authUser!.id;
    const secret = randomBytes(20);
    const setup = encodeBase32(secret);
    return this.data.transaction(async (manager) => {
      await manager.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [
        userId,
      ]);
      const [factor] = await manager.query<Factor[]>(
        factorQuery + ' FOR UPDATE',
        [userId, req.authSession!.id],
      );
      if (factor?.secret && !factor.verified)
        throw new ForbiddenException('Verify the current factor first.');
      if (
        req.authUser!.platformRole === 'platform_admin' &&
        !factor?.secret &&
        !allowUnenrolledLocal()
      ) {
        const bootstrap = process.env.PLATFORM_MFA_BOOTSTRAP;
        if (
          !bootstrap ||
          !/^[a-f0-9]{64}$/i.test(bootstrap) ||
          !sameSecret(bootstrap, input.bootstrap ?? '')
        )
          throw new ForbiddenException(
            'Administrative enrollment unavailable.',
          );
      }
      await manager.query(
        `INSERT INTO platform_mfa(user_id,pending_secret,pending_until,pending_session)
         VALUES($1,$2,statement_timestamp()+interval '10 minutes',$3) ON CONFLICT(user_id) DO UPDATE
         SET pending_secret=excluded.pending_secret,pending_until=excluded.pending_until,pending_session=excluded.pending_session`,
        [userId, encryptFactor(secret, key, userId), req.authSession!.id],
      );
      return { setup };
    });
  }

  @Header('Cache-Control', 'private, no-store')
  @Post('activate')
  async activate(@Req() req: AuthenticatedRequest, @Body() input: CodeInput) {
    const key = this.requireKey();
    const result = await this.data.transaction(async (manager) => {
      const userId = req.authUser!.id;
      const sessionId = req.authSession!.id;
      const [factor] = await manager.query<Factor[]>(
        factorQuery + ' FOR UPDATE',
        [userId, sessionId],
      );
      if (
        !factor?.pending ||
        !factor.pending_secret ||
        factor.blocked ||
        (factor.secret && !factor.verified)
      )
        return null;
      const step = this.matchStep(
        decryptFactor(factor.pending_secret, key, userId),
        input.code,
        null,
      );
      if (step === undefined) {
        await this.fail(manager, userId);
        return null;
      }
      const recoveryCodes = Array.from({ length: 10 }, () =>
        randomBytes(16).toString('hex'),
      );
      await manager.query(
        `UPDATE platform_mfa SET secret=pending_secret,last_step=$2,recovery_digests=$3,
         pending_secret=NULL,pending_session=NULL,pending_until=NULL,failed_attempts=0,blocked_until=NULL WHERE user_id=$1`,
        [
          userId,
          step,
          recoveryCodes.map((code) => recoveryDigest(code, key, userId)),
        ],
      );
      await this.markVerified(manager, req, 'mfa.activate', true);
      return { recoveryCodes };
    });
    if (!result)
      throw new ForbiddenException(
        'Administrative factor could not be activated.',
      );
    return result;
  }

  @Header('Cache-Control', 'private, no-store')
  @Post('verify')
  async verify(@Req() req: AuthenticatedRequest, @Body() input: CodeInput) {
    const key = this.requireKey();
    const verified = await this.data.transaction(async (manager) => {
      const userId = req.authUser!.id;
      const [factor] = await manager.query<Factor[]>(
        factorQuery + ' FOR UPDATE',
        [userId, req.authSession!.id],
      );
      if (!factor?.secret || factor.blocked) return false;
      const step = this.matchStep(
        decryptFactor(factor.secret, key, userId),
        input.code,
        factor.last_step,
      );
      if (step === undefined) {
        await this.fail(manager, userId);
        return false;
      }
      await manager.query(
        'UPDATE platform_mfa SET last_step=$2,failed_attempts=0,blocked_until=NULL WHERE user_id=$1',
        [userId, step],
      );
      await this.markVerified(manager, req, 'mfa.verify', false);
      return true;
    });
    if (!verified)
      throw new ForbiddenException('Administrative verification failed.');
    return { verified };
  }

  @Header('Cache-Control', 'private, no-store')
  @Post('recover')
  async recover(
    @Req() req: AuthenticatedRequest,
    @Body() input: RecoverFactor,
  ) {
    const key = this.requireKey();
    await this.verifyPassword(req, input.password);
    const verified = await this.data.transaction(async (manager) => {
      const userId = req.authUser!.id;
      const [factor] = await manager.query<Factor[]>(
        factorQuery + ' FOR UPDATE',
        [userId, req.authSession!.id],
      );
      if (!factor?.secret || factor.blocked) return false;
      const digest = recoveryDigest(input.code.toLowerCase(), key, userId);
      if (!factor.recovery_digests.some((saved) => sameSecret(saved, digest))) {
        await this.fail(manager, userId);
        return false;
      }
      await manager.query(
        'UPDATE platform_mfa SET recovery_digests=array_remove(recovery_digests,$2),failed_attempts=0,blocked_until=NULL WHERE user_id=$1',
        [userId, digest],
      );
      await this.markVerified(manager, req, 'mfa.recover', true);
      return true;
    });
    if (!verified)
      throw new ForbiddenException('Administrative recovery failed.');
    return { verified };
  }

  private requireKey() {
    const key = platformMfaKey();
    if (!key)
      throw new ForbiddenException('Administrative MFA is unavailable.');
    return key;
  }

  private async verifyPassword(req: AuthenticatedRequest, password: string) {
    const [user] = await this.data.query<{ hash: string }[]>(
      'SELECT password_hash AS hash FROM users WHERE id=$1 AND is_active',
      [req.authUser!.id],
    );
    if (!user || !(await argon2.verify(user.hash, password)))
      throw new ForbiddenException('Reauthentication required.');
  }

  private matchStep(secret: Buffer, code: string, last: string | null) {
    const step = Math.floor(Date.now() / 30000);
    return [step, step - 1, step + 1].find(
      (candidate) =>
        candidate > Number(last ?? -1) &&
        sameSecret(code, totpCode(secret, candidate)),
    );
  }

  private fail(manager: EntityManager, userId: string) {
    return manager.query(
      `UPDATE platform_mfa SET failed_attempts=CASE WHEN failed_attempts>=4 THEN 0 ELSE failed_attempts+1 END,
         blocked_until=CASE WHEN failed_attempts>=4 THEN statement_timestamp()+interval '5 minutes' ELSE NULL END WHERE user_id=$1`,
      [userId],
    );
  }

  private async markVerified(
    manager: EntityManager,
    req: AuthenticatedRequest,
    operation: string,
    revokeOthers: boolean,
  ) {
    const userId = req.authUser!.id;
    const sessionId = req.authSession!.id;
    if (revokeOthers)
      await manager.query(
        'UPDATE auth_sessions SET revoked_at=statement_timestamp() WHERE user_id=$1 AND id<>$2 AND revoked_at IS NULL',
        [userId, sessionId],
      );
    const [session] = await manager.query<unknown[]>(
      `WITH verified AS (UPDATE auth_sessions SET platform_mfa_at=statement_timestamp()
        WHERE id=$1 AND user_id=$2 AND revoked_at IS NULL AND expires_at>statement_timestamp() RETURNING id)
       SELECT id FROM verified`,
      [sessionId, userId],
    );
    if (!session) throw new ForbiddenException('Session no longer available.');
    await manager.query(
      `INSERT INTO platform_admin_audit(actor_id,operation,subject,reason,details)
        VALUES($1::uuid,$2,$1::uuid::text,'Second factor','{}'::jsonb)`,
      [userId, operation],
    );
  }
}
