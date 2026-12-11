import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis } from "recharts";
import {
  BILLING_USAGE_EVENTS_QUERY_KEY,
  getLast30DayUsageRange,
} from "@/client/features/billing/billing-query-keys";
import { useSession } from "@/lib/auth-client";
import {
  getBillingUsageEvents,
  type BillingUsageEvent,
} from "@/serverFunctions/billing";
import { CREDITS_PER_USD, creditsToUsd } from "@/shared/billing";

export type DailyCreditUsagePoint = {
  date: string;
  credits: number;
  usd: number;
};

export function aggregateDailyCreditUsage(
  events: BillingUsageEvent[],
): DailyCreditUsagePoint[] {
  const byDay = new Map<string, number>();

  for (const event of events) {
    if (!Number.isFinite(event.value) || event.value <= 0) continue;
    const rawDate =
      typeof event.properties?.createdAt === "string"
        ? event.properties.createdAt
        : "";
    const parsed = rawDate ? Date.parse(rawDate) : Number.NaN;
    const dayKey = Number.isFinite(parsed)
      ? new Date(parsed).toISOString().slice(0, 10)
      : new Date().toISOString().slice(0, 10);
    byDay.set(dayKey, (byDay.get(dayKey) ?? 0) + event.value);
  }

  return [...byDay.entries()]
    .toSorted(([a], [b]) => a.localeCompare(b))
    .map(([date, credits]) => ({
      date,
      credits,
      usd: creditsToUsd(credits),
    }));
}

export function BillingUsageChart() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [chartWidth, setChartWidth] = useState(0);
  const { data: session } = useSession();
  const hasSession = Boolean(session?.user?.id);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const update = () => setChartWidth(el.clientWidth);
    update();

    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const eventsQuery = useQuery({
    queryKey: BILLING_USAGE_EVENTS_QUERY_KEY,
    queryFn: () => getBillingUsageEvents({ data: getLast30DayUsageRange() }),
    enabled: hasSession,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });

  const events = Array.isArray(eventsQuery.data) ? eventsQuery.data : [];
  const chartData = aggregateDailyCreditUsage(events);
  const totalCredits = chartData.reduce((sum, d) => sum + d.credits, 0);
  const totalUsd = creditsToUsd(totalCredits);

  return (
    <div className="rounded-lg border border-base-300 bg-base-100 p-4 space-y-3">
      <div className="flex items-baseline justify-between gap-4">
        <span className="font-semibold">Credits spent</span>
        <span className="text-xs text-base-content/50">Last 30 days</span>
      </div>

      <div className="flex flex-wrap items-baseline gap-2">
        <span className="text-2xl font-semibold tabular-nums">
          {totalCredits.toLocaleString()} credits
        </span>
        <span className="text-sm font-medium text-base-content/60 tabular-nums">
          (${totalUsd.toFixed(2)} · {CREDITS_PER_USD.toLocaleString()} cr = $1)
        </span>
      </div>

      <div ref={containerRef} className="w-full h-32 min-w-0">
        {eventsQuery.isLoading ? null : chartData.length === 0 ? (
          <div className="flex h-full items-center justify-center">
            <span className="text-sm text-base-content/40">
              No credit usage recorded in the last 30 days
            </span>
          </div>
        ) : chartWidth > 0 ? (
          <BarChart
            width={chartWidth}
            height={128}
            data={chartData}
            margin={{ top: 4, right: 0, bottom: 0, left: 0 }}
          >
            <CartesianGrid
              strokeDasharray="3 3"
              stroke="currentColor"
              opacity={0.06}
              vertical={false}
            />
            <XAxis
              dataKey="date"
              tickFormatter={formatShortDate}
              tick={{ fontSize: 10, fill: "var(--trend-axis-color)" }}
              tickLine={false}
              axisLine={false}
              minTickGap={40}
            />
            <YAxis
              tickFormatter={formatCreditsAxis}
              tick={{ fontSize: 10, fill: "var(--trend-axis-color)" }}
              tickLine={false}
              axisLine={false}
              width={48}
            />
            <Tooltip
              content={<UsageTooltip />}
              cursor={{
                fill: "var(--color-base-content)",
                fillOpacity: 0.06,
              }}
            />
            <Bar
              dataKey="credits"
              fill="var(--color-primary)"
              radius={[2, 2, 0, 0]}
              maxBarSize={14}
            />
          </BarChart>
        ) : null}
      </div>
    </div>
  );
}

function UsageTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{ value: number }>;
  label?: string;
}) {
  if (!active || !payload?.length || !label) return null;
  const credits = payload[0].value;
  const usd = creditsToUsd(credits);

  return (
    <div className="rounded-md border border-base-300 bg-base-100 px-3 py-2 shadow-sm">
      <p className="text-xs text-base-content/60">{formatShortDate(label)}</p>
      <p className="text-sm font-medium tabular-nums">
        {credits.toLocaleString()} credits (${usd.toFixed(3)})
      </p>
    </div>
  );
}

function formatShortDate(dateValue: string) {
  return new Date(`${dateValue}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function formatCreditsAxis(value: number) {
  if (value >= 1000) return `${(value / 1000).toFixed(1)}k`;
  return String(Math.round(value));
}
