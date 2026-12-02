import type { createDataforseoClient } from "@/server/lib/dataforseo/client";
import {
  extractRegistrableDomain,
  isSharedHostingPlatform,
  isWeakForumOrUgcSite,
  WEAK_DOMAIN_RANK_THRESHOLD,
  type KeywordResearchProCompetitor,
  type KeywordResearchProMode,
  type WeakSpotReason,
} from "@/shared/keyword-research-pro";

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

function metricMap<T extends MetricItem>(items: T[]) {
  return new Map(items.map((item) => [targetKey(item.target), item]));
}

function numberMetric(item: MetricItem | undefined, key: string) {
  const value = item?.[key];
  return typeof value === "number" ? value : null;
}

function resolveDomainRank(
  maps: BulkMetricMaps,
  domain: string | null | undefined,
): number | null {
  const hostKey = normalizedDomain(domain);
  if (!hostKey) return null;
  const hostRank = numberMetric(maps.ranks.get(hostKey), "rank");
  if (isSharedHostingPlatform(hostKey)) return hostRank;
  const rootKey = extractRegistrableDomain(hostKey);
  const rootRank =
    rootKey && rootKey !== hostKey
      ? numberMetric(maps.ranks.get(rootKey), "rank")
      : null;
  if (hostRank != null && rootRank != null) {
    return Math.max(hostRank, rootRank);
  }
  return rootRank ?? hostRank;
}

export function enrichCompetitors(
  competitors: Array<
    Pick<
      KeywordResearchProCompetitor,
      | "position"
      | "title"
      | "websiteName"
      | "url"
      | "domain"
      | "exactTitleMatch"
      | "isWeak"
      | "weakReasons"
    >
  >,
  maps: BulkMetricMaps,
  mode: KeywordResearchProMode = "full",
): KeywordResearchProCompetitor[] {
  return competitors.map((competitor) => {
    const urlKey = targetKey(competitor.url);
    const domainRank = resolveDomainRank(maps, competitor.domain);
    const isFull = mode === "full";
    const pageRank = isFull
      ? numberMetric(maps.ranks.get(urlKey), "rank")
      : null;
    const backlinksCount = isFull
      ? numberMetric(maps.backlinks.get(urlKey), "backlinks")
      : null;
    const referringDomainCount = isFull
      ? numberMetric(maps.referringDomains.get(urlKey), "referring_domains")
      : null;
    const spamScore = isFull
      ? numberMetric(maps.spamScores.get(urlKey), "spam_score")
      : null;
    const trustProxy =
      isFull && domainRank != null
        ? Math.round(domainRank * (1 - Math.min(100, spamScore ?? 0) / 100))
        : null;

    const weakReasons: WeakSpotReason[] = [];
    if (isWeakForumOrUgcSite(competitor.domain, competitor.url)) {
      weakReasons.push("forum");
    }
    const spamOk = (spamScore ?? 0) <= 50;
    if (
      domainRank != null &&
      domainRank <= WEAK_DOMAIN_RANK_THRESHOLD &&
      spamOk
    ) {
      weakReasons.push("low_da");
    } else if (
      isFull &&
      spamOk &&
      (domainRank == null || domainRank <= 45) &&
      ((pageRank != null && pageRank <= 15) ||
        (referringDomainCount != null && referringDomainCount <= 5))
    ) {
      weakReasons.push("low_links");
    }

    return {
      ...competitor,
      pageRank,
      domainRank,
      backlinks: backlinksCount,
      referringDomains: referringDomainCount,
      spamScore,
      trustProxy,
      isWeak: weakReasons.length > 0,
      weakReasons,
    };
  });
}

export async function fetchBulkBacklinkMaps(
  client: ReturnType<typeof createDataforseoClient>,
  competitors: Array<Pick<KeywordResearchProCompetitor, "url" | "domain">>,
  mode: KeywordResearchProMode = "full",
): Promise<BulkMetricMaps> {
  const creditFeature = "keyword_research" as const;
  const urls = [
    ...new Set(
      competitors
        .map((competitor) => competitor.url)
        .filter((value): value is string => Boolean(value)),
    ),
  ];
  const domainSet = new Set<string>();
  for (const competitor of competitors) {
    const host = normalizedDomain(competitor.domain);
    if (!host) continue;
    domainSet.add(host);
    if (!isSharedHostingPlatform(host)) {
      const root = extractRegistrableDomain(host);
      if (root) domainSet.add(root);
    }
  }
  const domains = [...domainSet];

  if (mode === "basic") {
    if (domains.length === 0) return EMPTY_BULK_MAPS;
    const ranksRaw = await client.backlinks.bulkRanks({
      targets: domains.slice(0, 1000),
      creditFeature,
    });
    return {
      ...EMPTY_BULK_MAPS,
      ranks: metricMap(ranksRaw),
    };
  }

  if (urls.length === 0 && domains.length === 0) return EMPTY_BULK_MAPS;
  const rankTargets = [...new Set([...urls, ...domains])].slice(0, 1000);
  const urlTargets = urls.slice(0, 1000);

  const [ranksRaw, backlinksRaw, spamRaw, referringRaw] = await Promise.all([
    client.backlinks.bulkRanks({ targets: rankTargets, creditFeature }),
    urlTargets.length > 0
      ? client.backlinks.bulkBacklinks({ targets: urlTargets, creditFeature })
      : Promise.resolve([]),
    urlTargets.length > 0
      ? client.backlinks.bulkSpamScores({ targets: urlTargets, creditFeature })
      : Promise.resolve([]),
    urlTargets.length > 0
      ? client.backlinks.bulkReferringDomains({
          targets: urlTargets,
          creditFeature,
        })
      : Promise.resolve([]),
  ]);

  return {
    ranks: metricMap(ranksRaw),
    backlinks: metricMap(backlinksRaw),
    spamScores: metricMap(spamRaw),
    referringDomains: metricMap(referringRaw),
  };
}
