import { Check, Save } from "lucide-react";
import { Modal } from "@/client/components/Modal";
import { DifficultyBadge } from "@/client/features/domain/components/DifficultyBadge";
import { IntentBadge } from "@/client/features/keywords/components";
import { formatNumber } from "@/client/features/keywords/utils";
import type {
  KeywordResearchProMode,
  KeywordResearchProRow,
} from "@/shared/keyword-research-pro";
import {
  formatKgr,
  kgrToneClass,
  opportunityBadgeClass,
  opportunityScoreToneClass,
} from "./keywordResearchProState";

export function ProOverviewStats({
  row,
  mode,
  isSaved,
  onSave,
}: {
  row: KeywordResearchProRow;
  mode: KeywordResearchProMode;
  isSaved: boolean;
  onSave: () => void;
}) {
  return (
    <div className="shrink-0 bg-base-100 border border-base-300 rounded-xl px-4 py-2.5 space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-bold text-base truncate max-w-[240px] capitalize">
            {row.keyword}
          </span>
          {row.serpStatus === "pending" ? (
            <span className="badge badge-xs badge-ghost gap-1">
              <span className="loading loading-spinner loading-xs" />
              Analyzing SERP
            </span>
          ) : row.serpStatus === "failed" ? (
            <span className="badge badge-xs badge-outline text-base-content/60">
              SERP unavailable
            </span>
          ) : (
            <span
              className={`inline-flex items-center justify-center rounded-full border px-2 py-0.5 text-xs font-bold tabular-nums ${opportunityBadgeClass(row.opportunity)}`}
              title="Opportunity total score"
            >
              <span className={opportunityScoreToneClass(row.totalScore)}>
                {row.totalScore}
              </span>
              <span className="mx-1 opacity-40">·</span>
              <span>{row.opportunity}</span>
            </span>
          )}
        </div>

        <div className="hidden sm:block w-px h-5 bg-base-300 shrink-0" />

        <div className="flex items-center gap-4 text-sm flex-wrap min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-base-content/50">Vol</span>
            <span className="font-semibold tabular-nums">
              {formatNumber(row.searchVolume)}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-base-content/50">CPC</span>
            <span className="font-semibold tabular-nums">
              {row.cpc == null ? "-" : `$${row.cpc.toFixed(2)}`}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-base-content/50">Comp</span>
            <span className="font-semibold tabular-nums">
              {row.competition == null ? "-" : row.competition.toFixed(2)}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-base-content/50">KD</span>
            <DifficultyBadge value={row.keywordDifficulty} />
          </div>
          <IntentBadge intent={row.intent} />
        </div>

        <div className="flex-1" />

        <button
          type="button"
          className={`btn btn-xs gap-1 ${isSaved ? "btn-ghost text-success" : "btn-outline"}`}
          onClick={onSave}
          title={
            isSaved
              ? "Save / update keyword in project"
              : "Save keyword to project"
          }
        >
          {isSaved ? (
            <Check className="size-3.5" />
          ) : (
            <Save className="size-3.5" />
          )}
          {isSaved ? "Saved" : "Save kw"}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-base-200 pt-1.5 text-xs text-base-content/75">
        <span>
          KGR:{" "}
          <span className={`font-mono ${kgrToneClass(row.kgr)}`}>
            {row.serpStatus === "pending" ? "…" : formatKgr(row.kgr)}
          </span>
        </span>
        <span>
          Allintitle:{" "}
          <strong className="tabular-nums">
            {row.serpStatus === "pending"
              ? "…"
              : formatNumber(row.allintitleCount)}
          </strong>
        </span>
        <span>
          Title gaps:{" "}
          <strong className="tabular-nums">
            {row.serpStatus === "pending"
              ? "…"
              : row.serpStatus === "failed"
                ? "—"
                : `${Math.max(0, (row.competitors.length || 10) - row.titleMatches)}/${row.competitors.length || 10}`}
          </strong>
        </span>
        <span>
          Weak SERP:{" "}
          <strong className="tabular-nums">
            {row.serpStatus === "pending"
              ? "…"
              : row.serpStatus === "failed"
                ? "—"
                : `${row.weakSerpCount}/${row.competitors.length || 10}`}
          </strong>
        </span>
        <span>
          Median DA:{" "}
          <strong className="tabular-nums">
            {row.serpStatus === "pending" ? "…" : (row.medianDomainRank ?? "—")}
          </strong>
        </span>
        <span>
          SERP Diff:{" "}
          <strong className="tabular-nums">
            {row.serpStatus === "pending"
              ? "…"
              : row.serpStatus === "failed"
                ? "—"
                : row.contentScore}
          </strong>
        </span>
        {mode === "full" ? (
          <span>
            Links Diff:{" "}
            <strong className="tabular-nums">
              {row.serpStatus === "pending" ? "…" : (row.linkScore ?? "—")}
            </strong>
          </span>
        ) : null}
      </div>
    </div>
  );
}

export function ProSaveDialog({
  rows,
  isPending,
  onClose,
  onConfirm,
}: {
  rows: readonly KeywordResearchProRow[] | null;
  isPending: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  if (!rows) return null;

  return (
    <Modal
      onClose={() => {
        if (!isPending) onClose();
      }}
      labelledBy="keyword-pro-save-title"
    >
      <div className="space-y-4">
        <div className="space-y-1">
          <h3 id="keyword-pro-save-title" className="text-lg font-semibold">
            Save {rows.length} Keyword{rows.length === 1 ? "" : "s"}
          </h3>
          <p className="text-sm text-base-content/70">
            These keywords will be saved to your current project with their
            volume, CPC, competition, difficulty, intent, and trend metrics.
          </p>
        </div>
        <div className="max-h-36 overflow-y-auto rounded-lg border border-base-200 bg-base-200/40 px-3 py-2 text-xs space-y-1">
          {rows.map((row) => (
            <div
              key={row.keyword}
              className="flex items-center justify-between gap-2"
            >
              <span className="truncate font-medium capitalize">
                {row.keyword}
              </span>
              <span className="text-base-content/60 tabular-nums shrink-0">
                Vol {formatNumber(row.searchVolume)}
              </span>
            </div>
          ))}
        </div>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            className="btn"
            disabled={isPending}
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={isPending}
            onClick={onConfirm}
          >
            {isPending ? (
              <span className="loading loading-spinner loading-xs" />
            ) : null}
            Save
          </button>
        </div>
      </div>
    </Modal>
  );
}
