"use client";

import { useMemo, useState } from "react";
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
 * line and the target line are directly comparable.
 */

const RANGES = [
  { key: "7", label: "7 T", days: 7 },
  { key: "30", label: "30 T", days: 30 },
  { key: "90", label: "90 T", days: 90 },
  { key: "max", label: "Max", days: null },
] as const;

type RangeKey = (typeof RANGES)[number]["key"];

export function PriceChart({
  points,
  targetValue,
  targetLabel,
  now,
}: {
  points: ChartPoint[];
  targetValue: number | null;
  targetLabel: string | null;
  /**
   * The moment the range buttons measure back from, supplied by the server.
   *
   * Deliberately a prop rather than `Date.now()` in the render: reading the
   * clock while rendering is impure, and it was also wrong — the value was
   * captured once per `[points, range]`, so a page left open across midnight
   * kept filtering against yesterday without anything showing it.
   */
  now: number;
}) {
  const [range, setRange] = useState<RangeKey>("30");

  const visible = useMemo(() => {
    const days = RANGES.find((r) => r.key === range)?.days ?? null;
    if (days === null) return points;

    const cutoff = now - days * 24 * 60 * 60 * 1000;
    return points.filter((point) => point.timestamp >= cutoff);
  }, [points, range, now]);

  const emptyRange = points.length > 0 && visible.length === 0;

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <div className="flex gap-1">
          {RANGES.map((option) => (
            <button
              key={option.key}
              type="button"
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
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: "var(--color-ink-fainter)" }}
              tickLine={false}
              axisLine={false}
              minTickGap={24}
            />
            <YAxis
              domain={["auto", "auto"]}
              tick={{ fontSize: 11, fill: "var(--color-ink-fainter)" }}
              tickLine={false}
              axisLine={false}
              width={56}
              tickFormatter={(value: number) => `${value.toFixed(0)} €`}
            />
            <Tooltip
              formatter={(value) => [
                typeof value === "number"
                  ? `${value.toFixed(2).replace(".", ",")} €`
                  : String(value ?? "—"),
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
              dot={false}
            />
          </LineChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}
