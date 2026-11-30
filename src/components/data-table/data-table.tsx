'use client';

import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type OnChangeFn,
  type RowSelectionState,
  type SortingState,
} from '@tanstack/react-table';
import { useState, type ReactNode } from 'react';

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { cn } from '@/lib/utils';

/**
 * The one table every page uses, on TanStack Table.
 *
 * Sorting is client-side by default (small breakdown tables); a server-sorted
 * list (Users) passes `manualSorting` and sorts in SQL instead. Row selection
 * is opt-in (Test users). Paging lives outside, in <DataTablePagination>, so
 * the page number can sit in the URL.
 */
export function DataTable<TData, TValue = unknown>({
  columns,
  data,
  getRowId,
  emptyMessage = 'No rows.',
  manualSorting = false,
  sorting: controlledSorting,
  onSortingChange,
  rowSelection,
  onRowSelectionChange,
  enableRowSelection,
  rowClassName,
  className,
  caption,
  plain = false,
}: {
  columns: ColumnDef<TData, TValue>[];
  data: TData[];
  getRowId?: (row: TData, index: number) => string;
  emptyMessage?: ReactNode;
  manualSorting?: boolean;
  /** Controlled sorting, for a list sorted in SQL with the sort in the URL. */
  sorting?: SortingState;
  onSortingChange?: OnChangeFn<SortingState>;
  rowSelection?: RowSelectionState;
  onRowSelectionChange?: OnChangeFn<RowSelectionState>;
  enableRowSelection?: boolean | ((row: { original: TData }) => boolean);
  rowClassName?: (row: TData) => string | undefined;
  className?: string;
  caption?: ReactNode;
  /** No outer border, for a table that fills a SectionCard edge to edge. */
  plain?: boolean;
}) {
  const [sorting, setSorting] = useState<SortingState>([]);

  // TanStack Table returns new functions each render; React Compiler skips this component.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data,
    columns,
    state: { sorting: controlledSorting ?? sorting, ...(rowSelection ? { rowSelection } : {}) },
    onSortingChange: onSortingChange ?? setSorting,
    ...(onRowSelectionChange ? { onRowSelectionChange } : {}),
    enableRowSelection: enableRowSelection ?? false,
    manualSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    ...(getRowId ? { getRowId } : {}),
  });

  return (
    <div className={cn(!plain && 'overflow-hidden rounded-lg border bg-card', className)}>
      <Table>
        {caption ? <caption className="sr-only">{caption}</caption> : null}
        <TableHeader className="bg-muted/50">
          {table.getHeaderGroups().map((headerGroup) => (
            <TableRow key={headerGroup.id} className="hover:bg-transparent">
              {headerGroup.headers.map((header) => (
                <TableHead
                  key={header.id}
                  className={cn(
                    'px-3 text-xs text-muted-foreground',
                    header.column.columnDef.meta?.className,
                  )}
                  aria-sort={
                    header.column.getIsSorted() === 'asc'
                      ? 'ascending'
                      : header.column.getIsSorted() === 'desc'
                        ? 'descending'
                        : undefined
                  }
                >
                  {header.isPlaceholder
                    ? null
                    : flexRender(header.column.columnDef.header, header.getContext())}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.length ? (
            table.getRowModel().rows.map((row) => (
              <TableRow
                key={row.id}
                data-state={row.getIsSelected() ? 'selected' : undefined}
                className={rowClassName?.(row.original)}
              >
                {row.getVisibleCells().map((cell) => (
                  <TableCell
                    key={cell.id}
                    className={cn('px-3', cell.column.columnDef.meta?.className)}
                  >
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>
                ))}
              </TableRow>
            ))
          ) : (
            <TableRow className="hover:bg-transparent">
              <TableCell
                colSpan={columns.length}
                className="h-24 text-center text-muted-foreground"
              >
                {emptyMessage}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
