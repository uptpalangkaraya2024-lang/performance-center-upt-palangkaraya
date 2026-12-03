// Monthly "Evaluasi Gangguan" report as an editable .pptx, laid out after
// UPT Palangkaraya's own monthly template (cover, hari gangguan + kalender,
// rekap reclose, rekap trip, evaluasi fault locator, pareto trafo YoY,
// penutup) and filled from the same data the Presentasi Gangguan page shows.
// Client-only: pptxgenjs is imported lazily inside buildDisturbanceReport()
// and the images under /public/report are fetched by the browser.
import type PptxGenJS from "pptxgenjs";

import type { DisturbanceBayEventRecord, DisturbanceCategoryResult, DisturbanceMonthlyYearPoint } from "@/types";
import {
  MONTH_ID,
  buildCumulativeByYear,
  rankFaultLocators,
  sumMonthlyByYear,
  type CalendarSummary,
  type CombinedCalendarDay,
  type DisturbanceResumeEvent,
} from "@/lib/disturbance-presentation-compute";
import { buildYoyCompareRows } from "@/lib/disturbance-yoy-compare";

export interface DisturbanceReportInput {
  year: string;
  monthIndex0: number;
  calendarDays: CombinedCalendarDay[];
  summary: CalendarSummary;
  /** Counts listed under the hari-gangguan summary, in display order. */
  counts: { label: string; value: number }[];
  events: DisturbanceResumeEvent[];
  transmisi: DisturbanceCategoryResult;
  trafoHv: DisturbanceCategoryResult;
  trafoLv: DisturbanceCategoryResult;
}

interface ParetoConfig {
  subject: string;
  /** One wide chart on top, table below and notes on the left (the
   *  template's "Transmisi (AR + Trip)" slide) instead of two stacked charts. */
  single?: boolean;
  charts: { title: string; data: DisturbanceMonthlyYearPoint[] }[];
  events: DisturbanceBayEventRecord[];
  note: (year: string, countWhere: (pred: (e: DisturbanceBayEventRecord) => boolean) => number) => string;
}

const FONT = "Calibri";
const TEAL = "0E7C86";
const TEAL_BRIGHT = "29B0C3";
const GREEN_HEAD = "70AD47";
const RED_HEAD = "C00000";

const IMG = {
  coverBg: "/report/cover-bg.jpg",
  contentBg: "/report/content-bg.png",
  danantara: "/report/logo-danantara.png",
  pln: "/report/logo-pln.png",
  upt: "/report/logo-upt.png",
  plnMobile: "/report/logo-pln-mobile.png",
};

export function disturbanceReportFileName(year: string, monthIndex0: number): string {
  return `01. EVALUASI GANGGUAN ${MONTH_ID[monthIndex0].toUpperCase()} ${year} UPT PALANGKARAYA`;
}

function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

/** "TOWER SUTT 150 KV KSNGN-PLSKS #167, SPAN ... #329-#330" -> "167, 329-330". */
function towerNumbers(raw: string | null): string {
  if (!raw) return "-";
  const parts = raw
    .split(",")
    .map((p) => [...p.matchAll(/#0*(\d+)/g)].map((m) => m[1]).join("-"))
    .filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : raw.trim();
}

function shortLocation(raw: string): string {
  return raw
    .split(/\s*,\s*/)
    .map((p) =>
      p
        .replace(/^TOWER\s+(SUTT\s*\d+\s*KV\s*)?/i, "Tower ")
        .replace(/^SPAN\s+(SUTT\s*\d+\s*KV\s*)?/i, "Span ")
        .replace(/\s+-\s+/g, "-"),
    )
    .join(", ");
}

function gapLabel(d: number): string {
  if (d === 0) return "tepat";
  return `selisih ${Number.isInteger(d) ? d : d.toFixed(1).replace(".", ",")}`;
}

function kondisiOf(e: DisturbanceResumeEvent): string {
  const what = e.category === "Transmisi" ? "Ggn T/L" : e.category === "Trafo HV" ? "Ggn Trafo 150 kV" : "Ggn Trafo 20 kV";
  const kind = e.kind === "AR Sukses" ? "Reclose" : e.kind;
  return `${what} (${kind})`;
}

function chunk<T>(list: T[], size: number): T[][] {
  if (list.length === 0) return [[]];
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

type Slide = PptxGenJS.Slide;
type Cell = PptxGenJS.TableCell;

const DETAIL_URL = "https://performance-center-upt-palangkaraya.vercel.app/dashboard/disturbances";

function addContentChrome(s: Slide, title: string) {
  s.background = { path: IMG.contentBg };
  s.addImage({ path: IMG.danantara, x: 0.35, y: 0.28, w: 1.6, h: 0.4 });
  s.addImage({ path: IMG.upt, x: 9.95, y: 0.16, w: 0.95, h: 0.65 });
  s.addImage({ path: IMG.pln, x: 11.2, y: 0.24, w: 1.6, h: 0.57 });
  s.addImage({ path: IMG.plnMobile, x: 0.35, y: 6.78, w: 0.48, h: 0.5 });
  s.addText(title, { x: 1.0, y: 0.82, w: 11.4, h: 0.5, fontFace: FONT, fontSize: 24, color: TEAL });
  // Clickable link back to the live gangguan dashboard for the full details.
  s.addText(
    [
      { text: "Detail lengkap di Performance Center:  ", options: { color: "5B6B7A" } },
      { text: DETAIL_URL.replace(/^https:\/\//, ""), options: { hyperlink: { url: DETAIL_URL }, color: "0563C1", underline: { style: "sng" } } },
    ],
    { x: 0.95, y: 6.9, w: 8.5, h: 0.3, fontFace: FONT, fontSize: 10, valign: "middle", margin: 0 },
  );
}


const THIN = { type: "solid" as const, pt: 0.5, color: "DCE6EA" };
const NO_BORDER = { type: "none" as const };
const CELL_MARGIN: [number, number, number, number] = [0.03, 0.08, 0.03, 0.08];

function headerCells(labels: string[], fill: string, fontSize = 11): Cell[] {
  return labels.map((text) => ({
    text,
    options: { bold: true, color: "FFFFFF", fill: { color: fill }, align: "center", valign: "middle", fontSize, border: NO_BORDER },
  }));
}

function bodyCell(text: string, extra: PptxGenJS.TableCellProps = {}): Cell {
  return {
    text,
    options: { fontSize: 11, color: "1F3B57", valign: "middle", fill: { color: "FFFFFF" }, border: THIN, align: "center", ...extra },
  };
}

function pptCell(e: DisturbanceResumeEvent, fill = "FFFFFF"): Cell {
  if (e.pptUrl) {
    return {
      text: [{ text: "link", options: { hyperlink: { url: e.pptUrl }, color: "0563C1", underline: { style: "sng" }, bold: true } }],
      options: { fontSize: 11, valign: "middle", align: "center", fill: { color: fill }, border: THIN },
    };
  }
  if (e.pptName) return bodyCell("Ada", { color: "1B8E4B", bold: true, fill: { color: fill } });
  return bodyCell("Belum", { color: "C62828", bold: true, fill: { color: fill } });
}

function nihilRow(colspan: number, text: string): Cell[] {
  return [bodyCell(text, { colspan, italic: true, color: "5B6B7A" })];
}

/** Small rounded chip, e.g. "13 kejadian" next to a card title. */
function chip(pptx: PptxGenJS, s: Slide, x: number, y: number, w: number, text: string, fill: string, color: string) {
  s.addShape(pptx.ShapeType.roundRect, { x, y, w, h: 0.3, fill: { color: fill }, line: { color: fill }, rectRadius: 0.15 });
  s.addText(text, { x, y, w, h: 0.3, fontFace: FONT, fontSize: 10, bold: true, color, align: "center", valign: "middle", margin: 0 });
}

function pptChips(pptx: PptxGenJS, s: Slide, events: DisturbanceResumeEvent[], right: number, y: number) {
  const done = events.filter((e) => e.pptUrl || e.pptName).length;
  const complete = done === events.length;
  chip(pptx, s, right - 1.75, y, 1.75, `PPT ${done}/${events.length} lengkap`, complete ? "E3F4EA" : "FDECEC", complete ? "1B8E4B" : "C62828");
  chip(pptx, s, right - 3.05, y, 1.2, `${events.length} kejadian`, "E6F4F6", TEAL);
}

// ---------------------------------------------------------------- slides

function coverSlide(pptx: PptxGenJS, monthUpper: string, year: string) {
  const s = pptx.addSlide();
  s.background = { path: IMG.coverBg };
  s.addText("EVALUASI GANGGUAN", { x: 0.32, y: 2.05, w: 6.8, h: 0.75, fontFace: FONT, fontSize: 40, color: "111111", margin: 0 });
  const line2 = `${monthUpper} ${year}`;
  s.addText(line2, { x: 0.32, y: 2.82, w: 6.8, h: 0.75, fontFace: FONT, fontSize: 40, color: "111111", margin: 0 });
  s.addImage({ path: IMG.upt, x: 0.4, y: 4.0, w: 1.6, h: 1.1 });
  s.addText("UIP3B Kalimantan\nUPT Palangkaraya", {
    x: 0.32,
    y: 5.25,
    w: 4,
    h: 0.6,
    fontFace: FONT,
    fontSize: 15,
    color: "1F4E79",
    margin: 0,
    valign: "top",
  });
}

function hariGangguanSlide(pptx: PptxGenJS, input: DisturbanceReportInput, monthLabel: string) {
  const s = pptx.addSlide();
  const monthUpper = monthLabel.toUpperCase();
  addContentChrome(s, "Monitoring & Evaluasi Hari Gangguan Transmisi dan Trafo");
  const { summary } = input;
  const pct = (v: number | null) => (v === null ? "-" : `${Math.round(v * 100)}%`);
  const periode = `Selama periode 1 ${monthLabel} — ${summary.daysInMonth} ${monthLabel} terdapat`;

  // ---- left card: hari nihil / hari gangguan + jumlah per jenis
  const L = { x: 0.6, y: 1.4, w: 5.95, h: 5.3 };
  card(pptx, s, L.x, L.y, L.w, L.h);
  cardTitle(pptx, s, `Ringkasan ${monthUpper} ${input.year}`, L.x, L.y, L.w);

  const stat = (y: number, label: string, value: number, accent: string, tint: string, text: string) => {
    s.addShape(pptx.ShapeType.roundRect, { x: L.x + 0.2, y, w: L.w - 0.4, h: 1.05, fill: { color: tint }, line: { color: tint }, rectRadius: 0.08 });
    s.addShape(pptx.ShapeType.rect, { x: L.x + 0.2, y, w: 0.07, h: 1.05, fill: { color: accent }, line: { color: accent } });
    s.addText(label, { x: L.x + 0.4, y: y + 0.08, w: 3.6, h: 0.35, fontFace: FONT, fontSize: 14, bold: true, color: INK, margin: 0, valign: "middle" });
    s.addText(text, { x: L.x + 0.4, y: y + 0.45, w: 3.85, h: 0.55, fontFace: FONT, fontSize: 10, color: MUTED, margin: 0, valign: "top" });
    s.addText(String(value), { x: L.x + L.w - 1.55, y: y + 0.05, w: 1.25, h: 0.95, fontFace: FONT, fontSize: 34, bold: true, color: accent, align: "center", valign: "middle", margin: 0 });
  };
  stat(
    L.y + 0.55,
    "Hari Nihil Gangguan",
    summary.daysWithoutDisturbance,
    "1A9AA8",
    "EEF7F8",
    `${periode} ${summary.daysWithoutDisturbance} hari (${pct(summary.percentWithoutDisturbance)}) tanpa ada gangguan transmisi dan trafo`,
  );
  stat(
    L.y + 1.7,
    "Hari dengan Gangguan",
    summary.daysWithDisturbance,
    "D4A100",
    "FFF8DC",
    `${periode} ${summary.daysWithDisturbance} hari (${pct(summary.percentWithDisturbance)}) dengan gangguan transmisi dan trafo`,
  );
  // proportion bar nihil vs gangguan
  const barY = L.y + 2.9;
  const barW = L.w - 0.4;
  const nihilShare = summary.daysInMonth > 0 ? summary.daysWithoutDisturbance / summary.daysInMonth : 0;
  s.addShape(pptx.ShapeType.roundRect, { x: L.x + 0.2, y: barY, w: barW, h: 0.16, fill: { color: "FFE066" }, line: { color: "FFE066" }, rectRadius: 0.08 });
  if (nihilShare > 0) {
    s.addShape(pptx.ShapeType.roundRect, { x: L.x + 0.2, y: barY, w: barW * nihilShare, h: 0.16, fill: { color: "1A9AA8" }, line: { color: "1A9AA8" }, rectRadius: 0.08 });
  }

  const listY = L.y + 3.25;
  input.counts.forEach((c, i) => {
    const y = listY + i * 0.47;
    s.addShape(pptx.ShapeType.roundRect, { x: L.x + 0.2, y, w: 0.62, h: 0.38, fill: { color: c.value > 0 ? TEAL : "E6EEF0" }, line: { color: c.value > 0 ? TEAL : "E6EEF0" }, rectRadius: 0.08 });
    s.addText(String(c.value).padStart(2, "0"), { x: L.x + 0.2, y, w: 0.62, h: 0.38, fontFace: FONT, fontSize: 14, bold: true, color: c.value > 0 ? "FFFFFF" : MUTED, align: "center", valign: "middle", margin: 0 });
    s.addText(`Kali ${c.label}`, { x: L.x + 0.95, y, w: L.w - 1.2, h: 0.38, fontFace: FONT, fontSize: 13.5, bold: true, color: INK, valign: "middle", margin: 0 });
  });

  // ---- right card: calendar (Sunday first, like the template)
  const R = { x: 6.8, y: 1.4, w: 5.95, h: 5.3 };
  card(pptx, s, R.x, R.y, R.w, R.h);
  cardTitle(pptx, s, `Kalender Gangguan ${monthUpper}`, R.x, R.y, R.w);
  const calX = R.x + 0.2;
  const calY = R.y + 0.55;
  const colW = (R.w - 0.4) / 7;
  const headH = 0.4;
  const first = new Date(Number(input.year), input.monthIndex0, 1).getDay();
  const weeks = Math.ceil((first + input.calendarDays.length) / 7);
  const rowH = Math.min(0.62, (R.h - 0.55 - headH - 0.65) / weeks);
  const isTrip = (d: CombinedCalendarDay) => d.byCategory.some((c) => c.byKind.some((k) => k.kind === "Trip" && k.count > 0));
  const rows: Cell[][] = [
    ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"].map((d, i) => ({
      text: d,
      options: { bold: true, color: "FFFFFF", fill: { color: i === 0 ? "C0504D" : "1A9AA8" }, align: "center", valign: "middle", fontSize: 12, border: NO_BORDER },
    })),
  ];
  const tripCircles: { col: number; row: number }[] = [];
  for (let w = 0; w < weeks; w++) {
    const row: Cell[] = [];
    for (let c = 0; c < 7; c++) {
      const idx = w * 7 + c - first;
      const day = input.calendarDays[idx];
      if (!day) {
        row.push({ text: "", options: { fill: { color: "F7FAFB" }, border: THIN } });
        continue;
      }
      if (isTrip(day)) tripCircles.push({ col: c, row: w });
      row.push({
        text: String(day.day),
        options: {
          fill: { color: day.total > 0 ? "FFE066" : "FFFFFF" },
          color: c === 0 && day.total === 0 ? "C62828" : INK,
          bold: day.total > 0,
          align: "center",
          valign: "middle",
          fontSize: 14,
          border: THIN,
        },
      });
    }
    rows.push(row);
  }
  s.addTable(rows, { x: calX, y: calY, w: colW * 7, colW: Array(7).fill(colW), rowH: [headH, ...Array(weeks).fill(rowH)], fontFace: FONT });
  for (const t of tripCircles) {
    const d = Math.min(0.44, rowH - 0.08);
    s.addShape(pptx.ShapeType.ellipse, {
      x: calX + t.col * colW + (colW - d) / 2,
      y: calY + headH + t.row * rowH + (rowH - d) / 2,
      w: d,
      h: d,
      line: { color: "E00000", width: 2 },
    });
  }
  const legendY = calY + headH + weeks * rowH + 0.22;
  s.addShape(pptx.ShapeType.roundRect, { x: calX, y: legendY + 0.06, w: 0.3, h: 0.26, fill: { color: "FFE066" }, line: { color: "D4A100" }, rectRadius: 0.05 });
  s.addText("Hari gangguan", { x: calX + 0.4, y: legendY, w: 1.8, h: 0.38, fontFace: FONT, fontSize: 11, bold: true, color: INK, margin: 0, valign: "middle" });
  s.addShape(pptx.ShapeType.ellipse, { x: calX + 2.2, y: legendY + 0.03, w: 0.32, h: 0.32, line: { color: "E00000", width: 2 } });
  s.addText("TRIP", { x: calX + 2.62, y: legendY, w: 1, h: 0.38, fontFace: FONT, fontSize: 11, bold: true, color: INK, margin: 0, valign: "middle" });
}

function recloseLikeSlides(pptx: PptxGenJS, title: string, events: DisturbanceResumeEvent[], nihilText: string) {
  const pages = chunk(events, 13);
  pages.forEach((page, p) => {
    const s = pptx.addSlide();
    addContentChrome(s, pages.length > 1 ? `${title} (${p + 1}/${pages.length})` : title);
    const rowH = 0.32;
    const rowsN = Math.max(1, page.length) + 1;
    const C = { x: 0.6, y: 1.4, w: 12.15, h: 0.62 + rowH * rowsN + 0.2 };
    card(pptx, s, C.x, C.y, C.w, C.h);
    cardTitle(pptx, s, "Daftar Gangguan Reclose", C.x, C.y, C.w, GREEN_HEAD);
    if (events.length > 0) pptChips(pptx, s, events, C.x + C.w - 0.2, C.y + 0.13);
    const header = headerCells(["No.", "Tanggal", "Jam", "ULTG", "Nama Bay", "Penyebab", "Kondisi", "PPT"], GREEN_HEAD);
    const body = page.length
      ? page.map((e, i) => {
          const fill = { color: i % 2 === 0 ? "FFFFFF" : "F2F8EF" };
          return [
            bodyCell(String(p * 13 + i + 1), { fill, color: MUTED }),
            bodyCell(formatDate(e.dateISO), { fill }),
            bodyCell(e.tripTime ?? "-", { fill, color: MUTED }),
            bodyCell(e.ultg, { fill, fontSize: 10 }),
            bodyCell(e.bay, { fill, fontSize: 10, bold: true }),
            bodyCell(e.cause, { fill }),
            bodyCell(kondisiOf(e), { fill, fontSize: 10 }),
            pptCell(e, fill.color),
          ];
        })
      : [nihilRow(8, nihilText)];
    s.addTable([header, ...body], {
      x: C.x + 0.2,
      y: C.y + 0.58,
      w: C.w - 0.4,
      colW: [0.55, 1.2, 0.75, 1.95, 2.95, 1.3, 2.1, 0.95],
      rowH,
      fontFace: FONT,
      margin: CELL_MARGIN,
    });
  });
}

function tripSlides(pptx: PptxGenJS, title: string, banner: string, events: DisturbanceResumeEvent[]) {
  const pages = chunk(events, 10);
  pages.forEach((page, p) => {
    const s = pptx.addSlide();
    addContentChrome(s, pages.length > 1 ? `${title} (${p + 1}/${pages.length})` : title);
    const rowH = 0.42;
    const rowsN = Math.max(1, page.length) + 1;
    const C = { x: 0.6, y: 1.4, w: 12.15, h: 0.62 + rowH * rowsN + 0.2 };
    card(pptx, s, C.x, C.y, C.w, C.h);
    cardTitle(pptx, s, banner, C.x, C.y, C.w, RED_HEAD);
    if (events.length > 0) pptChips(pptx, s, events, C.x + C.w - 0.2, C.y + 0.13);
    const header = headerCells(["No.", "Tanggal", "Jam", "ULTG", "Nama Bay", "Keterangan", "Kondisi", "PPT"], "C62828");
    const body = page.length
      ? page.map((e, i) => {
          const fill = { color: i % 2 === 0 ? "FFFFFF" : "FDF3F3" };
          return [
            bodyCell(String(p * 10 + i + 1), { fill, color: MUTED }),
            bodyCell(formatDate(e.dateISO), { fill }),
            bodyCell(e.tripTime ?? "-", { fill, color: MUTED }),
            bodyCell(e.ultg, { fill, fontSize: 10 }),
            bodyCell(e.bay, { fill, fontSize: 10, bold: true }),
            bodyCell([e.cause, e.indikasi].filter(Boolean).join(" — "), { fill, fontSize: 9.5, align: "left" }),
            bodyCell(kondisiOf(e), { fill, fontSize: 10 }),
            pptCell(e, fill.color),
          ];
        })
      : [nihilRow(8, "Nihil — tidak ada gangguan trip pada bulan ini")];
    s.addTable([header, ...body], {
      x: C.x + 0.2,
      y: C.y + 0.58,
      w: C.w - 0.4,
      colW: [0.5, 1.15, 0.7, 1.75, 2.45, 2.6, 1.85, 0.75],
      rowH,
      fontFace: FONT,
      margin: CELL_MARGIN,
    });
  });
}

/** Rough row height (in) of a fault-locator row, from its longest cell. */
function locatorRowHeight(e: DisturbanceResumeEvent): number {
  const temuan = [e.temuanLapangan ? shortLocation(e.temuanLapangan) : null, e.temuanDetail].filter(Boolean).join("\n");
  const temuanLines = (temuan || "-").split("\n").reduce((a, l) => a + Math.max(1, Math.ceil(l.length / 80)), 0);
  const bayLines = Math.ceil(e.bay.length / 22);
  const vaisalaLines = Math.ceil(towerNumbers(e.vaisala).length / 14) + 1;
  return Math.max(temuanLines, bayLines, vaisalaLines, 2) * 0.16 + 0.04;
}

function faultLocatorSlides(pptx: PptxGenJS, events: DisturbanceResumeEvent[], monthUpper: string, year: string) {
  const list = events.filter((e) => e.category === "Transmisi" && (e.vaisala || e.smde || e.tws || e.temuanLapangan));
  // Pages are filled by estimated height so long "temuan" text never runs
  // off the slide.
  const available = 6.65 - 1.4 - 0.58 - 0.45;
  const pages: DisturbanceResumeEvent[][] = [];
  let cur: DisturbanceResumeEvent[] = [];
  let used = 0;
  for (const e of list) {
    const h = locatorRowHeight(e);
    if (cur.length > 0 && used + h > available) {
      pages.push(cur);
      cur = [];
      used = 0;
    }
    cur.push(e);
    used += h;
  }
  pages.push(cur);
  let offset = 0;
  pages.forEach((page, p) => {
    const s = pptx.addSlide();
    const title = `EVALUASI FAULT LOCATOR ${monthUpper} ${year}`;
    addContentChrome(s, pages.length > 1 ? `${title} (${p + 1}/${pages.length})` : title);
    const C = { x: 0.6, y: 1.4, w: 12.15, h: 6.7 - 1.4 };
    card(pptx, s, C.x, C.y, C.w, C.h);
    cardTitle(pptx, s, "SMDE / TWS / Vaisala vs Temuan Lapangan", C.x, C.y, C.w);
    // legend in the card header
    s.addShape(pptx.ShapeType.roundRect, { x: C.x + C.w - 5.6, y: C.y + 0.16, w: 0.3, h: 0.22, fill: { color: "C6EFCE" }, line: { color: "1B8E4B" }, rectRadius: 0.04 });
    s.addText("Metode paling mendekati temuan lapangan (selisih dalam jumlah tower)", {
      x: C.x + C.w - 5.2,
      y: C.y + 0.1,
      w: 5.0,
      h: 0.34,
      fontFace: FONT,
      fontSize: 10,
      color: MUTED,
      valign: "middle",
      margin: 0,
    });
    const header = headerCells(
      ["No.", "Tanggal Gangguan", "Nama Bay", "Fasa", "SMDE (Tower)", "TWS (Tower)", "VAISALA (Tower)", "Temuan Lapangan"],
      "1A9AA8",
      10.5,
    );
    const start = offset;
    offset += page.length;
    const body = page.length
      ? page.map((e, i) => {
          const fill = { color: i % 2 === 0 ? "FFFFFF" : "F3F8F9" };
          const rank = rankFaultLocators(e);
          const loc = (label: string, raw: string | null): Cell => {
            const m = rank.find((r) => r.label === label);
            const text = towerNumbers(raw);
            const gap = m && m.distance !== null ? `\n(${gapLabel(m.distance)})` : "";
            return bodyCell(text + gap, {
              fontSize: 10,
              fill,
              ...(m?.closest ? { fill: { color: "C6EFCE" }, color: "0B6B33", bold: true } : {}),
            });
          };
          const temuan = [e.temuanLapangan ? shortLocation(e.temuanLapangan) : null, e.temuanDetail].filter(Boolean).join("\n");
          return [
            bodyCell(String(start + i + 1), { fill, color: MUTED }),
            bodyCell(formatDate(e.dateISO), { fontSize: 10, fill }),
            bodyCell(e.bay, { fontSize: 10, fill, bold: true }),
            bodyCell(e.phase ?? "-", { fontSize: 10, fill }),
            loc("SMDE/DE", e.smde),
            loc("TWS", e.tws),
            loc("Vaisala", e.vaisala),
            bodyCell(temuan || "Belum ada temuan", { fontSize: 9, align: "left", fill }),
          ];
        })
      : [nihilRow(8, "Belum ada data fault locator / temuan lapangan transmisi bulan ini")];
    s.addTable([header, ...body], {
      x: C.x + 0.2,
      y: C.y + 0.58,
      w: C.w - 0.4,
      colW: [0.45, 1.0, 1.95, 0.6, 1.1, 1.1, 1.3, 4.25],
      fontFace: FONT,
      margin: CELL_MARGIN,
    });
  });
}


const CARD_LINE = "D3E4E8";
const INK = "1F3B57";
const MUTED = "5B6B7A";
const PREV_COLOR = "7C93B8";
const CUR_COLOR = "F28C28";
const UP_COLOR = "C62828";
const DOWN_COLOR = "1B8E4B";

function card(pptx: PptxGenJS, s: Slide, x: number, y: number, w: number, h: number) {
  s.addShape(pptx.ShapeType.roundRect, {
    x,
    y,
    w,
    h,
    fill: { color: "FFFFFF" },
    line: { color: CARD_LINE, width: 0.75 },
    rectRadius: 0.12,
    shadow: { type: "outer", blur: 6, offset: 2, angle: 90, color: "1F3B57", opacity: 0.12 },
  });
}

function cardTitle(pptx: PptxGenJS, s: Slide, text: string, x: number, y: number, w: number, accent = TEAL_BRIGHT) {
  s.addShape(pptx.ShapeType.rect, { x: x + 0.2, y: y + 0.14, w: 0.06, h: 0.26, fill: { color: accent }, line: { color: accent } });
  s.addText(text, { x: x + 0.32, y: y + 0.08, w: w - 0.5, h: 0.38, fontFace: FONT, fontSize: 13, bold: true, color: INK, valign: "middle", margin: 0 });
}

/** "▼ 10%" green when fewer disturbances, "▲ 26%" red when more. */
function changeLabel(prev: number, cur: number): { text: string; color: string } {
  if (prev === cur) return { text: "= tetap", color: MUTED };
  if (prev === 0) return { text: "▲ baru", color: UP_COLOR };
  const pct = Math.round(Math.abs((cur - prev) / prev) * 100);
  return cur > prev ? { text: `▲ ${pct}%`, color: UP_COLOR } : { text: `▼ ${pct}%`, color: DOWN_COLOR };
}

/** Straight line between two points as a PowerPoint line shape. */
function segment(pptx: PptxGenJS, s: Slide, x1: number, y1: number, x2: number, y2: number, color: string, width: number) {
  s.addShape(pptx.ShapeType.line, {
    x: Math.min(x1, x2),
    y: Math.min(y1, y2),
    w: Math.abs(x2 - x1),
    h: Math.abs(y2 - y1),
    flipV: (y2 < y1) !== (x2 < x1),
    line: { color, width },
  });
}

const PREV_LABEL = "5A6F94";
const CUR_LABEL = "C96A12";

/**
 * Cumulative line chart built from shapes (crisp in PowerPoint and Google
 * Slides). Per month the higher series is labelled above its dot and the
 * lower one below, so close values never overprint each other.
 */
function vectorLineChart(
  pptx: PptxGenJS,
  s: Slide,
  box: { x: number; y: number; w: number; h: number },
  labels: string[],
  series: { yr: string; values: number[] }[],
  unit: number,
) {
  const colors = [PREV_COLOR, CUR_COLOR];
  const labelColors = [PREV_LABEL, CUR_LABEL];
  const rawMax = Math.max(1, ...series.flatMap((sr) => sr.values));
  const yMax = Math.ceil((rawMax * 1.12) / unit) * unit;
  const px = box.x + 0.5;
  const pw = box.w - 0.65;
  const py = box.y + 0.12;
  // Room under the zero line so labels placed below a dot near 0 still fit.
  const under = 0.27;
  const ph = box.h - 0.12 - 0.26 - 0.3 - under;
  const n = Math.max(1, labels.length);
  const xAt = (i: number) => px + ((i + 0.5) * pw) / n;
  const yAt = (v: number) => py + ph - (v / yMax) * ph;
  const fs = 9;

  for (let v = 0; v <= yMax + 1e-9; v += unit) {
    const gy = yAt(v);
    segment(pptx, s, px, gy, px + pw, gy, v === 0 ? "C9D6DC" : "EDF2F4", v === 0 ? 1 : 0.75);
    s.addText(String(v), { x: box.x, y: gy - 0.1, w: 0.42, h: 0.2, fontFace: FONT, fontSize: fs, color: MUTED, align: "right", valign: "middle", margin: 0 });
  }
  labels.forEach((l, i) =>
    s.addText(l, { x: xAt(i) - 0.3, y: py + ph + under + 0.02, w: 0.6, h: 0.22, fontFace: FONT, fontSize: fs, color: MUTED, align: "center", valign: "middle", margin: 0 }),
  );

  series.forEach((sr, si) => {
    for (let i = 1; i < sr.values.length; i++) {
      segment(pptx, s, xAt(i - 1), yAt(sr.values[i - 1]), xAt(i), yAt(sr.values[i]), colors[si], 2.5);
    }
  });
  const dot = 0.1;
  series.forEach((sr, si) =>
    sr.values.forEach((v, i) =>
      s.addShape(pptx.ShapeType.ellipse, {
        x: xAt(i) - dot / 2,
        y: yAt(v) - dot / 2,
        w: dot,
        h: dot,
        fill: { color: colors[si] },
        line: { color: "FFFFFF", width: 0.75 },
      }),
    ),
  );

  // Data labels: the higher value (or the current year on a tie) goes above.
  const lw = 0.5;
  const lh = 0.18;
  for (let i = 0; i < n; i++) {
    const a = series[0]?.values[i] ?? 0;
    const b = series[1]?.values[i] ?? 0;
    const upper = b >= a ? 1 : 0;
    const lower = 1 - upper;
    const pos: number[] = [];
    const vu = series[upper]?.values[i] ?? 0;
    const vl = series[lower]?.values[i] ?? 0;
    pos[upper] = yAt(vu) - 0.08 - lh;
    pos[lower] = yAt(vl) + 0.08;
    if (pos[lower] + lh > py + ph + under) {
      // No room under the lower dot (close to the axis): stack both labels above.
      pos[lower] = yAt(vl) - 0.08 - lh;
      pos[upper] = Math.min(pos[upper], pos[lower] - lh);
    }
    series.forEach((sr, si) => {
      const v = sr.values[i];
      if (v === undefined) return;
      const ly = pos[si];
      s.addText(String(v), {
        x: xAt(i) - lw / 2,
        y: ly,
        w: lw,
        h: lh,
        fontFace: FONT,
        fontSize: 8.5,
        bold: true,
        color: labelColors[si],
        align: "center",
        valign: "middle",
        margin: 0,
      });
    });
  }

  // Legend
  const ly = box.y + box.h - 0.22;
  const itemW = 0.85;
  const lx0 = box.x + box.w / 2 - (itemW * series.length) / 2;
  series.forEach((sr, si) => {
    const lx = lx0 + si * itemW;
    segment(pptx, s, lx, ly + 0.1, lx + 0.3, ly + 0.1, colors[si], 2.5);
    s.addShape(pptx.ShapeType.ellipse, { x: lx + 0.1, y: ly + 0.05, w: dot, h: dot, fill: { color: colors[si] }, line: { color: "FFFFFF", width: 0.75 } });
    s.addText(sr.yr, { x: lx + 0.36, y: ly, w: itemW - 0.4, h: 0.2, fontFace: FONT, fontSize: fs, color: MUTED, valign: "middle", margin: 0 });
  });
}

function paretoSlide(pptx: PptxGenJS, input: DisturbanceReportInput, monthLabel: string, cfg: ParetoConfig) {
  const s = pptx.addSlide();
  const year = input.year;
  const prev = String(Number(year) - 1);
  const monthShort = monthLabel.slice(0, 3);
  addContentChrome(s, `PARETO GANGGUAN ${cfg.subject.toUpperCase()} ${prev} & ${year}`);
  const months = input.monthIndex0 + 1;
  const single = cfg.single === true;

  const chart = (title: string, data: DisturbanceMonthlyYearPoint[], x: number, y: number, w: number, h: number) => {
    const points = buildCumulativeByYear(data, [prev, year]).slice(0, months);
    const labels = points.map((p) => String(p.month));
    const max = Math.max(1, ...points.flatMap((p) => [Number(p[prev] ?? 0), Number(p[year] ?? 0)]));
    const rough = max / 5;
    const pow = 10 ** Math.floor(Math.log10(rough));
    const m = rough / pow;
    const unit = Math.max(1, (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * pow);
    card(pptx, s, x, y, w, h);
    cardTitle(pptx, s, title, x, y, w);
    const last = (yr: string) => Number(points[points.length - 1]?.[yr] ?? 0);
    s.addText(
      [
        { text: `${prev}: `, options: { color: MUTED } },
        { text: String(last(prev)), options: { bold: true, color: PREV_COLOR } },
        { text: `    ${year}: `, options: { color: MUTED } },
        { text: String(last(year)), options: { bold: true, color: CUR_COLOR } },
      ],
      { x: x + w - 2.6, y: y + 0.1, w: 2.4, h: 0.34, fontFace: FONT, fontSize: 11, align: "right", valign: "middle", margin: 0 },
    );
    // Drawn from plain lines/dots/text instead of a native chart: Google
    // Slides turns imported PowerPoint charts into a low-resolution picture.
    const series = [prev, year].map((yr) => ({ yr, values: points.map((p) => Number(p[yr] ?? 0)) }));
    vectorLineChart(pptx, s, { x: x + 0.1, y: y + 0.48, w: w - 0.2, h: h - 0.55 }, labels, series, unit);
  };

  // ---- charts
  if (single) {
    chart(cfg.charts[0].title, cfg.charts[0].data, 0.6, 1.4, 12.15, 2.85);
  } else {
    cfg.charts.forEach((c, i) => chart(c.title, c.data, 0.6, i === 0 ? 1.4 : 4.1, 7.55, i === 0 ? 2.55 : 2.6));
  }

  // ---- comparison table
  const counted = cfg.events.filter((e) => Number(e.dateISO.slice(5, 7)) <= months);
  const rows = buildYoyCompareRows(
    counted.map((e) => ({ category: e.cause, year: e.year, dateISO: e.dateISO })),
    year,
    prev,
    months,
  );
  const maxRows = single ? 5 : 8;
  const shown = rows.slice(0, rows.length > maxRows ? maxRows - 1 : maxRows);
  const rest = rows.slice(shown.length);
  if (rest.length > 0) {
    shown.push({
      category: `Lainnya (${rest.length})`,
      previous: rest.reduce((a, r) => a + r.previous, 0),
      current: rest.reduce((a, r) => a + r.current, 0),
      pctChange: 0,
    });
  }
  const totalPrev = rows.reduce((a, r) => a + r.previous, 0);
  const totalCur = rows.reduce((a, r) => a + r.current, 0);

  // Content stops at y = 6.7 so the PLN Mobile badge (bottom-left) stays clear.
  const BOTTOM = 6.7;
  const rowH = single ? 0.235 : 0.29;
  const tableRows = Math.max(1, shown.length) + 2;
  const tbl = single
    ? { x: 4.75, y: 4.4, w: 8.0, h: BOTTOM - 4.4 }
    : { x: 8.4, y: 1.4, w: 4.35, h: 0.52 + rowH * tableRows + 0.2 };
  card(pptx, s, tbl.x, tbl.y, tbl.w, tbl.h);
  cardTitle(pptx, s, `Per Penyebab (s.d. ${monthShort})`, tbl.x, tbl.y, tbl.w);
  const cellBorder = { type: "solid" as const, pt: 0.5, color: "E3ECEF" };
  const noBorder = { type: "none" as const };
  const fs = single ? 10 : 10;
  const head: Cell[] = ["Penyebab", prev, year, "Perubahan"].map((text, i) => ({
    text,
    options: {
      bold: true,
      color: "FFFFFF",
      fill: { color: "1A9AA8" },
      align: i === 0 ? "left" : "center",
      valign: "middle",
      fontSize: fs,
      border: noBorder,
    },
  }));
  const body: Cell[][] = shown.length
    ? shown.map((r, i) => {
        const c = changeLabel(r.previous, r.current);
        const fill = { color: i % 2 === 0 ? "FFFFFF" : "F3F8F9" };
        return [
          { text: r.category, options: { fontSize: fs, color: INK, fill, valign: "middle", border: cellBorder } },
          { text: String(r.previous), options: { fontSize: fs, color: MUTED, align: "center", fill, valign: "middle", border: cellBorder } },
          { text: String(r.current), options: { fontSize: fs, color: INK, bold: true, align: "center", fill, valign: "middle", border: cellBorder } },
          { text: c.text, options: { fontSize: fs, color: c.color, bold: true, align: "center", fill, valign: "middle", border: cellBorder } },
        ];
      })
    : [
        [
          {
            text: `Tidak ada gangguan ${cfg.subject.toLowerCase()}`,
            options: { colspan: 4, italic: true, align: "center", fontSize: fs, color: MUTED, border: cellBorder },
          },
        ],
      ];
  const tc = changeLabel(totalPrev, totalCur);
  const totalRow: Cell[] = [
    { text: "TOTAL", options: { bold: true, fontSize: fs, color: INK, fill: { color: "DDF1F3" }, valign: "middle", border: noBorder } },
    { text: String(totalPrev), options: { bold: true, fontSize: fs, color: INK, align: "center", fill: { color: "DDF1F3" }, valign: "middle", border: noBorder } },
    { text: String(totalCur), options: { bold: true, fontSize: fs, color: INK, align: "center", fill: { color: "DDF1F3" }, valign: "middle", border: noBorder } },
    { text: tc.text, options: { bold: true, fontSize: fs, color: tc.color, align: "center", fill: { color: "DDF1F3" }, valign: "middle", border: noBorder } },
  ];
  const innerW = tbl.w - 0.4;
  s.addTable([head, ...body, totalRow], {
    x: tbl.x + 0.2,
    y: tbl.y + 0.52,
    w: innerW,
    colW: [innerW * 0.44, innerW * 0.15, innerW * 0.15, innerW * 0.26],
    rowH,
    fontFace: FONT,
    margin: [0.02, 0.08, 0.02, 0.1],
  });

  // ---- summary: three tiles + one sentence per year
  const sum = single
    ? { x: 0.6, y: 4.4, w: 3.95, h: BOTTOM - 4.4 }
    : { x: 8.4, y: tbl.y + tbl.h + 0.15, w: 4.35, h: BOTTOM - (tbl.y + tbl.h + 0.15) };
  card(pptx, s, sum.x, sum.y, sum.w, sum.h);
  const tileY = sum.y + 0.15;
  const tileW = (sum.w - 0.5) / 3;
  const tile = (i: number, label: string, value: string, color: string) => {
    const tx = sum.x + 0.15 + i * (tileW + 0.1);
    s.addShape(pptx.ShapeType.roundRect, { x: tx, y: tileY, w: tileW, h: 0.78, fill: { color: "F3F8F9" }, line: { color: "F3F8F9" }, rectRadius: 0.08 });
    s.addText(
      [
        { text: value, options: { fontSize: 20, bold: true, color, breakLine: true } },
        { text: label, options: { fontSize: 8.5, color: MUTED } },
      ],
      { x: tx, y: tileY, w: tileW, h: 0.78, fontFace: FONT, align: "center", valign: "middle", margin: 0 },
    );
  };
  tile(0, `s.d. ${monthShort} ${prev}`, String(totalPrev), PREV_COLOR);
  tile(1, `s.d. ${monthShort} ${year}`, String(totalCur), CUR_COLOR);
  const diff = totalCur - totalPrev;
  tile(2, "Perubahan", diff === 0 ? "0" : `${diff > 0 ? "+" : ""}${diff}`, tc.color);

  const note = (yr: string) =>
    cfg.note(yr, (pred) => cfg.events.filter((e) => e.year === yr && Number(e.dateISO.slice(5, 7)) <= months && pred(e)).length);
  s.addText(
    [
      { text: `${prev}: `, options: { bold: true, color: PREV_COLOR } },
      { text: note(prev), options: { color: INK, breakLine: true } },
      { text: `${year}: `, options: { bold: true, color: CUR_COLOR } },
      { text: note(year), options: { color: INK } },
    ],
    {
      x: sum.x + 0.15,
      y: tileY + 0.88,
      w: sum.w - 0.3,
      h: sum.h - 1.08,
      fontFace: FONT,
      fontSize: single ? 10.5 : 9.5,
      valign: "top",
      margin: 0,
      paraSpaceAfter: 3,
    },
  );
}


function closingSlide(pptx: PptxGenJS) {
  const s = pptx.addSlide();
  s.background = { path: IMG.coverBg };
  s.addText("TERIMA KASIH", { x: 0.32, y: 2.6, w: 6.5, h: 0.9, fontFace: FONT, fontSize: 44, bold: true, color: "0E4D6E", margin: 0 });
  s.addImage({ path: IMG.upt, x: 0.4, y: 4.0, w: 1.6, h: 1.1 });
}

/** Lays every slide out on `pptx` — a real PptxGenJS instance for the
 *  download, or the recorder from disturbance-report-record.ts for the
 *  in-browser preview/PDF, so both always show exactly the same deck. */
export function composeDisturbanceReport(pptx: PptxGenJS, input: DisturbanceReportInput): void {
  pptx.layout = "LAYOUT_WIDE";
  const monthLabel = MONTH_ID[input.monthIndex0];
  const monthUpper = monthLabel.toUpperCase();
  pptx.title = disturbanceReportFileName(input.year, input.monthIndex0);
  pptx.company = "UPT Palangkaraya";

  const reclose = input.events.filter((e) => e.kind === "AR Sukses");
  const trip = input.events.filter((e) => e.kind === "Trip");
  const other = input.events.filter((e) => e.kind !== "AR Sukses" && e.kind !== "Trip");

  coverSlide(pptx, monthUpper, input.year);
  hariGangguanSlide(pptx, input, monthLabel);
  recloseLikeSlides(pptx, `REKAPITULASI GANGGUAN ${monthUpper} ${input.year} - RECLOSE`, reclose, "Nihil — tidak ada gangguan reclose pada bulan ini");
  if (other.length > 0) {
    recloseLikeSlides(pptx, `REKAPITULASI GANGGUAN ${monthUpper} ${input.year} - TIDAK TRIP / LAINNYA`, other, "Nihil");
  }
  tripSlides(pptx, `REKAPITULASI GANGGUAN ${monthUpper} ${input.year} - TRIP`, `Rekapitulasi Gangguan TRIP ${monthUpper} ${input.year}`, trip);
  faultLocatorSlides(pptx, input.events, monthUpper, input.year);
  const kindData = (cat: DisturbanceCategoryResult, kind: string) =>
    cat.monthlyByYearByKind.find((k) => k.kind === kind)?.data ?? [];
  paretoSlide(pptx, input, monthLabel, {
    subject: "Transmisi",
    single: true,
    charts: [
      {
        title: "YOY Gangguan Kumulatif Transmisi (AR + Trip)",
        data: sumMonthlyByYear(kindData(input.transmisi, "Trip"), kindData(input.transmisi, "AR Sukses")),
      },
    ],
    events: input.transmisi.bayEvents.filter((e) => e.kind === "Trip" || e.kind === "AR Sukses"),
    note: (_yr, count) =>
      `${count(() => true)} kali gangguan transmisi (${count((e) => e.kind === "Trip")} trip dan ${count((e) => e.kind === "AR Sukses")} reclose).`,
  });
  paretoSlide(pptx, input, monthLabel, {
    subject: "Transmisi",
    charts: [
      { title: "YOY Gangguan Kumulatif Transmisi (Trip)", data: kindData(input.transmisi, "Trip") },
      { title: "YOY Gangguan Kumulatif Transmisi (Reclose)", data: kindData(input.transmisi, "AR Sukses") },
    ],
    events: input.transmisi.bayEvents.filter((e) => e.kind === "Trip" || e.kind === "AR Sukses"),
    note: (_yr, count) =>
      `${count((e) => e.kind === "Trip")} kali gangguan transmisi trip dan ${count((e) => e.kind === "AR Sukses")} kali gangguan transmisi reclose (AR sukses).`,
  });
  paretoSlide(pptx, input, monthLabel, {
    subject: "Trafo",
    charts: [
      { title: "YOY Gangguan Kumulatif Trafo (150 kV)", data: input.trafoHv.monthlyByYear },
      { title: "YOY Gangguan Kumulatif Trafo (20 kV)", data: input.trafoLv.monthlyByYear },
    ],
    events: [...input.trafoHv.bayEvents, ...input.trafoLv.bayEvents],
    note: (_yr, count) => {
      const hv = new Set(input.trafoHv.bayEvents);
      return `${count((e) => hv.has(e))} kali gangguan trafo sisi 150 kV dan ${count((e) => !hv.has(e))} kali gangguan trafo sisi 20 kV.`;
    },
  });
  closingSlide(pptx);
}

export async function buildDisturbanceReport(input: DisturbanceReportInput): Promise<void> {
  const PptxGenJSCtor = (await import("pptxgenjs")).default;
  const pptx = new PptxGenJSCtor();
  composeDisturbanceReport(pptx, input);
  await pptx.writeFile({ fileName: `${disturbanceReportFileName(input.year, input.monthIndex0)}.pptx` });
}
