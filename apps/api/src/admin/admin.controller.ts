import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  type AdminModerateReportDto,
  AdminModerateReportSchema,
  type CreateListEntryDto,
  CreateListEntrySchema,
  type CreateRuleSetDto,
  CreateRuleSetSchema,
  type UpdateListEntryDto,
  UpdateListEntrySchema,
} from '@jobin/shared';
import { AuthUser, CurrentUser, Roles } from '../auth/auth.decorators';
import { JwtAuthGuard, RolesGuard } from '../auth/auth.guards';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { AdminService } from './admin.service';
import { AuditLogService } from './audit-log.service';

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class AdminController {
  constructor(
    private readonly adminService: AdminService,
    private readonly auditLogService: AuditLogService,
  ) {}

  @Get('stats')
  getStats() {
    return this.adminService.getStats();
  }

  @Get('provider-health')
  getProviderHealth() {
    return this.adminService.getProviderHealth();
  }

  @Get('audit-logs')
  getAuditLogs(@Query('limit') limit?: string) {
    return this.auditLogService.list(limit ? Number(limit) : 100);
  }

  @Get('reports')
  listReports(
    @Query('status') status?: string,
    @Query('category') category?: string,
    @Query('q') q?: string,
  ) {
    return this.adminService.listReports({ status, category, q });
  }

  @Get('reports/:id')
  getReport(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.adminService.getReportDetail(id);
  }

  @Post('reports/:id/moderate')
  moderateReport(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(AdminModerateReportSchema)) dto: AdminModerateReportDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.adminService.moderateReport(id, dto, actor);
  }

  @Get('lists')
  listEntries(@Query('listType') listType?: string) {
    return this.adminService.listEntries(listType);
  }

  @Post('lists')
  createListEntry(
    @Body(new ZodValidationPipe(CreateListEntrySchema)) dto: CreateListEntryDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.adminService.createListEntry(dto, actor);
  }

  @Patch('lists/:id')
  updateListEntry(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(UpdateListEntrySchema)) dto: UpdateListEntryDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.adminService.updateListEntry(id, dto, actor);
  }

  @Delete('lists/:id')
  deleteListEntry(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.adminService.deleteListEntry(id, actor);
  }

  @Get('rules')
  listRuleSets(@Query('kind') kind?: string) {
    return this.adminService.listRuleSets(kind);
  }

  @Post('rules')
  createRuleSet(
    @Body(new ZodValidationPipe(CreateRuleSetSchema)) dto: CreateRuleSetDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.adminService.createRuleSet(dto, actor);
  }

  @Post('rules/:id/activate')
  activateRuleSet(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.adminService.activateRuleSet(id, actor);
  }

  @Get('users')
  listUsers() {
    return this.adminService.listUsers();
  }

  @Patch('users/:id/suspend')
  suspendUser(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body('suspended') suspended: boolean,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.adminService.setUserSuspended(id, Boolean(suspended), actor);
  }

  @Delete('users/:id')
  deleteUser(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.adminService.deleteUser(id, actor);
  }
}
