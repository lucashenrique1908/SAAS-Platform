import { assertProfileQuota } from '../commerce/entitlements.js';
import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DevelopersService } from './developers.service.js';
import type {
  DeveloperApplicationDto,
  DeveloperApplicationFiltersDto,
} from './dto/developer-application.dto.js';

const fields = `id, company, title, opportunity_url AS "opportunityUrl", location,
  modality, applied_on::text AS "appliedOn", status, resume_id AS "resumeId",
  notes, next_steps AS "nextSteps", updated_at AS "updatedAt", interview_on::text AS "interviewOn"`;

type Application = DeveloperApplicationDto & { id: string; updatedAt: Date };

@Injectable()
export class DeveloperApplicationsService {
  constructor(
    private readonly data: DataSource,
    private readonly developers: DevelopersService,
  ) {}

  async list(
    organizationId: string,
    userId: string,
    filters: DeveloperApplicationFiltersDto,
  ) {
    const profile = await this.developers.getOwnProfile(organizationId, userId);
    const rows = await this.data.query<Application[]>(
      `SELECT ${fields} FROM developer_applications WHERE profile_id = $1
       AND ($3::text IS NULL OR status=$3)
       AND (strpos(lower(company), lower($4))>0 OR strpos(lower(title), lower($4))>0)
       ORDER BY updated_at DESC, id LIMIT 51 OFFSET $2`,
      [
        profile.id,
        (filters.page - 1) * 50,
        filters.status ?? null,
        filters.search?.trim() ?? '',
      ],
    );
    return { data: rows.slice(0, 50), hasMore: rows.length > 50 };
  }

  async history(organizationId: string, userId: string, id: string) {
    const profile = await this.developers.getOwnProfile(organizationId, userId);
    const [application] = await this.data.query<{ history: unknown[] }[]>(
      `
      SELECT coalesce((SELECT jsonb_agg(history ORDER BY history.sequence DESC) FROM (
        SELECT sequence,previous_status AS "previousStatus",status,changed_at AS "changedAt"
        FROM developer_application_stages WHERE application_id=a.id ORDER BY sequence DESC LIMIT 50
      ) history),'[]'::jsonb) AS history
      FROM developer_applications a WHERE a.id=$1 AND a.profile_id=$2`,
      [id, profile.id],
    );
    if (!application) throw new NotFoundException('Application not found.');
    return application.history;
  }

  async save(
    organizationId: string,
    userId: string,
    input: DeveloperApplicationDto,
    id?: string,
  ) {
    const profile = await this.developers.getOwnProfile(organizationId, userId);
    return this.data.transaction(async (manager) => {
      if (!id)
        await assertProfileQuota(manager, userId, profile.id, 'applications');
      if (input.resumeId) {
        const [resume] = await manager.query<{ id: string }[]>(
          'SELECT id FROM developer_resumes WHERE id = $1 AND profile_id = $2 AND user_id = $3 FOR KEY SHARE',
          [input.resumeId, profile.id, userId],
        );
        if (!resume) throw new NotFoundException('CV not found.');
      }
      const [previous] = id
        ? await manager.query<{ status: string }[]>(
            'SELECT status FROM developer_applications WHERE profile_id=$1 AND id=$2 FOR UPDATE',
            [profile.id, id],
          )
        : [];
      if (id && !previous)
        throw new NotFoundException('Application not found.');
      const values = [
        profile.id,
        input.company.trim(),
        input.title.trim(),
        input.opportunityUrl ?? null,
        input.location?.trim() || null,
        input.modality ?? null,
        input.appliedOn ?? null,
        input.status,
        input.resumeId ?? null,
        input.notes?.trim() || null,
        input.nextSteps?.trim() || null,
        input.interviewOn ?? null,
      ];
      const [saved] = id
        ? await manager.query<Application[]>(
            `WITH updated AS (
              UPDATE developer_applications SET company=$2, title=$3, opportunity_url=$4,
                location=$5, modality=$6, applied_on=$7, status=$8, resume_id=$9,
                notes=$10, next_steps=$11, interview_on=$12, updated_at=now()
              WHERE profile_id=$1 AND id=$13 RETURNING *
            ) SELECT ${fields} FROM updated`,
            [...values, id],
          )
        : await manager.query<Application[]>(
            `INSERT INTO developer_applications (profile_id, company, title,
              opportunity_url, location, modality, applied_on, status, resume_id, notes, next_steps, interview_on)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING ${fields}`,
            values,
          );
      if (!saved) throw new NotFoundException('Application not found.');
      if (previous?.status !== saved.status) {
        await manager.query(
          'INSERT INTO developer_application_stages(application_id,previous_status,status) VALUES ($1,$2,$3)',
          [saved.id, previous?.status ?? null, saved.status],
        );
      }
      return saved;
    });
  }
}
