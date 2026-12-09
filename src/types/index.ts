export type StatusLevel = "good" | "warning" | "critical" | "none";

export interface DisturbanceCause {
  cause: string;
  count: number;
}

/** One row per month, one numeric field per year present in the data — e.g.
 *  `{ month: "Januari", "2024": 12, "2025": 9 }`. Lets the YoY chart plot an
 *  arbitrary number of year-lines from one flat Recharts-friendly shape. */
export interface DisturbanceMonthlyYearPoint {
  month: string;
  [year: string]: string | number;
}

export interface DisturbanceBayCount {
  bay: string;
  count: number;
}

/** Straight from the sheet's own "GARDU INDUK" column — a single, unambiguous
 *  GI per disturbance row (even for a Transmisi/line event, unlike the bay
 *  name which names both line endpoints). See src/services/disturbances.ts. */
export interface DisturbanceGiCount {
  gi: string;
  count: number;
}

export interface DisturbanceFollowUpSummary {
  open: number;
  closed: number;
  /** Blank cell or a sheet formula error (e.g. "#DIV/0!") — genuinely
   *  unknown, never guessed as open or closed. */
  unknown: number;
}

export interface DisturbanceDurationRecord {
  bay: string;
  gi: string;
  /** Formatted "DD Mon YYYY". */
  tgl: string;
  durationMinutes: number;
}

/** Per-ULTG breakdown — ULTG is UPT Palangkaraya's own sub-unit, read
 *  directly from the sheet's own ULTG column (3 distinct values, no
 *  normalization needed, unlike GARDU INDUK). */
export interface DisturbanceUltgSummary {
  ultg: string;
  total: number;
  trip: number;
  /** Always 0 for the Trafo category — no auto-reclose scheme exists there. */
  arSukses: number;
  tidakTrip: number;
  followUp: DisturbanceFollowUpSummary;
  causePareto: DisturbanceCause[];
  /** Sum of the sheet's own "ENS (KWH)" column (Energi Tidak Tersalur) for
   *  this ULTG's rows that have it filled in — see DisturbanceCategorySummary
   *  for why this is a sum, not an average, and why it's never guessed. */
  totalEnsKwh: number;
}

/** Per-bay ("ruas") breakdown — the same NAMA BAY GANGGUAN values as
 *  `topBay`/`allBayCounts`, just with kind (Trip/AR/Tidak Trip) and cause
 *  detail added per bay instead of a bare count. */
export interface DisturbanceBaySummary {
  bay: string;
  ultg: string;
  gi: string;
  total: number;
  trip: number;
  arSukses: number;
  tidakTrip: number;
  followUp: DisturbanceFollowUpSummary;
  causePareto: DisturbanceCause[];
}

export interface DisturbanceCategorySummary {
  total: number;
  trip: number;
  arSukses: number;
  tidakTrip: number;
  /** Sum of the sheet's own "ENS (KWH)" column (Energi Tidak Tersalur —
   *  energy not supplied) across every row that has it filled in. A sum,
   *  not an average, since this is a cumulative impact figure, same
   *  framing as the sheet's own column. Many rows leave this blank
   *  (confirmed live), so `ensRowCount` says how many of `total` events
   *  this sum is actually drawn from — never silently treated as "0 KWH
   *  lost" when the cell was simply never filled in. */
  totalEnsKwh: number;
  ensRowCount: number;
  /** Formatted "DD Mon YYYY", or null if the category has no data. */
  latestDisturbance: string | null;
}

export interface DisturbanceCauseMonthlyYear {
  cause: string;
  data: DisturbanceMonthlyYearPoint[];
}

/** Same shape as DisturbanceCauseMonthlyYear, sliced by KODE GGN (Trip / AR
 *  Sukses / Tidak Trip) instead of PENYEBAB — lets the YoY chart filter to
 *  one jenis gangguan instead of one cause. */
export interface DisturbanceKindMonthlyYear {
  kind: string;
  data: DisturbanceMonthlyYearPoint[];
}

/** Same shape again, sliced by ULTG — lets the YoY chart filter to one sub
 *  unit to see how much of the year-over-year trend it's driving. */
export interface DisturbanceUltgMonthlyYear {
  ultg: string;
  data: DisturbanceMonthlyYearPoint[];
}

/** Same shape again, sliced by bay ("ruas") — added for the Gangguan
 *  presentation view's "kontribusi ruas" slide, which needs a single
 *  month's per-bay breakdown rather than all-time totals (see
 *  `bayBreakdown`/`allBayCounts` below, which never split by month). */
export interface DisturbanceBayMonthlyYear {
  bay: string;
  data: DisturbanceMonthlyYearPoint[];
}

/** One raw disturbance event's bay + when it happened — added for the
 *  presentation view's "Kontribusi Ruas" slide, which needs the actual
 *  date(s) a bay was hit in the selected month, not just a count (see
 *  `monthlyByYearByBay` above, which only ever gives a number). Every row
 *  becomes one record (not capped, unlike `longestDisturbances`), since a
 *  bay can legitimately have more than 10 events across a year and this is
 *  filtered down to one month before display anyway. */
export interface DisturbanceBayEventRecord {
  bay: string;
  /** UPT Palangkaraya's own sub-unit — "-" if the raw row had none. Added
   *  alongside cause/kind for the presentation view's per-ULTG cause and
   *  kind breakdown charts, which need this per EVENT, not just per bay. */
  ultg: string;
  year: string;
  /** Normalized Indonesian month label — same value/order as
   *  DisturbanceMonthlyYearPoint's own `.month` keys. */
  month: string;
  /** Formatted "DD Mon YYYY". */
  date: string;
  /** "yyyy-MM-dd" — added alongside the formatted `date` above for date-math
   *  callers (e.g. root-cause-links.ts's own lookback window), which can't
   *  reliably re-parse an Indonesian-locale formatted label. */
  dateISO: string;
  /** Normalized GARDU INDUK, null if the raw row had none — added for
   *  cross-module GI joins (e.g. root-cause-links.ts), same normalized
   *  shape DisturbanceGiCount already uses. */
  gi: string | null;
  /** Mapped label (e.g. "Petir"), same mapping as causePareto. */
  cause: string;
  /** Mapped label (e.g. "Trip", "AR Sukses", "Tidak Trip"), same mapping as kindBreakdown. */
  kind: string;
  /** LINK PPT — the attached report file's name (a Drive file chip, read as
   *  its display text), null when the cell is still empty = laporan PPT
   *  belum diunggah. */
  pptName: string | null;
  /** PPT LINK CLICKABLE — the file's Drive URL; null when the sheet shows
   *  "BELUM ADA" (or anything that isn't an http(s) URL). */
  pptUrl: string | null;
  /** WAKTU TRIP as "HH:mm" (the sheet stores it as a 1899-12-30 time value). */
  tripTime: string | null;
  /** INDIKASI — relay indication / fault distance / weather, free text. */
  indikasi: string | null;
  /** Fault-locator estimates, free text (e.g. "TOWER SUTT 150 KV ... #167"). */
  vaisala: string | null;
  smde: string | null;
  tws: string | null;
  /** TEMUAN LAPANGAN — where the fault was actually found. */
  temuanLapangan: string | null;
  /** TEMUAN TINDAK LANJUT PRIMARY — what was found there, free text. */
  temuanDetail: string | null;
  /** PHASE FAULT — faulted phases, e.g. "R-N", "R-T-N". */
  phase: string | null;
  /** TINDAK LANJUT 1-5 PRMRY / SCDRY with their own done checkbox
   *  (STATUS TINDAK LANJUT n PRMRY / STTS TNDKLNJT n SCDRY), blanks dropped. */
  followUpItems: DisturbanceFollowUpItem[];
}

export interface DisturbanceFollowUpItem {
  side: "Primer" | "Sekunder";
  text: string;
  done: boolean;
}

/** Everything needed to render one category's (Transmisi or Trafo) section
 *  of the Gangguan page — see src/services/disturbances.ts. */
export interface DisturbanceCategoryResult {
  summary: DisturbanceCategorySummary;
  causePareto: DisturbanceCause[];
  kindBreakdown: DisturbanceCause[];
  /** "Semua Penyebab" (all-causes) monthly-by-year matrix. */
  monthlyByYear: DisturbanceMonthlyYearPoint[];
  /** Same shape, one entry per cause (see causePareto for the same set/order) — lets the YoY chart filter to a single cause. */
  monthlyByYearByCause: DisturbanceCauseMonthlyYear[];
  /** Same shape, one entry per KODE GGN (Trip/AR Sukses/Tidak Trip) — lets the YoY chart filter to a single jenis gangguan. */
  monthlyByYearByKind: DisturbanceKindMonthlyYear[];
  /** Same shape, one entry per ULTG — lets the YoY chart filter to a single sub unit. */
  monthlyByYearByUltg: DisturbanceUltgMonthlyYear[];
  /** Same shape, one entry per bay ("ruas") — used by the presentation
   *  view's month-scoped "kontribusi ruas" slide (see DisturbanceBayMonthlyYear). */
  monthlyByYearByBay: DisturbanceBayMonthlyYear[];
  /** Every calendar day this category had at least one row, keyed by
   *  "yyyy-MM-dd" (straight from TGL, date part only) -> event count that
   *  day. Powers the presentation view's monthly calendar slide — a day
   *  missing from this map had zero disturbances. */
  dailyCounts: Record<string, number>;
  /** Same per-day keys, but each value is itself a KODE GGN breakdown
   *  (e.g. `{ Trip: 1, "AR Sukses": 2 }`) instead of a bare total — lets
   *  the calendar slide color a Transmisi day by Trip vs Reclose instead
   *  of only showing how many events happened. */
  dailyByKind: Record<string, Record<string, number>>;
  years: string[];
  topBay: DisturbanceBayCount[];
  /** Every bay's count, not just the top 8 in `topBay` — kept for anything
   *  that still needs a bay-level (not GI-level) breakdown. */
  allBayCounts: DisturbanceBayCount[];
  /** Every GI's count, straight from the sheet's own GARDU INDUK column —
   *  the accurate replacement for bay-name-derived GI matching, see
   *  src/lib/asset-correlation.ts. */
  giBreakdown: DisturbanceGiCount[];
  /** Tally of the sheet's own STATUS TINDAK LANJUT GGN column. */
  followUp: DisturbanceFollowUpSummary;
  /** Mean DURASI GGN (MENIT) across this category's TRIP events only — AR
   *  Sukses/Tidak Trip carry no real outage time (confirmed near-universally
   *  0 in the source) and would otherwise dilute the average toward
   *  meaninglessness. Null when no TRIP row has a parseable duration. */
  avgDurationMinutes: number | null;
  /** Longest-duration TRIP disturbances, longest first — capped at 10. */
  longestDisturbances: DisturbanceDurationRecord[];
  /** Sorted by total desc. */
  ultgBreakdown: DisturbanceUltgSummary[];
  /** Sorted by total desc — every bay in this category, not just `topBay`'s 8. */
  bayBreakdown: DisturbanceBaySummary[];
  /** Every row as one (bay, year, month, date) record — feeds the
   *  presentation view's "Kontribusi Ruas" slide so each ruas can show which
   *  actual date(s) it was hit in the selected month, not just a count. */
  bayEvents: DisturbanceBayEventRecord[];
}

export interface AiInsight {
  id: string;
  tone: StatusLevel;
  text: string;
  /** Deep link to where this insight's underlying data lives — e.g. the
   *  specific KPI card on Kinerja UPT, or the AHI section it's about.
   *  Absent when the insight has no single destination worth linking to. */
  href?: string;
  /** Which module this came from (e.g. "Kinerja UPT", "ABO", "4DX",
   *  "Gangguan", "AHI", "RENUS") — lets the homepage group its unified
   *  Management Attention list by module instead of severity alone.
   *  Optional: an insight producer that isn't grouped this way (e.g. the
   *  RENUS page's own direct use of buildRenusReminders) can simply omit it. */
  module?: string;
}

/** POLARITAS: Positif → HIGHER_IS_BETTER, Negatif → LOWER_IS_BETTER,
 *  Range → RANGE (target is a band, e.g. Anggaran Investasi "95-100"). */
export type UptKpiDirection = "HIGHER_IS_BETTER" | "LOWER_IS_BETTER" | "RANGE";

export type UptKpiCategory =
  | "availability"
  | "disturbance"
  | "protection"
  | "maintenance-support"
  | "finance"
  | "asset-legal"
  | "asset-maturity";

/** One of the 19 configured KPIs, resolved against its matched row (if any)
 *  in the "DRAFT BARU" sheet for the current period — see src/services/upt-performance.ts. */
export interface UptKpi {
  key: string;
  displayName: string;
  abbreviation?: string;
  category: UptKpiCategory;
  /** From the sheet's own POLARITAS column (Positif/Negatif) for the matched
   *  row — null when the row is missing or its polarity is neither
   *  ("Range", e.g. Anggaran Investasi — see Business Logic Requires Confirmation). */
  direction: UptKpiDirection | null;
  /** True when config.expectedDirection disagrees with the sheet's own
   *  resolved `direction` — surfaced rather than silently overridden. */
  directionConflict: boolean;
  unit: string | null;
  /** Raw text as it appears in the sheet (e.g. "95-100") — always shown even when unparseable. */
  targetLabel: string | null;
  targetValue: number | null;
  actualLabel: string | null;
  actualValue: number | null;
  /** The sheet's own "Pencapaian" column — not recomputed locally (see
   *  Business Logic Requires Confirmation: PLN's own contract-scoring
   *  formula includes capping/bobot-hilang rules this app doesn't reimplement). */
  achievement: number | null;
  status: StatusLevel; // good=ACHIEVED, warning=WARNING, critical=CRITICAL, none=NO_DATA
  /** Real monthly "Realisasi Komulatif" (cumulative realization) trend read
   *  straight from the sheet's own monthly-columns block — null when the
   *  KPI's row wasn't found there, or the block itself isn't readable. Only
   *  months up to the currently-synced reporting month are ever included —
   *  see src/services/upt-performance.ts extractMonthlyTrends(). */
  monthlyTrend: UptKpiMonthlyPoint[] | null;
  /** The sheet's own official weight/scoring columns (BOBOT, Capping 110%,
   *  Bobot Hilang) — read directly, never recomputed. Null when this KPI's
   *  row (or its group's) has no weight in the sheet. */
  weightInfo: UptWeightInfo | null;
  /** Formula text + component lines for the selected month (detail pop-up). */
  detail?: KpiDetailInfo | null;
}

export interface UptWeightInfo {
  /** BOBOT — this KPI's own weight, or its group's shared weight (see `sharedWith`). */
  weight: number;
  /** "Capping 110%" — the weighted, capped contribution score. */
  weightedScore: number | null;
  /** "Bobot Hilang" — weight lost (negative) or gained (positive) vs the base weight. */
  weightLost: number | null;
  /** Set when this KPI has no individually-weighted row of its own and
   *  instead shares one combined weight with sibling KPIs under the same
   *  category header (e.g. TRAF/CCAF/MTTR-TR/MTTR-TL all share "Faktor
   *  Ketersediaan Transmisi (TRAF dan CCAF)"'s weight) — holds that
   *  category's display name so the UI can say so explicitly. */
  sharedWith?: string;
}

export interface UptKpiMonthlyPoint {
  /** Short Indonesian month label, e.g. "Jan". */
  month: string;
  /** null when the sheet's own cell for this month is blank/unparseable — a
   *  gap, never fabricated as 0. */
  value: number | null;
}

export interface UptOverallPerformance {
  total: number;
  achieved: number;
  warning: number;
  critical: number;
  noData: number;
}

export interface UptPeriodOption {
  /** "2026-08" */
  value: string;
  /** "Agustus 2026" */
  label: string;
  hasData: boolean;
}

/** One formula-component line under a KPI row (e.g. "Σ MVA Trafo terganggu x waktu gangguan"). */
export interface KpiComponentDetail {
  label: string;
  unit: string | null;
  targetMonthly: number | null;
  targetCumulative: number | null;
  actualMonthly: number | null;
  actualCumulative: number | null;
}

/** What the KPI card's detail pop-up shows for the selected month. */
export interface KpiDetailInfo {
  formula: string | null;
  targetMonthly: number | null;
  actualMonthly: number | null;
  components: KpiComponentDetail[];
}

export interface PeriodPrognosisMonth {
  monthIndex: number;
  monthLabel: string;
  /** Total Bobot Proporsional (NKO) — real up to the base month, projected after. */
  nko: number | null;
  projected: boolean;
  /** KPIs projected red / yellow that month (projected months only). */
  merah: string[];
  kuning: string[];
}

export interface PeriodPrognosisKpi {
  key: string;
  displayName: string;
  unit: string | null;
  status: StatusLevel;
  achievement: number | null;
  actual: number | null;
  endStatus: StatusLevel;
  endAchievement: number | null;
  endTarget: number | null;
  note: string;
}

/** Prognosis from the selected month to December: REALISASI KOMULATIF held
 *  at the selected month's value, TARGET KOMULATIF following the sheet. */
export interface PeriodPrognosis {
  baseMonthLabel: string;
  months: PeriodPrognosisMonth[];
  kpis: PeriodPrognosisKpi[];
}

/** One month's full KPI picture, computed from the sheet's own monthly
 *  TARGET KOMULATIF / REALISASI KOMULATIF blocks (see src/lib/lptk-period.ts). */
export interface KpiPeriodView<K> {
  period: string;
  periodLabel: string;
  kpis: K[];
  overall: UptOverallPerformance;
  overallWeightedScore: number | null;
  /** The month is still running (current calendar month). */
  running: boolean;
  /** Realisasi looks not yet filled in for this month (see lptkIncomplete). */
  incomplete: boolean;
  /** Scored KPI rows whose realisasi is still blank / 0 this month. */
  unfilledKpis: number;
  prognosis: PeriodPrognosis | null;
}

export interface UptPerformanceSnapshot {
  /** Default period shown everywhere: the latest month with realisasi that has already ended, e.g. "2026-11". */
  period: string;
  /** Every month that has realisasi filled in, keyed by period ("2026-08"). */
  periods: Record<string, KpiPeriodView<UptKpi>>;
  periodLabel: string;
  kpis: UptKpi[];
  overall: UptOverallPerformance;
  periodOptions: UptPeriodOption[];
  lastUpdate: string | null;
  /** The sheet's own "TOTAL BOBOT PROPORSIONAL" row (Capping 110% column) —
   *  the official weighted contract score across all 19 KPIs, read directly
   *  rather than summed locally. Null when that row can't be found. */
  overallWeightedScore: number | null;
  /** Non-fatal anomalies worth surfacing (e.g. a KPI alias matching more than one row) — see AGENTS.md section 33. */
  warnings: string[];
}

export interface UptPerformanceResult {
  data: UptPerformanceSnapshot | null;
  error: string | null;
}

// "LPTK ULTG 2026" (src/config/data-sources.ts's ultgPerformance) is the SAME
// KPI-contract template as "LPTK UPT PALANGKARAYA & ULTG 2026"'s DRAFT BARU
// sheet (confirmed live) — one sheet per ULTG (ULTG PALANGKARAYA/PANGKALAN
// BUN/MUARA TEWEH), each with its own 33-indicator contract instead of UPT's
// 19. UptKpiDirection / UptWeightInfo / UptKpiMonthlyPoint / UptOverallPerformance
// / UptPeriodOption are reused as-is below — their field names were never
// UPT-specific, just first introduced there — only the category enum and KPI
// shape differ (no directionConflict here: unlike UPT's Phase 3A brief, there
// is no external "documented expected direction" for ULTG KPIs to check the
// sheet's own POLARITAS against, so direction is simply read and trusted).
export type UltgKpiCategory =
  | "availability"
  | "disturbance"
  | "protection"
  | "maintenance-support"
  | "abo-proteksi"
  | "abo-jaringan"
  | "abo-gardu-induk"
  | "reporting"
  | "konten";

/** One of the 33 configured KPIs for one ULTG, resolved against its matched
 *  row (if any) in that ULTG's own sheet — see src/services/ultg-performance.ts. */
export interface UltgKpi {
  key: string;
  displayName: string;
  abbreviation?: string;
  category: UltgKpiCategory;
  /** From the sheet's own POLARITAS column (Positif/Negatif) for the matched
   *  row — null when the row is missing or its polarity is neither (e.g. the
   *  "Konten" KPI, whose POLARITAS cell is blank in the source). */
  direction: UptKpiDirection | null;
  unit: string | null;
  /** Raw text as it appears in the sheet — always shown even when unparseable. */
  targetLabel: string | null;
  targetValue: number | null;
  actualLabel: string | null;
  actualValue: number | null;
  /** The sheet's own "Pencapaian" column — not recomputed locally. */
  achievement: number | null;
  status: StatusLevel;
  monthlyTrend: UptKpiMonthlyPoint[] | null;
  weightInfo: UptWeightInfo | null;
  detail?: KpiDetailInfo | null;
}

/** One ULTG's full KPI-contract snapshot — the page renders one of these per
 *  ULTG (selector) plus a cross-ULTG ranking built from all of them together. */
export interface UltgPerformanceSnapshot {
  ultg: string;
  ultgSlug: string;
  /** Default period: the latest month with realisasi that has already ended, e.g. "2026-11". */
  period: string;
  /** Every month that has realisasi filled in, keyed by period ("2026-08"). */
  periods: Record<string, KpiPeriodView<UltgKpi>>;
  periodLabel: string;
  kpis: UltgKpi[];
  overall: UptOverallPerformance;
  periodOptions: UptPeriodOption[];
  lastUpdate: string | null;
  /** The sheet's own "TOTAL BOBOT PROPORSIONAL" row (Capping 110% column) —
   *  the official weighted contract score across all 33 KPIs for this ULTG. */
  overallWeightedScore: number | null;
  warnings: string[];
}

export interface UltgPerformanceResult {
  /** One entry per ULTG sheet that was readable — a single ULTG's sheet
   *  failing (see `required: false` in data-sources.ts) excludes just that
   *  ULTG rather than failing the whole page, same principle as every other
   *  per-source try/catch in this app. Null only when NONE could be read. */
  data: UltgPerformanceSnapshot[] | null;
  error: string | null;
}

export type AhiSectionKey = "mtu" | "catu-daya" | "trafo" | "reaktor";

export interface AhiParameterResult {
  name: string;
  kosong: number | null;
  best: number | null;
  good: number | null;
  fair: number | null;
  poor: number | null;
  critical: number | null;
}

export interface AhiDistribution {
  best: number | null;
  good: number | null;
  fair: number | null;
  poor: number | null;
  critical: number | null;
}

/** One AHI category (e.g. "AHI PMS") — one block in the "HI UPT" sheet's A:W report layout. */
export interface AhiCategory {
  key: string;
  displayName: string;
  section: AhiSectionKey;
  jumlahDataTercatat: number | null;
  /** 0-1 fraction, as stored in the sheet. */
  kualitasData: number | null;
  /** 0-1 fraction — the sheet's own "Score AHI" value, not recomputed. */
  score: number | null;
  distribution: AhiDistribution;
  parameters: AhiParameterResult[];
  /** Derived from `distribution` (any critical -> critical, any poor -> warning,
   *  else good) — not a score threshold, since none is sourced. See
   *  src/services/ahi-performance.ts for the reasoning. */
  status: StatusLevel;
}

/** One of the 4 main KPIs — AHI MTU / CATU DAYA / TRAFO / REAKTOR. */
export interface AhiSectionSummary {
  key: AhiSectionKey;
  displayName: string;
  /** 0-1 fraction. For MTU/CATU DAYA: mean of member categories' scores (only
   *  when the sheet has no section-level aggregate itself — see report).
   *  For TRAFO/REAKTOR: the single category's own score, unchanged. */
  score: number | null;
  status: StatusLevel;
  categories: AhiCategory[];
}

/** One row from the AM:BA "REKAP ANOMALI POOR & CRITICAL" recap — field
 *  names mirror the sheet's own header text (AM:BA row 2). */
export interface AhiAnomalyRecord {
  no: number;
  ultg: string;
  gi: string;
  bay: string;
  jenisAset: string;
  fasa: string;
  merk: string;
  keterangan: string;
  /** The sheet's own numeric AHI level for this finding (4 = Poor, 5 = Critical). */
  kategoriAhi: number;
  parameterPemicuAhi: string;
  parameterAhi2: string;
  kategoriAhiVsSkdir: string;
  subSistem: string;
  rencanaTindakLanjut: string;
  targetWaktu: string;
}

export interface AhiSnapshot {
  /** Always 4 entries, in order: mtu, catu-daya, trafo, reaktor. */
  sections: AhiSectionSummary[];
  anomalies: AhiAnomalyRecord[];
  lastUpdate: string | null;
  /** Non-fatal parsing notices (e.g. a category label not found in the sheet this period). */
  warnings: string[];
}

export interface AhiResult {
  data: AhiSnapshot | null;
  error: string | null;
}

/** 1-5 AHI score classified to its own text label — the same legend printed
 *  on every sheet REPORT block: 5-Critical, 4-Poor, 3-Fair, 2-Good, 1-Best.
 *  "NO DATA" when the score itself is missing. */
export type AhiKlasifikasi = "BEST" | "GOOD" | "FAIR" | "POOR" | "CRITICAL" | "NO DATA";

/** One raw measurement ("hasil uji") feeding a parameter's evaluation — e.g.
 *  "Tahanan Isolasi" can have several titik ukur (Atas-Bawah / Atas-Tanah /
 *  Bawah-Tanah), each its own reading. */
export interface BayEquipmentRawReading {
  label: string;
  r: string | number | null;
  s: string | number | null;
  t: string | number | null;
}

/** One test parameter within one equipment unit (e.g. "Tahanan Isolasi" for
 *  an LA) — R/S/T evaluation scores (Hasil Evaluasi) plus the AHI
 *  classification, whether this specific parameter needs mandatory testing
 *  or a retest per the sheet's own formulas (see
 *  src/services/ahi-bay-line-report.ts), and the raw measurements (Hasil
 *  Uji) that evaluation was derived from — empty when the sheet has no
 *  distinct raw column for this parameter (never fabricated). */
export interface BayEquipmentParameter {
  label: string;
  r: string | number | null;
  s: string | number | null;
  t: string | number | null;
  skorAhi: number | null;
  klasifikasi: AhiKlasifikasi;
  mandatoryPengujian: boolean;
  pengujianUlang: boolean;
  rawReadings: BayEquipmentRawReading[];
  /** This specific parameter's own score + raw readings over time, oldest
   *  first — same Riwayat source as BayEquipmentUnit.history, just scoped
   *  to one parameter instead of the unit's overall Skor AHI. Empty when
   *  history isn't available/hasn't run yet. */
  history: EquipmentParameterHistoryPoint[];
}

/** One past test event for one specific parameter within one equipment
 *  unit — score/classification plus that date's own raw readings, so both
 *  the classification trend and the underlying measured values can be
 *  reviewed together. */
export interface EquipmentParameterHistoryPoint {
  tanggal: string;
  skorAhi: number | null;
  klasifikasi: AhiKlasifikasi;
  rawReadings: BayEquipmentRawReading[];
}

/** One physical equipment unit within a bay line — e.g. the LA, or one of
 *  the bay's disconnecting switches (role distinguishes DS LINE / DS BUS A /
 *  DS BUS B, since a bay can legitimately have 2 or 3 of these depending on
 *  the GI's busbar configuration — never assumed to always be 3). */
/** One past test event for one equipment unit, sourced from the "Riwayat
 *  Pengujian" history spreadsheet (apps-script/ahi-history.gs) rather than
 *  the Input sheet's own single latest-result row — see
 *  src/services/ahi-bay-line-report.ts for how these get built. Overall
 *  Skor AHI/Klasifikasi only (not a per-parameter breakdown), same as
 *  what a unit's own header already summarizes. */
export interface EquipmentHistoryPoint {
  tanggal: string;
  skorAhi: number | null;
  klasifikasi: AhiKlasifikasi;
}

export interface BayEquipmentUnit {
  /** Section title — "Lightning Arrester" / "Disconnecting Switch Line" / "Disconnecting Switch Bus A" / "Capacitive Voltage Transformer" / "Circuit Breaker" / "Current Transformer" / etc. */
  role: string;
  merk: string | null;
  type: string | null;
  nomorSeri: string | null;
  techident: string | null;
  tanggalPemeliharaanTerakhir: string | null;
  skorAhi: number | null;
  klasifikasi: AhiKlasifikasi;
  kualitasData: number | null;
  tindakLanjut: string | null;
  keterangan: string | null;
  sourceLink: string | null;
  parameters: BayEquipmentParameter[];
  /** Past test events oldest-first, sourced from the Riwayat history file —
   *  empty when that file/sheet isn't available or hasn't run yet. Always
   *  includes at least today's own reading once history starts being
   *  fetched (getAllBayLineReportsWithHistory), since the very first sync
   *  logs the current state as its baseline. */
  history: EquipmentHistoryPoint[];
}

/** The 8 per-bay AHI report kinds (src/services/ahi-bay-*-report.ts) —
 *  defined here (not in the "use client" view component or a server-only
 *  lib file) so both the client-side selector and the server-side RENUS
 *  matching module (src/lib/renus-ahi-bay-match.ts) can share one type. */
export type BayReportKind =
  | "bay-line"
  | "bay-trafo"
  | "bay-kopel"
  | "bay-reaktor"
  | "bay-kapasitor"
  | "bay-gt"
  | "bay-bus"
  | "bay-diameter";

export interface BayLineOption {
  gi: string;
  bay: string;
  ultg: string;
}

export interface BayLineReport {
  gi: string;
  bay: string;
  ultg: string;
  /** Whatever units actually have data for this bay — never a fixed-length
   *  array, since e.g. a single-busbar GI's bay legitimately has only a DS
   *  Bus A and no DS Bus B. */
  units: BayEquipmentUnit[];
}

export interface DataSourceHealth {
  key: string;
  module: string;
  file: string | null;
  sheet: string | null;
  provider: string | null;
  lastSync: string | null;
  rows: number | null;
  status: "healthy" | "error" | "pending";
  /** Technical detail shown only on the admin Data Health page — see AGENTS.md section 28/32. */
  error?: string | null;
  /** Recent sync attempts for this row, most-recent-first — see
   *  listSyncHistory() in src/lib/sync-status.ts. Empty for a module with no
   *  real sync activity yet (e.g. a "Coming Soon" mock-data row). */
  history?: SyncHistoryPoint[];
}

export interface SyncHistoryPoint {
  /** Pre-formatted "HH:mm WIB", same convention as `lastSync` above. */
  timestamp: string;
  status: "healthy" | "error";
  rows: number | null;
  error: string | null;
}

/** One maintenance work item from MONITORING — see src/services/renus.ts.
 *  Only rows that pass the sheet's own validity signal (TAHUN non-blank —
 *  every blank-TAHUN row is a broken formula/padding row, confirmed against
 *  live data) ever become a RenusRow. */
export interface RenusRow {
  id: string;
  year: string;
  /** "Januari".."Desember" — stripped of the sheet's own "NN. " prefix. */
  month: string;
  /** RENCANA date, "yyyy-MM-dd" — always present (guaranteed by validity filter), the authoritative planning date for every period calculation. */
  rencanaDate: string;
  /** REALISASI date, "yyyy-MM-dd" — null on ~94% of rows (most work is still planned, not yet realized). */
  realisasiDate: string | null;
  ultg: string;
  gi: string;
  bay: string;
  workDetail: string;
  /** The sheet's secondary "(PASTIKAN CAPSLOCK...)" detail column — often blank/duplicate, shown only as a supplementary note when present and different. */
  workDetailAlt: string | null;
  pic: string | null;
  /** Raw STATUS value — "" (blank) is a real, common state (~35% of rows), never assumed to mean RENCANA. */
  status: string;
  /** Raw RESIKO PEKERJAAN value — only "EXTREME-CRITICAL" / "HIGH" / "" exist in the source; never invented as Low/Medium/Critical. */
  risk: string;
  kodeBay: string | null;
  section: string | null;
  spanTower: string | null;
  docName: string | null;
  docLink: string | null;
  /** "HH:mm:ss", extracted from the sheet's TIME-only cell (date part is a Sheets epoch placeholder, discarded). */
  padamStart: string | null;
  padamEnd: string | null;
  /** SAP work-order status (TECO/CRTD/SFTY/PLAN/CANC) — a separate backend workflow status, not the same thing as `status`. */
  sapWoStatus: string | null;
  /** 1-indexed row number in the actual MONITORING sheet, for traceability. */
  sourceRow: number;
}

export interface RenusWeekPeriod {
  /** "yyyy-MM-dd", the Friday that starts this period. */
  start: string;
  /** "yyyy-MM-dd", the Thursday that ends this period. */
  end: string;
  /** "4 Sep – 10 Sep 2026". */
  label: string;
}

export interface RenusSummary {
  total: number;
  thisWeek: number;
  highRisk: number;
  upcoming: number;
}

export interface RenusData {
  /** "yyyy-MM-dd" in Asia/Jakarta, computed server-side — the client scopes "today"/"overdue" views against this rather than the browser's own clock/timezone. */
  today: string;
  rows: RenusRow[];
  years: string[];
  months: string[];
  ultgs: string[];
  gis: string[];
  bays: string[];
  /** Distinct non-blank STATUS values actually present in the source. */
  statuses: string[];
  /** Distinct non-blank RESIKO PEKERJAAN values actually present in the source. */
  risks: string[];
  summary: RenusSummary;
  weekPeriod: RenusWeekPeriod;
  /** Next Friday–Thursday period after `weekPeriod`. */
  nextWeekPeriod: RenusWeekPeriod;
  nextWeekRows: RenusRow[];
  nextMonth: { year: string; monthLabel: string; monthIndex: number; rows: RenusRow[] };
  /** Rule-based, priority-ordered — overdue, then today, then high risk, then this week's upcoming count. Empty when no condition applies. */
  reminders: AiInsight[];
  error: string | null;
}

// 4DX (WIG/Lead Measure) monitoring — replaces a manual weekly WhatsApp
// update that a human currently writes by cross-referencing three things in
// the source spreadsheet: the TARGET WIG * rotation/target matrix (which
// asset is due this week and how many), the ULTG/K3 realization logs (what
// was actually completed), and a chosen calendar week. See
// src/services/four-dx.ts for the server-side parse (produces the *Raw
// shapes below) and src/lib/four-dx-compute.ts for the pure, period-specific
// computation (shared by the server's default view and the client's month/
// week filter, so switching the filter never needs a server round-trip).

/** One asset's full-year target schedule (a specific Bay/GI for WIG 1 & 3, or
 *  a whole ULTG for WIG 2 & 4) — every week label ("SEP-M1") it has a target
 *  for, not just the currently-selected one, so the client can recompute any
 *  period without re-fetching. */
export interface FourDxAssetTargetRaw {
  asset: string;
  weeklyTargets: Record<string, number>;
}

/** One Lead Measure's raw target schedule, before picking a period. */
export interface FourDxLmRaw {
  code: string;
  description: string;
  assets: FourDxAssetTargetRaw[];
  /** The sheet's own "Target N ... tiap Minggu" aggregate row for this LM,
   *  when present — week label -> total. Confirmed with the user to be WIG
   *  4's authoritative target (its per-ULTG values shift with timing and
   *  can't be treated as real per-ULTG targets), used instead of summing
   *  the per-ULTG rows for that WIG specifically. */
  targetTotalRow: Record<string, number> | null;
}

export interface FourDxWigRaw {
  number: number;
  title: string;
  lms: FourDxLmRaw[];
}

/** One completed action from a realization log (ULTG or K3 sheets). */
export interface FourDxRealization {
  lmCode: string;
  asset: string;
  ultg: string;
  /** yyyy-MM-dd */
  tanggal: string;
}

/** One (ULTG, LM) row from the "Monitoring" sheet — a manually-reconciled
 *  weekly realisasi count across the whole year. Confirmed with the user to
 *  be the more authoritative realisasi source (some realizations are only
 *  ever entered here, not in the ULTG/K3 logs), used for the Target/
 *  Realisasi/% numbers. Has no per-bay detail, so the per-asset checklist
 *  still comes from FourDxRealization. */
export interface FourDxMonitoringRow {
  ultg: string;
  /** Matches a FourDxLmRaw's own `description` text (normalized) — this
   *  sheet has no LM code column. Confirmed this match fails outright for
   *  WIG 4 (Monitoring's own wording/quantities differ from TARGET WIG 4's),
   *  so `wigTitle` below is kept as a fallback join key: same WIG + same
   *  ordinal position among that WIG's LMs. */
  description: string;
  /** This row's own "Wildly Important Goals (WIG)" column, e.g.
   *  "WIG 4. Membangun Budaya Keselamatan Kerja..." — used only as a
   *  fallback join when `description` doesn't match any LM directly. */
  wigTitle: string;
  weeklyRealisasi: Record<string, number>;
}

/** The real date range one week-of-month label ("SEP-M1") covers, read
 *  directly from the DATASET sheet's own per-day WEEK NUMBER (4 WEEKS)
 *  column rather than computed — confirmed NOT a fixed ceil(day/7) rule
 *  (e.g. September's M1 is only 6 days, M4 is 10 days), so every label's
 *  boundaries are looked up, never derived. */
export interface FourDxPeriodBoundary {
  label: string;
  monthAbbr: string;
  weekOfMonth: number;
  startISO: string;
  endISO: string;
}

/** What src/services/four-dx.ts hands to the client — the full year's
 *  schedule + every realization, plus today's own period label and the real
 *  date boundaries for every label DATASET defines (so the client can
 *  resolve any selected month/week to its actual dates without needing a
 *  server round-trip or a — proven unreliable — formula). */
export interface FourDxSnapshot {
  currentPeriodLabel: string;
  currentYear: number;
  periodBoundaries: FourDxPeriodBoundary[];
  wigs: FourDxWigRaw[];
  realizations: FourDxRealization[];
  monitoring: FourDxMonitoringRow[];
  error: string | null;
}

/** One asset scheduled for a specific (already-chosen) period, and whether
 *  enough matching realization rows were found for it. */
export interface FourDxAssetStatus {
  asset: string;
  /** Which ULTG this ruas/bay belongs to — looked up from the realization
   *  log's own per-record ULTG attribution (see buildAssetUltgLookup in
   *  four-dx-compute.ts), since the TARGET WIG sheet's own per-asset rows
   *  carry no ULTG column. Null only for a per-ULTG LM (WIG 2 & 4), where
   *  `asset` already IS the ULTG name, or for a ruas with no realization
   *  history anywhere to infer it from. */
  ultg: string | null;
  targetThisWeek: number;
  realizedCount: number;
  done: boolean;
  realizedAt: string | null;
}

/** One Lead Measure's numbers for one specific (already-chosen) period —
 *  the WhatsApp-update-equivalent view. */
export interface FourDxLm {
  code: string;
  description: string;
  targetMingguan: number;
  targetBulanan: number;
  realisasiMingguan: number;
  /** null when targetMingguan is 0 (nothing to divide by) — never fabricated as 0% or 100%. */
  percentRealisasiMingguan: number | null;
  /** Confirmed against the source sheet's own Status formula:
   *  IF(%RealisasiMingguan >= 1, "tercapai", "belum") — binary on the
   *  *weekly* percentage, not cumulative. */
  status: "tercapai" | "belum";
  assets: FourDxAssetStatus[];
}

export interface FourDxWig {
  number: number;
  title: string;
  lms: FourDxLm[];
}

/** One calendar month's outcome numbers for a single WIG-level metric
 *  (Gangguan Trafo, Gangguan Transmisi, Emergency Response Time, or
 *  Accident) — straight from the "Data Gangguan" sheet's own "Kumulatif"
 *  section, UPT PALANGKA RAYA column block. Distinct from FourDxLm's
 *  target/realisasi: this is the WIG's own headline OUTCOME measure (what
 *  the WIG is ultimately trying to move), not a Lead Measure's preventive-
 *  action count. `target` here is the sheet's own per-month target cell,
 *  kept for reference — the page uses the WIG title's own stated annual
 *  target as the authoritative flat reference line instead, since the
 *  sheet leaves ERT's target blank for Palangkaraya specifically. */
export interface FourDxOutcomeMonthly {
  /** 3-letter uppercase, e.g. "JAN" — matches four-dx-compute's MONTH_ABBR_ID. */
  month: string;
  target: number | null;
  bulanan: number | null;
  kumulatif: number | null;
}

/** UPT Palangkaraya's own outcome trend for all 4 WIGs, read from a
 *  SEPARATE UIP3B-wide "kertas kerja" file — not the 4DX targeting file
 *  itself — per the user's explicit request to correlate each WIG's Lead
 *  Measures against the actual recorded disturbance/incident numbers. */
export interface FourDxOutcomeSnapshot {
  trafo: FourDxOutcomeMonthly[];
  transmisi: FourDxOutcomeMonthly[];
  ert: FourDxOutcomeMonthly[];
  accident: FourDxOutcomeMonthly[];
  error: string | null;
}

// ABO Proteksi — week label (e.g. "Sep-M2") -> value. Unlike 4DX, ABO's own
// week labels are the ground truth for period matching (confirmed with the
// user) — no DATASET-style real-date lookup is needed, so there's no
// AboPeriodBoundary equivalent.
export type AboWeeklyValues = Record<string, number>;

/** One program's raw weekly target/realisasi series, at whatever level
 *  (UPT or one ULTG) the sheet block it was read from represents. */
export interface AboProgramRaw {
  code: string;
  subInitiative: string;
  description: string;
  satuan: string;
  /** Full-year target — the denominator for this program's cumulative %,
   *  confirmed via the sheet's own TARGET/% REALISASI column formulas. */
  master: number;
  /** The sheet's own "Target Rencana" column — a literal full-year total
   *  that can differ slightly from MASTER (confirmed live: PRO_10 MASTER=65
   *  but Target Rencana=65 vs its own weekly-column sum of 64; PRO_11
   *  MASTER=25 vs Target Rencana=25 vs weekly-sum=21). GAP is computed
   *  against this value, not a re-derived sum, so it matches the sheet
   *  exactly — confirmed against several live programs. */
  targetRencana: number;
  status: string;
  targetWeekly: AboWeeklyValues;
  realisasiWeekly: AboWeeklyValues;
}

export interface AboUltgProgramRaw extends AboProgramRaw {
  ultg: string;
}

/** One ruas/GI/Bay action item from "📝 INPUT PKY" — a one-off checklist
 *  entry, not a recurring weekly quota like 4DX's assets. */
export interface AboRuasItem {
  ultg: string;
  asset: string;
  targetWeekLabel: string | null;
  realisasiWeekLabel: string | null;
  /** TANGGAL REALISASI column, raw (yyyy-MM-dd ...) — the source of truth
   *  for `done`, NOT the CLS/OPN column. Confirmed with the user: CLS/OPN
   *  can still read OPEN even after the date is filled in, whenever the
   *  Berita Acara (HASIL/BA) hasn't been uploaded yet — that's a
   *  documentation gap, not evidence the work itself is unrealized. */
  realisasiDate: string | null;
  /** realisasiDate is filled — this is the actual completion signal. */
  done: boolean;
  /** HASIL/BA column empty despite `done` — the work is realized but its
   *  Berita Acara hasn't been uploaded. Surfaced as a standing reminder
   *  (kept in the breakdown regardless of period) rather than silently
   *  counted as fully closed. */
  baMissing: boolean;
  /** OK / NOT OK, free text otherwise — a quality flag distinct from
   *  `done`: an item can be realized (date filled) yet still read NOT OK
   *  if the outcome itself was unsatisfactory. */
  kondisi: string;
  /** "Catatan Induk" (both files) or "Catatan UPT" (Hargi only, used as a
   *  fallback when Catatan Induk is empty) — free-text notes that often
   *  carry the actual reason behind a delay or a NOT OK result, otherwise
   *  invisible anywhere in the dashboard. */
  catatan: string;
}

/** One program (PRO_01..14), joining "🖥️ PKY"'s UPT + per-ULTG blocks with
 *  "📝 INPUT PKY"'s per-ruas checklist for that same program — confirmed
 *  live that both sheets list all 14 programs in the same order. */
export interface AboProgramBlockRaw {
  code: string;
  description: string;
  upt: AboProgramRaw;
  ultgBreakdown: AboUltgProgramRaw[];
  ruasItems: AboRuasItem[];
}

export interface AboSnapshot {
  programs: AboProgramBlockRaw[];
  error: string | null;
}

export interface AboRuasComputed {
  ultg: string;
  asset: string;
  targetWeekLabel: string | null;
  realisasiWeekLabel: string | null;
  realisasiDate: string | null;
  done: boolean;
  baMissing: boolean;
  kondisi: string;
  catatan: string;
}

/** Shared stat shape for a chosen week — "to-date" sums every week from
 *  Jan-M1 through the chosen week inclusive, mirroring the sheet's own
 *  TARGET/% REALISASI/GAP formulas generalized to any selected period
 *  instead of hardcoded "today" (confirmed with the user). */
export interface AboStatFields {
  targetThisWeek: number;
  realisasiThisWeek: number;
  targetToDate: number;
  realisasiToDate: number;
  /** The sheet's own "Target Rencana" column (see AboProgramRaw) — the
   *  currently-planned target, which can be equal to or greater than the
   *  MASTER/Target UPT-ULTG value (confirmed with the user). Shown
   *  alongside master so the two are never conflated. */
  targetRencana: number;
  /** percentTarget = targetRencana/master (the plan vs. the full-year
   *  total — NOT period-dependent, since targetRencana itself already is
   *  the sheet's own current planned figure); percentRealisasi =
   *  realisasiToDate/master (period-dependent, changes with the selected
   *  week). Both deliberately uncapped at 100% — confirmed live several
   *  programs show >100% — and default to 1 when master is 0, mirroring
   *  the sheet's own IFERROR(...,1) rather than showing a dash. */
  percentTarget: number;
  percentRealisasi: number;
  /** Target Rencana (the program's own literal full-year total, see
   *  AboProgramRaw) minus realisasiToDate — confirmed live against several
   *  programs, e.g. PRO_10: 65 - 60 = 5. Not targetToDate - realisasiToDate
   *  (a subtly different, smaller number for programs still mid-year). */
  gap: number;
  status: "tercapai" | "belum";
}

export interface AboUltgComputed extends AboStatFields {
  ultg: string;
  /** This ULTG's own full-year target (its own MASTER value) — shown
   *  alongside targetToDate/realisasiToDate so "R/T s.d. periode" doesn't
   *  read as if it were the whole year's target. Per user feedback: the
   *  cumulative-to-date R/T alone was ambiguous about how much of the
   *  full year that fraction represents. */
  master: number;
}

export interface AboProgramComputed extends AboStatFields {
  code: string;
  description: string;
  satuan: string;
  master: number;
  ultgBreakdown: AboUltgComputed[];
  /** Items whose targetWeekLabel is exactly the selected week (a "this
   *  week's plan" view, both done and not-yet-done), PLUS any earlier item
   *  that's still not done — an overdue item keeps showing against its own
   *  original week until it's actually realized, so it stays monitorable
   *  instead of silently dropping off once its week passes. Per user
   *  feedback. */
  ruasItems: AboRuasComputed[];
}

// CE (Common Enemy) — a FLAT list of one-off findings/anomalies (no
// program/LM grouping like ABO/4DX), each tracked to a single target week
// and a single CLOSE/OPEN completion flag. Confirmed live: only
// "🏭 INPUT CE PKY" is read — the file also holds the other 3 UPTs' own
// Input sheets plus pan-UPT rollup sheets, neither used here (this
// dashboard computes its own Palangkaraya-only rollup independently, same
// principle as 4DX's REKAP and ABO's own target sheets).
export interface CeItem {
  id: number;
  ultg: string;
  gardu: string;
  bay: string;
  span: string;
  jenisAsset: string;
  indikator: string;
  phasa: string;
  namaProgram: string;
  /** "yyyy-MM-dd" or null — when the finding was first discovered,
   *  extracted from the raw Tanggal_Temuan column. Used only for sanity
   *  checks on this item's own realisasi date (can't realize a fix before
   *  the finding that prompted it existed) — never required for any
   *  completion/overdue logic, which stays on tanggalTarget/
   *  tanggalRealisasi as before. */
  tanggalTemuan: string | null;
  anomaliPemicu: string;
  /** Critical / Poor / Fair (or blank) — the AHI-style condition scale. */
  kriteriaBefore: string;
  actionPlan: string;
  kriteriaAfter: string;
  catatanUpt: string;
  /** "!" / "✅" / blank — a simple flag column, "!" surfaced in the attention list. */
  alert: string;
  catatanInduk: string;
  targetWeekLabel: string | null;
  tanggalTarget: string | null;
  realisasiWeekLabel: string | null;
  tanggalRealisasi: string | null;
  satuan: string;
  /** ON TARGET / LAGGING / FINISH (LEAD) / FINISH (LAGGING) — shown as-is
   *  for context; CLS/OPN (`done` below) stays the authoritative
   *  completion signal, confirmed to mismatch STATUS on a few edge-case rows. */
  status: string;
  /** CLS/OPN === "CLOSE" — the sole completion signal for this module
   *  (LINK BA/LAP. PENGUJIAN is confirmed blank on every CLOSE item, so
   *  unlike ABO there's no separate "realized but evidence missing" case
   *  to track here). */
  done: boolean;
  // --- Fields from "Monitoring Common Enemy UPT Palangkaraya" (the
  // per-ULTG INPUT sheets), the CE source since Nov 2026. The legacy
  // fields above that the new sheet has no column for (namaProgram,
  // kriteria*, catatan*, alert, span, satuan) are left "".
  /** Sheet row number ("NO") — restarts per ULTG sheet, so not unique; `id` is. */
  no: number;
  /** "CE 2026" (already in the CE program) or "BELUM MASUK CE" (anomaly
   *  logged but not yet adopted into CE). */
  periode: string;
  /** STREAM column as written: Switchyard, Proteksi, Facility, Catu Daya,
   *  Trafo, GIS, SUTT, MV Apparatus. */
  stream: string;
  /** LINK BA TEMUAN — the finding's own BA document name, "" if none. */
  linkBaTemuan: string;
  /** ANGGARAN column, e.g. "AI 2027" — "" if blank. */
  anggaranLabel: string;
  /** Joined from the same file's "ALOKASI ANGGARAN" sheet; null when the
   *  item has no row there. */
  budget: CeBudget | null;
}

export interface CeBudget {
  rab: string;
  /** Rupiah; null when NILAI is blank. */
  nilai: number | null;
  /** "Investasi" / "Operasi" / "" */
  pos: string;
  tahun: string;
  judulPrk: string;
  nomorPrk: string;
  kontrak: string;
}

export interface CeSnapshot {
  items: CeItem[];
  error: string | null;
  /** ALOKASI ANGGARAN rows that match no INPUT ULTG item (e.g. a GI-wide
   *  package written at GI level while the items are per bay). Shown
   *  separately so no budgeted money silently disappears. */
  budgetUnlinked?: CeUnlinkedBudget[];
}

export interface CeUnlinkedBudget extends CeBudget {
  ultg: string;
  gardu: string;
  bay: string;
  jenisAsset: string;
  anomali: string;
}

// --- Data Aset — "REKAPITULASI SCANNING" ------------------------------
//
// A protection-relay asset register (MPU = Main Protection Unit, BPU =
// Backup Protection Unit, BUSPRO = Bus Protection) — each row is one
// physical relay device, with dozens of deep engineering columns (CT/VT
// ratios, OCR/GFR settings, zone delays, test checklists, approval/report
// links). Confirmed live: MPU BAY LINE alone has ~100 columns. Rather than
// a dedicated TS field per column, each row keeps a small CURATED set of
// fields actually needed for filtering/summary (ULTG, GI, Bay, status,
// merk/tipe) plus the full row verbatim in `raw` (keyed by its own header
// text) for the detail view's auto-generated, non-empty-only breakdown —
// see src/services/asset-scanning.ts.
export interface AssetMpuBayLineRow {
  ultg: string;
  dariGi: string;
  keGi: string;
  /** "1" / "2" / null — a bay without a line number suffix (single circuit). */
  line: string | null;
  bay: string;
  anomaliStatus: string;
  idBay: string | null;
  jarakKm: number | null;
  merk: string;
  tipe: string;
  serialNumber: string | null;
  tahunOperasi: number | null;
  remoteRelai: string | null;
  raw: Record<string, string>;
}

export interface AssetBpuBayLineRow {
  ultg: string;
  dariGi: string;
  keGi: string;
  line: string | null;
  bay: string;
  anomaliStatus: string;
  merk: string;
  tipe: string;
  serialNumber: string | null;
  tahunOperasi: number | null;
  remoteRelai: string | null;
  raw: Record<string, string>;
}

export interface AssetMpuBusproRow {
  ultg: string;
  gardu: string;
  /** "ADA" / "TIDAK ADA" — whether this GI even has bus protection. */
  adaTidak: string;
  merk: string | null;
  tipe: string | null;
  serialNumber: string | null;
  tahunOperasi: number | null;
  remoteRelai: string | null;
  fungsi: string | null;
  /** "Normal" / "Abnormal" — the sheet's own status column. */
  normalAbnormal: string | null;
  raw: Record<string, string>;
}

/** One row from the ANOMALI sheet's first (main) table — the sheet's own
 *  "KETERANGAN" header appears twice (once for the problem description,
 *  once trailing after STATUS), so this is read raw by column position
 *  rather than through the header-keyed reader, which would silently drop
 *  one of the two. */
export interface AssetAnomaliRow {
  no: number | null;
  ultg: string;
  bayGi: string;
  peralatan: string;
  merk: string | null;
  type: string | null;
  sn: string | null;
  anomali: string;
  keteranganAnomali: string | null;
  tindakLanjut: string | null;
  merkPengganti: string | null;
  typePengganti: string | null;
  snPengganti: string | null;
  target: string | null;
  realisasi: string | null;
  hasil: string | null;
  status: string | null;
  keteranganLanjutan: string | null;
}

/** The ANOMALI sheet's own SECOND, separate table further down (relay
 *  obsolescence replacement planning) — confirmed live to be a distinct
 *  block with its own header row, not part of the main anomaly list. */
export interface AssetRelayObsoleteRow {
  no: number | null;
  ultg: string;
  gi: string;
  bay: string;
  anomali: string;
  tipeEksisting: string | null;
  merk: string | null;
  tipePengganti: string | null;
}

export interface AssetScanningSnapshot {
  mpuBayLine: AssetMpuBayLineRow[];
  bpuBayLine: AssetBpuBayLineRow[];
  mpuBuspro: AssetMpuBusproRow[];
  anomali: AssetAnomaliRow[];
  relayObsolete: AssetRelayObsoleteRow[];
}

export interface AssetScanningResult {
  data: AssetScanningSnapshot | null;
  error: string | null;
}

// --- Presentasi (cross-module slide builder) --------------------------
//
// One generic shape covers every slide regardless of which module it came
// from (Kinerja UPT, Gangguan, ABO, the AI assistant, ...) — a slide is
// just a title + a short list of facts, optionally a small table and a
// handful of stat tiles. This keeps the deck viewer (one renderer) and the
// PPTX export (one mapping function) from needing a case per source module.

/** A single-series chart attached to a slide. "pareto" is the one special
 *  case: `data` is sorted descending by value and `cumulativePercent` runs
 *  alongside it (same length, same order) for the classic bar+cumulative-%
 *  line combo — built by src/lib/presentation-chart-compute.ts so both the
 *  server-side materi builders AND the AI route (whose own "pareto" slides
 *  go through the same helper) produce it identically. */
export interface PresentationChartSpec {
  id: string;
  type: "bar" | "pie" | "pareto";
  title?: string;
  data: { name: string; value: number }[];
  /** "pareto" only — running cumulative percentage (0-100), same order/length as `data`. */
  cumulativePercent?: number[];
}

export interface PresentationSlide {
  id: string;
  title: string;
  subtitle?: string;
  /** Short, presentation-ready points — never a raw data dump. */
  bullets: string[];
  stats?: { value: string; label: string }[];
  table?: { headers: string[]; rows: string[][] };
  /** Every chart this slide COULD show — a module like Gangguan computes
   *  more than one relevant angle (pareto penyebab, pie kategori), and the
   *  per-slide editor lets the user turn each on/off without regenerating
   *  anything else. `activeChartIds` is what's actually rendered right now;
   *  it starts pre-populated with whichever option is most informative for
   *  that module, per the user's own "dibuat default... informatif" request
   *  — a slide is never a plain bullet list by default when real numeric
   *  breakdown data exists for it. */
  chartOptions?: PresentationChartSpec[];
  activeChartIds?: string[];
  /** e.g. "Sumber: Kinerja UPT — periode Agustus 2026". Null/undefined when
   *  the slide is pure AI analysis with nothing from a tool to cite. */
  sourceNote?: string | null;
  /** True when this slide's content is AI-authored analysis/recommendation
   *  rather than a direct readout of dashboard data — rendered with a
   *  distinct badge so a viewer never mistakes a suggestion for an official
   *  record, per the user's own "AI digunakan ketika data tidak sepenuhnya
   *  tersedia" framing. */
  aiGenerated?: boolean;
}

/** One selectable item in the "Materi Presentasi" picker. "data" materi
 *  already have their slide(s) precomputed from real service data (checking
 *  it just adds those slides to the deck) — "ai-prompt" materi have none:
 *  the data for them (e.g. "kendala & usulan") isn't something any module
 *  tracks directly, so picking it only offers a ready-made instruction the
 *  user can hand to the AI Assistant box below. */
export interface PresentationMateriOption {
  id: string;
  label: string;
  description: string;
  group: string;
  kind: "data" | "ai-prompt";
  slides: PresentationSlide[];
  suggestedPrompt?: string;
}

export interface PresentationMateriCatalog {
  options: PresentationMateriOption[];
  error: string | null;
}

/** A presentation the user explicitly saved from the Presentasi builder —
 *  persisted in Redis (src/services/saved-presentations.ts), not derived
 *  from any spreadsheet. `id` is stable across edits so re-saving the same
 *  presentation updates it in place instead of creating a duplicate. */
export interface SavedPresentation {
  id: string;
  name: string;
  slides: PresentationSlide[];
  createdAt: string;
  updatedAt: string;
}

/** The list view's own shape — full `slides` left out on purpose (a saved
 *  deck's slides can carry a fair amount of chart data; the "Presentasi
 *  Tersimpan" browser only ever needs the name/count/date to render each
 *  row, the full record is fetched only when one is actually opened). */
export interface SavedPresentationSummary {
  id: string;
  name: string;
  slideCount: number;
  createdAt: string;
  updatedAt: string;
}

// SUTT tower register (DATA SUTT UPT PKY) — feeds the Gangguan "Cari Titik
// Gangguan" fault locator (src/services/sutt-asset.ts,
// src/lib/sutt-fault-locator.ts). One SuttTower per physical tower; towers
// are grouped into a SuttRuas per the sheet's own NAMA_SECTION column, with
// `distanceKm` self-computed (cumulative SPAN (M) in natural tower order)
// rather than trusting the sheet's own TOTAL SPAN (KM) column, which is
// confirmed broken for at least one ruas — see data-sources.ts's own
// comment on `suttAsset` for the full live-audit trail.
export interface SuttTower {
  towerNo: string; // NO TOWER as text — can be "001A", "185.7", etc., never assumed purely numeric
  penghantar: string; // NAMA_PENGHANTAR, e.g. "BAGENDANG - KUALA PAMBUANG #001"
  gi: string; // this row's own GARDU_INDUK — the nearest/owning GI, not always the ruas's origin end
  /** ID_FUNCTLOC — same functional-location code format UIP3B Kalimantan's
   *  own SIGAP tool uses for its "funcLoc" field (confirmed live, both
   *  sides format it "TRS-####-###.###-T####"), so this is a reliable join
   *  key to look up SIGAP's own "bayLine" shorthand for this tower — see
   *  src/services/sigap.ts. Blank when the sheet's own row didn't have one. */
  funcLoc: string;
  distanceKm: number; // self-computed cumulative distance from the ruas's origin (lowest-sequence tower)
  lat: number | null;
  lon: number | null;
  tegangan: string;
  jenisTower: string; // JENIS TOWER — Suspension/Tension/...
  tipeTower: string; // TIPETOWER
  tahunOperasi: string;
  vegetasiLokasi: string;
  historyGangguan: string;
  historyGangguanPetir: string;
  /** UNBALANCE — descriptive text, not a flag (confirmed live values like
   *  "EKSTERNAL (LINE 2)"), populated on ~11% of rows. No "urutan fasa"
   *  (phase sequence) column exists anywhere in DATA SUTT UPT PKY —
   *  confirmed live by scanning every header for "fasa"/"phase"/"urutan",
   *  none found, so that field simply isn't tracked in this sheet. */
  unbalance: string;
  unbalanceRealisasi: string; // REALISASI UNBALANCE — date text, blank if unbalance itself is blank
  /** Non-blank in any of these 3 means the sheet's own team has flagged this
   *  tower as "tower kritis" — surfaced as a standout warning in results,
   *  not just extra trivia, since it directly corroborates a fault there. */
  towerKritisPenanganan: string;
  towerKritisMitigasi: string;
  towerKritisTglEksekusi: string;
}

export interface SuttRuas {
  section: string; // NAMA_SECTION — the ruas identity, as the sheet (and the user) names it
  unit: string; // ULTG
  originGi: string; // GARDU_INDUK of the first tower in natural sequence — km 0
  originLabel: string; // short display label for the origin end (GI name, prefix stripped)
  farEndLabel: string; // best-effort label for the opposite end — a later distinct GARDU_INDUK when the data has one, else parsed from the NAMA_SECTION string itself
  lengthKm: number; // last tower's distanceKm
  towers: SuttTower[]; // sorted ascending by distanceKm
}

/** One past gangguan event attributed to a specific tower, sourced from
 *  "REKAP GANGGUAN UPT PALANGKARAYA" (the same sheet the main Gangguan
 *  dashboard reads — src/services/disturbances.ts) rather than SIGAP, per
 *  the user's own request: this is the UPT's own verified field-finding
 *  record, not a derived/ambiguous external metric. See
 *  src/services/gangguan-history.ts for how a tower gets matched to an
 *  event (TEMUAN LAPANGAN text parsed for tower number mentions, cross-
 *  checked against GARDU INDUK). */
export interface GangguanHistoryEntry {
  year: string;
  tgl: string;
  penyebab: string; // PENYEBAB, e.g. "PETIR", "HEWAN", "TEGAKAN" — "" if blank
  /** NAMA BAY GANGGUAN of the source row, e.g. "SKS - KASONGAN 1" — a GI
   *  pair naming the LINE the trip was on. Carried so consumers can
   *  resolve the physical ruas precisely (lineGiPairKey against the ruas's
   *  two endpoint GIs) instead of guessing from (GI, tower number) alone,
   *  which mis-attributes a tower to another line sharing the same hub GI
   *  and the same tower numbering. "" if the row had none. */
  bay: string;
}

/** One row from DATA GARDU INDUK — the GI's own substation-yard
 *  coordinate (not inferred from a tower), used for accurate GI placement
 *  on the network map and as the authoritative list of which GI names
 *  genuinely belong to UPT Palangkaraya (see src/config/data-sources.ts's
 *  own comment on the suttAsset entry). */
export interface GiRecord {
  name: string; // normalized, no "GI ### KV " prefix
  unit: string; // ULTG
  lat: number;
  lon: number;
}

export interface SuttSnapshot {
  ruasList: SuttRuas[];
  giRegistry: GiRecord[];
  /** Names of DATA GARDU INDUK rows that had a GI name but were missing
   *  unit/coordinates, so buildGiRegistry silently dropped them — surfaced
   *  so the drop isn't invisible (see data-health.ts's own check). */
  giRegistryDropped: string[];
  error: string | null;
}

// Jadwal Rapat Rutin (feature #3) — confirmed live against the real sheet
// ("AGENDA CEKPOIN RUTIN UPT") this is a recurring CHECKPOINT AGENDA
// template, not a dated meeting log: no date column at all, `jadwal` holds
// a recurring cadence ("Jumat", "Tentative", "M2 bulan berjalan"). The
// sheet stacks 7 named blocks (mingguan/bulanan x ULTG/Kantor Induk/UPT/
// Eksternal/Pusat), each with its own repeated header row — this shape
// replaces an earlier, wrong guess (a flat dated list with ROM
// links/hasil pembahasan) made before the real sheet was available.
export interface MeetingAgendaItem {
  /** Null for a sub-item continuation row (e.g. "- Cleansing data aset
   *  EAM" nested under a numbered agenda item, no number of its own). */
  no: number | null;
  agenda: string;
  /** Recurring cadence as written in the sheet — "Jumat", "Tentative",
   *  "M2 bulan berjalan" (2nd week of the current month), "M1 bulan
   *  selanjutnya" (1st week of next month), etc. Never a specific date. */
  jadwal: string | null;
  metode: string | null;
  /** Free-text status — "on going", "not started", or blank. Shown
   *  as-is, not mapped to a fixed enum (the sheet doesn't define one). */
  keterangan: string | null;
  pic: string | null;
}

export interface MeetingAgendaBlock {
  /** e.g. "CHECK POINT MINGGUAN UPT DENGAN ULTG". */
  title: string;
  items: MeetingAgendaItem[];
}

export interface MeetingScheduleData {
  blocks: MeetingAgendaBlock[];
  error: string | null;
}
