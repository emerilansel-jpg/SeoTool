import { RotateCcw } from "lucide-react";
import { INTENT_LABELS } from "@/client/features/keywords/components/IntentBadge";
import {
  KEYWORD_INTENT_ORDER,
  parseIntentFilter,
  toggleIntentFilter,
} from "@/client/features/keywords/keywordResearchTypes";
import {
  PRO_OPPORTUNITY_ORDER,
  parseOpportunityFilter,
  toggleOpportunityFilter,
  type ProFilterValues,
} from "./keywordResearchProState";

type Props = {
  filters: ProFilterValues;
  activeFilterCount: number;
  onChange: <K extends keyof ProFilterValues>(
    key: K,
    value: ProFilterValues[K],
  ) => void;
  onReset: () => void;
  compact?: boolean;
};

export function KeywordResearchProFilters({
  filters,
  activeFilterCount,
  onChange,
  onReset,
  compact = false,
}: Props) {
  const selectedIntents = parseIntentFilter(filters.intents);
  const selectedOpportunities = parseOpportunityFilter(filters.opportunities);

  return (
    <div className="shrink-0 border-b border-base-300 bg-gradient-to-b from-base-100 to-base-200/30 px-4 py-3 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <p
            className={
              compact ? "text-xs font-semibold" : "text-sm font-semibold"
            }
          >
            Refine table results
          </p>
          {activeFilterCount > 0 ? (
            <span className="badge badge-xs badge-primary border-0 text-primary-content">
              {activeFilterCount} active
            </span>
          ) : null}
        </div>
        <button
          type="button"
          className="btn btn-xs btn-ghost gap-1"
          onClick={onReset}
          disabled={activeFilterCount === 0}
        >
          <RotateCcw className="size-3" />
          Clear all
        </button>
      </div>

      <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
        <label className="form-control gap-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-base-content/60">
            Include Terms
          </span>
          <input
            className="input input-bordered input-sm bg-base-100"
            placeholder="audit, checker, template"
            value={filters.include}
            onChange={(event) => onChange("include", event.target.value)}
          />
        </label>
        <label className="form-control gap-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-base-content/60">
            Exclude Terms
          </span>
          <input
            className="input input-bordered input-sm bg-base-100"
            placeholder="jobs, salary, course"
            value={filters.exclude}
            onChange={(event) => onChange("exclude", event.target.value)}
          />
        </label>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <RangeFilterBox
          title="Search Volume"
          minValue={filters.minVol}
          maxValue={filters.maxVol}
          onMinChange={(value) => onChange("minVol", value)}
          onMaxChange={(value) => onChange("maxVol", value)}
        />
        <RangeFilterBox
          title="CPC (USD)"
          minValue={filters.minCpc}
          maxValue={filters.maxCpc}
          onMinChange={(value) => onChange("minCpc", value)}
          onMaxChange={(value) => onChange("maxCpc", value)}
          step="0.01"
        />
        <RangeFilterBox
          title="Difficulty (KD)"
          minValue={filters.minKd}
          maxValue={filters.maxKd}
          onMinChange={(value) => onChange("minKd", value)}
          onMaxChange={(value) => onChange("maxKd", value)}
        />
        <div className="rounded-lg border border-base-300 bg-base-100 p-2.5 space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-base-content/60">
            KGR &amp; Difficulty
          </p>
          <div className="grid grid-cols-2 gap-2">
            <input
              className="input input-bordered input-xs bg-base-100"
              placeholder="Max KGR"
              type="number"
              step="0.01"
              min="0"
              value={filters.maxKgr}
              onChange={(event) => onChange("maxKgr", event.target.value)}
            />
            <input
              className="input input-bordered input-xs bg-base-100"
              placeholder="Max Diff"
              type="number"
              min="0"
              max="100"
              value={filters.maxScore}
              onChange={(event) => onChange("maxScore", event.target.value)}
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
        <div
          role="group"
          aria-label="Intent filter"
          className="rounded-lg border border-base-300 bg-base-100 p-2.5 space-y-2"
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-base-content/60">
            Intent
          </p>
          <div className="flex flex-wrap gap-1.5">
            {KEYWORD_INTENT_ORDER.map((intent) => {
              const isActive = selectedIntents.includes(intent);
              return (
                <button
                  key={intent}
                  type="button"
                  aria-pressed={isActive}
                  className={`btn btn-xs ${
                    isActive
                      ? "btn-primary"
                      : "btn-ghost border border-base-300"
                  }`}
                  onClick={() =>
                    onChange(
                      "intents",
                      toggleIntentFilter(filters.intents, intent),
                    )
                  }
                >
                  {INTENT_LABELS[intent]}
                </button>
              );
            })}
          </div>
        </div>

        <div
          role="group"
          aria-label="Opportunity filter"
          className="rounded-lg border border-base-300 bg-base-100 p-2.5 space-y-2"
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-base-content/60">
            Difficulty Tier
          </p>
          <div className="flex flex-wrap gap-1.5">
            {PRO_OPPORTUNITY_ORDER.map((opportunity) => {
              const isActive = selectedOpportunities.includes(opportunity);
              return (
                <button
                  key={opportunity}
                  type="button"
                  aria-pressed={isActive}
                  className={`btn btn-xs ${
                    isActive
                      ? "btn-primary"
                      : "btn-ghost border border-base-300"
                  }`}
                  onClick={() =>
                    onChange(
                      "opportunities",
                      toggleOpportunityFilter(
                        filters.opportunities,
                        opportunity,
                      ),
                    )
                  }
                >
                  {opportunity}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

function RangeFilterBox({
  title,
  minValue,
  maxValue,
  onMinChange,
  onMaxChange,
  step,
}: {
  title: string;
  minValue: string;
  maxValue: string;
  onMinChange: (value: string) => void;
  onMaxChange: (value: string) => void;
  step?: string;
}) {
  return (
    <div className="rounded-lg border border-base-300 bg-base-100 p-2.5 space-y-2">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-base-content/60">
        {title}
      </p>
      <div className="grid grid-cols-2 gap-2">
        <input
          className="input input-bordered input-xs bg-base-100"
          placeholder="Min"
          type="number"
          step={step}
          value={minValue}
          onChange={(event) => onMinChange(event.target.value)}
        />
        <input
          className="input input-bordered input-xs bg-base-100"
          placeholder="Max"
          type="number"
          step={step}
          value={maxValue}
          onChange={(event) => onMaxChange(event.target.value)}
        />
      </div>
    </div>
  );
}
