import { describe, expect, it, vi } from 'vitest';
import type { ExtractedJob } from '@jobin/shared';
import { CompanyRegistryChecker } from '../src/verification/checkers/company-registry.checker';
import { DomainRdapChecker } from '../src/verification/checkers/domain-rdap.checker';
import { DomainTyposquattingChecker } from '../src/verification/checkers/domain-typosquatting.checker';
import { EmailDnsAuthChecker } from '../src/verification/checkers/email-dns-auth.checker';
import { EmailDomainChecker } from '../src/verification/checkers/email-domain.checker';
import { RecruiterPresenceChecker } from '../src/verification/checkers/recruiter-presence.checker';
import { ScamReportsChecker } from '../src/verification/checkers/scam-reports.checker';
import { UrlReputationChecker } from '../src/verification/checkers/url-reputation.checker';

const baseJob: ExtractedJob = {
  company: 'Acme Cloud Corp',
  recruiterName: 'John Smith',
  recruiterTitle: 'HR',
  email: 'hr@acmecloud.io',
  phone: '+91 9876543210',
  website: 'https://acmecloud.io',
  location: 'Bengaluru',
  salary: '18 LPA',
  jobTitle: 'Backend Engineer',
  description: 'Backend Engineer at Acme Cloud Corp.',
  fieldConfidence: {},
};

describe('Verification Checkers (Integration with Recorded Mocks)', () => {
  it('EmailDomainChecker flags disposable email and internal ListEntry blacklist', async () => {
    const prismaMock: any = {
      listEntry: {
        findFirst: vi.fn().mockResolvedValue(null),
      },
    };
    const checker = new EmailDomainChecker(prismaMock);

    const disposableRes = await checker.run({ ...baseJob, email: 'hr@mailinator.com' });
    expect(disposableRes.status).toBe('failed');

    prismaMock.listEntry.findFirst.mockResolvedValue({
      id: 'le-1',
      listType: 'blacklist',
      reason: 'Known scammer domain',
    });
    const blacklistedRes = await checker.run(baseJob);
    expect(blacklistedRes.status).toBe('failed');
    expect(blacklistedRes.evidence).toContain('Known scammer domain');
  });

  it('EmailDnsAuthChecker inspects MX, SPF, and DMARC records', async () => {
    const dnsMock = {
      resolveMx: vi.fn().mockResolvedValue([{ exchange: 'mx.acmecloud.io', priority: 10 }]),
      resolveTxt: vi
        .fn()
        .mockResolvedValueOnce([['v=spf1 include:_spf.google.com ~all']])
        .mockResolvedValueOnce([['v=DMARC1; p=reject']]),
    };

    const checker = new EmailDnsAuthChecker(dnsMock);
    const res = await checker.run(baseJob);
    expect(res.status).toBe('passed');
    expect((res.details as { hasSpf: boolean; hasDmarc: boolean }).hasSpf).toBe(true);
    expect((res.details as { hasSpf: boolean; hasDmarc: boolean }).hasDmarc).toBe(true);
  });

  it('DomainTyposquattingChecker detects edit-distance lookalikes, homographs, and shorteners', async () => {
    const checker = new DomainTyposquattingChecker();

    const typo = await checker.run({ ...baseJob, website: 'https://microsft.com/jobs' });
    expect(typo.status).toBe('failed');

    const homograph = await checker.run({ ...baseJob, website: 'https://micr0soft.com/jobs' });
    expect(homograph.status).toBe('failed');

    const shortener = await checker.run({ ...baseJob, website: 'https://bit.ly/3xFakeJob' });
    expect(shortener.status).toBe('suspicious');
  });

  it('DomainRdapChecker flags newly registered domains (< 30 days)', async () => {
    const recentDate = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString();
    const rdapMock = {
      lookupDomain: vi.fn().mockResolvedValue({
        domain: 'freshscam.io',
        registeredAt: recentDate,
        registrar: 'NameCheap',
      }),
    };

    const checker = new DomainRdapChecker(rdapMock);
    const res = await checker.run({ ...baseJob, website: 'https://freshscam.io' });
    expect(res.status).toBe('failed');
    expect(res.evidence).toContain('days ago');
  });

  it('returns incomplete with "provider not configured" when optional API keys are missing', async () => {
    const repChecker = new UrlReputationChecker();
    const repRes = await repChecker.run(baseJob);
    expect(repRes.status).toBe('incomplete');
    expect(repRes.evidence).toContain('provider not configured');

    const regChecker = new CompanyRegistryChecker();
    const regRes = await regChecker.run(baseJob);
    expect(regRes.status).toBe('incomplete');
    expect(regRes.evidence).toContain('provider not configured');

    const recChecker = new RecruiterPresenceChecker();
    const recRes = await recChecker.run(baseJob);
    expect(recRes.status).toBe('incomplete');
    expect(recRes.evidence).toContain('provider not configured');
  });

  it('ScamReportsChecker returns "previously reported" evidence on approved report match', async () => {
    const prismaMock: any = {
      scamReport: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'rep-123',
            company: 'Acme Cloud Corp',
            email: 'hr@acmecloud.io',
            domain: 'acmecloud.io',
            recruiterName: 'John Smith',
          },
        ]),
      },
    };

    const checker = new ScamReportsChecker(prismaMock);
    const res = await checker.run(baseJob);
    expect(res.status).toBe('failed');
    expect(res.evidence).toContain('Previously reported');
  });
});
