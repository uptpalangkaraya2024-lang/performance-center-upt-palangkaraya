"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Check, CheckCircle2, Circle, Copy, Download, ImageIcon, MessageSquareText, Printer, RotateCcw } from "lucide-react";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  LabelList,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ExportExcelButton } from "@/components/dashboard/export-excel-button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  MONTH_ABBR_ID,
  MONTH_FULL_ID,
  buildFourDxAchievementSummaries,
  buildFourDxInsightRecap,
  buildFourDxOutcomeChart,
  buildFourDxOutcomeStatuses,
  buildFourDxUltgDetailRows,
  buildFourDxUltgResume,
  buildFourDxWigs,
  extractWigOutcomeTarget,
  formatFourDxWaRecap,
  monthAbbrIndex,
  resolvePeriodRange,
  type FourDxAchievementSummary,
  type FourDxOutcomeChartPoint,
  type FourDxOutcomeStatus,
  type FourDxUltgDetailRow,
  type FourDxUltgResumeEntry,
} from "@/lib/four-dx-compute";
import { drawFourDxDetailImage } from "@/lib/four-dx-detail-image";
import { cn } from "@/lib/utils";
import type { FourDxLm, FourDxOutcomeSnapshot, FourDxSnapshot, FourDxWig } from "@/types";

// One accent color per WIG — same sticky-banner pattern as AHI Bay Line
// (src/components/ahi/bay-line-report.tsx) and Gangguan.
const WIG_COLORS = ["var(--chart-1)", "var(--brand)", "var(--chart-4)", "var(--chart-3)"];

function wigAnchorId(wigNumber: number): string {
  return `wig-${wigNumber}`;
}

function lmAnchorId(lmCode: string): string {
  return `lm-${lmCode.replace(".", "-")}`;
}

function jumpTo(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function formatPercent(v: number | null): string {
  if (v === null) return "—";
  return `${Math.round(v * 100)}%`;
}

function StatusPill({ status }: { status: FourDxLm["status"] }) {
  const cls =
    status === "tercapai"
      ? "border-success/40 bg-success/20 text-success"
      : "border-warning/50 bg-warning/20 text-warning-foreground";
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-bold whitespace-nowrap", cls)}>
      {status !== "tercapai" ? <AlertTriangle className="size-3" /> : null}
      {status === "tercapai" ? "Tercapai" : "Belum"}
    </span>
  );
}

// Used ONLY for the "belum tercapai" case in the ULTG/UPT recap tables
// below — deliberately asymmetric with the achieved case (plain bold
// success-colored text, no badge), same reasoning as ABO's own
// NotAchievedBadge (src/components/abo/abo-snapshot-view.tsx): a uniform
// color treatment on every cell reads as noise, not signal. Giving only
// the exception a bordered, icon-bearing pill is what actually catches the
// eye scanning a dense WIG/ULTG matrix.
function NotAchievedBadge({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-warning/60 bg-warning/25 px-2 py-0.5 text-xs font-bold whitespace-nowrap text-warning-foreground">
      <AlertTriangle className="size-3" />
      {children}
    </span>
  );
}

function ResumeTable({ wigs }: { wigs: FourDxWig[] }) {
  return (
    <div className="overflow-x-auto rounded-lg border print:break-inside-avoid">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b bg-muted/70 text-left text-xs text-muted-foreground uppercase">
            <th className="px-3 py-2.5 font-bold">WIG / Lead Measure</th>
            <th className="px-3 py-2.5 font-bold">Target Mingguan</th>
            <th className="px-3 py-2.5 font-bold">Realisasi Mingguan</th>
            <th className="px-3 py-2.5 font-bold">%</th>
            <th className="px-3 py-2.5 font-bold">Status</th>
          </tr>
        </thead>
        <tbody>
          {wigs.map((wig) => (
            <Fragment key={wig.number}>
              <tr className="border-b bg-muted/20">
                <td colSpan={5} className="px-3 py-1.5 text-xs font-bold tracking-tight text-foreground">
                  WIG {wig.number}
                </td>
              </tr>
              {wig.lms.map((lm) => (
                <tr
                  key={lm.code}
                  onClick={() => jumpTo(lmAnchorId(lm.code))}
                  className="cursor-pointer border-b last:border-0 hover:bg-muted/10 print:cursor-auto"
                >
                  <td className="px-3 py-2 pl-6 text-foreground">
                    <span className="font-medium">LM {lm.code}</span>{" "}
                    <span className="text-muted-foreground">{lm.description}</span>
                  </td>
                  <td className="px-3 py-2 tabular-nums text-muted-foreground">{lm.targetMingguan}</td>
                  <td className="px-3 py-2 tabular-nums text-muted-foreground">{lm.realisasiMingguan}</td>
                  <td className="px-3 py-2 tabular-nums text-muted-foreground">
                    {formatPercent(lm.percentRealisasiMingguan)}
                  </td>
                  <td className="px-3 py-2">
                    <StatusPill status={lm.status} />
                  </td>
                </tr>
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Scoped to WIG 2 & 4 only — see buildFourDxUltgResume's own comment for
// why WIG 1 & 3 can't honestly be split per ULTG with the data available.
function UltgResumeTable({ entries }: { entries: FourDxUltgResumeEntry[] }) {
  if (entries.length === 0) {
    return <p className="text-sm text-muted-foreground">Belum ada Lead Measure tingkat ULTG terjadwal pada periode ini.</p>;
  }
  return (
    <div className="overflow-x-auto rounded-lg border print:break-inside-avoid">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b bg-muted/70 text-left text-xs text-muted-foreground uppercase">
            <th className="px-3 py-2.5 font-bold">ULTG</th>
            <th className="px-3 py-2.5 font-bold text-right">LM Dievaluasi</th>
            <th className="px-3 py-2.5 font-bold text-right">Tercapai</th>
            <th className="px-3 py-2.5 font-bold text-right">%</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => (
            <tr key={entry.ultg} className="border-b last:border-0">
              <td className="px-3 py-2 font-medium text-foreground">{entry.ultg}</td>
              <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{entry.lmsEvaluated}</td>
              <td className="px-3 py-2 text-right tabular-nums text-success">{entry.lmsTercapai}</td>
              <td className="px-3 py-2 text-right tabular-nums">
                {entry.percentTercapai === null ? (
                  <span className="text-muted-foreground">—</span>
                ) : entry.percentTercapai >= 1 ? (
                  <span className="font-bold text-success">{formatPercent(entry.percentTercapai)}</span>
                ) : (
                  <NotAchievedBadge>{formatPercent(entry.percentTercapai)}</NotAchievedBadge>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Short labels for the per-ULTG column groups — "ULTG " is already implied
// by the section heading, so dropping it keeps 3 extra column-pairs legible.
const ULTG_SHORT_LABELS = ["Palangkaraya", "Pangkalan Bun", "Muara Teweh"];

// Full target/realisasi matrix behind UltgResumeTable's own summary counts —
// one row per WIG 2/4 Lead Measure, UPT total alongside each ULTG's own
// target & realisasi side by side. Scoped to WIG 2 & 4 for the same reason
// as UltgResumeTable (see buildFourDxUltgDetailRows's own comment).
function UltgDetailTable({ rows }: { rows: FourDxUltgDetailRow[] }) {
  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">Belum ada Lead Measure tingkat ULTG terjadwal pada periode ini.</p>;
  }
  const grouped = new Map<number, FourDxUltgDetailRow[]>();
  for (const row of rows) {
    if (!grouped.has(row.wigNumber)) grouped.set(row.wigNumber, []);
    grouped.get(row.wigNumber)!.push(row);
  }
  const colCount = 1 + 3 + ULTG_SHORT_LABELS.length * 2;

  return (
    <div className="overflow-x-auto rounded-lg border print:break-inside-avoid">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b bg-muted/70 text-left text-xs text-muted-foreground uppercase">
            <th className="px-3 py-2 font-bold" rowSpan={2}>
              WIG / Lead Measure
            </th>
            <th className="border-l px-3 py-2 text-right font-bold" colSpan={3}>
              Target &amp; Realisasi UPT
            </th>
            {ULTG_SHORT_LABELS.map((label) => (
              <th key={label} className="border-l px-3 py-2 text-right font-bold" colSpan={2}>
                {label}
              </th>
            ))}
          </tr>
          <tr className="border-b bg-muted/70 text-right text-xs text-muted-foreground uppercase">
            <th className="border-l px-3 py-1.5 font-bold">Target</th>
            <th className="px-3 py-1.5 font-bold">Realisasi</th>
            <th className="px-3 py-1.5 font-bold">%</th>
            {ULTG_SHORT_LABELS.map((label) => (
              <Fragment key={label}>
                <th className="border-l px-3 py-1.5 font-bold">Target</th>
                <th className="px-3 py-1.5 font-bold">Realisasi</th>
              </Fragment>
            ))}
          </tr>
        </thead>
        <tbody>
          {[...grouped.entries()].map(([wigNumber, wigRows]) => (
            <Fragment key={wigNumber}>
              <tr className="border-b bg-muted/20">
                <td colSpan={colCount} className="px-3 py-1.5 text-xs font-bold tracking-tight text-foreground">
                  WIG {wigNumber}
                </td>
              </tr>
              {wigRows.map((row) => (
                <tr key={row.lmCode} className="border-b last:border-0">
                  <td className="px-3 py-2 pl-6 text-foreground">
                    <span className="font-medium">LM {row.lmCode}</span>{" "}
                    <span className="text-muted-foreground">{row.lmDescription}</span>
                  </td>
                  <td className="border-l px-3 py-2 text-right tabular-nums text-muted-foreground">{row.uptTarget}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{row.uptRealisasi}</td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {row.uptPercent === null ? (
                      <span className="text-muted-foreground">—</span>
                    ) : row.uptPercent >= 1 ? (
                      <span className="font-bold text-success">{formatPercent(row.uptPercent)}</span>
                    ) : (
                      <NotAchievedBadge>{formatPercent(row.uptPercent)}</NotAchievedBadge>
                    )}
                  </td>
                  {row.byUltg.map((cell) => (
                    <Fragment key={cell.ultg}>
                      <td className="border-l px-3 py-2 text-right tabular-nums text-muted-foreground">{cell.target}</td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {cell.target === 0 ? (
                          <span className="text-muted-foreground">{cell.realisasi}</span>
                        ) : cell.done ? (
                          <span className="text-success">{cell.realisasi}</span>
                        ) : (
                          <NotAchievedBadge>{cell.realisasi}</NotAchievedBadge>
                        )}
                      </td>
                    </Fragment>
                  ))}
                </tr>
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function WigBanner({ wig }: { wig: FourDxWig }) {
  const accent = WIG_COLORS[(wig.number - 1) % WIG_COLORS.length];
  return (
    <div
      id={wigAnchorId(wig.number)}
      className="sticky top-0 z-20 -mx-4 -mb-2 scroll-mt-4 border-y bg-card px-4 py-2 print:static print:border-0 print:bg-transparent print:px-0 print:py-1"
      style={{ borderLeft: `4px solid ${accent}` }}
    >
      <div className="flex items-center gap-2">
        <span className="size-2 shrink-0 rounded-full print:hidden" style={{ backgroundColor: accent }} />
        <h3 className="text-lg font-extrabold tracking-tight text-foreground">
          WIG {wig.number}. {wig.title.replace(/^WIG\s*\d+\.\s*/i, "")}
        </h3>
      </div>
    </div>
  );
}

function LmCard({ lm, wigNumber }: { lm: FourDxLm; wigNumber: number }) {
  // WIG 4's per-ULTG target is confirmed arbitrary (see buildFourDxLm in
  // four-dx-compute.ts) — the UPT-level target/realisasi block above is the
  // real pass/fail gate, so per the user's explicit request this breakdown
  // only lists ULTGs that actually contributed this week, showing just
  // their realisasi count with no target/checklist semantics — mirroring
  // the WA recap's own formatFourDxWaRecap treatment for WIG 4.
  const isWig4 = wigNumber === 4;
  const breakdownAssets = isWig4 ? lm.assets.filter((asset) => asset.realizedCount > 0) : lm.assets;
  // WIG 2 & 4 rows already ARE the ULTG name — only WIG 1 & 3's per-ruas
  // rows need their own ULTG shown alongside.
  const isUltgLevel = wigNumber === 2 || wigNumber === 4;

  // Colored LEFT-edge accent, not a full-width top stripe — see the
  // matching comment on ABO's ProgramCard for why (a solid bar across every
  // Tercapai card in a list read as "the whole card is green").
  return (
    <Card
      id={lmAnchorId(lm.code)}
      className={cn(
        "border-l-4 scroll-mt-16 print:break-inside-avoid print:border print:shadow-none",
        lm.status === "tercapai" ? "border-l-success" : "border-l-warning",
      )}
    >
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-lg font-extrabold">LM {lm.code}</CardTitle>
          <StatusPill status={lm.status} />
        </div>
        <p className="text-sm text-muted-foreground">{lm.description}</p>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div>
          <p className="mb-1.5 text-sm font-bold tracking-wide text-foreground uppercase">
            Target &amp; Realisasi UPT
            <span className="ml-1 text-xs font-normal tracking-normal text-muted-foreground normal-case">
              — menentukan status tercapai/belum, walau breakdown di bawah masih ada yang kurang
            </span>
          </p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border bg-muted p-3">
              <div className="text-xl font-bold tabular-nums text-foreground sm:text-2xl">{lm.targetBulanan}</div>
              <div className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Target Bulanan</div>
            </div>
            <div className="rounded-lg border bg-muted p-3">
              <div className="text-xl font-bold tabular-nums text-foreground sm:text-2xl">{lm.targetMingguan}</div>
              <div className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Target Mingguan</div>
            </div>
            <div className="rounded-lg border bg-muted p-3">
              <div className="text-xl font-bold tabular-nums text-foreground sm:text-2xl">{lm.realisasiMingguan}</div>
              <div className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Realisasi Mingguan</div>
            </div>
            <div className="rounded-lg border bg-muted p-3">
              <div className="text-xl font-bold tabular-nums text-foreground sm:text-2xl">
                {formatPercent(lm.percentRealisasiMingguan)}
              </div>
              <div className="text-xs font-medium tracking-wide text-muted-foreground uppercase">% Realisasi Mingguan</div>
            </div>
          </div>
        </div>

        {lm.assets.length === 0 ? (
          <p className="text-sm text-muted-foreground">Tidak ada aset yang dijadwalkan pada periode ini.</p>
        ) : isWig4 && breakdownAssets.length === 0 ? (
          <p className="text-sm text-muted-foreground">Belum ada ULTG yang terealisasi pada periode ini.</p>
        ) : (
          <div className="flex flex-col gap-1.5 rounded-lg border bg-secondary p-2.5">
            <p className="text-xs font-bold text-muted-foreground uppercase">Breakdown per ULTG / Ruas</p>
            <ul className="flex flex-col gap-1.5">
              {breakdownAssets.map((asset) => (
                <li key={asset.asset} className="flex items-center gap-2 rounded-md border bg-muted px-3 py-2 text-sm">
                  {isWig4 || asset.done ? (
                    <CheckCircle2 className="size-4 shrink-0 text-success" />
                  ) : (
                    <Circle className="size-4 shrink-0 text-muted-foreground" />
                  )}
                  <span className={cn("flex-1 font-medium", isWig4 || asset.done ? "text-foreground" : "text-muted-foreground")}>
                    {asset.asset}
                    {!isUltgLevel && asset.ultg ? (
                      <span className="ml-2 rounded-full border bg-muted px-2 py-0.5 text-xs font-normal text-muted-foreground">
                        {asset.ultg}
                      </span>
                    ) : null}
                  </span>
                  {isWig4 ? (
                    <span className="text-xs text-muted-foreground">({asset.realizedCount})</span>
                  ) : asset.targetThisWeek > 1 ? (
                    <span className="text-xs text-muted-foreground">
                      R:{asset.realizedCount}/T:{asset.targetThisWeek}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

const OUTCOME_STATUS_CLASS: Record<FourDxOutcomeStatus["status"], string> = {
  aman: "border-success/40 bg-success/20 text-success",
  "lewat-target": "border-critical/40 bg-critical/20 text-critical",
  unknown: "border-border bg-muted/50 text-muted-foreground",
};

const OUTCOME_STATUS_LABEL: Record<FourDxOutcomeStatus["status"], string> = {
  aman: "Aman",
  "lewat-target": "Lewat Target",
  unknown: "Belum Ada Data",
};

type OutcomeChartMode = "bulanan" | "kumulatif" | "keduanya";

/** Per-WIG outcome correlation chart — Real.Bulanan (bar) and/or
 *  Real.Kumulatif (line), plus Target 4DX (flat reference line), same
 *  series shape as the reference PPT's own per-WIG slide, sourced from
 *  actual disturbance/incident data rather than Lead Measure completion.
 *  `mode` picks which series are drawn — showing both at once (the
 *  default) works, but a count-scale bar and a running-total line can
 *  crowd each other on a small chart, so either can be viewed alone. */
function WigOutcomeChart({ chart, unit, mode }: { chart: FourDxOutcomeChartPoint[]; unit: string; mode: OutcomeChartMode }) {
  const target = chart.find((p) => p.target !== null)?.target ?? null;
  const showBulanan = mode === "bulanan" || mode === "keduanya";
  const showKumulatif = mode === "kumulatif" || mode === "keduanya";
  return (
    <ResponsiveContainer width="100%" height={180}>
      <ComposedChart data={chart} margin={{ top: 8, right: 40, left: -12, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
        <XAxis dataKey="month" tickLine={false} axisLine={false} fontSize={11} stroke="var(--muted-foreground)" />
        <YAxis tickLine={false} axisLine={false} fontSize={12} stroke="var(--muted-foreground)" allowDecimals={unit === "Jam"} />
        <Tooltip
          contentStyle={{
            background: "var(--card)",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius-md)",
            fontSize: 12,
          }}
        />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        {showBulanan ? (
          <Bar dataKey="bulanan" name="Real.Bulanan" fill="var(--chart-2)" radius={[3, 3, 0, 0]}>
            <LabelList dataKey="bulanan" position="top" fontSize={10} fill="var(--muted-foreground)" />
          </Bar>
        ) : null}
        {showKumulatif ? (
          <Line dataKey="kumulatif" name="Real.Kumulatif" stroke="var(--chart-1)" strokeWidth={2.5} dot={{ r: 3 }}>
            <LabelList dataKey="kumulatif" position="top" fontSize={10} fill="var(--chart-1)" />
          </Line>
        ) : null}
        {target !== null ? (
          <ReferenceLine y={target} stroke="var(--critical)" strokeDasharray="4 4" label={{ value: "Target", fontSize: 10, fill: "var(--critical)", position: "right" }} />
        ) : null}
      </ComposedChart>
    </ResponsiveContainer>
  );
}

/** "Korelasi Antar WIG" resume at the very top of the page — each WIG's
 *  target-vs-realisasi status AND its own Real.Bulanan/Kumulatif/Target
 *  chart together, so a case like WIG 2 already sitting at 10 against a
 *  year-end target of 9 is visible (with its trend) before scrolling any
 *  further — per the user's request to surface this as a resume up top
 *  instead of only inside each WIG's own section further down the page. */
function OutcomeCorrelationBanner({
  statuses,
  charts,
}: {
  statuses: FourDxOutcomeStatus[];
  charts: Record<number, FourDxOutcomeChartPoint[]>;
}) {
  // Chart data is always the full 12 months (Jan-Des) — this range filter
  // only slices which months are DISPLAYED, it never recomputes Kumulatif
  // from the truncated range, since "Kumulatif" is meaningless if it
  // doesn't start counting from January.
  const [fromMonth, setFromMonth] = useState(0);
  const [toMonth, setToMonth] = useState(11);
  const [mode, setMode] = useState<OutcomeChartMode>("keduanya");

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg font-extrabold">Korelasi Antar WIG — Target vs Realisasi Aktual</CardTitle>
        <p className="text-sm text-muted-foreground">
          Realisasi kumulatif tahun berjalan dari data gangguan aktual, dibandingkan target tahunan tiap WIG.
        </p>
        <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-muted-foreground">
          <div className="flex items-center rounded-full border p-0.5">
            {([
              { value: "bulanan" as const, label: "Bulanan" },
              { value: "kumulatif" as const, label: "Kumulatif" },
              { value: "keduanya" as const, label: "Keduanya" },
            ]).map(({ value, label }) => (
              <button
                key={value}
                type="button"
                onClick={() => setMode(value)}
                className={cn(
                  "rounded-full px-2.5 py-1 text-xs font-medium transition-colors",
                  mode === value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <span>Tampilkan bulan:</span>
          <Select
            value={String(fromMonth)}
            onValueChange={(v) => {
              if (!v) return;
              const idx = Number(v);
              setFromMonth(idx);
              if (idx > toMonth) setToMonth(idx);
            }}
          >
            <SelectTrigger size="sm" className="w-[110px]">
              <SelectValue placeholder="Dari">{MONTH_FULL_ID[fromMonth]}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {MONTH_FULL_ID.map((m, idx) => (
                <SelectItem key={m} value={String(idx)}>
                  {m}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span>sampai</span>
          <Select
            value={String(toMonth)}
            onValueChange={(v) => {
              if (!v) return;
              const idx = Number(v);
              setToMonth(idx);
              if (idx < fromMonth) setFromMonth(idx);
            }}
          >
            <SelectTrigger size="sm" className="w-[110px]">
              <SelectValue placeholder="Sampai">{MONTH_FULL_ID[toMonth]}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {MONTH_FULL_ID.map((m, idx) => (
                <SelectItem key={m} value={String(idx)}>
                  {m}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {fromMonth !== 0 || toMonth !== 11 ? (
            <button
              type="button"
              onClick={() => {
                setFromMonth(0);
                setToMonth(11);
              }}
              className="text-primary hover:underline"
            >
              Reset ke Jan–Des
            </button>
          ) : null}
        </div>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {statuses.map((s) => {
            const accent = WIG_COLORS[(s.wigNumber - 1) % WIG_COLORS.length];
            const unit = s.wigNumber === 3 ? "Jam" : "kali";
            const chart = (charts[s.wigNumber] ?? []).slice(fromMonth, toMonth + 1);
            return (
              <div key={s.wigNumber} className="flex flex-col gap-2 rounded-lg border bg-muted p-3" style={{ borderLeft: `4px solid ${accent}` }}>
                <button
                  type="button"
                  onClick={() => jumpTo(wigAnchorId(s.wigNumber))}
                  className="flex flex-col gap-1.5 text-left"
                >
                  <span className="text-sm font-bold tracking-tight text-foreground">WIG {s.wigNumber} — {s.label}</span>
                  <span className="text-xl font-extrabold tabular-nums text-foreground sm:text-2xl">
                    {s.realisasiKumulatif ?? "—"}{" "}
                    <span className="text-xs font-normal text-muted-foreground">/ target {s.target ?? "—"} {unit}</span>
                  </span>
                  <span className={cn("inline-flex w-fit rounded-full border px-2.5 py-1 text-xs font-bold", OUTCOME_STATUS_CLASS[s.status])}>
                    {OUTCOME_STATUS_LABEL[s.status]}
                  </span>
                </button>
                {chart.length > 0 ? <WigOutcomeChart chart={chart} unit={unit} mode={mode} /> : null}
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

function formatPercentSigned(v: number | null): string {
  if (v === null) return "—";
  return `${Math.round(v * 100)}%`;
}

/** Per-WIG achievement summary. "Periode dipilih" follows the month/week
 *  filter above (recomputed from the already-filtered `wigs`, same numbers
 *  the Resume table below shows) — "rata-rata tahun ini" is deliberately
 *  NOT filter-dependent: it's the year-to-date average across every
 *  already-elapsed week, which by definition can't be an average "as of" a
 *  future week the filter might select, so it stays labeled and computed
 *  separately (see buildFourDxAchievementSummaries). */
function AchievementSummaryCards({
  wigs,
  summaries,
  wigLabels,
}: {
  wigs: FourDxWig[];
  summaries: FourDxAchievementSummary[];
  wigLabels: Record<number, string>;
}) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-base font-extrabold tracking-tight text-foreground">Ringkasan Pencapaian</h3>
      <p className="text-xs text-muted-foreground">
        &quot;Periode dipilih&quot; mengikuti filter bulan/minggu di atas. &quot;Rata-rata tahun ini&quot; selalu dihitung
        dari seluruh minggu yang sudah berjalan tahun ini, terlepas dari filter.
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {wigs.map((wig) => {
          const summary = summaries.find((s) => s.wigNumber === wig.number);
          const evaluable = wig.lms.filter((lm) => lm.targetMingguan > 0);
          const tercapai = evaluable.filter((lm) => lm.status === "tercapai").length;
          return (
            <div key={wig.number} className="flex flex-col gap-1.5 rounded-lg border bg-secondary p-3">
              <span className="text-sm font-bold tracking-tight text-foreground">WIG {wig.number} — {wigLabels[wig.number]}</span>
              <span className="text-sm text-muted-foreground">
                Periode dipilih: <span className="font-bold text-foreground">{evaluable.length > 0 ? `${tercapai}/${evaluable.length}` : "—"}</span> LM tercapai
              </span>
              <span className="text-sm text-muted-foreground">
                Rata-rata tahun ini: <span className="font-bold text-foreground">{formatPercentSigned(summary?.ytdPercent ?? null)}</span>
              </span>
              <div className="flex items-end gap-0.5" title="Tren 8 minggu terakhir">
                {(summary?.recentWeeks ?? []).map((w, i) => (
                  <div
                    key={`${w.label}-${i}`}
                    className="w-2 rounded-t bg-primary/70"
                    style={{ height: `${Math.max(4, (w.percent ?? 0) * 24)}px` }}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Slide-in panel from the side (not a card sitting in the main page flow) —
// keeps the recap available on demand without pushing down/competing with
// the Resume table and per-WIG sections for vertical space on the main page.
function WaRecapSheet({
  text,
  detail,
}: {
  text: string;
  detail: { rows: FourDxUltgDetailRow[]; title: string; subtitle: string; fileName: string };
}) {
  const [copied, setCopied] = useState(false);
  const [open, setOpen] = useState(false);
  const [img, setImg] = useState<{ blob: Blob; url: string } | null>(null);
  const [imgState, setImgState] = useState<"idle" | "copied" | "error">("idle");

  // (Re)draw the Detail Target & Realisasi picture whenever the panel is
  // open and the selected period changes.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    let url: string | null = null;
    drawFourDxDetailImage(detail.rows, detail.title, detail.subtitle)
      .then((blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setImg({ blob, url });
      })
      .catch(() => setImg(null));
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [open, detail.rows, detail.title, detail.subtitle]);

  const copyImage = async () => {
    if (!img) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": img.blob })]);
      setImgState("copied");
    } catch {
      setImgState("error");
    }
    setTimeout(() => setImgState("idle"), 2500);
  };

  const downloadImage = () => {
    if (!img) return;
    const a = document.createElement("a");
    a.href = img.url;
    a.download = detail.fileName;
    a.click();
  };

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={
          <Button variant="outline" size="sm" className="gap-1.5">
            <MessageSquareText className="size-3.5" />
            Rekap Format WA
          </Button>
        }
      />
      <SheetContent side="right" className="w-full sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>Rekap Format WA</SheetTitle>
          <SheetDescription>
            Siap ditempel ke WhatsApp — cek dulu kesesuaiannya dengan spreadsheet sebelum dikirim.
          </SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-3 overflow-y-auto px-4 pb-4">
          <div className="flex flex-col gap-2">
            <p className="text-sm font-bold text-foreground">1. Gambar Detail Target &amp; Realisasi</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" className="gap-1.5" disabled={!img} onClick={copyImage}>
                {imgState === "copied" ? <Check className="size-3.5" /> : <ImageIcon className="size-3.5" />}
                {imgState === "copied" ? "Gambar tersalin" : "Copy Gambar"}
              </Button>
              <Button variant="outline" size="sm" className="gap-1.5" disabled={!img} onClick={downloadImage}>
                <Download className="size-3.5" />
                Unduh Gambar
              </Button>
            </div>
            {imgState === "error" ? (
              <p className="text-xs text-destructive">
                Browser menolak menyalin gambar — pakai &quot;Unduh Gambar&quot;, atau klik kanan gambar → Salin gambar.
              </p>
            ) : null}
            {img ? (
              // eslint-disable-next-line @next/next/no-img-element -- local blob URL, not an optimizable asset
              <img src={img.url} alt={detail.title} className="w-full rounded-lg border" />
            ) : (
              <div className="h-40 animate-pulse rounded-lg border bg-secondary" />
            )}
          </div>
          <p className="pt-1 text-sm font-bold text-foreground">2. Teks Rekap</p>
          <Button
            variant="outline"
            size="sm"
            className="w-fit gap-1.5"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(text);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              } catch {
                // clipboard permission denied — the text is still selectable below
              }
            }}
          >
            {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
            {copied ? "Teks tersalin" : "Copy Teks"}
          </Button>
          <pre className="shrink-0 overflow-x-auto break-words rounded-lg border bg-secondary p-3 text-xs whitespace-pre-wrap text-foreground">
            {text}
          </pre>
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function FourDxView({ snapshot, outcome }: { snapshot: FourDxSnapshot; outcome: FourDxOutcomeSnapshot }) {
  // Month/week options come from DATASET's own boundaries (periodBoundaries)
  // rather than TARGET WIG's columns — a month can legitimately have 5 weeks
  // (e.g. a 31-day month), and which weeks exist varies per month, so this
  // can't be a fixed 1-4 list.
  const monthOptions = useMemo(() => {
    const present = new Set<string>();
    for (const b of snapshot.periodBoundaries) present.add(b.monthAbbr);
    return MONTH_ABBR_ID.filter((m) => present.has(m));
  }, [snapshot.periodBoundaries]);

  const currentMonthAbbr = snapshot.currentPeriodLabel.split("-M")[0];
  const currentWeekOfMonth = Number(/-M(\d+)$/.exec(snapshot.currentPeriodLabel)?.[1] ?? "1");
  const [monthAbbr, setMonthAbbr] = useState(currentMonthAbbr);
  const [weekOfMonth, setWeekOfMonth] = useState(currentWeekOfMonth);

  const weekOptions = useMemo(() => {
    return snapshot.periodBoundaries
      .filter((b) => b.monthAbbr === monthAbbr)
      .map((b) => b.weekOfMonth)
      .sort((a, b) => a - b);
  }, [snapshot.periodBoundaries, monthAbbr]);

  const period = useMemo(
    () => resolvePeriodRange(`${monthAbbr}-M${weekOfMonth}`, snapshot.periodBoundaries, snapshot.currentYear),
    [monthAbbr, weekOfMonth, snapshot.periodBoundaries, snapshot.currentYear],
  );

  const wigs = useMemo(
    () => buildFourDxWigs(snapshot.wigs, period, snapshot.realizations, snapshot.monitoring),
    [snapshot.wigs, snapshot.realizations, snapshot.monitoring, period],
  );

  const ultgResume = useMemo(() => buildFourDxUltgResume(wigs), [wigs]);
  const ultgDetailRows = useMemo(() => buildFourDxUltgDetailRows(wigs), [wigs]);

  const detailImage = useMemo(() => {
    const periodName = `${MONTH_FULL_ID[monthAbbrIndex(monthAbbr)]}-M${weekOfMonth}`;
    return {
      rows: ultgDetailRows,
      title: "Detail Target & Realisasi 4DX — UPT, Palangkaraya, Pangkalan Bun, Muara Teweh",
      subtitle: `Periode ${periodName} ${snapshot.currentYear}  ·  ${period.weekStartISO} s.d. ${period.weekEndISO}`,
      fileName: `4DX Detail Target Realisasi ${periodName} ${snapshot.currentYear}.png`,
    };
  }, [ultgDetailRows, monthAbbr, weekOfMonth, snapshot.currentYear, period.weekStartISO, period.weekEndISO]);

  const waRecap = useMemo(
    () => formatFourDxWaRecap(period, snapshot.currentYear, wigs),
    [period, snapshot.currentYear, wigs],
  );

  // Achievement across every already-elapsed week this year — independent
  // of the month/week filter above, which only ever shows one selected
  // week's numbers.
  const achievementSummaries = useMemo(
    () =>
      buildFourDxAchievementSummaries(
        snapshot.wigs,
        snapshot.periodBoundaries,
        snapshot.realizations,
        snapshot.monitoring,
        snapshot.currentPeriodLabel,
        snapshot.currentYear,
      ),
    [snapshot.wigs, snapshot.periodBoundaries, snapshot.realizations, snapshot.monitoring, snapshot.currentPeriodLabel, snapshot.currentYear],
  );

  const wigLabels = useMemo(() => {
    const map: Record<number, string> = {};
    for (const wig of snapshot.wigs) map[wig.number] = wig.title.replace(/^WIG\s*\d+\.\s*/i, "");
    return map;
  }, [snapshot.wigs]);

  const wigOutcomeTargets = useMemo(() => {
    const map: Record<number, number | null> = {};
    for (const wig of snapshot.wigs) map[wig.number] = extractWigOutcomeTarget(wig.title);
    return map;
  }, [snapshot.wigs]);

  const outcomeCharts = useMemo(() => {
    const map: Record<number, FourDxOutcomeChartPoint[]> = {};
    if (!outcome.error) {
      map[1] = buildFourDxOutcomeChart(outcome.trafo, wigOutcomeTargets[1] ?? null);
      map[2] = buildFourDxOutcomeChart(outcome.transmisi, wigOutcomeTargets[2] ?? null);
      map[3] = buildFourDxOutcomeChart(outcome.ert, wigOutcomeTargets[3] ?? null);
      map[4] = buildFourDxOutcomeChart(outcome.accident, wigOutcomeTargets[4] ?? null);
    }
    return map;
  }, [outcome, wigOutcomeTargets]);

  const outcomeStatuses = useMemo(() => {
    if (outcome.error) return [];
    return buildFourDxOutcomeStatuses(
      snapshot.wigs.map((wig) => ({
        number: wig.number,
        label: wigLabels[wig.number] ?? "",
        chart: outcomeCharts[wig.number] ?? [],
        target: wigOutcomeTargets[wig.number] ?? null,
      })),
    );
  }, [outcome.error, snapshot.wigs, wigLabels, outcomeCharts, wigOutcomeTargets]);

  const insightRecap = useMemo(
    () => buildFourDxInsightRecap(snapshot.currentPeriodLabel, outcomeStatuses, achievementSummaries),
    [snapshot.currentPeriodLabel, outcomeStatuses, achievementSummaries],
  );

  if (snapshot.wigs.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        Data 4DX belum tersedia — lihat halaman Data & Sync untuk detail.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {outcomeStatuses.length > 0 ? <OutcomeCorrelationBanner statuses={outcomeStatuses} charts={outcomeCharts} /> : null}

      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <Select
          value={monthAbbr}
          onValueChange={(v) => {
            if (!v) return;
            setMonthAbbr(v);
            // Week count varies per month (a 31-day month can have a 5th
            // week) — clamp to that month's first available week rather
            // than keep a week number that might not exist there.
            const firstWeek = snapshot.periodBoundaries.find((b) => b.monthAbbr === v)?.weekOfMonth ?? 1;
            setWeekOfMonth(firstWeek);
          }}
        >
          <SelectTrigger size="sm" className="w-[160px]">
            <SelectValue placeholder="Bulan">{MONTH_FULL_ID[monthAbbrIndex(monthAbbr)]}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {monthOptions.map((m) => (
              <SelectItem key={m} value={m}>
                {MONTH_FULL_ID[monthAbbrIndex(m)]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={String(weekOfMonth)} onValueChange={(v) => v && setWeekOfMonth(Number(v))}>
          <SelectTrigger size="sm" className="w-[130px]">
            <SelectValue placeholder="Minggu ke-">{`Minggu ke-${weekOfMonth}`}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {weekOptions.map((w) => (
              <SelectItem key={w} value={String(w)}>
                Minggu ke-{w}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {monthAbbr !== currentMonthAbbr || weekOfMonth !== currentWeekOfMonth ? (
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={() => {
              setMonthAbbr(currentMonthAbbr);
              setWeekOfMonth(currentWeekOfMonth);
            }}
          >
            <RotateCcw className="size-3.5" />
            Kembali ke Periode Ini
          </Button>
        ) : null}

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <WaRecapSheet text={`${waRecap}\n\n${insightRecap}`} detail={detailImage} />
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => window.print()}>
            <Printer className="size-3.5" />
            Cetak / Simpan PDF
          </Button>
          <ExportExcelButton
            filename={`4DX-Transmisi-${monthAbbr}-M${weekOfMonth}.xlsx`}
            sheets={[
              {
                name: "Resume LM",
                rows: wigs.flatMap((wig) =>
                  wig.lms.map((lm) => ({
                    WIG: wig.number,
                    "Kode LM": lm.code,
                    "Lead Measure": lm.description,
                    "Target Mingguan": lm.targetMingguan,
                    "Realisasi Mingguan": lm.realisasiMingguan,
                    "% Realisasi": lm.percentRealisasiMingguan !== null ? Math.round(lm.percentRealisasiMingguan * 100) : "",
                    Status: lm.status === "tercapai" ? "Tercapai" : "Belum",
                  })),
                ),
              },
            ]}
          />
        </div>
      </div>

      <div className="rounded-lg border border-primary/30 bg-primary/15 p-3 print:border-0 print:bg-transparent print:p-0">
        <p className="text-base font-extrabold text-foreground">
          Periode {MONTH_FULL_ID[monthAbbrIndex(monthAbbr)]}-M{weekOfMonth}
        </p>
        <p className="text-xs text-muted-foreground">
          {period.weekStartISO} s.d. {period.weekEndISO}
        </p>
      </div>

      <AchievementSummaryCards wigs={wigs} summaries={achievementSummaries} wigLabels={wigLabels} />

      <div className="flex flex-col gap-2">
        <h3 className="text-base font-extrabold tracking-tight text-foreground">
          Resume Pencapaian per ULTG — Periode {MONTH_FULL_ID[monthAbbrIndex(monthAbbr)]}-M{weekOfMonth}
        </h3>
        <p className="text-xs text-muted-foreground">
          Mencakup WIG 1-4. WIG 2 &amp; 4 dibaca langsung dari target per ULTG di sheet Monitoring; WIG 1 &amp; 3 (per
          bay/ruas, sheet TARGET-nya tidak punya kolom ULTG) dijumlahkan per ULTG berdasarkan ULTG tiap ruas yang
          dikenali dari riwayat realisasinya — lihat breakdown per LM di bawah untuk ULTG masing-masing ruas.
        </p>
        <UltgResumeTable entries={ultgResume} />
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="text-base font-extrabold tracking-tight text-foreground">
          Detail Target &amp; Realisasi — UPT, Palangkaraya, Pangkalan Bun, Muara Teweh
        </h3>
        <p className="text-xs text-muted-foreground">
          Kolom % UPT tetap jadi patokan tercapai/belum yang sebenarnya. Untuk WIG 2 &amp; 4, realisasi UPT bisa lebih
          tinggi dari jumlah realisasi ketiga ULTG (ada top-up manual di level UPT yang tidak diatribusikan ke ULTG
          manapun), dan target per ULTG WIG 4 bersifat indikatif saja karena diambil dari baris target yang terpisah
          dari target UPT-nya. Untuk WIG 1 &amp; 3, satu ruas tanpa riwayat realisasi sama sekali tidak bisa
          diatribusikan ke ULTG manapun, sehingga totalnya bisa sedikit lebih rendah dari target/realisasi UPT.
        </p>
        <UltgDetailTable rows={ultgDetailRows} />
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="text-base font-extrabold tracking-tight text-foreground">Resume Semua Lead Measure</h3>
        <ResumeTable wigs={wigs} />
      </div>

      {wigs.map((wig) => (
        <div key={wig.number} className="flex flex-col gap-2">
          <WigBanner wig={wig} />
          <div className="flex flex-col gap-5">
            {wig.lms.map((lm) => (
              <LmCard key={lm.code} lm={lm} wigNumber={wig.number} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
