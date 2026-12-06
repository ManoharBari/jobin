import { describe, expect, it } from 'vitest';
import type { CheckResult, ExtractedJob } from '@jobin/shared';
import { computeRiskResult } from '../src/scoring/risk-scoring.pure';
import { ScoringConfigSchema } from '../src/scoring/scoring-config.schema';
import scoringConfigJson from '../src/scoring/scoring-config.v1.json';

const config = ScoringConfigSchema.parse(scoringConfigJson);

const baseJob: ExtractedJob = {
  company: 'Acme Corp',
  recruiterName: 'Jane Doe',
  recruiterTitle: 'HR',
  email: 'jane@acme.com',
  phone: '+14155550199',
  website: 'https://acme.com',
  location: 'Remote',
  salary: '$120,000/yr',
  jobTitle: 'Backend Engineer',
  description: 'Backend Engineer at Acme Corp.',
  fieldConfidence: {},
};

const makeCheck = (
  overrides: Partial<CheckResult> & Pick<CheckResult, 'category' | 'name' | 'status'>,
): CheckResult => ({
  riskContribution: 0,
  evidence: `${overrides.name} evidence`,
  source: 'test-source',
  ...overrides,
});

describe('RiskScoring Pure Engine', () => {
  it.each<{
    name: string;
    checks: CheckResult[];
    expectedLevel: 'low' | 'medium' | 'high';
    minScore: number;
    maxScore: number;
  }>([
    {
      name: 'all checks passed -> Low Risk (0)',
      checks: [
        makeCheck({ category: 'email', name: 'email-domain-checker', status: 'passed' }),
        makeCheck({ category: 'website', name: 'ssl-certificate-checker', status: 'passed' }),
        makeCheck({ category: 'company', name: 'company-website-presence-checker', status: 'passed' }),
      ],
      expectedLevel: 'low',
      minScore: 0,
      maxScore: 33,
    },
    {
      name: 'moderate suspicious signals across content + email + website -> Medium Risk',
      checks: [
        makeCheck({
          category: 'content',
          name: 'high-urgency-or-instant-joining',
          status: 'suspicious',
          riskContribution: 60,
        }),
        makeCheck({
          category: 'email',
          name: 'personal-email-domain',
          status: 'suspicious',
          riskContribution: 60,
        }),
        makeCheck({
          category: 'website',
          name: 'domain-rdap-checker',
          status: 'suspicious',
          riskContribution: 50,
        }),
      ],
      // 60*0.3 + 60*0.2 + 50*0.2 = 18 + 12 + 10 = 40 -> Medium
      expectedLevel: 'medium',
      minScore: 34,
      maxScore: 66,
    },
    {
      name: 'high weighted signals across groups -> High Risk',
      checks: [
        makeCheck({ category: 'content', name: 'no-interview-or-guaranteed-offer', status: 'suspicious', riskContribution: 100 }),
        makeCheck({ category: 'website', name: 'domain-rdap-checker', status: 'failed', riskContribution: 90 }),
        makeCheck({ category: 'email', name: 'email-dns-auth-checker', status: 'failed', riskContribution: 80 }),
        makeCheck({ category: 'company', name: 'company-website-presence-checker', status: 'failed', riskContribution: 70 }),
      ],
      // 100*0.3 + 90*0.2 + 80*0.2 + 70*0.2 = 30 + 18 + 16 + 14 = 78 -> High
      expectedLevel: 'high',
      minScore: 67,
      maxScore: 100,
    },
  ])('$name', ({ checks, expectedLevel, minScore, maxScore }) => {
    const result = computeRiskResult(baseJob, checks, config);
    expect(result.level).toBe(expectedLevel);
    expect(result.score).toBeGreaterThanOrEqual(minScore);
    expect(result.score).toBeLessThanOrEqual(maxScore);
    expect(result.scoringVersion).toBe('1.0.0');
  });

  it.each<{
    name: string;
    overrideCheck: CheckResult;
    expectedRecSnippet: string;
  }>([
    {
      name: 'upfront registration fee forces High Risk',
      overrideCheck: makeCheck({
        category: 'content',
        name: 'registration-or-training-fee',
        status: 'failed',
        riskContribution: 45,
      }),
      expectedRecSnippet: 'Never pay registration',
    },
    {
      name: 'blacklisted contact forces High Risk',
      overrideCheck: makeCheck({
        category: 'email',
        name: 'email-domain-checker',
        status: 'failed',
        riskContribution: 60,
        source: 'internal-list-entry',
      }),
      expectedRecSnippet: 'official corporate email domain',
    },
    {
      name: 'known malicious/typosquatted domain forces High Risk',
      overrideCheck: makeCheck({
        category: 'website',
        name: 'domain-typosquatting-checker',
        status: 'failed',
        riskContribution: 55,
      }),
      expectedRecSnippet: 'High risk indicators detected',
    },
    {
      name: 'approved scam-report match forces High Risk',
      overrideCheck: makeCheck({
        category: 'reports',
        name: 'scam-reports-checker',
        status: 'failed',
        riskContribution: 40,
      }),
      expectedRecSnippet: 'High risk indicators detected',
    },
  ])('override: $name', ({ overrideCheck, expectedRecSnippet }) => {
    const result = computeRiskResult(baseJob, [overrideCheck], config);
    expect(result.level).toBe('high');
    expect(result.score).toBeGreaterThanOrEqual(75);
    expect(result.reasons[0]?.checkName).toBe('high-risk-override');
    expect(result.recommendations.some((r) => r.includes(expectedRecSnippet))).toBe(true);
  });

  it('reduces confidence on incomplete checks and attaches "Insufficient data" caveat', () => {
    const sparseJob: ExtractedJob = {
      ...baseJob,
      company: null,
      email: null,
      phone: null,
      website: null,
      jobTitle: null,
    };

    const checks: CheckResult[] = [
      makeCheck({ category: 'website', name: 'domain-rdap-checker', status: 'incomplete' }),
      makeCheck({ category: 'company', name: 'company-registry-checker', status: 'incomplete' }),
      makeCheck({ category: 'email', name: 'email-domain-checker', status: 'incomplete' }),
      makeCheck({ category: 'content', name: 'stub', status: 'passed' }),
    ];

    const result = computeRiskResult(sparseJob, checks, config);
    expect(result.confidence).toBeLessThan(0.5);
    expect(result.recommendations.some((r) => r.includes('Insufficient data'))).toBe(true);
    expect(result.recommendations.some((r) => r.includes('not a guarantee of safety'))).toBe(true);
  });
});
