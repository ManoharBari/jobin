import { z } from 'zod';

export const SupportedLanguageSchema = z.enum(['en', 'hi', 'mr']);
export type SupportedLanguage = z.infer<typeof SupportedLanguageSchema>;

export const RuleGroupSchema = z.enum([
  'payment_request',
  'fake_offer',
  'off_platform',
  'unrealistic_salary',
  'low_quality',
]);
export type RuleGroup = z.infer<typeof RuleGroupSchema>;

export const PatternEntrySchema = z.object({
  pattern: z.string().min(1),
  flags: z.string().default('gi'),
});

export const RuleDefinitionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  group: RuleGroupSchema,
  description: z.string().min(1),
  severityWeight: z.number().min(0).max(100),
  statusOnMatch: z.enum(['suspicious', 'failed']),
  enabled: z.boolean().default(true),
  patternsByLang: z.record(SupportedLanguageSchema, z.array(PatternEntrySchema)),
});
export type RuleDefinition = z.infer<typeof RuleDefinitionSchema>;

export const RuleSetConfigSchema = z.object({
  version: z.string().min(1),
  supportedLanguages: z.array(SupportedLanguageSchema).min(1),
  personalEmailDomains: z.array(z.string().min(1)),
  rules: z.array(RuleDefinitionSchema),
});
export type RuleSetConfig = z.infer<typeof RuleSetConfigSchema>;

export const SalaryBenchmarkEntrySchema = z.object({
  roleKeywords: z.array(z.string().min(1)),
  maxReasonableInrLpa: z.number().positive(),
  maxReasonableUsdAnnual: z.number().positive(),
  maxReasonableUsdHourly: z.number().positive(),
  maxReasonableInrMonthly: z.number().positive(),
});

export const SalaryBenchmarkConfigSchema = z.object({
  version: z.string().min(1),
  defaultMaxInrLpa: z.number().positive(),
  defaultMaxUsdAnnual: z.number().positive(),
  defaultMaxUsdHourly: z.number().positive(),
  defaultMaxInrMonthly: z.number().positive(),
  benchmarks: z.array(SalaryBenchmarkEntrySchema),
});
export type SalaryBenchmarkConfig = z.infer<typeof SalaryBenchmarkConfigSchema>;
