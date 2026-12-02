import { z } from "zod";
import { useLocalHistoryStore } from "@/client/hooks/useLocalHistoryStore";
import { jsonCodec } from "@/shared/json";
import { normalizeIntent } from "@/shared/keyword-intent";
import type { KeywordResearchProResult } from "@/shared/keyword-research-pro";

const monthlySearchSchema = z.object({
  year: z.number(),
  month: z.number(),
  searchVolume: z.number(),
});

const competitorSchema = z.object({
  position: z.number(),
  title: z.string().nullable(),
  websiteName: z.string().nullable().optional(),
  url: z.string().nullable(),
  domain: z.string().nullable(),
  exactTitleMatch: z.boolean(),
  pageRank: z.number().nullable(),
  domainRank: z.number().nullable(),
  backlinks: z.number().nullable(),
  referringDomains: z.number().nullable(),
  spamScore: z.number().nullable(),
  trustProxy: z.number().nullable(),
  isWeak: z.boolean(),
  weakReasons: z.array(z.enum(["forum", "low_da", "low_links"])).optional(),
});

const rowSchema = z
  .object({
    keyword: z.string(),
    searchVolume: z.number().nullable(),
    trend: z.array(monthlySearchSchema).default([]),
    cpc: z.number().nullable(),
    competition: z.number().nullable().default(null),
    keywordDifficulty: z.number().nullable(),
    intent: z.string().nullable().default(null),
    allintitleCount: z.number().nullable(),
    kgr: z.number().nullable(),
    titleMatches: z.number(),
    weakSerpCount: z.number(),
    contentScore: z.number(),
    linkScore: z.number().nullable(),
    totalScore: z.number(),
    opportunity: z.enum(["Very easy", "Easy", "Possible", "Competitive"]),
    medianPageRank: z.number().nullable(),
    medianDomainRank: z.number().nullable(),
    medianReferringDomains: z.number().nullable(),
    medianSpamScore: z.number().nullable(),
    competitors: z.array(competitorSchema),
    serpStatus: z.enum(["pending", "ready", "partial", "failed"]).optional(),
  })
  .transform((row) => ({
    ...row,
    intent: normalizeIntent(row.intent),
  }));

const resultSchema: z.ZodType<KeywordResearchProResult> = z.object({
  mode: z.enum(["basic", "full"]),
  billingMode: z.enum(["standard", "byok"]),
  locationCode: z.number().optional(),
  languageCode: z.string().optional(),
  rows: z.array(rowSchema),
  estimatedRawCostUsd: z.number(),
  estimatedSeoToolChargeUsd: z.number(),
  estimatedTotalOutlayUsd: z.number(),
  methodologyVersion: z.literal("krp-v2"),
});

export type KeywordProHistoryItem = {
  signature: string;
  label: string;
  timestamp: number;
  result: KeywordResearchProResult;
};

const historyCodec = jsonCodec(
  z.array(
    z.object({
      signature: z.string(),
      label: z.string(),
      timestamp: z.number(),
      result: resultSchema,
    }),
  ),
);

function buildRunLabel(result: KeywordResearchProResult): string {
  const firstKeyword = result.rows[0]?.keyword ?? "Pro run";
  const extraCount = result.rows.length - 1;
  const keywordPart =
    extraCount > 0 ? `${firstKeyword} +${extraCount}` : firstKeyword;
  const depthPart = result.mode === "full" ? "Full" : "Basic";
  return `${keywordPart} · ${depthPart}`;
}

export function buildProRunSignature(result: KeywordResearchProResult): string {
  const keywords = result.rows
    .map((row) => row.keyword.toLowerCase())
    .toSorted()
    .join(",");
  return `${result.mode}|${result.locationCode ?? ""}|${keywords}`;
}

export function useKeywordProHistory(projectId: string) {
  const { history, isLoaded, addItem, removeItem, clearItems } =
    useLocalHistoryStore<
      KeywordProHistoryItem,
      { result: KeywordResearchProResult }
    >({
      storageKey: `keyword-pro-history:${projectId}`,
      maxItems: 6,
      parse: (raw) => {
        const parsed = historyCodec.safeParse(raw);
        return parsed.success ? parsed.data : null;
      },
      isSameItem: (existing, next) =>
        existing.signature === buildProRunSignature(next.result),
      createItem: ({ result }) => ({
        signature: buildProRunSignature(result),
        label: buildRunLabel(result),
        timestamp: Date.now(),
        result,
      }),
      getItemKey: (item) => item.timestamp,
    });

  return {
    history,
    isLoaded,
    addRun: (result: KeywordResearchProResult) => addItem({ result }),
    removeRun: removeItem,
    clearRuns: clearItems,
  };
}
