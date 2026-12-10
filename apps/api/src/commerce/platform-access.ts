import {
  ForbiddenException,
  Inject,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import { platformMfaKey } from './platform-mfa-crypto.js';

@Injectable()
export class LocalPlatformAdminGuard implements CanActivate {
  constructor(@Inject(DataSource) private readonly data: DataSource) {}

  async canActivate(context: ExecutionContext) {
    const { authUser } = context
      .switchToHttp()
      .getRequest<AuthenticatedRequest>();
    if (
      !authUser ||
      (!['development', 'test'].includes(process.env.NODE_ENV ?? '') &&
        !platformMfaKey())
    )
      throw new ForbiddenException('Platform administration is unavailable.');
    const [admin] = await this.data.query<unknown[]>(
      'SELECT 1 FROM platform_administrators WHERE user_id=$1',
      [authUser.id],
    );
    if (!admin)
      throw new ForbiddenException('Platform administrator required.');
    return true;
  }
}
