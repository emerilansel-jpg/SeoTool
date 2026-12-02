import { describe, expect, it } from "vitest";
import type {
  KeywordResearchProResult,
  KeywordResearchProRow,
} from "@/shared/keyword-research-pro";
import { saveKeywordsSchema } from "@/types/schemas/keywords";
import {
  applyProKeywordFiltersAndSort,
  buildProSaveKeywordsInput,
  chunkProKeywords,
  EMPTY_PRO_FILTERS,
  keywordProExportRow,
  markPendingProRowsFailed,
  mergeProBacklinks,
  mergeProSerpChunk,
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
    contentScore: 22,
    linkScore: null,
    totalScore: 22,
    opportunity: "Very easy",
    medianPageRank: null,
    medianDomainRank: 18,
    medianReferringDomains: null,
    medianSpamScore: null,
    competitors: [],
    ...overrides,
  };
}

describe("keywordResearchProState", () => {
  it("filters rows by Discover criteria, maxKgr, maxScore (difficulty), and tier", () => {
    const rows = [
      makeProRow({
        keyword: "local rank tracker",
        searchVolume: 140,
        cpc: 4.2,
        keywordDifficulty: 18,
        intent: "commercial",
        kgr: 0.18,
        totalScore: 19,
        opportunity: "Very easy",
      }),
      makeProRow({
        keyword: "free keyword course",
        searchVolume: 800,
        cpc: 0.5,
        keywordDifficulty: 65,
        intent: "informational",
        kgr: 1.4,
        totalScore: 72,
        opportunity: "Competitive",
      }),
      makeProRow({
        keyword: "zero volume term",
        searchVolume: 0,
        kgr: null,
        totalScore: 40,
        opportunity: "Easy",
      }),
    ];

    const filtered = applyProKeywordFiltersAndSort({
      rows,
      filters: {
        ...EMPTY_PRO_FILTERS,
        exclude: "course",
        maxKgr: "0.25",
        maxScore: "30",
        intents: "commercial",
        opportunities: "Very easy,Easy",
      },
      sortField: "totalScore",
      sortDir: "asc",
    });

    expect(filtered.map((row) => row.keyword)).toEqual(["local rank tracker"]);
  });

  it("keeps null KGR and null linkScore rows at the bottom when sorting", () => {
    const rows = [
      makeProRow({ keyword: "missing kgr", kgr: null, linkScore: null }),
      makeProRow({ keyword: "high kgr", kgr: 1.2, linkScore: 70 }),
      makeProRow({ keyword: "golden kgr", kgr: 0.12, linkScore: 20 }),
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

    const ascLinks = applyProKeywordFiltersAndSort({
      rows,
      filters: EMPTY_PRO_FILTERS,
      sortField: "linkScore",
      sortDir: "asc",
    });
    expect(ascLinks.map((row) => row.keyword)).toEqual([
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
      contentScore: 34,
      linkScore: 38,
      totalScore: 36,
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
      34,
      38,
      36,
      "Easy",
      24,
      41,
      12,
      8,
    ]);
  });

  it("chunks keywords and progressively merges SERP, DA/backlinks, and failure states", () => {
    expect(chunkProKeywords(["a", "b", "c", "d", "e"], 3)).toEqual([
      ["a", "b", "c"],
      ["d", "e"],
    ]);

    const initial: KeywordResearchProResult = {
      mode: "full",
      billingMode: "standard",
      locationCode: 2840,
      languageCode: "en",
      rows: [
        makeProRow({
          keyword: "kw one",
          searchVolume: 100,
          allintitleCount: null,
          kgr: null,
          titleMatches: 0,
          weakSerpCount: 0,
          contentScore: 0,
          totalScore: 0,
          serpStatus: "pending",
        }),
        makeProRow({
          keyword: "kw two",
          searchVolume: 200,
          allintitleCount: null,
          kgr: null,
          titleMatches: 0,
          weakSerpCount: 0,
          contentScore: 0,
          totalScore: 0,
          serpStatus: "pending",
        }),
      ],
      estimatedRawCostUsd: 0.12,
      estimatedSeoToolChargeUsd: 0.15,
      estimatedTotalOutlayUsd: 0.15,
      methodologyVersion: "krp-v2",
    };

    const afterSerp = mergeProSerpChunk(initial, [
      {
        keyword: "kw one",
        allintitleCount: 10,
        serpStatus: "ready",
        competitors: [
          {
            position: 1,
            title: "Other guide",
            websiteName: "Reddit",
            url: "https://reddit.com/r/seo",
            domain: "reddit.com",
            exactTitleMatch: false,
            pageRank: null,
            domainRank: null,
            backlinks: null,
            referringDomains: null,
            spamScore: null,
            trustProxy: null,
            isWeak: true,
            weakReasons: ["forum"],
          },
        ],
      },
    ]);

    expect(afterSerp.rows[0].kgr).toBe(0.1);
    expect(afterSerp.rows[0].serpStatus).toBe("ready");
    expect(afterSerp.rows[0].weakSerpCount).toBe(1);
    expect(afterSerp.rows[0].contentScore).toBeGreaterThan(0);
    expect(afterSerp.rows[1].serpStatus).toBe("pending");

    const afterBacklinks = mergeProBacklinks(afterSerp, [
      {
        keyword: "kw one",
        competitors: afterSerp.rows[0].competitors,
        weakSerpCount: 1,
        contentScore: 18,
        medianPageRank: 12,
        medianDomainRank: 19,
        medianReferringDomains: 4,
        medianSpamScore: 6,
        linkScore: 22,
        totalScore: 20,
        opportunity: "Very easy",
      },
    ]);

    expect(afterBacklinks.rows[0].weakSerpCount).toBe(1);
    expect(afterBacklinks.rows[0].contentScore).toBe(18);
    expect(afterBacklinks.rows[0].linkScore).toBe(22);
    expect(afterBacklinks.rows[0].totalScore).toBe(20);
    expect(afterBacklinks.rows[0].opportunity).toBe("Very easy");

    const afterFailure = markPendingProRowsFailed(afterBacklinks);
    expect(afterFailure.rows[0].serpStatus).toBe("ready");
    expect(afterFailure.rows[1].serpStatus).toBe("failed");
  });
});
