import type { SortDir } from "@/client/features/keywords/components";
import { matchesCommonKeywordFilters } from "@/client/features/keywords/hooks/useKeywordFiltering";
import {
  EMPTY_FILTERS,
  type KeywordFilterValues,
} from "@/client/features/keywords/keywordResearchTypes";
import { buildCsv, type CsvValue, downloadCsv } from "@/client/lib/csv";
import {
  calculateContentScore,
  calculateKgr,
  opportunityLabel,
  type KeywordResearchProBacklinkEnrichment,
  type KeywordResearchProResult,
  type KeywordResearchProRow,
  type KeywordResearchProSerpChunkItem,
} from "@/shared/keyword-research-pro";
import type { SaveKeywordsInput } from "@/types/schemas/keywords";

export type ProSortField =
  | "keyword"
  | "searchVolume"
  | "cpc"
  | "competition"
  | "keywordDifficulty"
  | "kgr"
  | "allintitleCount"
  | "weakSerpCount"
  | "contentScore"
  | "linkScore"
  | "totalScore";

export type ProOpportunity = KeywordResearchProRow["opportunity"];

export const PRO_OPPORTUNITY_ORDER: readonly ProOpportunity[] = [
  "Very easy",
  "Easy",
  "Possible",
  "Competitive",
];

const PRO_OPPORTUNITY_SET = new Set<string>(PRO_OPPORTUNITY_ORDER);

export type ProFilterValues = KeywordFilterValues & {
  maxKgr: string;
  maxScore: string;
  opportunities: string;
};

export const EMPTY_PRO_FILTERS: ProFilterValues = {
  ...EMPTY_FILTERS,
  maxKgr: "",
  maxScore: "",
  opportunities: "",
};

export function parseOpportunityFilter(value: string): ProOpportunity[] {
  if (!value) return [];
  const selected = new Set(
    value
      .split(",")
      .map((part) => part.trim())
      .filter((part): part is ProOpportunity => PRO_OPPORTUNITY_SET.has(part)),
  );
  return PRO_OPPORTUNITY_ORDER.filter((item) => selected.has(item));
}

export function toggleOpportunityFilter(
  value: string,
  opportunity: ProOpportunity,
): string {
  const selected = new Set(parseOpportunityFilter(value));
  if (selected.has(opportunity)) {
    selected.delete(opportunity);
  } else {
    selected.add(opportunity);
  }
  return PRO_OPPORTUNITY_ORDER.filter((item) => selected.has(item)).join(",");
}

export function countActiveProFilters(filters: ProFilterValues): number {
  return Object.values(filters).filter((value) => value.trim() !== "").length;
}

function parseFiniteFilterNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function compareNullableNumbers(
  left: number | null,
  right: number | null,
  dir: SortDir,
): number {
  if (left == null && right == null) return 0;
  if (left == null) return 1;
  if (right == null) return -1;
  return dir === "asc" ? left - right : right - left;
}

export function applyProKeywordFiltersAndSort(params: {
  rows: readonly KeywordResearchProRow[];
  filters: ProFilterValues;
  sortField: ProSortField;
  sortDir: SortDir;
}): KeywordResearchProRow[] {
  const selectedOpportunities = parseOpportunityFilter(
    params.filters.opportunities,
  );
  const maxKgr = parseFiniteFilterNumber(params.filters.maxKgr);
  const maxScore = parseFiniteFilterNumber(params.filters.maxScore);

  const filtered = params.rows.filter((row) => {
    if (!matchesCommonKeywordFilters(row, params.filters)) {
      return false;
    }
    if (maxKgr != null && (row.kgr == null || row.kgr > maxKgr)) {
      return false;
    }
    if (maxScore != null && row.totalScore > maxScore) {
      return false;
    }
    if (
      selectedOpportunities.length > 0 &&
      !selectedOpportunities.includes(row.opportunity)
    ) {
      return false;
    }
    return true;
  });

  const { sortField, sortDir } = params;
  return filtered.toSorted((left, right) => {
    if (sortField === "keyword") {
      return sortDir === "asc"
        ? left.keyword.localeCompare(right.keyword)
        : right.keyword.localeCompare(left.keyword);
    }
    return compareNullableNumbers(left[sortField], right[sortField], sortDir);
  });
}

export const KEYWORD_PRO_EXPORT_HEADERS = [
  "Keyword",
  "Volume",
  "CPC",
  "Competition",
  "KD",
  "Intent",
  "Allintitle",
  "KGR",
  "Title Matches",
  "Weak SERP",
  "SERP Diff",
  "Backlink Diff",
  "Difficulty Score",
  "Difficulty Tier",
  "Median PR",
  "Median DA",
  "Median Ref. Domains",
  "Median Spam",
];

export function keywordProExportRow(row: KeywordResearchProRow): CsvValue[] {
  return [
    row.keyword,
    row.searchVolume ?? "",
    row.cpc ?? "",
    row.competition ?? "",
    row.keywordDifficulty ?? "",
    row.intent,
    row.allintitleCount ?? "",
    row.kgr == null ? "" : Number(row.kgr.toFixed(3)),
    row.titleMatches,
    row.weakSerpCount,
    row.contentScore,
    row.linkScore ?? "",
    row.totalScore,
    row.opportunity,
    row.medianPageRank ?? "",
    row.medianDomainRank ?? "",
    row.medianReferringDomains ?? "",
    row.medianSpamScore ?? "",
  ];
}

export function downloadKeywordProCsv(rows: CsvValue[][]) {
  const formattedRows = rows.map((row) =>
    row.map((cell, index) =>
      (index === 2 || index === 3) && typeof cell === "number"
        ? cell.toFixed(2)
        : cell,
    ),
  );
  downloadCsv(
    "keyword-research-pro.csv",
    buildCsv(KEYWORD_PRO_EXPORT_HEADERS, formattedRows),
  );
}

export function buildProSaveKeywordsInput(params: {
  projectId: string;
  rows: readonly KeywordResearchProRow[];
  locationCode?: number;
  languageCode?: string;
}): SaveKeywordsInput {
  return {
    projectId: params.projectId,
    keywords: params.rows.map((row) => row.keyword),
    locationCode: params.locationCode,
    languageCode: params.languageCode,
    metrics: params.rows.map((row) => ({
      keyword: row.keyword,
      searchVolume:
        row.searchVolume == null
          ? null
          : Math.max(0, Math.round(row.searchVolume)),
      cpc: row.cpc == null ? null : Math.max(0, row.cpc),
      competition:
        row.competition == null
          ? null
          : Math.min(1, Math.max(0, row.competition)),
      keywordDifficulty:
        row.keywordDifficulty == null
          ? null
          : Math.min(100, Math.max(0, Math.round(row.keywordDifficulty))),
      intent: row.intent,
      monthlySearches: row.trend.filter(
        (entry) =>
          entry.year > 0 &&
          entry.month >= 1 &&
          entry.month <= 12 &&
          entry.searchVolume >= 0,
      ),
    })),
  };
}

export function formatKgr(kgr: number | null): string {
  if (kgr == null) return "—";
  return new Intl.NumberFormat(undefined, {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  }).format(kgr);
}

export function kgrToneClass(kgr: number | null): string {
  if (kgr == null) return "text-base-content/50";
  if (kgr <= 0.25) return "text-success font-semibold";
  if (kgr <= 1) return "text-warning font-semibold";
  return "text-base-content/75";
}

/** Smaller score = easier to outrank (matches Discover KD colors). */
export function opportunityScoreToneClass(score: number): string {
  if (score <= 24) return "text-success";
  if (score <= 44) return "text-primary";
  if (score <= 64) return "text-warning";
  return "text-error";
}

export function opportunityBadgeClass(opportunity: ProOpportunity): string {
  switch (opportunity) {
    case "Very easy":
      return "border-success/30 bg-success/15 text-success";
    case "Easy":
      return "border-primary/30 bg-primary/15 text-primary";
    case "Possible":
      return "border-warning/35 bg-warning/20 text-warning";
    case "Competitive":
      return "border-error/30 bg-error/15 text-error";
  }
}

export function chunkProKeywords(
  keywords: readonly string[],
  chunkSize = 3,
): string[][] {
  const chunks: string[][] = [];
  for (let i = 0; i < keywords.length; i += chunkSize) {
    chunks.push(keywords.slice(i, i + chunkSize));
  }
  return chunks;
}

export function mergeProSerpChunk(
  result: KeywordResearchProResult,
  chunkItems: readonly KeywordResearchProSerpChunkItem[],
): KeywordResearchProResult {
  const byKeyword = new Map(
    chunkItems.map((item) => [item.keyword.toLocaleLowerCase(), item]),
  );

  return {
    ...result,
    rows: result.rows.map((row) => {
      const update = byKeyword.get(row.keyword.toLocaleLowerCase());
      if (!update) return row;

      const allintitleCount = update.allintitleCount;
      const kgr = calculateKgr(allintitleCount, row.searchVolume);
      const titleMatches = update.competitors.filter(
        (competitor) => competitor.exactTitleMatch,
      ).length;
      const weakSerpCount = update.competitors.filter(
        (competitor) => competitor.isWeak,
      ).length;
      const contentScore = calculateContentScore({
        kgr,
        titleMatches,
        weakSerpCount,
        keywordDifficulty: row.keywordDifficulty,
        serpCount: update.competitors.length || 10,
      });

      return {
        ...row,
        allintitleCount,
        kgr,
        titleMatches,
        weakSerpCount,
        contentScore,
        totalScore: contentScore,
        opportunity: opportunityLabel(contentScore),
        competitors: update.competitors,
        serpStatus: update.serpStatus,
      };
    }),
  };
}

export function mergeProBacklinks(
  result: KeywordResearchProResult,
  enrichments: readonly KeywordResearchProBacklinkEnrichment[],
): KeywordResearchProResult {
  const byKeyword = new Map(
    enrichments.map((item) => [item.keyword.toLocaleLowerCase(), item]),
  );

  return {
    ...result,
    rows: result.rows.map((row) => {
      const update = byKeyword.get(row.keyword.toLocaleLowerCase());
      if (!update) return row;
      return {
        ...row,
        competitors: update.competitors,
        weakSerpCount: update.weakSerpCount,
        contentScore: update.contentScore,
        medianPageRank: update.medianPageRank,
        medianDomainRank: update.medianDomainRank,
        medianReferringDomains: update.medianReferringDomains,
        medianSpamScore: update.medianSpamScore,
        linkScore: update.linkScore,
        totalScore: update.totalScore,
        opportunity: update.opportunity,
      };
    }),
  };
}

export function markPendingProRowsFailed(
  result: KeywordResearchProResult,
): KeywordResearchProResult {
  return {
    ...result,
    rows: result.rows.map((row) =>
      row.serpStatus === "pending" ? { ...row, serpStatus: "failed" } : row,
    ),
  };
}
