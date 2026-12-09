"use client";

import { useState, type ReactNode } from "react";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatAchievement, formatKpiValue } from "@/components/kinerja-upt/format";
import { UptStatusBadge } from "@/components/kinerja-upt/upt-status-badge";
import type { KpiDetailInfo, StatusLevel, UptKpiMonthlyPoint, UptWeightInfo } from "@/types";

interface DetailKpi {
  displayName: string;
  abbreviation?: string;
  unit: string | null;
  status: StatusLevel;
  targetValue: number | null;
  targetLabel: string | null;
  actualValue: number | null;
  actualLabel: string | null;
  achievement: number | null;
  monthlyTrend: UptKpiMonthlyPoint[] | null;
  weightInfo: UptWeightInfo | null;
  detail?: KpiDetailInfo | null;
}

function num(v: number | null, unit?: string | null): string {
  if (v === null) return "—";
  return formatKpiValue(v, null, unit ?? null);
}

/** Wraps a KPI card: clicking it (or Enter/Space) opens a pop-up with the
 *  KPI's FORMULA text and its formula-component lines from the sheet
 *  (e.g. TRAF: Σ MVA terganggu × waktu, Σ MVA dipelihara × waktu har,
 *  Σ MVA terpasang, jam bulan berjalan) for the selected month. */
export function KpiDetailDialog({ kpi, periodLabel, children }: { kpi: DetailKpi; periodLabel?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const d = kpi.detail;
  const hasTargetCols = d?.components.some((c) => c.targetMonthly !== null || c.targetCumulative !== null) ?? false;

  return (
    <>
      <div
        role="button"
        tabIndex={0}
        title="Klik untuk melihat detail"
        className="h-full cursor-pointer rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onClick={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        {children}
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              {kpi.abbreviation ? `${kpi.abbreviation} — ` : ""}
              {kpi.displayName}
              <UptStatusBadge status={kpi.status} />
            </DialogTitle>
            <DialogDescription>Detail perhitungan{periodLabel ? ` s.d. ${periodLabel}` : ""} — dari sheet kontrak kinerja.</DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ["Target komulatif", formatKpiValue(kpi.targetValue, kpi.targetLabel, kpi.unit)],
              ["Realisasi komulatif", formatKpiValue(kpi.actualValue, kpi.actualLabel, kpi.unit)],
              ["Pencapaian", formatAchievement(kpi.achievement)],
              [
                kpi.weightInfo?.sharedWith ? "Bobot grup / nilai" : "Bobot / nilai",
                kpi.weightInfo
                  ? `${kpi.weightInfo.weight} / ${kpi.weightInfo.weightedScore?.toLocaleString("id-ID", { maximumFractionDigits: 2 }) ?? "-"}`
                  : "—",
              ],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border bg-secondary px-3 py-2">
                <div className="text-[11px] text-muted-foreground">{label}</div>
                <div className="text-sm font-bold tabular-nums text-foreground">{value}</div>
              </div>
            ))}
          </div>
          {d && (d.targetMonthly !== null || d.actualMonthly !== null) ? (
            <p className="text-xs text-muted-foreground">
              Bulan ini saja — target bulanan <b className="text-foreground">{num(d.targetMonthly, kpi.unit)}</b>, realisasi bulanan{" "}
              <b className="text-foreground">{num(d.actualMonthly, kpi.unit)}</b>.
            </p>
          ) : null}

          {d?.formula ? (
            <div>
              <p className="mb-1 text-xs font-bold tracking-wide text-muted-foreground uppercase">Formula</p>
              <p className="rounded-lg border bg-secondary px-3 py-2 text-sm whitespace-pre-line text-foreground">{d.formula}</p>
            </div>
          ) : null}

          {d && d.components.length > 0 ? (
            <div>
              <p className="mb-1 text-xs font-bold tracking-wide text-muted-foreground uppercase">Komponen perhitungan</p>
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-muted/70 text-xs text-muted-foreground">
                      <th className="px-3 py-2 text-left font-bold">Komponen</th>
                      {hasTargetCols ? <th className="px-3 py-2 text-right font-bold">Target bln</th> : null}
                      <th className="px-3 py-2 text-right font-bold">Realisasi bln</th>
                      {hasTargetCols ? <th className="px-3 py-2 text-right font-bold">Target kom.</th> : null}
                      <th className="px-3 py-2 text-right font-bold">Realisasi kom.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.components.map((c, i) => (
                      <tr key={i} className="border-b last:border-0">
                        <td className="px-3 py-2 text-foreground">
                          {c.label}
                          {c.unit ? <span className="ml-1 text-xs text-muted-foreground">({c.unit})</span> : null}
                        </td>
                        {hasTargetCols ? <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{num(c.targetMonthly)}</td> : null}
                        <td className="px-3 py-2 text-right tabular-nums text-foreground">{num(c.actualMonthly)}</td>
                        {hasTargetCols ? <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{num(c.targetCumulative)}</td> : null}
                        <td className="px-3 py-2 text-right font-semibold tabular-nums text-foreground">{num(c.actualCumulative)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">KPI ini tidak punya baris komponen di sheet — nilainya diisi langsung.</p>
          )}

          {kpi.monthlyTrend && kpi.monthlyTrend.length > 0 ? (
            <div>
              <p className="mb-1 text-xs font-bold tracking-wide text-muted-foreground uppercase">Realisasi komulatif per bulan</p>
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full text-xs">
                  <tbody>
                    <tr className="border-b bg-muted/70 text-muted-foreground">
                      {kpi.monthlyTrend.map((p) => (
                        <th key={p.month} className="px-2 py-1.5 text-center font-bold">
                          {p.month}
                        </th>
                      ))}
                    </tr>
                    <tr>
                      {kpi.monthlyTrend.map((p) => (
                        <td key={p.month} className="px-2 py-1.5 text-center tabular-nums text-foreground">
                          {p.value === null ? "—" : (Math.round(p.value * 100) / 100).toLocaleString("id-ID", { maximumFractionDigits: 2 })}
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
