import { ExternalLink, Globe, Sparkles } from "lucide-react";
import { ExportToSheetsButton } from "@/client/components/table/ExportToSheetsButton";
import {
  AreaTrendChart,
  formatTrendRangeLabel,
} from "@/client/features/keywords/components";
import { formatNumber } from "@/client/features/keywords/utils";
import {
  WEAK_DOMAIN_RANK_THRESHOLD,
  type KeywordResearchProCompetitor,
  type KeywordResearchProMode,
  type KeywordResearchProRow,
} from "@/shared/keyword-research-pro";
import { formatKgr, kgrToneClass } from "./keywordResearchProState";

function formatMetric(value: number | null, maximumFractionDigits = 0): string {
  if (value == null) return "—";
  return new Intl.NumberFormat(undefined, { maximumFractionDigits }).format(
    value,
  );
}

function weakSpotBadgeText(competitor: KeywordResearchProCompetitor): string {
  const reasons = competitor.weakReasons ?? [];
  if (reasons.includes("forum") && reasons.includes("low_da")) {
    return "Weak · Forum + Low DA";
  }
  if (reasons.includes("forum")) return "Weak · Forum";
  if (reasons.includes("low_da")) return "Weak · Low DA";
  if (reasons.includes("low_links")) return "Weak · Low Links";
  return "Weak";
}

function daToneClass(domainRank: number | null): string {
  if (domainRank == null) return "text-base-content/50";
  if (domainRank <= WEAK_DOMAIN_RANK_THRESHOLD) {
    return "text-success font-semibold";
  }
  if (domainRank <= 50) return "text-base-content";
  return "text-base-content/75";
}

export function KeywordResearchProSerpPanel({
  activeRow,
  mode,
  className = "",
}: {
  activeRow: KeywordResearchProRow | null;
  mode: KeywordResearchProMode;
  className?: string;
}) {
  const trendRangeLabel = activeRow
    ? formatTrendRangeLabel(activeRow.trend)
    : "Last 12 available months";

  return (
    <div className={`flex flex-col min-w-0 gap-2 ${className}`}>
      {activeRow && activeRow.trend.length > 0 ? (
        <div className="shrink-0 overflow-hidden border border-base-300 rounded-xl bg-base-100 px-4 py-3">
          <h4 className="text-sm font-semibold mb-1">
            Search Trends{" "}
            <span className="font-normal text-base-content/50">
              {trendRangeLabel}
            </span>
          </h4>
          <AreaTrendChart trend={activeRow.trend} />
        </div>
      ) : null}

      <div className="flex flex-col overflow-hidden border border-base-300 rounded-xl bg-base-100">
        <div className="shrink-0 px-4 py-3 border-b border-base-300">
          <h3 className="text-sm font-semibold flex items-center gap-1.5">
            <Globe className="size-3.5 shrink-0" />
            <span>SERP Analysis</span>
            {activeRow ? (
              <span className="font-normal text-base-content/50 truncate">
                : {activeRow.keyword}
              </span>
            ) : null}
          </h3>
        </div>
        <div className="p-4">
          <ProSerpAnalysisBody row={activeRow} mode={mode} />
        </div>
      </div>
    </div>
  );
}

export function ProSerpAnalysisBody({
  row,
  mode,
}: {
  row: KeywordResearchProRow | null;
  mode: KeywordResearchProMode;
}) {
  if (!row) {
    return (
      <div className="text-sm text-base-content/50 text-center py-8">
        Select a keyword row to inspect its Search Trends, website DA/DR, and
        top-10 SERP Weak Spots.
      </div>
    );
  }

  const isFull = mode === "full";
  const serpTotal = row.competitors.length || 10;
  const exportHeaders = isFull
    ? [
        "Rank",
        "Website",
        "Domain",
        "Title",
        "URL",
        "Title Match",
        "Weak Signal",
        "DA",
        "PR",
        "Backlinks",
        "Ref. Domains",
        "Spam",
        "Trust Proxy",
      ]
    : [
        "Rank",
        "Website",
        "Domain",
        "Title",
        "URL",
        "Title Match",
        "Weak Signal",
        "DA",
      ];

  const exportRows = row.competitors.map((competitor) => {
    const weakLabel = competitor.isWeak
      ? weakSpotBadgeText(competitor)
      : "Strong";
    const base = [
      competitor.position,
      competitor.websiteName ?? competitor.domain ?? "",
      competitor.domain ?? "",
      competitor.title ?? "",
      competitor.url ?? "",
      competitor.exactTitleMatch ? "Exact" : "Gap",
      weakLabel,
      competitor.domainRank ?? "",
    ];
    return isFull
      ? [
          ...base,
          competitor.pageRank ?? "",
          competitor.backlinks ?? "",
          competitor.referringDomains ?? "",
          competitor.spamScore ?? "",
          competitor.trustProxy ?? "",
        ]
      : base;
  });

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 rounded-lg border border-base-200 bg-base-200/40 p-2.5 text-xs">
        <div>
          <span className="block text-[11px] text-base-content/55">KGR</span>
          <span className={`font-mono ${kgrToneClass(row.kgr)}`}>
            {row.serpStatus === "pending" ? "…" : formatKgr(row.kgr)}
          </span>
        </div>
        <div>
          <span className="block text-[11px] text-base-content/55">
            Allintitle
          </span>
          <span className="font-semibold tabular-nums">
            {row.serpStatus === "pending"
              ? "…"
              : formatNumber(row.allintitleCount)}
          </span>
        </div>
        <div>
          <span className="block text-[11px] text-base-content/55">
            Title matches
          </span>
          <span className="font-semibold tabular-nums">
            {row.serpStatus === "pending"
              ? "…"
              : row.serpStatus === "failed"
                ? "—"
                : `${row.titleMatches}/${serpTotal}`}
          </span>
        </div>
        <div>
          <span className="block text-[11px] text-base-content/55">
            Weak SERP
          </span>
          <span className="font-semibold tabular-nums">
            {row.serpStatus === "pending"
              ? "…"
              : row.serpStatus === "failed"
                ? "—"
                : `${row.weakSerpCount}/${serpTotal}`}
          </span>
        </div>
        <div>
          <span className="block text-[11px] text-base-content/55">
            Median DA
          </span>
          <span className={`tabular-nums ${daToneClass(row.medianDomainRank)}`}>
            {row.serpStatus === "pending"
              ? "…"
              : formatMetric(row.medianDomainRank, 1)}
          </span>
        </div>
      </div>

      {isFull ? (
        <div className="grid grid-cols-3 gap-2 rounded-lg border border-primary/15 bg-primary/[0.04] p-2.5 text-xs">
          <div>
            <span className="block text-[11px] text-base-content/55">
              Median PR
            </span>
            <span className="font-semibold tabular-nums">
              {formatMetric(row.medianPageRank, 1)}
            </span>
          </div>
          <div>
            <span className="block text-[11px] text-base-content/55">
              Median Ref. Dom
            </span>
            <span className="font-semibold tabular-nums">
              {formatMetric(row.medianReferringDomains, 1)}
            </span>
          </div>
          <div>
            <span className="block text-[11px] text-base-content/55">
              Median Spam
            </span>
            <span className="font-semibold tabular-nums">
              {formatMetric(row.medianSpamScore, 1)}
            </span>
          </div>
        </div>
      ) : null}

      <div className="flex items-center justify-between">
        <div className="text-xs text-base-content/55">
          {row.competitors.length} organic results
        </div>
        {row.competitors.length > 0 ? (
          <ExportToSheetsButton
            headers={exportHeaders}
            rows={exportRows}
            feature="keyword_research_pro_serp"
          />
        ) : null}
      </div>

      {row.serpStatus === "pending" ? (
        <div className="space-y-2 py-2">
          <div className="flex items-center gap-2 text-xs text-base-content/60">
            <span className="loading loading-spinner loading-xs" />
            <span>Loading live SERP competitors, DA, and allintitle…</span>
          </div>
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              className="h-7 rounded bg-base-200 animate-pulse"
              style={{ animationDelay: `${index * 60}ms` }}
            />
          ))}
        </div>
      ) : row.competitors.length === 0 ? (
        <div className="text-sm text-base-content/55 text-center py-6">
          {row.serpStatus === "failed" || row.serpStatus === "partial"
            ? "Live SERP competitors could not be fetched from the search provider for this keyword."
            : "No organic SERP competitors were returned for this keyword."}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="table table-xs w-full">
            <thead>
              <tr className="text-xs text-base-content/60">
                <th className="w-7">#</th>
                <th>Website</th>
                <th>Title</th>
                <th
                  className="text-right"
                  title="Domain Authority / Rank (0-100): smaller means weaker website and easier to outrank."
                >
                  DA
                </th>
                {isFull ? (
                  <>
                    <th className="text-right">PR</th>
                    <th className="text-right">Links</th>
                    <th className="text-right">RD</th>
                    <th className="text-right">Spam</th>
                    <th className="text-right">Trust</th>
                  </>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {row.competitors.map((competitor) => {
                const domainLabel = competitor.domain ?? "Unknown domain";
                const showSiteName =
                  competitor.websiteName &&
                  competitor.websiteName.toLowerCase() !==
                    domainLabel.toLowerCase();
                return (
                  <tr
                    key={`${competitor.position}-${competitor.url ?? domainLabel}`}
                    className="hover:bg-base-200/50"
                  >
                    <td className="font-mono text-base-content/50 text-xs">
                      {competitor.position}
                    </td>
                    <td className="min-w-0 max-w-[215px]">
                      <div className="flex flex-col gap-0.5">
                        {competitor.url ? (
                          <a
                            href={competitor.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-medium text-primary hover:underline truncate flex items-center gap-1"
                            title={competitor.title ?? competitor.url}
                          >
                            <span className="truncate">
                              {competitor.title || competitor.url}
                            </span>
                            <ExternalLink className="size-3 shrink-0 opacity-40" />
                          </a>
                        ) : (
                          <span className="font-medium truncate">
                            {competitor.title ?? domainLabel}
                          </span>
                        )}
                        <div className="flex flex-wrap items-center gap-1 text-[11px] text-base-content/60">
                          {showSiteName ? (
                            <span className="font-medium text-base-content/80 truncate max-w-[110px]">
                              {competitor.websiteName}
                            </span>
                          ) : null}
                          {showSiteName ? (
                            <span className="text-base-content/35">·</span>
                          ) : null}
                          <span className="truncate max-w-[130px]">
                            {domainLabel}
                          </span>
                          {competitor.isWeak ? (
                            <span className="rounded bg-success/15 px-1 py-0.2 text-[10px] font-semibold text-success shrink-0">
                              {weakSpotBadgeText(competitor)}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap">
                      <span
                        className={`badge badge-xs ${
                          competitor.exactTitleMatch
                            ? "badge-ghost"
                            : "border-success/30 bg-success/15 text-success"
                        }`}
                      >
                        {competitor.exactTitleMatch ? "Exact" : "Gap"}
                      </span>
                    </td>
                    <td
                      className={`text-right tabular-nums ${daToneClass(competitor.domainRank)}`}
                    >
                      {formatMetric(competitor.domainRank)}
                    </td>
                    {isFull ? (
                      <>
                        <td className="text-right tabular-nums">
                          {formatMetric(competitor.pageRank)}
                        </td>
                        <td className="text-right tabular-nums">
                          {formatMetric(competitor.backlinks)}
                        </td>
                        <td className="text-right tabular-nums">
                          {formatMetric(competitor.referringDomains)}
                        </td>
                        <td className="text-right tabular-nums">
                          {formatMetric(competitor.spamScore)}
                        </td>
                        <td className="text-right tabular-nums">
                          {formatMetric(competitor.trustProxy)}
                        </td>
                      </>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="rounded-lg border border-base-200 bg-base-200/40 px-3 py-2 text-[11px] text-base-content/65 flex items-start gap-2">
        <Sparkles className="size-3.5 shrink-0 mt-0.5 text-primary" />
        <span>
          {isFull
            ? "Lower DA, PR, links, referring domains, KGR & Score indicate weaker competitors and easier rankings. “Trust proxy” is SeoTool's rank/spam indicator."
            : "Weak Spots flag forums/UGC platforms and low-authority websites (DA <= 25). Smaller DA, KGR & Score mean easier competition to outrank."}
        </span>
      </div>
    </div>
  );
}
