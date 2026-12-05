import type { ReactNode } from 'react';
import { Card, CardBody, CardHeader } from '@/components/ui';
import '../chart-theme.css';

/** Axis text colour and size shared by every chart (a CSS variable, so it follows the theme). */
export const AXIS_TICK = { fill: 'var(--ink-muted)', fontSize: 12 };

/** A titled card that holds one chart. */
export function ChartCard({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <Card>
      <CardHeader title={title} description={description} />
      <CardBody>{children}</CardBody>
    </Card>
  );
}

/** A colour swatch with text beside it, so colour is never the only way to tell series apart. */
export function LegendItem({ color, label }: { color: string; label: string }) {
  return (
    <li className="flex items-center gap-1.5">
      <span
        aria-hidden="true"
        className="size-2.5 shrink-0 rounded-sm"
        style={{ backgroundColor: color }}
      />
      {label}
    </li>
  );
}

interface TooltipPayloadItem {
  payload?: unknown;
}

/**
 * The hover card for a chart. Recharts hands the hovered row back as `payload[0].payload` (the row
 * we passed as data), and `children` decides how to describe it.
 */
export function ChartTooltip<Row>({
  active,
  payload,
  title,
  children,
}: {
  active?: boolean;
  payload?: readonly TooltipPayloadItem[];
  title: (row: Row) => string;
  children: (row: Row) => ReactNode;
}) {
  const row = payload?.[0]?.payload as Row | undefined;
  if (!active || !row) return null;
  return (
    <div className="max-w-64 rounded-control border bg-surface-raised p-3 text-sm shadow-raised">
      <p className="font-semibold text-ink">{title(row)}</p>
      <div className="mt-2 space-y-1">{children(row)}</div>
    </div>
  );
}

/** One "label ..... value" line inside a tooltip. */
export function TooltipLine({
  label,
  value,
  color,
}: {
  label: string;
  value: string;
  color?: string;
}) {
  return (
    <p className="flex items-center justify-between gap-6">
      <span className="flex items-center gap-1.5 text-ink-muted">
        {color && (
          <span
            aria-hidden="true"
            className="size-2.5 rounded-sm"
            style={{ backgroundColor: color }}
          />
        )}
        {label}
      </span>
      <span className="text-ink tabular-nums">{value}</span>
    </p>
  );
}

/**
 * The same numbers as the chart, as a real table that only screen readers see. The chart itself is
 * hidden from them (aria-hidden), so nobody has to explore bars one by one.
 */
export function ChartTable({
  caption,
  headers,
  rows,
}: {
  caption: string;
  headers: readonly string[];
  rows: ReadonlyArray<readonly string[]>;
}) {
  return (
    <div className="sr-only">
      <table>
        <caption>{caption}</caption>
        <thead>
          <tr>
            {headers.map((header) => (
              <th key={header} scope="col">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((cells) => (
            <tr key={cells[0]}>
              {cells.map((cell, index) =>
                index === 0 ? (
                  <th key={index} scope="row">
                    {cell}
                  </th>
                ) : (
                  <td key={index}>{cell}</td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
