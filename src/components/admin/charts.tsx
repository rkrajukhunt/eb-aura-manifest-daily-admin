'use client';

import type { ReactNode } from 'react';
import { Bar, BarChart, CartesianGrid, ComposedChart, Line, XAxis, YAxis } from 'recharts';

import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';

/**
 * The dashboard's three charts on shadcn/ui Chart (Recharts). Same data shapes
 * as before, so pages move over without touching their queries. Every chart
 * also renders its numbers as a visually hidden table for screen readers.
 */

export interface ColumnDatum {
  key: string;
  /** Axis label; empty string to leave a tick blank. */
  label: string;
  /** Full description for the tooltip and the hidden table. */
  title: string;
  value: number;
  /** Optional second series, drawn as a line. */
  secondary?: number;
  highlight?: boolean;
}

function HiddenTable({
  caption,
  head,
  rows,
}: {
  caption: string;
  head: string[];
  rows: (string | number)[][];
}) {
  return (
    <table className="sr-only">
      <caption>{caption}</caption>
      <thead>
        <tr>
          {head.map((h) => (
            <th key={h} scope="col">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => (
          <tr key={i}>
            {row.map((cell, j) => (
              <td key={j}>{cell}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function ColumnChart({
  data,
  valueLabel,
  secondaryLabel,
  caption,
  className,
}: {
  data: ColumnDatum[];
  valueLabel: string;
  secondaryLabel?: string;
  caption: string;
  className?: string;
}) {
  const config: ChartConfig = {
    value: { label: valueLabel, color: 'var(--chart-1)' },
    secondary: { label: secondaryLabel ?? '', color: 'var(--chart-2)' },
  };
  const hasSecondary = data.some((d) => d.secondary !== undefined);

  return (
    <figure className={className}>
      <ChartContainer config={config} className="aspect-auto h-56 w-full" aria-hidden>
        <ComposedChart data={data} margin={{ left: 0, right: 8, top: 8 }}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} interval={0} tickMargin={6} />
          <YAxis
            width={40}
            tickLine={false}
            axisLine={false}
            allowDecimals={false}
            tickFormatter={(v: number) => formatNumber(v)}
          />
          <ChartTooltip
            cursor={false}
            content={
              <ChartTooltipContent
                labelFormatter={(_label, payload) =>
                  (payload?.[0]?.payload as ColumnDatum | undefined)?.title ?? String(_label)
                }
              />
            }
          />
          <Bar
            dataKey="value"
            fill="var(--color-value)"
            radius={[3, 3, 0, 0]}
            isAnimationActive={false}
          />
          {hasSecondary ? (
            <Line
              dataKey="secondary"
              isAnimationActive={false}
              stroke="var(--color-secondary)"
              strokeWidth={2}
              dot={false}
              type="monotone"
            />
          ) : null}
        </ComposedChart>
      </ChartContainer>
      <HiddenTable
        caption={caption}
        head={['Period', valueLabel, ...(hasSecondary && secondaryLabel ? [secondaryLabel] : [])]}
        rows={data.map((d) => [
          d.title,
          d.value,
          ...(hasSecondary && secondaryLabel ? [d.secondary ?? 0] : []),
        ])}
      />
    </figure>
  );
}

export interface BarDatum {
  key: string;
  label: ReactNode;
  value: number;
  /** Small text after the number, e.g. "34 events". */
  note?: string;
}

/** Horizontal bars for a ranked list (platforms, actions, versions). */
export function BarList({
  data,
  unit,
  className,
}: {
  data: BarDatum[];
  /** Singular and plural, e.g. ['person', 'people']. */
  unit: readonly [string, string];
  className?: string;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <ul className={cn('grid gap-1.5', className)}>
      {data.map((d) => (
        <li
          key={d.key}
          className="relative flex items-center justify-between gap-4 px-2 py-1 text-sm"
        >
          <div
            aria-hidden
            className="absolute inset-y-0 left-0 rounded-md bg-muted"
            style={{ width: `${(d.value / max) * 100}%` }}
          />
          <span className="relative min-w-0 truncate">{d.label}</span>
          <span className="relative shrink-0 tabular-nums">
            {formatNumber(d.value)}{' '}
            <span className="text-muted-foreground">{d.value === 1 ? unit[0] : unit[1]}</span>
            {d.note ? <span className="text-muted-foreground"> · {d.note}</span> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

export interface StackSeries {
  key: string;
  label: string;
  /** Colour slot 1–6; 0 = neutral "Other". */
  slot: number;
}

export interface StackColumn {
  key: string;
  /** Axis label; empty string to leave a tick blank. */
  label: string;
  /** Full description for the tooltip and the hidden table. */
  title: string;
  segments: { key: string; value: number }[];
  total: number;
}

function slotColor(slot: number): string {
  if (slot <= 0) return 'var(--muted-foreground)';
  return `var(--chart-${((slot - 1) % 5) + 1})`;
}

/** Columns stacked by series (cost per day by artifact, tokens by kind). */
export function StackedColumnChart({
  data,
  series,
  format,
  caption,
  className,
}: {
  data: StackColumn[];
  series: StackSeries[];
  format: (value: number) => string;
  caption: string;
  className?: string;
}) {
  // Series keys can hold dots and slashes (model names); CSS variables can't.
  const safe = new Map(series.map((s, i) => [s.key, `s${i}`]));
  const config: ChartConfig = Object.fromEntries(
    series.map((s) => [safe.get(s.key) ?? s.key, { label: s.label, color: slotColor(s.slot) }]),
  );
  const rows = data.map((d) => ({
    label: d.label,
    title: d.title,
    ...Object.fromEntries(d.segments.map((seg) => [safe.get(seg.key) ?? seg.key, seg.value])),
  }));

  return (
    <figure className={className}>
      <ChartContainer config={config} className="aspect-auto h-64 w-full" aria-hidden>
        <BarChart data={rows} margin={{ left: 0, right: 8, top: 8 }}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} interval={0} tickMargin={6} />
          <YAxis
            width={56}
            tickLine={false}
            axisLine={false}
            tickFormatter={(v: number) => format(v)}
          />
          <ChartTooltip
            cursor={false}
            content={
              <ChartTooltipContent
                valueFormatter={(v) => format(v)}
                labelFormatter={(_label, payload) =>
                  (payload?.[0]?.payload as { title?: string } | undefined)?.title ?? String(_label)
                }
              />
            }
          />
          <ChartLegend content={<ChartLegendContent />} />
          {series.map((s, i) => (
            <Bar
              key={s.key}
              dataKey={safe.get(s.key) ?? s.key}
              stackId="stack"
              isAnimationActive={false}
              fill={`var(--color-${safe.get(s.key) ?? s.key})`}
              radius={i === series.length - 1 ? [3, 3, 0, 0] : 0}
            />
          ))}
        </BarChart>
      </ChartContainer>
      <HiddenTable
        caption={caption}
        head={['Period', ...series.map((s) => s.label), 'Total']}
        rows={data.map((d) => [
          d.title,
          ...series.map((s) => format(d.segments.find((seg) => seg.key === s.key)?.value ?? 0)),
          format(d.total),
        ])}
      />
    </figure>
  );
}
