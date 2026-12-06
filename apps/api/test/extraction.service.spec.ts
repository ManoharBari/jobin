import { describe, expect, it, vi } from 'vitest';
import { JobExtractionService } from '../src/extraction/job-extraction.service';
import type { ILlmExtractorProvider } from '../src/extraction/llm-extractor.interface';

describe('JobExtractionService', () => {
  it('extracts structured fields from JSON-LD JobPosting and OpenGraph HTML', async () => {
    const html = `
      <html>
        <head>
          <title>Senior Backend Engineer | Acme Cloud</title>
          <meta property="og:site_name" content="Acme Cloud" />
          <script type="application/ld+json">
            {
              "@context": "https://schema.org/",
              "@type": "JobPosting",
              "title": "Senior Backend Engineer",
              "hiringOrganization": {
                "@type": "Organization",
                "name": "Acme Cloud Corp",
                "sameAs": "https://acmecloud.io"
              },
              "jobLocation": {
                "@type": "Place",
                "address": {
                  "@type": "PostalAddress",
                  "addressLocality": "Bengaluru",
                  "addressCountry": "IN"
                }
              },
              "baseSalary": {
                "@type": "MonetaryAmount",
                "currency": "INR",
                "value": { "minValue": 2400000, "maxValue": 3200000, "unitText": "YEAR" }
              }
            }
          </script>
        </head>
        <body><h1>Senior Backend Engineer</h1></body>
      </html>
    `;

    const service = new JobExtractionService();
    const result = await service.extract({
      normalizedText: 'Senior Backend Engineer at Acme Cloud Corp. Contact careers@acmecloud.io',
      finalUrl: 'https://acmecloud.io/jobs/123',
      pageTitle: 'Senior Backend Engineer | Acme Cloud',
      fetchedHtml: html,
      ingestNotice: null,
    });

    expect(result.company).toBe('Acme Cloud Corp');
    expect(result.jobTitle).toBe('Senior Backend Engineer');
    expect(result.location).toBe('Bengaluru, IN');
    expect(result.website).toBe('https://acmecloud.io');
    expect(result.email).toBe('careers@acmecloud.io');
    expect(result.fieldConfidence.company).toBeGreaterThanOrEqual(0.9);
    expect(result.recruiterName).toBeNull();
    expect(result.fieldConfidence.recruiterName).toBe(0);
  });

  it('extracts INR LPA, USD, phone, email, and labeled fields via heuristics and regex', async () => {
    const text = `
      Company: FinLedger India
      Role: Backend Developer
      Location: Mumbai
      CTC: 12 - 16 LPA
      Contact: hr@finledger.in or +91 9876543210
    `;

    const service = new JobExtractionService();
    const result = await service.extract({
      normalizedText: text,
      finalUrl: null,
      pageTitle: null,
      fetchedHtml: null,
      ingestNotice: null,
    });

    expect(result.company).toBe('FinLedger India');
    expect(result.jobTitle).toBe('Backend Developer');
    expect(result.location).toBe('Mumbai');
    expect(result.salary).toContain('12 - 16 LPA');
    expect(result.email).toBe('hr@finledger.in');
    expect(result.phone).toContain('9876543210');
  });

  it('keeps missing fields null without hallucinating and invokes LLM fallback only when enabled', async () => {
    const llmMock: ILlmExtractorProvider = {
      name: 'mock-llm',
      isEnabled: () => true,
      extractStructured: vi.fn().mockResolvedValue({
        company: 'Fallback Corp',
        jobTitle: null,
      }),
    };

    const service = new JobExtractionService(llmMock);
    const result = await service.extract({
      normalizedText: 'We are hiring a remote engineer to build APIs and dashboards.',
      finalUrl: null,
      pageTitle: null,
      fetchedHtml: null,
      ingestNotice: null,
    });

    expect(llmMock.extractStructured).toHaveBeenCalledTimes(1);
    expect(result.company).toBe('Fallback Corp');
    expect(result.fieldConfidence.company).toBe(0.65);
    expect(result.salary).toBeNull();
    expect(result.fieldConfidence.salary).toBe(0);
  });
});
