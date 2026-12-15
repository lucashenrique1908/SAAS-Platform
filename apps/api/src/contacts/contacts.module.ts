import { randomUUID } from 'node:crypto';
import { ClientImportController } from './client-import.controller.js';
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { IsUUID, Matches } from 'class-validator';
import { DataSource } from 'typeorm';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import {
  RequireModulePermissions,
  RequireOrganizationRoles,
} from '../auth/decorators/authorization.decorator.js';
import { OrganizationAccessGuard } from '../auth/guards/organization-access.guard.js';
import { OrganizationMembership } from '../organizations/organization-membership.entity.js';
import { Organization } from '../organizations/organization.entity.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { WorkspaceCapabilities } from '../organizations/workspace-capabilities.js';

class ContactLinkDto {
  @Matches(/^[a-z][a-z0-9-]{0,31}$/)
  module!: string;

  @IsUUID()
  id!: string;
}

@Controller('organizations/:slug/contacts')
@UseGuards(OrganizationAccessGuard)
@RequireModulePermissions('contacts:read')
class WorkspaceContactsController {
  constructor(
    private readonly data: DataSource,
    private readonly capabilities: WorkspaceCapabilities,
  ) {}

  @Get()
  async list(
    @Req() request: AuthenticatedRequest,
    @Query('page') requestedPage?: unknown,
    @Query('search') search?: unknown,
  ) {
    if (
      search !== undefined &&
      (typeof search !== 'string' || search.length > 100)
    )
      throw new BadRequestException('Invalid search text.');
    if (requestedPage !== undefined && typeof requestedPage !== 'string')
      throw new BadRequestException('Invalid page.');
    const page = Number(requestedPage ?? 1);
    if (!Number.isSafeInteger(page) || page < 1 || page > 10000)
      throw new BadRequestException('Invalid page.');
    await this.capabilities.assertReadable(
      request.organization!.id,
      'contacts',
    );
    return this.data.query(
      `SELECT c.module_key AS module,c.source_id AS id,c.display_name AS name,c.company,c.email,c.phone,
        l.identity_id AS "identityId"
      FROM workspace_contact_sources c
      JOIN organization_modules m ON m.organization_id=c.organization_id AND m.key=c.module_key AND m.enabled
      LEFT JOIN workspace_contact_links l ON l.organization_id=c.organization_id AND l.module_key=c.module_key AND l.source_id=c.source_id
      WHERE c.organization_id=$1 AND ($3::text IS NULL OR strpos(lower(c.display_name),lower($3))>0)
      ORDER BY lower(c.display_name),c.module_key,c.source_id LIMIT 31 OFFSET $2`,
      [request.organization!.id, (page - 1) * 30, search?.trim() || null],
    );
  }

  @Put(':module/:id/identity')
  @RequireOrganizationRoles('owner')
  async link(
    @Req() request: AuthenticatedRequest,
    @Param('module') source: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: ContactLinkDto,
  ) {
    if (source === input.module)
      throw new BadRequestException('Choose a contact from another module.');
    const organization = request.organization!.id;
    return this.data.transaction(async (manager) => {
      await manager.query(
        'SELECT id FROM organizations WHERE id=$1 FOR UPDATE',
        [organization],
      );
      await this.capabilities.assertReadable(
        organization,
        'contacts',
        manager,
        true,
      );
      const rows = await manager.query<{ identityId: string | null }[]>(
        `SELECT l.identity_id AS "identityId" FROM workspace_contact_sources c
        JOIN organization_modules m ON m.organization_id=c.organization_id AND m.key=c.module_key AND m.enabled
        LEFT JOIN workspace_contact_links l ON l.organization_id=c.organization_id AND l.module_key=c.module_key AND l.source_id=c.source_id
        WHERE c.organization_id=$1 AND ((c.module_key,c.source_id)=($2,$3) OR (c.module_key,c.source_id)=($4,$5))`,
        [organization, source, id, input.module, input.id],
      );
      if (rows.length !== 2) throw new NotFoundException('Contact not found.');
      const [first, second] = rows;
      if (
        first.identityId &&
        second.identityId &&
        first.identityId !== second.identityId
      )
        throw new ConflictException(
          'Unlink the contact before linking it to another identity.',
        );
      const identityId = first.identityId ?? second.identityId ?? randomUUID();
      await manager.query(
        `INSERT INTO workspace_contact_links (organization_id,module_key,source_id,identity_id)
        VALUES ($1,$2,$3,$6),($1,$4,$5,$6)
        ON CONFLICT (organization_id,module_key,source_id) DO NOTHING`,
        [organization, source, id, input.module, input.id, identityId],
      );
      await manager.query(
        `INSERT INTO organization_activity(organization_id,actor_user_id,type,details)
        VALUES ($1,$2,'contact.linked',$3)`,
        [
          organization,
          request.authUser!.id,
          { source, sourceId: id, target: input.module, targetId: input.id },
        ],
      );
      return { identityId };
    });
  }

  @Delete(':module/:id/identity')
  @RequireOrganizationRoles('owner')
  unlink(
    @Req() request: AuthenticatedRequest,
    @Param('module') source: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.data.transaction(async (manager) => {
      const organization = request.organization!.id;
      await manager.query(
        'SELECT id FROM organizations WHERE id=$1 FOR UPDATE',
        [organization],
      );
      await this.capabilities.assertReadable(
        organization,
        'contacts',
        manager,
        true,
      );
      const [row] = await manager.query<unknown[]>(
        `WITH removed AS (
          DELETE FROM workspace_contact_links WHERE organization_id=$1 AND module_key=$2 AND source_id=$3 RETURNING source_id
        ) SELECT source_id FROM removed`,
        [organization, source, id],
      );
      if (!row) throw new NotFoundException('Contact link not found.');
      await manager.query(
        `INSERT INTO organization_activity(organization_id,actor_user_id,type,details)
        VALUES ($1,$2,'contact.unlinked',$3)`,
        [organization, request.authUser!.id, { source, sourceId: id }],
      );
      return { success: true };
    });
  }
}

@Module({
  imports: [
    OrganizationsModule,
    TypeOrmModule.forFeature([Organization, OrganizationMembership]),
  ],
  controllers: [WorkspaceContactsController, ClientImportController],
  providers: [OrganizationAccessGuard],
})
export class ContactsModule {}
