"use client";

// Review step for the monthly "Evaluasi Gangguan" report: renders the exact
// slides composeDisturbanceReport() lays out (via the recorder) so they can
// be checked before downloading the .pptx or saving them as a PDF.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { FileDown, Loader2, Printer, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { buildDisturbanceReport, disturbanceReportFileName, type DisturbanceReportInput } from "@/lib/disturbance-report-pptx";
import {
  REPORT_SLIDE_H,
  REPORT_SLIDE_W,
  recordDisturbanceReport,
  type ReportCell,
  type ReportElement,
  type ReportOpts,
  type ReportRun,
  type ReportSlide,
} from "@/lib/disturbance-report-record";

const FONT_STACK = "Calibri, Carlito, 'Segoe UI', Arial, sans-serif";

function hex(c: string | undefined, fallback = "000000"): string {
  return `#${c ?? fallback}`;
}

function fillColor(fill: ReportOpts["fill"]): string | undefined {
  if (!fill) return undefined;
  return typeof fill === "string" ? `#${fill}` : fill.color ? `#${fill.color}` : undefined;
}

function boxStyle(o: ReportOpts, k: number): CSSProperties {
  return { position: "absolute", left: (o.x ?? 0) * k, top: (o.y ?? 0) * k, width: (o.w ?? 0) * k, height: (o.h ?? 0) * k };
}

function runStyle(o: ReportOpts | undefined, base: ReportOpts, k: number): CSSProperties {
  const fs = o?.fontSize ?? base.fontSize ?? 18;
  return {
    fontSize: (fs / 72) * k,
    fontWeight: (o?.bold ?? base.bold) ? 700 : 400,
    fontStyle: (o?.italic ?? base.italic) ? "italic" : undefined,
    color: hex(o?.color ?? base.color, "000000"),
    textDecoration: o?.underline || o?.hyperlink ? "underline" : undefined,
  };
}

/** Splits runs into paragraphs at each `breakLine`, keeping `bullet`
 *  (lettered a., b., … — the only bullet style the report uses). */
function paragraphs(text: string | ReportRun[]): { runs: ReportRun[]; bullet: boolean }[] {
  if (typeof text === "string") return text.split("\n").map((t) => ({ runs: [{ text: t }], bullet: false }));
  const out: { runs: ReportRun[]; bullet: boolean }[] = [];
  let cur: ReportRun[] = [];
  let bullet = false;
  for (const r of text) {
    cur.push(r);
    if (r.options?.bullet) bullet = true;
    if (r.options?.breakLine) {
      out.push({ runs: cur, bullet });
      cur = [];
      bullet = false;
    }
  }
  if (cur.length) out.push({ runs: cur, bullet });
  return out;
}

function RichText({ text, opts, k }: { text: string | ReportRun[]; opts: ReportOpts; k: number }) {
  const paras = paragraphs(text);
  let letter = 0;
  return (
    <>
      {paras.map((p, i) => {
        const label = p.bullet ? `${String.fromCharCode(97 + letter++)}.` : null;
        const content: ReactNode = p.runs.map((r, j) =>
          r.options?.hyperlink?.url ? (
            <a key={j} href={r.options.hyperlink.url} target="_blank" rel="noreferrer" style={runStyle(r.options, opts, k)}>
              {r.text}
            </a>
          ) : (
            <span key={j} style={runStyle(r.options, opts, k)}>
              {r.text}
            </span>
          ),
        );
        return (
          <div
            key={i}
            style={{
              display: label ? "grid" : "block",
              gridTemplateColumns: label ? `${0.45 * k}px 1fr` : undefined,
              textAlign: (opts.align as CSSProperties["textAlign"]) ?? "left",
              whiteSpace: "pre-wrap",
              lineHeight: 1.15,
            }}
          >
            {label ? <span style={runStyle(undefined, opts, k)}>{label}</span> : null}
            <span>{content}</span>
          </div>
        );
      })}
    </>
  );
}

function justify(valign: string | undefined, fallback: CSSProperties["justifyContent"]): CSSProperties["justifyContent"] {
  if (valign === "top") return "flex-start";
  if (valign === "bottom") return "flex-end";
  if (valign === "middle") return "center";
  return fallback;
}

function TextEl({ el, k }: { el: Extract<ReportElement, { kind: "text" }>; k: number }) {
  const o = el.opts;
  const pad = o.margin === 0 ? "0" : `${0.05 * k}px ${0.1 * k}px`;
  return (
    <div
      style={{
        ...boxStyle(o, k),
        display: "flex",
        flexDirection: "column",
        justifyContent: justify(o.valign, "center"),
        padding: pad,
        background: fillColor(o.fill),
        border: o.line?.color ? `${Math.max(1, ((o.line.width ?? 0.75) / 72) * k)}px solid #${o.line.color}` : undefined,
        overflow: "visible",
      }}
    >
      <RichText text={el.text} opts={o} k={k} />
    </div>
  );
}

function ShapeEl({ el, k }: { el: Extract<ReportElement, { kind: "shape" }>; k: number }) {
  const o = el.opts;
  if (el.shape === "line") {
    const W = (o.w ?? 0) * k;
    const H = (o.h ?? 0) * k;
    const sw = Math.max(1, ((o.line?.width ?? 0.75) / 72) * k);
    return (
      <svg
        style={{ position: "absolute", left: (o.x ?? 0) * k, top: (o.y ?? 0) * k, overflow: "visible" }}
        width={Math.max(W, 1)}
        height={Math.max(H, 1)}
      >
        <line
          x1={0}
          y1={o.flipV ? H : 0}
          x2={W}
          y2={o.flipV ? 0 : H}
          stroke={`#${o.line?.color ?? "000000"}`}
          strokeWidth={sw}
          strokeLinecap="round"
        />
      </svg>
    );
  }
  const bw = o.line?.color ? Math.max(1, ((o.line.width ?? 0.75) / 72) * k) : 0;
  return (
    <div
      style={{
        ...boxStyle(o, k),
        boxSizing: "border-box",
        background: fillColor(o.fill),
        border: bw ? `${bw}px solid #${o.line?.color}` : undefined,
        boxShadow: o.shadow ? `0 ${((o.shadow.offset ?? 2) / 72) * k}px ${((o.shadow.blur ?? 4) / 72) * k * 1.5}px rgba(31,59,87,${o.shadow.opacity ?? 0.15})` : undefined,
        borderRadius: el.shape === "ellipse" ? "50%" : el.shape === "roundRect" ? (o.rectRadius ?? 0.1) * k : 0,
      }}
    />
  );
}

function TableEl({ el, k }: { el: Extract<ReportElement, { kind: "table" }>; k: number }) {
  const o = el.opts;
  const rowH = (i: number) => (Array.isArray(o.rowH) ? o.rowH[i] : o.rowH);
  // Table-level margin is [top, right, bottom, left] in inches (PptxGenJS default 0.05/0.1).
  const m = (o as { margin?: unknown }).margin;
  const cellPad = Array.isArray(m) ? m.map((v: number) => `${v * k}px`).join(" ") : `${0.05 * k}px ${0.1 * k}px`;
  return (
    <table
      style={{
        position: "absolute",
        left: (o.x ?? 0) * k,
        top: (o.y ?? 0) * k,
        width: (o.w ?? 0) * k,
        borderCollapse: "collapse",
        tableLayout: "fixed",
        fontFamily: FONT_STACK,
      }}
    >
      {o.colW ? (
        <colgroup>
          {o.colW.map((w, i) => (
            <col key={i} style={{ width: w * k }} />
          ))}
        </colgroup>
      ) : null}
      <tbody>
        {el.rows.map((row, i) => (
          <tr key={i} style={{ height: rowH(i) ? (rowH(i) as number) * k : undefined }}>
            {row.map((cell: ReportCell, j) => {
              const co: ReportOpts = { fontSize: o.fontSize ?? 12, ...cell.options };
              const b = co.border;
              const border = !b || b.type === "none" ? "none" : `${Math.max(1, ((b.pt ?? 1) / 72) * k)}px solid #${b.color ?? "000000"}`;
              return (
                <td
                  key={j}
                  colSpan={co.colspan}
                  style={{
                    background: fillColor(co.fill),
                    border,
                    padding: cellPad,
                    verticalAlign: co.valign === "middle" ? "middle" : co.valign === "bottom" ? "bottom" : "top",
                    overflow: "hidden",
                  }}
                >
                  <RichText text={cell.text ?? ""} opts={co} k={k} />
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ChartEl({ el, k }: { el: Extract<ReportElement, { kind: "chart" }>; k: number }) {
  const o = el.opts;
  const W = (o.w ?? 0) * k;
  const H = (o.h ?? 0) * k;
  const labels = el.data[0]?.labels ?? [];
  const unit = o.valAxisMajorUnit ?? 1;
  const rawMax = Math.max(1, ...el.data.flatMap((s) => s.values));
  const max = Math.ceil((rawMax * 1.1) / unit) * unit;
  const fs = (9 / 72) * k;
  const left = fs * 3;
  const right = fs;
  const top = fs * 1.5;
  const bottom = fs * (o.showLegend ? 4.2 : 2.2);
  const pw = W - left - right;
  const ph = H - top - bottom;
  const xAt = (i: number) => left + (labels.length > 1 ? (i + 0.5) * (pw / labels.length) : pw / 2);
  const yAt = (v: number) => top + ph - (v / max) * ph;
  const colors = o.chartColors ?? ["2F3E9E", "F28C28"];
  const ticks: number[] = [];
  for (let v = 0; v <= max + 1e-9; v += unit) ticks.push(v);
  return (
    <svg style={{ ...boxStyle(o, k), background: fillColor(o.fill) }} width={W} height={H} fontFamily={FONT_STACK}>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={left} x2={left + pw} y1={yAt(t)} y2={yAt(t)} stroke="#E5E5E5" strokeWidth={1} />
          <text x={left - fs * 0.5} y={yAt(t)} fontSize={fs} textAnchor="end" dominantBaseline="middle" fill="#404040">
            {t}
          </text>
        </g>
      ))}
      <line x1={left} x2={left + pw} y1={top + ph} y2={top + ph} stroke="#7F7F7F" />
      {labels.map((l, i) => (
        <text key={l} x={xAt(i)} y={top + ph + fs * 1.4} fontSize={fs} textAnchor="middle" fill="#404040">
          {l}
        </text>
      ))}
      {el.data.map((s, si) => {
        const c = `#${colors[si % colors.length]}`;
        return (
          <g key={s.name}>
            <polyline
              fill="none"
              stroke={c}
              strokeWidth={Math.max(1.5, k * 0.025)}
              points={s.values.map((v, i) => `${xAt(i)},${yAt(v)}`).join(" ")}
            />
            {s.values.map((v, i) => (
              <g key={i}>
                <circle cx={xAt(i)} cy={yAt(v)} r={Math.max(2, k * 0.035)} fill={c} />
                {o.showValue ? (
                  <text x={xAt(i)} y={yAt(v) - fs * 0.7} fontSize={fs * 0.9} textAnchor="middle" fill="#222">
                    {v}
                  </text>
                ) : null}
              </g>
            ))}
          </g>
        );
      })}
      {o.showLegend
        ? el.data.map((s, si) => {
            const lx = W / 2 - (el.data.length * fs * 5) / 2 + si * fs * 5;
            const ly = H - fs * 1.2;
            const c = `#${colors[si % colors.length]}`;
            return (
              <g key={s.name}>
                <line x1={lx} x2={lx + fs * 2} y1={ly} y2={ly} stroke={c} strokeWidth={2} />
                <circle cx={lx + fs} cy={ly} r={fs * 0.3} fill={c} />
                <text x={lx + fs * 2.4} y={ly} fontSize={fs} dominantBaseline="middle" fill="#404040">
                  {s.name}
                </text>
              </g>
            );
          })
        : null}
    </svg>
  );
}

function SlideView({ slide, k }: { slide: ReportSlide; k: number }) {
  return (
    <div
      style={{
        position: "relative",
        width: REPORT_SLIDE_W * k,
        height: REPORT_SLIDE_H * k,
        overflow: "hidden",
        background: "#fff",
        fontFamily: FONT_STACK,
        lineHeight: 1.15,
      }}
    >
      {slide.background ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={slide.background} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
      ) : null}
      {slide.elements.map((el, i) => {
        switch (el.kind) {
          case "text":
            return <TextEl key={i} el={el} k={k} />;
          case "image":
            // eslint-disable-next-line @next/next/no-img-element
            return <img key={i} src={el.opts.path} alt="" style={{ ...boxStyle(el.opts, k), objectFit: "fill" }} />;
          case "shape":
            return <ShapeEl key={i} el={el} k={k} />;
          case "table":
            return <TableEl key={i} el={el} k={k} />;
          case "chart":
            return <ChartEl key={i} el={el} k={k} />;
        }
      })}
    </div>
  );
}

const PRINT_CSS = `
@page { size: 13.333in 7.5in; margin: 0; }
@media print {
  body.report-printing > *:not(#report-print-root) { display: none !important; }
  body.report-printing #report-print-root { display: block !important; }
  #report-print-root .report-print-page { break-after: page; page-break-after: always; width: 13.333in; height: 7.5in; overflow: hidden; }
  #report-print-root * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}`;

export function DisturbanceReportPreview({
  input,
  onClose,
}: {
  input: DisturbanceReportInput | null;
  onClose: () => void;
}) {
  const slides = useMemo(() => (input ? recordDisturbanceReport(input) : []), [input]);
  const [busy, setBusy] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(960);

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(Math.max(320, el.clientWidth - 32)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [input]);

  const download = useCallback(async () => {
    if (!input || busy) return;
    setBusy(true);
    try {
      await buildDisturbanceReport(input);
    } catch (err) {
      console.error(err);
      window.alert("Gagal membuat file PPT. Coba lagi.");
    } finally {
      setBusy(false);
    }
  }, [input, busy]);

  const printPdf = useCallback(() => {
    if (!input) return;
    const style = document.createElement("style");
    style.textContent = PRINT_CSS;
    document.head.appendChild(style);
    document.body.classList.add("report-printing");
    const prevTitle = document.title;
    // Chrome uses the page title as the suggested PDF file name.
    document.title = disturbanceReportFileName(input.year, input.monthIndex0);
    const cleanup = () => {
      document.body.classList.remove("report-printing");
      style.remove();
      document.title = prevTitle;
      window.removeEventListener("afterprint", cleanup);
    };
    window.addEventListener("afterprint", cleanup);
    // Let the images in the print root finish loading before printing.
    const imgs = [...document.querySelectorAll<HTMLImageElement>("#report-print-root img")];
    Promise.all(imgs.map((img) => (img.complete ? null : new Promise((r) => img.addEventListener("load", r, { once: true }))))).then(() =>
      window.print(),
    );
  }, [input]);

  const k = width / REPORT_SLIDE_W;
  const open = input !== null;

  return (
    <>
      <Dialog open={open} onOpenChange={(o) => (o ? null : onClose())}>
        <DialogContent showCloseButton={false} className="flex h-[94vh] w-[96vw] max-w-none flex-col gap-0 p-0 sm:max-w-[min(96vw,1400px)]">
          <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
            <div className="min-w-0 flex-1">
              <DialogTitle className="truncate text-base">Review Laporan PPT</DialogTitle>
              <p className="truncate text-xs text-muted-foreground">
                {input ? `${disturbanceReportFileName(input.year, input.monthIndex0)} · ${slides.length} slide` : ""}
              </p>
            </div>
            <Button variant="outline" size="sm" className="gap-1.5" onClick={printPdf}>
              <Printer className="size-3.5" />
              Simpan PDF
            </Button>
            <Button size="sm" className="gap-1.5" onClick={download} disabled={busy}>
              {busy ? <Loader2 className="size-3.5 animate-spin" /> : <FileDown className="size-3.5" />}
              Unduh PPT
            </Button>
            <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Tutup">
              <X className="size-4" />
            </Button>
          </div>
          <div ref={listRef} className="flex-1 overflow-y-auto bg-muted/40 p-4">
            <div className="mx-auto flex flex-col items-center gap-4">
              {slides.map((s, i) => (
                <div key={i} className="flex flex-col items-start gap-1">
                  <span className="text-xs font-semibold text-muted-foreground">Slide {i + 1}</span>
                  <div className="overflow-hidden rounded-md shadow-md ring-1 ring-border">
                    <SlideView slide={s} k={k} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </DialogContent>
      </Dialog>
      {open
        ? createPortal(
            <div id="report-print-root" style={{ display: "none" }}>
              {slides.map((s, i) => (
                <div key={i} className="report-print-page">
                  <SlideView slide={s} k={96} />
                </div>
              ))}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
