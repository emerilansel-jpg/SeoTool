import { ExternalLink, Globe, Sparkles } from "lucide-react";
import { ExportToSheetsButton } from "@/client/components/table/ExportToSheetsButton";
import {
  AreaTrendChart,
  formatTrendRangeLabel,
} from "@/client/features/keywords/components";
import { formatNumber } from "@/client/features/keywords/utils";
import type {
  KeywordResearchProMode,
  KeywordResearchProRow,
} from "@/shared/keyword-research-pro";
import { formatKgr, kgrToneClass } from "./keywordResearchProState";

function formatMetric(value: number | null, maximumFractionDigits = 0): string {
  if (value == null) return "—";
  return new Intl.NumberFormat(undefined, { maximumFractionDigits }).format(
    value,
  );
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
        Select a keyword row to inspect its Search Trends and top-10 SERP
        competitors.
      </div>
    );
  }

  const isFull = mode === "full";
  const exportHeaders = isFull
    ? [
        "Rank",
        "Title",
        "URL",
        "Domain",
        "Title Match",
        "Weak Signal",
        "PR",
        "DR",
        "Backlinks",
        "Ref. Domains",
        "Spam",
        "Trust Proxy",
      ]
    : ["Rank", "Title", "URL", "Domain", "Title Match", "Weak Signal"];

  const exportRows = row.competitors.map((competitor) =>
    isFull
      ? [
          competitor.position,
          competitor.title ?? "",
          competitor.url ?? "",
          competitor.domain ?? "",
          competitor.exactTitleMatch ? "Exact" : "Gap",
          competitor.isWeak ? "Weak" : "Strong",
          competitor.pageRank ?? "",
          competitor.domainRank ?? "",
          competitor.backlinks ?? "",
          competitor.referringDomains ?? "",
          competitor.spamScore ?? "",
          competitor.trustProxy ?? "",
        ]
      : [
          competitor.position,
          competitor.title ?? "",
          competitor.url ?? "",
          competitor.domain ?? "",
          competitor.exactTitleMatch ? "Exact" : "Gap",
          competitor.isWeak ? "Weak" : "Strong",
        ],
  );

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-lg border border-base-200 bg-base-200/40 p-2.5 text-xs">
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
                : `${row.titleMatches}/10`}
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
                : `${row.weakSerpCount}/10`}
          </span>
        </div>
      </div>

      {isFull ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-lg border border-primary/15 bg-primary/[0.04] p-2.5 text-xs">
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
              Median DR
            </span>
            <span className="font-semibold tabular-nums">
              {formatMetric(row.medianDomainRank, 1)}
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
            <span>Loading live SERP competitors &amp; allintitle count…</span>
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
                <th>Page</th>
                <th>Title</th>
                {isFull ? (
                  <>
                    <th className="text-right">PR</th>
                    <th className="text-right">DR</th>
                    <th className="text-right">Links</th>
                    <th className="text-right">RD</th>
                    <th className="text-right">Spam</th>
                    <th className="text-right">Trust</th>
                  </>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {row.competitors.map((competitor) => (
                <tr
                  key={`${competitor.position}-${competitor.url ?? competitor.domain ?? "unknown"}`}
                  className="hover:bg-base-200/50"
                >
                  <td className="font-mono text-base-content/50 text-xs">
                    {competitor.position}
                  </td>
                  <td className="min-w-0 max-w-[200px]">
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
                          {competitor.title ?? competitor.domain ?? "Unknown"}
                        </span>
                      )}
                      <div className="flex items-center gap-1.5 text-[11px] text-base-content/50">
                        <span className="truncate">
                          {competitor.domain ?? "Unknown domain"}
                        </span>
                        {competitor.isWeak ? (
                          <span className="rounded bg-success/15 px-1 py-0.2 text-[10px] font-semibold text-success shrink-0">
                            Weak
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
                  {isFull ? (
                    <>
                      <td className="text-right tabular-nums">
                        {formatMetric(competitor.pageRank)}
                      </td>
                      <td className="text-right tabular-nums">
                        {formatMetric(competitor.domainRank)}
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
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="rounded-lg border border-base-200 bg-base-200/40 px-3 py-2 text-[11px] text-base-content/65 flex items-start gap-2">
        <Sparkles className="size-3.5 shrink-0 mt-0.5 text-primary" />
        <span>
          {isFull
            ? "“Trust proxy” is SeoTool's transparent rank/spam indicator—not Majestic Trust Flow. We do not relabel unavailable third-party metrics."
            : "Basic depth scores title gaps, weak domains, KGR, and content competition. Switch to Full + backlinks to inspect PR, DR, backlinks, referring domains, and spam scores."}
        </span>
      </div>
    </div>
  );
}
