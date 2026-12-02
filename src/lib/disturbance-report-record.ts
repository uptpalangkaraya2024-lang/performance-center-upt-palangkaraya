// Records what composeDisturbanceReport() draws on each slide instead of
// writing a .pptx, so the same deck can be previewed (and printed to PDF)
// in the browser — see disturbance-report-preview.tsx. Only the subset of
// the PptxGenJS API the report actually uses is mimicked.
import type PptxGenJS from "pptxgenjs";

import { composeDisturbanceReport, type DisturbanceReportInput } from "@/lib/disturbance-report-pptx";

/** Loose view of the option objects the report passes to PptxGenJS. */
export interface ReportOpts {
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  fontSize?: number;
  fontFace?: string;
  color?: string;
  bold?: boolean;
  italic?: boolean;
  align?: string;
  valign?: string;
  margin?: number;
  fill?: { color?: string } | string;
  line?: { color?: string; width?: number };
  rectRadius?: number;
  flipV?: boolean;
  shadow?: { blur?: number; offset?: number; color?: string; opacity?: number };
  path?: string;
  colW?: number[];
  rowH?: number | number[];
  colspan?: number;
  border?: { type?: string; pt?: number; color?: string };
  breakLine?: boolean;
  bullet?: unknown;
  hyperlink?: { url?: string };
  underline?: unknown;
  chartColors?: string[];
  showValue?: boolean;
  showLegend?: boolean;
  valAxisMajorUnit?: number;
}

export interface ReportRun {
  text: string;
  options?: ReportOpts;
}

export interface ReportCell {
  text?: string | ReportRun[];
  options?: ReportOpts;
}

export type ReportElement =
  | { kind: "text"; text: string | ReportRun[]; opts: ReportOpts }
  | { kind: "image"; opts: ReportOpts }
  | { kind: "shape"; shape: string; opts: ReportOpts }
  | { kind: "table"; rows: ReportCell[][]; opts: ReportOpts }
  | { kind: "chart"; data: { name: string; labels: string[]; values: number[] }[]; opts: ReportOpts };

export interface ReportSlide {
  background?: string;
  elements: ReportElement[];
}

export const REPORT_SLIDE_W = 13.333;
export const REPORT_SLIDE_H = 7.5;

export function recordDisturbanceReport(input: DisturbanceReportInput): ReportSlide[] {
  const slides: ReportSlide[] = [];
  const recorder = {
    layout: "",
    title: "",
    company: "",
    ShapeType: { rect: "rect", roundRect: "roundRect", ellipse: "ellipse", line: "line" },
    ChartType: { line: "line" },
    addSlide() {
      const rs: ReportSlide = { elements: [] };
      slides.push(rs);
      const slide = {
        set background(b: { path?: string }) {
          rs.background = b.path;
        },
        addText(text: string | ReportRun[], opts: ReportOpts) {
          rs.elements.push({ kind: "text", text, opts });
          return slide;
        },
        addImage(opts: ReportOpts) {
          rs.elements.push({ kind: "image", opts });
          return slide;
        },
        addShape(shape: string, opts: ReportOpts) {
          rs.elements.push({ kind: "shape", shape, opts });
          return slide;
        },
        addTable(rows: ReportCell[][], opts: ReportOpts) {
          rs.elements.push({ kind: "table", rows, opts });
          return slide;
        },
        addChart(_type: string, data: { name: string; labels: string[]; values: number[] }[], opts: ReportOpts) {
          rs.elements.push({ kind: "chart", data, opts });
          return slide;
        },
      };
      return slide;
    },
  };
  composeDisturbanceReport(recorder as unknown as PptxGenJS, input);
  return slides;
}
