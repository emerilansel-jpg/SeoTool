import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { AppError } from "@/server/lib/errors";
import {
  isHostedServerAuthMode,
  getOptionalEnvValue,
} from "@/server/lib/runtime-env";
import { requireAuthenticatedContext } from "@/serverFunctions/middleware";
import {
  getQuotaState,
  getPlanTier,
} from "@/server/features/billing/services/QuotaService";
import { CREDITS_PER_USD, creditsToUsd } from "@/shared/billing";
import {
  getCreditBalance,
  grantMonthlyCredits,
} from "@/server/billing/credits";
import { listSettledCreditUsage } from "@/server/billing/credit-reservations";
import { getDodoClient } from "@/server/billing/dodo-client";
import { parseDodoSubscriptionRef } from "@/server/billing/dodo-fulfillment";
import { QuotaRepository } from "@/server/features/billing/repositories/QuotaRepository";
import { isPlatformAdmin } from "@/server/lib/platform-admin";
import { paypal } from "@/server/billing/paypal";

const billingUsageRangeSchema = z.object({
  start: z.number(),
  end: z.number(),
});

export type BillingUsageEvent = {
  value: number;
  properties: Record<
    string,
    | string
    | number
    | boolean
    | null
    | undefined
    | (string | number | boolean | null)[]
  >;
};

/** Fetch settled usage credit deductions from usage_credit_reservations. */
export const getBillingUsageEvents = createServerFn({ method: "POST" })
  .middleware([requireAuthenticatedContext])
  .validator(billingUsageRangeSchema)
  .handler(async ({ data, context }): Promise<BillingUsageEvent[]> => {
    if (!(await isHostedServerAuthMode())) {
      return [] as BillingUsageEvent[];
    }

    const rows = await listSettledCreditUsage(context.organizationId, {
      startMs: data.start,
      endMs: data.end,
      limit: 500,
    });

    return rows.map((row) => ({
      value: row.actualCredits,
      properties: {
        id: row.id,
        creditFeature: row.creditFeature ?? undefined,
        provider: row.provider,
        billingMode: row.billingMode,
        createdAt: row.timestamp,
        usd: row.usd,
      },
    }));
  });

export const getCreditBalanceSummary = createServerFn({ method: "POST" })
  .middleware([requireAuthenticatedContext])
  .handler(async ({ context }) => {
    if (!(await isHostedServerAuthMode())) {
      return {
        monthlyRemaining: 0,
        topupRemaining: 0,
        totalRemaining: 0,
        totalUsd: 0,
        creditsPerUsd: CREDITS_PER_USD,
        planTier: "agency" as const,
      };
    }

    const [balance, tier, isAdmin] = await Promise.all([
      getCreditBalance(context.organizationId),
      getPlanTier(context.organizationId),
      isPlatformAdmin({
        userId: context.userId,
        userEmail: context.userEmail,
      }),
    ]);

    return {
      monthlyRemaining: balance.monthlyRemaining,
      topupRemaining: balance.topupRemaining,
      totalRemaining: balance.totalRemaining,
      totalUsd: creditsToUsd(balance.totalRemaining),
      creditsPerUsd: CREDITS_PER_USD,
      planTier: isAdmin && tier === "free" ? ("agency" as const) : tier,
    };
  });

export const getQuotaStateSummary = createServerFn({ method: "POST" })
  .middleware([requireAuthenticatedContext])
  .handler(async ({ context }) => {
    const isAdmin = await isPlatformAdmin({
      userId: context.userId,
      userEmail: context.userEmail,
    });

    const [tier, quotas, sub] = await Promise.all([
      getPlanTier(context.organizationId),
      getQuotaState(context.organizationId),
      QuotaRepository.getSubscription(context.organizationId),
    ]);

    if (isAdmin) {
      if (tier === "free") {
        try {
          await QuotaRepository.upsertSubscription({
            organizationId: context.organizationId,
            planTier: "agency",
            status: "active",
          });
          await grantMonthlyCredits(context.organizationId, "agency");
        } catch (e) {
          console.warn("Failed to auto-upgrade admin subscription row:", e);
        }
        return {
          planTier: "agency" as const,
          quotas,
          subscriptionStatus: "active",
          currentPeriodEnd: null as string | null,
          hasBillingPortal: Boolean(sub?.paypalSubscriptionId),
        };
      }
    }

    return {
      planTier: tier,
      quotas,
      subscriptionStatus: sub?.status ?? "active",
      currentPeriodEnd: sub?.currentPeriodEnd ?? null,
      hasBillingPortal: Boolean(sub?.paypalSubscriptionId),
    };
  });

/** Open the customer billing portal (Dodo or PayPal) for subscription management. */
export const getCustomerPortalUrl = createServerFn({ method: "POST" })
  .middleware([requireAuthenticatedContext])
  .handler(async ({ context }) => {
    if (!(await isHostedServerAuthMode())) {
      throw new AppError(
        "AUTH_CONFIG_MISSING",
        "Customer portal is only available in hosted mode",
      );
    }

    // A past-due membership must retain portal access even after its feature
    // grace period ends, otherwise the owner cannot recover payment.
    const sub = await QuotaRepository.getSubscription(context.organizationId);
    if (!sub?.paypalSubscriptionId) {
      throw new AppError(
        "PLAN_LIMIT_REACHED",
        "No active subscription portal reference found",
      );
    }

    const dodoSubId = parseDodoSubscriptionRef(sub.paypalSubscriptionId);
    if (dodoSubId) {
      const dodo = await getDodoClient();
      const dodoSub = await dodo.subscriptions.retrieve(dodoSubId);
      const publicUrl = await getOptionalEnvValue("BETTER_AUTH_URL");
      const portal = await dodo.customers.customerPortal.create(
        dodoSub.customer.customer_id,
        publicUrl ? { return_url: `${publicUrl}/billing` } : undefined,
      );
      return portal.link;
    }

    const result = await paypal.billingPortal.createSession(
      sub.paypalSubscriptionId,
    );

    return result.urls.billing_portal;
  });
