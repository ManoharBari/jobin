import { Inject, Injectable, Optional } from '@nestjs/common';
import type { ExtractedJob, IngestedContent } from '@jobin/shared';
import * as cheerio from 'cheerio';
import type { IJobExtractor } from '../pipeline/pipeline.interfaces';
import {
  ILlmExtractorProvider,
  LLM_EXTRACTOR_PROVIDER,
} from './llm-extractor.interface';

const EMAIL_REGEX = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const PHONE_REGEX =
  /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3,5}\)?[\s.-]?)?\d{3,5}[\s.-]?\d{4,5}\b/g;
const URL_REGEX = /https?:\/\/[^\s<>"{}|\\^`[\]]+/gi;

const SALARY_PATTERNS: RegExp[] = [
  // INR LPA / CTC: e.g. "6-10 LPA", "Rs 12.5 LPA", "CTC: 8 LPA", "₹8,00,000 - ₹12,00,000 per annum"
  /(?:(?:CTC|package|salary)\s*[:\-]?\s*)?(?:₹|INR|Rs\.?)?\s*\d+(?:\.\d+)?(?:\s*[-–to]+\s*(?:₹|INR|Rs\.?)?\s*\d+(?:\.\d+)?)?\s*(?:LPA|lakhs?\s*(?:per\s*annum|p\.?a\.?)?|lakh\s*CTC)/gi,
  /(?:₹|INR|Rs\.?)\s*\d[\d,]*(?:\.\d+)?(?:\s*[-–to]+\s*(?:₹|INR|Rs\.?)?\s*\d[\d,]*(?:\.\d+)?)?\s*(?:per\s*(?:annum|month|week|day|hour)|p\.?a\.?|p\.?m\.?|\/\s*(?:year|yr|month|mo|week|wk|day|hr|hour)|monthly|yearly|daily|hourly)?/gi,
  // USD / GBP / EUR: e.g. "$120,000 - $150,000/yr", "$45/hr", "$2000 per month"
  /(?:\$|USD|€|£)\s*\d[\d,]*(?:\.\d+)?(?:\s*[kK])?(?:\s*[-–to]+\s*(?:\$|USD|€|£)?\s*\d[\d,]*(?:\.\d+)?(?:\s*[kK])?)?\s*(?:per\s*(?:annum|year|month|week|day|hour)|\/\s*(?:year|yr|month|mo|week|wk|day|hr|hour)|a\s*(?:year|month|week|day|hour)|annually|monthly|weekly|daily|hourly)?/gi,
  // Numeric + explicit period without currency symbol if labeled Salary/Pay/Stipend
  /(?:salary|stipend|pay|compensation|package)\s*[:\-]?\s*\d[\d,]*(?:\.\d+)?\s*[kK]?(?:\s*[-–to]+\s*\d[\d,]*(?:\.\d+)?\s*[kK]?)?\s*(?:per\s*(?:month|year|day|hour)|\/\s*(?:month|mo|year|yr|day|hr)|LPA)/gi,
];

const NON_COMPANY_URL_HOSTS = [
  'linkedin.com',
  'indeed.com',
  'naukri.com',
  'glassdoor.com',
  'wa.me',
  'whatsapp.com',
  't.me',
  'telegram.me',
  'facebook.com',
  'instagram.com',
  'twitter.com',
  'x.com',
  'bit.ly',
  'tinyurl.com',
  'forms.gle',
  'docs.google.com',
];

type MutableFields = Omit<ExtractedJob, 'description' | 'fieldConfidence'>;

@Injectable()
export class JobExtractionService implements IJobExtractor {
  constructor(
    @Optional()
    @Inject(LLM_EXTRACTOR_PROVIDER)
    private readonly llmProvider?: ILlmExtractorProvider,
  ) {}

  async extract(input: IngestedContent): Promise<ExtractedJob> {
    const fields: MutableFields = {
      company: null,
      recruiterName: null,
      recruiterTitle: null,
      email: null,
      phone: null,
      website: input.finalUrl ? this.safeOrigin(input.finalUrl) : null,
      location: null,
      salary: null,
      jobTitle: null,
    };

    const confidence: Record<string, number> = {
      company: 0,
      recruiterName: 0,
      recruiterTitle: 0,
      email: 0,
      phone: 0,
      website: fields.website ? 0.5 : 0,
      location: 0,
      salary: 0,
      jobTitle: 0,
      description: input.normalizedText ? 1 : 0,
    };

    const setField = (
      key: keyof MutableFields,
      value: string | null | undefined,
      conf: number,
    ) => {
      const cleaned = value?.trim();
      if (!cleaned) return;
      if (!fields[key] || conf > (confidence[key] ?? 0)) {
        fields[key] = cleaned;
        confidence[key] = conf;
      }
    };

    // (a) JSON-LD JobPosting, OpenGraph, and meta tags
    if (input.fetchedHtml) {
      this.extractFromStructuredHtml(input.fetchedHtml, setField);
    }

    // Fallback page title if jobTitle still missing
    if (!fields.jobTitle && input.pageTitle) {
      const cleanTitle = input.pageTitle.split(/\s+[|\-–—]\s+/)[0]?.trim();
      setField('jobTitle', cleanTitle, 0.55);
    }

    // (b) HTML heuristics & labeled text lines
    if (input.fetchedHtml) {
      this.extractFromHtmlHeuristics(input.fetchedHtml, setField);
    }
    this.extractFromLabeledLines(input.normalizedText, setField);

    // (c) Regex extraction (email, phone, website URL, salary)
    this.extractWithRegex(input.normalizedText, setField);

    // (d) Optional LLM fallback when key fields are still missing
    const needsLlm =
      this.llmProvider?.isEnabled() &&
      (!fields.company || !fields.jobTitle || !fields.salary);

    if (needsLlm && input.normalizedText.length >= 20) {
      const llmFields = await this.llmProvider!.extractStructured(input.normalizedText);
      if (llmFields) {
        const keys: Array<keyof MutableFields> = [
          'company',
          'recruiterName',
          'recruiterTitle',
          'email',
          'phone',
          'website',
          'location',
          'salary',
          'jobTitle',
        ];
        for (const key of keys) {
          if (!fields[key] && typeof llmFields[key] === 'string') {
            setField(key, llmFields[key], 0.65);
          }
        }
      }
    }

    return {
      ...fields,
      description: input.normalizedText,
      fieldConfidence: confidence,
    };
  }

  private extractFromStructuredHtml(
    html: string,
    setField: (key: keyof MutableFields, value: string | null | undefined, conf: number) => void,
  ): void {
    const $ = cheerio.load(html);

    // JSON-LD JobPosting
    $('script[type="application/ld+json"]').each((_i, el) => {
      const raw = $(el).html();
      if (!raw) return;
      try {
        const parsed = JSON.parse(raw) as unknown;
        const items = this.flattenJsonLd(parsed);
        for (const item of items) {
          const typeVal = item['@type'];
          const isJob =
            typeVal === 'JobPosting' ||
            (Array.isArray(typeVal) && typeVal.includes('JobPosting'));
          if (!isJob) continue;

          if (typeof item.title === 'string') {
            setField('jobTitle', item.title, 0.95);
          }

          const org = item.hiringOrganization as Record<string, unknown> | undefined;
          if (org) {
            if (typeof org.name === 'string') setField('company', org.name, 0.95);
            if (typeof org.sameAs === 'string') setField('website', org.sameAs, 0.9);
            if (typeof org.url === 'string') setField('website', org.url, 0.9);
          }

          const locStr = this.extractJsonLdLocation(item.jobLocation);
          if (locStr) setField('location', locStr, 0.9);

          const salaryStr = this.extractJsonLdSalary(item.baseSalary);
          if (salaryStr) setField('salary', salaryStr, 0.9);
        }
      } catch {
        // Ignore malformed JSON-LD
      }
    });

    // OpenGraph & standard meta tags
    const ogTitle = $('meta[property="og:title"]').attr('content');
    if (ogTitle) setField('jobTitle', ogTitle, 0.75);

    const ogSite = $('meta[property="og:site_name"]').attr('content');
    if (ogSite) setField('company', ogSite, 0.7);

    const metaAuthor = $('meta[name="author"]').attr('content');
    if (metaAuthor) setField('recruiterName', metaAuthor, 0.6);
  }

  private flattenJsonLd(data: unknown): Array<Record<string, unknown>> {
    if (!data || typeof data !== 'object') return [];
    if (Array.isArray(data)) {
      return data.flatMap((d) => this.flattenJsonLd(d));
    }
    const obj = data as Record<string, unknown>;
    if (Array.isArray(obj['@graph'])) {
      return this.flattenJsonLd(obj['@graph']);
    }
    return [obj];
  }

  private extractJsonLdLocation(jobLocation: unknown): string | null {
    if (!jobLocation || typeof jobLocation !== 'object') return null;
    const loc = Array.isArray(jobLocation) ? jobLocation[0] : jobLocation;
    if (!loc || typeof loc !== 'object') return null;
    const addr = (loc as Record<string, unknown>).address;
    if (typeof addr === 'string') return addr;
    if (addr && typeof addr === 'object') {
      const a = addr as Record<string, unknown>;
      const parts = [a.addressLocality, a.addressRegion, a.addressCountry]
        .filter((v): v is string => typeof v === 'string' && v.trim().length > 0);
      return parts.length > 0 ? parts.join(', ') : null;
    }
    return null;
  }

  private extractJsonLdSalary(baseSalary: unknown): string | null {
    if (!baseSalary || typeof baseSalary !== 'object') return null;
    const s = baseSalary as Record<string, unknown>;
    const currency = typeof s.currency === 'string' ? s.currency : '';
    const val = s.value as Record<string, unknown> | number | string | undefined;
    if (typeof val === 'number' || typeof val === 'string') {
      return `${currency} ${val}`.trim();
    }
    if (val && typeof val === 'object') {
      const min = val.minValue ?? val.value;
      const max = val.maxValue;
      const unit = typeof val.unitText === 'string' ? `/${val.unitText.toLowerCase()}` : '';
      if (min !== undefined && max !== undefined) {
        return `${currency} ${min}-${max}${unit}`.trim();
      }
      if (min !== undefined) {
        return `${currency} ${min}${unit}`.trim();
      }
    }
    return null;
  }

  private extractFromHtmlHeuristics(
    html: string,
    setField: (key: keyof MutableFields, value: string | null | undefined, conf: number) => void,
  ): void {
    const $ = cheerio.load(html);

    const h1 = $('h1').first().text().trim();
    if (h1 && h1.length <= 120) {
      setField('jobTitle', h1, 0.7);
    }

    const companySelectors = [
      '[data-testid*="company"]',
      '[class*="company-name"]',
      '[class*="companyName"]',
      '[itemprop="hiringOrganization"]',
    ];
    for (const sel of companySelectors) {
      const text = $(sel).first().text().trim();
      if (text && text.length <= 100) {
        setField('company', text, 0.75);
        break;
      }
    }
  }

  private extractFromLabeledLines(
    text: string,
    setField: (key: keyof MutableFields, value: string | null | undefined, conf: number) => void,
  ): void {
    const lines = text.split('\n').slice(0, 80);
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.length > 200) continue;

      const match = line.match(
        /^(company|organization|employer|job\s*title|role|position|location|salary|ctc|package|compensation|recruiter|hr\s*name|contact\s*person|website)\s*[:\-]\s*(.+)$/i,
      );
      if (!match) continue;

      const label = (match[1] ?? '').toLowerCase().replace(/\s+/g, ' ');
      const value = (match[2] ?? '').trim();
      if (!value) continue;

      if (label === 'company' || label === 'organization' || label === 'employer') {
        setField('company', value, 0.8);
      } else if (label === 'job title' || label === 'role' || label === 'position') {
        setField('jobTitle', value, 0.8);
      } else if (label === 'location') {
        setField('location', value, 0.75);
      } else if (
        label === 'salary' ||
        label === 'ctc' ||
        label === 'package' ||
        label === 'compensation'
      ) {
        setField('salary', value, 0.8);
      } else if (label === 'recruiter' || label === 'hr name' || label === 'contact person') {
        setField('recruiterName', value, 0.75);
      } else if (label === 'website') {
        setField('website', value, 0.75);
      }
    }
  }

  private extractWithRegex(
    text: string,
    setField: (key: keyof MutableFields, value: string | null | undefined, conf: number) => void,
  ): void {
    const emails = text.match(EMAIL_REGEX);
    if (emails && emails.length > 0) {
      setField('email', emails[0], 0.9);
    }

    const phones = text.match(PHONE_REGEX);
    if (phones) {
      const validPhone = phones.find((p) => p.replace(/\D/g, '').length >= 10);
      if (validPhone) {
        setField('phone', validPhone.trim(), 0.8);
      }
    }

    const urls = text.match(URL_REGEX);
    if (urls) {
      const companyUrl = urls.find((u) => {
        try {
          const host = new URL(u).hostname.toLowerCase();
          return !NON_COMPANY_URL_HOSTS.some(
            (blocked) => host === blocked || host.endsWith(`.${blocked}`),
          );
        } catch {
          return false;
        }
      });
      if (companyUrl) {
        setField('website', companyUrl, 0.75);
      }
    }

    for (const pattern of SALARY_PATTERNS) {
      const match = text.match(pattern);
      if (match && match[0]) {
        setField('salary', match[0].trim(), 0.85);
        break;
      }
    }
  }

  private safeOrigin(rawUrl: string): string | null {
    try {
      return new URL(rawUrl).origin;
    } catch {
      return null;
    }
  }
}
