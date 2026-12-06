import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { AuditLogService } from './audit-log.service';

@Module({
  controllers: [AdminController],
  providers: [AuditLogService, AdminService],
  exports: [AuditLogService, AdminService],
})
export class AdminModule {}
