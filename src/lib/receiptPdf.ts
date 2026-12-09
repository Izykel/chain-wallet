/**
 * Builds a one-page PDF receipt by hand (text only, built-in Helvetica), so the download needs no
 * library and no print dialog. Text is encoded as WinAnsi; characters outside it are replaced.
 */

export interface ReceiptRow {
  label: string;
  value: string;
  bold?: boolean;
}

export interface ReceiptPdf {
  title: string;
  headline: string;
  amount: string;
  subline?: string;
  rows: ReceiptRow[];
  footer: string;
}

// Characters WinAnsi has outside Latin-1.
const WIN_ANSI: Record<string, number> = {
  '€': 0x80, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97,
};

const NBSP = new RegExp('[' + String.fromCharCode(0xa0, 0x202f) + ']', 'g');

function encode(text: string): string {
  let out = '';
  for (const ch of text.replace(/≈/g, '~').replace(NBSP, ' ')) {
    const code = ch.codePointAt(0) ?? 63;
    const byte = WIN_ANSI[ch] ?? (code >= 32 && code <= 255 ? code : 63);
    const c = String.fromCharCode(byte);
    out += c === '(' || c === ')' || c === '\\' ? `\\${c}` : c;
  }
  return out;
}

/** Wraps on spaces to roughly `max` characters (Helvetica averages about half an em per character). */
function wrap(text: string, max: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    if (!word) continue;
    if (line && (line + ' ' + word).length > max) {
      lines.push(line);
      line = '';
    }
    let w = word;
    while (w.length > max) {
      if (line) {
        lines.push(line);
        line = '';
      }
      lines.push(w.slice(0, max));
      w = w.slice(max);
    }
    line = line ? `${line} ${w}` : w;
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

function buildPdf(r: ReceiptPdf): Uint8Array {
  const W = 595; // A4 in points
  const H = 842;
  const left = 56;
  const valueX = 190;
  const ops: string[] = [];
  const text = (x: number, y: number, s: string, size: number, bold = false, grey = false) => {
    ops.push(`${grey ? '0.42 0.45 0.5' : '0.07 0.09 0.13'} rg BT /${bold ? 'F2' : 'F1'} ${size} Tf ${x} ${y} Td (${encode(s)}) Tj ET`);
  };
  const rule = (y: number) => ops.push(`0.86 0.88 0.91 RG 0.75 w ${left} ${y} m ${W - left} ${y} l S`);

  let y = H - 72;
  text(left, y, 'Chain Wallet', 12, true);
  text(W - left - r.title.length * 5.6, y, r.title, 12, false, true); // right-aligned (approximate width)
  y -= 18;
  rule(y);
  y -= 44;
  text(left, y, r.headline, 11, false, true);
  y -= 34;
  text(left, y, r.amount, 26, true);
  if (r.subline) {
    y -= 20;
    text(left, y, r.subline, 10, false, true);
  }
  y -= 26;
  rule(y);
  y -= 26;

  for (const row of r.rows) {
    const lines = wrap(row.value, 58);
    text(left, y, row.label, 10, false, true);
    lines.forEach((line, i) => text(valueX, y - i * 15, line, 11, row.bold));
    y -= 15 * lines.length + 13;
  }
  rule(y + 4);
  y -= 22;
  for (const line of wrap(r.footer, 90)) {
    text(left, y, line, 9, false, true);
    y -= 13;
  }

  const content = ops.join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ];

  // Every character is one byte (0-255), so string length equals byte offset.
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((obj, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${obj}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) pdf += `${String(o).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;

  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) bytes[i] = pdf.charCodeAt(i);
  return bytes;
}

/** Builds the receipt PDF and downloads it as `filename`. */
export function downloadReceiptPdf(receipt: ReceiptPdf, filename: string): void {
  const blob = new Blob([buildPdf(receipt)], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
