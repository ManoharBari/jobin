import { z } from 'zod';
import type { ExtractedJob } from '@jobin/shared';

export const LlmExtractedFieldsSchema = z.object({
  company: z.string().nullable().default(null),
  recruiterName: z.string().nullable().default(null),
  recruiterTitle: z.string().nullable().default(null),
  email: z.string().nullable().default(null),
  phone: z.string().nullable().default(null),
  website: z.string().nullable().default(null),
  location: z.string().nullable().default(null),
  salary: z.string().nullable().default(null),
  jobTitle: z.string().nullable().default(null),
});

export type LlmExtractedFields = z.infer<typeof LlmExtractedFieldsSchema>;

export const LLM_EXTRACTOR_PROVIDER = Symbol('LLM_EXTRACTOR_PROVIDER');

export interface ILlmExtractorProvider {
  readonly name: string;
  isEnabled(): boolean;
  extractStructured(untrustedText: string): Promise<Partial<ExtractedJob> | null>;
}
