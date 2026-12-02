import { z } from "zod";

const byokCredentialSchema = z
  .string()
  .trim()
  .min(8)
  .max(500)
  .refine((value) => !/\s/.test(value), "Credential cannot contain spaces");

export const keywordResearchProSchema = z
  .object({
    projectId: z.string().min(1),
    keywords: z.array(z.string().trim().min(1).max(200)).min(1).max(25),
    locationCode: z.number().int().positive().optional(),
    languageCode: z.string().min(2).max(8).optional(),
    mode: z.enum(["basic", "full"]).default("basic"),
    billingMode: z.enum(["standard", "byok"]).default("standard"),
    byokCredential: byokCredentialSchema.optional(),
  })
  .superRefine((value, context) => {
    if (value.mode === "full" && value.keywords.length > 10) {
      context.addIssue({
        code: "custom",
        path: ["keywords"],
        message: "Full backlink research supports up to 10 keywords per run",
      });
    }
  });

export const keywordResearchProSerpChunkSchema = z.object({
  projectId: z.string().min(1),
  keywords: z.array(z.string().trim().min(1).max(200)).min(1).max(5),
  locationCode: z.number().int().positive().optional(),
  languageCode: z.string().min(2).max(8).optional(),
  billingMode: z.enum(["standard", "byok"]).default("standard"),
  byokCredential: byokCredentialSchema.optional(),
});

const proCompetitorBacklinkInputSchema = z.object({
  position: z.number(),
  title: z.string().nullable(),
  websiteName: z.string().nullable().optional(),
  url: z.string().nullable(),
  domain: z.string().nullable(),
  exactTitleMatch: z.boolean(),
  isWeak: z.boolean(),
  weakReasons: z.array(z.enum(["forum", "low_da", "low_links"])).optional(),
});

export const keywordResearchProBacklinksSchema = z.object({
  projectId: z.string().min(1),
  mode: z.enum(["basic", "full"]).default("full"),
  billingMode: z.enum(["standard", "byok"]).default("standard"),
  byokCredential: byokCredentialSchema.optional(),
  rows: z
    .array(
      z.object({
        keyword: z.string().trim().min(1).max(200),
        kgr: z.number().nullable().optional(),
        keywordDifficulty: z.number().nullable().optional(),
        contentScore: z.number(),
        weakSerpCount: z.number(),
        competitors: z.array(proCompetitorBacklinkInputSchema).max(10),
      }),
    )
    .min(1)
    .max(25),
});

export type KeywordResearchProInput = z.infer<typeof keywordResearchProSchema>;
export type ResolvedKeywordResearchProInput = KeywordResearchProInput & {
  locationCode: number;
  languageCode: string;
};

export type KeywordResearchProSerpChunkInput = z.infer<
  typeof keywordResearchProSerpChunkSchema
>;
export type ResolvedKeywordResearchProSerpChunkInput =
  KeywordResearchProSerpChunkInput & {
    locationCode: number;
    languageCode: string;
  };

export type KeywordResearchProBacklinksInput = z.infer<
  typeof keywordResearchProBacklinksSchema
>;
