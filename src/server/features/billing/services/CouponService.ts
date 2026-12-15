import { AppError } from "@/server/lib/errors";
import { addTopupCredits } from "@/server/billing/credits";
import { QuotaRepository } from "@/server/features/billing/repositories/QuotaRepository";
import {
  CouponRepository,
  normalizeCouponCode,
} from "@/server/features/billing/repositories/CouponRepository";
import { PLAN_TIERS, type PlanTier } from "@/shared/plans";
import { hasSubscriptionAccess } from "@/shared/subscription-access";

const MS_PER_DAY = 86_400_000;

function isPaidPlanTier(
  value: string | null,
): value is Exclude<PlanTier, "free"> {
  return (
    value !== null &&
    value !== "free" &&
    (PLAN_TIERS as readonly string[]).includes(value)
  );
}

const REDEEM_ERROR_MESSAGES: Record<string, string> = {
  not_found: "Coupon code not found.",
  inactive: "This coupon is no longer active.",
  expired: "This coupon has expired.",
  exhausted: "This coupon has run out of redemptions.",
  already_redeemed: "Your workspace has already redeemed this coupon.",
};

export interface RedeemCouponResult {
  credits: number;
  planTier: Exclude<PlanTier, "free"> | null;
  planDurationDays: number | null;
}

export const CouponService = {
  /**
   * Redeem a coupon for an organization: atomically claim & increment
   * redemption count, optionally activate a time-boxed trial plan for free
   * workspaces, and grant top-up credits.
   */
  async redeemForOrganization(input: {
    code: string;
    organizationId: string;
    now?: Date;
  }): Promise<RedeemCouponResult> {
    const now = input.now ?? new Date();
    const result = await CouponRepository.redeem({
      code: normalizeCouponCode(input.code),
      organizationId: input.organizationId,
      nowIso: now.toISOString(),
      redemptionId: crypto.randomUUID(),
    });
    if (!result.ok) {
      throw new AppError(
        "VALIDATION_ERROR",
        REDEEM_ERROR_MESSAGES[result.reason] ?? "Coupon could not be redeemed.",
      );
    }

    let grantedPlanTier: Exclude<PlanTier, "free"> | null = null;
    let grantedPlanDays: number | null = null;

    if (isPaidPlanTier(result.planTier)) {
      const existingSub = await QuotaRepository.getSubscription(
        input.organizationId,
      );
      if (!existingSub || !hasSubscriptionAccess(existingSub, now)) {
        const durationDays = result.planDurationDays ?? null;
        const currentPeriodEnd = durationDays
          ? new Date(now.getTime() + durationDays * MS_PER_DAY).toISOString()
          : null;
        await QuotaRepository.upsertSubscription({
          organizationId: input.organizationId,
          planTier: result.planTier,
          paypalSubscriptionId: null,
          status: durationDays ? "trialing" : "active",
          currentPeriodEnd,
        });
        await QuotaRepository.resetFeatureQuotasForOrg(input.organizationId);
        grantedPlanTier = result.planTier;
        grantedPlanDays = durationDays;
      }
    }

    await addTopupCredits(input.organizationId, result.credits);
    return {
      credits: result.credits,
      planTier: grantedPlanTier,
      planDurationDays: grantedPlanDays,
    };
  },
};
