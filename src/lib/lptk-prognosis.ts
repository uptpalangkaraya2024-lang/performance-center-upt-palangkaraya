// Prognosis + per-KPI detail for the LPTK contract sheets, both built from
// DRAFT BARU's own monthly blocks (see src/lib/lptk-period.ts).
import { deriveKpiStatus } from "@/lib/kpi-engine";
import {
  LPTK_MONTH_NAMES_ID,
  LPTK_MONTH_SHORT_ID,
  lptkNumber,
  lptkProjectedGrid,
  scoreLptkMonth,
  type LptkGrid,
} from "@/lib/lptk-period";
import type { KpiDetailInfo, PeriodPrognosis, PeriodPrognosisKpi, StatusLevel } from "@/types";

interface KpiRef {
  key: string;
  displayName: string;
  abbreviation?: string;
}

/** Formula text and component lines of one KPI row for month m. */
export function buildLptkKpiDetail(grid: LptkGrid, rowIdx: number, m: number): KpiDetailInfo {
  const row = grid.rows[rowIdx];
  return {
    formula: row.formula,
    targetMonthly: lptkNumber(row.targetB[m]),
    actualMonthly: lptkNumber(row.realB[m]),
    components: (grid.components.get(rowIdx) ?? []).map((ci) => {
      const c = grid.rows[ci];
      return {
        label: c.label,
        unit: c.unit,
        targetMonthly: lptkNumber(c.targetB[m]),
        targetCumulative: lptkNumber(c.targetK[m]),
        actualMonthly: lptkNumber(c.realB[m]),
        actualCumulative: lptkNumber(c.realK[m]),
      };
    }),
  };
}

function fmt(v: number | null, unit: string | null): string {
  if (v === null) return "-";
  const s = (Math.round(v * 100) / 100).toLocaleString("id-ID", { maximumFractionDigits: 2 });
  if (!unit) return s;
  return unit === "%" ? `${s}%` : `${s} ${unit}`;
}

const isBad = (s: StatusLevel) => s === "warning" || s === "critical";

/**
 * Prognosis from `baseMonth` to December, read straight from DRAFT BARU:
 * months up to baseMonth are the real scores; for later months each KPI's
 * REALISASI KOMULATIF stays at its baseMonth value while TARGET KOMULATIF
 * follows the sheet, scored with the sheet's own Pencapaian / bobot formulas.
 */
export function buildLptkPrognosis(
  grid: LptkGrid,
  rowFor: Map<string, number>,
  kpis: KpiRef[],
  baseMonth: number,
  sheetMonth: number | null,
  roundTotal: (n: number) => number = (n) => n,
): PeriodPrognosis {
  const projected = lptkProjectedGrid(grid, baseMonth);
  const scores = Array.from({ length: 12 }, (_, m) =>
    m <= baseMonth ? scoreLptkMonth(grid, m, sheetMonth) : scoreLptkMonth(projected, m, null),
  );
  const gridFor = (m: number) => (m <= baseMonth ? grid : projected);

  const statusAt = (key: string, m: number) => {
    const idx = rowFor.get(key);
    if (idx === undefined) return { status: "none" as StatusLevel, k: null, actual: null, target: null, unit: null };
    const row = gridFor(m).rows[idx];
    const k = scores[m].k.get(idx) ?? null;
    const actual = lptkNumber(row.realK[m]);
    const target = lptkNumber(row.targetK[m]);
    return { status: deriveKpiStatus(k, actual, target), k, actual, target, unit: row.unit };
  };

  const months = scores.map((sc, m) => {
    const merah: string[] = [];
    const kuning: string[] = [];
    if (m > baseMonth) {
      for (const kpi of kpis) {
        const st = statusAt(kpi.key, m).status;
        const name = kpi.abbreviation ?? kpi.displayName;
        if (st === "critical") merah.push(name);
        else if (st === "warning") kuning.push(name);
      }
    }
    return {
      monthIndex: m,
      monthLabel: LPTK_MONTH_SHORT_ID[m],
      nko: sc.total === null ? null : roundTotal(sc.total),
      projected: m > baseMonth,
      merah,
      kuning,
    };
  });

  const out: PeriodPrognosisKpi[] = [];
  for (const kpi of kpis) {
    const now = statusAt(kpi.key, baseMonth);
    const end = statusAt(kpi.key, 11);
    let firstBad = -1;
    let firstGood = -1;
    for (let m = baseMonth + 1; m <= 11; m++) {
      const st = statusAt(kpi.key, m).status;
      if (firstBad < 0 && isBad(st)) firstBad = m;
      if (firstGood < 0 && st === "good") firstGood = m;
    }
    if (!isBad(now.status) && firstBad < 0) continue;

    const base = `Realisasi s.d. ${LPTK_MONTH_NAMES_ID[baseMonth]} ${fmt(now.actual, now.unit)}`;
    let note: string;
    if (!isBad(now.status)) {
      note = `${base} — bila tidak bertambah, mulai ${end.status === "critical" ? "merah" : "kuning"} di ${LPTK_MONTH_NAMES_ID[firstBad]} (target komulatif naik ke ${fmt(statusAt(kpi.key, firstBad).target, now.unit)}).`;
    } else if (end.status === "good") {
      note = `${base} — kembali hijau di ${LPTK_MONTH_NAMES_ID[firstGood]} mengikuti target komulatif.`;
    } else if (grid.rows[rowFor.get(kpi.key)!]?.polaritas === "Negatif") {
      note = `${base} sudah melewati batas target Desember ${fmt(end.target, now.unit)} — nilai komulatif tidak bisa turun lagi tahun ini; jaga agar tidak bertambah.`;
    } else {
      note = `${base} vs target Desember ${fmt(end.target, now.unit)} — perlu tambahan realisasi agar tercapai.`;
    }
    out.push({
      key: kpi.key,
      displayName: kpi.displayName,
      unit: now.unit,
      status: now.status,
      achievement: now.k,
      actual: now.actual,
      endStatus: end.status,
      endAchievement: end.k,
      endTarget: end.target,
      note,
    });
  }

  return { baseMonthLabel: LPTK_MONTH_NAMES_ID[baseMonth], months, kpis: out };
}
