import type { Client } from "@libsql/client";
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

import { CouponRepository } from "@/server/features/billing/repositories/CouponRepository";
import { QuotaRepository } from "@/server/features/billing/repositories/QuotaRepository";
import { addTopupCredits, getCreditBalance } from "@/server/billing/credits";
import { hasSubscriptionAccess } from "@/shared/subscription-access";
import { CouponService } from "./CouponService";

function client() {
  if (!testState.client) throw new Error("Test database is not initialized");
  return testState.client;
}

describe("CouponService", () => {
  beforeAll(async () => {
    await client().execute(
      "CREATE TABLE organization (id text PRIMARY KEY NOT NULL, name text NOT NULL)",
    );
    await client().execute(`
      CREATE TABLE subscription (
        organization_id text PRIMARY KEY NOT NULL,
        plan_tier text DEFAULT 'free' NOT NULL,
        paypal_subscription_id text,
        status text DEFAULT 'active' NOT NULL,
        current_period_end text,
        created_at text DEFAULT (current_timestamp) NOT NULL,
        updated_at text DEFAULT (current_timestamp) NOT NULL
      )
    `);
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
        updated_at text DEFAULT (current_timestamp) NOT NULL
      )
    `);
    await client().execute(
      "CREATE UNIQUE INDEX usage_quota_org_feature_period_idx ON usage_quota (organization_id, feature, period)",
    );
    await client().execute(`
      CREATE TABLE coupon_codes (
        id text PRIMARY KEY NOT NULL,
        code text NOT NULL UNIQUE,
        credits integer NOT NULL,
        max_redemptions integer,
        redeemed_count integer DEFAULT 0 NOT NULL,
        expires_at text,
        note text,
        plan_tier text,
        plan_duration_days integer,
        is_active integer DEFAULT true NOT NULL,
        created_by text,
        created_at text DEFAULT (current_timestamp) NOT NULL
      )
    `);
    await client().execute(`
      CREATE TABLE coupon_redemptions (
        id text PRIMARY KEY NOT NULL,
        coupon_id text NOT NULL,
        organization_id text NOT NULL,
        credits_granted integer NOT NULL,
        created_at text DEFAULT (current_timestamp) NOT NULL
      )
    `);
    await client().execute(
      "CREATE UNIQUE INDEX coupon_redemptions_coupon_org_idx ON coupon_redemptions (coupon_id, organization_id)",
    );
  });

  beforeEach(async () => {
    await client().execute("DELETE FROM coupon_redemptions");
    await client().execute("DELETE FROM coupon_codes");
    await client().execute("DELETE FROM usage_quota");
    await client().execute("DELETE FROM subscription");
    await client().execute("DELETE FROM organization");
    await client().execute(
      "INSERT INTO organization (id, name) VALUES ('org-free', 'Free Org'), ('org-paid', 'Paid Org')",
    );
  });

  it("grants free orgs Builder (lite) access for 30 days plus 7,700 credits and expires back to free after month 1", async () => {
    await CouponRepository.create({
      id: "coupon-builder-20",
      code: "BUILDER20",
      credits: 7700,
      planTier: "lite",
      planDurationDays: 30,
      maxRedemptions: 20,
      expiresAt: null,
      note: "Builder Month 1 Free Promo",
      createdBy: "admin",
    });

    await addTopupCredits("org-free", 500);
    await QuotaRepository.incrementUsageQuota({
      organizationId: "org-free",
      feature: "keyword_search",
      period: "daily",
      delta: 10,
      windowStart: "2026-12-15T00:00:00.000Z",
      windowEnd: "2026-12-16T00:00:00.000Z",
    });

    const redeemedAt = new Date("2026-12-15T00:00:00.000Z");
    const result = await CouponService.redeemForOrganization({
      code: " builder20 ",
      organizationId: "org-free",
      now: redeemedAt,
    });

    expect(result).toEqual({
      credits: 7700,
      planTier: "lite",
      planDurationDays: 30,
    });

    const balance = await getCreditBalance("org-free");
    expect(balance.topupRemaining).toBe(8200);

    const searchQuota = await QuotaRepository.getUsageQuota(
      "org-free",
      "keyword_search",
      "daily",
    );
    expect(searchQuota).toBeNull();

    const sub = await QuotaRepository.getSubscription("org-free");
    expect(sub?.planTier).toBe("lite");
    expect(sub?.status).toBe("trialing");
    expect(sub?.currentPeriodEnd).toBe("2027-01-14T00:00:00.000Z");

    expect(
      hasSubscriptionAccess(sub, new Date("2027-01-13T23:59:59.000Z")),
    ).toBe(true);
    expect(
      hasSubscriptionAccess(sub, new Date("2027-01-14T00:00:01.000Z")),
    ).toBe(false);
  });

  it("preserves existing active paid subscriptions when redeeming a plan promo coupon", async () => {
    await CouponRepository.create({
      id: "coupon-builder-20",
      code: "BUILDER20",
      credits: 7700,
      planTier: "lite",
      planDurationDays: 30,
      maxRedemptions: 20,
      expiresAt: null,
      note: null,
      createdBy: "admin",
    });

    await QuotaRepository.upsertSubscription({
      organizationId: "org-paid",
      planTier: "pro",
      paypalSubscriptionId: "dodo_sub_123",
      status: "active",
      currentPeriodEnd: "2027-02-01T00:00:00.000Z",
    });

    const result = await CouponService.redeemForOrganization({
      code: "BUILDER20",
      organizationId: "org-paid",
      now: new Date("2026-12-15T00:00:00.000Z"),
    });

    expect(result).toEqual({
      credits: 7700,
      planTier: null,
      planDurationDays: null,
    });

    const sub = await QuotaRepository.getSubscription("org-paid");
    expect(sub?.planTier).toBe("pro");
    expect(sub?.paypalSubscriptionId).toBe("dodo_sub_123");
    expect(sub?.status).toBe("active");
  });

  it("enforces the 20-coupon redemption limit across workspaces", async () => {
    await CouponRepository.create({
      id: "coupon-builder-20",
      code: "BUILDER20",
      credits: 7700,
      planTier: "lite",
      planDurationDays: 30,
      maxRedemptions: 20,
      expiresAt: null,
      note: null,
      createdBy: "admin",
    });

    for (let i = 1; i <= 21; i += 1) {
      await client().execute({
        sql: "INSERT INTO organization (id, name) VALUES (?, ?)",
        args: [`org-batch-${i}`, `Batch Org ${i}`],
      });
    }

    for (let i = 1; i <= 20; i += 1) {
      const res = await CouponService.redeemForOrganization({
        code: "BUILDER20",
        organizationId: `org-batch-${i}`,
        now: new Date("2026-12-15T00:00:00.000Z"),
      });
      expect(res.credits).toBe(7700);
      expect(res.planTier).toBe("lite");
    }

    await expect(
      CouponService.redeemForOrganization({
        code: "BUILDER20",
        organizationId: "org-batch-21",
        now: new Date("2026-12-15T00:00:00.000Z"),
      }),
    ).rejects.toThrow("run out of redemptions");
  });
});
