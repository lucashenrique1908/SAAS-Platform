import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { accountPlan, assertPlanLimit } from '../commerce/entitlements.js';
import { DevelopersService } from './developers.service.js';
import type { DeveloperResumeDto } from './dto/developer-resume.dto.js';

type Resume = { id: string; configuration: DeveloperResumeDto };

@Injectable()
export class DeveloperResumesService {
  constructor(
    private readonly data: DataSource,
    private readonly developers: DevelopersService,
  ) {}

  async list(organizationId: string, userId: string) {
    const profile = await this.developers.getOwnProfile(organizationId, userId);
    return this.data.query<Resume[]>(
      'SELECT id, configuration FROM developer_resumes WHERE user_id = $1 AND profile_id = $2 ORDER BY slot',
      [userId, profile.id],
    );
  }

  async create(
    organizationId: string,
    userId: string,
    configuration: DeveloperResumeDto,
  ) {
    const profile = await this.developers.getOwnProfile(organizationId, userId);
    return this.data.transaction(async (manager) => {
      await manager.query(
        'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
        [`developer-resumes:${userId}`],
      );
      const [usage] = await manager.query<{ count: number }[]>(
        'SELECT count(*)::int AS count FROM developer_resumes WHERE user_id=$1',
        [userId],
      );
      assertPlanLimit(
        await accountPlan(manager, userId),
        'resumes',
        usage.count,
      );
      const [saved] = await manager.query<Resume[]>(
        `INSERT INTO developer_resumes (user_id, profile_id, slot, configuration)
         SELECT $1, $2, candidate, $3
         FROM generate_series(1, 3) AS slots(candidate)
         WHERE NOT EXISTS (
           SELECT 1 FROM developer_resumes WHERE user_id = $1 AND slot = candidate
         )
         ORDER BY candidate LIMIT 1
         RETURNING id, configuration`,
        [userId, profile.id, JSON.stringify(configuration)],
      );
      if (!saved) throw new ConflictException('You can save up to three CVs.');
      return saved;
    });
  }

  async update(
    organizationId: string,
    userId: string,
    id: string,
    configuration: DeveloperResumeDto,
  ) {
    const profile = await this.developers.getOwnProfile(organizationId, userId);
    const [saved] = await this.data.query<Resume[]>(
      `WITH updated AS (
        UPDATE developer_resumes SET configuration = $4
        WHERE id = $1 AND user_id = $2 AND profile_id = $3
        RETURNING id, configuration
      ) SELECT * FROM updated`,
      [id, userId, profile.id, JSON.stringify(configuration)],
    );
    if (!saved) throw new NotFoundException('CV not found.');
    return saved;
  }

  async remove(organizationId: string, userId: string, id: string) {
    const profile = await this.developers.getOwnProfile(organizationId, userId);
    const [removed] = await this.data.query<{ id: string }[]>(
      `WITH removed AS (
        DELETE FROM developer_resumes WHERE id = $1 AND user_id = $2 AND profile_id = $3
        RETURNING id
      ) SELECT id FROM removed`,
      [id, userId, profile.id],
    );
    if (!removed) throw new NotFoundException('CV not found.');
    return { success: true };
  }
}
