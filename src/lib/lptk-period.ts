// Per-month KPI scoring for the LPTK contract sheets (UPT "DRAFT BARU" and
// the three ULTG sheets), computed from the sheet's own monthly blocks
// instead of its "Target s/d" / "Realisasi s/d" / "Pencapaian" columns.
//
// Those three columns only ever show ONE month — whatever month number is
// typed into cell O4 (they're HLOOKUP($O$4, ...) formulas). The monthly
// blocks to the right hold every month side by side:
//   Q–AB  TARGET BULANAN     AC–AN  TARGET KOMULATIF
//   AO–AZ REALISASI BULANAN  BA–BL  REALISASI KOMULATIF
//   BM–BX PERCENTAGE         BY–CJ  NILAI
// so reading TARGET KOMULATIF + REALISASI KOMULATIF for month m and applying
// the sheet's own Pencapaian / Capping-110% / group formulas (replicated
// below, read from the live sheet) gives the same numbers the sheet would
// show with O4 = m — for any month, without anyone touching O4.

export const LPTK_MONTH_NAMES_ID = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];
export const LPTK_MONTH_SHORT_ID = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

export interface LptkRow {
  /** Index into the raw grid. */
  index: number;
  /** Column A "NO" — set only on numbered (category / top-level) rows. */
  no: number | null;
  label: string;
  polaritas: string | null;
  unit: string | null;
  /** Column BOBOT — null when blank or non-numeric (e.g. "Max-3"). */
  bobot: number | null;
  /** True for "a. ..." style sub-items. */
  lettered: boolean;
  /** TARGET KOMULATIF / REALISASI KOMULATIF cells, Jan..Dec (raw values). */
  targetK: unknown[];
  realK: unknown[];
  /** TARGET BULANAN / REALISASI BULANAN cells, Jan..Dec (raw values). */
  targetB: unknown[];
  realB: unknown[];
  /** Column FORMULA — the KPI's written definition, when filled in. */
  formula: string | null;
  /** The sheet's own Pencapaian (column K) — valid only for the O4 month. */
  sheetK: number | null;
}

export interface LptkGrid {
  rows: LptkRow[];
  /** Index (into rows) of each numbered row's lettered sub-items. */
  children: Map<number, number[]>;
  /** Index (into rows) of each KPI row's formula-component rows — the
   *  unlettered lines right under it, e.g. "Σ MVA Trafo terganggu x waktu gangguan". */
  components: Map<number, number[]>;
}

function text(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s === "" ? null : s;
}

export function lptkNumber(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const s = text(v);
  if (!s) return null;
  const cleaned = s.replace(/%$/, "").replace(/\s/g, "");
  // Accept both 99.5 and 99,5 (but not thousands-grouped text).
  const normalized = /^-?\d+,\d+$/.test(cleaned) ? cleaned.replace(",", ".") : cleaned;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

/** Header row: column A "NO" + column B containing "INDIKATOR". */
export function findLptkHeaderRow(raw: unknown[][]): number {
  for (let i = 0; i < raw.length; i++) {
    const row = raw[i];
    if (String(row?.[0] ?? "").trim() === "NO" && String(row?.[1] ?? "").trim().toUpperCase().includes("INDIKATOR")) return i;
  }
  return -1;
}

/**
 * Parses the KPI rows (header row → "TOTAL BOBOT") with their cumulative
 * target/realisasi blocks. Returns null when the layout isn't recognised.
 */
export function parseLptkGrid(raw: unknown[][]): LptkGrid | null {
  const h = findLptkHeaderRow(raw);
  if (h < 0) return null;
  const header = raw[h] as unknown[];
  const jan: number[] = [];
  header.forEach((cell, idx) => {
    if (String(cell ?? "").trim() === "Jan") jan.push(idx);
  });
  // Block order: Target Bulanan, Target Komulatif, Realisasi Bulanan, Realisasi Komulatif, ...
  const tbCol = jan[0];
  const tkCol = jan[1];
  const rbCol = jan[2];
  const rkCol = jan[3];
  const bobotCol = header.findIndex((c) => String(c ?? "").trim().toUpperCase() === "BOBOT");
  const polCol = header.findIndex((c) => String(c ?? "").trim().toUpperCase() === "POLARITAS");
  const unitCol = header.findIndex((c) => String(c ?? "").trim().toUpperCase() === "SATUAN");
  const kCol = header.findIndex((c) => String(c ?? "").trim().toUpperCase() === "PENCAPAIAN");
  const formulaCol = header.findIndex((c) => String(c ?? "").trim().toUpperCase() === "FORMULA");
  if (tkCol === undefined || rkCol === undefined || bobotCol < 0 || polCol < 0) return null;

  const rows: LptkRow[] = [];
  for (let i = h + 1; i < raw.length; i++) {
    const r = (raw[i] ?? []) as unknown[];
    const label = text(r[1]);
    if (!label) continue;
    if (/^TOTAL BOBOT/i.test(label)) break;
    const noRaw = r[0];
    const no = typeof noRaw === "number" ? noRaw : /^\d+$/.test(String(noRaw ?? "").trim()) ? Number(String(noRaw).trim()) : null;
    rows.push({
      index: i,
      no,
      label,
      polaritas: text(r[polCol]),
      unit: unitCol >= 0 ? text(r[unitCol]) : null,
      bobot: lptkNumber(r[bobotCol]),
      lettered: /^[a-zA-Z]\.\s*/.test(label),
      targetK: Array.from({ length: 12 }, (_, m) => r[tkCol + m]),
      realK: Array.from({ length: 12 }, (_, m) => r[rkCol + m]),
      sheetK: kCol >= 0 ? lptkNumber(r[kCol]) : null,
      targetB: Array.from({ length: 12 }, (_, m) => (tbCol === undefined ? undefined : r[tbCol + m])),
      realB: Array.from({ length: 12 }, (_, m) => (rbCol === undefined ? undefined : r[rbCol + m])),
      formula: formulaCol >= 0 ? text(r[formulaCol]) : null,
    });
  }

  const children = new Map<number, number[]>();
  let parent = -1;
  rows.forEach((row, idx) => {
    if (row.no !== null) {
      parent = idx;
      children.set(idx, []);
    } else if (row.lettered && parent >= 0) {
      children.get(parent)!.push(idx);
    }
  });
  const components = new Map<number, number[]>();
  let owner = -1;
  rows.forEach((row, idx) => {
    if (row.no !== null || row.lettered) {
      owner = row.polaritas ? idx : -1;
      if (owner >= 0) components.set(idx, []);
    } else if (owner >= 0) {
      components.get(owner)!.push(idx);
    }
  });
  return { rows, children, components };
}

/**
 * Prognosis grid: every scored KPI's REALISASI KOMULATIF for the months
 * after `baseMonth` is held at its `baseMonth` value (the realisasi so far
 * "stays as it is"), while TARGET KOMULATIF keeps following the sheet — so
 * scoring month m with scoreLptkMonth() answers "if nothing more were
 * realised after baseMonth, where would month m stand against its target?".
 */
export function lptkProjectedGrid(grid: LptkGrid, baseMonth: number): LptkGrid {
  return {
    ...grid,
    rows: grid.rows.map((r) => ({
      ...r,
      realK: r.realK.map((v, m) => (m > baseMonth ? r.realK[baseMonth] : v)),
    })),
  };
}

/**
 * The sheet's "Pencapaian" (column K) formula, as used on the KPI rows:
 *   both 0 → 100; target 0 → special cases; otherwise ratio (Negatif:
 *   2 − realisasi/target), >110% capped at 110, <0 floored at 0.
 * "Range" (Anggaran Investasi) uses its own banded formula.
 */
export function lptkPencapaian(polaritas: string | null, targetRaw: unknown, actualRaw: unknown): number | null {
  if (!polaritas) return null;
  const I = lptkNumber(targetRaw);
  const J = lptkNumber(actualRaw);
  if (polaritas === "Range") {
    if (String(targetRaw ?? "").trim().toUpperCase() === "BELUM DINILAI" || J === null) return null;
    if (J < 95) return (J / 95) * 100;
    if (J === 95) return 100;
    if (J > 95 && J < 100) return (1 + ((J - 95) / 10) * 0.1) * 100;
    if (J === 100) return 105;
    if (J > 100 && J < 105) return (1 + ((J - 95) / 10) * 0.1) * 100;
    return 110; // J >= 105 (the sheet's own J>105 branch references itself)
  }
  if (I === null || J === null) return null;
  const positif = polaritas === "Positif";
  const negatif = polaritas === "Negatif";
  if (!positif && !negatif) return null;
  if (I === 0 && J === 0) return 100;
  if (positif && I === 0 && J < 0.1) return (J + 1) / (I + 1);
  if (negatif && I === 0 && J > 0) return 2 - (J + 1) / (I + 1);
  if (positif && I === 0 && J >= 0.1) return 110;
  if (I === 0) return null; // the sheet's own formula divides by zero here → ""
  const ratio = negatif ? 2 - J / I : J / I;
  if (ratio > 1.1) return 110;
  if (ratio < 0) return 0;
  return ratio * 100;
}

/** "Capping 110%" (column M). */
export function lptkCapped(k: number | null, bobot: number): number {
  if (k === null || k <= 0) return 0;
  return k < 110 ? (k * bobot) / 100 : bobot * 1.1;
}

// Category rows whose own Pencapaian is a weighted mix of their sub-items —
// the weights only exist inside the sheet's formula, e.g. row 17:
// =(6/G17*K18)+(6/G17*K23)+(2/G17*K28)+(2/G17*K31). Any other category row
// with its own BOBOT and unweighted sub-items uses =AVERAGE(sub-items).
const GROUP_SUB_WEIGHTS: { match: RegExp; weights: number[] }[] = [
  { match: /Faktor Ketersediaan Transmisi/i, weights: [6, 6, 2, 2] },
  { match: /Pengendalian Kinerja Proteksi/i, weights: [4, 4, 2, 2] },
];

export interface LptkMonthScore {
  /** Pencapaian per row (by index into grid.rows). */
  k: Map<number, number | null>;
  /** Weight info per row that carries (or shares) a weight. */
  weight: Map<number, { weight: number; weightedScore: number; weightLost: number; sharedWith?: string }>;
  /** TOTAL BOBOT PROPORSIONAL equivalent. */
  total: number | null;
}

/**
 * @param sheetMonth the month cell O4 currently selects (0-based) — for that
 *   month only, a KPI whose cumulative target/realisasi cells are blank falls
 *   back to the Pencapaian typed straight into column K (some rows, e.g.
 *   "Kualitas Data Perhitungan Material Cadang", are filled in by hand there).
 */
export function scoreLptkMonth(grid: LptkGrid, m: number, sheetMonth: number | null = null): LptkMonthScore {
  const k = new Map<number, number | null>();
  const weight: LptkMonthScore["weight"] = new Map();
  const { rows, children } = grid;

  rows.forEach((row, idx) => {
    if (row.polaritas && !(children.get(idx)?.length)) {
      const computed = lptkPencapaian(row.polaritas, row.targetK[m], row.realK[m]);
      k.set(idx, computed === null && m === sheetMonth ? row.sheetK : computed);
    }
  });

  let sumM = 0;
  let sumG = 0;
  rows.forEach((row, idx) => {
    const subs = children.get(idx) ?? [];
    if (row.no !== null && subs.length > 0) {
      const subsWeighted = subs.some((s) => rows[s].bobot !== null);
      if (subsWeighted || row.bobot === null) return; // sub-items score on their own
      const ks = subs.map((s) => k.get(s) ?? null);
      const rule = GROUP_SUB_WEIGHTS.find((g) => g.match.test(row.label) && g.weights.length === subs.length);
      let groupK: number | null;
      if (rule) {
        groupK = ks.reduce<number>((a, v, i) => a + ((rule.weights[i] / row.bobot!) * (v ?? 0)), 0);
      } else {
        const present = ks.filter((v): v is number => v !== null);
        groupK = present.length ? present.reduce((a, v) => a + v, 0) / present.length : null;
      }
      k.set(idx, groupK);
      const M = lptkCapped(groupK, row.bobot);
      const info = { weight: row.bobot, weightedScore: M, weightLost: M - row.bobot, sharedWith: row.label };
      weight.set(idx, info);
      for (const s of subs) weight.set(s, info);
      sumM += M;
      sumG += row.bobot;
      return;
    }
    if (row.bobot !== null && row.polaritas) {
      const M = lptkCapped(k.get(idx) ?? null, row.bobot);
      weight.set(idx, { weight: row.bobot, weightedScore: M, weightLost: M - row.bobot });
      sumM += M;
      sumG += row.bobot;
    }
  });

  return { k, weight, total: sumG > 0 ? (sumM / sumG) * 100 : null };
}

/**
 * Months the dashboard can show: a month counts as filled when at least half
 * of the scored KPI rows have a REALISASI KOMULATIF value, and it isn't in
 * the future (for the current year: up to and including this month).
 */
export function lptkAvailableMonths(grid: LptkGrid, year: number | null, today = new Date()): number[] {
  const scored = grid.rows.filter((r, idx) => r.polaritas && !(grid.children.get(idx)?.length));
  if (scored.length === 0) return [];
  const thisYear = today.getFullYear();
  const limit = year === null || year < thisYear ? 11 : year > thisYear ? -1 : today.getMonth();
  const out: number[] = [];
  for (let m = 0; m <= limit; m++) {
    const filled = scored.filter((r) => lptkNumber(r.realK[m]) !== null).length;
    if (filled * 2 >= scored.length) out.push(m);
  }
  return out;
}

/**
 * Per month, how many scored KPI rows still look unfilled: REALISASI
 * KOMULATIF blank, or 0 on a "Positif" KPI that has a target. Months the
 * sheet hasn't been filled for yet are pre-populated with 0s/100s, so plain
 * "is the cell blank" can't tell them apart — a sudden jump in this count
 * versus the previous month can.
 */
export function lptkUnfilledCounts(grid: LptkGrid): number[] {
  const scored = grid.rows.filter((r, idx) => r.polaritas && !(grid.children.get(idx)?.length));
  return Array.from({ length: 12 }, (_, m) =>
    scored.filter((r) => {
      const T = lptkNumber(r.targetK[m]);
      const R = lptkNumber(r.realK[m]);
      return R === null || (r.polaritas === "Positif" && R === 0 && T !== null && T > 0);
    }).length,
  );
}

/** A month counts as not yet complete when 3+ more KPIs are unfilled than the month before. */
export function lptkIncomplete(counts: number[], m: number): boolean {
  return m > 0 && counts[m] - counts[m - 1] >= 3;
}

/** Default month: the latest filled, complete month that has already ended (else the latest filled one). */
export function lptkDefaultMonth(
  months: number[],
  year: number | null,
  today = new Date(),
  incomplete: (m: number) => boolean = () => false,
): number | null {
  if (months.length === 0) return null;
  const running = year === today.getFullYear() ? today.getMonth() : -1;
  const good = months.filter((m) => m !== running && !incomplete(m));
  if (good.length) return good[good.length - 1];
  const ended = months.filter((m) => m !== running);
  return ended.length ? ended[ended.length - 1] : months[months.length - 1];
}

export function lptkFormatValue(v: unknown): string | null {
  const n = lptkNumber(v);
  if (n === null) return text(v);
  return String(Math.round(n * 1e4) / 1e4);
}
