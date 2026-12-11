import type { QueryClient } from "@tanstack/react-query";

export const CREDIT_BALANCE_QUERY_KEY = ["billing", "credit-balance"] as const;
export const BILLING_USAGE_EVENTS_QUERY_KEY = [
  "billing",
  "usage-events",
  "30d",
] as const;

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export function getLast30DayUsageRange(): { start: number; end: number } {
  const end = Date.now();
  return {
    start: end - THIRTY_DAYS_MS,
    end,
  };
}

export function invalidateCreditQueries(client: QueryClient): void {
  void client.invalidateQueries({ queryKey: [...CREDIT_BALANCE_QUERY_KEY] });
  void client.invalidateQueries({ queryKey: ["billing", "usage-events"] });
  void client.invalidateQueries({ queryKey: ["billing", "free-plan-banner"] });
  void client.invalidateQueries({ queryKey: ["quotaState"] });
}
