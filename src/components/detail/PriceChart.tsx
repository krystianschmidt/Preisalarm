"use client";

import { useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import type { ChartPoint } from "@/lib/view/detail";

/**
 * Receives plain serializable data — no Date objects, no database access. The
 * values are already reduced to the target's basis by the view model, so the
 * line and the target line are directly comparable, and everything that is
 * said about a point in words arrives finished as well.
 */

const RANGES = [
  { key: "7", label: "7 T", days: 7 },
  { key: "30", label: "30 T", days: 30 },
  { key: "90", label: "90 T", days: 90 },
  { key: "max", label: "Max", days: null },
] as const;

type RangeKey = (typeof RANGES)[number]["key"];

/**
 * An amount on the price axis. Whole numbers, unless the course moves within a
 * few of them: from 4,20 to 6,49 the axis read 4, 5, 5, 6, 7.
 */
function axisLabel(values: readonly number[], symbol: string) {
  const cents = Math.max(...values) - Math.min(...values) < 10;
  const format = new Intl.NumberFormat("de-DE", {
    minimumFractionDigits: cents ? 2 : 0,
    maximumFractionDigits: cents ? 2 : 0,
  });
  return (value: number) => `${format.format(value)} ${symbol}`;
}

export function PriceChart({
  points,
  targetValue,
  targetLabel,
  currencySymbol,
  now,
}: {
  points: ChartPoint[];
  targetValue: number | null;
  targetLabel: string | null;
  currencySymbol: string;
  /**
   * The moment the range buttons measure back from, supplied by the server.
   *
   * Deliberately a prop rather than `Date.now()` in the render: reading the
   * clock while rendering is impure.
   */
  now: number;
}) {
  const [range, setRange] = useState<RangeKey>("30");

  const days = RANGES.find((option) => option.key === range)?.days ?? null;
  const cutoff = days === null ? -Infinity : now - days * 24 * 60 * 60 * 1000;
  const visible = points.filter((point) => point.timestamp >= cutoff);
  const emptyRange = points.length > 0 && visible.length === 0;

  const labels = new Map(visible.map((p) => [p.timestamp, p.label]));
  const amounts = visible.map((point) => point.value);
  if (targetValue !== null) amounts.push(targetValue);

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <div className="flex gap-1">
          {RANGES.map((option) => (
            <button
              key={option.key}
              type="button"
              aria-pressed={range === option.key}
              onClick={() => setRange(option.key)}
              className={[
                "rounded-[var(--radius-chip)] px-2.5 py-1 text-[12px] transition-colors",
                range === option.key
                  ? "bg-accent-tint font-semibold text-accent"
                  : "text-ink-faint hover:bg-line-softer",
              ].join(" ")}
            >
              {option.label}
            </button>
          ))}
        </div>
        {targetLabel ? (
          <span className="flex items-center gap-1.5 text-[11.5px] text-ink-faint">
            <span className="inline-block h-0 w-4 border-t-2 border-dashed border-good" />
            {targetLabel}
          </span>
        ) : null}
      </div>

      {emptyRange ? (
        <div className="flex h-[260px] items-center justify-center text-center text-[13px] text-ink-faint">
          <div>
            <p>Keine Messungen in diesem Zeitraum.</p>
            <button
              type="button"
              onClick={() => setRange("max")}
              className="mt-2 text-[12.5px] font-semibold text-accent underline"
            >
              Gesamten Verlauf zeigen
            </button>
          </div>
        </div>
      ) : (
        <ResponsiveContainer width="100%" height={260}>
          <LineChart
            data={visible}
            margin={{ top: 8, right: 8, bottom: 4, left: 4 }}
          >
            <CartesianGrid stroke="var(--color-line-soft)" vertical={false} />
            {/*
              A real time axis. Spaced by count, a gap of two months looked
              like one of a day.
            */}
            <XAxis
              dataKey="timestamp"
              type="number"
              scale="time"
              domain={["dataMin", "dataMax"]}
              ticks={visible.map((point) => point.timestamp)}
              tickFormatter={(at: number) => labels.get(at) ?? ""}
              tick={{ fontSize: 11, fill: "var(--color-ink-fainter)" }}
              tickLine={false}
              axisLine={false}
              minTickGap={24}
              tickMargin={8}
            />
            <YAxis
              domain={["auto", "auto"]}
              tick={{ fontSize: 11, fill: "var(--color-ink-fainter)" }}
              tickLine={false}
              axisLine={false}
              width={64}
              tickFormatter={axisLabel(amounts, currencySymbol)}
            />
            <Tooltip
              labelFormatter={(at) => labels.get(Number(at)) ?? ""}
              formatter={(_value, _name, item) => [
                (item.payload as ChartPoint).price,
                "Preis",
              ]}
              contentStyle={{
                fontSize: 12,
                borderRadius: 10,
                border: "1px solid var(--color-line)",
              }}
            />
            {targetValue !== null ? (
              <ReferenceLine
                y={targetValue}
                // The distance to the target is what the chart is for, so the
                // line stays in view when no price has come near it.
                ifOverflow="extendDomain"
                stroke="var(--color-good)"
                strokeDasharray="5 4"
                strokeWidth={1.5}
              />
            ) : null}
            <Line
              type="monotone"
              dataKey="value"
              stroke="var(--color-series-1)"
              strokeWidth={2.4}
              // One measurement in the chosen range makes no line.
              dot={visible.length === 1}
            />
          </LineChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}
