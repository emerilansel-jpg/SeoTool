import { useQuery } from "@tanstack/react-query";
import {
  BILLING_USAGE_EVENTS_QUERY_KEY,
  getLast30DayUsageRange,
} from "@/client/features/billing/billing-query-keys";
import { useSession } from "@/lib/auth-client";
import { getBillingUsageEvents } from "@/serverFunctions/billing";
import { creditsToUsd } from "@/shared/billing";
import { creditFeatureLabel } from "@/shared/billing-credit-features";

export function BillingCreditHistory() {
  const { data: session } = useSession();
  const hasSession = Boolean(session?.user?.id);

  const eventsQuery = useQuery({
    queryKey: BILLING_USAGE_EVENTS_QUERY_KEY,
    queryFn: () => getBillingUsageEvents({ data: getLast30DayUsageRange() }),
    enabled: hasSession,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });

  const rows = (eventsQuery.data ?? [])
    .filter((event) => event.value > 0)
    .slice(0, 30);

  return (
    <div className="rounded-lg border border-base-300 bg-base-100 overflow-hidden">
      <div className="flex items-baseline justify-between gap-4 border-b border-base-300 bg-base-200 px-4 py-3">
        <div>
          <h3 className="font-semibold text-sm">Credit Spend History</h3>
          <p className="text-xs text-base-content/60">
            Exact settled credit deductions per action (last 30 days)
          </p>
        </div>
        <span className="text-xs font-mono text-base-content/50">
          {rows.length} recent
        </span>
      </div>

      {eventsQuery.isLoading ? (
        <div className="p-4 space-y-2.5">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton h-8 w-full" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="p-4 text-sm text-base-content/50">
          No credit deductions recorded yet. When you run keyword research, site
          audits, rank checks, or AI visibility scans, each spend appears here.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="table table-sm w-full">
            <thead>
              <tr className="text-xs text-base-content/60">
                <th>Feature</th>
                <th>Mode</th>
                <th>Time</th>
                <th className="text-right">Credits Spent</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((event, idx) => {
                const props = event.properties;
                const rowId =
                  typeof props.id === "string"
                    ? props.id
                    : `${String(props.createdAt ?? "")}-${idx}`;
                const featureKey =
                  typeof props.creditFeature === "string"
                    ? props.creditFeature
                    : "";
                const mode =
                  props.billingMode === "byok" ? "BYOK (10% fee)" : "Standard";
                const createdAt =
                  typeof props.createdAt === "string" ? props.createdAt : null;
                const usd =
                  typeof props.usd === "number"
                    ? props.usd
                    : creditsToUsd(event.value);

                return (
                  <tr key={rowId} className="hover:bg-base-200/40">
                    <td className="font-medium text-base-content">
                      {featureKey ? creditFeatureLabel(featureKey) : "SEO Data"}
                    </td>
                    <td>
                      <span
                        className={`badge badge-xs ${
                          props.billingMode === "byok"
                            ? "badge-outline badge-primary"
                            : "badge-ghost"
                        }`}
                      >
                        {mode}
                      </span>
                    </td>
                    <td className="text-xs text-base-content/60 whitespace-nowrap">
                      {createdAt ? formatTimestamp(createdAt) : "-"}
                    </td>
                    <td className="text-right font-mono text-xs tabular-nums">
                      <span className="font-semibold text-base-content">
                        -{event.value.toLocaleString()} cr
                      </span>{" "}
                      <span className="text-base-content/50">
                        (-${usd.toFixed(3)})
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function formatTimestamp(raw: string): string {
  const ms = Date.parse(raw);
  if (!Number.isFinite(ms)) return raw;
  return new Date(ms).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
