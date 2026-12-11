import type { Client } from "@libsql/client";
import type { BatchItem } from "drizzle-orm/batch";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const testState = vi.hoisted(
  () =>
    ({
      client: null,
      db: null,
    }) as {
      client: Client | null;
      db: LibSQLDatabase<Record<string, unknown>> | null;
    },
);

vi.mock("@/db/schema", async () => import("@/db/d1/schema"));

vi.mock("@/db", async () => {
  const [{ createClient: createLibsqlClient }, { drizzle }, schema] =
    await Promise.all([
      import("@libsql/client"),
      import("drizzle-orm/libsql"),
      import("@/db/d1/schema"),
    ]);
  testState.client = createLibsqlClient({ url: "file::memory:" });
  testState.db = drizzle(testState.client, { schema });
  return { db: testState.db };
});

vi.mock("@/db/runBatch", () => ({
  runBatch: async (
    build: (
      tx: LibSQLDatabase<Record<string, unknown>>,
    ) => readonly BatchItem<"sqlite">[],
  ): Promise<void> => {
    if (!testState.db) throw new Error("Test database is not initialized");
    const [first, ...remaining] = build(testState.db);
    if (!first) return;
    await testState.db.batch([first, ...remaining]);
  },
}));

import {
  listSettledCreditUsage,
  reserveUsageCredits,
  settleUsageCreditReservation,
} from "@/server/billing/credit-reservations";

function client() {
  if (!testState.client) throw new Error("Test database is not initialized");
  return testState.client;
}

describe("listSettledCreditUsage", () => {
  beforeAll(async () => {
    await client().execute(
      "CREATE TABLE organization (id text PRIMARY KEY NOT NULL, name text NOT NULL)",
    );
    await client().execute(`
      CREATE TABLE usage_quota (
        id text PRIMARY KEY NOT NULL,
        organization_id text NOT NULL,
        feature text NOT NULL,
        period text NOT NULL,
        used integer DEFAULT 0 NOT NULL,
        window_start text NOT NULL,
        window_end text NOT NULL,
        created_at text DEFAULT (current_timestamp) NOT NULL,
        updated_at text DEFAULT (current_timestamp) NOT NULL,
        UNIQUE (organization_id, feature, period)
      )
    `);
    await client().execute(`
      CREATE TABLE usage_credit_reservations (
        id text PRIMARY KEY NOT NULL,
        organization_id text NOT NULL,
        provider text NOT NULL,
        billing_mode text DEFAULT 'standard' NOT NULL,
        credit_feature text,
        status text DEFAULT 'pending' NOT NULL,
        reserved_credits integer NOT NULL,
        monthly_reserved integer DEFAULT 0 NOT NULL,
        topup_reserved integer DEFAULT 0 NOT NULL,
        actual_credits integer,
        created_at text DEFAULT (current_timestamp) NOT NULL,
        updated_at text DEFAULT (current_timestamp) NOT NULL,
        settled_at text
      )
    `);
  });

  beforeEach(async () => {
    await client().execute("DELETE FROM usage_credit_reservations");
    await client().execute("DELETE FROM usage_quota");
    await client().execute("DELETE FROM organization");
    await client().execute(
      "INSERT INTO organization (id, name) VALUES ('org-1', 'Test Org')",
    );
    for (const [feature, used] of [
      ["usage_credits", 500],
      ["topup_credits", 500],
    ] as const) {
      await client().execute({
        sql: `INSERT INTO usage_quota (id, organization_id, feature, period, used, window_start, window_end)
              VALUES (?, 'org-1', ?, 'monthly', ?, '2026-01-01T00:00:00Z', '2027-01-01T00:00:00Z')`,
        args: [`quota-${feature}`, feature, used],
      });
    }
  });

  it("lists settled credit usage newest-first and excludes refunded or unsettled rows", async () => {
    const settledOlder = await reserveUsageCredits({
      organizationId: "org-1",
      credits: 25,
      provider: "dataforseo",
      billingMode: "standard",
      creditFeature: "keyword_research",
    });
    await settleUsageCreditReservation(settledOlder.id, 12);

    const refunded = await reserveUsageCredits({
      organizationId: "org-1",
      credits: 30,
      provider: "dataforseo",
      billingMode: "standard",
      creditFeature: "site_audit",
    });
    await settleUsageCreditReservation(refunded.id, 0);

    const unsettled = await reserveUsageCredits({
      organizationId: "org-1",
      credits: 15,
      provider: "dataforseo",
      billingMode: "byok",
      creditFeature: "backlinks",
    });

    const settledNewer = await reserveUsageCredits({
      organizationId: "org-1",
      credits: 50,
      provider: "dataforseo",
      billingMode: "byok",
      creditFeature: "local_map_rank",
    });
    await settleUsageCreditReservation(settledNewer.id, 40);

    await client().execute({
      sql: "UPDATE usage_credit_reservations SET settled_at = ? WHERE id = ?",
      args: ["2026-12-01T10:00:00.000Z", settledOlder.id],
    });
    await client().execute({
      sql: "UPDATE usage_credit_reservations SET settled_at = ? WHERE id = ?",
      args: ["2026-12-05T10:00:00.000Z", settledNewer.id],
    });

    const history = await listSettledCreditUsage("org-1");
    expect(unsettled.status).toBe("reserved");
    expect(history).toHaveLength(2);
    expect(history[0]).toMatchObject({
      id: settledNewer.id,
      creditFeature: "local_map_rank",
      billingMode: "byok",
      actualCredits: 40,
      usd: 0.04,
    });
    expect(history[1]).toMatchObject({
      id: settledOlder.id,
      creditFeature: "keyword_research",
      billingMode: "standard",
      actualCredits: 12,
      usd: 0.012,
    });

    const windowed = await listSettledCreditUsage("org-1", {
      startMs: Date.parse("2026-12-03T00:00:00.000Z"),
    });
    expect(windowed).toHaveLength(1);
    expect(windowed[0]?.id).toBe(settledNewer.id);
  });
});
