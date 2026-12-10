import {
  CanActivate,
  ExecutionContext,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import { assertCapabilityAccess } from './workspace-capabilities.js';

const capabilityKey = Symbol('workspaceCapability');

export const WorkspaceCapability = (capability: string | null) =>
  SetMetadata(capabilityKey, capability);

@Injectable()
export class WorkspaceCapabilityGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly data: DataSource,
  ) {}

  async canActivate(context: ExecutionContext) {
    const key = this.reflector.getAllAndOverride<string | null>(capabilityKey, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!key) return true;
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!req.organization) return false;
    await assertCapabilityAccess(
      this.data,
      req.organization.id,
      key,
      !['GET', 'HEAD', 'OPTIONS'].includes(req.method),
    );
    return true;
  }
}
