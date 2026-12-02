import { Link } from "@tanstack/react-router";
import {
  CheckCircle2,
  ChevronDown,
  Download,
  FileDown,
  Save,
  Sheet,
  SlidersHorizontal,
  X,
} from "lucide-react";
import type { SortDir } from "@/client/features/keywords/components";
import { KeywordResearchPagination } from "@/client/features/keywords/page/KeywordResearchPagination";
import type {
  KeywordResearchProResult,
  KeywordResearchProRow,
} from "@/shared/keyword-research-pro";
import { KeywordResearchProFilters } from "./KeywordResearchProFilters";
import { KeywordResearchProTable } from "./KeywordResearchProTable";
import type { ProFilterValues, ProSortField } from "./keywordResearchProState";
import type { KeywordProHistoryItem } from "./useKeywordProHistory";

function formatUsd(value: number) {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  }).format(value);
}

export function ProMembershipGate({ projectId }: { projectId: string }) {
  return (
    <div className="rounded-2xl border border-primary/30 bg-base-100 p-6 shadow-sm">
      <h2 className="text-xl font-semibold">
        Pro Analysis is part of All Access
      </h2>
      <p className="mt-2 max-w-2xl text-sm text-base-content/70">
        Upgrade once to unlock this pipeline and every other paid SeoTool.im
        feature. Your cohort price stays locked while the membership remains
        uninterrupted.
      </p>
      <Link
        to="/subscribe"
        search={{
          upgrade: true,
          redirect: `/p/${projectId}/keywords?view=pro`,
        }}
        className="btn btn-primary mt-5"
      >
        View All Access
      </Link>
    </div>
  );
}

export function ProByokStatus({
  configured,
  prefix,
}: {
  configured: boolean;
  prefix?: string | null;
}) {
  return (
    <div className="max-w-xl space-y-2">
      {configured ? (
        <div className="flex items-center gap-2 text-xs text-success bg-success/10 border border-success/20 rounded-lg p-2.5">
          <CheckCircle2 className="size-4 shrink-0" />
          <span>
            Using saved Search API key (
            <code className="font-mono">{prefix}</code>) from Settings.
          </span>
          <Link
            to="/settings"
            className="ml-auto underline text-base-content/60 hover:text-base-content"
          >
            Manage in Settings
          </Link>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 text-xs text-warning bg-warning/10 border border-warning/20 rounded-lg p-2.5">
          <span>
            Search API key is not configured. Add your key in Settings to use
            BYOK mode.
          </span>
          <Link to="/settings" className="btn btn-xs btn-warning">
            Go to Settings
          </Link>
        </div>
      )}
    </div>
  );
}

export function RecentProRunsStrip({
  runs,
  activeSignature,
  onSelect,
  onClose,
}: {
  runs: readonly KeywordProHistoryItem[];
  activeSignature: string | null;
  onSelect: (signature: string) => void;
  onClose: (signature: string, timestamp: number) => void;
}) {
  if (runs.length === 0) return null;

  return (
    <div className="rounded-xl border border-base-300 bg-base-100 p-1">
      <div
        role="tablist"
        aria-label="Recent Pro Analysis runs"
        className="flex min-w-0 items-stretch gap-1 overflow-x-auto"
      >
        {runs.map((item) => {
          const active = item.signature === activeSignature;
          return (
            <div
              key={item.timestamp}
              className={`group flex shrink-0 items-stretch overflow-hidden rounded-md text-sm transition ${
                active
                  ? "bg-base-300 text-base-content shadow-sm"
                  : "text-base-content/80 hover:bg-base-200"
              }`}
            >
              <button
                type="button"
                role="tab"
                aria-selected={active}
                className="flex min-w-0 items-center gap-1.5 px-2.5 py-1.5 text-left"
                onClick={() => onSelect(item.signature)}
              >
                <span
                  className="max-w-[14rem] truncate font-medium"
                  title={item.label}
                >
                  {item.label}
                </span>
              </button>
              <button
                type="button"
                className="flex items-center px-1.5 text-base-content/50 opacity-60 transition hover:bg-base-content/10 hover:text-base-content hover:opacity-100 group-hover:opacity-100"
                onClick={() => onClose(item.signature, item.timestamp)}
                aria-label={`Close ${item.label} run`}
              >
                <X className="size-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function ProTableCard({
  result,
  filteredRows,
  pageRows,
  page,
  pageSize,
  filters,
  showFilters,
  activeFilterCount,
  activeRow,
  selectedRows,
  savedKeywords,
  sortDir,
  sortField,
  onToggleFilters,
  onFilterChange,
  onResetFilters,
  onSelectRows,
  onToggleSort,
  onRowClick,
  onPageChange,
  onPageSizeChange,
  onSaveSelected,
  onExportSheets,
  onExportCsv,
}: {
  result: KeywordResearchProResult;
  filteredRows: KeywordResearchProRow[];
  pageRows: KeywordResearchProRow[];
  page: number;
  pageSize: 50 | 100 | 300 | 500;
  filters: ProFilterValues;
  showFilters: boolean;
  activeFilterCount: number;
  activeRow: KeywordResearchProRow | null;
  selectedRows: Set<string>;
  savedKeywords: Set<string>;
  sortDir: SortDir;
  sortField: ProSortField;
  onToggleFilters: () => void;
  onFilterChange: <K extends keyof ProFilterValues>(
    key: K,
    value: ProFilterValues[K],
  ) => void;
  onResetFilters: () => void;
  onSelectRows: (rows: Set<string>) => void;
  onToggleSort: (field: ProSortField) => void;
  onRowClick: (row: KeywordResearchProRow) => void;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: 50 | 100 | 300 | 500) => void;
  onSaveSelected: () => void;
  onExportSheets: () => void;
  onExportCsv: () => void;
}) {
  const canExport = filteredRows.length > 0;
  const keywordCountLabel =
    selectedRows.size > 0
      ? `${selectedRows.size} of ${filteredRows.length} selected`
      : activeFilterCount > 0
        ? `Showing ${filteredRows.length} of ${result.rows.length} keywords`
        : `Showing ${filteredRows.length} keyword${filteredRows.length === 1 ? "" : "s"}`;

  return (
    <div className="flex-1 flex flex-col min-w-0 border border-base-300 rounded-xl bg-base-100 overflow-hidden">
      <div className="shrink-0 flex flex-wrap items-center gap-2 px-4 py-2 border-b border-base-300">
        <button
          type="button"
          className={`btn btn-ghost btn-sm gap-1.5 ${showFilters ? "btn-active" : ""}`}
          onClick={onToggleFilters}
          title="Toggle table filters"
        >
          <SlidersHorizontal className="size-3.5" />
          Filters
          {activeFilterCount > 0 ? (
            <span className="badge badge-xs badge-primary border-0 text-primary-content">
              {activeFilterCount}
            </span>
          ) : null}
        </button>

        <span className="text-sm text-base-content/60">
          {keywordCountLabel}
        </span>

        <span className="badge badge-xs badge-outline font-medium">
          {result.mode === "full" ? "Full + backlinks" : "Basic"}
        </span>
        <span className="hidden sm:inline text-xs text-base-content/50 tabular-nums">
          Est. {formatUsd(result.estimatedTotalOutlayUsd)}
        </span>

        <div className="flex-1" />

        {selectedRows.size > 0 ? (
          <button
            type="button"
            className="btn btn-primary btn-xs gap-1"
            onClick={onSaveSelected}
          >
            <Save className="size-3.5" />
            Save ({selectedRows.size})
          </button>
        ) : null}

        <div className="dropdown dropdown-end">
          <div
            tabIndex={0}
            role="button"
            className={`btn btn-ghost btn-sm gap-1 ${!canExport ? "btn-disabled" : ""}`}
          >
            <Download className="size-3.5" />
            <span className="hidden lg:inline">Export</span>
            <ChevronDown className="size-3 opacity-60" />
          </div>
          <ul
            tabIndex={0}
            className="dropdown-content z-10 menu p-2 shadow-lg bg-base-100 border border-base-300 rounded-box w-56"
          >
            <li>
              <button
                type="button"
                onClick={onExportSheets}
                disabled={!canExport}
              >
                <Sheet className="size-4" />
                Export to Sheets
              </button>
            </li>
            <li>
              <button type="button" onClick={onExportCsv} disabled={!canExport}>
                <FileDown className="size-4" />
                Export CSV
              </button>
            </li>
          </ul>
        </div>
      </div>

      {showFilters ? (
        <KeywordResearchProFilters
          filters={filters}
          activeFilterCount={activeFilterCount}
          onChange={onFilterChange}
          onReset={onResetFilters}
        />
      ) : null}

      <KeywordResearchProTable
        mode={result.mode}
        activeFilterCount={activeFilterCount}
        filteredRows={pageRows}
        overviewKeyword={activeRow}
        selectedRows={selectedRows}
        savedKeywords={savedKeywords}
        setSelectedRows={onSelectRows}
        sortDir={sortDir}
        sortField={sortField}
        toggleSort={onToggleSort}
        resetFilters={onResetFilters}
        handleRowClick={onRowClick}
      />

      {filteredRows.length > 0 ? (
        <KeywordResearchPagination
          page={page}
          pageSize={pageSize}
          totalCount={filteredRows.length}
          onPageChange={onPageChange}
          onPageSizeChange={onPageSizeChange}
        />
      ) : null}
    </div>
  );
}
