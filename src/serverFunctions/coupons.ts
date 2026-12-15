import { createServerFn } from "@tanstack/react-start";
import { AppError } from "@/server/lib/errors";
import {
  requireAuthenticatedContext,
  requirePlatformAdmin,
} from "@/serverFunctions/middleware";
import {
  CreateCouponSchema,
  ListCouponsSchema,
  RedeemCouponSchema,
} from "@/types/schemas/coupons";
import {
  generateCouponCode,
  normalizeCouponCode,
  CouponRepository,
} from "@/server/features/billing/repositories/CouponRepository";
import { CouponService } from "@/server/features/billing/services/CouponService";

// ---------------------------------------------------------------------------
// Admin side: create + list coupon codes
// ---------------------------------------------------------------------------

export const createAdminCoupon = createServerFn({ method: "POST" })
  .middleware([requireAuthenticatedContext, requirePlatformAdmin])
  .validator(CreateCouponSchema)
  .handler(async ({ data, context }) => {
    const code = data.code
      ? normalizeCouponCode(data.code)
      : generateCouponCode();
    try {
      const coupon = await CouponRepository.create({
        id: crypto.randomUUID(),
        code,
        credits: data.credits,
        planTier: data.planTier ?? null,
        planDurationDays: data.planTier
          ? (data.planDurationDays ?? null)
          : null,
        maxRedemptions: data.maxRedemptions ?? null,
        expiresAt: data.expiresAt ?? null,
        note: data.note ?? null,
        createdBy: context.userId,
      });
      return { ok: true as const, coupon };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes("UNIQUE") || message.includes("duplicate key")) {
        throw new AppError(
          "VALIDATION_ERROR",
          `Code "${code}" already exists.`,
        );
      }
      throw error;
    }
  });

export const listAdminCoupons = createServerFn({ method: "GET" })
  .middleware([requireAuthenticatedContext, requirePlatformAdmin])
  .validator(ListCouponsSchema)
  .handler(async ({ data }) => {
    return CouponRepository.list(data.limit);
  });

// ---------------------------------------------------------------------------
// User side: redeem a coupon into the organization's balance / promo plan
// ---------------------------------------------------------------------------

export const redeemCoupon = createServerFn({ method: "POST" })
  .middleware([requireAuthenticatedContext])
  .validator(RedeemCouponSchema)
  .handler(async ({ data, context }) => {
    const result = await CouponService.redeemForOrganization({
      code: data.code,
      organizationId: context.organizationId,
    });
    return { ok: true as const, ...result };
  });
