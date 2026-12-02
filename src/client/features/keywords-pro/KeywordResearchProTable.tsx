import { useMemo, type MutableRefObject, type ReactNode } from "react";
import {
  createColumnHelper,
  type ColumnDef,
  type RowSelectionState,
} from "@tanstack/react-table";
import {
  AppDataTable,
  makeSelectionColumn,
  useAppTable,
  useSelectionAnchor,
} from "@/client/components/table/AppDataTable";
import type { SelectionAnchor } from "@/client/components/table/tableSelection";
import { DifficultyBadge } from "@/client/features/domain/components/DifficultyBadge";
import {
  IntentBadge,
  KeywordTrendSparkline,
  SortHeader,
  type SortDir,
} from "@/client/features/keywords/components";
import { EmptyFilterResults } from "@/client/features/keywords/page/keywordResearchFilters";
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
  type ProSortField,
} from "./keywordResearchProState";

type Props = {
  mode: KeywordResearchProMode;
  activeFilterCount: number;
  filteredRows: KeywordResearchProRow[];
  overviewKeyword: KeywordResearchProRow | null;
  selectedRows: Set<string>;
  savedKeywords: Set<string>;
  setSelectedRows: (rows: Set<string>) => void;
  sortDir: SortDir;
  sortField: ProSortField;
  toggleSort: (field: ProSortField) => void;
  resetFilters: () => void;
  handleRowClick: (row: KeywordResearchProRow) => void;
};

const columnHelper = createColumnHelper<KeywordResearchProRow>();

type NumericProField = Exclude<ProSortField, "keyword" | "searchVolume">;

function makeNumericProColumn(params: {
  field: NumericProField;
  label: string;
  helpText?: string;
  sortField: ProSortField;
  sortDir: SortDir;
  toggleSort: (field: ProSortField) => void;
  renderCell: (value: number | null) => ReactNode;
}): ColumnDef<KeywordResearchProRow> {
  return columnHelper.accessor(params.field, {
    header: () => (
      <SortHeader
        label={params.label}
        helpText={params.helpText}
        field={params.field}
        current={params.sortField}
        dir={params.sortDir}
        onToggle={params.toggleSort}
        className="justify-end"
      />
    ),
    cell: ({ getValue }) => params.renderCell(getValue()),
    meta: {
      headerClassName: "text-right",
      cellClassName:
        "whitespace-nowrap text-right tabular-nums text-base-content/75",
    },
  });
}

function buildProColumns(params: {
  mode: KeywordResearchProMode;
  savedKeywords: Set<string>;
  selectAnchorRef: MutableRefObject<SelectionAnchor | null>;
  sortDir: SortDir;
  sortField: ProSortField;
  toggleSort: (field: ProSortField) => void;
}): ColumnDef<KeywordResearchProRow>[] {
  const {
    mode,
    savedKeywords,
    selectAnchorRef,
    sortDir,
    sortField,
    toggleSort,
  } = params;

  const sharedSort = { sortField, sortDir, toggleSort };
  const columns: ColumnDef<KeywordResearchProRow>[] = [
    makeSelectionColumn<KeywordResearchProRow>(selectAnchorRef),
    columnHelper.accessor("keyword", {
      header: () => (
        <SortHeader
          label="Keyword"
          field="keyword"
          current={sortField}
          dir={sortDir}
          onToggle={toggleSort}
          className="min-w-44 md:min-w-0"
        />
      ),
      cell: ({ row }) => {
        const isSaved = savedKeywords.has(row.original.keyword.toLowerCase());
        return (
          <div className="flex items-center gap-1.5 min-w-44 md:min-w-0">
            <span
              className="block whitespace-normal break-words font-medium capitalize md:truncate"
              title={row.original.keyword}
            >
              {row.original.keyword}
            </span>
            {isSaved ? (
              <span className="badge badge-xs border-success/30 bg-success/15 text-success shrink-0">
                Saved
              </span>
            ) : null}
          </div>
        );
      },
      meta: {
        headerClassName: "min-w-44 md:min-w-0",
        cellClassName: "min-w-44 md:min-w-0",
      },
    }),
    columnHelper.accessor("searchVolume", {
      header: () => (
        <SortHeader
          label="Volume & Trend"
          field="searchVolume"
          current={sortField}
          dir={sortDir}
          onToggle={toggleSort}
          className="justify-end"
        />
      ),
      cell: ({ row }) => (
        <div className="flex items-center justify-end gap-3 w-full">
          <span className="font-semibold text-sm text-base-content tabular-nums shrink-0">
            {formatNumber(row.original.searchVolume)}
          </span>
          <KeywordTrendSparkline
            trend={row.original.trend}
            width={64}
            height={20}
          />
        </div>
      ),
      meta: {
        headerClassName: "text-right min-w-[140px]",
        cellClassName:
          "whitespace-nowrap text-right tabular-nums text-base-content/70 min-w-[140px]",
      },
    }),
    makeNumericProColumn({
      ...sharedSort,
      field: "cpc",
      label: "CPC",
      helpText: "Cost per click in USD.",
      renderCell: (value) => (value == null ? "-" : value.toFixed(2)),
    }),
    makeNumericProColumn({
      ...sharedSort,
      field: "competition",
      label: "Comp.",
      helpText:
        "Paid-search competition from Google Ads (0-1): higher means more advertisers bidding.",
      renderCell: (value) => (value == null ? "-" : value.toFixed(2)),
    }),
    makeNumericProColumn({
      ...sharedSort,
      field: "keywordDifficulty",
      label: "KD",
      helpText:
        "Organic ranking difficulty (0-100): higher means harder to reach Google's top 10.",
      renderCell: (value) => <DifficultyBadge value={value} />,
    }),
    columnHelper.accessor("intent", {
      header: "Intent",
      cell: ({ getValue }) => <IntentBadge intent={getValue()} />,
      meta: {
        headerClassName: "text-center",
        cellClassName: "whitespace-nowrap text-center",
      },
    }),
    makeNumericProColumn({
      ...sharedSort,
      field: "kgr",
      label: "KGR",
      helpText:
        "Keyword Golden Ratio (Allintitle / Search Volume). Values <= 0.25 with volume <= 250 indicate low title competition.",
      renderCell: (value) => (
        <span className={`font-mono ${kgrToneClass(value)}`}>
          {formatKgr(value)}
        </span>
      ),
    }),
    makeNumericProColumn({
      ...sharedSort,
      field: "allintitleCount",
      label: "Allintitle",
      helpText:
        'Approximate number of Google pages with the exact phrase in the title ("allintitle:").',
      renderCell: (value) => (value == null ? "—" : formatNumber(value)),
    }),
    makeNumericProColumn({
      ...sharedSort,
      field: "weakSerpCount",
      label: "Weak",
      helpText: "Count of weak page-one organic competitors (out of 10).",
      renderCell: (value) => `${value ?? 0}/10`,
    }),
    makeNumericProColumn({
      ...sharedSort,
      field: "contentScore",
      label: "Content",
      helpText: "Content & title-gap opportunity subscore (0-100).",
      renderCell: (value) => (
        <span className="font-semibold text-base-content">{value ?? "—"}</span>
      ),
    }),
  ];

  if (mode === "full") {
    columns.push(
      makeNumericProColumn({
        ...sharedSort,
        field: "linkScore",
        label: "Links",
        helpText:
          "Backlink ease score (0-100) from median PR, DR, referring domains, and spam.",
        renderCell: (value) => (
          <span className="font-semibold text-base-content">
            {value ?? "—"}
          </span>
        ),
      }),
    );
  }

  columns.push(
    columnHelper.accessor("totalScore", {
      header: () => (
        <SortHeader
          label="Opp."
          helpText="Composite opportunity score (0-100): higher means easier organic opportunity."
          field="totalScore"
          current={sortField}
          dir={sortDir}
          onToggle={toggleSort}
          className="justify-end"
        />
      ),
      cell: ({ row }) => (
        <div className="inline-flex items-center justify-end gap-1.5">
          <span
            className={`font-bold tabular-nums ${opportunityScoreToneClass(row.original.totalScore)}`}
          >
            {row.original.totalScore}
          </span>
          <span
            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold leading-none whitespace-nowrap ${opportunityBadgeClass(row.original.opportunity)}`}
          >
            {row.original.opportunity}
          </span>
        </div>
      ),
      meta: {
        headerClassName: "text-right",
        cellClassName: "whitespace-nowrap text-right",
      },
    }),
  );

  return columns;
}

export function KeywordResearchProTable({
  mode,
  activeFilterCount,
  filteredRows,
  overviewKeyword,
  selectedRows,
  savedKeywords,
  setSelectedRows,
  sortDir,
  sortField,
  toggleSort,
  resetFilters,
  handleRowClick,
}: Props) {
  const selectAnchorRef = useSelectionAnchor();
  const rowSelection = useMemo<RowSelectionState>(
    () =>
      Object.fromEntries(
        [...selectedRows].map((keyword) => [keyword, true]),
      ) as RowSelectionState,
    [selectedRows],
  );

  const columns = useMemo(
    () =>
      buildProColumns({
        mode,
        savedKeywords,
        selectAnchorRef,
        sortDir,
        sortField,
        toggleSort,
      }),
    [mode, savedKeywords, selectAnchorRef, sortDir, sortField, toggleSort],
  );

  const table = useAppTable({
    data: filteredRows,
    columns,
    state: { rowSelection },
    onRowSelectionChange: (updater) => {
      const next =
        typeof updater === "function" ? updater(rowSelection) : updater;
      setSelectedRows(
        new Set(
          Object.entries(next)
            .filter(([, selected]) => selected)
            .map(([keyword]) => keyword),
        ),
      );
    },
    getRowId: (row) => row.keyword,
    enableRowSelection: true,
  });

  return (
    <div className="flex-1 min-h-0">
      {filteredRows.length === 0 ? (
        <EmptyFilterResults
          activeFilterCount={activeFilterCount}
          resetFilters={resetFilters}
        />
      ) : (
        <AppDataTable
          table={table}
          className="table table-xs min-w-max md:w-full"
          wrapperClassName="h-full overflow-auto"
          getRowProps={(row) => ({
            className: `cursor-pointer border-b border-base-200 hover:bg-base-200/50 ${
              overviewKeyword?.keyword === row.original.keyword
                ? "bg-primary/5 border-l-2 border-l-primary"
                : ""
            }`,
            onClick: () => handleRowClick(row.original),
          })}
        />
      )}
    </div>
  );
}
