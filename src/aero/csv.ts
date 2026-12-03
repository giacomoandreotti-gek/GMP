/** Lettore CSV (RFC 4180): virgolette, virgole e ritorni a capo dentro i campi. Restituisce oggetti con le intestazioni come chiavi. */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [], field = "", inQ = false;
  const n = text.length;
  for (let i = 0; i < n; i++) {
    const c = text.charCodeAt(i);
    if (inQ) {
      if (c === 34) { if (text.charCodeAt(i + 1) === 34) { field += '"'; i++; } else inQ = false; }
      else field += text[i];
    } else if (c === 34) inQ = true;
    else if (c === 44) { row.push(field); field = ""; }
    else if (c === 10 || c === 13) {
      if (c === 13 && text.charCodeAt(i + 1) === 10) i++;
      row.push(field); field = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else field += text[i];
  }
  if (field !== "" || row.length) { row.push(field); if (row.length > 1 || row[0] !== "") rows.push(row); }
  if (!rows.length) return [];
  const head = rows[0].map((h) => h.replace(/^﻿/, "").trim());
  const out: Record<string, string>[] = new Array(rows.length - 1);
  for (let r = 1; r < rows.length; r++) {
    const o: Record<string, string> = {};
    for (let k = 0; k < head.length; k++) o[head[k]] = rows[r][k] ?? "";
    out[r - 1] = o;
  }
  return out;
}
