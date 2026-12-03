/**
 * Lettura e scrittura delle tabelle Lua dei file di missione DCS (`mission`, `dictionary`, `warehouses`, ...).
 *
 * Il testo va passato come "stringa di byte" (decodifica latin1): così qualunque contenuto, anche non UTF-8,
 * torna identico in scrittura. Per leggere un testo umano usare `fromBytes`, per scriverlo `toBytes`.
 * Le tabelle diventano oggetti semplici; le chiavi numeriche Lua ([1], [2]...) diventano chiavi "1", "2"
 * e in scrittura le chiavi fatte solo di cifre tornano numeriche.
 */
export type LuaValue = string | number | boolean | null | LuaTable;
export interface LuaTable { [key: string]: LuaValue }

export const latin1 = (bytes: Uint8Array): string => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return s;
};
export const bytesOfLatin1 = (s: string): Uint8Array => {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 255;
  return out;
};
/** Stringa di byte → testo UTF-8 leggibile. */
export const fromBytes = (s: string): string => new TextDecoder("utf-8").decode(bytesOfLatin1(s));
/** Testo UTF-8 → stringa di byte, da scrivere nelle tabelle. */
export const toBytes = (s: string): string => latin1(new TextEncoder().encode(s));

export class LuaSyntaxError extends Error {}

/** Interpreta `nome = { ... }` e restituisce nome e tabella. */
export function parseLua(text: string): { name: string; value: LuaValue } {
  let i = 0;
  const n = text.length;
  const fail = (msg: string): never => {
    const line = text.slice(0, i).split("\n").length;
    throw new LuaSyntaxError(`Lua non valido alla riga ${line}: ${msg}`);
  };
  const ws = () => {
    while (i < n) {
      const c = text[i];
      if (c === " " || c === "\t" || c === "\r" || c === "\n") i++;
      else if (c === "-" && text[i + 1] === "-") {
        if (text[i + 2] === "[" && text[i + 3] === "[") { const j = text.indexOf("]]", i + 4); i = j < 0 ? n : j + 2; }
        else { const j = text.indexOf("\n", i); i = j < 0 ? n : j; }
      } else break;
    }
  };
  const ident = /[A-Za-z_][A-Za-z0-9_]*/y;
  const number = /-?(?:0[xX][0-9a-fA-F]+|\d+\.?\d*(?:[eE][-+]?\d+)?|\.\d+)/y;

  function str(): string {
    const q = text[i++];
    let out = "";
    while (i < n && text[i] !== q) {
      const c = text[i];
      if (c !== "\\") { out += c; i++; continue; }
      i++;
      const e = text[i];
      if (e >= "0" && e <= "9") {
        let d = ""; while (d.length < 3 && text[i] >= "0" && text[i] <= "9") d += text[i++];
        out += String.fromCharCode(parseInt(d, 10) & 255);
        continue;
      }
      i++;
      switch (e) {
        case "n": out += "\n"; break; case "t": out += "\t"; break; case "r": out += "\r"; break;
        case "a": out += "\x07"; break; case "b": out += "\b"; break; case "f": out += "\f"; break; case "v": out += "\v"; break;
        case "\n": out += "\n"; break;
        default: out += e;
      }
    }
    if (i >= n) fail("stringa non chiusa");
    i++;
    return out;
  }

  function value(): LuaValue {
    ws();
    const c = text[i];
    if (c === "{") return table();
    if (c === '"' || c === "'") return str();
    if (c === "[" && text[i + 1] === "[") { const j = text.indexOf("]]", i); if (j < 0) fail("stringa lunga non chiusa"); const s = text.slice(i + 2, j); i = j + 2; return s; }
    number.lastIndex = i;
    const nm = number.exec(text);
    if (nm && (c === "-" || c === "." || (c >= "0" && c <= "9"))) { i = number.lastIndex; return Number(nm[0]); }
    ident.lastIndex = i;
    const id = ident.exec(text);
    if (!id) return fail(`valore inatteso «${text.slice(i, i + 12)}»`);
    i = ident.lastIndex;
    if (id[0] === "true") return true;
    if (id[0] === "false") return false;
    if (id[0] === "nil") return null;
    return fail(`identificatore non supportato «${id[0]}»`);
  }

  function table(): LuaTable {
    i++; // {
    const t: LuaTable = Object.create(null);
    let pos = 1;
    for (;;) {
      ws();
      if (i >= n) fail("tabella non chiusa");
      if (text[i] === "}") { i++; return t; }
      if (text[i] === "[" && text[i + 1] !== "[") {
        i++;
        const k = value();
        ws(); if (text[i] !== "]") fail("atteso ]"); i++;
        ws(); if (text[i] !== "=") fail("atteso ="); i++;
        t[String(k)] = value();
      } else {
        ident.lastIndex = i;
        const m = ident.exec(text);
        let j = ident.lastIndex;
        if (m) { while (text[j] === " " || text[j] === "\t") j++; }
        if (m && text[j] === "=" && text[j + 1] !== "=") { i = j + 1; t[m[0]] = value(); }
        else t[String(pos++)] = value();
      }
      ws();
      if (text[i] === "," || text[i] === ";") i++;
    }
  }

  ws();
  ident.lastIndex = i;
  const nm = ident.exec(text);
  if (!nm) return fail("atteso un nome di variabile");
  i = ident.lastIndex; ws();
  if (text[i] !== "=") fail("atteso =");
  i++;
  const v = value();
  return { name: nm[0], value: v };
}

const isIntKey = (k: string) => /^-?\d+$/.test(k);
const ident = /^[A-Za-z_][A-Za-z0-9_]*$/;

function qstr(s: string): string {
  let o = '"';
  for (let i = 0; i < s.length; i++) {
    const c = s[i], code = s.charCodeAt(i);
    if (c === "\\") o += "\\\\";
    else if (c === '"') o += '\\"';
    else if (c === "\n") o += "\\n";
    else if (c === "\r") o += "\\r";
    else if (c === "\t") o += "\\t";
    else if (code < 32 || code === 127) o += "\\" + String(code).padStart(3, "0");
    else o += c;
  }
  return o + '"';
}

function ser(v: LuaValue, depth: number, out: string[], path: string) {
  if (v === null) { out.push("nil"); return; }
  if (typeof v === "boolean") { out.push(v ? "true" : "false"); return; }
  if (typeof v === "number") {
    if (!Number.isFinite(v)) throw new Error(`Numero non valido in ${path}`);
    out.push(Object.is(v, -0) ? "0" : String(v)); return;
  }
  if (typeof v === "string") { out.push(qstr(v)); return; }
  const keys = Object.keys(v);
  if (keys.length === 0) { out.push("{}"); return; }
  const ind = "\t".repeat(depth + 1);
  out.push("\n" + "\t".repeat(depth) + "{\n");
  const nums = keys.filter(isIntKey).sort((a, b) => Number(a) - Number(b));
  const strs = keys.filter((k) => !isIntKey(k));
  for (const k of [...nums, ...strs]) {
    if (v[k] === undefined) continue;
    out.push(ind + (isIntKey(k) ? `[${k}]` : `[${qstr(k)}]`) + " = ");
    ser(v[k], depth + 1, out, `${path}.${k}`);
    out.push(",\n");
  }
  out.push("\t".repeat(depth) + "}");
}

/** Serializza `nome = { ... }` in sintassi Lua valida (con tabulazioni, come i file di DCS). */
export function serializeLua(name: string, value: LuaValue): string {
  if (!ident.test(name)) throw new Error("nome variabile non valido");
  const out: string[] = [name + " = "];
  ser(value, 0, out, name);
  out.push("\n");
  return out.join("");
}

// ---- accesso comodo
export const asTable = (v: LuaValue | undefined): LuaTable | null => (v !== null && typeof v === "object" ? v : null);
/** Valori di una tabella-lista Lua ordinati per indice numerico. */
export function listOf(v: LuaValue | undefined): LuaTable[] {
  const t = asTable(v);
  if (!t) return [];
  return Object.keys(t).filter(isIntKey).sort((a, b) => Number(a) - Number(b)).map((k) => t[k]).filter((x): x is LuaTable => x !== null && typeof x === "object");
}
export const numOf = (v: LuaValue | undefined, d = 0): number => (typeof v === "number" && Number.isFinite(v) ? v : d);
export const strOf = (v: LuaValue | undefined, d = ""): string => (typeof v === "string" ? v : d);
