import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import type { CheckResult, ExtractedJob } from '@jobin/shared';
import * as crypto from 'node:crypto';
import type { IVerificationRunner } from '../../pipeline/pipeline.interfaces';
import { CACHE_STORE, ICacheStore } from './cache.store';
import type { VerificationChecker } from './checker-metadata';
import { CircuitBreakerRegistry } from './circuit-breaker';

export const VERIFICATION_CHECKERS = Symbol('VERIFICATION_CHECKERS');

@Injectable()
export class VerificationOrchestratorService implements IVerificationRunner {
  private readonly logger = new Logger(VerificationOrchestratorService.name);
  private readonly defaultTimeoutMs = Number(process.env.VERIFICATION_CHECK_TIMEOUT_MS || 8000);

  constructor(
    @Inject(VERIFICATION_CHECKERS)
    private readonly checkers: VerificationChecker[],
    private readonly circuitBreaker: CircuitBreakerRegistry,
    @Optional()
    @Inject(CACHE_STORE)
    private readonly cache?: ICacheStore,
  ) {}

  async verify(job: ExtractedJob): Promise<CheckResult[]> {
    const results = await Promise.all(
      this.checkers.map((checker) => this.executeChecker(checker, job)),
    );
    return results;
  }

  private async executeChecker(
    checker: VerificationChecker,
    job: ExtractedJob,
  ): Promise<CheckResult> {
    const startMs = Date.now();
    const rawEvidenceRef = `ev_${checker.name}_${crypto.randomUUID().slice(0, 8)}`;

    // 1. Cache lookup if supported
    const cacheKey = checker.getCacheKey?.(job) ?? null;
    if (cacheKey && this.cache && checker.cacheTtlMs) {
      const fullKey = `chk:${checker.name}:${cacheKey}`;
      const cached = await this.cache.get<CheckResult>(fullKey);
      if (cached) {
        return {
          ...cached,
          details: {
            ...(cached.details ?? {}),
            cached: true,
            latencyMs: Date.now() - startMs,
            rawEvidenceRef,
          },
        };
      }
    }

    // 2. Circuit breaker check
    if (!this.circuitBreaker.canExecute(checker.name)) {
      return {
        category: checker.category,
        name: checker.name,
        status: 'incomplete',
        riskContribution: 0,
        evidence: 'Provider temporarily paused due to repeated failures (circuit open).',
        source: checker.name,
        details: {
          circuitOpen: true,
          latencyMs: Date.now() - startMs,
          rawEvidenceRef,
        },
      };
    }

    // 3. Execute with retry + per-check timeout (never throws)
    const maxAttempts = (checker.retryCount ?? 1) + 1;
    let lastError = 'Unknown error';

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        const result = await this.runWithTimeout(checker.run(job), this.defaultTimeoutMs);
        const latencyMs = Date.now() - startMs;

        if (result.status !== 'incomplete') {
          this.circuitBreaker.recordSuccess(checker.name);
        }

        const enriched: CheckResult = {
          ...result,
          details: {
            ...(result.details ?? {}),
            latencyMs,
            rawEvidenceRef,
          },
        };

        if (
          cacheKey &&
          this.cache &&
          checker.cacheTtlMs &&
          result.status !== 'incomplete'
        ) {
          await this.cache.set(`chk:${checker.name}:${cacheKey}`, enriched, checker.cacheTtlMs);
        }

        return enriched;
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
        if (attempt < maxAttempts) {
          const backoffMs = Math.min(250 * 2 ** (attempt - 1), 1500);
          await new Promise((r) => setTimeout(r, backoffMs));
        }
      }
    }

    this.circuitBreaker.recordFailure(checker.name);
    this.logger.warn(`Checker ${checker.name} failed after retries: ${lastError}`);

    return {
      category: checker.category,
      name: checker.name,
      status: 'incomplete',
      riskContribution: 0,
      evidence: `Verification check incomplete: ${lastError}`,
      source: checker.name,
      details: {
        error: lastError,
        latencyMs: Date.now() - startMs,
        rawEvidenceRef,
      },
    };
  }

  private runWithTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`Check timed out after ${timeoutMs}ms`));
      }, timeoutMs);

      promise
        .then((val) => {
          clearTimeout(timer);
          resolve(val);
        })
        .catch((err) => {
          clearTimeout(timer);
          reject(err);
        });
    });
  }
}
