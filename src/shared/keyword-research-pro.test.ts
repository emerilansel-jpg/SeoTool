import { describe, expect, it } from "vitest";
import { SEO_DATA_BYOK_FEE_MULTIPLIER, SEO_DATA_COST_MARKUP } from "./billing";
import {
  calculateContentScore,
  calculateKgr,
  calculateLinkScore,
  calculateTotalScore,
  estimateKeywordResearchProCost,
  extractRegistrableDomain,
  isSharedHostingPlatform,
  isWeakForumOrUgcSite,
  median,
  opportunityLabel,
  titleContainsKeyword,
} from "./keyword-research-pro";

describe("Keyword Research Pro SEO scoring", () => {
  it("computes classic KGR and handles missing volume", () => {
    expect(calculateKgr(25, 100)).toBe(0.25);
    expect(calculateKgr(10, 0)).toBeNull();
    expect(calculateKgr(null, 100)).toBeNull();
  });

  it("normalizes punctuation and case for title matching", () => {
    expect(
      titleContainsKeyword("The Best SEO-Tools for Agencies", "best seo tools"),
    ).toBe(true);
    expect(titleContainsKeyword("SEO software guide", "best seo tools")).toBe(
      false,
    );
  });

  it("scores easier SEO opportunities with smaller difficulty numbers", () => {
    const easyContent = calculateContentScore({
      kgr: 0.15,
      titleMatches: 1,
      weakSerpCount: 7,
      keywordDifficulty: 18,
      serpCount: 10,
      medianDomainRank: 15,
    });
    const easyLinks = calculateLinkScore({
      medianPageRank: 12,
      medianDomainRank: 18,
      medianReferringDomains: 4,
      weakSerpCount: 7,
      medianSpamScore: 5,
      serpCount: 10,
    });
    const hardContent = calculateContentScore({
      kgr: 3.5,
      titleMatches: 8,
      weakSerpCount: 0,
      keywordDifficulty: 78,
      serpCount: 10,
      medianDomainRank: 82,
    });
    const hardLinks = calculateLinkScore({
      medianPageRank: 65,
      medianDomainRank: 85,
      medianReferringDomains: 300,
      weakSerpCount: 0,
      medianSpamScore: 2,
      serpCount: 10,
    });

    expect(easyContent).toBeLessThanOrEqual(24);
    expect(easyLinks).toBeLessThanOrEqual(30);
    expect(calculateTotalScore(easyContent, easyLinks)).toBeLessThanOrEqual(26);
    expect(calculateTotalScore(hardContent, hardLinks)).toBeGreaterThanOrEqual(
      65,
    );
    expect(opportunityLabel(18)).toBe("Very easy");
    expect(opportunityLabel(32)).toBe("Easy");
    expect(opportunityLabel(54)).toBe("Possible");
    expect(opportunityLabel(74)).toBe("Competitive");
  });

  it("identifies forum, Q&A, UGC platforms and registrable root domains accurately", () => {
    expect(isWeakForumOrUgcSite("reddit.com", "https://reddit.com/r/seo")).toBe(
      true,
    );
    expect(isWeakForumOrUgcSite("quora.com")).toBe(true);
    expect(isWeakForumOrUgcSite("kaskus.co.id")).toBe(true);
    expect(
      isWeakForumOrUgcSite("example.com", "https://example.com/forum/topic-1"),
    ).toBe(true);
    expect(isWeakForumOrUgcSite("thekyb.com", "https://thekyb.com")).toBe(
      false,
    );

    expect(extractRegistrableDomain("blogs.cyrionglobal.com")).toBe(
      "cyrionglobal.com",
    );
    expect(extractRegistrableDomain("www.kaskus.co.id")).toBe("kaskus.co.id");
    expect(isSharedHostingPlatform("myblog.wordpress.com")).toBe(true);
    expect(isSharedHostingPlatform("blogs.cyrionglobal.com")).toBe(false);
  });

  it("uses content score alone before link enrichment", () => {
    expect(calculateTotalScore(28, null)).toBe(28);
    expect(opportunityLabel(28)).toBe("Easy");
  });

  it("calculates medians without mutating nulls into zeros", () => {
    expect(median([null, 10, 30, 20])).toBe(20);
    expect(median([10, 20])).toBe(15);
    expect(median([null])).toBeNull();
  });

  it("quotes standard and BYOK estimates for basic (1 bulk rank call) and full (4 bulk calls)", () => {
    const basic = estimateKeywordResearchProCost(10, "basic", "standard");
    const full = estimateKeywordResearchProCost(10, "full", "byok");
    expect(basic.raw).toBeCloseTo(0.0201 + 0.02 + 0.1 + 0.0205, 5);
    expect(basic.seoToolCharge).toBeCloseTo(
      basic.raw * SEO_DATA_COST_MARKUP,
      5,
    );
    expect(full.seoToolCharge).toBeCloseTo(
      full.raw * SEO_DATA_BYOK_FEE_MULTIPLIER,
      5,
    );
    expect(full.totalOutlay).toBeCloseTo(
      full.raw * (1 + SEO_DATA_BYOK_FEE_MULTIPLIER),
      5,
    );
  });
});
