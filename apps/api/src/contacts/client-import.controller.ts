import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Header,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { DataSource, type EntityManager } from 'typeorm';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import { RequireOrganizationRoles } from '../auth/decorators/authorization.decorator.js';
import { OrganizationAccessGuard } from '../auth/guards/organization-access.guard.js';
import {
  assertWorkspaceQuota,
  assertPlanLimit,
  workspacePlan,
} from '../commerce/entitlements.js';
import { assertCapabilityAccess } from '../organizations/workspace-capabilities.js';
import { localScanner } from '../documents/clamd.js';
import { requireClean } from '../documents/quarantine.js';
import { csvCell, readClients, type ClientRow } from './csv.js';

const upload = FileInterceptor('file', {
  limits: { fileSize: 262144, files: 1, fields: 0 },
});
type Upload = { buffer: Buffer; originalname: string; mimetype: string };
async function access(
  manager: EntityManager,
  org: string,
  actor: string,
  write = true,
) {
  await assertCapabilityAccess(manager, org, 'contacts', write);
  const [row] = await manager.query<unknown[]>(
    `SELECT 1 FROM organization_modules m JOIN organization_memberships u USING(organization_id)
 WHERE m.organization_id=$1 AND m.key='barber' AND m.enabled AND u.user_id=$2 AND u.role='owner' FOR SHARE OF m,u`,
    [org, actor],
  );
  if (!row) throw new ForbiddenException();
}
@Controller('organizations/:slug/contacts/barber')
@UseGuards(OrganizationAccessGuard)
@RequireOrganizationRoles('owner')
@Throttle({ default: { limit: 10, ttl: 60000 } })
export class ClientImportController {
  constructor(private readonly data: DataSource) {}
  @Get('export')
  @Header('Cache-Control', 'private, no-store')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="clients.csv"')
  async export(@Req() req: AuthenticatedRequest) {
    const org = req.organization!.id;
    return this.data.transaction(async (manager) => {
      await access(manager, org, req.authUser!.id, false);
      const rows = await manager.query<ClientRow[]>(
        'SELECT full_name AS name,email,phone FROM barber_clients WHERE organization_id=$1 ORDER BY id',
        [org],
      );
      return [
        'name,email,phone',
        ...rows.map((row) =>
          [row.name, row.email, row.phone].map(csvCell).join(','),
        ),
      ].join('\r\n');
    });
  }
  @Get('history')
  @Header('Cache-Control', 'private, no-store')
  async history(@Req() req: AuthenticatedRequest) {
    const org = req.organization!.id,
      actor = req.authUser!.id;
    await access(this.data.manager, org, actor, false);
    return this.data.query(
      'SELECT id,quantity,confirmed_at,undone_at FROM client_imports WHERE organization_id=$1 AND actor_id=$2 AND confirmed_at IS NOT NULL ORDER BY confirmed_at DESC LIMIT 50',
      [org, actor],
    );
  }
  @Post('preview')
  @UseInterceptors(upload)
  @Header('Cache-Control', 'private, no-store')
  preview(@Req() req: AuthenticatedRequest, @UploadedFile() file: Upload) {
    return this.process(req, file);
  }
  @Post(':id/confirm')
  @UseInterceptors(upload)
  confirm(
    @Req() req: AuthenticatedRequest,
    @UploadedFile() file: Upload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.process(req, file, id);
  }
  private async process(req: AuthenticatedRequest, file: Upload, id?: string) {
    if (
      !file?.buffer?.length ||
      !/^[-\p{L}\p{N} _]{1,120}\.csv$/iu.test(file.originalname) ||
      !['text/csv', 'application/vnd.ms-excel', 'text/plain'].includes(
        file.mimetype,
      )
    )
      throw new BadRequestException('CSV required');
    const org = req.organization!.id,
      actor = req.authUser!.id;
    await requireClean(localScanner, file.buffer);
    const digest = createHash('sha256').update(file.buffer).digest('hex');
    const { rows, errors } = readClients(file.buffer);
    return this.data.transaction(async (manager) => {
      await access(manager, org, actor);
      if (id) {
        const [batch] = await manager.query<unknown[]>(
          `SELECT id FROM client_imports WHERE id=$1 AND organization_id=$2 AND actor_id=$3 AND digest=$4 AND confirmed_at IS NULL AND created_at>now()-interval '15 minutes' FOR UPDATE`,
          [id, org, actor, digest],
        );
        if (!batch) throw new NotFoundException();
        await assertWorkspaceQuota(manager, org, 'customers');
        const [count] = await manager.query<{ n: number }[]>(
          'SELECT count(*)::int AS n FROM barber_clients WHERE organization_id=$1',
          [org],
        );
        assertPlanLimit(
          await workspacePlan(manager, org),
          'customers',
          count.n + rows.length - 1,
        );
      }
      if (!errors.length) {
        const invalid = await manager.query<{ line: number }[]>(
          `SELECT i.ordinality::int+1 AS line FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY AS i(value,ordinality)
 WHERE EXISTS(SELECT 1 FROM barber_clients c WHERE c.organization_id=$1 AND
 (regexp_replace(c.phone,'[^0-9]','','g')=regexp_replace(i.value->>'phone','[^0-9]','','g') OR lower(c.email)=nullif(i.value->>'email','')))
 OR (i.value->>'email'='' AND EXISTS(SELECT 1 FROM barber_notification_settings WHERE organization_id=$1 AND require_client_email))`,
          [org, JSON.stringify(rows)],
        );
        for (const { line } of invalid)
          errors.push({ line, reason: 'duplicate or required email missing' });
      }
      if (errors.length) {
        if (id) throw new ConflictException('Invalid or duplicate clients');
        return { errors };
      }
      if (!id) {
        const [batch] = await manager.query<{ id: string }[]>(
          'INSERT INTO client_imports(organization_id,actor_id,digest,quantity) VALUES($1,$2,$3,$4) RETURNING id',
          [org, actor, digest, rows.length],
        );
        return {
          id: batch.id,
          quantity: rows.length,
          errors,
          preview: rows.slice(0, 5).map((row) => row.name),
        };
      }
      await manager.query(
        `WITH added AS (INSERT INTO barber_clients AS c(organization_id,created_by_user_id,full_name,email,phone)
 SELECT $1,$2,name,nullif(email,''),phone FROM jsonb_to_recordset($3::jsonb) AS r(name text,email text,phone text)
 RETURNING c.id,encode(sha256(convert_to(to_jsonb(c)::text,'UTF8')),'hex') AS fingerprint)
 UPDATE client_imports SET confirmed_at=now(),client_ids=(SELECT array_agg(id ORDER BY id) FROM added),
 fingerprints=(SELECT array_agg(fingerprint ORDER BY id) FROM added) WHERE id=$4 AND organization_id=$1`,
        [org, actor, JSON.stringify(rows), id],
      );
      return { quantity: rows.length };
    });
  }
  @Post(':id/undo')
  async undo(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const org = req.organization!.id,
      actor = req.authUser!.id;
    return this.data.transaction(async (manager) => {
      await access(manager, org, actor);
      const [batch] = await manager.query<{ quantity: number }[]>(
        `SELECT quantity FROM client_imports WHERE id=$1 AND organization_id=$2 AND actor_id=$3 AND confirmed_at IS NOT NULL AND undone_at IS NULL FOR UPDATE`,
        [id, org, actor],
      );
      if (!batch) throw new NotFoundException();
      await manager.query(
        'SELECT id FROM barber_clients WHERE organization_id=$1 AND id=ANY(SELECT unnest(client_ids) FROM client_imports WHERE id=$2 AND organization_id=$1) ORDER BY id FOR UPDATE',
        [org, id],
      );
      const removed = await manager.query<unknown[]>(
        `WITH deleted AS(DELETE FROM barber_clients c USING client_imports b
 WHERE b.id=$1 AND b.organization_id=$2 AND c.organization_id=b.organization_id AND c.id=ANY(b.client_ids)
 AND b.fingerprints[array_position(b.client_ids,c.id)]=encode(sha256(convert_to(to_jsonb(c)::text,'UTF8')),'hex')
 AND NOT EXISTS(SELECT 1 FROM barber_appointments WHERE organization_id=$2 AND client_id=c.id)
 AND NOT EXISTS(SELECT 1 FROM barber_payment_movements WHERE organization_id=$2 AND client_id=c.id)
 AND NOT EXISTS(SELECT 1 FROM workspace_contact_links WHERE organization_id=$2 AND source_id=c.id)
 RETURNING c.id) SELECT id FROM deleted`,
        [id, org],
      );
      if (removed.length !== batch.quantity)
        throw new ConflictException('Clients changed or in use');
      await manager.query(
        'UPDATE client_imports SET undone_at=now() WHERE id=$1 AND organization_id=$2',
        [id, org],
      );
      return { quantity: removed.length };
    });
  }
}
