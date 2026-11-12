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
