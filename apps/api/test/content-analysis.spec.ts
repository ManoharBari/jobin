import { describe, expect, it } from 'vitest';
import { ContentAnalysisService, type MatchedSpan } from '../src/analysis/content-analysis.service';
import { loadDefaultRuleSet, loadSalaryBenchmarks } from '../src/analysis/rule-loader';
import { JobExtractionService } from '../src/extraction/job-extraction.service';
import fixtures from './fixtures/job-postings.json';

interface FixturePosting {
  id: string;
  label: 'legit' | 'scam';
  text: string;
}

describe('ContentAnalysisService & Rule Engine', () => {
  const extractor = new JobExtractionService();
  const analyser = new ContentAnalysisService();

  it('loads and validates versioned rule set and salary benchmarks', () => {
    const rules = loadDefaultRuleSet();
    const benchmarks = loadSalaryBenchmarks();
    expect(rules.version).toBe('1.0.0');
    expect(rules.supportedLanguages).toContain('en');
    expect(rules.rules.length).toBeGreaterThanOrEqual(6);
    expect(benchmarks.benchmarks.length).toBeGreaterThanOrEqual(4);
  });

  it('acceptance: flags "pay Rs 2000 registration fee" + Gmail recruiter with exact spans and evidence', async () => {
    const text =
      'Urgent Hiring! Work from home Data Entry Executive. You must pay Rs 2000 registration fee to confirm your slot. Contact HR at priya.hr99@gmail.com.';

    const extracted = await extractor.extract({
      normalizedText: text,
      finalUrl: null,
      pageTitle: null,
      fetchedHtml: null,
      ingestNotice: null,
    });
    const checks = await analyser.analyse(extracted);

    expect(extracted.email).toBe('priya.hr99@gmail.com');

    const feeCheck = checks.find((c) => c.name === 'registration-or-training-fee');
    expect(feeCheck).toBeDefined();
    expect(feeCheck!.status).toBe('failed');
    const feeSpans = (feeCheck!.details as { matchedSpans: MatchedSpan[] }).matchedSpans;
    expect(feeSpans.length).toBeGreaterThan(0);
    expect(text.slice(feeSpans[0]!.start, feeSpans[0]!.end)).toBe(feeSpans[0]!.text);

    const emailCheck = checks.find((c) => c.name === 'personal-email-domain');
    expect(emailCheck).toBeDefined();
    expect(emailCheck!.status).toBe('suspicious');
    const emailSpans = (emailCheck!.details as { matchedSpans: MatchedSpan[] }).matchedSpans;
    expect(emailSpans[0]!.text).toBe('priya.hr99@gmail.com');
  });

  it('evaluates all 32 labelled fixtures with high detection rate and zero false positives on legit jobs', async () => {
    const typedFixtures = fixtures as FixturePosting[];
    expect(typedFixtures.length).toBeGreaterThanOrEqual(30);

    const legitPostings = typedFixtures.filter((f) => f.label === 'legit');
    const scamPostings = typedFixtures.filter((f) => f.label === 'scam');

    for (const posting of legitPostings) {
      const extracted = await extractor.extract({
        normalizedText: posting.text,
        finalUrl: null,
        pageTitle: null,
        fetchedHtml: null,
        ingestNotice: null,
      });
      const checks = await analyser.analyse(extracted);
      const totalRisk = checks.reduce((sum, c) => sum + c.riskContribution, 0);
      expect(totalRisk, `Expected legit posting ${posting.id} to have low risk`).toBeLessThanOrEqual(20);
    }

    for (const posting of scamPostings) {
      const extracted = await extractor.extract({
        normalizedText: posting.text,
        finalUrl: null,
        pageTitle: null,
        fetchedHtml: null,
        ingestNotice: null,
      });
      const checks = await analyser.analyse(extracted);
      const totalRisk = checks.reduce((sum, c) => sum + c.riskContribution, 0);
      expect(checks.length, `Expected scam posting ${posting.id} to trigger checks`).toBeGreaterThan(0);
      expect(totalRisk, `Expected scam posting ${posting.id} to have elevated risk`).toBeGreaterThanOrEqual(34);

      // Verify every matched span accurately slices the description
      for (const check of checks) {
        const spans = (check.details as { matchedSpans?: MatchedSpan[] } | undefined)?.matchedSpans ?? [];
        for (const span of spans) {
          expect(posting.text.slice(span.start, span.end)).toBe(span.text);
        }
      }
    }
  });
});
