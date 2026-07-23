"use client";

import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Line,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine,
  Legend,
} from "recharts";
import type { DailyWeather } from "@/lib/types";

type Props = {
  days: DailyWeather[];
};

function CustomTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{ dataKey: string; value: number; color?: string; payload: DailyWeather }>;
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload;
  return (
    <div className="rounded-xl border border-border bg-background-elevated px-3.5 py-2.5 shadow-lg text-sm">
      <p className="font-medium">{label}</p>
      {row?.tempHigh != null && (
        <p className="text-warm">High {row.tempHigh}°F</p>
      )}
      {row?.tempLow != null && <p className="text-cool">Low {row.tempLow}°F</p>}
      {row?.precipitationChance != null && (
        <p className="text-foreground-muted">
          {row.precipitationChance}% precip. chance
        </p>
      )}
      {row?.precipitationAmount != null && (
        <p className="text-foreground-muted">
          {row.precipitationAmount}&quot; precipitation
        </p>
      )}
      <p className="text-xs text-foreground-muted mt-0.5">
        {row?.isForecast ? "Forecast" : "Observed"}
      </p>
    </div>
  );
}

export function WeatherChart({ days }: Props) {
  const todayIndex = days.findIndex((d) => d.isForecast);
  const todayLabel = todayIndex >= 0 ? days[todayIndex].label : undefined;

  const precipKey = days.some((d) => d.precipitationChance != null)
    ? "precipitationChance"
    : "precipitationAmount";
  const precipLabel =
    precipKey === "precipitationChance" ? "Precip. chance (%)" : "Precip. (in)";

  return (
    <div className="card p-5 sm:p-6 animate-fade-up">
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-display text-base font-semibold">
          Temperature &amp; precipitation trend
        </h2>
        <span className="text-xs text-foreground-muted">°F</span>
      </div>
      <div className="h-72 -ml-2">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={days} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="highFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--warm)" stopOpacity={0.35} />
                <stop offset="100%" stopColor="var(--warm)" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 12, fill: "var(--foreground-muted)" }}
              axisLine={{ stroke: "var(--border)" }}
              tickLine={false}
            />
            <YAxis
              yAxisId="temp"
              tick={{ fontSize: 12, fill: "var(--foreground-muted)" }}
              axisLine={false}
              tickLine={false}
              width={36}
            />
            <YAxis
              yAxisId="precip"
              orientation="right"
              tick={{ fontSize: 12, fill: "var(--foreground-muted)" }}
              axisLine={false}
              tickLine={false}
              width={36}
            />
            <Tooltip content={<CustomTooltip />} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            {todayLabel && (
              <ReferenceLine
                x={todayLabel}
                yAxisId="temp"
                stroke="var(--accent)"
                strokeDasharray="4 4"
                label={{
                  value: "Today",
                  position: "top",
                  fontSize: 11,
                  fill: "var(--accent)",
                }}
              />
            )}
            <Bar
              yAxisId="precip"
              dataKey={precipKey}
              name={precipLabel}
              fill="var(--cool)"
              opacity={0.35}
              radius={[4, 4, 0, 0]}
              barSize={18}
            />
            <Area
              yAxisId="temp"
              type="monotone"
              dataKey="tempHigh"
              name="High °F"
              stroke="var(--warm)"
              fill="url(#highFill)"
              strokeWidth={2.5}
              dot={{ r: 3 }}
              connectNulls
            />
            <Line
              yAxisId="temp"
              type="monotone"
              dataKey="tempLow"
              name="Low °F"
              stroke="var(--accent)"
              strokeWidth={2}
              dot={{ r: 3 }}
              connectNulls
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
