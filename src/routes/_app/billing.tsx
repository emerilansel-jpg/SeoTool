import { createFileRoute, notFound } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Zap, TableProperties } from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/lib/auth-client";
import { isHostedClientAuthMode } from "@/lib/auth-mode";
import { getStandardErrorMessage } from "@/client/lib/error-messages";
import { getStoredRedditAttribution } from "@/client/lib/reddit-attribution";
import { BillingCreditHistory } from "@/client/features/billing/BillingCreditHistory";
import { BillingUsageChart } from "@/client/features/billing/BillingUsageChart";
import { BillingFeatureBreakdown } from "@/client/features/billing/BillingFeatureBreakdown";
import { CreditBalanceCard } from "@/client/features/billing/CreditBalanceCard";
import { getBillingRouteState } from "@/client/features/billing/route-state";
import { invalidateCreditQueries } from "@/client/features/billing/billing-query-keys";
import { usePlanTier } from "@/client/features/billing/use-billing";
import { captureRedditConversionEvent } from "@/serverFunctions/redditConversions";
import {
  getQuotaStateSummary,
  getCustomerPortalUrl,
} from "@/serverFunctions/billing";
import { capturePaypalTopup } from "@/serverFunctions/paypal-checkout";
import {
  createDodoTopup,
  verifyDodoCheckout,
} from "@/serverFunctions/dodo-checkout";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { QuotaBar } from "@/client/features/billing/QuotaBar";
import { CouponRedeemCard } from "@/client/features/billing/CouponRedeemCard";
import { getEffectivePricesUsd } from "@/server/billing/plan-config";
import {
  cancelMembership,
  getMembershipStatus,
} from "@/serverFunctions/membership";
import { BillingSubscriptionCards } from "@/client/features/billing/BillingSubscriptionCards";
import {
  CancelMembershipFlow,
  type CancelSurvey,
} from "@/client/features/billing/CancelMembershipFlow";
import { CreditPricingGuideModal } from "@/client/features/billing/CreditPricingGuide";

export const Route = createFileRoute("/_app/billing")({
  beforeLoad: () => {
    if (!isHostedClientAuthMode()) {
      throw notFound();
    }
  },
  loader: async () => ({
    // Effective (admin-editable) prices for the current-plan display.
    prices: await getEffectivePricesUsd(),
  }),
  component: BillingPage,
});

function BillingPage() {
  const queryClient = useQueryClient();
  const { prices } = Route.useLoaderData();
  const { data: session, isPending: isSessionPending } = useSession();
  const isE2EBypass =
    import.meta.env.BYPASS_AUTH === "true" ||
    (typeof window !== "undefined" &&
      Boolean(Reflect.get(window, "__E2E_BYPASS_AUTH")));
  const activeUserId =
    session?.user?.id ?? (isE2EBypass ? "e2e-user-id" : undefined);
  const [isPortalLoading, setIsPortalLoading] = useState(false);
  const [isBuyingCredits, setIsBuyingCredits] = useState(false);
  const [isCancelFlowOpen, setIsCancelFlowOpen] = useState(false);
  const [isCreditGuideOpen, setIsCreditGuideOpen] = useState(false);
  const [topupStatus, setTopupStatus] = useState<
    "idle" | "capturing" | "completed" | "cancelled" | "error"
  >("idle");
  const topupCaptureStarted = useRef(false);

  const { planTier, isLoading: isPlanLoading } = usePlanTier();

  const getQuotaState = useServerFn(getQuotaStateSummary);
  const quotaQuery = useQuery({
    queryKey: ["quotaState", activeUserId],
    queryFn: () => getQuotaState(),
    enabled: Boolean(activeUserId),
  });
  const membershipQuery = useQuery({
    queryKey: ["membership-status", activeUserId],
    queryFn: () => getMembershipStatus(),
    enabled: Boolean(activeUserId),
  });
  const cancelMembershipMutation = useMutation({
    mutationFn: (survey: CancelSurvey) =>
      cancelMembership({
        data: {
          confirmed: true,
          reason: survey.reason,
          reasonDetail: survey.reasonDetail,
        },
      }),
    onSuccess: () => {
      toast.success("All Access membership canceled.");
      void queryClient.invalidateQueries({ queryKey: ["membership-status"] });
      void queryClient.invalidateQueries({
        queryKey: ["billing", "plan-tier"],
      });
      void quotaQuery.refetch();
    },
    onError: (error) =>
      toast.error(
        getStandardErrorMessage(error, "Could not cancel the membership."),
      ),
  });

  const openPortal = useServerFn(getCustomerPortalUrl);
  const captureTopup = useServerFn(capturePaypalTopup);

  useEffect(() => {
    const search = new URLSearchParams(window.location.search);
    const status = search.get("topup");
    if (status === "cancelled") {
      setTopupStatus("cancelled");
      return;
    }
    if (status === "complete") {
      setTopupStatus("completed");
      return;
    }
    if (status !== "success" || topupCaptureStarted.current) return;

    topupCaptureStarted.current = true;
    setTopupStatus("capturing");

    const isDodo =
      search.get("provider") === "dodo" || Boolean(search.get("session_id"));
    if (isDodo) {
      const sessionId = search.get("session_id") || undefined;
      void verifyDodoCheckout({ data: { sessionId } })
        .then(async (result) => {
          if (sessionId && !result.active) {
            setTopupStatus("error");
            return;
          }
          setTopupStatus("completed");
          window.history.replaceState({}, "", "/billing?topup=complete");
          invalidateCreditQueries(queryClient);
          await quotaQuery.refetch();
        })
        .catch(() => {
          setTopupStatus("error");
        });
      return;
    }

    const orderId = search.get("token");
    if (!orderId) {
      setTopupStatus("error");
      return;
    }

    void captureTopup({ data: { orderId } })
      .then(async (result) => {
        if (!result.completed) throw new Error("Payment capture is pending");
        setTopupStatus("completed");
        window.history.replaceState({}, "", "/billing?topup=complete");
        invalidateCreditQueries(queryClient);
        await quotaQuery.refetch();
      })
      .catch(() => {
        setTopupStatus("error");
      });
  }, [captureTopup, queryClient, quotaQuery]);

  async function handleManageSubscription() {
    setIsPortalLoading(true);
    try {
      const url = await openPortal();
      window.location.assign(url);
    } catch {
      setIsPortalLoading(false);
    }
  }

  async function handleBuyCredits() {
    setIsBuyingCredits(true);
    try {
      const result = await createDodoTopup({
        data: { amountUsd: 10 },
      });
      if (result?.checkoutUrl) {
        window.location.href = result.checkoutUrl;
      }
    } catch {
      setIsBuyingCredits(false);
    }
  }

  const billingRouteState = getBillingRouteState({
    hasSession: Boolean(activeUserId),
    isSessionPending: isE2EBypass ? false : isSessionPending,
    isCustomerLoading:
      isPlanLoading || quotaQuery.isLoading || membershipQuery.isLoading,
    isCustomerError: quotaQuery.isError,
  });

  const checkoutCompleted =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("checkout") === "success";

  useEffect(() => {
    if (!checkoutCompleted || billingRouteState !== "ready") return;

    const attribution = getStoredRedditAttribution();
    if (!attribution) return;

    void captureRedditConversionEvent({
      data: { attribution, eventType: "PURCHASE" },
    });
  }, [billingRouteState, checkoutCompleted]);

  const membership = membershipQuery.data?.membership;
  const referral = membershipQuery.data?.referral;
  const membershipStatus = membership?.status.toUpperCase();
  const canManageAllAccess =
    Boolean(membership) &&
    membershipStatus !== "CANCELLED" &&
    membershipStatus !== "EXPIRED" &&
    membershipStatus !== "FAILED";
  const currentPrice =
    canManageAllAccess && membership
      ? membership.lockedPriceUsdCents / 100
      : prices[planTier];

  if (billingRouteState === "loading") {
    return null;
  }

  if (billingRouteState === "error") {
    return (
      <div className="mx-auto w-full max-w-2xl space-y-4 p-4 py-10 md:p-6 md:py-12">
        <h1 className="text-xl font-semibold">Billing unavailable</h1>
        <p className="text-sm text-base-content/70">
          {getStandardErrorMessage(
            quotaQuery.error,
            "We couldn't load your billing details right now. Please try again.",
          )}
        </p>
        <button
          type="button"
          className="btn btn-soft btn-sm"
          onClick={() => {
            void quotaQuery.refetch();
          }}
        >
          Try again
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-2xl space-y-5 p-4 py-10 md:p-6 md:py-12">
      <h1 className="text-xl font-semibold">Billing</h1>

      <BillingSubscriptionCards
        planTier={planTier}
        currentPrice={currentPrice}
        hasAccess={membershipQuery.data?.hasAccess ?? false}
        canManageAllAccess={canManageAllAccess}
        isPromoTrial={
          quotaQuery.data?.subscriptionStatus === "trialing" &&
          planTier !== "free"
        }
        promoEndsAt={quotaQuery.data?.currentPeriodEnd ?? null}
        hasBillingPortal={quotaQuery.data?.hasBillingPortal ?? true}
        isPortalLoading={isPortalLoading}
        isCancelPending={cancelMembershipMutation.isPending}
        referral={referral}
        onManageSubscription={() => void handleManageSubscription()}
        onCancelMembership={() => setIsCancelFlowOpen(true)}
      />

      {isCancelFlowOpen ? (
        <CancelMembershipFlow
          priceUsd={currentPrice}
          isPending={cancelMembershipMutation.isPending}
          onConfirmed={(survey) => cancelMembershipMutation.mutate(survey)}
          onClose={() => setIsCancelFlowOpen(false)}
        />
      ) : null}

      <CreditBalanceCard />

      <div className="rounded-lg border border-base-300 bg-base-100 overflow-hidden">
        <div className="border-b border-base-300 bg-base-200 p-4">
          <h2 className="font-medium">Current Usage limits</h2>
          <p className="mt-1 text-xs text-base-content/50">
            Windowed features reset daily or monthly. Gauge features match your
            live project data.
          </p>
        </div>

        <div className="divide-y divide-base-300">
          {(quotaQuery.data?.quotas ?? []).map((quota) => (
            <div key={quota.feature} className="p-4">
              <QuotaBar
                label={formatFeatureName(quota.feature)}
                used={quota.used}
                limit={quota.limit}
                resetAt={quota.resetAt}
              />
            </div>
          ))}
        </div>
      </div>

      {/* Credit top-up */}
      <div className="mt-10 flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-lg font-semibold">Overage & Past Usage</h2>
        <CouponRedeemCard onRedeemed={() => void quotaQuery.refetch()} />
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn btn-ghost btn-sm shrink-0 gap-2"
            onClick={() => setIsCreditGuideOpen(true)}
          >
            <TableProperties className="w-4 h-4 text-primary" />
            Credit Rates & Examples
          </button>
          <button
            type="button"
            className="btn btn-outline btn-sm shrink-0"
            disabled={isBuyingCredits}
            onClick={() => void handleBuyCredits()}
          >
            {isBuyingCredits ? (
              <span className="loading loading-spinner loading-xs" />
            ) : (
              <Zap className="w-4 h-4" />
            )}
            Buy Credits
          </button>
        </div>
      </div>
      <p className="text-sm text-base-content/70 -mt-3">
        Any limits exceeded will draw from your credit pool if available. Top up
        anytime, credits roll over and never expire.
      </p>

      {topupStatus !== "idle" ? (
        <div
          role="status"
          className={`alert py-3 text-sm ${
            topupStatus === "completed"
              ? "alert-success"
              : topupStatus === "error"
                ? "alert-error"
                : "alert-info"
          }`}
        >
          {topupStatus === "capturing" ? (
            <>
              <span className="loading loading-spinner loading-sm" />
              Completing your PayPal payment&hellip;
            </>
          ) : topupStatus === "completed" ? (
            "Payment completed. Your credits will appear as soon as PayPal confirms the webhook."
          ) : topupStatus === "cancelled" ? (
            "Top-up canceled. You were not charged."
          ) : (
            "We could not confirm this top-up. Do not start another payment; refresh to retry confirmation or contact support."
          )}
        </div>
      ) : null}

      <BillingUsageChart />
      <BillingFeatureBreakdown />
      <BillingCreditHistory />

      <CreditPricingGuideModal
        isOpen={isCreditGuideOpen}
        onClose={() => setIsCreditGuideOpen(false)}
      />
    </div>
  );
}

function formatFeatureName(feature: string): string {
  const map: Record<string, string> = {
    projects: "Projects",
    keyword_search: "Keyword Searches (Labs)",
    saved_keywords: "Saved Keywords",
    rank_tracking: "Tracked Keywords",
    local_map_points: "Local Map Grid Points",
    backlink_check: "Backlink Checks",
    site_audit: "Site Audits",
    audit_pages: "Max Pages per Audit",
    ai_brand_lookup: "AI Brand Citation Scans",
    ai_prompt: "AI Prompt Explorer Responses",
    content_intelligence: "Content Intelligence (Gap, Entities)",
    reports: "Reporting Configurations",
  };
  return map[feature] || feature;
}
