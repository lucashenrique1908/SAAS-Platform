import { assertProfileQuota } from '../commerce/entitlements.js';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { DeveloperProfile } from './developer-profile.entity.js';
import { DeveloperRoadmap } from './developer-roadmap.entity.js';
import type { StudyQuizDto } from './dto/developer-learning.dto.js';

type RoadmapItem = {
  id: string;
  title: string;
  description: string;
  completed: boolean;
  resourceUrl?: string;
  dueOn?: string;
  competency?: string;
  kind?: 'study' | 'exercise' | 'review';
};

@Injectable()
export class DeveloperRoadmapsService {
  constructor(
    @InjectRepository(DeveloperProfile)
    private readonly profiles: Repository<DeveloperProfile>,
    @InjectRepository(DeveloperRoadmap)
    private readonly roadmaps: Repository<DeveloperRoadmap>,
  ) {}

  private async profile(organizationId: string, userId: string) {
    const profile = await this.profiles.findOne({
      where: { organizationId, userId },
      select: { id: true },
    });
    if (!profile)
      throw new NotFoundException('Create your developer profile first.');
    return profile;
  }
  async list(organizationId: string, userId: string) {
    const profile = await this.profile(organizationId, userId);
    return this.roadmaps.find({
      where: { profileId: profile.id },
      order: { updatedAt: 'DESC' },
    });
  }
  async create(organizationId: string, userId: string, goal: unknown) {
    const profile = await this.profile(organizationId, userId);
    if (typeof goal !== 'string' || !goal.trim() || goal.trim().length > 160)
      throw new BadRequestException('Goal must contain 1 to 160 characters.');
    return this.saveNewRoadmap(userId, profile.id, goal.trim(), []);
  }
  async update(
    organizationId: string,
    userId: string,
    id: string,
    goal: unknown,
    items: unknown,
  ) {
    const profile = await this.profile(organizationId, userId);
    if (
      typeof goal !== 'string' ||
      !goal.trim() ||
      goal.trim().length > 160 ||
      !Array.isArray(items) ||
      items.length > 100
    )
      throw new BadRequestException('Invalid roadmap data.');
    const clean: RoadmapItem[] = items.map((item: unknown) => {
      if (typeof item !== 'object' || item === null)
        throw new BadRequestException('Invalid roadmap item.');
      const value = item as Record<string, unknown>;
      if (
        typeof value.id !== 'string' ||
        value.id.length > 80 ||
        typeof value.title !== 'string' ||
        !value.title.trim() ||
        value.title.length > 160 ||
        typeof value.description !== 'string' ||
        value.description.length > 2000 ||
        typeof value.completed !== 'boolean' ||
        !value.id.trim()
      )
        throw new BadRequestException('Invalid roadmap item.');
      let resourceUrl: string | undefined;
      if (value.resourceUrl !== undefined && value.resourceUrl !== '') {
        if (
          typeof value.resourceUrl !== 'string' ||
          value.resourceUrl.length > 2048
        )
          throw new BadRequestException('Invalid resource URL.');
        try {
          const url = new URL(value.resourceUrl);
          if (url.protocol !== 'https:') throw new Error();
          resourceUrl = url.toString();
        } catch {
          throw new BadRequestException('Resource URLs must use HTTPS.');
        }
      }
      const { dueOn, competency, kind } = value;
      if (
        dueOn !== undefined &&
        dueOn !== '' &&
        (typeof dueOn !== 'string' ||
          !/^\d{4}-\d{2}-\d{2}$/.test(dueOn) ||
          !Number.isFinite(Date.parse(dueOn)) ||
          new Date(dueOn).toISOString().slice(0, 10) !== dueOn)
      )
        throw new BadRequestException('Invalid study due date.');
      if (
        competency !== undefined &&
        (typeof competency !== 'string' || competency.length > 80)
      )
        throw new BadRequestException('Invalid competency.');
      if (
        kind !== undefined &&
        kind !== 'study' &&
        kind !== 'exercise' &&
        kind !== 'review'
      )
        throw new BadRequestException('Invalid study activity type.');
      return {
        id: value.id,
        title: value.title.trim(),
        description: value.description.trim(),
        completed: value.completed,
        ...(resourceUrl ? { resourceUrl } : {}),
        ...(typeof dueOn === 'string' && dueOn ? { dueOn } : {}),
        ...(typeof competency === 'string' && competency.trim()
          ? { competency: competency.trim() }
          : {}),
        ...(kind ? { kind } : {}),
      };
    });
    if (new Set(clean.map((item) => item.id)).size !== clean.length)
      throw new BadRequestException('Roadmap item IDs must be unique.');
    return this.roadmaps.manager.transaction(async (manager) => {
      const repository = manager.getRepository(DeveloperRoadmap);
      const roadmap = await repository.findOne({
        where: { id, profileId: profile.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!roadmap) throw new NotFoundException('Roadmap not found.');
      const prior = new Map(
        roadmap.items.map((item) => [item.id, item.completed]),
      );
      const transitions = clean.filter(
        (item) => (prior.get(item.id) ?? false) !== item.completed,
      );
      if (transitions.length)
        await manager.query(
          `INSERT INTO developer_roadmap_history(roadmap_id,item_id,title,completed)
         SELECT $1,id,title,completed FROM jsonb_to_recordset($2::jsonb) AS item(id text,title text,completed boolean)`,
          [id, JSON.stringify(transitions)],
        );
      roadmap.goal = goal.trim();
      roadmap.items = clean;
      return repository.save(roadmap);
    });
  }

  async learning(organizationId: string, userId: string) {
    const profile = await this.profile(organizationId, userId);
    const [preferences] = await this.roadmaps.manager.query<
      { recommendations: boolean }[]
    >(
      'SELECT recommendations FROM developer_learning_preferences WHERE profile_id=$1',
      [profile.id],
    );
    const history = await this.roadmaps.manager.query(
      `SELECT h.sequence,r.goal,h.title,h.completed,h.recorded_at AS "recordedAt"
       FROM developer_roadmap_history h JOIN developer_roadmaps r ON r.id=h.roadmap_id
       WHERE r.profile_id=$1 ORDER BY h.sequence DESC LIMIT 50`,
      [profile.id],
    );
    const recommendations = preferences?.recommendations ?? true;
    const next = recommendations
      ? await this.roadmaps.manager.query(
          `SELECT r.id AS "roadmapId",r.goal,item->>'title' AS title,item->>'resourceUrl' AS "resourceUrl",
           item->>'dueOn' AS "dueOn", item->>'competency' AS competency
       FROM developer_roadmaps r CROSS JOIN LATERAL jsonb_array_elements(r.items) WITH ORDINALITY AS steps(item,position)
       WHERE r.profile_id=$1 AND item->>'completed'='false'
       ORDER BY item->>'dueOn' NULLS LAST,r.updated_at DESC,position,r.id LIMIT 5`,
          [profile.id],
        )
      : [];
    return { recommendations, history, next };
  }

  async setRecommendations(
    organizationId: string,
    userId: string,
    recommendations: boolean,
  ) {
    const profile = await this.profile(organizationId, userId);
    await this.roadmaps.manager.query(
      `INSERT INTO developer_learning_preferences(profile_id,recommendations) VALUES($1,$2)
       ON CONFLICT(profile_id) DO UPDATE SET recommendations=excluded.recommendations`,
      [profile.id, recommendations],
    );
    return { recommendations };
  }

  async suggestPlan(organizationId: string, userId: string, goal: string) {
    const profile = await this.profile(organizationId, userId);
    const [preferences] = await this.roadmaps.manager.query<
      { recommendations: boolean }[]
    >(
      'SELECT recommendations FROM developer_learning_preferences WHERE profile_id=$1',
      [profile.id],
    );
    if (preferences?.recommendations === false)
      throw new BadRequestException('Learning recommendations are disabled.');
    const items: RoadmapItem[] = [
      {
        id: randomUUID(),
        title: 'Identify prerequisites',
        description:
          'Choose reference material and record what you already know.',
        kind: 'study',
        completed: false,
      },
      {
        id: randomUUID(),
        title: 'Complete a practical exercise',
        description: 'Apply one concept and document your result.',
        kind: 'exercise',
        completed: false,
      },
      {
        id: randomUUID(),
        title: 'Review and plan the next step',
        description: 'Check what you can explain or reproduce independently.',
        kind: 'review',
        completed: false,
      },
    ];
    return this.saveNewRoadmap(userId, profile.id, goal.trim(), items);
  }

  private saveNewRoadmap(
    userId: string,
    profileId: string,
    goal: string,
    items: RoadmapItem[],
  ) {
    return this.roadmaps.manager.transaction(async (manager) => {
      await assertProfileQuota(manager, userId, profileId, 'roadmaps');
      const repository = manager.getRepository(DeveloperRoadmap);
      return repository.save(repository.create({ profileId, goal, items }));
    });
  }
  async remove(organizationId: string, userId: string, id: string) {
    const profile = await this.profile(organizationId, userId);
    const result = await this.roadmaps.delete({ id, profileId: profile.id });
    if (!result.affected) throw new NotFoundException('Roadmap not found.');
    return { success: true };
  }

  async quizzes(organizationId: string, userId: string) {
    const profile = await this.profile(organizationId, userId);
    return this.roadmaps.manager.query<
      { id: string; title: string; questions: StudyQuizDto['questions'] }[]
    >(
      'SELECT id,title,questions FROM developer_study_quizzes WHERE profile_id=$1 ORDER BY title,id LIMIT 100',
      [profile.id],
    );
  }

  async saveQuiz(
    organizationId: string,
    userId: string,
    input: StudyQuizDto,
    id?: string,
  ) {
    const profile = await this.profile(organizationId, userId);
    if (
      input.questions.some(
        (question) => question.correctIndex >= question.options.length,
      )
    )
      throw new BadRequestException(
        'Select a correct answer from the available options.',
      );
    const values = [
      profile.id,
      input.title.trim(),
      JSON.stringify(input.questions),
    ];
    const [quiz] = id
      ? await this.roadmaps.manager.query<{ id: string }[]>(
          `WITH saved AS (
          UPDATE developer_study_quizzes SET title=$2,questions=$3 WHERE profile_id=$1 AND id=$4 RETURNING id
        ) SELECT id FROM saved`,
          [...values, id],
        )
      : await this.roadmaps.manager.query<{ id: string }[]>(
          'INSERT INTO developer_study_quizzes(profile_id,title,questions) VALUES($1,$2,$3) RETURNING id',
          values,
        );
    if (!quiz) throw new NotFoundException('Study quiz not found.');
    return quiz;
  }

  async attemptQuiz(
    organizationId: string,
    userId: string,
    id: string,
    answers: number[],
  ) {
    const profile = await this.profile(organizationId, userId);
    return this.roadmaps.manager.transaction(async (manager) => {
      const [quiz] = await manager.query<
        { questions: StudyQuizDto['questions'] }[]
      >(
        'SELECT questions FROM developer_study_quizzes WHERE id=$1 AND profile_id=$2 FOR SHARE',
        [id, profile.id],
      );
      if (!quiz) throw new NotFoundException('Study quiz not found.');
      if (
        answers.length !== quiz.questions.length ||
        answers.some(
          (answer, index) => answer >= quiz.questions[index].options.length,
        )
      )
        throw new BadRequestException(
          'Select one valid answer for each question.',
        );
      const correct = quiz.questions.filter(
        (question, index) => question.correctIndex === answers[index],
      ).length;
      const [attempt] = await manager.query<
        { correct: number; total: number }[]
      >(
        'INSERT INTO developer_study_attempts(quiz_id,correct,total) VALUES($1,$2,$3) RETURNING correct,total',
        [id, correct, answers.length],
      );
      return attempt;
    });
  }

  async quizHistory(organizationId: string, userId: string, id: string) {
    const profile = await this.profile(organizationId, userId);
    const [result] = await this.roadmaps.manager.query<
      { history: unknown[] }[]
    >(
      `
      SELECT coalesce((SELECT jsonb_agg(a ORDER BY a.sequence DESC) FROM (
        SELECT sequence::text,correct,total,taken_at AS "takenAt" FROM developer_study_attempts
        WHERE quiz_id=q.id ORDER BY sequence DESC LIMIT 50
      ) a),'[]'::jsonb) AS history FROM developer_study_quizzes q WHERE q.id=$1 AND q.profile_id=$2`,
      [id, profile.id],
    );
    if (!result) throw new NotFoundException('Study quiz not found.');
    return result.history;
  }
}
