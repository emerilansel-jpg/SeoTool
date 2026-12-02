import { useMemo } from "react";
import type { RowSelectionState } from "@tanstack/react-table";
import {
  AppDataTable,
  useAppTable,
  useSelectionAnchor,
} from "@/client/components/table/AppDataTable";
import type { SortDir } from "@/client/features/keywords/components";
import { EmptyFilterResults } from "@/client/features/keywords/page/keywordResearchFilters";
import type {
  KeywordResearchProMode,
  KeywordResearchProRow,
} from "@/shared/keyword-research-pro";
import { buildProColumns } from "./KeywordResearchProColumns";
import type { ProSortField } from "./keywordResearchProState";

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
      Object.fromEntries([...selectedRows].map((keyword) => [keyword, true])),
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
