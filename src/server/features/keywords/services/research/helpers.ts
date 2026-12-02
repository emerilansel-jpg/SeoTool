import { normalizeIntent } from "@/shared/keyword-intent";
import type { KeywordIntent, MonthlySearch } from "@/types/keywords";

export { normalizeIntent };

export type EnrichedKeyword = {
  keyword: string;
  searchVolume: number | null;
  trend: MonthlySearch[];
  cpc: number | null;
  competition: number | null;
  keywordDifficulty: number | null;
  intent: KeywordIntent;
};

export function normalizeKeyword(input: string): string {
  return input.trim().toLowerCase();
}
