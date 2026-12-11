import { describe, expect, it, vi } from "vitest";

vi.mock("@/serverFunctions/billing", () => ({
  getBillingUsageEvents: vi.fn(),
}));

import { aggregateDailyCreditUsage } from "./BillingUsageChart";

describe("aggregateDailyCreditUsage", () => {
  it("groups settled credit spend events by UTC day and sums credits and USD", () => {
    const rows = aggregateDailyCreditUsage([
      {
        value: 250,
        properties: { createdAt: "2026-12-05T08:15:00.000Z" },
      },
      {
        value: 750,
        properties: { createdAt: "2026-12-05T19:45:00.000Z" },
      },
      {
        value: 500,
        properties: { createdAt: "2026-12-06T01:00:00.000Z" },
      },
      {
        value: 0,
        properties: { createdAt: "2026-12-07T01:00:00.000Z" },
      },
    ]);

    expect(rows).toEqual([
      { date: "2026-12-05", credits: 1000, usd: 1 },
      { date: "2026-12-06", credits: 500, usd: 0.5 },
    ]);
  });
});
