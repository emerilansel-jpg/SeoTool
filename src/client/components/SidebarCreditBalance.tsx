import { Link } from "@tanstack/react-router";
import { Coins } from "lucide-react";
import { useCreditBalance } from "@/client/features/billing/use-billing";
import { BILLING_ROUTE, LOW_CREDITS_THRESHOLD_USD } from "@/shared/billing";

export function SidebarCreditBalance({
  onNavigate,
}: {
  onNavigate?: () => void;
}) {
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
    <Link
      to={BILLING_ROUTE}
      onClick={onNavigate}
      title={
        isLoading
          ? "Loading credit balance"
          : `Monthly: ${monthlyRemaining.toLocaleString()} cr · Top-up: ${topupRemaining.toLocaleString()} cr (${creditsPerUsd.toLocaleString()} cr = $1.00)`
      }
      className="flex flex-col gap-0.5 rounded-xl border border-base-300/70 bg-base-100/70 px-3 py-2 text-xs transition-colors hover:border-primary/40 hover:bg-base-100"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 font-medium text-base-content/75">
          <Coins className="h-3.5 w-3.5 shrink-0 text-primary" />
          Credits
        </span>
        <span
          className={`font-mono font-bold tabular-nums ${
            isOut ? "text-error" : isLow ? "text-warning" : "text-base-content"
          }`}
        >
          {isLoading ? "…" : `${totalRemaining.toLocaleString()} cr`}
        </span>
      </div>
      {!isLoading ? (
        <div className="flex items-center justify-between text-[10px] text-base-content/50 tabular-nums">
          <span>${totalUsd.toFixed(2)} USD</span>
          <span>{creditsPerUsd.toLocaleString()} cr = $1</span>
        </div>
      ) : null}
    </Link>
  );
}
