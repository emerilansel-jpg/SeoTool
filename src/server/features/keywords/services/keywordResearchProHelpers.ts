import type { createDataforseoClient } from "@/server/lib/dataforseo/client";
import { DataforseoChargedTaskError } from "@/server/lib/dataforseo/envelope";
import type { KeywordOverviewItem } from "@/server/lib/dataforseo/labs";
import type { SerpLiveItem } from "@/server/lib/dataforseo/serp";
import { AppError } from "@/server/lib/errors";
import { normalizeIntent } from "@/shared/keyword-intent";
import {
  calculateContentScore,
  calculateKgr,
  calculateLinkScore,
  calculateTotalScore,
  median,
  opportunityLabel,
  titleContainsKeyword,
  type KeywordResearchProCompetitor,
  type KeywordResearchProMode,
  type KeywordResearchProRow,
  type KeywordResearchProSerpChunkItem,
  type KeywordResearchProSerpStatus,
} from "@/shared/keyword-research-pro";
import type { MonthlySearch } from "@/types/keywords";

const WEAK_CONTENT_DOMAINS = new Set([
  "reddit.com",
  "quora.com",
  "medium.com",
  "pinterest.com",
  "facebook.com",
  "linkedin.com",
  "youtube.com",
  "tripadvisor.com",
]);

export type MetricItem = { target: string; [key: string]: unknown };

export type BulkMetricMaps = {
  ranks: Map<string, MetricItem>;
  backlinks: Map<string, MetricItem>;
  spamScores: Map<string, MetricItem>;
  referringDomains: Map<string, MetricItem>;
};

export const EMPTY_BULK_MAPS: BulkMetricMaps = {
  ranks: new Map(),
  backlinks: new Map(),
  spamScores: new Map(),
  referringDomains: new Map(),
};

function targetKey(value: string | null | undefined) {
  return value?.trim().toLocaleLowerCase().replace(/\/$/, "") ?? "";
}

function normalizedDomain(value: string | null | undefined) {
  return targetKey(value).replace(/^www\./, "");
}

function isWeakContentDomain(domain: string | null | undefined) {
  const normalized = normalizedDomain(domain);
  return [...WEAK_CONTENT_DOMAINS].some(
    (candidate) =>
      normalized === candidate || normalized.endsWith(`.${candidate}`),
  );
}

function metricMap<T extends MetricItem>(items: T[]) {
  return new Map(items.map((item) => [targetKey(item.target), item]));
}

function numberMetric(item: MetricItem | undefined, key: string) {
  const value = item?.[key];
  return typeof value === "number" ? value : null;
}

function isFatalProError(error: unknown): boolean {
  if (!(error instanceof AppError)) return false;
  if (error instanceof DataforseoChargedTaskError) return false;
  return (
    error.code === "INSUFFICIENT_CREDITS" ||
    error.code === "PAYMENT_REQUIRED" ||
    error.code === "VALIDATION_ERROR" ||
    error.code === "RATE_LIMITED"
  );
}

function isRetryableSerpError(error: unknown): boolean {
  if (error instanceof DataforseoChargedTaskError) {
    return error.billing.costUsd <= 0 && !error.isInvalidField;
  }
  return false;
}

async function runSerpWithRetry<T>(execute: () => Promise<T>): Promise<T> {
  try {
    return await execute();
  } catch (error) {
    if (!isRetryableSerpError(error)) throw error;
    await new Promise((resolve) => setTimeout(resolve, 250));
    return execute();
  }
}

export async function mapWithConcurrency<T, R>(
  values: T[],
  limit: number,
  execute: (value: T) => Promise<R>,
) {
  const results: R[] = [];
  let nextIndex = 0;
  async function worker() {
    while (nextIndex < values.length) {
      const index = nextIndex++;
      results[index] = await execute(values[index]);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(limit, values.length) }, () => worker()),
  );
  return results;
}

function buildBasicCompetitors(
  keyword: string,
  items: SerpLiveItem[],
): KeywordResearchProCompetitor[] {
  return items
    .filter((item) => item.type === "organic")
    .slice(0, 10)
    .map((item, index) => {
      const exactTitleMatch = titleContainsKeyword(item.title ?? null, keyword);
      return {
        position: item.rank_group ?? item.rank_absolute ?? index + 1,
        title: item.title ?? null,
        url: item.url ?? null,
        domain: item.domain ?? null,
        exactTitleMatch,
        pageRank: null,
        domainRank: null,
        backlinks: null,
        referringDomains: null,
        spamScore: null,
        trustProxy: null,
        isWeak: !exactTitleMatch || isWeakContentDomain(item.domain),
      };
    });
}

export function enrichCompetitors(
  competitors: Array<
    Pick<
      KeywordResearchProCompetitor,
      "position" | "title" | "url" | "domain" | "exactTitleMatch" | "isWeak"
    >
  >,
  maps: BulkMetricMaps,
): KeywordResearchProCompetitor[] {
  return competitors.map((competitor) => {
    const urlKey = targetKey(competitor.url);
    const domainKey = normalizedDomain(competitor.domain);
    const pageRank = numberMetric(maps.ranks.get(urlKey), "rank");
    const domainRank = numberMetric(maps.ranks.get(domainKey), "rank");
    const backlinksCount = numberMetric(
      maps.backlinks.get(urlKey),
      "backlinks",
    );
    const referringDomainCount = numberMetric(
      maps.referringDomains.get(urlKey),
      "referring_domains",
    );
    const spamScore = numberMetric(maps.spamScores.get(urlKey), "spam_score");
    const trustProxy =
      domainRank == null
        ? null
        : Math.round(domainRank * (1 - Math.min(100, spamScore ?? 0) / 100));
    const hasWeakLinks =
      (pageRank != null && pageRank <= 20) ||
      (domainRank != null && domainRank <= 30) ||
      (referringDomainCount != null && referringDomainCount <= 10);
    return {
      ...competitor,
      pageRank,
      domainRank,
      backlinks: backlinksCount,
      referringDomains: referringDomainCount,
      spamScore,
      trustProxy,
      // High-spam pages are not treated as legitimate weak competitors.
      isWeak: competitor.isWeak || (hasWeakLinks && (spamScore ?? 0) <= 50),
    };
  });
}

export async function fetchSerpChunkEntry(
  client: ReturnType<typeof createDataforseoClient>,
  params: {
    keyword: string;
    locationCode: number;
    languageCode: string;
  },
): Promise<KeywordResearchProSerpChunkItem> {
  const creditFeature = "keyword_research" as const;
  const [serpResult, allintitleResult] = await Promise.allSettled([
    runSerpWithRetry(() =>
      client.serp.competition({
        keyword: params.keyword,
        locationCode: params.locationCode,
        languageCode: params.languageCode,
        creditFeature,
      }),
    ),
    runSerpWithRetry(() =>
      client.serp.competition({
        keyword: `allintitle:"${params.keyword.replaceAll('"', "")}"`,
        locationCode: params.locationCode,
        languageCode: params.languageCode,
        creditFeature,
      }),
    ),
  ]);

  if (serpResult.status === "rejected" && isFatalProError(serpResult.reason)) {
    throw serpResult.reason;
  }
  if (
    allintitleResult.status === "rejected" &&
    isFatalProError(allintitleResult.reason)
  ) {
    throw allintitleResult.reason;
  }

  if (serpResult.status === "rejected") {
    console.warn(
      `[KRP] SERP fetch failed for "${params.keyword}":`,
      serpResult.reason,
    );
  }
  if (allintitleResult.status === "rejected") {
    console.warn(
      `[KRP] Allintitle fetch failed for "${params.keyword}":`,
      allintitleResult.reason,
    );
  }

  const serpOk = serpResult.status === "fulfilled";
  const allintitleOk = allintitleResult.status === "fulfilled";
  const serpStatus: KeywordResearchProSerpChunkItem["serpStatus"] =
    serpOk && allintitleOk
      ? "ready"
      : !serpOk && !allintitleOk
        ? "failed"
        : "partial";

  return {
    keyword: params.keyword,
    allintitleCount: allintitleOk
      ? allintitleResult.value.seResultsCount
      : null,
    competitors: serpOk
      ? buildBasicCompetitors(params.keyword, serpResult.value.items)
      : [],
    serpStatus,
  };
}

export async function fetchBulkBacklinkMaps(
  client: ReturnType<typeof createDataforseoClient>,
  competitors: Array<Pick<KeywordResearchProCompetitor, "url" | "domain">>,
): Promise<BulkMetricMaps> {
  const creditFeature = "keyword_research" as const;
  const urls = [
    ...new Set(
      competitors
        .map((competitor) => competitor.url)
        .filter((value): value is string => Boolean(value)),
    ),
  ];
  const domains = [
    ...new Set(
      competitors
        .map((competitor) => normalizedDomain(competitor.domain))
        .filter(Boolean),
    ),
  ];
  if (urls.length === 0) return EMPTY_BULK_MAPS;

  const [ranksRaw, backlinksRaw, spamRaw, referringRaw] = await Promise.all([
    client.backlinks.bulkRanks({
      targets: [...urls, ...domains],
      creditFeature,
    }),
    client.backlinks.bulkBacklinks({
      targets: urls,
      creditFeature,
    }),
    client.backlinks.bulkSpamScores({
      targets: urls,
      creditFeature,
    }),
    client.backlinks.bulkReferringDomains({
      targets: urls,
      creditFeature,
    }),
  ]);

  return {
    ranks: metricMap(ranksRaw),
    backlinks: metricMap(backlinksRaw),
    spamScores: metricMap(spamRaw),
    referringDomains: metricMap(referringRaw),
  };
}

export function buildProRowFromParts(params: {
  keyword: string;
  overview: KeywordOverviewItem | undefined;
  serp: KeywordResearchProSerpChunkItem | undefined;
  mode: KeywordResearchProMode;
  bulkMaps: BulkMetricMaps;
  serpStatus: KeywordResearchProSerpStatus;
}): KeywordResearchProRow {
  const { keyword, overview, serp, mode, bulkMaps, serpStatus } = params;
  const searchVolume = overview?.keyword_info?.search_volume ?? null;
  const allintitleCount = serp?.allintitleCount ?? null;
  const kgr = calculateKgr(allintitleCount, searchVolume);
  const baseCompetitors = serp?.competitors ?? [];
  const competitors =
    mode === "full" && serpStatus !== "pending"
      ? enrichCompetitors(baseCompetitors, bulkMaps)
      : baseCompetitors;
  const titleMatches = competitors.filter(
    (competitor) => competitor.exactTitleMatch,
  ).length;
  const weakSerpCount = competitors.filter(
    (competitor) => competitor.isWeak,
  ).length;
  const keywordDifficulty =
    overview?.keyword_properties?.keyword_difficulty ?? null;
  const contentScore =
    serpStatus === "pending"
      ? 0
      : calculateContentScore({
          kgr,
          titleMatches,
          weakSerpCount,
          keywordDifficulty,
        });
  const medianPageRank = median(
    competitors.map((competitor) => competitor.pageRank),
  );
  const medianDomainRank = median(
    competitors.map((competitor) => competitor.domainRank),
  );
  const medianReferringDomains = median(
    competitors.map((competitor) => competitor.referringDomains),
  );
  const medianSpamScore = median(
    competitors.map((competitor) => competitor.spamScore),
  );
  const linkScore =
    mode === "full" && serpStatus !== "pending"
      ? calculateLinkScore({
          medianPageRank,
          medianDomainRank,
          medianReferringDomains,
          weakSerpCount,
          medianSpamScore,
        })
      : null;
  const totalScore =
    serpStatus === "pending" ? 0 : calculateTotalScore(contentScore, linkScore);
  const trend: MonthlySearch[] = (
    overview?.keyword_info?.monthly_searches ?? []
  ).map((entry) => ({
    year: entry.year ?? 0,
    month: entry.month ?? 0,
    searchVolume: entry.search_volume ?? 0,
  }));

  return {
    keyword,
    searchVolume,
    trend,
    cpc: overview?.keyword_info?.cpc ?? null,
    competition: overview?.keyword_info?.competition ?? null,
    keywordDifficulty,
    intent: normalizeIntent(overview?.search_intent_info?.main_intent),
    allintitleCount,
    kgr,
    titleMatches,
    weakSerpCount,
    contentScore,
    linkScore,
    totalScore,
    opportunity: opportunityLabel(totalScore),
    medianPageRank,
    medianDomainRank,
    medianReferringDomains,
    medianSpamScore,
    competitors,
    serpStatus,
  };
}
