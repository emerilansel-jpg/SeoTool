import type { createDataforseoClient } from "@/server/lib/dataforseo/client";
import { DataforseoChargedTaskError } from "@/server/lib/dataforseo/envelope";
import type { KeywordOverviewItem } from "@/server/lib/dataforseo/labs";
import type { SerpLiveItem } from "@/server/lib/dataforseo/serp";
import { resolveSerpItemTarget } from "@/server/lib/dataforseo/serp-target";
import { AppError } from "@/server/lib/errors";
import { normalizeIntent } from "@/shared/keyword-intent";
import {
  calculateContentScore,
  calculateKgr,
  calculateLinkScore,
  calculateTotalScore,
  isWeakForumOrUgcSite,
  median,
  opportunityLabel,
  titleContainsKeyword,
  type KeywordResearchProCompetitor,
  type KeywordResearchProMode,
  type KeywordResearchProRow,
  type KeywordResearchProSerpChunkItem,
  type KeywordResearchProSerpStatus,
  type WeakSpotReason,
} from "@/shared/keyword-research-pro";
import type { MonthlySearch } from "@/types/keywords";
import {
  enrichCompetitors,
  type BulkMetricMaps,
} from "./keywordResearchProBacklinks";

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
      const resolved = resolveSerpItemTarget(item);
      const exactTitleMatch = titleContainsKeyword(item.title ?? null, keyword);
      const isForum = isWeakForumOrUgcSite(resolved.domain, resolved.url);
      const weakReasons: WeakSpotReason[] = isForum ? ["forum"] : [];
      return {
        position: item.rank_group ?? item.rank_absolute ?? index + 1,
        title: item.title ?? null,
        websiteName: resolved.websiteName,
        url: resolved.url,
        domain: resolved.domain,
        exactTitleMatch,
        pageRank: null,
        domainRank: null,
        backlinks: null,
        referringDomains: null,
        spamScore: null,
        trustProxy: null,
        isWeak: isForum,
        weakReasons,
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
    serpStatus !== "pending"
      ? enrichCompetitors(baseCompetitors, bulkMaps, mode)
      : baseCompetitors;
  const titleMatches = competitors.filter((c) => c.exactTitleMatch).length;
  const weakSerpCount = competitors.filter((c) => c.isWeak).length;
  const medianDomainRank = median(competitors.map((c) => c.domainRank));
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
          serpCount: competitors.length || 10,
          medianDomainRank,
        });
  const medianPageRank = median(competitors.map((c) => c.pageRank));
  const medianReferringDomains = median(
    competitors.map((c) => c.referringDomains),
  );
  const medianSpamScore = median(competitors.map((c) => c.spamScore));
  const linkScore =
    mode === "full" && serpStatus !== "pending"
      ? calculateLinkScore({
          medianPageRank,
          medianDomainRank,
          medianReferringDomains,
          weakSerpCount,
          medianSpamScore,
          serpCount: competitors.length || 10,
        })
      : null;
  const totalScore =
    serpStatus === "pending" ? 0 : calculateTotalScore(contentScore, linkScore);
  const trend: MonthlySearch[] = (
    overview?.keyword_info?.monthly_searches ?? []
  ).flatMap((item) =>
    typeof item.year === "number" &&
    typeof item.month === "number" &&
    typeof item.search_volume === "number"
      ? [
          {
            year: item.year,
            month: item.month,
            searchVolume: item.search_volume,
          },
        ]
      : [],
  );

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
