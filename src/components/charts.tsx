import type { ReactNode } from 'react';

import { formatNumber } from '@/lib/format';

/**
 * Charts as plain HTML/CSS — no chart library, no client JavaScript. Every
 * chart also renders its numbers as a visually hidden table, so the data is
 * readable by screen readers and survives a copy-paste.
 */

export interface ColumnDatum {
  key: string;
  /** Axis label; empty string to leave a tick blank. */
  label: string;
  /** Full description for the tooltip and the hidden table. */
  title: string;
  value: number;
  /** Optional second series drawn as a thin marker inside the column. */
  secondary?: number;
  highlight?: boolean;
}

export function ColumnChart({
  data,
  valueLabel,
  secondaryLabel,
  caption,
}: {
  data: ColumnDatum[];
  valueLabel: string;
  secondaryLabel?: string;
  caption: string;
}) {
  const max = Math.max(1, ...data.map((d) => Math.max(d.value, d.secondary ?? 0)));
  const peak = Math.max(0, ...data.map((d) => d.value));

  return (
    <figure className="chart">
      <div className="chart-scale" aria-hidden>
        <span>{formatNumber(max)}</span>
        <span>{formatNumber(Math.round(max / 2))}</span>
        <span>0</span>
      </div>
      <div className="chart-plot" aria-hidden>
        {data.map((d) => (
          <div
            key={d.key}
            className={`chart-col${d.highlight ? ' chart-col-highlight' : ''}`}
            title={`${d.title}: ${formatNumber(d.value)} ${valueLabel}${
              d.secondary !== undefined && secondaryLabel
                ? ` · ${formatNumber(d.secondary)} ${secondaryLabel}`
                : ''
            }`}
          >
            <div className="chart-bar-track">
              <div
                className={`chart-bar${d.value === peak && peak > 0 ? ' chart-bar-peak' : ''}`}
                style={{ height: `${(d.value / max) * 100}%` }}
              />
              {d.secondary !== undefined && d.secondary > 0 && (
                <div
                  className="chart-bar-secondary"
                  style={{ height: `${(d.secondary / max) * 100}%` }}
                />
              )}
            </div>
            <span className="chart-tick">{d.label}</span>
          </div>
        ))}
      </div>
      <figcaption className="chart-legend">
        <span className="legend-item">
          <span className="legend-swatch legend-primary" /> {valueLabel}
        </span>
        {secondaryLabel && (
          <span className="legend-item">
            <span className="legend-swatch legend-secondary" /> {secondaryLabel}
          </span>
        )}
      </figcaption>
      <table className="sr-only">
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Period</th>
            <th scope="col">{valueLabel}</th>
            {secondaryLabel && <th scope="col">{secondaryLabel}</th>}
          </tr>
        </thead>
        <tbody>
          {data.map((d) => (
            <tr key={d.key}>
              <th scope="row">{d.title}</th>
              <td>{d.value}</td>
              {secondaryLabel && <td>{d.secondary ?? 0}</td>}
            </tr>
          ))}
        </tbody>
      </table>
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

export function BarList({
  data,
  unit,
}: {
  data: BarDatum[];
  /** Singular and plural, e.g. ['person', 'people']. */
  unit: readonly [string, string];
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <ul className="barlist">
      {data.map((d) => (
        <li key={d.key} className="barlist-row">
          <div
            className="barlist-fill"
            style={{ width: `${(d.value / max) * 100}%` }}
            aria-hidden
          />
          <span className="barlist-label">{d.label}</span>
          <span className="barlist-value">
            {formatNumber(d.value)}{' '}
            <span className="muted">{d.value === 1 ? unit[0] : unit[1]}</span>
            {d.note && <span className="barlist-note"> · {d.note}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

export interface StackSeries {
  key: string;
  label: string;
  /** Categorical colour slot 1–6 (validated light and dark); 0 = neutral "Other". */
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

/**
 * Columns stacked by series (cost per day by artifact, tokens by kind). Colour
 * follows the series, never its rank; a legend is always shown and every
 * segment has its own tooltip. The numbers are also in a visually hidden table.
 */
export function StackedColumnChart({
  data,
  series,
  format,
  caption,
}: {
  data: StackColumn[];
  series: StackSeries[];
  format: (value: number) => string;
  caption: string;
}) {
  const max = Math.max(0, ...data.map((d) => d.total));
  const scaleMax = max > 0 ? max : 1;
  const labels = new Map(series.map((s) => [s.key, s]));

  return (
    <figure className="chart">
      <div className="chart-scale" aria-hidden>
        <span>{max > 0 ? format(max) : ''}</span>
        <span>{max > 0 ? format(max / 2) : ''}</span>
        <span>0</span>
      </div>
      <div className="chart-plot" aria-hidden>
        {data.map((d) => (
          <div key={d.key} className="chart-col" title={`${d.title}: ${format(d.total)}`}>
            <div className="chart-bar-track">
              <div className="chart-stack" style={{ height: `${(d.total / scaleMax) * 100}%` }}>
                {[...d.segments].reverse().map((s) => (
                  <div
                    key={s.key}
                    className={`chart-seg series-${labels.get(s.key)?.slot ?? 0}`}
                    // Shares, not raw values: flex-grow under 1 in total leaves space unfilled.
                    style={{ flexGrow: d.total > 0 ? s.value / d.total : 0 }}
                    title={`${d.title} · ${labels.get(s.key)?.label ?? s.key}: ${format(s.value)}`}
                  />
                ))}
              </div>
            </div>
            <span className="chart-tick">{d.label}</span>
          </div>
        ))}
      </div>
      <figcaption className="chart-legend chart-legend-wrap">
        {series.map((s) => (
          <span key={s.key} className="legend-item">
            <span className={`legend-swatch series-${s.slot}`} /> {s.label}
          </span>
        ))}
      </figcaption>
      <table className="sr-only">
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            {series.map((s) => (
              <th key={s.key} scope="col">
                {s.label}
              </th>
            ))}
            <th scope="col">Total</th>
          </tr>
        </thead>
        <tbody>
          {data.map((d) => (
            <tr key={d.key}>
              <th scope="row">{d.title}</th>
              {series.map((s) => (
                <td key={s.key}>{format(d.segments.find((x) => x.key === s.key)?.value ?? 0)}</td>
              ))}
              <td>{format(d.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
