import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  AdminModerateReportDto,
  CreateListEntryDto,
  CreateRuleSetDto,
  UpdateListEntryDto,
} from '@jobin/shared';
import { Prisma } from '@prisma/client';
import { RuleSetConfigSchema } from '../analysis/rules/rule-config.schema';
import type { AuthUser } from '../auth/auth.decorators';
import { sanitizeText } from '../common/security.util';
import { PrismaService } from '../prisma/prisma.service';
import { ScoringConfigSchema } from '../scoring/scoring-config.schema';
import { AuditLogService } from './audit-log.service';

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  // --- Moderation Queue ---
  async listReports(params: { status?: string; category?: string; q?: string }) {
    const where: Prisma.ScamReportWhereInput = {};
    if (params.status && ['pending', 'approved', 'rejected'].includes(params.status)) {
      where.status = params.status as 'pending' | 'approved' | 'rejected';
    }
    if (params.category) {
      where.category = params.category;
    }
    if (params.q) {
      where.OR = [
        { company: { contains: params.q, mode: 'insensitive' } },
        { email: { contains: params.q, mode: 'insensitive' } },
        { domain: { contains: params.q, mode: 'insensitive' } },
        { description: { contains: params.q, mode: 'insensitive' } },
      ];
    }

    return this.prisma.scamReport.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async getReportDetail(id: string) {
    const report = await this.prisma.scamReport.findUnique({ where: { id } });
    if (!report) throw new NotFoundException('Report not found');

    const submission = report.submissionId
      ? await this.prisma.submission.findUnique({
          where: { id: report.submissionId },
          include: { extractedJob: true, riskResult: true, checks: true },
        })
      : null;

    return { report, submission };
  }

  async moderateReport(id: string, dto: AdminModerateReportDto, actor: AuthUser) {
    const report = await this.prisma.scamReport.findUnique({ where: { id } });
    if (!report) throw new NotFoundException('Report not found');

    const beforeState = { ...report };
    const cleanNote = dto.moderatorNote ? sanitizeText(dto.moderatorNote) : null;

    if (dto.action === 'merge') {
      if (!dto.mergeTargetId) {
        throw new BadRequestException('mergeTargetId is required when merging duplicates');
      }
      const updated = await this.prisma.scamReport.update({
        where: { id },
        data: {
          status: 'rejected',
          mergedIntoId: dto.mergeTargetId,
          moderatorNote: cleanNote || `Merged into ${dto.mergeTargetId}`,
          reviewedById: actor.id,
          reviewedAt: new Date(),
        },
      });
      await this.audit.record({
        actor,
        action: 'report.merge',
        targetType: 'ScamReport',
        targetId: id,
        beforeState,
        afterState: updated,
      });
      return { report: updated, createdBlacklistEntries: 0 };
    }

    const nextStatus = dto.action === 'approve' ? 'approved' : 'rejected';
    const updated = await this.prisma.scamReport.update({
      where: { id },
      data: {
        status: nextStatus,
        moderatorNote: cleanNote,
        reviewedById: actor.id,
        reviewedAt: new Date(),
      },
    });

    let createdBlacklistEntries = 0;
    if (nextStatus === 'approved' && dto.createBlacklist) {
      const candidates: Array<{ entityType: 'email' | 'domain' | 'phone' | 'company'; value: string }> = [];
      if (report.email) candidates.push({ entityType: 'email', value: report.email.toLowerCase() });
      if (report.domain) candidates.push({ entityType: 'domain', value: report.domain.toLowerCase() });
      if (report.phone) candidates.push({ entityType: 'phone', value: report.phone });
      if (report.company) candidates.push({ entityType: 'company', value: report.company });

      for (const c of candidates) {
        await this.prisma.listEntry.upsert({
          where: {
            listType_entityType_value: {
              listType: 'blacklist',
              entityType: c.entityType,
              value: c.value,
            },
          },
          update: {
            active: true,
            reason: cleanNote || `Approved scam report ${report.id}`,
          },
          create: {
            listType: 'blacklist',
            entityType: c.entityType,
            value: c.value,
            reason: cleanNote || `Approved scam report ${report.id}`,
            active: true,
          },
        });
        createdBlacklistEntries += 1;
      }
    }

    await this.audit.record({
      actor,
      action: `report.${dto.action}`,
      targetType: 'ScamReport',
      targetId: id,
      beforeState,
      afterState: { ...updated, createdBlacklistEntries },
    });

    return { report: updated, createdBlacklistEntries };
  }

  // --- List Entries (Blacklist / Whitelist) ---
  async listEntries(listType?: string) {
    return this.prisma.listEntry.findMany({
      where:
        listType === 'blacklist' || listType === 'whitelist'
          ? { listType }
          : undefined,
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  async createListEntry(dto: CreateListEntryDto, actor: AuthUser) {
    const value = sanitizeText(dto.value).toLowerCase();
    const reason = dto.reason ? sanitizeText(dto.reason) : null;

    const existing = await this.prisma.listEntry.findUnique({
      where: {
        listType_entityType_value: {
          listType: dto.listType,
          entityType: dto.entityType,
          value,
        },
      },
    });
    if (existing) {
      throw new ConflictException('This list entry already exists');
    }

    const created = await this.prisma.listEntry.create({
      data: {
        listType: dto.listType,
        entityType: dto.entityType,
        value,
        reason,
        active: dto.active,
      },
    });

    await this.audit.record({
      actor,
      action: 'list_entry.create',
      targetType: 'ListEntry',
      targetId: created.id,
      afterState: created,
    });

    return created;
  }

  async updateListEntry(id: string, dto: UpdateListEntryDto, actor: AuthUser) {
    const existing = await this.prisma.listEntry.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('List entry not found');

    const updated = await this.prisma.listEntry.update({
      where: { id },
      data: {
        reason: dto.reason !== undefined ? (dto.reason ? sanitizeText(dto.reason) : null) : existing.reason,
        active: dto.active !== undefined ? dto.active : existing.active,
      },
    });

    await this.audit.record({
      actor,
      action: 'list_entry.update',
      targetType: 'ListEntry',
      targetId: id,
      beforeState: existing,
      afterState: updated,
    });

    return updated;
  }

  async deleteListEntry(id: string, actor: AuthUser) {
    const existing = await this.prisma.listEntry.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('List entry not found');

    await this.prisma.listEntry.delete({ where: { id } });
    await this.audit.record({
      actor,
      action: 'list_entry.delete',
      targetType: 'ListEntry',
      targetId: id,
      beforeState: existing,
    });
    return { deleted: true };
  }

  // --- Versioned RuleSets & Scoring Weights ---
  async listRuleSets(kind?: string) {
    return this.prisma.ruleSet.findMany({
      where:
        kind === 'content_rules' || kind === 'scoring_config' ? { kind } : undefined,
      orderBy: { createdAt: 'desc' },
    });
  }

  async createRuleSet(dto: CreateRuleSetDto, actor: AuthUser) {
    if (dto.kind === 'content_rules') {
      const parsed = RuleSetConfigSchema.safeParse(dto.payload);
      if (!parsed.success) {
        throw new BadRequestException('Invalid content_rules payload schema');
      }
    } else {
      const parsed = ScoringConfigSchema.safeParse(dto.payload);
      if (!parsed.success) {
        throw new BadRequestException('Invalid scoring_config payload schema');
      }
    }

    if (dto.activate) {
      await this.prisma.ruleSet.updateMany({
        where: { kind: dto.kind, isActive: true },
        data: { isActive: false },
      });
    }

    const created = await this.prisma.ruleSet.create({
      data: {
        kind: dto.kind,
        version: sanitizeText(dto.version),
        payload: dto.payload as Prisma.InputJsonValue,
        isActive: dto.activate,
        createdById: actor.id,
      },
    });

    await this.audit.record({
      actor,
      action: 'rule_set.create',
      targetType: 'RuleSet',
      targetId: created.id,
      afterState: { kind: created.kind, version: created.version, isActive: created.isActive },
    });

    return created;
  }

  async activateRuleSet(id: string, actor: AuthUser) {
    const target = await this.prisma.ruleSet.findUnique({ where: { id } });
    if (!target) throw new NotFoundException('RuleSet version not found');

    await this.prisma.ruleSet.updateMany({
      where: { kind: target.kind, isActive: true },
      data: { isActive: false },
    });

    const updated = await this.prisma.ruleSet.update({
      where: { id },
      data: { isActive: true },
    });

    await this.audit.record({
      actor,
      action: 'rule_set.activate',
      targetType: 'RuleSet',
      targetId: id,
      beforeState: { isActive: target.isActive },
      afterState: { isActive: true, version: updated.version },
    });

    return updated;
  }

  // --- User Management ---
  async listUsers() {
    return this.prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: {
        id: true,
        email: true,
        role: true,
        suspended: true,
        createdAt: true,
        _count: { select: { submissions: true } },
      },
    });
  }

  async setUserSuspended(id: string, suspended: boolean, actor: AuthUser) {
    const existing = await this.prisma.user.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('User not found');

    const updated = await this.prisma.user.update({
      where: { id },
      data: { suspended },
      select: { id: true, email: true, role: true, suspended: true },
    });

    await this.audit.record({
      actor,
      action: suspended ? 'user.suspend' : 'user.unsuspend',
      targetType: 'User',
      targetId: id,
      beforeState: { suspended: existing.suspended },
      afterState: { suspended: updated.suspended },
    });

    return updated;
  }

  async deleteUser(id: string, actor: AuthUser) {
    const existing = await this.prisma.user.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('User not found');

    await this.prisma.submission.deleteMany({ where: { userId: id } });
    await this.prisma.user.delete({ where: { id } });

    await this.audit.record({
      actor,
      action: 'user.delete',
      targetType: 'User',
      targetId: id,
      beforeState: { email: existing.email, role: existing.role },
    });

    return { deleted: true };
  }

  // --- Monitoring Stats & Provider Health ---
  async getStats() {
    const [
      totalSubmissions,
      pendingReports,
      riskResults,
      flaggedChecks,
      recentSubmissions,
      extractedCompanies,
    ] = await Promise.all([
      this.prisma.submission.count(),
      this.prisma.scamReport.count({ where: { status: 'pending' } }),
      this.prisma.riskResult.findMany({ select: { level: true, createdAt: true } }),
      this.prisma.verificationCheck.findMany({
        where: { status: { in: ['failed', 'suspicious'] } },
        select: { name: true, category: true },
        take: 1000,
      }),
      this.prisma.submission.findMany({
        where: { createdAt: { gte: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000) } },
        select: { createdAt: true },
      }),
      this.prisma.extractedJob.findMany({
        where: {
          submission: { riskResult: { level: 'high' } },
        },
        select: { company: true, website: true },
        take: 500,
      }),
    ]);

    const riskDistribution = { low: 0, medium: 0, high: 0 };
    for (const r of riskResults) {
      riskDistribution[r.level] += 1;
    }

    const dailyMap = new Map<string, number>();
    for (const s of recentSubmissions) {
      const day = s.createdAt.toISOString().slice(0, 10);
      dailyMap.set(day, (dailyMap.get(day) ?? 0) + 1);
    }
    const detectionsOverTime = Array.from(dailyMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, count]) => ({ date, count }));

    const categoryCounts = new Map<string, number>();
    for (const c of flaggedChecks) {
      categoryCounts.set(c.name, (categoryCounts.get(c.name) ?? 0) + 1);
    }
    const topScamSignals = Array.from(categoryCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([name, count]) => ({ name, count }));

    const entityCounts = new Map<string, number>();
    for (const e of extractedCompanies) {
      const label = e.company || e.website;
      if (label) entityCounts.set(label, (entityCounts.get(label) ?? 0) + 1);
    }
    const topFlaggedEntities = Array.from(entityCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([entity, count]) => ({ entity, count }));

    return {
      totalSubmissions,
      pendingReports,
      riskDistribution,
      detectionsOverTime,
      topScamSignals,
      topFlaggedEntities,
    };
  }

  async getProviderHealth() {
    const checks = await this.prisma.verificationCheck.findMany({
      orderBy: { createdAt: 'desc' },
      take: 2000,
      select: { name: true, source: true, status: true, details: true },
    });

    const stats = new Map<
      string,
      { name: string; source: string; total: number; incomplete: number; totalLatencyMs: number }
    >();

    for (const c of checks) {
      const entry = stats.get(c.name) ?? {
        name: c.name,
        source: c.source,
        total: 0,
        incomplete: 0,
        totalLatencyMs: 0,
      };
      entry.total += 1;
      if (c.status === 'incomplete') entry.incomplete += 1;
      const lat = (c.details as { latencyMs?: number } | null)?.latencyMs;
      if (typeof lat === 'number') entry.totalLatencyMs += lat;
      stats.set(c.name, entry);
    }

    return Array.from(stats.values()).map((s) => ({
      name: s.name,
      source: s.source,
      totalRuns: s.total,
      incompleteRate: s.total > 0 ? Number((s.incomplete / s.total).toFixed(2)) : 0,
      avgLatencyMs: s.total > 0 ? Math.round(s.totalLatencyMs / s.total) : 0,
    }));
  }
}
