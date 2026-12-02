import { useMemo } from "react";
import { sortBy } from "remeda";
import { parseTerms } from "@/client/features/keywords/utils";
import type { KeywordResearchRow } from "@/types/keywords";
import {
  parseIntentFilter,
  type KeywordFilterValues,
} from "@/client/features/keywords/keywordResearchTypes";
import type { SortDir, SortField } from "@/client/features/keywords/components";

export function matchesCommonKeywordFilters(
  row: Pick<
    KeywordResearchRow,
    "keyword" | "searchVolume" | "cpc" | "keywordDifficulty" | "intent"
  >,
  filters: KeywordFilterValues,
): boolean {
  const includeTerms = parseTerms(filters.include);
  const excludeTerms = parseTerms(filters.exclude);
  const selectedIntents = parseIntentFilter(filters.intents);

  const haystack = row.keyword.toLowerCase();
  if (
    includeTerms.length > 0 &&
    !includeTerms.every((term) => haystack.includes(term))
  ) {
    return false;
  }
  if (excludeTerms.some((term) => haystack.includes(term))) {
    return false;
  }

  if (selectedIntents.length > 0 && !selectedIntents.includes(row.intent)) {
    return false;
  }

  const vol = row.searchVolume ?? 0;
  const cpc = row.cpc ?? 0;
  const kd = row.keywordDifficulty ?? 0;

  if (filters.minVol && vol < Number(filters.minVol)) return false;
  if (filters.maxVol && vol > Number(filters.maxVol)) return false;
  if (filters.minCpc && cpc < Number(filters.minCpc)) return false;
  if (filters.maxCpc && cpc > Number(filters.maxCpc)) return false;
  if (filters.minKd && kd < Number(filters.minKd)) return false;
  if (filters.maxKd && kd > Number(filters.maxKd)) return false;
  return true;
}

export function applyKeywordFiltersAndSort(params: {
  rows: KeywordResearchRow[];
  filters: KeywordFilterValues;
  sortField: SortField;
  sortDir: SortDir;
}): KeywordResearchRow[] {
  const filtered = params.rows.filter((row) =>
    matchesCommonKeywordFilters(row, params.filters),
  );

  if (params.sortField === "keyword") {
    return sortBy(filtered, [(row) => row.keyword, params.sortDir]);
  }
  if (params.sortField === "searchVolume") {
    return sortBy(filtered, [(row) => row.searchVolume ?? -1, params.sortDir]);
  }
  if (params.sortField === "cpc") {
    return sortBy(filtered, [(row) => row.cpc ?? -1, params.sortDir]);
  }
  if (params.sortField === "competition") {
    return sortBy(filtered, [(row) => row.competition ?? -1, params.sortDir]);
  }

  return sortBy(filtered, [
    (row) => row.keywordDifficulty ?? -1,
    params.sortDir,
  ]);
}

export function useKeywordFiltering(params: {
  rows: KeywordResearchRow[];
  filters: KeywordFilterValues;
  sortField: SortField;
  sortDir: SortDir;
}) {
  const filteredRows = useMemo(
    () =>
      applyKeywordFiltersAndSort({
        rows: params.rows,
        filters: params.filters,
        sortField: params.sortField,
        sortDir: params.sortDir,
      }),
    [params.filters, params.rows, params.sortDir, params.sortField],
  );

  const activeFilterCount = useMemo(
    () =>
      Object.values(params.filters).filter((value) => value.trim() !== "")
        .length,
    [params.filters],
  );

  return {
    filteredRows,
    activeFilterCount,
  };
}
