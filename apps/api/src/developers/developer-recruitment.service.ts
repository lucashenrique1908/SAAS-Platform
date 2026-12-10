import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { saveScheduleReservation } from '../scheduling/schedule-reservations.js';
import { DevelopersService } from './developers.service.js';
import type { DeveloperResumeDto } from './dto/developer-resume.dto.js';
import type {
  ApplyVacancyDto,
  RecruitmentNoteDto,
  RecruitmentStageDto,
  VacancyDto,
} from './dto/developer-recruitment.dto.js';

const interviewSource = 'developer-interview';
const interviewDurationMs = 30 * 60_000;
const publicCriteria = `v.state='published' AND (v.closes_on IS NULL OR v.closes_on>=CURRENT_DATE)
  AND o.is_active AND o.workspace_kind='business' AND m.enabled`;
const vacancyFields = `v.id,v.title,v.description,v.location,v.modality,v.contract_kind AS "contractKind",
   v.skills,v.requirements,v.closes_on::text AS "closesOn"`;

@Injectable()
export class DeveloperRecruitmentService {
  constructor(
    private readonly data: DataSource,
    private readonly profiles: DevelopersService,
  ) {}

  openings(page: number) {
    return this.data.query(
      `SELECT ${vacancyFields},o.name AS company
      FROM developer_vacancies v JOIN organizations o ON o.id=v.organization_id
      JOIN organization_modules m ON m.organization_id=o.id AND m.key='developer'
      WHERE ${publicCriteria} ORDER BY v.updated_at DESC,v.id LIMIT 30 OFFSET $1`,
      [(page - 1) * 30],
    );
  }

  vacancies(organization: string, page: number) {
    return this.data.query(
      `SELECT ${vacancyFields},v.state,v.recommendations,
      (SELECT count(*)::int FROM developer_recruitment_applications a
       WHERE a.organization_id=v.organization_id AND a.vacancy_id=v.id AND a.stage<>'withdrawn') AS "applicantCount"
      FROM developer_vacancies v WHERE v.organization_id=$1 ORDER BY v.updated_at DESC,v.id LIMIT 30 OFFSET $2`,
      [organization, (page - 1) * 30],
    );
  }

  async saveVacancy(organization: string, input: VacancyDto, id?: string) {
    if (
      input.salaryFromCents != null &&
      input.salaryToCents != null &&
      input.salaryFromCents > input.salaryToCents
    )
      throw new BadRequestException(
        'Salary minimum cannot exceed the maximum.',
      );
    const requirements = {
      yearsExperience: input.yearsExperience ?? undefined,
      languages: input.languages
        ?.map((language) => language.trim())
        .filter(Boolean),
      salaryFromCents: input.salaryFromCents ?? undefined,
      salaryToCents: input.salaryToCents ?? undefined,
    };
    const values = [
      organization,
      input.title.trim(),
      input.description.trim(),
      input.location?.trim() || null,
      input.modality,
      input.contractKind.trim(),
      JSON.stringify([
        ...new Set(input.skills.map((skill) => skill.trim()).filter(Boolean)),
      ]),
      input.closesOn ?? null,
      input.state,
      input.recommendations,
      JSON.stringify(requirements),
    ];
    const [saved] = id
      ? await this.data.query<{ id: string }[]>(
          `WITH saved AS (
          UPDATE developer_vacancies SET title=$2,description=$3,location=$4,modality=$5,contract_kind=$6,
             skills=$7,closes_on=$8,state=$9,recommendations=$10,requirements=$11,updated_at=now()
          WHERE organization_id=$1 AND id=$12 RETURNING id) SELECT id FROM saved`,
          [...values, id],
        )
      : await this.data.query<{ id: string }[]>(
          `INSERT INTO developer_vacancies(organization_id,title,description,location,modality,contract_kind,skills,closes_on,state,recommendations,requirements)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
          values,
        );
    if (!saved) throw new NotFoundException('Vacancy not found.');
    return saved;
  }

  private async snapshot(workspace: string, user: string, cvId?: string) {
    const profile = await this.profiles.getOwnProfile(workspace, user);
    if (!cvId) return { name: profile.displayName };
    const [cv] = await this.data.query<{ configuration: DeveloperResumeDto }[]>(
      'SELECT configuration FROM developer_resumes WHERE user_id=$1 AND profile_id=$2 AND id=$3',
      [user, profile.id, cvId],
    );
    if (!cv) throw new NotFoundException('CV not found.');
    const { name, template, summary, sections, items } = cv.configuration;
    const [experience, education, certifications, projects] = await Promise.all(
      [
        sections.includes('experience')
          ? this.profiles.listExperiences(workspace, user)
          : [],
        sections.includes('education')
          ? this.profiles.listEducation(workspace, user)
          : [],
        sections.includes('certifications')
          ? this.profiles.listCertifications(workspace, user)
          : [],
        sections.includes('projects')
          ? this.profiles.listProjects(workspace, user)
          : [],
      ],
    );
    function select<T extends { id: string }>(records: T[], ids?: string[]) {
      if (!ids) return records.slice(0, 100);
      const byId = new Map(records.map((record) => [record.id, record]));
      return ids
        .flatMap((id) => {
          const entry = byId.get(id);
          return entry ? [entry] : [];
        })
        .slice(0, 100);
    }
    return {
      name: profile.displayName,
      cv: {
        name,
        template,
        summary,
        sections,
        profile: sections.includes('profile')
          ? { title: profile.title, biography: profile.biography }
          : null,
        skills: sections.includes('skills')
          ? select(profile.skills, items?.skills).map((skill) => skill.name)
          : [],
        experience: select(experience, items?.experience).map(
          ({ jobTitle, company, startDate, endDate, description }) => ({
            jobTitle,
            company,
            startDate,
            endDate,
            description,
          }),
        ),
        education: education
          .slice(0, 100)
          .map(({ course, institution, degree }) => ({
            course,
            institution,
            degree,
          })),
        certifications: certificates(certifications),
        projects: select(projects, items?.projects).map(
          ({ name, description, technologies }) => ({
            name,
            description,
            technologies,
          }),
        ),
      },
    };
    function certificates(records: typeof certifications) {
      return records
        .slice(0, 100)
        .map(({ name, issuingInstitution }) => ({ name, issuingInstitution }));
    }
  }

  async apply(
    workspace: string,
    user: string,
    vacancy: string,
    input: ApplyVacancyDto,
  ) {
    const snapshot = await this.snapshot(workspace, user, input.resumeId);
    return this.data.transaction(async (manager) => {
      const [opening] = await manager.query<{ organization_id: string }[]>(
        `
        SELECT v.organization_id FROM developer_vacancies v JOIN organizations o ON o.id=v.organization_id
        JOIN organization_modules m ON m.organization_id=o.id AND m.key='developer'
        WHERE v.id=$1 AND ${publicCriteria} FOR SHARE OF v,o,m`,
        [vacancy],
      );
      if (!opening) throw new NotFoundException('Published vacancy not found.');
      const [application] = await manager.query<{ id: string }[]>(
        `
        INSERT INTO developer_recruitment_applications(organization_id,vacancy_id,applicant_workspace,applicant_id,submission,stage)
        VALUES ($1,$2,$3,$4,$5,'received') ON CONFLICT(organization_id,vacancy_id,applicant_id) DO NOTHING RETURNING id`,
        [
          opening.organization_id,
          vacancy,
          workspace,
          user,
          JSON.stringify({
            ...snapshot,
            introduction: input.introduction?.trim() ?? '',
          }),
        ],
      );
      if (!application)
        throw new ConflictException(
          'An application already exists for this vacancy.',
        );
      await manager.query(
        `INSERT INTO developer_recruitment_history(application_id,author_id,stage) VALUES($1,$2,'received')`,
        [application.id, user],
      );
      return application;
    });
  }

  myApplications(workspace: string, user: string, page: number) {
    return this.data.query(
      `SELECT a.id,v.title,o.name AS company,a.stage,a.interview_at AS "interviewAt",a.created_at AS "createdAt"
      FROM developer_recruitment_applications a JOIN developer_vacancies v ON v.organization_id=a.organization_id AND v.id=a.vacancy_id
      JOIN organizations o ON o.id=a.organization_id WHERE a.applicant_workspace=$1 AND a.applicant_id=$2
      ORDER BY a.created_at DESC,a.id LIMIT 30 OFFSET $3`,
      [workspace, user, (page - 1) * 30],
    );
  }

  async withdraw(workspace: string, user: string, id: string) {
    return this.data.transaction(async (manager) => {
      const [updated] = await manager.query<{ organizationId: string }[]>(
        `WITH a AS (
          UPDATE developer_recruitment_applications SET stage='withdrawn',interview_at=NULL
          WHERE applicant_workspace=$1 AND applicant_id=$2 AND id=$3 AND stage<>'withdrawn'
          RETURNING id,organization_id
        ), history AS (
          INSERT INTO developer_recruitment_history(application_id,author_id,stage)
          SELECT id,$2,'withdrawn' FROM a
        )
        SELECT organization_id AS "organizationId" FROM a`,
        [workspace, user, id],
      );
      if (!updated)
        throw new NotFoundException('Active application not found.');
      await saveScheduleReservation(
        manager,
        {
          organizationId: updated.organizationId,
          source: interviewSource,
          sourceId: id,
        },
        null,
      );
      return { success: true };
    });
  }

  applicants(organization: string, vacancy: string, page: number) {
    return this.data.query(
      `SELECT id,submission->>'name' AS name,stage,interview_at AS "interviewAt",created_at AS "createdAt"
      FROM developer_recruitment_applications WHERE organization_id=$1 AND vacancy_id=$2
      ORDER BY created_at DESC,id LIMIT 30 OFFSET $3`,
      [organization, vacancy, (page - 1) * 30],
    );
  }

  async candidate(organization: string, id: string) {
    return this.data.transaction('REPEATABLE READ', async (manager) => {
      const [application] = await manager.query<
        { stage: string; submission: unknown; interviewAt: string | null }[]
      >(
        `
        SELECT stage, CASE WHEN stage<>'withdrawn' THEN submission END AS submission, interview_at AS "interviewAt"
        FROM developer_recruitment_applications WHERE organization_id=$1 AND id=$2`,
        [organization, id],
      );
      if (!application) throw new NotFoundException('Application not found.');
      const history = await manager.query(
        `SELECT sequence,stage,author_id AS "authorId",interview_at AS "interviewAt",created_at AS "createdAt"
        FROM developer_recruitment_history WHERE application_id=$1 ORDER BY sequence DESC LIMIT 50`,
        [id],
      );
      const notes = await manager.query(
        `SELECT sequence,note,score,author_id AS "authorId",created_at AS "createdAt"
        FROM developer_recruitment_notes WHERE application_id=$1 ORDER BY sequence DESC LIMIT 50`,
        [id],
      );
      return { ...application, history, notes };
    });
  }

  async stage(
    organization: string,
    user: string,
    id: string,
    input: RecruitmentStageDto,
  ) {
    if ((input.stage === 'interview') !== Boolean(input.interviewAt))
      throw new BadRequestException(
        'Provide an interview time only for the interview stage.',
      );
    return this.data.transaction(async (manager) => {
      const [saved] = await manager.query<unknown[]>(
        `WITH a AS (
          UPDATE developer_recruitment_applications SET stage=$4,interview_at=$5
          WHERE organization_id=$1 AND id=$2 AND stage<>'withdrawn' RETURNING id,stage,interview_at
        ) INSERT INTO developer_recruitment_history(application_id,author_id,stage,interview_at)
          SELECT id,$3,stage,interview_at FROM a RETURNING sequence`,
        [organization, id, user, input.stage, input.interviewAt ?? null],
      );
      if (!saved) throw new NotFoundException('Active application not found.');
      const startsAt = input.interviewAt ? new Date(input.interviewAt) : null;
      await saveScheduleReservation(
        manager,
        { organizationId: organization, source: interviewSource, sourceId: id },
        startsAt
          ? {
              resourceId: user,
              startsAt,
              endsAt: new Date(startsAt.getTime() + interviewDurationMs),
            }
          : null,
      );
      return { success: true };
    });
  }

  async note(
    organization: string,
    user: string,
    id: string,
    input: RecruitmentNoteDto,
  ) {
    const [saved] = await this.data.query<unknown[]>(
      `INSERT INTO developer_recruitment_notes(application_id,author_id,note,score)
      SELECT id,$3,$4,$5 FROM developer_recruitment_applications WHERE organization_id=$1 AND id=$2 RETURNING sequence`,
      [organization, id, user, input.note.trim(), input.score ?? null],
    );
    if (!saved) throw new NotFoundException('Application not found.');
    return { success: true };
  }

  recommendations(organization: string, vacancy: string) {
    return this.data.query(
      `SELECT p.public_id AS "publicId",p.display_name AS name,match.skills AS "matchedSkills",p.recruitment_contact AS "contactAllowed"
      FROM developer_vacancies v JOIN developer_profiles p ON p.is_public AND jsonb_exists(p.public_fields,'skills')
      JOIN organizations o ON o.id=p.organization_id AND o.is_active
      JOIN organization_memberships m ON m.organization_id=p.organization_id AND m.user_id=p.user_id
      JOIN users u ON u.id=p.user_id AND u.is_active
      JOIN LATERAL (
        SELECT array_agg(DISTINCT s.name ORDER BY s.name) AS skills
        FROM developer_skills s WHERE s.profile_id=p.id AND s.kind='technical'
          AND EXISTS (SELECT 1 FROM jsonb_array_elements_text(v.skills) req(skill) WHERE lower(req.skill)=lower(s.name))
      ) match ON cardinality(match.skills)>0
      WHERE v.organization_id=$1 AND v.id=$2 AND v.recommendations
        AND NOT EXISTS (SELECT 1 FROM developer_recruitment_preferences r WHERE r.organization_id=$1 AND NOT r.recommendations)
      ORDER BY cardinality(match.skills) DESC,p.display_name,p.public_id LIMIT 30`,
      [organization, vacancy],
    );
  }

  async preferences(organization: string) {
    const [row] = await this.data.query<{ recommendations: boolean }[]>(
      'SELECT recommendations FROM developer_recruitment_preferences WHERE organization_id=$1',
      [organization],
    );
    return { recommendations: row?.recommendations ?? true };
  }

  async editPreferences(organization: string, recommendations: boolean) {
    await this.data.query(
      `INSERT INTO developer_recruitment_preferences(organization_id,recommendations)
      VALUES($1,$2) ON CONFLICT(organization_id) DO UPDATE SET recommendations=excluded.recommendations`,
      [organization, recommendations],
    );
    return { recommendations };
  }

  async invite(
    organization: string,
    vacancy: string,
    publicId: string,
    message: string,
  ) {
    return this.data.transaction(async (manager) => {
      await manager.query(
        'SELECT pg_advisory_xact_lock(hashtextextended($1,0))',
        [`recruitment-invites:${organization}`],
      );
      const [saved] = await manager.query<{ id: string }[]>(
        `
        INSERT INTO developer_recruitment_invites(organization_id,vacancy_id,recipient_profile_id,state,message)
        SELECT v.organization_id,v.id,p.id,'pending',$4
        FROM developer_vacancies v JOIN organizations o ON o.id=v.organization_id
        JOIN organization_modules m ON m.organization_id=o.id AND m.key='developer'
        JOIN developer_profiles p ON p.public_id=$3 AND p.is_public AND p.recruitment_contact
        JOIN organizations target ON target.id=p.organization_id AND target.is_active
        JOIN organization_memberships member ON member.organization_id=p.organization_id AND member.user_id=p.user_id
        JOIN users u ON u.id=p.user_id AND u.is_active
        WHERE v.organization_id=$1 AND v.id=$2 AND ${publicCriteria}
          AND (SELECT count(*) FROM developer_recruitment_invites WHERE organization_id=$1 AND created_at>=now()-interval '1 day')<50
        ON CONFLICT(organization_id,vacancy_id,recipient_profile_id) DO NOTHING RETURNING id`,
        [organization, vacancy, publicId, message.trim()],
      );
      if (!saved)
        throw new ConflictException(
          'Invitation unavailable, already recorded or daily limit reached.',
        );
      return saved;
    });
  }

  invites(workspace: string, user: string) {
    return this.data.query(
      `SELECT i.id,i.state,i.message,v.id AS "vacancyId",v.title,o.name AS company,i.created_at AS "createdAt"
      FROM developer_recruitment_invites i JOIN developer_profiles p ON p.id=i.recipient_profile_id
      JOIN developer_vacancies v ON v.organization_id=i.organization_id AND v.id=i.vacancy_id
      JOIN organizations o ON o.id=v.organization_id
      WHERE p.organization_id=$1 AND p.user_id=$2 ORDER BY i.created_at DESC,i.id LIMIT 50`,
      [workspace, user],
    );
  }

  async inviteDecision(
    workspace: string,
    user: string,
    id: string,
    state: string,
  ) {
    const [saved] = await this.data.query<unknown[]>(
      `WITH saved AS (
      UPDATE developer_recruitment_invites i SET state=$4
      FROM developer_profiles p WHERE p.id=i.recipient_profile_id AND p.organization_id=$1 AND p.user_id=$2
        AND i.id=$3 AND i.state='pending' RETURNING i.id
    ) SELECT id FROM saved`,
      [workspace, user, id, state],
    );
    if (!saved) throw new NotFoundException('Pending invitation not found.');
    return { success: true };
  }

  async messages(
    workspace: string,
    user: string,
    id: string,
    team: boolean,
    text?: string,
  ) {
    return this.data.transaction(async (manager) => {
      const [application] = await manager.query<{ stage: string }[]>(
        `SELECT stage FROM developer_recruitment_applications
        WHERE id=$3 AND (($4::boolean AND organization_id=$1) OR
          (NOT $4::boolean AND applicant_workspace=$1 AND applicant_id=$2))
        ${text !== undefined ? 'FOR UPDATE' : ''}`,
        [workspace, user, id, team],
      );
      if (!application) throw new NotFoundException('Application not found.');
      if (text !== undefined) {
        if (application.stage === 'withdrawn')
          throw new ConflictException('This conversation is closed.');
        const [message] = await manager.query<unknown[]>(
          `INSERT INTO developer_recruitment_messages(application_id,actor_id,audience,body)
          SELECT $1,$2,$3,$4::varchar WHERE
          (SELECT count(*) FROM developer_recruitment_messages
            WHERE application_id=$1 AND actor_id=$2 AND created_at>=now()-interval '1 minute')<5
          AND NOT EXISTS (SELECT 1 FROM developer_recruitment_messages
            WHERE application_id=$1 AND actor_id=$2 AND body=$4::varchar AND created_at>=now()-interval '1 minute')
          RETURNING id`,
          [id, user, team ? 'recruitment' : 'candidate', text.trim()],
        );
        if (!message)
          throw new ConflictException('Wait before sending another message.');
        return { success: true };
      }
      return manager.query(
        `SELECT id,audience,body,created_at AS "createdAt" FROM developer_recruitment_messages
        WHERE application_id=$1 ORDER BY created_at DESC,id LIMIT 100`,
        [id],
      );
    });
  }
}
