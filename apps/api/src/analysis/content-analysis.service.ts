import { Inject, Injectable, Optional } from '@nestjs/common';
import type { CheckResult, ExtractedJob } from '@jobin/shared';
import type { IContentAnalyser } from '../pipeline/pipeline.interfaces';
import {
  ILlmContentClassifier,
  LLM_CONTENT_CLASSIFIER,
} from './llm-classifier.interface';
import { loadDefaultRuleSet, loadSalaryBenchmarks } from './rule-loader';
import type {
  RuleDefinition,
  RuleSetConfig,
  SalaryBenchmarkConfig,
  SupportedLanguage,
} from './rules/rule-config.schema';

export interface MatchedSpan {
  ruleId: string;
  text: string;
  start: number;
  end: number;
}

@Injectable()
export class ContentAnalysisService implements IContentAnalyser {
  private readonly ruleSet: RuleSetConfig;
  private readonly salaryBenchmarks: SalaryBenchmarkConfig;

  constructor(
    @Optional()
    @Inject(LLM_CONTENT_CLASSIFIER)
    private readonly llmClassifier?: ILlmContentClassifier,
  ) {
    this.ruleSet = loadDefaultRuleSet();
    this.salaryBenchmarks = loadSalaryBenchmarks();
  }

  getRuleSetVersion(): string {
    return this.ruleSet.version;
  }

  async analyse(job: ExtractedJob, language: SupportedLanguage = 'en'): Promise<CheckResult[]> {
    const results: CheckResult[] = [];
    const text = job.description || '';

    // 1. Versioned regex rules (payment requests, fake-offer patterns, off-platform pressure)
    for (const rule of this.ruleSet.rules) {
      if (!rule.enabled) continue;
      const check = this.evaluateRegexRule(rule, text, language);
      if (check) {
        results.push(check);
      }
    }

    // 2. Personal email domain check
    const emailCheck = this.evaluatePersonalEmail(job);
    if (emailCheck) {
      results.push(emailCheck);
    }

    // 3. Unrealistic salary benchmark check
    const salaryCheck = this.evaluateSalaryBenchmark(job);
    if (salaryCheck) {
      results.push(salaryCheck);
    }

    // 4. Low-quality signals (excessive caps/emojis, missing company details, anomalies)
    const qualityCheck = this.evaluateLowQualitySignals(job);
    if (qualityCheck) {
      results.push(qualityCheck);
    }

    // 5. Optional ML/LLM classifier (add-on only, never the sole signal)
    if (this.llmClassifier?.isEnabled()) {
      try {
        const llmResult = await this.llmClassifier.classify(job);
        if (llmResult && llmResult.scamLikelihood >= 0.6) {
          results.push({
            category: 'content',
            name: 'llm-content-classifier',
            status: 'suspicious',
            riskContribution: Math.round(llmResult.scamLikelihood * 20),
            evidence: llmResult.reasons.join('; ') || 'Elevated risk patterns detected by advisory classifier.',
            source: this.llmClassifier.name,
            details: {
              scamLikelihood: llmResult.scamLikelihood,
              reasons: llmResult.reasons,
            },
          });
        }
      } catch {
        results.push({
          category: 'content',
          name: 'llm-content-classifier',
          status: 'incomplete',
          riskContribution: 0,
          evidence: 'Advisory classifier timed out or was unavailable.',
          source: this.llmClassifier.name,
        });
      }
    }

    return results;
  }

  private evaluateRegexRule(
    rule: RuleDefinition,
    text: string,
    language: SupportedLanguage,
  ): CheckResult | null {
    const patterns = rule.patternsByLang[language] ?? rule.patternsByLang.en ?? [];
    const matchedSpans: MatchedSpan[] = [];

    for (const entry of patterns) {
      const flags = entry.flags.includes('g') ? entry.flags : `${entry.flags}g`;
      const regex = new RegExp(entry.pattern, flags);
      let match: RegExpExecArray | null;
      while ((match = regex.exec(text)) !== null) {
        if (match[0].length === 0) {
          regex.lastIndex += 1;
          continue;
        }
        matchedSpans.push({
          ruleId: rule.id,
          text: match[0],
          start: match.index,
          end: match.index + match[0].length,
        });
        if (matchedSpans.length >= 10) break;
      }
    }

    if (matchedSpans.length === 0) {
      return null;
    }

    const first = matchedSpans[0]!;
    return {
      category: 'content',
      name: rule.name,
      status: rule.statusOnMatch,
      riskContribution: rule.severityWeight,
      evidence: `${rule.description} Matched: "${first.text}"`,
      source: `rules-engine:v${this.ruleSet.version}`,
      details: {
        ruleId: rule.id,
        group: rule.group,
        language,
        matchedSpans,
      },
    };
  }

  private evaluatePersonalEmail(job: ExtractedJob): CheckResult | null {
    if (!job.email) return null;
    const domain = job.email.split('@')[1]?.toLowerCase().trim();
    if (!domain) return null;

    if (!this.ruleSet.personalEmailDomains.includes(domain)) {
      return null;
    }

    const idx = job.description.toLowerCase().indexOf(job.email.toLowerCase());
    const matchedSpans: MatchedSpan[] =
      idx >= 0
        ? [
            {
              ruleId: 'off_platform_personal_email',
              text: job.description.slice(idx, idx + job.email.length),
              start: idx,
              end: idx + job.email.length,
            },
          ]
        : [];

    return {
      category: 'content',
      name: 'personal-email-domain',
      status: 'suspicious',
      riskContribution: 22,
      evidence: `Recruiter/contact uses a free personal email domain (${domain}) instead of an official company domain.`,
      source: `rules-engine:v${this.ruleSet.version}`,
      details: {
        ruleId: 'off_platform_personal_email',
        domain,
        matchedSpans,
      },
    };
  }

  private evaluateSalaryBenchmark(job: ExtractedJob): CheckResult | null {
    const salaryStr = job.salary;
    if (!salaryStr) return null;

    const roleContext = `${job.jobTitle ?? ''} ${job.description.slice(0, 300)}`.toLowerCase();
    const matchedBenchmark = this.salaryBenchmarks.benchmarks.find((b) =>
      b.roleKeywords.some((kw) => roleContext.includes(kw)),
    );

    const maxInrLpa =
      matchedBenchmark?.maxReasonableInrLpa ?? this.salaryBenchmarks.defaultMaxInrLpa;
    const maxInrMonthly =
      matchedBenchmark?.maxReasonableInrMonthly ?? this.salaryBenchmarks.defaultMaxInrMonthly;
    const maxUsdAnnual =
      matchedBenchmark?.maxReasonableUsdAnnual ?? this.salaryBenchmarks.defaultMaxUsdAnnual;
    const maxUsdHourly =
      matchedBenchmark?.maxReasonableUsdHourly ?? this.salaryBenchmarks.defaultMaxUsdHourly;

    let outlierReason: string | null = null;
    const lowerSalary = salaryStr.toLowerCase();

    // Parse numbers from salary string
    const nums = Array.from(salaryStr.matchAll(/\d[\d,]*(?:\.\d+)?/g))
      .map((m) => Number(m[0].replace(/,/g, '')))
      .filter((n) => !Number.isNaN(n) && n > 0);
    const maxNum = nums.length > 0 ? Math.max(...nums) : 0;

    if (maxNum > 0) {
      if (/lpa|lakhs?\s*(?:per\s*annum|p\.?a\.?|ctc)?/i.test(lowerSalary)) {
        if (maxNum > maxInrLpa) {
          outlierReason = `Advertised ${salaryStr} exceeds typical benchmark (${maxInrLpa} LPA) for this role/level.`;
        }
      } else if (/(?:₹|inr|rs\.?)/i.test(lowerSalary)) {
        if (/day|daily/i.test(lowerSalary) && maxNum * 22 > maxInrMonthly) {
          outlierReason = `Advertised daily rate (${salaryStr}) implies > ₹${maxInrMonthly.toLocaleString()}/month.`;
        } else if (/month|mo|p\.?m\.?/i.test(lowerSalary) && maxNum > maxInrMonthly) {
          outlierReason = `Advertised monthly pay (${salaryStr}) exceeds benchmark (₹${maxInrMonthly.toLocaleString()}/mo).`;
        }
      } else if (/\$|usd/i.test(lowerSalary)) {
        const normalized = /k\b/i.test(lowerSalary) && maxNum < 1000 ? maxNum * 1000 : maxNum;
        if (/hr|hour/i.test(lowerSalary) && normalized > maxUsdHourly) {
          outlierReason = `Advertised hourly rate (${salaryStr}) exceeds benchmark ($${maxUsdHourly}/hr) for this role.`;
        } else if (/day|daily/i.test(lowerSalary) && normalized * 20 * 12 > maxUsdAnnual) {
          outlierReason = `Advertised daily rate (${salaryStr}) implies > $${maxUsdAnnual.toLocaleString()}/yr.`;
        } else if (
          (/year|yr|annum|annually/i.test(lowerSalary) || normalized >= 10000) &&
          normalized > maxUsdAnnual
        ) {
          outlierReason = `Advertised compensation (${salaryStr}) exceeds benchmark ($${maxUsdAnnual.toLocaleString()}/yr).`;
        }
      }
    }

    if (!outlierReason) return null;

    const idx = job.description.indexOf(salaryStr);
    const matchedSpans: MatchedSpan[] =
      idx >= 0
        ? [
            {
              ruleId: 'unrealistic_salary',
              text: salaryStr,
              start: idx,
              end: idx + salaryStr.length,
            },
          ]
        : [];

    return {
      category: 'content',
      name: 'unrealistic-salary-benchmark',
      status: 'suspicious',
      riskContribution: 25,
      evidence: outlierReason,
      source: `salary-benchmark:v${this.salaryBenchmarks.version}`,
      details: {
        ruleId: 'unrealistic_salary',
        salary: salaryStr,
        matchedSpans,
      },
    };
  }

  private evaluateLowQualitySignals(job: ExtractedJob): CheckResult | null {
    const text = job.description || '';
    const signals: string[] = [];
    const matchedSpans: MatchedSpan[] = [];

    if (!job.company && !job.website) {
      signals.push('Missing company name and official website');
    }

    const letters = text.replace(/[^a-zA-Z]/g, '');
    if (letters.length >= 60) {
      const upperCount = (letters.match(/[A-Z]/g) ?? []).length;
      if (upperCount / letters.length >= 0.35) {
        signals.push('Excessive ALL-CAPS formatting');
      }
    }

    const emojiMatches = Array.from(text.matchAll(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu));
    if (emojiMatches.length >= 4) {
      signals.push(`Excessive promotional emojis (${emojiMatches.length})`);
    }

    const punctMatch = text.match(/!{3,}|\${3,}/);
    if (punctMatch && punctMatch.index !== undefined) {
      signals.push('Spam-like punctuation anomalies');
      matchedSpans.push({
        ruleId: 'low_quality_signals',
        text: punctMatch[0],
        start: punctMatch.index,
        end: punctMatch.index + punctMatch[0].length,
      });
    }

    // Require at least 2 quality anomalies to avoid false positives on short legit posts
    if (signals.length < 2) {
      return null;
    }

    return {
      category: 'content',
      name: 'low-quality-signals',
      status: 'suspicious',
      riskContribution: 15,
      evidence: `Multiple low-quality posting signals: ${signals.join('; ')}.`,
      source: `rules-engine:v${this.ruleSet.version}`,
      details: {
        ruleId: 'low_quality_signals',
        signals,
        matchedSpans,
      },
    };
  }
}
