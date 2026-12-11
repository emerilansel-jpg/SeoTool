import { Coins } from "lucide-react";
import { useCreditBalance } from "@/client/features/billing/use-billing";
import { LOW_CREDITS_THRESHOLD_USD } from "@/shared/billing";

export function CreditBalanceCard() {
  const {
    monthlyRemaining,
    topupRemaining,
    totalRemaining,
    totalUsd,
    creditsPerUsd,
    isLoading,
  } = useCreditBalance();

  const isOut = !isLoading && totalRemaining <= 0;
  const isLow =
    !isLoading && totalRemaining > 0 && totalUsd < LOW_CREDITS_THRESHOLD_USD;

  return (
    <div className="rounded-lg border border-base-300 bg-base-100 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2 font-medium">
          <Coins className="size-4 text-primary" /> Available Credits
        </span>
        <span className="badge badge-sm badge-ghost font-mono">
          {creditsPerUsd.toLocaleString()} cr = $1.00 USD
        </span>
      </div>

      {isLoading ? (
        <div className="skeleton h-8 w-40" />
      ) : (
        <>
          <div className="flex flex-wrap items-baseline gap-2">
            <span
              className={`text-2xl font-bold tabular-nums ${
                isOut
                  ? "text-error"
                  : isLow
                    ? "text-warning"
                    : "text-base-content"
              }`}
            >
              {totalRemaining.toLocaleString()} credits
            </span>
            <span className="text-sm text-base-content/60 tabular-nums">
              (${totalUsd.toFixed(2)} USD value)
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 border-t border-base-200 pt-3 text-xs">
            <div>
              <span className="block text-base-content/50">Monthly Pool</span>
              <span className="font-mono font-semibold text-base-content">
                {monthlyRemaining.toLocaleString()} cr
              </span>
            </div>
            <div>
              <span className="block text-base-content/50">
                Top-up &amp; Coupon Pool (Never Expires)
              </span>
              <span className="font-mono font-semibold text-base-content">
                {topupRemaining.toLocaleString()} cr
              </span>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
