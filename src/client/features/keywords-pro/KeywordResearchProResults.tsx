import { useEffect, useMemo, useState } from "react";
import { FileDown, Save, Sheet } from "lucide-react";
import { toast } from "sonner";
import {
  TableBulkActionBar,
  TableBulkActionButton,
  TableBulkExportMenu,
} from "@/client/components/table/TableBulkActionBar";
import type { SortDir } from "@/client/features/keywords/components";
import { useKeywordResearchPagination } from "@/client/features/keywords/page/KeywordResearchPagination";
import { useKeywordSaveMutation } from "@/client/features/keywords/state/keywordControllerInternals";
import { getStandardErrorMessage } from "@/client/lib/error-messages";
import { exportTableToSheets } from "@/client/lib/exportToSheets";
import { captureClientEvent } from "@/client/lib/posthog";
import type {
  KeywordResearchProResult,
  KeywordResearchProRow,
} from "@/shared/keyword-research-pro";
import { buildProRunSignature } from "./useKeywordProHistory";
import { ProOverviewStats, ProSaveDialog } from "./KeywordResearchProOverview";
import { ProTableCard } from "./KeywordResearchProParts";
import { KeywordResearchProSerpPanel } from "./KeywordResearchProSerpPanel";
import {
  applyProKeywordFiltersAndSort,
  buildProSaveKeywordsInput,
  countActiveProFilters,
  downloadKeywordProCsv,
  EMPTY_PRO_FILTERS,
  KEYWORD_PRO_EXPORT_HEADERS,
  keywordProExportRow,
  type ProFilterValues,
  type ProSortField,
} from "./keywordResearchProState";

type Props = {
  projectId: string;
  result: KeywordResearchProResult;
  progressLabel?: string | null;
};

export function ResearchResults({ projectId, result, progressLabel }: Props) {
  const [filters, setFilters] = useState<ProFilterValues>(EMPTY_PRO_FILTERS);
  const [showFilters, setShowFilters] = useState(false);
  const [sortField, setSortField] = useState<ProSortField>("totalScore");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [selectedRows, setSelectedRows] = useState<Set<string>>(new Set());
  const [focusedKeyword, setFocusedKeyword] = useState<string | null>(
    () => result.rows[0]?.keyword ?? null,
  );
  const [mobileTab, setMobileTab] = useState<"keywords" | "serp">("keywords");
  const [saveTargetRows, setSaveTargetRows] = useState<
    KeywordResearchProRow[] | null
  >(null);
  const [savedKeywords, setSavedKeywords] = useState<Set<string>>(new Set());

  const saveMutation = useKeywordSaveMutation(projectId);
  const runSignature = useMemo(() => buildProRunSignature(result), [result]);

  useEffect(() => {
    setSelectedRows(new Set());
    setFocusedKeyword(result.rows[0]?.keyword ?? null);
    setSaveTargetRows(null);
    // Reset only when switching to a different keyword batch, not as chunks stream in.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [runSignature]);

  const filteredRows = useMemo(
    () =>
      applyProKeywordFiltersAndSort({
        rows: result.rows,
        filters,
        sortField,
        sortDir,
      }),
    [filters, result.rows, sortDir, sortField],
  );

  const activeFilterCount = useMemo(
    () => countActiveProFilters(filters),
    [filters],
  );

  const activeRow = useMemo(() => {
    if (focusedKeyword) {
      const match =
        filteredRows.find((row) => row.keyword === focusedKeyword) ??
        result.rows.find((row) => row.keyword === focusedKeyword);
      if (match) return match;
    }
    return filteredRows[0] ?? result.rows[0] ?? null;
  }, [filteredRows, focusedKeyword, result.rows]);

  const { page, pageSize, pageRows, setPage, setPageSize } =
    useKeywordResearchPagination(filteredRows);

  const toggleSort = (field: ProSortField) => {
    if (sortField !== field) {
      setSortField(field);
      const defaultDesc = field === "searchVolume" || field === "weakSerpCount";
      setSortDir(defaultDesc ? "desc" : "asc");
      return;
    }
    setSortDir((current) => (current === "asc" ? "desc" : "asc"));
  };

  const updateFilter = <K extends keyof ProFilterValues>(
    key: K,
    value: ProFilterValues[K],
  ) => {
    setFilters((current) => ({ ...current, [key]: value }));
  };

  const resetFilters = () => setFilters(EMPTY_PRO_FILTERS);

  const allExportRows = useMemo(
    () => filteredRows.map(keywordProExportRow),
    [filteredRows],
  );

  const selectedExportRows = useMemo(
    () =>
      filteredRows
        .filter((row) => selectedRows.has(row.keyword))
        .map(keywordProExportRow),
    [filteredRows, selectedRows],
  );

  const selectedProRows = useMemo(
    () => result.rows.filter((row) => selectedRows.has(row.keyword)),
    [result.rows, selectedRows],
  );

  const openSaveSelected = () => {
    if (selectedProRows.length === 0) {
      toast.error("Select at least one keyword first");
      return;
    }
    setSaveTargetRows(selectedProRows);
  };

  const confirmSave = () => {
    if (!saveTargetRows || saveTargetRows.length === 0) return;
    const payload = buildProSaveKeywordsInput({
      projectId,
      rows: saveTargetRows,
      locationCode: result.locationCode,
      languageCode: result.languageCode,
    });
    saveMutation.mutate(payload, {
      onSuccess: () => {
        captureClientEvent("keyword:save", {
          source_feature: "keyword_research_pro",
          keyword_count: saveTargetRows.length,
        });
        setSavedKeywords((prev) => {
          const next = new Set(prev);
          for (const row of saveTargetRows) {
            next.add(row.keyword.toLowerCase());
          }
          return next;
        });
        toast.success(
          `Saved ${saveTargetRows.length} keyword${saveTargetRows.length === 1 ? "" : "s"}`,
        );
        setSaveTargetRows(null);
      },
      onError: (error) => {
        toast.error(getStandardErrorMessage(error, "Save failed."));
      },
    });
  };

  const exportCsv = (
    rowsToExport: ReturnType<typeof keywordProExportRow>[],
    scope?: "selection",
  ) => {
    if (rowsToExport.length === 0) {
      toast.error("No data to export");
      return;
    }
    downloadKeywordProCsv(rowsToExport);
    captureClientEvent("data:export", {
      source_feature: "keyword_research_pro",
      result_count: rowsToExport.length,
      ...(scope ? { scope } : {}),
    });
  };

  const tableCard = (
    <ProTableCard
      result={result}
      filteredRows={filteredRows}
      pageRows={pageRows}
      page={page}
      pageSize={pageSize}
      filters={filters}
      showFilters={showFilters}
      activeFilterCount={activeFilterCount}
      activeRow={activeRow}
      selectedRows={selectedRows}
      savedKeywords={savedKeywords}
      sortDir={sortDir}
      sortField={sortField}
      onToggleFilters={() => setShowFilters((current) => !current)}
      onFilterChange={updateFilter}
      onResetFilters={resetFilters}
      onSelectRows={setSelectedRows}
      onToggleSort={toggleSort}
      onRowClick={(row) => setFocusedKeyword(row.keyword)}
      onPageChange={setPage}
      onPageSizeChange={setPageSize}
      onSaveSelected={openSaveSelected}
      onExportSheets={() =>
        void exportTableToSheets({
          headers: KEYWORD_PRO_EXPORT_HEADERS,
          rows: allExportRows,
          feature: "keyword_research_pro",
        })
      }
      onExportCsv={() => exportCsv(allExportRows)}
    />
  );

  return (
    <div className="flex-1 flex flex-col overflow-hidden w-full gap-3">
      {progressLabel ? (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-xl border border-primary/25 bg-primary/[0.05] px-4 py-2.5 text-sm text-base-content"
        >
          <span className="loading loading-spinner loading-xs text-primary shrink-0" />
          <span className="font-medium">{progressLabel}</span>
        </div>
      ) : null}
      <div className="hidden md:flex flex-col xl:flex-row gap-4">
        <div className="order-2 xl:order-1 flex flex-col min-w-0 gap-2 xl:basis-3/5">
          {activeRow ? (
            <ProOverviewStats
              row={activeRow}
              mode={result.mode}
              isSaved={savedKeywords.has(activeRow.keyword.toLowerCase())}
              onSave={() => setSaveTargetRows([activeRow])}
            />
          ) : null}
          {tableCard}
        </div>

        <KeywordResearchProSerpPanel
          activeRow={activeRow}
          mode={result.mode}
          className="order-1 xl:order-2 xl:basis-2/5 xl:overflow-y-auto"
        />
      </div>

      <div className="flex flex-col overflow-hidden md:hidden space-y-3">
        <div className="shrink-0 flex border-b border-base-300 bg-base-100 rounded-t-xl">
          <button
            type="button"
            className={`flex-1 py-2 text-sm font-medium text-center border-b-2 transition-colors ${
              mobileTab === "keywords"
                ? "border-primary text-primary"
                : "border-transparent text-base-content/60"
            }`}
            onClick={() => setMobileTab("keywords")}
          >
            Keywords ({filteredRows.length})
          </button>
          <button
            type="button"
            className={`flex-1 py-2 text-sm font-medium text-center border-b-2 transition-colors ${
              mobileTab === "serp"
                ? "border-primary text-primary"
                : "border-transparent text-base-content/60"
            }`}
            onClick={() => setMobileTab("serp")}
          >
            SERP &amp; Trends
          </button>
        </div>

        {mobileTab === "keywords" ? (
          <div className="space-y-2">
            {activeRow ? (
              <ProOverviewStats
                row={activeRow}
                mode={result.mode}
                isSaved={savedKeywords.has(activeRow.keyword.toLowerCase())}
                onSave={() => setSaveTargetRows([activeRow])}
              />
            ) : null}
            {tableCard}
          </div>
        ) : (
          <KeywordResearchProSerpPanel
            activeRow={activeRow}
            mode={result.mode}
          />
        )}
      </div>

      <TableBulkActionBar
        selectedCount={selectedRows.size}
        onClear={() => setSelectedRows(new Set())}
        actions={
          <div className="flex items-center px-1.5">
            <TableBulkActionButton
              icon={<Save className="size-3.5" />}
              onClick={openSaveSelected}
            >
              Save Keywords
            </TableBulkActionButton>
            <TableBulkExportMenu
              actions={[
                {
                  label: "Export to Sheets",
                  icon: <Sheet className="size-4" />,
                  onClick: () =>
                    void exportTableToSheets({
                      headers: KEYWORD_PRO_EXPORT_HEADERS,
                      rows: selectedExportRows,
                      feature: "keyword_research_pro",
                    }),
                },
                {
                  label: "Export CSV",
                  icon: <FileDown className="size-4" />,
                  onClick: () => exportCsv(selectedExportRows, "selection"),
                },
              ]}
            />
          </div>
        }
      />

      <ProSaveDialog
        rows={saveTargetRows}
        isPending={saveMutation.isPending}
        onClose={() => setSaveTargetRows(null)}
        onConfirm={confirmSave}
      />
    </div>
  );
}
