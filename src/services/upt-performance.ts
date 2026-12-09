import "server-only";

import { dataSources } from "@/config/data-sources";
import { UPT_KPI_CONFIG } from "@/config/upt-kpi";
import { hasAllRequiredSheets, readConfiguredSource, readConfiguredSourceRaw } from "@/lib/data-connector";
import { deriveKpiStatus } from "@/lib/kpi-engine";
import {
  LPTK_MONTH_NAMES_ID,
  LPTK_MONTH_SHORT_ID,
  lptkAvailableMonths,
  lptkDefaultMonth,
  lptkFormatValue,
  lptkIncomplete,
  lptkNumber,
  lptkUnfilledCounts,
  parseLptkGrid,
  scoreLptkMonth,
} from "@/lib/lptk-period";
import { buildLptkKpiDetail, buildLptkPrognosis } from "@/lib/lptk-prognosis";
import { parseNumber, requireText } from "@/lib/parse";
import { listSyncStatus } from "@/lib/sync-status";
import type {
  KpiPeriodView,
  UptKpi,
  UptKpiDirection,
  UptKpiMonthlyPoint,
  UptOverallPerformance,
  UptPeriodOption,
  UptPerformanceResult,
  UptPerformanceSnapshot,
  UptWeightInfo,
} from "@/types";

const SOURCE = dataSources.uptPerformance;
const EXPECTED_FILE = SOURCE.sources[0].file;
const EXPECTED_SHEET = SOURCE.sources[0].sheets[0].name;

const MONTH_ABBREVIATIONS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_NAMES_ID = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];
const MONTH_SHORT_ID = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

// The sheet's own header text has an unexplained trailing space on "Target
// s/d " (verified live via the Apps Script gateway) — matching case- and
// whitespace-insensitively means a future re-export of the same contract
// template with the space fixed doesn't silently break every KPI.
function getField(row: Record<string, string>, name: string): string | null {
  const target = name.trim().toLowerCase();
  for (const key of Object.keys(row)) {
    if (key.trim().toLowerCase() === target) return requireText(row[key]);
  }
  return null;
}

function resolveDirection(polaritas: string | null): UptKpiDirection | null {
  if (polaritas === "Positif") return "HIGHER_IS_BETTER";
  if (polaritas === "Negatif") return "LOWER_IS_BETTER";
  if (polaritas === "Range") return "RANGE"; // target is a band (e.g. Anggaran Investasi "95-100")
  return null;
}

// Real KPI rows are the lettered sub-items ("a. Faktor Ketersediaan
// Trafo..."); one KPI (Legal Aset Tanah) is instead the top-level numbered
// row itself with no lettered prefix. Formula-component rows ("Σ MVA Trafo
// terganggu...") and pure category rollups ("1 Faktor Ketersediaan
// Transmisi (TRAF dan CCAF)") never match any configured sourceLabel, so
// stripping the prefix and comparing against the explicit alias list is
// enough to isolate exactly the 19 KPIs without a separate structural filter.
function stripLetterPrefix(text: string): string {
  return text.replace(/^[a-zA-Z]\.\s*/, "").trim();
}

function normalizeLabel(text: string): string {
  return text.trim().toLowerCase();
}

function formatTime(date: Date | null): string | null {
  if (!date) return null;
  return date.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }) + " WIB";
}

/**
 * Finds the row that carries the "as of" month annotation (blank INDIKATOR,
 * with the "Target s/d " / "Realisasi s/d" / "Pencapaian" columns all set to
 * the same 3-letter month abbreviation, e.g. "AUG") — this tells us which
 * single month the sheet's snapshot columns (H/I/J/K) currently represent.
 */
function detectCurrentMonthAbbrev(records: Record<string, string>[]): string | null {
  for (const row of records) {
    const indikator = getField(row, "INDIKATOR KINERJA KUNCI");
    if (indikator) continue;
    const targetSd = getField(row, "Target s/d");
    if (targetSd && MONTH_ABBREVIATIONS.some((m) => m.toLowerCase() === targetSd.toLowerCase())) {
      return targetSd;
    }
  }
  return null;
}

/** Extracts the contract year from the "Target Tahun 2026"-style header key present on every row. */
function detectYear(records: Record<string, string>[]): number | null {
  for (const row of records) {
    for (const key of Object.keys(row)) {
      const match = /Target Tahun (\d{4})/i.exec(key);
      if (match) return Number(match[1]);
    }
  }
  return null;
}

function buildPeriodOptions(year: number | null, currentPeriod: string | null): UptPeriodOption[] {
  if (year === null) return [];
  return MONTH_NAMES_ID.map((label, index) => {
    const month = String(index + 1).padStart(2, "0");
    const value = `${year}-${month}`;
    return { value, label: `${label} ${year}`, hasData: value === currentPeriod };
  });
}

/**
 * Locates the sheet's real column-header row (NO / INDIKATOR KINERJA KUNCI /
 * ... / Jan..Dec x6) inside the untouched raw grid — same row the
 * `headerRow: 14` config points `readSheet()` at, found dynamically here
 * since `readSheetRaw` always returns the grid from row 1.
 */
function findHeaderRowIndex(raw: unknown[][]): number {
  for (let i = 0; i < raw.length; i++) {
    const row = raw[i];
    if (String(row?.[0] ?? "").trim() === "NO" && String(row?.[1] ?? "").trim().toUpperCase().includes("INDIKATOR")) {
      return i;
    }
  }
  return -1;
}

// The header row repeats "Jan".."Dec" across 6 monthly blocks in this fixed
// left-to-right order: Target Bulanan, Target Komulatif, Realisasi Bulanan,
// Realisasi Komulatif, Percentage, Nilai — so the 4th "Jan" occurrence marks
// where the Realisasi Komulatif (cumulative realization) block starts. This
// is the same block "Realisasi s/d" (used everywhere else in this file)
// reads its current-month value from, just for every month instead of one.
function findRealisasiKomulatifStartCol(headerRow: unknown[]): number {
  const janIndices: number[] = [];
  headerRow.forEach((cell, idx) => {
    if (String(cell ?? "").trim() === "Jan") janIndices.push(idx);
  });
  return janIndices[3] ?? -1;
}

/**
 * Real monthly historical trend per KPI, read straight from the sheet's own
 * Realisasi Komulatif columns — never estimated/interpolated. Only months up
 * to the currently-synced reporting month are included: a later column can
 * hold a carried-forward value from a spreadsheet formula, which is not real
 * data for a month that hasn't been reported yet, so it's excluded rather
 * than shown as though it were.
 */
function extractMonthlyTrends(
  raw: unknown[][],
  currentMonthIndex: number,
  warnings: string[],
): Map<string, UptKpiMonthlyPoint[]> {
  const result = new Map<string, UptKpiMonthlyPoint[]>();
  if (currentMonthIndex < 0) return result;

  const headerRowIdx = findHeaderRowIndex(raw);
  if (headerRowIdx < 0) {
    warnings.push("HISTORICAL_TREND_UNAVAILABLE: baris header blok bulanan tidak ditemukan.");
    return result;
  }
  const startCol = findRealisasiKomulatifStartCol(raw[headerRowIdx] as unknown[]);
  if (startCol < 0) {
    warnings.push("HISTORICAL_TREND_UNAVAILABLE: kolom REALISASI KOMULATIF tidak ditemukan.");
    return result;
  }

  const matchedKeys = new Set<string>();
  for (let i = headerRowIdx + 1; i < raw.length; i++) {
    const row = raw[i] as unknown[];
    const indikatorRaw = requireText(row[1] != null ? String(row[1]) : undefined);
    if (!indikatorRaw) continue;
    const candidates = [normalizeLabel(indikatorRaw), normalizeLabel(stripLetterPrefix(indikatorRaw))];
    for (const config of UPT_KPI_CONFIG) {
      if (matchedKeys.has(config.key)) continue;
      if (!candidates.includes(normalizeLabel(config.sourceLabel))) continue;
      matchedKeys.add(config.key);

      const points: UptKpiMonthlyPoint[] = [];
      for (let m = 0; m <= currentMonthIndex; m++) {
        const cell = row[startCol + m];
        const value = typeof cell === "number" ? cell : parseNumber(cell != null ? String(cell) : undefined);
        points.push({ month: MONTH_SHORT_ID[m], value });
      }
      if (points.some((p) => p.value !== null)) {
        result.set(config.key, points);
      }
    }
  }

  return result;
}

function cellNumber(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  return parseNumber(v != null ? String(v) : undefined);
}

function findColByHeader(headerRow: unknown[], name: string): number {
  return headerRow.findIndex((cell) => String(cell ?? "").trim() === name);
}

/**
 * Reads the sheet's own official weighting/scoring columns (BOBOT, Capping
 * 110%, Bobot Hilang) — never recomputed locally. Most KPI rows carry their
 * own weight directly, but several categories (Availability, Protection,
 * Finance, Asset Maturity — confirmed against the live sheet, not assumed)
 * instead put ONE combined weight on the category header row, with its
 * lettered sub-items (e.g. TRAF/CCAF/MTTR-TR/MTTR-TL under "Faktor
 * Ketersediaan Transmisi (TRAF dan CCAF)") sharing it rather than each
 * owning a slice — there is no per-KPI split anywhere in the source, so one
 * isn't invented here either; those KPIs get the group's own numbers
 * verbatim, flagged via `sharedWith` so the UI can say so explicitly.
 * The official grand total is read directly from the sheet's own "TOTAL
 * BOBOT PROPORSIONAL" row rather than summed here, for the same reason.
 */
function extractWeightInfo(
  raw: unknown[][],
  warnings: string[],
): { perKpi: Map<string, UptWeightInfo>; overallWeightedScore: number | null } {
  const perKpi = new Map<string, UptWeightInfo>();

  const headerRowIdx = findHeaderRowIndex(raw);
  if (headerRowIdx < 0) {
    warnings.push("WEIGHT_INFO_UNAVAILABLE: baris header tidak ditemukan.");
    return { perKpi, overallWeightedScore: null };
  }
  const headerRow = raw[headerRowIdx] as unknown[];
  const bobotCol = findColByHeader(headerRow, "BOBOT");
  const cappingCol = findColByHeader(headerRow, "Capping 110%");
  const bobotHilangCol = findColByHeader(headerRow, "Bobot Hilang");
  if (bobotCol < 0 || cappingCol < 0) {
    warnings.push("WEIGHT_INFO_UNAVAILABLE: kolom BOBOT/Capping 110% tidak ditemukan.");
    return { perKpi, overallWeightedScore: null };
  }

  let overallWeightedScore: number | null = null;
  let currentGroup: (UptWeightInfo & { sharedWith: string }) | null = null;
  const matchedKeys = new Set<string>();

  for (let i = headerRowIdx + 1; i < raw.length; i++) {
    const row = raw[i] as unknown[];
    const no = row[0];
    const indikatorRaw = requireText(row[1] != null ? String(row[1]) : undefined);

    if (indikatorRaw && /^TOTAL BOBOT PROPORSIONAL$/i.test(indikatorRaw)) {
      overallWeightedScore = cellNumber(row[cappingCol]);
      continue;
    }
    if (!indikatorRaw) continue;

    const candidates = [normalizeLabel(indikatorRaw), normalizeLabel(stripLetterPrefix(indikatorRaw))];
    const matchedConfig = UPT_KPI_CONFIG.find(
      (config) => !matchedKeys.has(config.key) && candidates.includes(normalizeLabel(config.sourceLabel)),
    );

    if (matchedConfig) {
      matchedKeys.add(matchedConfig.key);
      const ownWeight = cellNumber(row[bobotCol]);
      if (ownWeight !== null) {
        perKpi.set(matchedConfig.key, {
          weight: ownWeight,
          weightedScore: cellNumber(row[cappingCol]),
          weightLost: bobotHilangCol >= 0 ? cellNumber(row[bobotHilangCol]) : null,
        });
      } else if (currentGroup) {
        perKpi.set(matchedConfig.key, { ...currentGroup });
      }
      continue;
    }

    // Not a configured KPI itself — if it's a numbered category-header row
    // with its own weight, remember it as the group every following
    // unweighted lettered sub-item (until the next category header) belongs to.
    if (typeof no === "number") {
      const weight = cellNumber(row[bobotCol]);
      currentGroup =
        weight !== null
          ? {
              weight,
              weightedScore: cellNumber(row[cappingCol]),
              weightLost: bobotHilangCol >= 0 ? cellNumber(row[bobotHilangCol]) : null,
              sharedWith: indikatorRaw,
            }
          : null;
    }
  }

  return { perKpi, overallWeightedScore };
}

function normalizeKpi(
  records: Record<string, string>[],
  warnings: string[],
  trends: Map<string, UptKpiMonthlyPoint[]>,
  weightInfo: Map<string, UptWeightInfo>,
): UptKpi[] {
  const byLabel = new Map<string, Record<string, string>>();
  const matchedKeys = new Set<string>();

  for (const row of records) {
    const indikatorRaw = getField(row, "INDIKATOR KINERJA KUNCI");
    if (!indikatorRaw) continue;
    const candidates = [normalizeLabel(indikatorRaw), normalizeLabel(stripLetterPrefix(indikatorRaw))];
    for (const config of UPT_KPI_CONFIG) {
      const target = normalizeLabel(config.sourceLabel);
      if (!candidates.includes(target)) continue;
      if (matchedKeys.has(config.key)) {
        warnings.push(`DUPLICATE_KPI_SOURCE: "${config.displayName}" matched more than one row — first match kept.`);
        continue;
      }
      matchedKeys.add(config.key);
      byLabel.set(config.key, row);
    }
  }

  return UPT_KPI_CONFIG.map((config): UptKpi => {
    const row = byLabel.get(config.key);
    if (!row) {
      return {
        key: config.key,
        displayName: config.displayName,
        abbreviation: config.abbreviation,
        category: config.category,
        direction: null,
        directionConflict: false,
        unit: null,
        targetLabel: null,
        targetValue: null,
        actualLabel: null,
        actualValue: null,
        achievement: null,
        status: "none",
        monthlyTrend: null,
        weightInfo: null,
      };
    }

    const direction = resolveDirection(getField(row, "POLARITAS"));
    const achievement = parseNumber(getField(row, "Pencapaian") ?? undefined);
    const targetLabel = getField(row, "Target s/d");
    const actualLabel = getField(row, "Realisasi s/d");
    const targetValue = parseNumber(targetLabel ?? undefined);
    const actualValue = parseNumber(actualLabel ?? undefined);

    return {
      key: config.key,
      displayName: config.displayName,
      abbreviation: config.abbreviation,
      category: config.category,
      direction,
      directionConflict: direction !== null && direction !== config.expectedDirection,
      unit: getField(row, "SATUAN"),
      targetLabel,
      targetValue,
      actualLabel,
      actualValue,
      achievement,
      // The sheet's Pencapaian already IS the achievement percentage —
      // deriveKpiStatus's >=100/>=90 thresholds apply directly, no target/
      // actual division needed here. Also catches the case where
      // Pencapaian itself isn't blank (often a stray 0 from a spreadsheet
      // formula) but both Target and Realisasi are — see deriveKpiStatus's
      // own comment for why this is narrower than "any 0 means no data".
      status: deriveKpiStatus(achievement, actualValue, targetValue),
      monthlyTrend: trends.get(config.key) ?? null,
      weightInfo: weightInfo.get(config.key) ?? null,
    };
  });
}

/**
 * Every filled month, scored from the sheet's TARGET KOMULATIF / REALISASI
 * KOMULATIF blocks with the sheet's own Pencapaian / Capping 110% / group
 * formulas (src/lib/lptk-period.ts) — so the dashboard no longer depends on
 * which month cell O4 happens to select.
 */
function buildPeriods(
  raw: unknown[][],
  year: number,
  sheetMonth: number | null,
): { periods: Record<string, KpiPeriodView<UptKpi>>; months: number[]; defaultMonth: number | null } | null {
  const grid = parseLptkGrid(raw);
  if (!grid) return null;

  // Config KPI → grid row (same label matching as the header-keyed path).
  const rowFor = new Map<string, number>();
  grid.rows.forEach((row, idx) => {
    const candidates = [normalizeLabel(row.label), normalizeLabel(stripLetterPrefix(row.label))];
    for (const config of UPT_KPI_CONFIG) {
      if (rowFor.has(config.key)) continue;
      if (candidates.includes(normalizeLabel(config.sourceLabel))) rowFor.set(config.key, idx);
    }
  });

  const months = lptkAvailableMonths(grid, year);
  const unfilled = lptkUnfilledCounts(grid);
  const today = new Date();
  const periods: Record<string, KpiPeriodView<UptKpi>> = {};
  for (const m of months) {
    const score = scoreLptkMonth(grid, m, sheetMonth);
    const kpis = UPT_KPI_CONFIG.map((config): UptKpi => {
      const idx = rowFor.get(config.key);
      const row = idx === undefined ? undefined : grid.rows[idx];
      if (idx === undefined || !row) {
        return {
          key: config.key,
          displayName: config.displayName,
          abbreviation: config.abbreviation,
          category: config.category,
          direction: null,
          directionConflict: false,
          unit: null,
          targetLabel: null,
          targetValue: null,
          actualLabel: null,
          actualValue: null,
          achievement: null,
          status: "none",
          monthlyTrend: null,
          weightInfo: null,
        };
      }
      const direction = resolveDirection(row.polaritas);
      const targetValue = lptkNumber(row.targetK[m]);
      const actualValue = lptkNumber(row.realK[m]);
      const achievement = score.k.get(idx) ?? null;
      const trend = row.realK.slice(0, m + 1).map((v, i) => ({ month: LPTK_MONTH_SHORT_ID[i], value: lptkNumber(v) }));
      return {
        key: config.key,
        displayName: config.displayName,
        abbreviation: config.abbreviation,
        category: config.category,
        direction,
        directionConflict: direction !== null && direction !== config.expectedDirection,
        unit: row.unit,
        targetLabel: lptkFormatValue(row.targetK[m]),
        targetValue,
        actualLabel: lptkFormatValue(row.realK[m]),
        actualValue,
        achievement,
        status: deriveKpiStatus(achievement, actualValue, targetValue),
        monthlyTrend: trend.some((p) => p.value !== null) ? trend : null,
        weightInfo: score.weight.get(idx) ?? null,
        detail: buildLptkKpiDetail(grid, idx, m),
      };
    });
    const period = `${year}-${String(m + 1).padStart(2, "0")}`;
    periods[period] = {
      period,
      periodLabel: `${LPTK_MONTH_NAMES_ID[m]} ${year}`,
      kpis,
      overall: summarize(kpis),
      overallWeightedScore: score.total,
      running: year === today.getFullYear() && m === today.getMonth(),
      incomplete: lptkIncomplete(unfilled, m),
      unfilledKpis: unfilled[m],
      prognosis: m < 11 ? buildLptkPrognosis(grid, rowFor, UPT_KPI_CONFIG, m, sheetMonth) : null,
    };
  }
  return { periods, months, defaultMonth: lptkDefaultMonth(months, year, today, (m) => lptkIncomplete(unfilled, m)) };
}

function summarize(kpis: UptKpi[]): UptOverallPerformance {
  return kpis.reduce<UptOverallPerformance>(
    (acc, kpi) => {
      if (kpi.status === "good") acc.achieved += 1;
      else if (kpi.status === "warning") acc.warning += 1;
      else if (kpi.status === "critical") acc.critical += 1;
      else acc.noData += 1;
      return acc;
    },
    { total: kpis.length, achieved: 0, warning: 0, critical: 0, noData: 0 },
  );
}

export async function getUptPerformance(): Promise<UptPerformanceResult> {
  // Raw grid is fetched alongside the header-keyed read purely to source the
  // Historical Trend chart's real Realisasi Komulatif data — see
  // extractMonthlyTrends(). A failure here degrades to no trend data, it
  // never blocks the KPI cards themselves (hasAllRequiredSheets only checks
  // the header-keyed `results`, unchanged from before this was added).
  const [results, rawResults] = await Promise.all([
    readConfiguredSource(SOURCE),
    readConfiguredSourceRaw(SOURCE),
  ]);

  if (!hasAllRequiredSheets(SOURCE, results)) {
    return {
      data: null,
      error: `Gagal membaca sheet "${EXPECTED_SHEET}" dari file "${EXPECTED_FILE}" — lihat halaman Data & Sync.`,
    };
  }

  const sheetResult = results.find((r) => r.file === EXPECTED_FILE && r.sheet === EXPECTED_SHEET);
  if (!sheetResult) {
    return {
      data: null,
      error: `Gagal membaca sheet "${EXPECTED_SHEET}" dari file "${EXPECTED_FILE}" — lihat halaman Data & Sync.`,
    };
  }

  const warnings: string[] = [];

  const year = detectYear(sheetResult.records);
  const currentMonthAbbrev = detectCurrentMonthAbbrev(sheetResult.records);
  const currentMonthIndex = currentMonthAbbrev
    ? MONTH_ABBREVIATIONS.findIndex((m) => m.toLowerCase() === currentMonthAbbrev.toLowerCase())
    : -1;

  const rawSheetResult = rawResults.find((r) => r.file === EXPECTED_FILE && r.sheet === EXPECTED_SHEET);
  const trends = rawSheetResult
    ? extractMonthlyTrends(rawSheetResult.rows, currentMonthIndex, warnings)
    : new Map<string, UptKpiMonthlyPoint[]>();
  const weightData = rawSheetResult
    ? extractWeightInfo(rawSheetResult.rows, warnings)
    : { perKpi: new Map<string, UptWeightInfo>(), overallWeightedScore: null };

  const syncEntry = listSyncStatus().find(
    (entry) => entry.file === EXPECTED_FILE && entry.sheet === EXPECTED_SHEET,
  );

  const monthly = rawSheetResult && year !== null
    ? buildPeriods(rawSheetResult.rows, year, currentMonthIndex >= 0 ? currentMonthIndex : null)
    : null;
  const defaultView = monthly && monthly.defaultMonth !== null
    ? monthly.periods[`${year}-${String(monthly.defaultMonth + 1).padStart(2, "0")}`]
    : undefined;

  let snapshot: UptPerformanceSnapshot;
  if (monthly && defaultView) {
    snapshot = {
      period: defaultView.period,
      periods: monthly.periods,
      periodLabel: defaultView.periodLabel,
      kpis: defaultView.kpis,
      overall: defaultView.overall,
      periodOptions: Object.values(monthly.periods).map((v) => ({
        value: v.period,
        label: v.running ? `${v.periodLabel} (berjalan)` : v.incomplete ? `${v.periodLabel} (belum lengkap)` : v.periodLabel,
        hasData: true,
      })),
      lastUpdate: formatTime(syncEntry?.lastSync ?? null),
      overallWeightedScore: defaultView.overallWeightedScore,
      warnings,
    };
  } else {
    // Monthly blocks not readable — fall back to the sheet's own O4-driven
    // "Target s/d" / "Realisasi s/d" / "Pencapaian" columns.
    warnings.push("MONTHLY_BLOCKS_UNAVAILABLE: blok TARGET/REALISASI KOMULATIF tidak terbaca — memakai kolom s/d (bulan O4).");
    const kpis = normalizeKpi(sheetResult.records, warnings, trends, weightData.perKpi);
    const period = year !== null && currentMonthIndex >= 0
      ? `${year}-${String(currentMonthIndex + 1).padStart(2, "0")}`
      : "unknown";
    const periodLabel = year !== null && currentMonthIndex >= 0
      ? `${MONTH_NAMES_ID[currentMonthIndex]} ${year}`
      : "Periode Terkini";
    const overall = summarize(kpis);
    snapshot = {
      period,
      periods: { [period]: { period, periodLabel, kpis, overall, overallWeightedScore: weightData.overallWeightedScore, running: false, incomplete: false, unfilledKpis: 0, prognosis: null } },
      periodLabel,
      kpis,
      overall,
      periodOptions: buildPeriodOptions(year, period),
      lastUpdate: formatTime(syncEntry?.lastSync ?? null),
      overallWeightedScore: weightData.overallWeightedScore,
      warnings,
    };
  }

  return { data: snapshot, error: null };
}
