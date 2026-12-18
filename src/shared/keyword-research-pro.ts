import type { KeywordIntent, MonthlySearch } from "@/types/keywords";
import { SEO_DATA_BYOK_FEE_MULTIPLIER, SEO_DATA_COST_MARKUP } from "./billing";

export type KeywordResearchProMode = "basic" | "full";
export type KeywordResearchProBillingMode = "standard" | "byok";
export type KeywordResearchProSerpStatus =
  | "pending"
  | "ready"
  | "partial"
  | "failed";

export type WeakSpotReason = "forum" | "low_da" | "low_links";

export const WEAK_DOMAIN_RANK_THRESHOLD = 25;

const WEAK_FORUM_OR_UGC_DOMAINS = new Set([
  "reddit.com",
  "quora.com",
  "stackexchange.com",
  "stackoverflow.com",
  "serverfault.com",
  "superuser.com",
  "askubuntu.com",
  "kaskus.co.id",
  "brainly.co.id",
  "brainly.com",
  "femaledaily.com",
  "kompasiana.com",
  "indiehackers.com",
  "news.ycombinator.com",
  "answers.com",
  "discourse.org",
  "vbulletin.com",
  "xenforo.com",
  "proboards.com",
  "phpbb.com",
  "fandom.com",
  "wikia.com",
  "medium.com",
  "substack.com",
  "wordpress.com",
  "blogspot.com",
  "wixsite.com",
  "sites.google.com",
  "tumblr.com",
  "weebly.com",
  "pinterest.com",
  "facebook.com",
  "instagram.com",
  "linkedin.com",
  "youtube.com",
  "tiktok.com",
  "x.com",
  "twitter.com",
  "threads.net",
  "tripadvisor.com",
  "yelp.com",
]);

const SHARED_HOSTING_PLATFORMS = new Set([
  "wordpress.com",
  "blogspot.com",
  "wixsite.com",
  "sites.google.com",
  "tumblr.com",
  "weebly.com",
  "github.io",
  "medium.com",
  "substack.com",
  "notion.site",
  "kompasiana.com",
]);

const TWO_LEVEL_TLDS = new Set([
  "co.uk",
  "org.uk",
  "co.id",
  "or.id",
  "web.id",
  "ac.id",
  "sch.id",
  "go.id",
  "com.au",
  "net.au",
  "org.au",
  "co.jp",
  "com.br",
  "co.nz",
  "com.sg",
  "com.my",
]);

export type KeywordResearchProCompetitor = {
  position: number;
  title: string | null;
  websiteName?: string | null;
  url: string | null;
  domain: string | null;
  exactTitleMatch: boolean;
  pageRank: number | null;
  domainRank: number | null;
  backlinks: number | null;
  referringDomains: number | null;
  spamScore: number | null;
  /** SeoTool proxy derived from DataForSEO rank and spam. It is deliberately
   * not presented as Majestic Trust Flow. */
  trustProxy: number | null;
  isWeak: boolean;
  weakReasons?: WeakSpotReason[];
};

export type KeywordResearchProRow = {
  keyword: string;
  searchVolume: number | null;
  trend: MonthlySearch[];
  cpc: number | null;
  competition: number | null;
  keywordDifficulty: number | null;
  intent: KeywordIntent;
  allintitleCount: number | null;
  kgr: number | null;
  titleMatches: number;
  weakSerpCount: number;
  contentScore: number;
  linkScore: number | null;
  totalScore: number;
  opportunity: "Very easy" | "Easy" | "Possible" | "Competitive";
  medianPageRank: number | null;
  medianDomainRank: number | null;
  medianReferringDomains: number | null;
  medianSpamScore: number | null;
  competitors: KeywordResearchProCompetitor[];
  serpStatus?: KeywordResearchProSerpStatus;
};

export type KeywordResearchProSerpChunkItem = {
  keyword: string;
  allintitleCount: number | null;
  competitors: KeywordResearchProCompetitor[];
  serpStatus: Exclude<KeywordResearchProSerpStatus, "pending">;
};

export type KeywordResearchProBacklinkEnrichment = {
  keyword: string;
  competitors: KeywordResearchProCompetitor[];
  weakSerpCount: number;
  contentScore: number;
  medianPageRank: number | null;
  medianDomainRank: number | null;
  medianReferringDomains: number | null;
  medianSpamScore: number | null;
  linkScore: number | null;
  totalScore: number;
  opportunity: KeywordResearchProRow["opportunity"];
};

export type KeywordResearchProResult = {
  mode: KeywordResearchProMode;
  billingMode: KeywordResearchProBillingMode;
  locationCode?: number;
  languageCode?: string;
  rows: KeywordResearchProRow[];
  estimatedRawCostUsd: number;
  estimatedSeoToolChargeUsd: number;
  estimatedTotalOutlayUsd: number;
  methodologyVersion: "krp-v2";
};

export function normalizeKeywordPhrase(value: string) {
  return value
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function titleContainsKeyword(title: string | null, keyword: string) {
  if (!title) return false;
  const phrase = normalizeKeywordPhrase(keyword);
  return phrase.length > 0 && normalizeKeywordPhrase(title).includes(phrase);
}

export function isSharedHostingPlatform(domain: string | null | undefined) {
  const host =
    domain
      ?.trim()
      .toLowerCase()
      .replace(/^www\./, "") ?? "";
  if (!host) return false;
  for (const platform of SHARED_HOSTING_PLATFORMS) {
    if (host === platform || host.endsWith(`.${platform}`)) return true;
  }
  return false;
}

export function extractRegistrableDomain(
  domain: string | null | undefined,
): string {
  const clean =
    domain
      ?.trim()
      .toLowerCase()
      .replace(/^www\./, "") ?? "";
  if (!clean) return "";
  const parts = clean.split(".").filter(Boolean);
  if (parts.length <= 2) return clean;
  const lastTwo = parts.slice(-2).join(".");
  if (TWO_LEVEL_TLDS.has(lastTwo) && parts.length >= 3) {
    return parts.slice(-3).join(".");
  }
  return lastTwo;
}

export function isWeakForumOrUgcSite(
  domain: string | null | undefined,
  url?: string | null,
): boolean {
  const host =
    domain
      ?.trim()
      .toLowerCase()
      .replace(/^www\./, "") ?? "";
  if (host) {
    for (const candidate of WEAK_FORUM_OR_UGC_DOMAINS) {
      if (host === candidate || host.endsWith(`.${candidate}`)) {
        return true;
      }
    }
    if (
      /^(forum|forums|community|discuss|discussions|answers|tanya)\./.test(host)
    ) {
      return true;
    }
  }
  const path = url?.trim().toLowerCase() ?? "";
  if (
    /\/(forum|forums|community|discussions|threads|thread|questions|tanya|pulse)(\/|$|\?)/.test(
      path,
    )
  ) {
    return true;
  }
  return false;
}

export function calculateKgr(
  allintitleCount: number | null,
  searchVolume: number | null,
) {
  if (allintitleCount == null || searchVolume == null || searchVolume <= 0) {
    return null;
  }
  return allintitleCount / searchVolume;
}

function clampScore(value: number) {
  return Math.max(0, Math.min(100, Math.round(value)));
}

/** Difficulty contribution (0-100): smaller KGR = easier to rank. */
function kgrDifficultyScore(
  kgr: number | null,
  keywordDifficulty: number | null,
) {
  if (kgr == null) return keywordDifficulty ?? 50;
  if (kgr <= 0.25) return 10;
  if (kgr <= 1) return 25 + ((kgr - 0.25) / 0.75) * 35;
  return Math.min(100, 60 + ((kgr - 1) / 4) * 40);
}

/** SERP & Content Difficulty (0-100): smaller means weaker competition. */
export function calculateContentScore(input: {
  kgr: number | null;
  titleMatches: number;
  weakSerpCount: number;
  keywordDifficulty: number | null;
  serpCount?: number;
  medianDomainRank?: number | null;
}) {
  const denom = Math.max(1, Math.min(10, input.serpCount ?? 10));
  const kgrDiff = kgrDifficultyScore(input.kgr, input.keywordDifficulty);
  const titleStrength = (Math.min(denom, input.titleMatches) / denom) * 100;
  const serpStrength =
    ((denom - Math.min(denom, input.weakSerpCount)) / denom) * 100;
  const kd = input.keywordDifficulty ?? 50;

  if (input.medianDomainRank != null) {
    return clampScore(
      kgrDiff * 0.25 +
        titleStrength * 0.25 +
        serpStrength * 0.25 +
        input.medianDomainRank * 0.15 +
        kd * 0.1,
    );
  }
  return clampScore(
    kgrDiff * 0.3 + titleStrength * 0.25 + serpStrength * 0.25 + kd * 0.2,
  );
}

/** Backlink & Authority Difficulty (0-100): smaller means weaker sites. */
export function calculateLinkScore(input: {
  medianPageRank: number | null;
  medianDomainRank: number | null;
  medianReferringDomains: number | null;
  weakSerpCount: number;
  medianSpamScore: number | null;
  serpCount?: number;
}) {
  const denom = Math.max(1, Math.min(10, input.serpCount ?? 10));
  const pageDiff = input.medianPageRank ?? 50;
  const domainDiff = input.medianDomainRank ?? 50;
  const referringDiff =
    input.medianReferringDomains == null
      ? 50
      : Math.min(100, (Math.log10(input.medianReferringDomains + 1) / 3) * 100);
  const serpStrength =
    ((denom - Math.min(denom, input.weakSerpCount)) / denom) * 100;
  const spamDiscount = Math.max(0, (input.medianSpamScore ?? 0) - 30) * 0.2;
  return clampScore(
    pageDiff * 0.3 +
      domainDiff * 0.3 +
      referringDiff * 0.25 +
      serpStrength * 0.15 -
      spamDiscount,
  );
}

/** Overall Difficulty Score (0-100): smaller means easier to outrank. */
export function calculateTotalScore(
  contentScore: number,
  linkScore: number | null,
) {
  return linkScore == null
    ? contentScore
    : clampScore(contentScore * 0.6 + linkScore * 0.4);
}

export function opportunityLabel(
  score: number,
): KeywordResearchProRow["opportunity"] {
  if (score <= 24) return "Very easy";
  if (score <= 44) return "Easy";
  if (score <= 64) return "Possible";
  return "Competitive";
}

export function median(values: Array<number | null>) {
  const numbers = values.filter((value): value is number => value != null);
  if (numbers.length === 0) return null;
  numbers.sort((left, right) => left - right);
  const midpoint = Math.floor(numbers.length / 2);
  return numbers.length % 2 === 0
    ? (numbers[midpoint - 1] + numbers[midpoint]) / 2
    : numbers[midpoint];
}

export function estimateKeywordResearchProCost(
  keywordCount: number,
  mode: KeywordResearchProMode,
  billingMode: KeywordResearchProBillingMode,
) {
  // Conservative live endpoint estimates; actual credit deductions always use
  // DataForSEO's task-level cost response.
  const keywordOverview = 0.0201;
  const pageOneSerps = keywordCount * 0.002;
  const allintitleSerps = keywordCount * 0.01;
  // Basic mode runs 1 bulk_ranks call across unique SERP domains (~$0.02 total)
  // to populate DA/DR and low-DA Weak Spot detection.
  const backlinkBulkCalls = mode === "full" ? 4 * 0.0205 : 0.0205;
  const raw =
    keywordOverview + pageOneSerps + allintitleSerps + backlinkBulkCalls;
  const seoToolCharge =
    billingMode === "standard"
      ? raw * SEO_DATA_COST_MARKUP
      : raw * SEO_DATA_BYOK_FEE_MULTIPLIER;
  const totalOutlay =
    billingMode === "standard" ? seoToolCharge : raw + seoToolCharge;
  return {
    raw: Math.round(raw * 100000) / 100000,
    seoToolCharge: Math.round(seoToolCharge * 100000) / 100000,
    totalOutlay: Math.round(totalOutlay * 100000) / 100000,
  };
}
