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
              url: "https://google.com/goto?url=CAES_token",
              domain: "google.com",
              breadcrumb: "https://lowda-blog.com › local-seo-audit",
              website_name: "LowDA Blog",
            },
            {
              type: "organic",
              rank_group: 2,
              title: "Best Practices from Enterprise Hub",
              url: "https://alibaba.com/enterprise-guide",
              domain: "alibaba.com",
              website_name: "Alibaba",
            },
            {
              type: "organic",
              rank_group: 3,
              title: "Community checklist discussion",
              url: "https://www.reddit.com/r/seo/local-audit",
              domain: "www.reddit.com",
              website_name: "Reddit",
            },
          ],
        });
      },
    );
  });

  it("resolves google.com wrapper domains, fetches DA via bulkRanks, and marks forums + low-DA as weak in basic mode", async () => {
    mocks.bulkRanks.mockResolvedValue([
      { target: "lowda-blog.com", rank: 12 },
      { target: "alibaba.com", rank: 86 },
      { target: "reddit.com", rank: 95 },
    ]);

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

    expect(mocks.bulkRanks).toHaveBeenCalledTimes(1);
    expect(mocks.bulkBacklinks).not.toHaveBeenCalled();
    expect(result.methodologyVersion).toBe("krp-v2");
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({
      keyword: "local seo audit",
      searchVolume: 180,
      allintitleCount: 18,
      kgr: 0.1,
      titleMatches: 1,
      // lowda-blog.com (DA 12 <= 25) + reddit.com (forum) = 2 weak spots;
      // alibaba.com (DA 86, despite no exact title match) is NOT marked weak!
      weakSerpCount: 2,
      medianDomainRank: 86,
      linkScore: null,
      serpStatus: "ready",
    });

    expect(result.rows[0].competitors[0]).toMatchObject({
      domain: "lowda-blog.com",
      websiteName: "LowDA Blog",
      url: "https://lowda-blog.com",
      domainRank: 12,
      isWeak: true,
      weakReasons: ["low_da"],
    });
    expect(result.rows[0].competitors[1]).toMatchObject({
      domain: "alibaba.com",
      domainRank: 86,
      exactTitleMatch: false,
      isWeak: false,
      weakReasons: [],
    });
    expect(result.rows[0].competitors[2]).toMatchObject({
      domain: "reddit.com",
      domainRank: 95,
      isWeak: true,
      weakReasons: ["forum"],
    });
  });

  it("enriches competitors, subdomain root DA fallback, and link difficulty in full + backlinks mode", async () => {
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
              url: "https://blogs.example.com/local-seo-audit",
              domain: "blogs.example.com",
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

    mocks.bulkRanks.mockResolvedValue([
      { target: "https://blogs.example.com/local-seo-audit", rank: 18 },
      { target: "blogs.example.com", rank: 0 },
      { target: "example.com", rank: 28 },
      { target: "https://www.reddit.com/r/seo/local-audit", rank: 12 },
      { target: "reddit.com", rank: 92 },
    ]);
    mocks.bulkBacklinks.mockResolvedValue([
      { target: "https://blogs.example.com/local-seo-audit", backlinks: 14 },
      { target: "https://www.reddit.com/r/seo/local-audit", backlinks: 2 },
    ]);
    mocks.bulkSpamScores.mockResolvedValue([
      { target: "https://blogs.example.com/local-seo-audit", spam_score: 5 },
      { target: "https://www.reddit.com/r/seo/local-audit", spam_score: 10 },
    ]);
    mocks.bulkReferringDomains.mockResolvedValue([
      {
        target: "https://blogs.example.com/local-seo-audit",
        referring_domains: 6,
      },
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

  it("supports staged overview -> SERP chunk (with transient retry/partial fallback) -> basic DA enrichment", async () => {
    const overview = await KeywordResearchProService.researchOverview(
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

    expect(overview.rows[0]).toMatchObject({
      keyword: "local seo audit",
      serpStatus: "pending",
    });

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

    mocks.bulkRanks.mockResolvedValue([{ target: "example.com", rank: 14 }]);

    const enriched = await KeywordResearchProService.enrichBacklinks(
      {
        projectId: "proj-1",
        mode: "basic",
        billingMode: "standard",
        rows: [
          {
            keyword: "local seo audit",
            kgr: null,
            keywordDifficulty: 24,
            contentScore: 30,
            weakSerpCount: 0,
            competitors: chunk[0].competitors.map((c) => ({
              position: c.position,
              title: c.title,
              websiteName: c.websiteName,
              url: c.url,
              domain: c.domain,
              exactTitleMatch: c.exactTitleMatch,
              isWeak: c.isWeak,
              weakReasons: c.weakReasons,
            })),
          },
        ],
      },
      customer,
    );

    expect(mocks.bulkBacklinks).not.toHaveBeenCalled();
    expect(enriched[0].linkScore).toBeNull();
    expect(enriched[0].medianDomainRank).toBe(14);
    expect(enriched[0].weakSerpCount).toBe(1);
    expect(enriched[0].competitors[0]).toMatchObject({
      domainRank: 14,
      isWeak: true,
      weakReasons: ["low_da"],
    });
  });
});
