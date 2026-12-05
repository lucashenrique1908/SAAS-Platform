import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module.js';
import { FinanceModule } from '../finance/finance.module.js';
import { OrganizationAccessGuard } from '../auth/guards/organization-access.guard.js';
import { OrganizationModule } from '../organizations/organization-module.entity.js';
import { OrganizationMembership } from '../organizations/organization-membership.entity.js';
import { Organization } from '../organizations/organization.entity.js';
import { DeveloperProfile } from './developer-profile.entity.js';
import { DeveloperSkill } from './developer-skill.entity.js';
import { DeveloperExperience } from './developer-experience.entity.js';
import { DeveloperEducation } from './developer-education.entity.js';
import { DeveloperCertification } from './developer-certification.entity.js';
import { DeveloperProject } from './developer-project.entity.js';
import { DeveloperFile } from './developer-file.entity.js';
import { DeveloperModuleAccessGuard } from './guards/developer-module-access.guard.js';
import {
  DevelopersController,
  PublicDevelopersController,
} from './developers.controller.js';
import { DevelopersService } from './developers.service.js';
import {
  DeveloperClientPortalController,
  DeveloperOperationsController,
} from './developer-operations.controller.js';
import { DeveloperOperationsService } from './developer-operations.service.js';
import { DeveloperCommercialService } from './developer-commercial.service.js';
import { DeveloperRecruitmentController } from './developer-recruitment.controller.js';
import { DeveloperRecruitmentService } from './developer-recruitment.service.js';
import { DeveloperResumesService } from './developer-resumes.service.js';
import { DeveloperApplicationsService } from './developer-applications.service.js';
import { DeveloperFilesService } from './developer-files.service.js';
import { DeveloperIntegration } from './developer-integration.entity.js';
import { DeveloperOAuthState } from './developer-oauth-state.entity.js';
import { DeveloperRoadmap } from './developer-roadmap.entity.js';
import { DeveloperRoadmapsService } from './developer-roadmaps.service.js';
import { DeveloperJobsService } from './developer-jobs.service.js';
import { DeveloperIntegrationsService } from './developer-integrations.service.js';
import { DeveloperAiService } from './developer-ai.service.js';
import {
  DEVELOPER_FILE_STORAGE,
  LocalDeveloperFileStorage,
} from './developer-file-storage.js';
import {
  DeveloperIntegrationsController,
  DeveloperOAuthCallbackController,
} from './developer-integrations.controller.js';

@Module({
  imports: [
    AuthModule,
    FinanceModule,
    TypeOrmModule.forFeature([
      DeveloperProfile,
      DeveloperSkill,
      DeveloperExperience,
      DeveloperEducation,
      DeveloperCertification,
      DeveloperProject,
      DeveloperFile,
      DeveloperIntegration,
      DeveloperOAuthState,
      DeveloperRoadmap,
      Organization,
      OrganizationMembership,
      OrganizationModule,
    ]),
  ],
  controllers: [
    DevelopersController,
    DeveloperOperationsController,
    DeveloperClientPortalController,
    DeveloperRecruitmentController,
    PublicDevelopersController,
    DeveloperIntegrationsController,
    DeveloperOAuthCallbackController,
  ],
  providers: [
    DevelopersService,
    DeveloperOperationsService,
    DeveloperCommercialService,
    DeveloperRecruitmentService,
    DeveloperResumesService,
    DeveloperApplicationsService,
    DeveloperFilesService,
    {
      provide: DEVELOPER_FILE_STORAGE,
      useClass: LocalDeveloperFileStorage,
    },
    DeveloperIntegrationsService,
    DeveloperAiService,
    DeveloperRoadmapsService,
    DeveloperJobsService,
    OrganizationAccessGuard,
    DeveloperModuleAccessGuard,
  ],
})
export class DevelopersModule {}
