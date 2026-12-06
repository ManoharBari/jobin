import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthUser } from '../auth/auth.decorators';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AuditLogService {
  constructor(private readonly prisma: PrismaService) {}

  async record(params: {
    actor: AuthUser;
    action: string;
    targetType: string;
    targetId: string;
    beforeState?: unknown;
    afterState?: unknown;
  }): Promise<void> {
    await this.prisma.auditLog.create({
      data: {
        actorId: params.actor.id,
        actorEmail: params.actor.email,
        action: params.action,
        targetType: params.targetType,
        targetId: params.targetId,
        beforeState: params.beforeState
          ? (params.beforeState as Prisma.InputJsonValue)
          : Prisma.JsonNull,
        afterState: params.afterState
          ? (params.afterState as Prisma.InputJsonValue)
          : Prisma.JsonNull,
      },
    });
  }

  async list(limit = 100) {
    return this.prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: Math.min(limit, 200),
    });
  }
}
