// Draws the "Detail Target & Realisasi" matrix (UPT + 3 ULTG) onto a canvas
// so it can be copied/downloaded as a PNG and pasted into WhatsApp next to
// the text recap. Drawn by hand (no DOM screenshot) so the image is crisp,
// has a fixed readable width and doesn't depend on the page's theme.
import type { FourDxUltgDetailRow } from "@/lib/four-dx-compute";

const ULTG_LABELS = ["Palangkaraya", "Pangkalan Bun", "Muara Teweh"];

const C = {
  bg: "#FFFFFF",
  ink: "#1F3B57",
  muted: "#5B6B7A",
  head: "#0E7C86",
  sub: "#E6F4F6",
  group: "#F1F6F8",
  line: "#DCE6EA",
  zebra: "#FAFCFD",
  ok: "#1B8E4B",
  warnFill: "#FFF1D6",
  warnLine: "#F2C46D",
  warnText: "#9A5B00",
};

const PAD = 24;
const LM_W = 500;
const NUM_W = { target: 78, real: 92, pct: 78 };
const TABLE_W = LM_W + NUM_W.target + NUM_W.real + NUM_W.pct + ULTG_LABELS.length * (NUM_W.target + NUM_W.real);
const WIDTH = TABLE_W + PAD * 2;

function pct(v: number | null): string {
  return v === null ? "—" : `${Math.round(v * 100)}%`;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(next).width <= maxW || !cur) {
      cur = next;
    } else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    let last = kept[maxLines - 1];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxW) last = last.slice(0, -1);
    kept[maxLines - 1] = `${last}…`;
    return kept;
  }
  return lines;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function drawFourDxDetailImage(
  rows: FourDxUltgDetailRow[],
  title: string,
  subtitle: string,
  scale = 2,
): Promise<Blob> {
  const font = (typeof document !== "undefined" && getComputedStyle(document.body).fontFamily) || "Segoe UI, Arial, sans-serif";
  const f = (size: number, weight = 400) => `${weight} ${size}px ${font}`;

  const canvas = document.createElement("canvas");
  const measure = canvas.getContext("2d")!;

  // ---- layout pass
  const TITLE_H = 66;
  const HEAD1 = 32;
  const HEAD2 = 28;
  const GROUP_H = 28;
  const LINE_H = 17;
  const grouped = new Map<number, FourDxUltgDetailRow[]>();
  for (const r of rows) {
    if (!grouped.has(r.wigNumber)) grouped.set(r.wigNumber, []);
    grouped.get(r.wigNumber)!.push(r);
  }
  measure.font = f(13);
  const layout = [...grouped.entries()].map(([wig, list]) => ({
    wig,
    rows: list.map((r) => {
      measure.font = f(13, 700);
      const codeW = measure.measureText(`LM ${r.lmCode}  `).width;
      measure.font = f(13);
      const lines = wrap(measure, r.lmDescription, LM_W - 24 - codeW, 3);
      return { r, codeW, lines, h: Math.max(34, 14 + lines.length * LINE_H) };
    }),
  }));
  const bodyH = layout.reduce((a, g) => a + GROUP_H + g.rows.reduce((b, x) => b + x.h, 0), 0);
  const FOOT_H = 40;
  const height = PAD + TITLE_H + HEAD1 + HEAD2 + (rows.length ? bodyH : 40) + FOOT_H + PAD / 2;

  canvas.width = Math.round(WIDTH * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.scale(scale, scale);
  ctx.textBaseline = "middle";

  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, WIDTH, height);

  // ---- title
  ctx.fillStyle = C.head;
  ctx.fillRect(PAD, PAD + 4, 5, 40);
  ctx.fillStyle = C.ink;
  ctx.font = f(20, 700);
  ctx.textAlign = "left";
  ctx.fillText(title, PAD + 16, PAD + 15);
  ctx.fillStyle = C.muted;
  ctx.font = f(13);
  ctx.fillText(subtitle, PAD + 16, PAD + 38);

  // ---- column geometry
  const x0 = PAD;
  const cols: { x: number; w: number }[] = [];
  let cx = x0 + LM_W;
  for (const w of [NUM_W.target, NUM_W.real, NUM_W.pct]) {
    cols.push({ x: cx, w });
    cx += w;
  }
  for (let i = 0; i < ULTG_LABELS.length; i++) {
    for (const w of [NUM_W.target, NUM_W.real]) {
      cols.push({ x: cx, w });
      cx += w;
    }
  }
  const groupStarts = [x0 + LM_W, ...ULTG_LABELS.map((_, i) => x0 + LM_W + NUM_W.target + NUM_W.real + NUM_W.pct + i * (NUM_W.target + NUM_W.real))];

  let y = PAD + TITLE_H;
  const tableTop = y;

  // ---- header row 1
  roundRect(ctx, x0, y, TABLE_W, HEAD1 + 8, 8);
  ctx.fillStyle = C.head;
  ctx.fill();
  ctx.fillStyle = "#FFFFFF";
  ctx.font = f(12.5, 700);
  const groupLabels = ["TARGET & REALISASI UPT", ...ULTG_LABELS.map((l) => l.toUpperCase())];
  groupLabels.forEach((label, i) => {
    const gx = groupStarts[i];
    const gw = i === 0 ? NUM_W.target + NUM_W.real + NUM_W.pct : NUM_W.target + NUM_W.real;
    ctx.textAlign = "center";
    ctx.fillText(label, gx + gw / 2, y + HEAD1 / 2);
  });
  y += HEAD1;

  // ---- header row 2
  ctx.fillStyle = C.sub;
  ctx.fillRect(x0 + LM_W, y, TABLE_W - LM_W, HEAD2);
  ctx.fillStyle = C.head;
  ctx.fillRect(x0, y, LM_W, HEAD2);
  // Spans both header rows, so it's drawn after row 2's fill.
  ctx.fillStyle = "#FFFFFF";
  ctx.font = f(12.5, 700);
  ctx.textAlign = "left";
  ctx.fillText("WIG / LEAD MEASURE", x0 + 12, y - HEAD1 / 2 + HEAD2 / 2 + 2);
  ctx.font = f(11.5, 700);
  ctx.fillStyle = C.ink;
  const subLabels = ["Target", "Realisasi", "%", ...ULTG_LABELS.flatMap(() => ["Target", "Realisasi"])];
  subLabels.forEach((label, i) => {
    ctx.textAlign = "center";
    ctx.fillText(label, cols[i].x + cols[i].w / 2, y + HEAD2 / 2);
  });
  y += HEAD2;

  // ---- body
  const pill = (text: string, cxm: number, cym: number) => {
    ctx.font = f(12.5, 700);
    const w = ctx.measureText(text).width + 16;
    roundRect(ctx, cxm - w / 2, cym - 10, w, 20, 10);
    ctx.fillStyle = C.warnFill;
    ctx.fill();
    ctx.strokeStyle = C.warnLine;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = C.warnText;
    ctx.textAlign = "center";
    ctx.fillText(text, cxm, cym + 0.5);
  };

  if (rows.length === 0) {
    ctx.fillStyle = C.muted;
    ctx.font = f(13);
    ctx.textAlign = "left";
    ctx.fillText("Belum ada Lead Measure tingkat ULTG terjadwal pada periode ini.", x0 + 12, y + 20);
    y += 40;
  }

  for (const g of layout) {
    ctx.fillStyle = C.group;
    ctx.fillRect(x0, y, TABLE_W, GROUP_H);
    ctx.fillStyle = C.head;
    ctx.font = f(13, 700);
    ctx.textAlign = "left";
    ctx.fillText(`WIG ${g.wig}`, x0 + 12, y + GROUP_H / 2);
    y += GROUP_H;
    ctx.strokeStyle = C.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x0, y - 0.5);
    ctx.lineTo(x0 + TABLE_W, y - 0.5);
    ctx.stroke();

    g.rows.forEach(({ r, codeW, lines, h }, idx) => {
      if (idx % 2 === 1) {
        ctx.fillStyle = C.zebra;
        ctx.fillRect(x0, y, TABLE_W, h);
      }
      const mid = y + h / 2;
      // LM label
      const textTop = mid - ((lines.length - 1) * LINE_H) / 2;
      ctx.textAlign = "left";
      ctx.fillStyle = C.ink;
      ctx.font = f(13, 700);
      ctx.fillText(`LM ${r.lmCode}`, x0 + 20, textTop);
      ctx.font = f(13);
      ctx.fillStyle = C.muted;
      lines.forEach((ln, li) => ctx.fillText(ln, x0 + 20 + codeW, textTop + li * LINE_H));

      // numbers
      ctx.font = f(13.5);
      ctx.textAlign = "center";
      const num = (i: number, text: string, color = C.muted, bold = false) => {
        ctx.font = f(13.5, bold ? 700 : 400);
        ctx.fillStyle = color;
        ctx.textAlign = "center";
        ctx.fillText(text, cols[i].x + cols[i].w / 2, mid);
      };
      num(0, String(r.uptTarget));
      num(1, String(r.uptRealisasi), C.ink);
      if (r.uptPercent === null) num(2, "—");
      else if (r.uptPercent >= 1) num(2, pct(r.uptPercent), C.ok, true);
      else pill(pct(r.uptPercent), cols[2].x + cols[2].w / 2, mid);
      r.byUltg.forEach((cell, ui) => {
        const ti = 3 + ui * 2;
        num(ti, String(cell.target));
        if (cell.target === 0) num(ti + 1, String(cell.realisasi));
        else if (cell.done) num(ti + 1, String(cell.realisasi), C.ok, true);
        else pill(String(cell.realisasi), cols[ti + 1].x + cols[ti + 1].w / 2, mid);
      });

      y += h;
      ctx.strokeStyle = C.line;
      ctx.beginPath();
      ctx.moveTo(x0, y - 0.5);
      ctx.lineTo(x0 + TABLE_W, y - 0.5);
      ctx.stroke();
    });
  }

  // ---- vertical separators between UPT / ULTG groups + outer border
  ctx.strokeStyle = C.line;
  ctx.lineWidth = 1;
  for (const gx of groupStarts) {
    ctx.beginPath();
    ctx.moveTo(gx + 0.5, tableTop + HEAD1);
    ctx.lineTo(gx + 0.5, y);
    ctx.stroke();
  }
  ctx.strokeRect(x0 + 0.5, tableTop + HEAD1 + HEAD2, TABLE_W - 1, y - tableTop - HEAD1 - HEAD2);

  // ---- legend / footer
  const fy = y + 20;
  pill("angka", x0 + 28, fy);
  ctx.textAlign = "left";
  ctx.fillStyle = C.muted;
  ctx.font = f(12);
  ctx.fillText("= belum tercapai", x0 + 56, fy);
  ctx.fillStyle = C.ok;
  ctx.font = f(12, 700);
  ctx.fillText("Hijau", x0 + 170, fy);
  ctx.fillStyle = C.muted;
  ctx.font = f(12);
  ctx.fillText("= tercapai   ·   Kolom % UPT jadi patokan tercapai/belum", x0 + 207, fy);
  ctx.textAlign = "right";
  ctx.fillText("Performance Center — UPT Palangkaraya", x0 + TABLE_W, fy);

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Gagal membuat gambar"))), "image/png"),
  );
}
