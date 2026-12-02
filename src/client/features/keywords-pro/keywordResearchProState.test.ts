import { describe, expect, it } from "vitest";
import type { KeywordResearchProRow } from "@/shared/keyword-research-pro";
import { saveKeywordsSchema } from "@/types/schemas/keywords";
import {
  applyProKeywordFiltersAndSort,
  buildProSaveKeywordsInput,
  EMPTY_PRO_FILTERS,
  keywordProExportRow,
} from "./keywordResearchProState";

function makeProRow(
  overrides: Partial<KeywordResearchProRow> = {},
): KeywordResearchProRow {
  return {
    keyword: "best seo tools",
    searchVolume: 200,
    trend: [
      { year: 2026, month: 1, searchVolume: 180 },
      { year: 2026, month: 2, searchVolume: 210 },
    ],
    cpc: 3.5,
    competition: 0.42,
    keywordDifficulty: 22,
    intent: "commercial",
    allintitleCount: 30,
    kgr: 0.15,
    titleMatches: 2,
    weakSerpCount: 6,
    contentScore: 84,
    linkScore: null,
    totalScore: 84,
    opportunity: "Very easy",
    medianPageRank: null,
    medianDomainRank: null,
    medianReferringDomains: null,
    medianSpamScore: null,
    competitors: [],
    ...overrides,
  };
}

describe("keywordResearchProState", () => {
  it("filters rows by Discover criteria, maxKgr, minScore, and opportunity", () => {
    const rows = [
      makeProRow({
        keyword: "local rank tracker",
        searchVolume: 140,
        cpc: 4.2,
        keywordDifficulty: 18,
        intent: "commercial",
        kgr: 0.18,
        totalScore: 82,
        opportunity: "Very easy",
      }),
      makeProRow({
        keyword: "free keyword course",
        searchVolume: 800,
        cpc: 0.5,
        keywordDifficulty: 65,
        intent: "informational",
        kgr: 1.4,
        totalScore: 48,
        opportunity: "Possible",
      }),
      makeProRow({
        keyword: "zero volume term",
        searchVolume: 0,
        kgr: null,
        totalScore: 60,
        opportunity: "Easy",
      }),
    ];

    const filtered = applyProKeywordFiltersAndSort({
      rows,
      filters: {
        ...EMPTY_PRO_FILTERS,
        exclude: "course",
        maxKgr: "0.25",
        minScore: "70",
        intents: "commercial",
        opportunities: "Very easy,Easy",
      },
      sortField: "totalScore",
      sortDir: "desc",
    });

    expect(filtered.map((row) => row.keyword)).toEqual(["local rank tracker"]);
  });

  it("keeps null KGR and null linkScore rows at the bottom when sorting", () => {
    const rows = [
      makeProRow({ keyword: "missing kgr", kgr: null, linkScore: null }),
      makeProRow({ keyword: "high kgr", kgr: 1.2, linkScore: 30 }),
      makeProRow({ keyword: "golden kgr", kgr: 0.12, linkScore: 85 }),
    ];

    const ascKgr = applyProKeywordFiltersAndSort({
      rows,
      filters: EMPTY_PRO_FILTERS,
      sortField: "kgr",
      sortDir: "asc",
    });
    expect(ascKgr.map((row) => row.keyword)).toEqual([
      "golden kgr",
      "high kgr",
      "missing kgr",
    ]);

    const descLinks = applyProKeywordFiltersAndSort({
      rows,
      filters: EMPTY_PRO_FILTERS,
      sortField: "linkScore",
      sortDir: "desc",
    });
    expect(descLinks.map((row) => row.keyword)).toEqual([
      "golden kgr",
      "high kgr",
      "missing kgr",
    ]);
  });

  it("builds a schema-valid saveKeywords payload with Discover metrics", () => {
    const rows = [
      makeProRow({
        keyword: "local seo checklist",
        searchVolume: 210,
        cpc: 2.75,
        competition: 0.33,
        keywordDifficulty: 19,
        intent: "informational",
        trend: [{ year: 2026, month: 4, searchVolume: 210 }],
      }),
    ];

    const payload = buildProSaveKeywordsInput({
      projectId: "proj-1",
      rows,
      locationCode: 2840,
      languageCode: "en",
    });

    expect(saveKeywordsSchema.safeParse(payload).success).toBe(true);
    expect(payload).toEqual({
      projectId: "proj-1",
      keywords: ["local seo checklist"],
      locationCode: 2840,
      languageCode: "en",
      metrics: [
        {
          keyword: "local seo checklist",
          searchVolume: 210,
          cpc: 2.75,
          competition: 0.33,
          keywordDifficulty: 19,
          intent: "informational",
          monthlySearches: [{ year: 2026, month: 4, searchVolume: 210 }],
        },
      ],
    });
  });

  it("exports both Discover and Pro backlink columns cleanly", () => {
    const row = makeProRow({
      keyword: "technical seo audit",
      searchVolume: 320,
      cpc: 5.1,
      competition: 0.65,
      keywordDifficulty: 44,
      intent: "commercial",
      allintitleCount: 40,
      kgr: 0.125,
      titleMatches: 3,
      weakSerpCount: 5,
      contentScore: 76,
      linkScore: 68,
      totalScore: 73,
      opportunity: "Easy",
      medianPageRank: 24,
      medianDomainRank: 41,
      medianReferringDomains: 12,
      medianSpamScore: 8,
    });

    expect(keywordProExportRow(row)).toEqual([
      "technical seo audit",
      320,
      5.1,
      0.65,
      44,
      "commercial",
      40,
      0.125,
      3,
      5,
      76,
      68,
      73,
      "Easy",
      24,
      41,
      12,
      8,
    ]);
  });
});
