/** Scrittore PDF minimale: una pagina per immagine JPEG (DCTDecode), senza dipendenze. */
export interface PdfImage { jpeg: Uint8Array; width: number; height: number }

export function buildPdf(images: PdfImage[], pageW = 432, pageH = 576, title = "GMPS"): Uint8Array {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let pos = 0;
  const push = (d: Uint8Array | string) => { const b = typeof d === "string" ? enc.encode(d) : d; chunks.push(b); pos += b.length; };
  const obj = (n: number, body: Uint8Array | string, dict?: string) => {
    offsets[n] = pos;
    if (dict === undefined) { push(`${n} 0 obj\n`); push(body); push("\nendobj\n"); }
    else { push(`${n} 0 obj\n<< ${dict} /Length ${(body as Uint8Array).length} >>\nstream\n`); push(body); push("\nendstream\nendobj\n"); }
  };
  push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  // 1 catalogo, 2 pagine, 3 info; per pagina i: pagina=4+3i, contenuto=5+3i, immagine=6+3i
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  obj(2, `<< /Type /Pages /Count ${images.length} /Kids [${images.map((_, i) => `${4 + 3 * i} 0 R`).join(" ")}] >>`);
  obj(3, `<< /Title (${title.replace(/[()\\]/g, "").replace(/[^\x20-\x7E]/g, "?")}) /Producer (Gek Mission Planning Station) >>`);
  images.forEach((im, i) => {
    const p = 4 + 3 * i;
    obj(p, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 ${p + 2} 0 R >> >> /Contents ${p + 1} 0 R >>`);
    obj(p + 1, enc.encode(`q ${pageW} 0 0 ${pageH} 0 0 cm /Im0 Do Q`), "");
    obj(p + 2, im.jpeg, `/Type /XObject /Subtype /Image /Width ${im.width} /Height ${im.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`);
  });
  const n = 4 + 3 * images.length;
  const xref = pos;
  push(`xref\n0 ${n}\n0000000000 65535 f \n`);
  for (let i = 1; i < n; i++) push(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
  push(`trailer\n<< /Size ${n} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(pos); let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}
