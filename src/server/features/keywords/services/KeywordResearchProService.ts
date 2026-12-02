import type { BillingCustomerContext } from "@/server/billing/subscription";
import { createDataforseoClient } from "@/server/lib/dataforseo/client";
import {
  calculateContentScore,
  calculateLinkScore,
  calculateTotalScore,
  estimateKeywordResearchProCost,
  median,
  opportunityLabel,
  type KeywordResearchProBacklinkEnrichment,
  type KeywordResearchProBillingMode,
  type KeywordResearchProResult,
  type KeywordResearchProSerpChunkItem,
} from "@/shared/keyword-research-pro";
import type {
  KeywordResearchProBacklinksInput,
  ResolvedKeywordResearchProInput,
  ResolvedKeywordResearchProSerpChunkInput,
} from "@/types/schemas/keyword-research-pro";
import {
  EMPTY_BULK_MAPS,
  enrichCompetitors,
  fetchBulkBacklinkMaps,
} from "./keywordResearchProBacklinks";
import {
  buildProRowFromParts,
  fetchSerpChunkEntry,
  mapWithConcurrency,
} from "./keywordResearchProHelpers";

function normalizeCredential(value: string | undefined) {
  if (!value) return undefined;
  return value.includes(":") ? btoa(value) : value;
}

function createProClient(
  customer: BillingCustomerContext,
  billingMode: KeywordResearchProBillingMode,
  byokCredential?: string,
) {
  return createDataforseoClient(customer, {
    billingMode,
    apiKey: normalizeCredential(byokCredential),
    skipQuota: true,
  });
}

export const KeywordResearchProService = {
  async researchOverview(
    input: ResolvedKeywordResearchProInput,
    customer: BillingCustomerContext,
  ): Promise<KeywordResearchProResult> {
    const client = createProClient(
      customer,
      input.billingMode,
      input.byokCredential,
    );
    const keywordOverview = await client.labs.keywordOverview({
      keywords: input.keywords,
      locationCode: input.locationCode,
      languageCode: input.languageCode,
      includeSerpInfo: true,
      creditFeature: "keyword_research",
      quotaUnits: input.keywords.length,
    });
    const overviewByKeyword = new Map(
      keywordOverview.map((item) => [item.keyword?.toLocaleLowerCase(), item]),
    );
    const rows = input.keywords.map((keyword) =>
      buildProRowFromParts({
        keyword,
        overview: overviewByKeyword.get(keyword.toLocaleLowerCase()),
        serp: undefined,
        mode: input.mode,
        bulkMaps: EMPTY_BULK_MAPS,
        serpStatus: "pending",
      }),
    );
    const costs = estimateKeywordResearchProCost(
      input.keywords.length,
      input.mode,
      input.billingMode,
    );
    return {
      mode: input.mode,
      billingMode: input.billingMode,
      locationCode: input.locationCode,
      languageCode: input.languageCode,
      rows,
      estimatedRawCostUsd: costs.raw,
      estimatedSeoToolChargeUsd: costs.seoToolCharge,
      estimatedTotalOutlayUsd: costs.totalOutlay,
      methodologyVersion: "krp-v2",
    };
  },

  async researchSerpChunk(
    input: ResolvedKeywordResearchProSerpChunkInput,
    customer: BillingCustomerContext,
  ): Promise<KeywordResearchProSerpChunkItem[]> {
    const client = createProClient(
      customer,
      input.billingMode,
      input.byokCredential,
    );
    return mapWithConcurrency(input.keywords, 3, (keyword) =>
      fetchSerpChunkEntry(client, {
        keyword,
        locationCode: input.locationCode,
        languageCode: input.languageCode,
      }),
    );
  },

  async enrichBacklinks(
    input: KeywordResearchProBacklinksInput,
    customer: BillingCustomerContext,
  ): Promise<KeywordResearchProBacklinkEnrichment[]> {
    const client = createProClient(
      customer,
      input.billingMode,
      input.byokCredential,
    );
    const mode = input.mode ?? "full";
    const allCompetitors = input.rows.flatMap((row) => row.competitors);
    const bulkMaps = await fetchBulkBacklinkMaps(client, allCompetitors, mode);
    return input.rows.map((row) => {
      const competitors = enrichCompetitors(row.competitors, bulkMaps, mode);
      const titleMatches = competitors.filter((c) => c.exactTitleMatch).length;
      const weakSerpCount = competitors.filter((c) => c.isWeak).length;
      const medianPageRank = median(competitors.map((c) => c.pageRank));
      const medianDomainRank = median(competitors.map((c) => c.domainRank));
      const medianReferringDomains = median(
        competitors.map((c) => c.referringDomains),
      );
      const medianSpamScore = median(competitors.map((c) => c.spamScore));
      const contentScore = calculateContentScore({
        kgr: row.kgr ?? null,
        titleMatches,
        weakSerpCount,
        keywordDifficulty: row.keywordDifficulty ?? null,
        serpCount: competitors.length || 10,
        medianDomainRank,
      });
      const linkScore =
        mode === "full"
          ? calculateLinkScore({
              medianPageRank,
              medianDomainRank,
              medianReferringDomains,
              weakSerpCount,
              medianSpamScore,
              serpCount: competitors.length || 10,
            })
          : null;
      const totalScore = calculateTotalScore(contentScore, linkScore);
      return {
        keyword: row.keyword,
        competitors,
        weakSerpCount,
        contentScore,
        medianPageRank,
        medianDomainRank,
        medianReferringDomains,
        medianSpamScore,
        linkScore,
        totalScore,
        opportunity: opportunityLabel(totalScore),
      };
    });
  },

  async research(
    input: ResolvedKeywordResearchProInput,
    customer: BillingCustomerContext,
  ): Promise<KeywordResearchProResult> {
    const client = createProClient(
      customer,
      input.billingMode,
      input.byokCredential,
    );
    const keywordOverview = await client.labs.keywordOverview({
      keywords: input.keywords,
      locationCode: input.locationCode,
      languageCode: input.languageCode,
      includeSerpInfo: true,
      creditFeature: "keyword_research",
      quotaUnits: input.keywords.length,
    });

    const serpEntries = await mapWithConcurrency(input.keywords, 5, (keyword) =>
      fetchSerpChunkEntry(client, {
        keyword,
        locationCode: input.locationCode,
        languageCode: input.languageCode,
      }),
    );

    const serpByKeyword = new Map(
      serpEntries.map((entry) => [entry.keyword.toLocaleLowerCase(), entry]),
    );

    const bulkMaps = await fetchBulkBacklinkMaps(
      client,
      serpEntries.flatMap((entry) => entry.competitors),
      input.mode,
    );

    const overviewByKeyword = new Map(
      keywordOverview.map((item) => [item.keyword?.toLocaleLowerCase(), item]),
    );

    const rows = input.keywords.map((keyword) => {
      const serp = serpByKeyword.get(keyword.toLocaleLowerCase());
      return buildProRowFromParts({
        keyword,
        overview: overviewByKeyword.get(keyword.toLocaleLowerCase()),
        serp,
        mode: input.mode,
        bulkMaps,
        serpStatus: serp?.serpStatus ?? "failed",
      });
    });

    const costs = estimateKeywordResearchProCost(
      input.keywords.length,
      input.mode,
      input.billingMode,
    );
    return {
      mode: input.mode,
      billingMode: input.billingMode,
      locationCode: input.locationCode,
      languageCode: input.languageCode,
      rows: rows.toSorted((left, right) => left.totalScore - right.totalScore),
      estimatedRawCostUsd: costs.raw,
      estimatedSeoToolChargeUsd: costs.seoToolCharge,
      estimatedTotalOutlayUsd: costs.totalOutlay,
      methodologyVersion: "krp-v2",
    };
  },
};
