import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';
import type { ExtractedJob } from '@jobin/shared';
import { AdminService } from '../src/admin/admin.service';
import { AuditLogService } from '../src/admin/audit-log.service';
import { RolesGuard } from '../src/auth/auth.guards';
import { ReportsService } from '../src/reports/reports.service';
import { computeRiskResult } from '../src/scoring/risk-scoring.pure';
import { ScoringConfigSchema } from '../src/scoring/scoring-config.schema';
import scoringConfigJson from '../src/scoring/scoring-config.v1.json';
import { ScamReportsChecker } from '../src/verification/checkers/scam-reports.checker';

describe('Module 5: Permissions, Audit, Moderation & Acceptance Flow', () => {
  it('RolesGuard blocks non-admin users and allows admin users', () => {
    const reflector = {
      getAllAndOverride: vi.fn().mockReturnValue(['admin']),
    } as unknown as Reflector;
    const guard = new RolesGuard(reflector);

    const makeCtx = (role: 'user' | 'admin') =>
      ({
        getHandler: () => ({}),
        getClass: () => ({}),
        switchToHttp: () => ({
          getRequest: () => ({ user: { id: 'u1', email: 'u@test.com', role } }),
        }),
      }) as unknown as ExecutionContext;

    expect(() => guard.canActivate(makeCtx('user'))).toThrow(ForbiddenException);
    expect(guard.canActivate(makeCtx('admin'))).toBe(true);
  });

  it('acceptance: pending report -> admin approval -> blacklist + audit -> new submission forced High Risk', async () => {
    const storedReports: any[] = [];
    const storedListEntries: any[] = [];
    const storedAuditLogs: any[] = [];

    const prismaMock: any = {
      submission: { findUnique: vi.fn().mockResolvedValue(null) },
      scamReport: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockImplementation(async ({ data }) => {
          const row = {
            id: 'rep-001',
            ...data,
            createdAt: new Date(),
            updatedAt: new Date(),
          };
          storedReports.push(row);
          return row;
        }),
        findUnique: vi.fn().mockImplementation(async ({ where }) =>
          storedReports.find((r) => r.id === where.id) ?? null,
        ),
        update: vi.fn().mockImplementation(async ({ where, data }) => {
          const idx = storedReports.findIndex((r) => r.id === where.id);
          storedReports[idx] = { ...storedReports[idx], ...data };
          return storedReports[idx];
        }),
        findMany: vi.fn().mockImplementation(async ({ where }) => {
          if (where.status === 'approved') {
            return storedReports.filter((r) => r.status === 'approved');
          }
          return storedReports;
        }),
      },
      listEntry: {
        upsert: vi.fn().mockImplementation(async ({ create }) => {
          storedListEntries.push(create);
          return create;
        }),
      },
      auditLog: {
        create: vi.fn().mockImplementation(async ({ data }) => {
          storedAuditLogs.push(data);
          return data;
        }),
      },
    };

    const supabaseMock: any = { uploadFile: vi.fn() };
    const fileParserMock: any = { validateFile: vi.fn() };

    const reportsService = new ReportsService(prismaMock, supabaseMock, fileParserMock);
    const auditService = new AuditLogService(prismaMock);
    const adminService = new AdminService(prismaMock, auditService);

    // 1. User submits report with XSS attempt
    const created = await reportsService.createReport({
      user: { id: 'user-1', email: 'reporter@example.com', role: 'user' },
      body: {
        category: 'upfront_fee',
        email: 'scammer@badjobs.example',
        description: '<script>alert(1)</script>Asked for Rs 2000 registration fee.',
      },
    });
    expect(created.status).toBe('pending');
    expect(storedReports[0].description).not.toContain('<script>');

    // 2. Admin approves report with createBlacklist: true
    const moderated = await adminService.moderateReport(
      created.id,
      { action: 'approve', moderatorNote: 'Confirmed fee scam', createBlacklist: true },
      { id: 'admin-1', email: 'admin@jobin.local', role: 'admin' },
    );

    expect(moderated.report.status).toBe('approved');
    expect(moderated.createdBlacklistEntries).toBeGreaterThanOrEqual(1);
    expect(storedListEntries.some((e) => e.value === 'scammer@badjobs.example')).toBe(true);
    expect(storedAuditLogs).toHaveLength(1);
    expect(storedAuditLogs[0].action).toBe('report.approve');

    // 3. New submission containing that email is flagged "Previously reported" and forced High Risk
    const checker = new ScamReportsChecker(prismaMock);
    const job: ExtractedJob = {
      company: null,
      recruiterName: null,
      recruiterTitle: null,
      email: 'scammer@badjobs.example',
      phone: null,
      website: null,
      location: null,
      salary: null,
      jobTitle: 'Data Entry',
      description: 'Contact scammer@badjobs.example',
      fieldConfidence: {},
    };
    const reportCheck = await checker.run(job);
    expect(reportCheck.status).toBe('failed');
    expect(reportCheck.evidence).toContain('Previously reported');

    const scoringConfig = ScoringConfigSchema.parse(scoringConfigJson);
    const risk = computeRiskResult(job, [reportCheck], scoringConfig);
    expect(risk.level).toBe('high');
    expect(risk.score).toBeGreaterThanOrEqual(75);
  });
});
