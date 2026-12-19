/**
 * A /work stats chart card: bars drawn as SVG at the card's real width, a
 * legend, a tooltip per column and a Table view of the same numbers.
 */

import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import {
  bucketDate,
  bucketLabel,
  bucketTitle,
  chartMax,
  chartRows,
  PERIODS,
  shownLabels,
  type ChartRow,
  type ChartSpec,
  type Stats,
} from '../lib/work/stats';
import { Button } from './Button';

/** The plot height, --height-chart in global.css. */
const HEIGHT = 220;
const TOP = 8;
const BOTTOM = 24;
/** Rough width of one character of the 12px axis text, for spacing labels. */
const CHAR_PX = 7;
const RADIUS = 4;
/** The gap between stacked segments and between grouped bars. */
const GAP = 2;
const MAX_BAR = 16;

/** The width of `element`, kept current as it resizes; 0 until measured. */
function useWidth(element: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const node = element.current;
    if (!node) return;
    setWidth(node.clientWidth);
    const observer = new ResizeObserver(() => setWidth(node.clientWidth));
    observer.observe(node);
    return () => observer.disconnect();
  }, [element]);
  return width;
}

/** A bar from the baseline `bottom` up to `top`, its top corners rounded when `rounded`. */
function barPath(x: number, width: number, top: number, bottom: number, rounded: boolean): string {
  const r = rounded ? Math.min(RADIUS, width / 2, bottom - top) : 0;
  return [
    `M${x},${bottom}`,
    `V${top + r}`,
    r ? `Q${x},${top} ${x + r},${top}` : '',
    `H${x + width - r}`,
    r ? `Q${x + width},${top} ${x + width},${top + r}` : '',
    `V${bottom}Z`,
  ].join('');
}

interface Bar {
  path: string;
  colour: number;
}

/** The bars of one column whose band starts at `x`. */
function columnBars(spec: ChartSpec, row: ChartRow, x: number, band: number, y: (value: number) => number): Bar[] {
  const base = y(0);
  if (spec.kind === 'grouped') {
    const n = row.values.length;
    const width = Math.max(1, Math.min(MAX_BAR / 2, (band * 0.7 - GAP * (n - 1)) / n));
    const left = x + (band - (width * n + GAP * (n - 1))) / 2;
    return row.values.flatMap((value, i) =>
      value > 0 ? [{ path: barPath(left + i * (width + GAP), width, y(value), base, true), colour: spec.series[i].colour }] : [],
    );
  }
  const width = Math.max(1, Math.min(MAX_BAR, band * 0.6));
  const left = x + (band - width) / 2;
  const top = row.values.findLastIndex((value) => value > 0);
  const bars: Bar[] = [];
  let sum = 0;
  row.values.forEach((value, i) => {
    if (value <= 0) return;
    const bottom = y(sum) - (sum > 0 ? GAP : 0);
    sum += value;
    if (y(sum) < bottom) bars.push({ path: barPath(left, width, y(sum), bottom, i === top), colour: spec.series[i].colour });
  });
  return bars;
}

function Legend({ spec }: { spec: ChartSpec }) {
  return (
    <ul className="work-chart-legend">
      {spec.series.map(({ label, colour }) => (
        <li key={label}>
          <span className={`work-chart-swatch work-chart-series-${colour}`} aria-hidden="true" />
          {label}
        </li>
      ))}
    </ul>
  );
}

/** A column's numbers: each series and, for stacked bars, the total. */
function Tooltip({ spec, stats, row, left }: { spec: ChartSpec; stats: Stats; row: ChartRow; left: boolean }) {
  return (
    <div className={`work-chart-tooltip ${left ? 'is-left' : 'is-right'}`} role="status">
      <p className="work-chart-tooltip-title">{bucketTitle(row.start, stats.unit)}</p>
      <dl>
        {spec.series.map(({ label, colour }, i) => (
          <div key={label}>
            <dt>
              <span className={`work-chart-swatch work-chart-series-${colour}`} aria-hidden="true" />
              {label}
            </dt>
            <dd>{spec.format(row.values[i])}</dd>
          </div>
        ))}
        {spec.kind === 'stacked' && (
          <div className="work-chart-tooltip-total">
            <dt>Total</dt>
            <dd>{spec.format(row.total)}</dd>
          </div>
        )}
      </dl>
    </div>
  );
}

function Plot({ spec, stats, rows }: { spec: ChartSpec; stats: Stats; rows: ChartRow[] }) {
  const box = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const width = useWidth(box);
  const [active, setActive] = useState<number | null>(null);

  // A tap outside the chart hides the tooltip.
  useEffect(() => {
    if (active === null) return;
    const hide = (event: PointerEvent) => {
      if (!svg.current?.contains(event.target as Node)) setActive(null);
    };
    document.addEventListener('pointerdown', hide);
    return () => document.removeEventListener('pointerdown', hide);
  }, [active]);

  const axis = spec.axis(chartMax(rows, spec.kind));
  const top = axis.ticks[axis.ticks.length - 1];
  const labels = rows.map((row) => bucketLabel(row.start, stats.unit));
  const labelWidth = Math.max(...labels.map((label) => label.length)) * CHAR_PX + 8;
  const left = Math.max(...axis.ticks.map((tick) => axis.label(tick).length)) * CHAR_PX + 8;
  const right = labelWidth / 2;
  const plotWidth = Math.max(0, width - left - right);
  const band = rows.length ? plotWidth / rows.length : 0;
  const y = (value: number) => TOP + (HEIGHT - TOP - BOTTOM) * (1 - value / top);
  const shown = shownLabels(rows.length, plotWidth, labelWidth);

  return (
    <div className="work-chart-plot" ref={box}>
      {width > 0 && (
        <svg
          ref={svg}
          width={width}
          height={HEIGHT}
          role="img" aria-label={`${spec.title} chart`}
          // Hover follows a mouse only: a touch pointer also "leaves" when lifted, which would hide the tapped column at once.
          onPointerLeave={(event) => event.pointerType === 'mouse' && setActive(null)}
        >
          {axis.ticks.map((tick) => (
            <g key={tick}>
              <line className="work-chart-grid" x1={left} x2={left + plotWidth} y1={y(tick)} y2={y(tick)} />
              <text className="work-chart-text" x={left - 8} y={y(tick)} textAnchor="end" dominantBaseline="middle">
                {axis.label(tick)}
              </text>
            </g>
          ))}
          {rows.map((row, i) => {
            const x = left + i * band;
            return (
              <g key={row.start}>
                {active === i && <rect className="work-chart-highlight" x={x} y={TOP} width={band} height={y(0) - TOP} />}
                {columnBars(spec, row, x, band, y).map((bar, j) => (
                  <path key={j} className={`work-chart-series-${bar.colour}`} d={bar.path} />
                ))}
                {shown[i] && (
                  <text className="work-chart-text" x={x + band / 2} y={HEIGHT - 6} textAnchor="middle">
                    {labels[i]}
                  </text>
                )}
                <rect
                  className="work-chart-hit"
                  data-column={i}
                  x={x}
                  y={0}
                  width={band}
                  height={HEIGHT}
                  onPointerEnter={(event) => event.pointerType === 'mouse' && setActive(i)}
                  onClick={() => setActive(i)}
                />
              </g>
            );
          })}
        </svg>
      )}
      {active !== null && rows[active] && (
        <div className="work-chart-tooltip-anchor" style={{ left: left + (active + 0.5) * band }}>
          <Tooltip spec={spec} stats={stats} row={rows[active]} left={left + (active + 0.5) * band > width / 2} />
        </div>
      )}
    </div>
  );
}

/** The chart's numbers as a table, newest first. */
function Table({ spec, stats, rows }: { spec: ChartSpec; stats: Stats; rows: ChartRow[] }) {
  return (
    <div className="work-chart-table">
      <table>
        <thead>
          <tr>
            <th scope="col">{{ day: 'Day', week: 'Week', month: 'Month' }[stats.unit]}</th>
            {spec.series.map(({ label }) => (
              <th key={label} scope="col">
                {label}
              </th>
            ))}
            {spec.kind === 'stacked' && <th scope="col">Total</th>}
          </tr>
        </thead>
        <tbody>
          {[...rows].reverse().map((row) => (
            <tr key={row.start}>
              <th scope="row">{bucketDate(row.start, stats.unit)}</th>
              {row.values.map((value, i) => (
                <td key={i}>{spec.format(value)}</td>
              ))}
              {spec.kind === 'stacked' && <td>{spec.format(row.total)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** One chart in a card: title, period, legend, a Table/Chart switch and the chart or its table. */
export function ChartCard({ spec, stats, className }: { spec: ChartSpec; stats: Stats; className?: string }) {
  const id = useId();
  const [table, setTable] = useState(false);
  const rows = chartRows(stats, spec);
  return (
    <section className={`work-card work-chart${className ? ` ${className}` : ''}`} aria-labelledby={id}>
      <div className="work-chart-head">
        <div>
          <h2 id={id}>{spec.title}</h2>
          <p className="work-meta">{PERIODS[stats.unit]} · Madrid time</p>
        </div>
        <Button variant="secondary" onClick={() => setTable(!table)}>
          {table ? 'Chart' : 'Table'}
        </Button>
      </div>
      <Legend spec={spec} />
      {table ? <Table spec={spec} stats={stats} rows={rows} /> : <Plot spec={spec} stats={stats} rows={rows} />}
    </section>
  );
}
