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
const ROW_FILL = "F2F2F2";
const BORDER = { type: "solid" as const, pt: 0.75, color: "7F7F7F" };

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

function addContentChrome(s: Slide, title: string) {
  s.background = { path: IMG.contentBg };
  s.addImage({ path: IMG.danantara, x: 0.35, y: 0.28, w: 1.6, h: 0.4 });
  s.addImage({ path: IMG.upt, x: 9.95, y: 0.16, w: 0.95, h: 0.65 });
  s.addImage({ path: IMG.pln, x: 11.2, y: 0.24, w: 1.6, h: 0.57 });
  s.addImage({ path: IMG.plnMobile, x: 0.35, y: 6.78, w: 0.48, h: 0.5 });
  s.addText(title, { x: 1.0, y: 0.82, w: 11.4, h: 0.5, fontFace: FONT, fontSize: 24, color: TEAL });
}

function headerCells(labels: string[], fill: string, fontSize = 12): Cell[] {
  return labels.map((text) => ({
    text,
    options: { bold: true, color: "FFFFFF", fill: { color: fill }, align: "center", valign: "middle", fontSize, border: BORDER },
  }));
}

function bodyCell(text: string, extra: PptxGenJS.TableCellProps = {}): Cell {
  return {
    text,
    options: { fontSize: 11, valign: "middle", fill: { color: ROW_FILL }, border: BORDER, align: "center", ...extra },
  };
}

function pptCell(e: DisturbanceResumeEvent, fill = ROW_FILL): Cell {
  if (e.pptUrl) {
    return {
      text: [{ text: "link", options: { hyperlink: { url: e.pptUrl }, color: "0563C1", underline: { style: "sng" } } }],
      options: { fontSize: 11, valign: "middle", align: "center", fill: { color: fill }, border: BORDER },
    };
  }
  if (e.pptName) return bodyCell("Ada", { color: "2E7D32", fill: { color: fill } });
  return bodyCell("Belum", { color: "C00000", bold: true, fill: { color: fill } });
}

function nihilRow(colspan: number, text: string): Cell[] {
  return [bodyCell(text, { colspan, italic: true, color: "595959" })];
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

  // Left panel
  s.addShape(pptx.ShapeType.roundRect, {
    x: 0.7,
    y: 1.75,
    w: 5.9,
    h: 4.95,
    fill: { color: "F7F7F7" },
    line: { color: "D9D9D9" },
    rectRadius: 0.3,
  });
  s.addShape(pptx.ShapeType.rect, { x: 2.35, y: 1.5, w: 2.6, h: 0.5, fill: { color: "1A9AA8" }, line: { color: "1A9AA8" } });
  s.addText(monthUpper, { x: 2.35, y: 1.5, w: 2.6, h: 0.5, align: "center", valign: "middle", fontFace: FONT, fontSize: 20, color: "FFFFFF" });

  const block = (y: number, label: string, value: number, fill: string, text: string) => {
    s.addText(label, { x: 0.95, y, w: 3.8, h: 0.42, fontFace: FONT, fontSize: 16, bold: true, color: TEAL });
    s.addText(String(value), {
      x: 5.25,
      y: y - 0.05,
      w: 1.05,
      h: 0.52,
      align: "center",
      valign: "middle",
      fontFace: FONT,
      fontSize: 20,
      bold: true,
      color: "111111",
      fill: { color: fill },
      line: { color: "7F7F7F", width: 0.75 },
    });
    s.addText(text, { x: 1.1, y: y + 0.5, w: 5.2, h: 0.5, fontFace: FONT, fontSize: 11, color: "222222", valign: "top" });
  };
  block(
    2.2,
    "Hari Nihil Gangguan",
    summary.daysWithoutDisturbance,
    "FFFFFF",
    `${periode} ${summary.daysWithoutDisturbance} hari (${pct(summary.percentWithoutDisturbance)}) tanpa ada gangguan transmisi dan trafo`,
  );
  block(
    3.3,
    "Hari dengan Gangguan",
    summary.daysWithDisturbance,
    "FFFF00",
    `${periode} ${summary.daysWithDisturbance} hari (${pct(summary.percentWithDisturbance)}) dengan gangguan transmisi dan trafo`,
  );
  s.addText(
    input.counts.map((c) => ({
      text: `${String(c.value).padStart(2, "0")}    Kali ${c.label}`,
      options: { breakLine: true },
    })),
    { x: 1.1, y: 4.45, w: 5.3, h: 2.1, fontFace: FONT, fontSize: 15, bold: true, color: TEAL, valign: "top", paraSpaceAfter: 4 },
  );

  // Calendar (Sunday first, like the template)
  const calX = 7.0;
  const calY = 1.75;
  const colW = 5.95 / 7;
  const rowH = 0.5;
  const first = new Date(Number(input.year), input.monthIndex0, 1).getDay();
  const weeks = Math.ceil((first + input.calendarDays.length) / 7);
  const isTrip = (d: CombinedCalendarDay) => d.byCategory.some((c) => c.byKind.some((k) => k.kind === "Trip" && k.count > 0));
  const rows: Cell[][] = [
    [
      {
        text: monthUpper,
        options: { colspan: 7, bold: true, color: "FFFFFF", fill: { color: "1A9AA8" }, align: "center", valign: "middle", fontSize: 16, border: BORDER },
      },
    ],
    ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"].map((d) => ({
      text: d,
      options: { bold: true, fill: { color: "BFE7EC" }, align: "center", valign: "middle", fontSize: 13, border: BORDER },
    })),
  ];
  const tripCircles: { col: number; row: number }[] = [];
  for (let w = 0; w < weeks; w++) {
    const row: Cell[] = [];
    for (let c = 0; c < 7; c++) {
      const idx = w * 7 + c - first;
      const day = input.calendarDays[idx];
      if (!day) {
        row.push({ text: "", options: { fill: { color: "FFFFFF" }, border: BORDER } });
        continue;
      }
      if (isTrip(day)) tripCircles.push({ col: c, row: w });
      row.push({
        text: String(day.day),
        options: {
          fill: { color: day.total > 0 ? "FFFF00" : "FFFFFF" },
          align: "center",
          valign: "middle",
          fontSize: 14,
          border: BORDER,
        },
      });
    }
    rows.push(row);
  }
  s.addTable(rows, { x: calX, y: calY, w: colW * 7, colW: Array(7).fill(colW), rowH: Array(rows.length).fill(rowH), fontFace: FONT });
  for (const t of tripCircles) {
    const d = 0.42;
    s.addShape(pptx.ShapeType.ellipse, {
      x: calX + t.col * colW + (colW - d) / 2,
      y: calY + (2 + t.row) * rowH + (rowH - d) / 2,
      w: d,
      h: d,
      line: { color: "E00000", width: 2 },
    });
  }
  const legendY = calY + (2 + weeks) * rowH + 0.2;
  s.addShape(pptx.ShapeType.rect, { x: calX, y: legendY + 0.05, w: 0.3, h: 0.3, fill: { color: "FFFF00" }, line: { color: "7F7F7F" } });
  s.addText("Hari gangguan", { x: calX + 0.4, y: legendY, w: 1.8, h: 0.4, fontFace: FONT, fontSize: 12, bold: true });
  s.addShape(pptx.ShapeType.ellipse, { x: calX + 2.3, y: legendY + 0.03, w: 0.34, h: 0.34, line: { color: "E00000", width: 2 } });
  s.addText("TRIP", { x: calX + 2.75, y: legendY, w: 1, h: 0.4, fontFace: FONT, fontSize: 12, bold: true });
}

function recloseLikeSlides(pptx: PptxGenJS, title: string, events: DisturbanceResumeEvent[], nihilText: string) {
  const pages = chunk(events, 13);
  pages.forEach((page, p) => {
    const s = pptx.addSlide();
    addContentChrome(s, pages.length > 1 ? `${title} (${p + 1}/${pages.length})` : title);
    const header = headerCells(["No.", "Tanggal", "Jam", "ULTG", "Nama Bay", "Penyebab", "Kondisi", "PPT"], GREEN_HEAD);
    const body = page.length
      ? page.map((e, i) => [
          bodyCell(String(p * 13 + i + 1)),
          bodyCell(formatDate(e.dateISO)),
          bodyCell(e.tripTime ?? "-"),
          bodyCell(e.ultg),
          bodyCell(e.bay, { fontSize: 10 }),
          bodyCell(e.cause),
          bodyCell(kondisiOf(e), { fontSize: 10 }),
          pptCell(e),
        ])
      : [nihilRow(8, nihilText)];
    s.addTable([header, ...body], {
      x: 0.95,
      y: 1.45,
      w: 11.75,
      colW: [0.55, 1.25, 0.8, 1.95, 2.9, 1.3, 2.1, 0.9],
      rowH: 0.37,
      fontFace: FONT,
    });
  });
}

function tripSlides(pptx: PptxGenJS, title: string, banner: string, events: DisturbanceResumeEvent[]) {
  const pages = chunk(events, 10);
  pages.forEach((page, p) => {
    const s = pptx.addSlide();
    addContentChrome(s, pages.length > 1 ? `${title} (${p + 1}/${pages.length})` : title);
    const bannerRow: Cell[] = [
      {
        text: banner,
        options: { colspan: 8, bold: true, color: "FFFFFF", fill: { color: RED_HEAD }, align: "center", valign: "middle", fontSize: 14, border: BORDER },
      },
    ];
    const header = ["No.", "Tanggal", "Jam", "ULTG", "Nama Bay", "Keterangan", "Kondisi", "PPT"].map(
      (text): Cell => ({
        text,
        options: { fill: { color: "F4CCCC" }, align: "center", valign: "middle", fontSize: 12, border: BORDER },
      }),
    );
    const body = page.length
      ? page.map((e, i) => [
          bodyCell(String(p * 10 + i + 1), { fill: { color: "FFFFFF" } }),
          bodyCell(formatDate(e.dateISO), { fill: { color: "FFFFFF" } }),
          bodyCell(e.tripTime ?? "-", { fill: { color: "FFFFFF" } }),
          bodyCell(e.ultg, { fill: { color: "FFFFFF" } }),
          bodyCell(e.bay, { fontSize: 10, fill: { color: "FFFFFF" } }),
          bodyCell([e.cause, e.indikasi].filter(Boolean).join(" — "), { fontSize: 9, align: "left", fill: { color: "FFFFFF" } }),
          bodyCell(kondisiOf(e), { fontSize: 10, fill: { color: "FFFFFF" } }),
          pptCell(e, "FFFFFF"),
        ])
      : [nihilRow(8, "Nihil — tidak ada gangguan trip pada bulan ini")];
    s.addTable([bannerRow, header, ...body], {
      x: 0.95,
      y: 1.45,
      w: 11.75,
      colW: [0.5, 1.15, 0.7, 1.75, 2.45, 2.55, 1.85, 0.8],
      rowH: 0.4,
      fontFace: FONT,
    });
  });
}

function faultLocatorSlides(pptx: PptxGenJS, events: DisturbanceResumeEvent[], monthUpper: string, year: string) {
  const list = events.filter((e) => e.category === "Transmisi" && (e.vaisala || e.smde || e.tws || e.temuanLapangan));
  const pages = chunk(list, 6);
  pages.forEach((page, p) => {
    const s = pptx.addSlide();
    const title = `EVALUASI FAULT LOCATOR ${monthUpper} ${year}`;
    addContentChrome(s, pages.length > 1 ? `${title} (${p + 1}/${pages.length})` : title);
    const header = headerCells(
      ["No.", "Tanggal Gangguan", "Nama Bay", "Fasa", "SMDE (Tower)", "TWS (Tower)", "VAISALA (Tower)", "Temuan Lapangan"],
      TEAL_BRIGHT,
      11,
    );
    const body = page.length
      ? page.map((e, i) => {
          const rank = rankFaultLocators(e);
          const loc = (label: string, raw: string | null): Cell => {
            const m = rank.find((r) => r.label === label);
            const text = towerNumbers(raw);
            const gap = m && m.distance !== null ? `\n(${gapLabel(m.distance)})` : "";
            return bodyCell(text + gap, {
              fontSize: 10,
              ...(m?.closest ? { fill: { color: "C6EFCE" }, color: "006100", bold: true } : {}),
            });
          };
          const temuan = [e.temuanLapangan ? shortLocation(e.temuanLapangan) : null, e.temuanDetail].filter(Boolean).join("\n");
          return [
            bodyCell(String(p * 6 + i + 1)),
            bodyCell(formatDate(e.dateISO), { fontSize: 10 }),
            bodyCell(e.bay, { fontSize: 10 }),
            bodyCell(e.phase ?? "-", { fontSize: 10 }),
            loc("SMDE/DE", e.smde),
            loc("TWS", e.tws),
            loc("Vaisala", e.vaisala),
            bodyCell(temuan || "Belum ada temuan", { fontSize: 9, align: "left" }),
          ];
        })
      : [nihilRow(8, "Belum ada data fault locator / temuan lapangan transmisi bulan ini")];
    s.addTable([header, ...body], {
      x: 0.55,
      y: 1.45,
      w: 12.3,
      colW: [0.45, 1.05, 2.0, 0.65, 1.15, 1.15, 1.3, 4.55],
      fontFace: FONT,
    });
    s.addShape(pptx.ShapeType.rect, { x: 1.05, y: 6.98, w: 0.3, h: 0.22, fill: { color: "C6EFCE" }, line: { color: "006100" } });
    s.addText("Metode paling mendekati temuan lapangan (selisih dalam jumlah tower)", {
      x: 1.45,
      y: 6.91,
      w: 8,
      h: 0.35,
      fontFace: FONT,
      fontSize: 10,
      color: "404040",
    });
  });
}

function paretoSlide(pptx: PptxGenJS, input: DisturbanceReportInput, monthLabel: string, cfg: ParetoConfig) {
  const s = pptx.addSlide();
  const year = input.year;
  const prev = String(Number(year) - 1);
  const monthUpper = monthLabel.toUpperCase();
  addContentChrome(s, `PARETO GANGGUAN ${cfg.subject.toUpperCase()} ${prev} & ${year}`);

  const months = input.monthIndex0 + 1;
  const single = cfg.single === true;
  const cx = single ? 1.3 : 0.9;
  const cw = single ? 10.8 : 7.2;
  const ch = single ? 2.75 : 2.25;
  const chart = (title: string, data: DisturbanceMonthlyYearPoint[], y: number) => {
    const points = buildCumulativeByYear(data, [prev, year]).slice(0, months);
    const labels = points.map((p) => String(p.month));
    const max = Math.max(1, ...points.flatMap((p) => [Number(p[prev] ?? 0), Number(p[year] ?? 0)]));
    const rough = max / 5;
    const pow = 10 ** Math.floor(Math.log10(rough));
    const m = rough / pow;
    const unit = Math.max(1, (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * pow);
    s.addText(title, { x: cx, y, w: cw, h: 0.35, align: "center", fontFace: FONT, fontSize: 15, bold: true, color: "1F4E79" });
    s.addChart(
      pptx.ChartType.line,
      [prev, year].map((yr) => ({ name: yr, labels, values: points.map((p) => Number(p[yr] ?? 0)) })),
      {
        x: cx,
        y: y + 0.35,
        w: cw,
        h: ch,
        fill: "FFFFFF",
        chartColors: ["2F3E9E", "F28C28"],
        lineSize: 2,
        lineDataSymbol: "circle",
        lineDataSymbolSize: 6,
        showLegend: true,
        legendPos: "b",
        legendFontSize: 9,
        showValue: true,
        dataLabelFontSize: 8,
        dataLabelPosition: "t",
        catAxisLabelFontSize: 9,
        valAxisLabelFontSize: 9,
        valAxisMinVal: 0,
        valAxisMajorUnit: unit,
        valAxisLabelFormatCode: "0",
        valGridLine: { color: "E5E5E5", size: 0.5 },
      },
    );
  };
  cfg.charts.forEach((c, i) => chart(c.title, c.data, i === 0 ? 1.4 : 4.15));

  const items = cfg.events.map((e) => ({
    category: e.cause.toUpperCase(),
    year: e.year,
    dateISO: e.dateISO,
  }));
  const rows = buildYoyCompareRows(items, year, prev, months);
  const tbl = single ? { x: 4.3, y: 4.6, w: 5.6, titleH: 0.4, maxRows: 6 } : { x: 8.4, y: 1.4, w: 4.55, titleH: 0.65, maxRows: 9 };
  s.addText(`Perbandingan Frekuensi Gangguan ${cfg.subject}${single ? " " : "\n"}${prev} s.d. ${monthUpper} & ${year} s.d. ${monthUpper}`, {
    x: single ? 1.0 : tbl.x,
    y: tbl.y,
    w: single ? 11.3 : tbl.w,
    h: tbl.titleH,
    align: "center",
    fontFace: FONT,
    fontSize: 13,
    bold: true,
    color: "1F4E79",
  });
  const head = ["Kategori", prev, year, "Perubahan %"].map(
    (text): Cell => ({ text, options: { bold: true, align: "center", fontSize: 11, border: { type: "none" } } }),
  );
  const body: Cell[][] = rows.length
    ? rows.map((r) => {
        let change: Cell;
        if (r.previous === r.current) change = { text: "0% (tetap)", options: { color: "404040" } };
        else if (r.previous === 0) change = { text: "Baru ↑", options: { color: "C00000", bold: true } };
        else {
          const pct = Math.abs((r.current - r.previous) / r.previous) * 100;
          const up = r.current > r.previous;
          change = { text: `${pct.toFixed(0)}% ${up ? "↑" : "↓"}`, options: { color: up ? "C00000" : "00A651", bold: true } };
        }
        return [
          { text: r.category, options: { fontSize: 10, border: { type: "none" } } },
          { text: String(r.previous), options: { fontSize: 10, align: "center", border: { type: "none" } } },
          { text: String(r.current), options: { fontSize: 10, align: "center", border: { type: "none" } } },
          { text: change.text, options: { ...change.options, fontSize: 10, align: "center", border: { type: "none" } } },
        ];
      })
    : [[{ text: `Tidak ada gangguan ${cfg.subject.toLowerCase()}`, options: { colspan: 4, italic: true, align: "center", fontSize: 10 } }]];
  const tableY = tbl.y + tbl.titleH + 0.05;
  s.addTable([head, ...body.slice(0, tbl.maxRows)], {
    x: tbl.x,
    y: tableY,
    w: tbl.w,
    colW: single ? [2.2, 0.9, 0.9, 1.6] : [1.75, 0.7, 0.7, 1.4],
    rowH: single ? 0.27 : 0.3,
    fontFace: FONT,
  });

  const note = (yr: string) =>
    `Pada tahun ${yr} s.d. bulan ${monthUpper} terjadi ${cfg.note(yr, (pred) =>
      cfg.events.filter((e) => e.year === yr && Number(e.dateISO.slice(5, 7)) <= months && pred(e)).length,
    )}`;
  s.addText(
    [
      { text: note(prev), options: { bullet: { type: "number", style: "alphaLcPeriod" }, breakLine: true } },
      { text: note(year), options: { bullet: { type: "number", style: "alphaLcPeriod" } } },
    ],
    single
      ? { x: 0.9, y: tableY, w: 3.2, h: 1.9, fontFace: FONT, fontSize: 10.5, valign: "top", align: "left" }
      : {
          x: tbl.x,
          y: tableY + 0.3 * (Math.min(body.length, tbl.maxRows) + 1) + 0.15,
          w: tbl.w,
          h: 1.3,
          fontFace: FONT,
          fontSize: 11,
          valign: "top",
          align: "left",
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
    events: input.transmisi.bayEvents,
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
