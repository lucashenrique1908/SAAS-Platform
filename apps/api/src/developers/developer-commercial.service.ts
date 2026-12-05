import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { CommercialDocumentDto } from './dto/developer-commercial.dto.js';

const fields = `id,kind,title,scope,terms,state,currency,items,
  valid_until::text AS "validUntil",starts_on::text AS "startsOn",ends_on::text AS "endsOn",
  proposal_id AS "proposalId",attachment_id AS "attachmentId",
  discount_cents AS "discountCents",total_cents AS "totalCents"`;
const states: Record<string, string[]> = {
  proposal: ['draft', 'sent', 'accepted', 'rejected', 'cancelled', 'archived'],
  quote: ['draft', 'sent', 'accepted', 'rejected', 'cancelled', 'archived'],
  contract: ['draft', 'active', 'completed', 'cancelled', 'archived'],
};

@Injectable()
export class DeveloperCommercialService {
  constructor(private readonly data: DataSource) {}

  async list(organization: string, project: string) {
    const [existing] = await this.data.query<unknown[]>(
      'SELECT 1 FROM developer_work_projects WHERE organization_id=$1 AND id=$2',
      [organization, project],
    );
    if (!existing) throw new NotFoundException('Project not found.');
    return this.data.query(
      `SELECT ${fields} FROM developer_commercial_documents WHERE organization_id=$1 AND project_id=$2
      ORDER BY updated_at DESC,id LIMIT 100`,
      [organization, project],
    );
  }

  async save(
    organization: string,
    user: string,
    project: string,
    input: CommercialDocumentDto,
    id?: string,
  ) {
    const subtotal = input.items.reduce(
      (sum, item) => sum + item.quantity * item.unitCents,
      0,
    );
    if (
      !states[input.kind]?.includes(input.state) ||
      (input.startsOn && input.endsOn && input.startsOn > input.endsOn)
    )
      throw new BadRequestException('Invalid document state or dates.');
    const total = subtotal - input.discountCents;
    if (total < 0 || subtotal > 1000000000)
      throw new BadRequestException('Invalid document amount or discount.');
    return this.data.transaction(async (manager) => {
      const [work] = await manager.query<{ status: string }[]>(
        'SELECT status FROM developer_work_projects WHERE organization_id=$1 AND id=$2 FOR UPDATE',
        [organization, project],
      );
      if (!work) throw new NotFoundException('Project not found.');
      if (work.status === 'archived')
        throw new BadRequestException('Archived project is read-only.');
      if (input.proposalId) {
        const [proposal] = await manager.query<unknown[]>(
          `SELECT id FROM developer_commercial_documents WHERE organization_id=$1 AND project_id=$2 AND id=$3 AND kind='proposal'`,
          [organization, project, input.proposalId],
        );
        if (!proposal || input.kind === 'proposal')
          throw new BadRequestException('Select a proposal from this project.');
      }
      if (input.attachmentId) {
        const [file] = await manager.query<unknown[]>(
          'SELECT id FROM developer_portal_documents WHERE organization_id=$1 AND project_id=$2 AND id=$3',
          [organization, project, input.attachmentId],
        );
        if (!file)
          throw new NotFoundException('Document attachment not found.');
      }
      const values = [
        organization,
        project,
        input.kind,
        input.title.trim(),
        input.scope,
        input.terms,
        input.state,
        input.currency,
        JSON.stringify(input.items),
        input.discountCents,
        total,
        input.validUntil ?? null,
        input.startsOn ?? null,
        input.endsOn ?? null,
        input.proposalId ?? null,
        input.attachmentId ?? null,
      ];
      const [saved] = id
        ? await manager.query<{ id: string }[]>(
            `WITH saved AS (
            UPDATE developer_commercial_documents SET title=$4,scope=$5,terms=$6,state=$7,currency=$8,items=$9,
              discount_cents=$10,total_cents=$11,valid_until=$12,starts_on=$13,ends_on=$14,
              proposal_id=$15,attachment_id=$16,updated_at=now()
            WHERE organization_id=$1 AND project_id=$2 AND kind=$3 AND id=$17 RETURNING id
          ) SELECT id FROM saved`,
            [...values, id],
          )
        : await manager.query<{ id: string }[]>(
            `INSERT INTO developer_commercial_documents
          (organization_id,project_id,kind,title,scope,terms,state,currency,items,discount_cents,total_cents,
           valid_until,starts_on,ends_on,proposal_id,attachment_id)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING id`,
            values,
          );
      if (!saved) throw new NotFoundException('Commercial document not found.');
      await manager.query(
        `INSERT INTO developer_commercial_history(organization_id,project_id,document_id,actor_id,state,total_cents)
        VALUES ($1,$2,$3,$4,$5,$6)`,
        [organization, project, saved.id, user, input.state, total],
      );
      return saved;
    });
  }

  async history(organization: string, project: string, id: string) {
    const [result] = await this.data.query<{ history: unknown[] }[]>(
      `SELECT coalesce((
      SELECT jsonb_agg(history ORDER BY history.sequence DESC) FROM (
        SELECT h.sequence::text,h.state,h.actor_id AS "actorId",h.total_cents AS "totalCents",h.recorded_at AS "recordedAt"
        FROM developer_commercial_history h WHERE h.organization_id=d.organization_id AND h.project_id=d.project_id AND h.document_id=d.id
        ORDER BY h.sequence DESC LIMIT 50
      ) history),'[]'::jsonb) AS history FROM developer_commercial_documents d
      WHERE d.organization_id=$1 AND d.project_id=$2 AND d.id=$3`,
      [organization, project, id],
    );
    if (!result) throw new NotFoundException('Commercial document not found.');
    return result.history;
  }
}
