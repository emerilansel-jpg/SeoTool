import type { MutableRefObject, ReactNode } from "react";
import { createColumnHelper, type ColumnDef } from "@tanstack/react-table";
import { makeSelectionColumn } from "@/client/components/table/AppDataTable";
import type { SelectionAnchor } from "@/client/components/table/tableSelection";
import { DifficultyBadge } from "@/client/features/domain/components/DifficultyBadge";
import {
  IntentBadge,
  KeywordTrendSparkline,
  SortHeader,
  type SortDir,
} from "@/client/features/keywords/components";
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

const columnHelper = createColumnHelper<KeywordResearchProRow>();

type NumericProField = Exclude<ProSortField, "keyword" | "searchVolume">;

function makeNumericProColumn(params: {
  field: NumericProField;
  label: string;
  helpText?: string;
  sortField: ProSortField;
  sortDir: SortDir;
  toggleSort: (field: ProSortField) => void;
  renderCell: (value: number | null, row: KeywordResearchProRow) => ReactNode;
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
    cell: ({ getValue, row }) => params.renderCell(getValue(), row.original),
    meta: {
      headerClassName: "text-right",
      cellClassName:
        "whitespace-nowrap text-right tabular-nums text-base-content/75",
    },
  });
}

function pendingDot() {
  return (
    <span
      className="inline-block h-2.5 w-7 animate-pulse rounded bg-base-300 align-middle"
      aria-label="Loading"
    />
  );
}

export function buildProColumns(params: {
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
      renderCell: (value, row) =>
        row.serpStatus === "pending" ? (
          pendingDot()
        ) : (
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
      renderCell: (value, row) =>
        row.serpStatus === "pending"
          ? pendingDot()
          : value == null
            ? "—"
            : formatNumber(value),
    }),
    makeNumericProColumn({
      ...sharedSort,
      field: "weakSerpCount",
      label: "Weak",
      helpText:
        "Weak Spots on Google page 1 (forums/UGC platforms or low DA/DR <= 25 sites): more weak spots = easier to outrank.",
      renderCell: (value, row) =>
        row.serpStatus === "pending"
          ? pendingDot()
          : row.serpStatus === "failed" ||
              (row.serpStatus === "partial" && row.competitors.length === 0)
            ? "—"
            : `${value ?? 0}/${row.competitors.length || 10}`,
    }),
    makeNumericProColumn({
      ...sharedSort,
      field: "contentScore",
      label: "SERP Diff",
      helpText:
        "SERP & title difficulty subscore (0-100): smaller means weaker competition and easier to outrank.",
      renderCell: (value, row) =>
        row.serpStatus === "pending" ? (
          pendingDot()
        ) : row.serpStatus === "failed" ? (
          "—"
        ) : (
          <span className="font-semibold text-base-content">
            {value ?? "—"}
          </span>
        ),
    }),
  ];

  if (mode === "full") {
    columns.push(
      makeNumericProColumn({
        ...sharedSort,
        field: "linkScore",
        label: "Link Diff",
        helpText:
          "Backlink & authority difficulty (0-100) from median PR, DA/DR, and referring domains: smaller means easier to outrank.",
        renderCell: (value, row) =>
          row.serpStatus === "pending" ? (
            pendingDot()
          ) : (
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
          label="Score"
          helpText="Overall SEO difficulty score (0-100): smaller means weaker competitors and easier to outrank (0-24 Very easy, 25-44 Easy, 45-64 Possible, 65+ Competitive)."
          field="totalScore"
          current={sortField}
          dir={sortDir}
          onToggle={toggleSort}
          className="justify-end"
        />
      ),
      cell: ({ row }) =>
        row.original.serpStatus === "pending" ? (
          pendingDot()
        ) : row.original.serpStatus === "failed" ? (
          <span className="text-xs text-base-content/45">SERP err</span>
        ) : (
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
