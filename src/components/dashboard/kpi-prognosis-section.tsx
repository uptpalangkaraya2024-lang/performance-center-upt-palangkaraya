import { TrendingUp } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { KpiPrognosisChart } from "@/components/charts/kpi-prognosis-chart";
import { UptStatusBadge } from "@/components/kinerja-upt/upt-status-badge";
import { formatAchievement } from "@/components/kinerja-upt/format";
import type { PeriodPrognosis } from "@/types";

/** Prognosa Kinerja — read straight from DRAFT BARU (or the ULTG sheet):
 *  NKO per month up to the selected month, then a prognosis to December in
 *  which each KPI's REALISASI KOMULATIF stays at the selected month's value
 *  while TARGET KOMULATIF follows the sheet, scored with the sheet's own
 *  Pencapaian / bobot formulas (src/lib/lptk-prognosis.ts). */
export function KpiPrognosisSection({ prognosis, label, year }: { prognosis: PeriodPrognosis | null; label: string; year?: string }) {
  if (!prognosis) return null;
  const future = prognosis.months.filter((m) => m.projected);
  const dec = prognosis.months[11];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-1.5 text-lg font-extrabold">
          <TrendingUp className="size-5 text-primary" />
          Prognosa Kinerja — {label}
          {year ? <span className="text-sm font-normal text-muted-foreground">| s.d. Desember {year}</span> : null}
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          NKO (Total Bobot Proporsional) dihitung dengan rumus Pencapaian &amp; bobot sheet. Batang gelap = realisasi s.d.{" "}
          {prognosis.baseMonthLabel}; batang pudar = prognosa bila realisasi komulatif tetap seperti {prognosis.baseMonthLabel}{" "}
          sementara target komulatif terus naik mengikuti sheet.
          {dec?.nko !== null && dec?.projected ? (
            <>
              {" "}
              Prognosa NKO Desember:{" "}
              <b className="text-foreground">{dec.nko.toLocaleString("id-ID", { maximumFractionDigits: 2 })}</b>.
            </>
          ) : null}
        </p>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <KpiPrognosisChart data={prognosis.months.map((m) => ({ monthLabel: m.monthLabel, value: m.nko, isProjected: m.projected }))} />

        {future.length > 0 ? (
          <div>
            <p className="mb-1.5 text-xs font-bold tracking-wide text-muted-foreground uppercase">Prognosa KPI Merah/Kuning per Bulan</p>
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/70 text-left text-xs text-muted-foreground uppercase">
                    <th className="px-3 py-2.5 font-bold">Kinerja</th>
                    {future.map((col) => (
                      <th key={col.monthIndex} className="px-3 py-2.5 text-center font-bold">
                        {col.monthLabel}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(["merah", "kuning"] as const).map((kind) => (
                    <tr key={kind} className="border-b last:border-0">
                      <td className={kind === "merah" ? "bg-critical px-3 py-2 font-bold text-white" : "bg-warning px-3 py-2 font-bold text-warning-foreground"}>
                        {kind.toUpperCase()}
                      </td>
                      {future.map((col) => (
                        <td key={col.monthIndex} className="px-3 py-2 align-top text-xs text-foreground">
                          {col[kind].length ? col[kind].map((name) => <div key={name} className="mb-1 last:mb-0">{name}</div>) : <span className="text-muted-foreground">—</span>}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        {prognosis.kpis.length > 0 ? (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/70 text-left text-xs text-muted-foreground uppercase">
                  <th className="px-3 py-2.5 font-bold">KPI</th>
                  <th className="px-3 py-2.5 font-bold">{prognosis.baseMonthLabel}</th>
                  <th className="px-3 py-2.5 font-bold">Prognosa Des</th>
                  <th className="px-3 py-2.5 font-bold">Keterangan</th>
                </tr>
              </thead>
              <tbody>
                {prognosis.kpis.map((p) => (
                  <tr key={p.key} className="border-b last:border-0">
                    <td className="px-3 py-2 font-medium text-foreground">{p.displayName}</td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <UptStatusBadge status={p.status} />
                        <span className="text-xs tabular-nums text-muted-foreground">{formatAchievement(p.achievement)}</span>
                      </div>
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <UptStatusBadge status={p.endStatus} />
                        <span className="text-xs tabular-nums text-muted-foreground">{formatAchievement(p.endAchievement)}</span>
                      </div>
                    </td>
                    <td className="px-3 py-2 text-xs text-muted-foreground">{p.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="py-4 text-center text-sm text-success">Semua KPI diprognosa tetap hijau s.d. Desember.</p>
        )}
      </CardContent>
    </Card>
  );
}
