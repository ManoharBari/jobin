import { describe, expect, it, vi } from 'vitest';
import type { ExtractedJob } from '@jobin/shared';
import { InMemoryTtlCacheStore } from '../src/verification/framework/cache.store';
import type { VerificationChecker } from '../src/verification/framework/checker-metadata';
import { CircuitBreakerRegistry } from '../src/verification/framework/circuit-breaker';
import { VerificationOrchestratorService } from '../src/verification/framework/verification-orchestrator.service';

const sampleJob: ExtractedJob = {
  company: 'Acme Cloud Corp',
  recruiterName: 'Jane Doe',
  recruiterTitle: 'Technical Recruiter',
  email: 'jane@acmecloud.io',
  phone: '+1 415 555 0199',
  website: 'https://acmecloud.io',
  location: 'Remote',
  salary: '$140,000/yr',
  jobTitle: 'Senior Backend Engineer',
  description: 'Senior Backend Engineer at Acme Cloud Corp.',
  fieldConfidence: { company: 0.9, email: 0.9 },
};

describe('VerificationOrchestratorService', () => {
  it('runs checkers in parallel under 10s and isolates a failing provider as incomplete', async () => {
    const healthyChecker: VerificationChecker = {
      name: 'healthy-check',
      category: 'email',
      cacheTtlMs: 60_000,
      getCacheKey: (j) => j.email,
      run: async () => ({
        category: 'email',
        name: 'healthy-check',
        status: 'passed',
        riskContribution: 0,
        evidence: 'Corporate email verified.',
        source: 'mock-healthy',
      }),
    };

    const failingChecker: VerificationChecker = {
      name: 'failing-provider-check',
      category: 'website',
      retryCount: 1,
      run: async () => {
        throw new Error('ECONNREFUSED upstream provider down');
      },
    };

    const orchestrator = new VerificationOrchestratorService(
      [healthyChecker, failingChecker],
      new CircuitBreakerRegistry(),
      new InMemoryTtlCacheStore(),
    );

    const start = Date.now();
    const results = await orchestrator.verify(sampleJob);
    const elapsedMs = Date.now() - start;

    expect(elapsedMs).toBeLessThan(10_000);
    expect(results).toHaveLength(2);

    const ok = results.find((r) => r.name === 'healthy-check');
    expect(ok?.status).toBe('passed');
    expect(typeof (ok?.details as Record<string, unknown>)?.latencyMs).toBe('number');
    expect((ok?.details as Record<string, unknown>)?.rawEvidenceRef).toBeTruthy();

    const failed = results.find((r) => r.name === 'failing-provider-check');
    expect(failed?.status).toBe('incomplete');
    expect(failed?.evidence).toContain('ECONNREFUSED');
  });

  it('caches repeated lookups and opens circuit breaker after repeated failures', async () => {
    const spy = vi.fn().mockResolvedValue({
      category: 'company',
      name: 'cached-check',
      status: 'passed',
      riskContribution: 0,
      evidence: 'Cached lookup ok',
      source: 'mock-registry',
    });

    const cachedChecker: VerificationChecker = {
      name: 'cached-check',
      category: 'company',
      cacheTtlMs: 60_000,
      getCacheKey: (j) => j.company,
      run: spy,
    };

    const flakyChecker: VerificationChecker = {
      name: 'flaky-check',
      category: 'website',
      retryCount: 0,
      run: async () => {
        throw new Error('timeout');
      },
    };

    const orchestrator = new VerificationOrchestratorService(
      [cachedChecker, flakyChecker],
      new CircuitBreakerRegistry(),
      new InMemoryTtlCacheStore(),
    );

    // 3 runs to trip breaker (threshold = 3)
    await orchestrator.verify(sampleJob);
    await orchestrator.verify(sampleJob);
    await orchestrator.verify(sampleJob);
    const fourth = await orchestrator.verify(sampleJob);

    expect(spy).toHaveBeenCalledTimes(1); // served from cache on runs 2-4
    const flakyRes = fourth.find((r) => r.name === 'flaky-check');
    expect(flakyRes?.status).toBe('incomplete');
    expect((flakyRes?.details as Record<string, unknown>)?.circuitOpen).toBe(true);
  });
});
