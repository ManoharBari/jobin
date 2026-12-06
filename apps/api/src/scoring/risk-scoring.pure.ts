import type { CheckResult, ExtractedJob, Reason, RiskLevel, RiskResult } from '@jobin/shared';
import type { ScoringConfig } from './scoring-config.schema';

type GroupKey = 'content' | 'website' | 'email' | 'company' | 'recruiter';

const OVERRIDE_RULES: Array<{
  label: string;
  matches: (c: CheckResult) => boolean;
}> = [
  {
    label: 'Upfront payment or fee request detected',
    matches: (c) =>
      (c.name === 'registration-or-training-fee' || c.name === 'upi-crypto-or-giftcard-payment') &&
      (c.status === 'failed' || c.status === 'suspicious'),
  },
  {
    label: 'Contact or domain matched internal blacklist',
    matches: (c) => c.source === 'internal-list-entry' && c.status === 'failed',
  },
  {
    label: 'Known malicious or brand-impersonating domain detected',
    matches: (c) =>
      (c.name === 'url-reputation-checker' || c.name === 'domain-typosquatting-checker') &&
      c.status === 'failed',
  },
  {
    label: 'Matched previously approved community scam report',
    matches: (c) => c.name === 'scam-reports-checker' && c.status === 'failed',
  },
];

export function computeGroupSubScore(checks: CheckResult[]): number {
  const active = checks.filter(
    (c) => c.status === 'failed' || c.status === 'suspicious',
  );
  if (active.length === 0) return 0;
  const total = active.reduce((sum, c) => sum + c.riskContribution, 0);
  return Math.min(100, Math.max(0, Math.round(total)));
}

export function classifyRiskLevel(
  score: number,
  thresholds: { lowMax: number; mediumMax: number },
): RiskLevel {
  if (score <= thresholds.lowMax) return 'low';
  if (score <= thresholds.mediumMax) return 'medium';
  return 'high';
}

export function computeConfidence(job: ExtractedJob, checks: CheckResult[]): number {
  const relevantChecks = checks.filter((c) => c.status !== 'not_applicable');
  if (relevantChecks.length === 0) {
    return 0.2;
  }

  const incompleteCount = relevantChecks.filter((c) => c.status === 'incomplete').length;
  const completenessRatio = 1 - incompleteCount / relevantChecks.length;

  const keyFields = [job.company, job.email || job.phone, job.website, job.jobTitle];
  const presentFields = keyFields.filter((v) => Boolean(v && v.trim())).length;
  const fieldRatio = presentFields / keyFields.length;

  const raw = 0.7 * completenessRatio + 0.3 * fieldRatio;
  return Number(Math.min(1, Math.max(0.1, raw)).toFixed(2));
}

export function buildRecommendations(
  level: RiskLevel,
  confidence: number,
  lowConfidenceThreshold: number,
  checks: CheckResult[],
): string[] {
  const recs: string[] = [];

  if (confidence < lowConfidenceThreshold) {
    recs.push(
      'Insufficient data: several verification checks were incomplete or unavailable. Treat this assessment as preliminary and verify independently.',
    );
  }

  if (level === 'high') {
    recs.push(
      'High risk indicators detected. Do not share bank details, government IDs, or send any money before independent verification.',
    );
  } else if (level === 'medium') {
    recs.push(
      'Moderate suspicious signals detected. Independently confirm the job on the company’s official careers page before proceeding.',
    );
  } else {
    recs.push(
      confidence < lowConfidenceThreshold
        ? 'Low observed risk based on limited data — not a guarantee of safety. Continue standard verification.'
        : 'Low risk observed across available checks. Still follow standard precautions during interviews.',
    );
  }

  const names = new Set(
    checks.filter((c) => c.status === 'failed' || c.status === 'suspicious').map((c) => c.name),
  );

  if (
    names.has('registration-or-training-fee') ||
    names.has('upi-crypto-or-giftcard-payment')
  ) {
    recs.push('Never pay registration, training, kit, or security deposit fees to get hired.');
  }
  if (names.has('upfront-id-or-bank-details')) {
    recs.push('Do not share Aadhaar, PAN, passport, SSN, or bank account details prior to a verified offer.');
  }
  if (names.has('personal-email-domain') || names.has('email-domain-checker')) {
    recs.push('Verify the recruiter through an official corporate email domain or the company’s official website.');
  }
  if (names.has('off-platform-messaging-only')) {
    recs.push('Be cautious of recruiters who insist on conducting the entire hiring process over WhatsApp or Telegram.');
  }

  return Array.from(new Set(recs));
}

export function computeRiskResult(
  job: ExtractedJob,
  checks: CheckResult[],
  config: ScoringConfig,
): RiskResult {
  const groups: Record<GroupKey, CheckResult[]> = {
    content: [],
    website: [],
    email: [],
    company: [],
    recruiter: [],
  };

  for (const check of checks) {
    if (check.category === 'reports') {
      // Historical scam reports reinforce company & email risk
      groups.company.push(check);
    } else {
      groups[check.category].push(check);
    }
  }

  const subScores: Record<GroupKey, number> = {
    content: computeGroupSubScore(groups.content),
    website: computeGroupSubScore(groups.website),
    email: computeGroupSubScore(groups.email),
    company: computeGroupSubScore(groups.company),
    recruiter: computeGroupSubScore(groups.recruiter),
  };

  let score = Math.round(
    subScores.content * config.weights.content +
      subScores.website * config.weights.website +
      subScores.email * config.weights.email +
      subScores.company * config.weights.company +
      subScores.recruiter * config.weights.recruiter,
  );
  score = Math.min(100, Math.max(0, score));

  let level = classifyRiskLevel(score, config.thresholds);

  const triggeredOverrides = OVERRIDE_RULES.filter((rule) =>
    checks.some((c) => rule.matches(c)),
  );
  if (triggeredOverrides.length > 0) {
    score = Math.max(score, 75);
    level = 'high';
  }

  const confidence = computeConfidence(job, checks);

  const reasons: Reason[] = checks
    .filter((c) => c.status === 'failed' || c.status === 'suspicious')
    .sort((a, b) => b.riskContribution - a.riskContribution)
    .map((c) => ({
      checkName: c.name,
      category: c.category,
      impact: c.riskContribution,
      summary: c.evidence,
      evidence: `Source: ${c.source} (${c.status})`,
    }));

  if (triggeredOverrides.length > 0) {
    reasons.unshift({
      checkName: 'high-risk-override',
      category: 'content',
      impact: 100,
      summary: `High-risk override triggered: ${triggeredOverrides.map((o) => o.label).join('; ')}.`,
      evidence: `Scoring policy v${config.scoringVersion}`,
    });
  }

  const recommendations = buildRecommendations(
    level,
    confidence,
    config.lowConfidenceThreshold,
    checks,
  );

  return {
    score,
    level,
    confidence,
    reasons,
    recommendations,
    scoringVersion: config.scoringVersion,
  };
}
