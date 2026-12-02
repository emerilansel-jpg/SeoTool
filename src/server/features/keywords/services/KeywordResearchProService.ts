import type { BillingCustomerContext } from "@/server/billing/subscription";
import { createDataforseoClient } from "@/server/lib/dataforseo/client";
import {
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
  buildProRowFromParts,
  EMPTY_BULK_MAPS,
  enrichCompetitors,
  fetchBulkBacklinkMaps,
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
      methodologyVersion: "krp-v1",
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
    const allCompetitors = input.rows.flatMap((row) => row.competitors);
    const bulkMaps = await fetchBulkBacklinkMaps(client, allCompetitors);
    return input.rows.map((row) => {
      const competitors = enrichCompetitors(row.competitors, bulkMaps);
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
      const linkScore = calculateLinkScore({
        medianPageRank,
        medianDomainRank,
        medianReferringDomains,
        weakSerpCount: row.weakSerpCount,
        medianSpamScore,
      });
      const totalScore = calculateTotalScore(row.contentScore, linkScore);
      return {
        keyword: row.keyword,
        competitors,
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

    const bulkMaps =
      input.mode === "full"
        ? await fetchBulkBacklinkMaps(
            client,
            serpEntries.flatMap((entry) => entry.competitors),
          )
        : EMPTY_BULK_MAPS;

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
      rows: rows.toSorted((left, right) => right.totalScore - left.totalScore),
      estimatedRawCostUsd: costs.raw,
      estimatedSeoToolChargeUsd: costs.seoToolCharge,
      estimatedTotalOutlayUsd: costs.totalOutlay,
      methodologyVersion: "krp-v1",
    };
  },
};
