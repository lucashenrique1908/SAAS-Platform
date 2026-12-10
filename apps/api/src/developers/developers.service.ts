import { assertProfileQuota } from '../commerce/entitlements.js';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import { Organization } from '../organizations/organization.entity.js';
import { OrganizationMembership } from '../organizations/organization-membership.entity.js';
import { DeveloperProfile } from './developer-profile.entity.js';
import { DeveloperSkill } from './developer-skill.entity.js';
import { DeveloperExperience } from './developer-experience.entity.js';
import { DeveloperEducation } from './developer-education.entity.js';
import { DeveloperCertification } from './developer-certification.entity.js';
import { DeveloperProject } from './developer-project.entity.js';
import type { DeveloperProfileDto } from './dto/developer-profile.dto.js';
import type { DeveloperSkillDto } from './dto/developer-skill.dto.js';
import type {
  DeveloperCertificationDto,
  DeveloperEducationDto,
  DeveloperExperienceDto,
  DeveloperProjectDto,
} from './dto/developer-record.dto.js';

@Injectable()
export class DevelopersService {
  constructor(
    @InjectRepository(DeveloperProfile)
    private readonly profiles: Repository<DeveloperProfile>,
    @InjectRepository(DeveloperSkill)
    private readonly skills: Repository<DeveloperSkill>,
    @InjectRepository(DeveloperExperience)
    private readonly experiences: Repository<DeveloperExperience>,
    @InjectRepository(DeveloperEducation)
    private readonly education: Repository<DeveloperEducation>,
    @InjectRepository(DeveloperCertification)
    private readonly certifications: Repository<DeveloperCertification>,
    @InjectRepository(DeveloperProject)
    private readonly projects: Repository<DeveloperProject>,
    @InjectRepository(Organization)
    private readonly organizations: Repository<Organization>,
    @InjectRepository(OrganizationMembership)
    private readonly memberships: Repository<OrganizationMembership>,
  ) {}

  async getOwnProfile(organizationId: string, userId: string) {
    const profile = await this.profiles.findOne({
      where: { organizationId, userId },
    });
    if (!profile) throw new NotFoundException('Developer profile not found.');
    const skills = await this.skills.find({
      where: { profileId: profile.id },
      order: { kind: 'ASC', name: 'ASC' },
    });
    return Object.assign({}, profile, { skills });
  }

  async saveOwnProfile(
    organizationId: string,
    userId: string,
    input: DeveloperProfileDto,
  ) {
    const membership = await this.memberships.findOne({
      where: { organizationId, userId },
      select: { id: true },
    });
    if (!membership) throw new NotFoundException('Organization not found.');

    const { visibility, isPublic, ...fields } = input;
    const requestedVisibility =
      visibility ??
      (isPublic == null ? undefined : isPublic ? 'public' : 'private');
    const defaults = {
      organizationId,
      userId,
      displayName: input.displayName,
      title: input.title ?? null,
      biography: input.biography ?? null,
      location: input.location ?? null,
      yearsExperience: input.yearsExperience ?? null,
      availability: input.availability ?? 'open_to_offers',
      githubUrl: input.githubUrl ?? null,
      linkedinUrl: input.linkedinUrl ?? null,
      websiteUrl: input.websiteUrl ?? null,
      isPublic: false,
      shareId: null,
      publicFields: input.publicFields ?? [],
      photoFileId: null,
    } satisfies Partial<DeveloperProfile>;
    try {
      return await this.profiles.manager.transaction(async (manager) => {
        const profiles = manager.getRepository(DeveloperProfile);
        const profile =
          (await profiles.findOne({
            where: { organizationId, userId },
            lock: { mode: 'pessimistic_write' },
          })) ?? profiles.create(defaults);
        Object.assign(profile, fields);
        profile.recruitmentContact ??= false;
        profile.portfolioSections ??= [];
        if (requestedVisibility) {
          profile.isPublic = requestedVisibility === 'public';
          profile.shareId =
            requestedVisibility === 'link'
              ? (profile.shareId ?? randomUUID())
              : null;
        }
        return profiles.save(profile);
      });
    } catch (error) {
      if ((error as { code?: string }).code === '23505') {
        throw new ConflictException('A developer profile already exists.');
      }
      throw error;
    }
  }

  async listOwnSkills(organizationId: string, userId: string) {
    const profile = await this.requireOwnProfile(organizationId, userId);
    return this.skills.find({
      where: { profileId: profile.id },
      order: { kind: 'ASC', name: 'ASC' },
    });
  }

  async addSkill(
    organizationId: string,
    userId: string,
    input: DeveloperSkillDto,
  ) {
    const profile = await this.requireOwnProfile(organizationId, userId);
    try {
      return await this.skills.save(
        this.skills.create({
          profileId: profile.id,
          kind: input.kind,
          name: input.name.trim(),
          category: input.category?.trim() || null,
          proficiency: input.proficiency ?? null,
          yearsExperience: input.yearsExperience ?? null,
          description: input.description?.trim() || null,
        }),
      );
    } catch (error) {
      if ((error as { code?: string }).code === '23505') {
        throw new ConflictException('This skill is already in the profile.');
      }
      throw error;
    }
  }

  async updateSkill(
    organizationId: string,
    userId: string,
    skillId: string,
    input: DeveloperSkillDto,
  ) {
    const profile = await this.requireOwnProfile(organizationId, userId);
    const skill = await this.skills.findOne({
      where: { id: skillId, profileId: profile.id },
    });
    if (!skill) throw new NotFoundException('Skill not found.');
    Object.assign(skill, input, {
      name: input.name.trim(),
      category: input.category?.trim() || null,
      description: input.description?.trim() || null,
    });
    try {
      return await this.skills.save(skill);
    } catch (error) {
      if ((error as { code?: string }).code === '23505') {
        throw new ConflictException('This skill is already in the profile.');
      }
      throw error;
    }
  }

  async removeSkill(organizationId: string, userId: string, skillId: string) {
    const profile = await this.requireOwnProfile(organizationId, userId);
    const result = await this.skills.delete({
      id: skillId,
      profileId: profile.id,
    });
    if (!result.affected) throw new NotFoundException('Skill not found.');
    return { success: true };
  }

  async listExperiences(organizationId: string, userId: string) {
    const profile = await this.requireOwnProfile(organizationId, userId);
    return this.experiences.find({
      where: { profileId: profile.id },
      order: { startDate: 'DESC', createdAt: 'DESC' },
    });
  }

  async createExperience(
    organizationId: string,
    userId: string,
    input: DeveloperExperienceDto,
  ) {
    this.validateDates(input.startDate, input.endDate);
    if (input.isCurrent && input.endDate) {
      throw new BadRequestException(
        'Current positions cannot have an end date.',
      );
    }
    const profile = await this.requireOwnProfile(organizationId, userId);
    return this.experiences.save(
      this.experiences.create(
        Object.assign({ profileId: profile.id }, input, {
          isCurrent: input.isCurrent ?? false,
          responsibilities: input.responsibilities ?? [],
          achievements: input.achievements ?? [],
          technologies: input.technologies ?? [],
          location: input.location ?? null,
          employmentType: input.employmentType ?? null,
          workModality: input.workModality ?? null,
          endDate: input.endDate ?? null,
          description: input.description ?? null,
          companyUrl: input.companyUrl ?? null,
        }),
      ),
    );
  }

  async updateExperience(
    organizationId: string,
    userId: string,
    id: string,
    input: DeveloperExperienceDto,
  ) {
    const record = await this.findOwnedRecord(
      this.experiences,
      organizationId,
      userId,
      id,
    );
    const endDate =
      input.endDate === undefined ? record.endDate : input.endDate;
    this.validateDates(input.startDate, endDate);
    if ((input.isCurrent ?? record.isCurrent) && endDate) {
      throw new BadRequestException(
        'Current positions cannot have an end date.',
      );
    }
    Object.assign(record, input);
    return this.experiences.save(record);
  }

  removeExperience(organizationId: string, userId: string, id: string) {
    return this.removeOwnedRecord(this.experiences, organizationId, userId, id);
  }

  async listEducation(organizationId: string, userId: string) {
    const profile = await this.requireOwnProfile(organizationId, userId);
    return this.education.find({
      where: { profileId: profile.id },
      order: { startDate: 'DESC', createdAt: 'DESC' },
    });
  }

  async createEducation(
    organizationId: string,
    userId: string,
    input: DeveloperEducationDto,
  ) {
    this.validateDates(input.startDate, input.endDate);
    if (input.isInProgress && input.endDate) {
      throw new BadRequestException(
        'In-progress education cannot have an end date.',
      );
    }
    const profile = await this.requireOwnProfile(organizationId, userId);
    return this.education.save(
      this.education.create({
        profileId: profile.id,
        institution: input.institution.trim(),
        course: input.course.trim(),
        degree: input.degree ?? null,
        startDate: input.startDate ?? null,
        endDate: input.endDate ?? null,
        isInProgress: input.isInProgress ?? false,
        description: input.description ?? null,
        institutionUrl: input.institutionUrl ?? null,
      }),
    );
  }

  async updateEducation(
    organizationId: string,
    userId: string,
    id: string,
    input: DeveloperEducationDto,
  ) {
    const record = await this.findOwnedRecord(
      this.education,
      organizationId,
      userId,
      id,
    );
    const endDate =
      input.endDate === undefined ? record.endDate : input.endDate;
    this.validateDates(input.startDate ?? record.startDate, endDate);
    if ((input.isInProgress ?? record.isInProgress) && endDate) {
      throw new BadRequestException(
        'In-progress education cannot have an end date.',
      );
    }
    Object.assign(record, input);
    return this.education.save(record);
  }

  removeEducation(organizationId: string, userId: string, id: string) {
    return this.removeOwnedRecord(this.education, organizationId, userId, id);
  }

  async listCertifications(organizationId: string, userId: string) {
    const profile = await this.requireOwnProfile(organizationId, userId);
    return this.certifications.find({
      where: { profileId: profile.id },
      order: { issueDate: 'DESC', createdAt: 'DESC' },
    });
  }

  async createCertification(
    organizationId: string,
    userId: string,
    input: DeveloperCertificationDto,
  ) {
    this.validateDates(input.issueDate, input.expirationDate);
    const profile = await this.requireOwnProfile(organizationId, userId);
    return this.certifications.save(
      this.certifications.create({
        profileId: profile.id,
        name: input.name.trim(),
        issuingInstitution: input.issuingInstitution.trim(),
        issueDate: input.issueDate ?? null,
        expirationDate: input.expirationDate ?? null,
        credentialUrl: input.credentialUrl ?? null,
        certificateFileId: null,
      }),
    );
  }

  async updateCertification(
    organizationId: string,
    userId: string,
    id: string,
    input: DeveloperCertificationDto,
  ) {
    const record = await this.findOwnedRecord(
      this.certifications,
      organizationId,
      userId,
      id,
    );
    this.validateDates(
      input.issueDate === undefined ? record.issueDate : input.issueDate,
      input.expirationDate === undefined
        ? record.expirationDate
        : input.expirationDate,
    );
    Object.assign(record, input);
    return this.certifications.save(record);
  }

  removeCertification(organizationId: string, userId: string, id: string) {
    return this.removeOwnedRecord(
      this.certifications,
      organizationId,
      userId,
      id,
    );
  }

  async listProjects(organizationId: string, userId: string) {
    const profile = await this.requireOwnProfile(organizationId, userId);
    return this.projects.find({
      where: { profileId: profile.id },
      order: { isFeatured: 'DESC', displayOrder: 'ASC', createdAt: 'DESC' },
    });
  }

  async searchMembers(
    organizationId: string | null,
    query: {
      q?: string;
      skill?: string;
      technology?: string;
      availability?: string;
      language?: string;
      location?: string;
      minYearsExperience?: number;
      maxYearsExperience?: number;
      page?: number;
      pageSize?: number;
    },
  ) {
    if (
      query.minYearsExperience !== undefined &&
      query.maxYearsExperience !== undefined &&
      query.minYearsExperience > query.maxYearsExperience
    ) {
      throw new BadRequestException(
        'Minimum experience cannot exceed maximum experience.',
      );
    }
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const builder = this.profiles
      .createQueryBuilder('profile')
      .select([
        'profile.publicId',
        'profile.displayName',
        'profile.title',
        'profile.location',
        'profile.availability',
        'profile.publicFields',
      ])
      .where(
        organizationId === null
          ? 'EXISTS (SELECT 1 FROM organizations o WHERE o.id=profile.organizationId AND o.is_active)'
          : 'profile.organizationId = :organizationId',
        organizationId === null ? {} : { organizationId },
      )
      .andWhere('profile.isPublic = true')
      .andWhere(
        'EXISTS (SELECT 1 FROM organization_memberships member WHERE member.organization_id = profile.organization_id AND member.user_id = profile.user_id)',
      )
      .andWhere(
        'EXISTS (SELECT 1 FROM users u WHERE u.id=profile.user_id AND u.is_active)',
      );
    if (query.availability) {
      builder.andWhere(
        "jsonb_exists(profile.publicFields, 'availability') AND profile.availability=:availability",
        { availability: query.availability },
      );
    }
    if (query.technology?.trim()) {
      builder.andWhere(
        `jsonb_exists(profile.publicFields, 'projects') AND EXISTS (
        SELECT 1 FROM developer_projects p CROSS JOIN LATERAL jsonb_array_elements_text(p.technologies) tech(name)
        WHERE p.profile_id=profile.id AND p.is_public AND tech.name ILIKE :technology
      )`,
        { technology: `%${query.technology.trim()}%` },
      );
    }
    if (query.q?.trim()) {
      builder.andWhere(
        "(profile.displayName ILIKE :term OR (jsonb_exists(profile.publicFields, 'title') AND profile.title ILIKE :term))",
        { term: `%${query.q.trim()}%` },
      );
    }
    if (query.skill?.trim()) {
      builder.andWhere("jsonb_exists(profile.publicFields, 'skills')");
      builder.andWhere(
        `EXISTS (SELECT 1 FROM developer_skills skill WHERE skill.profile_id = profile.id AND skill.kind = 'technical' AND skill.name ILIKE :skill)`,
        { skill: `%${query.skill.trim()}%` },
      );
    }
    if (query.language?.trim()) {
      builder.andWhere("jsonb_exists(profile.publicFields, 'skills')");
      builder.andWhere(
        `EXISTS (SELECT 1 FROM developer_skills language WHERE language.profile_id = profile.id AND language.kind = 'language' AND language.name ILIKE :language)`,
        { language: `%${query.language.trim()}%` },
      );
    }
    if (query.location?.trim()) {
      builder.andWhere("jsonb_exists(profile.publicFields, 'location')");
      builder.andWhere('profile.location ILIKE :location', {
        location: `%${query.location.trim()}%`,
      });
    }
    if (query.minYearsExperience !== undefined) {
      builder.andWhere("jsonb_exists(profile.publicFields, 'yearsExperience')");
      builder.andWhere('profile.yearsExperience >= :minYearsExperience', {
        minYearsExperience: query.minYearsExperience,
      });
    }
    if (query.maxYearsExperience !== undefined) {
      builder.andWhere("jsonb_exists(profile.publicFields, 'yearsExperience')");
      builder.andWhere('profile.yearsExperience <= :maxYearsExperience', {
        maxYearsExperience: query.maxYearsExperience,
      });
    }
    const [profiles, total] = await builder
      .orderBy({ 'profile.displayName': 'ASC', 'profile.publicId': 'ASC' })
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return {
      data: profiles.map((profile) => {
        const shared = new Set(profile.publicFields);
        return {
          publicId: profile.publicId,
          displayName: profile.displayName,
          title: shared.has('title') ? profile.title : null,
          location: shared.has('location') ? profile.location : null,
          availability: shared.has('availability')
            ? profile.availability
            : null,
        };
      }),
      page,
      pageSize,
      total,
    };
  }

  async searchProjects(
    organizationId: string,
    query: {
      q?: string;
      technology?: string;
      page?: number;
      pageSize?: number;
    },
  ) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const builder = this.projects
      .createQueryBuilder('project')
      .innerJoin(DeveloperProfile, 'profile', 'profile.id = project.profileId')
      .where('profile.organizationId = :organizationId', { organizationId })
      .andWhere('profile.isPublic = true AND project.isPublic = true')
      .andWhere("jsonb_exists(profile.publicFields, 'projects')")
      .andWhere(
        'EXISTS (SELECT 1 FROM organization_memberships member WHERE member.organization_id = profile.organization_id AND member.user_id = profile.user_id)',
      );
    if (query.q?.trim()) {
      builder.andWhere(
        '(project.name ILIKE :term OR project.description ILIKE :term)',
        { term: `%${query.q.trim()}%` },
      );
    }
    if (query.technology?.trim()) {
      builder.andWhere(
        `EXISTS (SELECT 1 FROM jsonb_array_elements_text(project.technologies) AS technology WHERE technology ILIKE :technology)`,
        { technology: `%${query.technology.trim()}%` },
      );
    }
    const [projects, total] = await builder
      .orderBy('project.isFeatured', 'DESC')
      .addOrderBy('project.displayOrder', 'ASC')
      .addOrderBy('project.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { data: projects, page, pageSize, total };
  }

  async createProject(
    organizationId: string,
    userId: string,
    input: DeveloperProjectDto,
  ) {
    this.validateDates(input.startDate, input.completionDate);
    const profile = await this.requireOwnProfile(organizationId, userId);
    return this.projects.manager.transaction(async (manager) => {
      await assertProfileQuota(manager, userId, profile.id, 'personalProjects');
      const projects = manager.getRepository(this.projects.target);
      if (
        input.repositoryUrl &&
        (await projects.findOne({
          where: { profileId: profile.id, repositoryUrl: input.repositoryUrl },
          select: { id: true },
        }))
      ) {
        throw new ConflictException(
          'This repository is already in the portfolio.',
        );
      }
      return projects.save(
        projects.create({
          profileId: profile.id,
          name: input.name.trim(),
          description: input.description.trim(),
          problemSolved: input.problemSolved ?? null,
          coverFileId: null,
          technologies: input.technologies ?? [],
          liveUrl: input.liveUrl ?? null,
          repositoryUrl: input.repositoryUrl ?? null,
          startDate: input.startDate ?? null,
          completionDate: input.completionDate ?? null,
          status: input.status ?? 'in_progress',
          memberRole: input.memberRole ?? null,
          projectType: input.projectType ?? 'individual',
          mainFeatures: input.mainFeatures ?? [],
          isFeatured: input.isFeatured ?? false,
          displayOrder: input.displayOrder ?? 0,
        }),
      );
    });
  }

  async updateProject(
    organizationId: string,
    userId: string,
    id: string,
    input: DeveloperProjectDto,
  ) {
    const record = await this.findOwnedRecord(
      this.projects,
      organizationId,
      userId,
      id,
    );
    this.validateDates(
      input.startDate === undefined ? record.startDate : input.startDate,
      input.completionDate === undefined
        ? record.completionDate
        : input.completionDate,
    );
    const repositoryUrl =
      input.repositoryUrl === undefined
        ? record.repositoryUrl
        : input.repositoryUrl;
    if (repositoryUrl) {
      const duplicate = await this.projects.findOne({
        where: { profileId: record.profileId, repositoryUrl },
        select: { id: true },
      });
      if (duplicate && duplicate.id !== id)
        throw new ConflictException(
          'This repository is already in the portfolio.',
        );
    }
    Object.assign(record, input);
    if (input.name !== undefined) record.name = input.name.trim();
    if (input.description !== undefined)
      record.description = input.description.trim();
    return this.projects.save(record);
  }

  removeProject(organizationId: string, userId: string, id: string) {
    return this.removeOwnedRecord(this.projects, organizationId, userId, id);
  }

  async getPublicProfile(publicId: string) {
    const profile = await this.profiles.findOne({
      where: [
        { publicId, isPublic: true },
        { shareId: publicId, isPublic: false },
      ],
    });
    if (!profile) throw new NotFoundException('Developer profile not found.');
    const [organization, membership] = await Promise.all([
      this.organizations.findOne({
        where: { id: profile.organizationId, isActive: true },
        select: { id: true },
      }),
      this.memberships.findOne({
        where: {
          organizationId: profile.organizationId,
          userId: profile.userId,
        },
        select: { id: true },
      }),
    ]);
    if (!organization || !membership) {
      throw new NotFoundException('Developer profile not found.');
    }
    const fields = new Set(profile.publicFields ?? []);
    const [skills, experiences, education, certifications, projects] =
      await Promise.all([
        fields.has('skills')
          ? this.skills.find({
              where: { profileId: profile.id },
              order: { kind: 'ASC', name: 'ASC' },
            })
          : Promise.resolve([]),
        fields.has('experience')
          ? this.experiences.find({
              where: { profileId: profile.id },
              order: { startDate: 'DESC' },
            })
          : Promise.resolve([]),
        fields.has('education')
          ? this.education.find({
              where: { profileId: profile.id },
              order: { startDate: 'DESC' },
            })
          : Promise.resolve([]),
        fields.has('certifications')
          ? this.certifications.find({
              where: { profileId: profile.id },
              order: { issueDate: 'DESC' },
            })
          : Promise.resolve([]),
        fields.has('projects')
          ? this.projects.find({
              where: { profileId: profile.id, isPublic: true },
              order: { isFeatured: 'DESC', displayOrder: 'ASC' },
            })
          : Promise.resolve([]),
      ]);
    return {
      publicId,
      displayName: profile.displayName,
      title: fields.has('title') ? profile.title : null,
      biography: fields.has('biography') ? profile.biography : null,
      location: fields.has('location') ? profile.location : null,
      yearsExperience: fields.has('yearsExperience')
        ? profile.yearsExperience
        : null,
      availability: fields.has('availability') ? profile.availability : null,
      githubUrl: fields.has('links') ? profile.githubUrl : null,
      linkedinUrl: fields.has('links') ? profile.linkedinUrl : null,
      websiteUrl: fields.has('links') ? profile.websiteUrl : null,
      contactEmail: fields.has('contact')
        ? profile.portfolioContactEmail
        : null,
      accent: profile.portfolioAccent,
      sections: profile.portfolioSections,
      photoUrl:
        fields.has('photo') && profile.photoFileId
          ? `/api/developers/${publicId}/files/${profile.photoFileId}`
          : null,
      skills: skills.map(
        ({
          kind,
          name,
          category,
          proficiency,
          yearsExperience,
          description,
        }) => ({
          kind,
          name,
          category,
          proficiency,
          yearsExperience,
          description,
        }),
      ),
      experiences: experiences.map(
        ({
          jobTitle,
          company,
          location,
          employmentType,
          workModality,
          startDate,
          endDate,
          isCurrent,
          description,
          responsibilities,
          achievements,
          technologies,
          companyUrl,
        }) => ({
          jobTitle,
          company,
          location,
          employmentType,
          workModality,
          startDate,
          endDate,
          isCurrent,
          description,
          responsibilities,
          achievements,
          technologies,
          companyUrl,
        }),
      ),
      education: education.map(
        ({
          institution,
          course,
          degree,
          startDate,
          endDate,
          isInProgress,
          description,
          institutionUrl,
        }) => ({
          institution,
          course,
          degree,
          startDate,
          endDate,
          isInProgress,
          description,
          institutionUrl,
        }),
      ),
      certifications: certifications.map(
        ({
          name,
          issuingInstitution,
          issueDate,
          expirationDate,
          credentialUrl,
        }) => ({
          name,
          issuingInstitution,
          issueDate,
          expirationDate,
          credentialUrl,
        }),
      ),
      projects: projects.map(
        ({
          name,
          description,
          problemSolved,
          coverFileId,
          technologies,
          liveUrl,
          repositoryUrl,
          startDate,
          completionDate,
          status,
          memberRole,
          projectType,
          mainFeatures,
          isFeatured,
          displayOrder,
        }) => ({
          name,
          description,
          problemSolved,
          coverUrl: coverFileId
            ? `/api/developers/${publicId}/files/${coverFileId}`
            : null,
          technologies,
          liveUrl,
          repositoryUrl,
          startDate,
          completionDate,
          status,
          memberRole,
          projectType,
          mainFeatures,
          isFeatured,
          displayOrder,
        }),
      ),
    };
  }

  async getOrganizationProfile(organizationId: string, publicId: string) {
    const profile = await this.profiles.findOne({
      where: { organizationId, publicId, isPublic: true },
      select: { id: true },
    });
    if (!profile) throw new NotFoundException('Developer profile not found.');
    return this.getPublicProfile(publicId);
  }

  private async findOwnedRecord<T extends { id: string; profileId: string }>(
    repository: Repository<T>,
    organizationId: string,
    userId: string,
    id: string,
  ): Promise<T> {
    const profile = await this.requireOwnProfile(organizationId, userId);
    const record = await repository.findOne({
      where: { id, profileId: profile.id } as never,
    });
    if (!record) throw new NotFoundException('Developer record not found.');
    return record;
  }

  private async removeOwnedRecord<T extends { id: string; profileId: string }>(
    repository: Repository<T>,
    organizationId: string,
    userId: string,
    id: string,
  ) {
    const record = await this.findOwnedRecord(
      repository,
      organizationId,
      userId,
      id,
    );
    await repository.remove(record);
    return { success: true };
  }

  private validateDates(start?: string | null, end?: string | null) {
    if (start && end && end < start) {
      throw new BadRequestException(
        'The end date must be on or after the start date.',
      );
    }
  }

  private async requireOwnProfile(organizationId: string, userId: string) {
    const profile = await this.profiles.findOne({
      where: { organizationId, userId },
    });
    if (!profile) throw new NotFoundException('Developer profile not found.');
    return profile;
  }
}
