"use client";

import { Bar, CartesianGrid, Cell, ComposedChart, LabelList, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export interface PrognosisChartPoint {
  monthLabel: string;
  value: number | null;
  isProjected: boolean;
}

/** NKO (Total Bobot Proporsional) per month, Jan–Dec: solid bars for months
 *  already reported, lighter bars for the prognosis months, a connecting
 *  trend line and a 100 reference line. */
export function KpiPrognosisChart({ data, valueName = "NKO" }: { data: PrognosisChartPoint[]; valueName?: string }) {
  const chartData = data.map((d) => ({ ...d, value: d.value !== null ? Math.round(d.value * 100) / 100 : null }));
  const maxValue = Math.max(110, ...chartData.map((d) => d.value ?? 0));

  return (
    <ResponsiveContainer width="100%" height={260}>
      <ComposedChart data={chartData} margin={{ top: 24, right: 16, left: -16, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
        <XAxis dataKey="monthLabel" tickLine={false} axisLine={false} fontSize={11} stroke="var(--muted-foreground)" />
        <YAxis domain={[0, Math.ceil(maxValue * 1.12)]} tickLine={false} axisLine={false} fontSize={12} stroke="var(--muted-foreground)" />
        <Tooltip
          contentStyle={{
            background: "var(--card)",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius-md)",
            fontSize: 12,
          }}
          formatter={(v: unknown, _n: unknown, item: { payload?: PrognosisChartPoint }) => [
            typeof v === "number" ? v.toLocaleString("id-ID", { maximumFractionDigits: 2 }) : "-",
            item?.payload?.isProjected ? `${valueName} (prognosa)` : valueName,
          ]}
        />
        <ReferenceLine y={100} stroke="var(--success)" strokeDasharray="4 4" />
        <Bar dataKey="value" name={valueName} radius={[4, 4, 0, 0]} barSize={28}>
          {chartData.map((d, i) => (
            <Cell key={i} fill={d.isProjected ? "var(--primary)" : "var(--brand)"} fillOpacity={d.isProjected ? 0.35 : 0.85} />
          ))}
        </Bar>
        <Line type="monotone" dataKey="value" name="Tren" tooltipType="none" stroke="var(--critical)" strokeWidth={2} dot={{ r: 3, fill: "var(--critical)" }} connectNulls>
          <LabelList
            dataKey="value"
            position="top"
            style={{ fontSize: 10, fill: "var(--critical)", fontWeight: 700 }}
            formatter={(v: unknown) => (typeof v === "number" ? v.toFixed(2) : "")}
          />
        </Line>
      </ComposedChart>
    </ResponsiveContainer>
  );
}
