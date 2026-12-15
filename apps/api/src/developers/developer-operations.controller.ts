import {
  Body,
  BadRequestException,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
  UseGuards,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { BufferedDeveloperUpload } from './developer-files.service.js';
import { Public } from '../auth/decorators/public.decorator.js';
import { FinanceSettlementDto } from '../finance/finance.dto.js';
import { CommercialDocumentDto } from './dto/developer-commercial.dto.js';
import { DeveloperCommercialService } from './developer-commercial.service.js';
import {
  WorkspaceCapability,
  WorkspaceCapabilityGuard,
} from '../organizations/workspace-capability.guard.js';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import {
  RequireModulePermissions,
  RequireOrganizationRoles,
} from '../auth/decorators/authorization.decorator.js';
import { OrganizationAccessGuard } from '../auth/guards/organization-access.guard.js';
import { DeveloperModuleAccessGuard } from './guards/developer-module-access.guard.js';
import {
  DeveloperOperationsService,
  developerWorkScope,
} from './developer-operations.service.js';
import {
  WorkClientDto,
  WorkDeliveryDto,
  WorkFinanceFiltersDto,
  WorkProjectDto,
  WorkTaskDto,
  PortalMessageDto,
  PortalApprovalDto,
  PortalShareDto,
  WorkIterationDto,
  WorkCommentDto,
  WorkTeamDto,
} from '../projects/work-projects.dto.js';

@Controller('organizations/:slug/developer/work')
@UseGuards(
  OrganizationAccessGuard,
  DeveloperModuleAccessGuard,
  WorkspaceCapabilityGuard,
)
@WorkspaceCapability('projects')
export class DeveloperOperationsController {
  constructor(
    private readonly operations: DeveloperOperationsService,
    private readonly commercial: DeveloperCommercialService,
  ) {}

  @Get('projects/:id/commercial')
  @RequireOrganizationRoles('owner', 'admin')
  commercialDocuments(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.commercial.list(req.organization!.id, id);
  }

  @Post('projects/:id/commercial')
  @RequireOrganizationRoles('owner', 'admin')
  createCommercial(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: CommercialDocumentDto,
  ) {
    return this.commercial.save(
      req.organization!.id,
      req.authUser!.id,
      id,
      input,
    );
  }

  @Put('projects/:id/commercial/:document')
  @RequireOrganizationRoles('owner', 'admin')
  editCommercial(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('document', ParseUUIDPipe) document: string,
    @Body() input: CommercialDocumentDto,
  ) {
    return this.commercial.save(
      req.organization!.id,
      req.authUser!.id,
      id,
      input,
      document,
    );
  }

  @Get('projects/:id/commercial/:document/history')
  @RequireOrganizationRoles('owner', 'admin')
  commercialHistory(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('document', ParseUUIDPipe) document: string,
  ) {
    return this.commercial.history(req.organization!.id, id, document);
  }

  @Get('clients')
  @RequireOrganizationRoles('owner', 'admin')
  clients(@Req() req: AuthenticatedRequest) {
    return this.operations.clients(developerWorkScope(req));
  }

  @Post('clients')
  @RequireOrganizationRoles('owner', 'admin')
  createClient(@Req() req: AuthenticatedRequest, @Body() input: WorkClientDto) {
    return this.operations.saveClient(developerWorkScope(req), input);
  }

  @Get('clients/:id/projects')
  @RequireOrganizationRoles('owner', 'admin')
  clientProjects(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.operations.clientProjects(developerWorkScope(req), id);
  }

  @Get('teams')
  @RequireOrganizationRoles('owner', 'admin')
  teams(@Req() req: AuthenticatedRequest) {
    return this.operations.teams(developerWorkScope(req));
  }

  @Post('teams')
  @RequireOrganizationRoles('owner', 'admin')
  createTeam(@Req() req: AuthenticatedRequest, @Body() input: WorkTeamDto) {
    return this.operations.saveTeam(developerWorkScope(req), input);
  }

  @Put('teams/:id')
  @RequireOrganizationRoles('owner', 'admin')
  editTeam(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: WorkTeamDto,
  ) {
    return this.operations.saveTeam(developerWorkScope(req), input, id);
  }

  @Put('projects/:id/teams/:team')
  @RequireOrganizationRoles('owner', 'admin')
  assignTeam(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('team', ParseUUIDPipe) team: string,
  ) {
    return this.operations.assignTeam(developerWorkScope(req), id, team);
  }

  @Post('projects/:id/iterations')
  @RequireOrganizationRoles('owner', 'admin')
  createIteration(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: WorkIterationDto,
  ) {
    return this.operations.saveIteration(developerWorkScope(req), id, input);
  }

  @Put('projects/:id/iterations/:iteration')
  @RequireOrganizationRoles('owner', 'admin')
  editIteration(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('iteration', ParseUUIDPipe) iteration: string,
    @Body() input: WorkIterationDto,
  ) {
    return this.operations.saveIteration(
      developerWorkScope(req),
      id,
      input,
      iteration,
    );
  }

  @Get('projects/:id/tasks/:task/comments')
  comments(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('task', ParseUUIDPipe) task: string,
  ) {
    return this.operations.taskComments(developerWorkScope(req), id, task);
  }

  @Post('projects/:id/tasks/:task/comments')
  @RequireModulePermissions('developer:write')
  createComment(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('task', ParseUUIDPipe) task: string,
    @Body() input: WorkCommentDto,
  ) {
    return this.operations.taskComments(
      developerWorkScope(req),
      id,
      task,
      input,
    );
  }

  @Put('clients/:id')
  @RequireOrganizationRoles('owner', 'admin')
  editClient(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: WorkClientDto,
  ) {
    return this.operations.saveClient(developerWorkScope(req), input, id);
  }

  @Get('projects')
  projects(@Req() req: AuthenticatedRequest) {
    return this.operations.projects(developerWorkScope(req));
  }

  @Get('overview')
  @WorkspaceCapability(null)
  overview(@Req() req: AuthenticatedRequest) {
    return this.operations.overview(developerWorkScope(req));
  }

  @Post('projects')
  @RequireOrganizationRoles('owner', 'admin')
  createProject(
    @Req() req: AuthenticatedRequest,
    @Body() input: WorkProjectDto,
  ) {
    return this.operations.saveProject(developerWorkScope(req), input);
  }

  @Put('projects/:id')
  @RequireOrganizationRoles('owner', 'admin')
  editProject(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: WorkProjectDto,
  ) {
    return this.operations.saveProject(developerWorkScope(req), input, id);
  }

  @Get('projects/:id')
  detail(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.operations.detail(developerWorkScope(req), id);
  }

  @Get('candidates')
  @RequireOrganizationRoles('owner', 'admin')
  candidates(@Req() req: AuthenticatedRequest) {
    return this.operations.candidates(developerWorkScope(req));
  }

  @Put('projects/:id/members/:user')
  @RequireOrganizationRoles('owner', 'admin')
  addMember(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('user', ParseUUIDPipe) user: string,
  ) {
    return this.operations.changeMember(
      developerWorkScope(req),
      id,
      user,
      true,
    );
  }

  @Delete('projects/:id/members/:user')
  @RequireOrganizationRoles('owner', 'admin')
  removeMember(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('user', ParseUUIDPipe) user: string,
  ) {
    return this.operations.changeMember(
      developerWorkScope(req),
      id,
      user,
      false,
    );
  }

  @Post('projects/:id/tasks')
  @RequireModulePermissions('developer:write')
  createTask(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: WorkTaskDto,
  ) {
    return this.operations.saveTask(developerWorkScope(req), id, input);
  }

  @Put('projects/:id/tasks/:task')
  @RequireModulePermissions('developer:write')
  editTask(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('task', ParseUUIDPipe) task: string,
    @Body() input: WorkTaskDto,
  ) {
    return this.operations.saveTask(developerWorkScope(req), id, input, task);
  }

  @Get('projects/:id/finance')
  @RequireOrganizationRoles('owner', 'admin')
  finance(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() filters: WorkFinanceFiltersDto,
  ) {
    return this.operations.finance(developerWorkScope(req), id, filters);
  }

  @Put('projects/:id/finance/:entry')
  @RequireOrganizationRoles('owner', 'admin')
  attachFinance(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('entry', ParseUUIDPipe) entry: string,
  ) {
    return this.operations.attachFinance(developerWorkScope(req), id, entry);
  }

  @Post('projects/:id/portal')
  @RequireOrganizationRoles('owner', 'admin')
  @Header('Cache-Control', 'no-store')
  issuePortal(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.operations.setPortal(developerWorkScope(req), id, true);
  }

  @Get('projects/:id/portal/activity')
  @RequireOrganizationRoles('owner', 'admin')
  teamActivity(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.operations.teamActivity(developerWorkScope(req), id);
  }

  @Post('projects/:id/portal/messages')
  @RequireOrganizationRoles('owner', 'admin')
  teamMessage(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: PortalMessageDto,
  ) {
    return this.operations.teamMessage(developerWorkScope(req), id, input.body);
  }

  @Post('projects/:id/portal/documents')
  @RequireOrganizationRoles('owner', 'admin')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 0 },
    }),
  )
  uploadDocument(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: BufferedDeveloperUpload,
  ) {
    if (!file?.buffer || file.mimetype !== 'application/pdf')
      throw new BadRequestException('Select a PDF document.');
    return this.operations.uploadPortalDocument(
      developerWorkScope(req),
      id,
      file.originalname,
      file.buffer,
    );
  }

  @Put('projects/:id/portal/documents/:document')
  @RequireOrganizationRoles('owner', 'admin')
  shareDocument(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('document', ParseUUIDPipe) document: string,
    @Body() input: PortalShareDto,
  ) {
    return this.operations.setPortalShare(
      developerWorkScope(req),
      id,
      'document',
      document,
      input.published,
    );
  }

  @Get('projects/:id/portal/documents/:document')
  @RequireOrganizationRoles('owner', 'admin')
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async teamDocument(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('document', ParseUUIDPipe) document: string,
  ) {
    return new StreamableFile(
      await this.operations.teamDocument(developerWorkScope(req), id, document),
      {
        type: 'application/octet-stream',
        disposition: 'attachment; filename="project-document.pdf"',
      },
    );
  }

  @Put('projects/:id/portal/finance/:entry')
  @RequireOrganizationRoles('owner', 'admin')
  shareFinance(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('entry', ParseUUIDPipe) entry: string,
    @Body() input: PortalShareDto,
  ) {
    return this.operations.setPortalShare(
      developerWorkScope(req),
      id,
      'finance',
      entry,
      input.published,
    );
  }

  @Post('projects/:id/finance/:entry/payments')
  @RequireOrganizationRoles('owner', 'admin')
  settleIncome(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('entry', ParseUUIDPipe) entry: string,
    @Body() input: FinanceSettlementDto,
  ) {
    return this.operations.settleIncome(
      developerWorkScope(req),
      id,
      entry,
      input,
    );
  }

  @Delete('projects/:id/portal')
  @RequireOrganizationRoles('owner', 'admin')
  revokePortal(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.operations.setPortal(developerWorkScope(req), id, false);
  }

  @Post('projects/:id/deliveries')
  @RequireOrganizationRoles('owner', 'admin')
  createDelivery(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: WorkDeliveryDto,
  ) {
    return this.operations.saveDelivery(developerWorkScope(req), id, input);
  }

  @Put('projects/:id/deliveries/:delivery')
  @RequireOrganizationRoles('owner', 'admin')
  editDelivery(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('delivery', ParseUUIDPipe) delivery: string,
    @Body() input: WorkDeliveryDto,
  ) {
    return this.operations.saveDelivery(
      developerWorkScope(req),
      id,
      input,
      delivery,
    );
  }
}

@Controller('developer-client-portal')
@Public()
export class DeveloperClientPortalController {
  constructor(private readonly operations: DeveloperOperationsService) {}

  @Public()
  @Get(':token')
  @Header('Cache-Control', 'no-store')
  portal(@Param('token') token: string) {
    return this.operations.portal(token);
  }

  @Get(':token/activity')
  @Header('Cache-Control', 'no-store')
  activity(@Param('token') token: string) {
    return this.operations.clientActivity(token);
  }

  @Post(':token/messages')
  message(@Param('token') token: string, @Body() input: PortalMessageDto) {
    return this.operations.clientMessage(token, input.body);
  }

  @Post(':token/deliveries/:delivery/decision')
  decide(
    @Param('token') token: string,
    @Param('delivery', ParseUUIDPipe) delivery: string,
    @Body() input: PortalApprovalDto,
  ) {
    return this.operations.clientApproval(token, delivery, input.decision);
  }

  @Get(':token/documents/:document')
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async document(
    @Param('token') token: string,
    @Param('document', ParseUUIDPipe) document: string,
  ) {
    return new StreamableFile(
      await this.operations.clientDocument(token, document),
      {
        type: 'application/octet-stream',
        disposition: 'attachment; filename="project-document.pdf"',
      },
    );
  }
}
