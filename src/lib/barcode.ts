import { escapeHtml } from "@/lib/utils";

const L_CODES = [
  "0001101", "0011001", "0010011", "0111101", "0100011",
  "0110001", "0101111", "0111011", "0110111", "0001011",
];
const G_CODES = [
  "0100111", "0110011", "0011011", "0100001", "0011101",
  "0111001", "0000101", "0010001", "0001001", "0010111",
];
const R_CODES = [
  "1110010", "1100110", "1101100", "1000010", "1011100",
  "1001110", "1010000", "1000100", "1001000", "1110100",
];
const PARITY = [
  "LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG",
  "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL",
];

export function ean13CheckDigit(first12: string): number {
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += Number(first12[i]) * (i % 2 === 0 ? 1 : 3);
  }
  return (10 - (sum % 10)) % 10;
}

export function isValidEan13(code: string): boolean {
  return /^\d{13}$/.test(code) && ean13CheckDigit(code.slice(0, 12)) === Number(code[12]);
}

/** Generates a valid GS1 in-store internal EAN-13 barcode (prefix 200). */
export function generateInternalEan13(): string {
  let body = "";
  for (let i = 0; i < 9; i++) {
    body += Math.floor(Math.random() * 10).toString();
  }
  const first12 = `200${body}`;
  return `${first12}${ean13CheckDigit(first12)}`;
}

/** Renders a crisp vector SVG for a valid EAN-13 code, or null if invalid. */
export function renderEan13Svg(code: string): string | null {
  const clean = String(code || "").trim();
  if (!isValidEan13(clean)) return null;

  const digits = clean.split("").map(Number);
  const pattern = PARITY[digits[0]];

  let bits = "101";
  for (let i = 0; i < 6; i++) {
    bits += pattern[i] === "L" ? L_CODES[digits[i + 1]] : G_CODES[digits[i + 1]];
  }
  bits += "01010";
  for (let i = 0; i < 6; i++) {
    bits += R_CODES[digits[i + 7]];
  }
  bits += "101";

  const leftPad = 10;
  const totalW = leftPad + bits.length + 7; // 112 units
  let rects = "";

  for (let i = 0; i < bits.length; i++) {
    if (bits[i] !== "1") continue;
    const isGuard = i < 3 || (i >= 45 && i < 50) || i >= 92;
    const h = isGuard ? 42 : 36;
    rects += `<rect x="${leftPad + i}" y="0" width="1" height="${h}" fill="#000"/>`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW} 50" width="100%" height="100%" shape-rendering="crispEdges" preserveAspectRatio="xMidYMid meet">
    <rect x="0" y="0" width="${totalW}" height="50" fill="#fff"/>
    ${rects}
    <g font-family="monospace" font-size="8.5" font-weight="700" fill="#000">
      <text x="5" y="47" text-anchor="middle">${digits[0]}</text>
      <text x="${leftPad + 24}" y="47" text-anchor="middle" letter-spacing="1.2">${clean.slice(1, 7)}</text>
      <text x="${leftPad + 71}" y="47" text-anchor="middle" letter-spacing="1.2">${clean.slice(7, 13)}</text>
    </g>
  </svg>`;
}

/** Opens a print window with single 50x25mm thermal barcode sticker label(s). */
export function printThermalBarcodeLabel(opts: {
  name: string;
  barcode: string;
  copies?: number;
}) {
  const win = window.open("", "_blank", "width=460,height=420");
  if (!win) return false;

  const copies = Math.max(1, Math.min(200, Math.floor(opts.copies || 1)));
  const svg = renderEan13Svg(opts.barcode);
  const safeName = escapeHtml(opts.name);
  const safeBarcode = escapeHtml(opts.barcode);

  const barcodeBlock = svg
    ? `<div class="bc">${svg}</div>`
    : `<div class="bc-text">${safeBarcode}</div>`;

  const labelsHtml = Array.from({ length: copies })
    .map(
      (_, idx) => `
      <div class="label${idx < copies - 1 ? " break" : ""}">
        <div class="name">${safeName}</div>
        ${barcodeBlock}
      </div>`
    )
    .join("");

  win.document.write(`<!doctype html>
    <html><head><title>Label - ${safeBarcode}</title>
    <style>
      @page { size: 50mm 25mm; margin: 0; }
      * { box-sizing: border-box; }
      body { margin: 0; padding: 16px; font-family: Arial, sans-serif; background: #f1f5f9; color: #000; display: flex; flex-direction: column; align-items: center; gap: 12px; }
      .toolbar {
        display: flex;
        align-items: center;
        gap: 8px;
        background: #fff;
        padding: 10px 14px;
        border-radius: 10px;
        box-shadow: 0 2px 8px rgba(15, 23, 42, 0.08);
      }
      .btn {
        border: 0;
        border-radius: 8px;
        padding: 8px 14px;
        font-size: 13px;
        font-weight: 700;
        cursor: pointer;
      }
      .btn-print { background: #2563eb; color: #fff; }
      .btn-close { background: #e2e8f0; color: #0f172a; }
      .hint { font-size: 12px; color: #475569; margin: 0; }
      .label {
        width: 50mm;
        height: 25mm;
        padding: 1.5mm 2mm;
        background: #fff;
        border: 1px dashed #cbd5e1;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 1mm;
        overflow: hidden;
      }
      .name {
        width: 100%;
        text-align: center;
        font-size: 8pt;
        font-weight: 700;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .bc { width: 45mm; height: 17mm; display: flex; align-items: center; justify-content: center; }
      .bc-text { font-family: monospace; font-size: 10pt; font-weight: 700; letter-spacing: 1px; padding: 3mm 0; }
      @media print {
        body { padding: 0; background: #fff; display: block; }
        .no-print { display: none !important; }
        .label { border: none; }
        .break { page-break-after: always; }
      }
    </style></head>
    <body>
      <div class="toolbar no-print">
        <button class="btn btn-print" onclick="window.print()">Print / Save PDF</button>
        <button class="btn btn-close" onclick="window.close()">Close</button>
      </div>
      <p class="hint no-print">${copies} label${copies === 1 ? "" : "s"} (50×25mm) — right-click or choose "Save as PDF" in Print.</p>
      ${labelsHtml}
    </body></html>`);
  win.document.close();
  return true;
}
