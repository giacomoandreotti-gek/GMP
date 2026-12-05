import { fmtSpeed } from "./speed";
import type { Flight, FuelPlan, FuelUnit, Mission } from "./types";
import { WP_KINDS, THREAT_KINDS, ZONE_KINDS, POINT_KINDS } from "./types";
import type { FlightTimes } from "./timing";
import { fmtClock } from "./timing";
import { formatCoord, type CoordFormat } from "./coords";
import { distanceNm, fromReference, toMagnetic } from "./geo";
import { aircraftOrDefault } from "./aircraft";

/** Dimensioni pagina in pixel (3:4 verticale: formato adatto alle immagini kneeboard di DCS). */
export const PAGE_W = 1536;
export const PAGE_H = 2048;

export interface Column { title: string; w: number; align?: "l" | "r" | "c" }
export type Block =
  | { type: "kv"; rows: [string, string][]; cols?: number }
  | { type: "table"; columns: Column[]; rows: { cells: string[]; tone?: "ok" | "joker" | "bingo" | "empty" }[] }
  | { type: "text"; text: string; tone?: "warn" }
  | { type: "heading"; text: string };
export interface Page { title: string; subtitle: string; blocks: Block[]; footer: string }

export interface KneeboardInput {
  mission: Mission;
  flight: Flight;
  plan: FuelPlan;
  times: FlightTimes;
  unit: FuelUnit;
  coordFormat: CoordFormat;
}

const LB_PER_KG = 2.2046226218;
const fuel = (lb: number, u: FuelUnit) => String(Math.round(u === "kg" ? lb / LB_PER_KG : lb));
const brg = (d: number) => String(Math.round(d) % 360 || 360).padStart(3, "0");
const ROWS_FIRST = 18, ROWS_NEXT = 26;

function chunk<T>(a: T[], first: number, next: number): T[][] {
  if (a.length === 0) return [[]];
  const out: T[][] = [a.slice(0, first)];
  for (let i = first; i < a.length; i += next) out.push(a.slice(i, i + next));
  return out;
}

/** Costruisce le pagine (dati, non grafica) per un volo: brief, rotta, minacce e zone. */
export function buildPages(inp: KneeboardInput): Page[] {
  const { mission: m, flight: f, plan, times, unit, coordFormat } = inp;
  const ac = aircraftOrDefault(f.aircraftId);
  const u = unit;
  const foot = `${m.name} · ${f.callsign} · GMPS`;
  const pages: Page[] = [];

  // --- Brief
  const first = f.waypoints[0], last = f.waypoints[f.waypoints.length - 1];
  const tot = f.totWaypointId ? f.waypoints.find((w) => w.id === f.totWaypointId) : undefined;
  const brief: Block[] = [
    { type: "kv", cols: 2, rows: [
      ["Callsign", `${f.callsign} ×${f.count}`],
      ["Velivolo", ac?.name ?? f.aircraftId],
      ["Decollo", fmtClock(times.takeoffMin)],
      ["TOT", tot && times.totClockMin !== null ? `${fmtClock(times.totClockMin)} su ${tot.name}` : "—"],
      ["Distanza", `${Math.round(plan.totalDistNm)} nm`],
      ["Tempo di volo", `${Math.floor(plan.totalTimeMin / 60)}h${String(Math.round(plan.totalTimeMin % 60)).padStart(2, "0")}`],
    ] },
    { type: "heading", text: `Carburante (${u}, per velivolo)` },
    { type: "kv", cols: 2, rows: [
      ["Iniziale", fuel(f.startFuelLb, u)], ["Al decollo", fuel(f.takeoffLb, u)],
      ["JOKER", fuel(f.jokerLb, u)], ["BINGO", fuel(f.bingoLb, u)],
      ["Consumo previsto", fuel(plan.totalFuelUsedLb, u)], ["Atterraggio", plan.landingFuelLb <= 0 ? "VUOTO" : fuel(plan.landingFuelLb, u)],
    ] },
  ];
  if (f.loadout.trim()) brief.push({ type: "heading", text: "Armamento / carico" }, { type: "text", text: f.loadout.trim() });
  if (f.radios.length)
    brief.push({ type: "heading", text: "Radio" }, { type: "kv", cols: 2, rows: f.radios.map((r) => [r.name || "—", r.freq || "—"]) });
  if (m.bullseye)
    brief.push({ type: "heading", text: "Bullseye" }, { type: "kv", cols: 1, rows: [[m.bullseye.name, formatCoord(m.bullseye.lat, m.bullseye.lon, coordFormat)]] });
  if (m.wind.length)
    brief.push({ type: "heading", text: "Vento (da)" }, { type: "kv", cols: 3, rows: m.wind.map((w) => [`${w.altFt} ft`, `${brg(w.dirFromDeg)}° / ${Math.round(w.speedKt)} kt`] as [string, string]) });
  if (plan.warnings.length) brief.push({ type: "heading", text: "Avvisi" }, ...plan.warnings.map((w) => ({ type: "text" as const, text: `• ${w}`, tone: "warn" as const })));
  if (ac?.approximate) brief.push({ type: "text", text: "Dati di consumo STIMATI: non usare per voli reali.", tone: "warn" });
  pages.push({ title: m.name, subtitle: `BRIEF · ${f.callsign}${first && last ? ` · ${first.name} → ${last.name}` : ""}`, blocks: brief, footer: foot });

  // --- Rotta
  const legBy = new Map(plan.legs.map((l) => [l.toId, l]));
  const fuelBy = new Map(plan.perWaypoint.map((p) => [p.id, p]));
  const rows = f.waypoints.map((w, i) => {
    const l = legBy.get(w.id), pf = fuelBy.get(w.id);
    const kind = WP_KINDS.find((k) => k.id === w.kind)?.short ?? "";
    const clock = times.clock.get(w.id);
    const be = m.bullseye ? fromReference(m.bullseye.lat, m.bullseye.lon, w.lat, w.lon) : null;
    return { tone: pf?.status, cells: [
      String(i + 1), `${w.name} (${kind})`, formatCoord(w.lat, w.lon, coordFormat),
      `${w.altFt}${w.altRef === "agl" ? " AGL" : ""}`, i === 0 ? "—" : fmtSpeed(w.spd, w.kias),
      l ? brg(toMagnetic(l.courseTrue, m.magVarDeg)) : "—", l ? String(Math.round(l.distNm)) : "—",
      clock !== undefined ? fmtClock(clock) : "—", pf ? (pf.status === "empty" ? "VUOTO" : fuel(pf.fuelRemainingLb, u)) : "—",
      be ? `${brg(toMagnetic(be.brgDeg, m.magVarDeg))}/${Math.round(be.distNm)}` : "—",
    ] };
  });
  const columns: Column[] = [
    { title: "#", w: 50, align: "c" }, { title: "Nome", w: 190 }, { title: "Coordinate", w: 380 },
    { title: "Quota", w: 100, align: "r" }, { title: "Velocità", w: 90, align: "r" },
    { title: "Rotta°M", w: 110, align: "c" }, { title: "nm", w: 70, align: "r" },
    { title: "ETA", w: 130, align: "c" }, { title: `Fuel ${u}`, w: 130, align: "r" }, { title: "BULL", w: 130, align: "c" },
  ];
  chunk(rows, ROWS_FIRST, ROWS_NEXT).forEach((part, i, all) =>
    pages.push({ title: m.name, subtitle: `ROTTA · ${f.callsign}${all.length > 1 ? ` (${i + 1}/${all.length})` : ""}`, blocks: [
      { type: "table", columns, rows: part },
      ...(i === all.length - 1 ? [{ type: "text" as const, text: `Rotte magnetiche (variazione ${m.magVarDeg >= 0 ? "+" : ""}${m.magVarDeg}°). Fuel = residuo all'arrivo sul punto.` }] : []),
    ], footer: foot }));

  // --- Minacce e zone
  if (m.threats.length || m.zones.length) {
    const blocks: Block[] = [];
    if (m.threats.length) blocks.push({ type: "heading", text: "Minacce" }, { type: "table",
      columns: [{ title: "Nome", w: 300 }, { title: "Tipo", w: 230 }, { title: "Raggio nm", w: 150, align: "r" }, { title: "Coordinate", w: 420 }, { title: "BULL", w: 150, align: "c" }],
      rows: m.threats.slice(0, 20).map((t) => {
        const be = m.bullseye ? fromReference(m.bullseye.lat, m.bullseye.lon, t.lat, t.lon) : null;
        return { cells: [t.name, THREAT_KINDS.find((k) => k.id === t.kind)?.label ?? t.kind, String(t.rangeNm),
          formatCoord(t.lat, t.lon, coordFormat), be ? `${brg(toMagnetic(be.brgDeg, m.magVarDeg))}/${Math.round(be.distNm)}` : "—"] };
      }) });
    if (m.zones.length) blocks.push({ type: "heading", text: "Zone" }, { type: "table",
      columns: [{ title: "Nome", w: 400 }, { title: "Tipo", w: 260 }, { title: "Vertici", w: 150, align: "r" }, { title: "Centro", w: 440 }],
      rows: m.zones.slice(0, 20).map((z) => {
        const c: [number, number] = [z.points.reduce((s, p) => s + p[0], 0) / z.points.length, z.points.reduce((s, p) => s + p[1], 0) / z.points.length];
        return { cells: [z.name, ZONE_KINDS.find((k) => k.id === z.kind)?.label ?? z.kind, String(z.points.length), formatCoord(c[0], c[1], coordFormat)] };
      }) });
    pages.push({ title: m.name, subtitle: "MINACCE E ZONE", blocks, footer: foot });
  }
  if (m.points.length) {
    const rows = m.points.map((t) => {
      const be = m.bullseye ? fromReference(m.bullseye.lat, m.bullseye.lon, t.lat, t.lon) : null;
      return { cells: [t.name, POINT_KINDS.find((k) => k.id === t.kind)?.label ?? t.kind, formatCoord(t.lat, t.lon, coordFormat),
        be ? `${brg(toMagnetic(be.brgDeg, m.magVarDeg))}/${Math.round(be.distNm)}` : "—", t.notes] };
    });
    const cols: Column[] = [{ title: "Nome", w: 200 }, { title: "Tipo", w: 220 }, { title: "Coordinate", w: 380 }, { title: "BULL", w: 130, align: "c" }, { title: "Note", w: 470 }];
    chunk(rows, ROWS_FIRST + 4, ROWS_NEXT).forEach((part, i, all) =>
      pages.push({ title: m.name, subtitle: `PUNTI${all.length > 1 ? ` (${i + 1}/${all.length})` : ""}`, blocks: [{ type: "table", columns: cols, rows: part }], footer: foot }));
  }
  return pages;
}

// ---------------------------------------------------------------- disegno su canvas

const C = { bg: "#f4f1e8", ink: "#15191d", mute: "#59636e", line: "#b8b2a2", head: "#1d3a52", headInk: "#f4f1e8", band: "#ebe7da",
  joker: "#fff0b8", bingo: "#ffd2a8", empty: "#ffb3b3", warn: "#9a3412" };
const FONT = "system-ui, 'Segoe UI', Arial, sans-serif";
const MONO = "ui-monospace, Consolas, 'Courier New', monospace";

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/)) {
      const t = line ? `${line} ${word}` : word;
      if (ctx.measureText(t).width > maxW && line) { out.push(line); line = word; } else line = t;
    }
    out.push(line);
  }
  return out;
}

/** Disegna una pagina su un canvas PAGE_W×PAGE_H. Non dipende dal DOM: funziona anche su OffscreenCanvas. */
export function renderPage(ctx: CanvasRenderingContext2D, page: Page, n: number, total: number) {
  const M = 60;
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  ctx.textBaseline = "alphabetic";
  // testata
  ctx.fillStyle = C.head; ctx.fillRect(0, 0, PAGE_W, 150);
  ctx.fillStyle = C.headInk; ctx.font = `bold 58px ${FONT}`; ctx.textAlign = "left";
  ctx.fillText(page.title.slice(0, 40), M, 72);
  ctx.font = `34px ${FONT}`; ctx.fillText(page.subtitle.slice(0, 70), M, 122);
  let y = 200;
  const W = PAGE_W - 2 * M;

  for (const b of page.blocks) {
    if (b.type === "heading") {
      y += 18; ctx.fillStyle = C.head; ctx.font = `bold 38px ${FONT}`; ctx.textAlign = "left"; ctx.fillText(b.text, M, y);
      ctx.fillStyle = C.line; ctx.fillRect(M, y + 12, W, 3); y += 52;
    } else if (b.type === "kv") {
      const cols = b.cols ?? 2, cw = W / cols, rh = 64;
      b.rows.forEach(([k, v], i) => {
        const cx = M + (i % cols) * cw, cy = y + Math.floor(i / cols) * rh;
        if (Math.floor(i / cols) % 2 === 0) { ctx.fillStyle = C.band; ctx.fillRect(cx, cy - 44, cw - 10, rh - 4); }
        ctx.fillStyle = C.mute; ctx.font = `30px ${FONT}`; ctx.textAlign = "left"; ctx.fillText(k, cx + 12, cy);
        ctx.fillStyle = C.ink; ctx.font = `bold 34px ${FONT}`; ctx.textAlign = "right";
        ctx.fillText(v.slice(0, 34), cx + cw - 24, cy);
      });
      y += Math.ceil(b.rows.length / cols) * rh + 14;
    } else if (b.type === "text") {
      ctx.font = `32px ${FONT}`; ctx.fillStyle = b.tone === "warn" ? C.warn : C.ink; ctx.textAlign = "left";
      for (const line of wrapText(ctx, b.text, W)) { ctx.fillText(line, M, y); y += 44; }
      y += 8;
    } else {
      const scale = W / b.columns.reduce((s, c) => s + c.w, 0);
      const xs: number[] = []; let acc = M;
      for (const c of b.columns) { xs.push(acc); acc += c.w * scale; }
      const rh = 70;
      ctx.fillStyle = C.head; ctx.fillRect(M, y - 44, W, 62);
      ctx.fillStyle = C.headInk; ctx.font = `bold 28px ${FONT}`;
      const put = (text: string, i: number, mono: boolean) => {
        const c = b.columns[i], w = c.w * scale, al = c.align ?? "l";
        ctx.textAlign = al === "r" ? "right" : al === "c" ? "center" : "left";
        const x = al === "r" ? xs[i] + w - 10 : al === "c" ? xs[i] + w / 2 : xs[i] + 10;
        let t = text;
        while (t.length > 1 && ctx.measureText(t).width > w - 14) t = t.slice(0, -1);
        ctx.fillText(t, x, mono ? y + 0 : y);
      };
      b.columns.forEach((c, i) => put(c.title, i, false));
      y += rh - 8;
      b.rows.forEach((r, ri) => {
        const fill = r.tone === "joker" ? C.joker : r.tone === "bingo" ? C.bingo : r.tone === "empty" ? C.empty : ri % 2 ? C.band : "transparent";
        if (fill !== "transparent") { ctx.fillStyle = fill; ctx.fillRect(M, y - 44, W, rh - 4); }
        ctx.fillStyle = C.ink; ctx.font = `30px ${FONT}`;
        r.cells.forEach((cell, i) => { ctx.font = i === 2 ? `26px ${MONO}` : `30px ${FONT}`; put(cell, i, false); });
        y += rh;
      });
      y += 20;
    }
  }
  // piè di pagina
  ctx.fillStyle = C.line; ctx.fillRect(M, PAGE_H - 90, W, 2);
  ctx.fillStyle = C.mute; ctx.font = `26px ${FONT}`; ctx.textAlign = "left"; ctx.fillText(page.footer.slice(0, 80), M, PAGE_H - 44);
  ctx.textAlign = "right"; ctx.fillText(`${n}/${total}`, PAGE_W - M, PAGE_H - 44);
}

export async function renderPagesToBlobs(pages: Page[], type: "image/png" | "image/jpeg" = "image/png", quality = 0.92): Promise<Blob[]> {
  const out: Blob[] = [];
  for (let i = 0; i < pages.length; i++) {
    const c = new OffscreenCanvas(PAGE_W, PAGE_H);
    renderPage(c.getContext("2d") as unknown as CanvasRenderingContext2D, pages[i], i + 1, pages.length);
    out.push(await c.convertToBlob({ type, quality }));
  }
  return out;
}
