import {
  BadRequestException,
  Body,
  Controller,
  DefaultValuePipe,
  ForbiddenException,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import {
  RequireModulePermissions,
  RequireOrganizationRoles,
} from '../auth/decorators/authorization.decorator.js';
import { OrganizationAccessGuard } from '../auth/guards/organization-access.guard.js';
import { DeveloperModuleAccessGuard } from './guards/developer-module-access.guard.js';
import { DeveloperRecruitmentService } from './developer-recruitment.service.js';
import { LearningPreferencesDto } from './dto/developer-learning.dto.js';
import {
  ApplyVacancyDto,
  RecruitmentNoteDto,
  RecruitmentStageDto,
  VacancyDto,
  RecruitmentInviteDto,
  RecruitmentInviteDecisionDto,
  RecruitmentMessageDto,
} from './dto/developer-recruitment.dto.js';

function business(req: AuthenticatedRequest) {
  if (req.organization!.workspaceKind !== 'business')
    throw new ForbiddenException(
      'Recruitment administration requires a business workspace.',
    );
  return req.organization!.id;
}

function pageNumber(page: number) {
  if (page < 1 || page > 1000)
    throw new BadRequestException('Page must be between 1 and 1000.');
  return page;
}

@Controller('organizations/:slug/developer/recruitment')
@UseGuards(OrganizationAccessGuard, DeveloperModuleAccessGuard)
export class DeveloperRecruitmentController {
  constructor(private readonly recruitment: DeveloperRecruitmentService) {}

  @Get('openings')
  openings(@Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number) {
    return this.recruitment.openings(pageNumber(page));
  }

  @Get('applications/me')
  myApplications(
    @Req() req: AuthenticatedRequest,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
  ) {
    return this.recruitment.myApplications(
      req.organization!.id,
      req.authUser!.id,
      pageNumber(page),
    );
  }

  @Get('invitations/me')
  invitations(@Req() req: AuthenticatedRequest) {
    return this.recruitment.invites(req.organization!.id, req.authUser!.id);
  }

  @Put('invitations/me/:id')
  @RequireModulePermissions('developer:write')
  decideInvite(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: RecruitmentInviteDecisionDto,
  ) {
    return this.recruitment.inviteDecision(
      req.organization!.id,
      req.authUser!.id,
      id,
      input.state,
    );
  }

  @Post('vacancies/:id/invitations/:profile')
  @RequireOrganizationRoles('owner', 'admin')
  invite(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('profile', ParseUUIDPipe) profile: string,
    @Body() input: RecruitmentInviteDto,
  ) {
    return this.recruitment.invite(business(req), id, profile, input.message);
  }

  @Get('applications/me/:id/messages')
  candidateMessages(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.recruitment.messages(
      req.organization!.id,
      req.authUser!.id,
      id,
      false,
    );
  }

  @Post('applications/me/:id/messages')
  @RequireModulePermissions('developer:write')
  sendCandidateMessage(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: RecruitmentMessageDto,
  ) {
    return this.recruitment.messages(
      req.organization!.id,
      req.authUser!.id,
      id,
      false,
      input.body,
    );
  }

  @Get('candidates/:id/messages')
  @RequireOrganizationRoles('owner', 'admin')
  teamMessages(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.recruitment.messages(business(req), req.authUser!.id, id, true);
  }

  @Post('candidates/:id/messages')
  @RequireOrganizationRoles('owner', 'admin')
  sendTeamMessage(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: RecruitmentMessageDto,
  ) {
    return this.recruitment.messages(
      business(req),
      req.authUser!.id,
      id,
      true,
      input.body,
    );
  }

  @Post('openings/:id/applications')
  @RequireModulePermissions('developer:write')
  apply(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: ApplyVacancyDto,
  ) {
    return this.recruitment.apply(
      req.organization!.id,
      req.authUser!.id,
      id,
      input,
    );
  }

  @Put('applications/me/:id/withdrawal')
  @RequireModulePermissions('developer:write')
  withdraw(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.recruitment.withdraw(
      req.organization!.id,
      req.authUser!.id,
      id,
    );
  }

  @Get('vacancies')
  @RequireOrganizationRoles('owner', 'admin')
  vacancies(
    @Req() req: AuthenticatedRequest,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
  ) {
    return this.recruitment.vacancies(business(req), pageNumber(page));
  }

  @Get('preferences')
  @RequireOrganizationRoles('owner', 'admin')
  preferences(@Req() req: AuthenticatedRequest) {
    return this.recruitment.preferences(business(req));
  }

  @Put('preferences')
  @RequireOrganizationRoles('owner')
  editPreferences(
    @Req() req: AuthenticatedRequest,
    @Body() input: LearningPreferencesDto,
  ) {
    return this.recruitment.editPreferences(
      business(req),
      input.recommendations,
    );
  }

  @Post('vacancies')
  @RequireOrganizationRoles('owner', 'admin')
  create(@Req() req: AuthenticatedRequest, @Body() input: VacancyDto) {
    return this.recruitment.saveVacancy(business(req), input);
  }

  @Put('vacancies/:id')
  @RequireOrganizationRoles('owner', 'admin')
  update(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: VacancyDto,
  ) {
    return this.recruitment.saveVacancy(business(req), input, id);
  }

  @Get('vacancies/:id/applications')
  @RequireOrganizationRoles('owner', 'admin')
  applicants(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
  ) {
    return this.recruitment.applicants(business(req), id, pageNumber(page));
  }

  @Get('vacancies/:id/recommendations')
  @RequireOrganizationRoles('owner', 'admin')
  recommendations(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.recruitment.recommendations(business(req), id);
  }

  @Get('candidates/:id')
  @RequireOrganizationRoles('owner', 'admin')
  candidate(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.recruitment.candidate(business(req), id);
  }

  @Put('candidates/:id/stage')
  @RequireOrganizationRoles('owner', 'admin')
  stage(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: RecruitmentStageDto,
  ) {
    return this.recruitment.stage(business(req), req.authUser!.id, id, input);
  }

  @Post('candidates/:id/notes')
  @RequireOrganizationRoles('owner', 'admin')
  note(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: RecruitmentNoteDto,
  ) {
    return this.recruitment.note(business(req), req.authUser!.id, id, input);
  }
}
