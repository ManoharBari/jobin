import { z } from 'zod';

export const ScoringConfigSchema = z.object({
  scoringVersion: z.string().min(1),
  weights: z.object({
    content: z.number().min(0).max(1),
    website: z.number().min(0).max(1),
    email: z.number().min(0).max(1),
    company: z.number().min(0).max(1),
    recruiter: z.number().min(0).max(1),
  }),
  thresholds: z.object({
    lowMax: z.number().min(0).max(100),
    mediumMax: z.number().min(0).max(100),
  }),
  lowConfidenceThreshold: z.number().min(0).max(1),
});

export type ScoringConfig = z.infer<typeof ScoringConfigSchema>;
