import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BillingCustomerContext } from "@/server/billing/subscription";
import { DataforseoChargedTaskError } from "@/server/lib/dataforseo/envelope";

const mocks = vi.hoisted(() => ({
  keywordOverview: vi.fn(),
  serpCompetition: vi.fn(),
  bulkRanks: vi.fn(),
  bulkBacklinks: vi.fn(),
  bulkSpamScores: vi.fn(),
  bulkReferringDomains: vi.fn(),
}));

vi.mock("@/server/lib/dataforseo/client", () => ({
  createDataforseoClient: () => ({
    labs: { keywordOverview: mocks.keywordOverview },
    serp: { competition: mocks.serpCompetition },
    backlinks: {
      bulkRanks: mocks.bulkRanks,
      bulkBacklinks: mocks.bulkBacklinks,
      bulkSpamScores: mocks.bulkSpamScores,
      bulkReferringDomains: mocks.bulkReferringDomains,
    },
  }),
}));

import { KeywordResearchProService } from "./KeywordResearchProService";

const customer: BillingCustomerContext = {
  organizationId: "org-1",
  userId: "user-1",
  userEmail: "qa@example.com",
  projectId: "proj-1",
};

describe("KeywordResearchProService", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.keywordOverview.mockResolvedValue([
      {
        keyword: "local seo audit",
        keyword_info: {
          search_volume: 180,
          cpc: 4.5,
          competition: 0.37,
          monthly_searches: [
            { year: 2026, month: 1, search_volume: 150 },
            { year: 2026, month: 2, search_volume: 180 },
          ],
        },
        keyword_properties: {
          keyword_difficulty: 24,
        },
        search_intent_info: {
          main_intent: "commercial",
        },
      },
    ]);

    mocks.serpCompetition.mockImplementation(
      ({ keyword }: { keyword: string }) => {
        if (keyword.startsWith("allintitle:")) {
          return Promise.resolve({ items: [], seResultsCount: 18 });
        }
        return Promise.resolve({
          seResultsCount: 1000,
          items: [
            {
              type: "organic",
              rank_group: 1,
              title: "How to do a Local SEO Audit",
              url: "https://example.com/local-seo-audit",
              domain: "example.com",
            },
            {
              type: "organic",
              rank_group: 2,
              title: "Community checklist",
              url: "https://www.reddit.com/r/seo/local-audit",
              domain: "www.reddit.com",
            },
          ],
        });
      },
    );
  });

  it("populates Discover metrics alongside KGR in basic mode without calling backlinks", async () => {
    const result = await KeywordResearchProService.research(
      {
        projectId: "proj-1",
        keywords: ["local seo audit"],
        locationCode: 2840,
        languageCode: "en",
        mode: "basic",
        billingMode: "standard",
      },
      customer,
    );

    expect(mocks.bulkRanks).not.toHaveBeenCalled();
    expect(result.locationCode).toBe(2840);
    expect(result.languageCode).toBe("en");
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({
      keyword: "local seo audit",
      searchVolume: 180,
      trend: [
        { year: 2026, month: 1, searchVolume: 150 },
        { year: 2026, month: 2, searchVolume: 180 },
      ],
      cpc: 4.5,
      competition: 0.37,
      keywordDifficulty: 24,
      intent: "commercial",
      allintitleCount: 18,
      kgr: 0.1,
      titleMatches: 1,
      weakSerpCount: 1,
      linkScore: null,
      serpStatus: "ready",
    });
  });

  it("enriches competitors and link scores in full + backlinks mode", async () => {
    mocks.bulkRanks.mockResolvedValue([
      { target: "https://example.com/local-seo-audit", rank: 18 },
      { target: "example.com", rank: 28 },
      { target: "https://www.reddit.com/r/seo/local-audit", rank: 12 },
      { target: "reddit.com", rank: 92 },
    ]);
    mocks.bulkBacklinks.mockResolvedValue([
      { target: "https://example.com/local-seo-audit", backlinks: 14 },
      { target: "https://www.reddit.com/r/seo/local-audit", backlinks: 2 },
    ]);
    mocks.bulkSpamScores.mockResolvedValue([
      { target: "https://example.com/local-seo-audit", spam_score: 5 },
      { target: "https://www.reddit.com/r/seo/local-audit", spam_score: 10 },
    ]);
    mocks.bulkReferringDomains.mockResolvedValue([
      { target: "https://example.com/local-seo-audit", referring_domains: 6 },
      {
        target: "https://www.reddit.com/r/seo/local-audit",
        referring_domains: 1,
      },
    ]);

    const result = await KeywordResearchProService.research(
      {
        projectId: "proj-1",
        keywords: ["local seo audit"],
        locationCode: 2840,
        languageCode: "en",
        mode: "full",
        billingMode: "byok",
      },
      customer,
    );

    expect(mocks.bulkRanks).toHaveBeenCalledTimes(1);
    expect(result.mode).toBe("full");
    expect(result.rows[0].linkScore).toEqual(expect.any(Number));
    expect(result.rows[0].medianPageRank).toBe(15);
    expect(result.rows[0].medianDomainRank).toBe(60);
    expect(result.rows[0].medianReferringDomains).toBe(3.5);
    expect(result.rows[0].competitors[0]).toMatchObject({
      pageRank: 18,
      domainRank: 28,
      backlinks: 14,
      referringDomains: 6,
      spamScore: 5,
      trustProxy: 27,
    });
  });

  it("supports staged overview -> SERP chunk (with transient retry/partial fallback) -> backlinks", async () => {
    const overview = await KeywordResearchProService.researchOverview(
      {
        projectId: "proj-1",
        keywords: ["local seo audit"],
        locationCode: 2840,
        languageCode: "en",
        mode: "full",
        billingMode: "standard",
      },
      customer,
    );

    expect(overview.rows[0]).toMatchObject({
      keyword: "local seo audit",
      searchVolume: 180,
      cpc: 4.5,
      intent: "commercial",
      serpStatus: "pending",
    });

    // Simulate transient Internal SE Server Error on allintitle twice, while regular SERP succeeds on retry
    let regularAttempts = 0;
    mocks.serpCompetition.mockImplementation(
      ({ keyword }: { keyword: string }) => {
        if (keyword.startsWith("allintitle:")) {
          return Promise.reject(
            new DataforseoChargedTaskError("Internal SE Server Error.", {
              path: ["v3", "serp", "google", "organic", "live", "advanced"],
              costUsd: 0,
            }),
          );
        }
        regularAttempts += 1;
        if (regularAttempts === 1) {
          return Promise.reject(
            new DataforseoChargedTaskError("Internal SE Server Error.", {
              path: ["v3", "serp", "google", "organic", "live", "advanced"],
              costUsd: 0,
            }),
          );
        }
        return Promise.resolve({
          seResultsCount: 1000,
          items: [
            {
              type: "organic",
              rank_group: 1,
              title: "How to do a Local SEO Audit",
              url: "https://example.com/local-seo-audit",
              domain: "example.com",
            },
          ],
        });
      },
    );

    const chunk = await KeywordResearchProService.researchSerpChunk(
      {
        projectId: "proj-1",
        keywords: ["local seo audit"],
        locationCode: 2840,
        languageCode: "en",
        billingMode: "standard",
      },
      customer,
    );

    expect(chunk[0]).toMatchObject({
      keyword: "local seo audit",
      allintitleCount: null,
      serpStatus: "partial",
    });
    expect(chunk[0].competitors).toHaveLength(1);

    mocks.bulkRanks.mockResolvedValue([
      { target: "https://example.com/local-seo-audit", rank: 20 },
      { target: "example.com", rank: 30 },
    ]);
    mocks.bulkBacklinks.mockResolvedValue([
      { target: "https://example.com/local-seo-audit", backlinks: 10 },
    ]);
    mocks.bulkSpamScores.mockResolvedValue([
      { target: "https://example.com/local-seo-audit", spam_score: 4 },
    ]);
    mocks.bulkReferringDomains.mockResolvedValue([
      { target: "https://example.com/local-seo-audit", referring_domains: 5 },
    ]);

    const enriched = await KeywordResearchProService.enrichBacklinks(
      {
        projectId: "proj-1",
        billingMode: "standard",
        rows: [
          {
            keyword: "local seo audit",
            contentScore: 70,
            weakSerpCount: 0,
            competitors: chunk[0].competitors.map((c) => ({
              position: c.position,
              title: c.title,
              url: c.url,
              domain: c.domain,
              exactTitleMatch: c.exactTitleMatch,
              isWeak: c.isWeak,
            })),
          },
        ],
      },
      customer,
    );

    expect(enriched[0].linkScore).toEqual(expect.any(Number));
    expect(enriched[0].competitors[0]).toMatchObject({
      pageRank: 20,
      domainRank: 30,
      backlinks: 10,
      referringDomains: 5,
      spamScore: 4,
    });
  });
});
