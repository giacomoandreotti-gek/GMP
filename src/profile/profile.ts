/** Profilo verticale della rotta: terreno lungo la linea, quota di volo, MSA per tratta e zone a rischio. */
import { destination, distanceNm, initialBearing, intermediatePoint } from "../core/geo";
import type { Waypoint } from "../core/types";

const FT_PER_M = 3.280839895;

export interface ProfileOpts {
  /** Passo di campionamento lungo la rotta, NM. */
  stepNm: number;
  /** Semilarghezza del corridoio per l'MSA, NM. */
  corridorNm: number;
  /** Margine minimo sul terreno, ft. */
  clearanceFt: number;
}
export const DEFAULT_PROFILE_OPTS: ProfileOpts = { stepNm: 0.5, corridorNm: 5, clearanceFt: 1000 };

export interface ProfStation { nm: number; lat: number; lon: number; terrFt: number; maxFt: number; altFt: number }
export interface ProfWp { id: string; name: string; nm: number; altFt: number; groundFt: number }
export interface ProfLeg { fromId: string; toId: string; startNm: number; endNm: number; nm: number; msaFt: number }
export interface Profile {
  totalNm: number;
  stations: ProfStation[];
  wps: ProfWp[];
  legs: ProfLeg[];
  /** Intervalli (NM dall'inizio) in cui la quota è sotto terreno + margine. */
  red: { startNm: number; endNm: number }[];
  overallMsaFt: number;
  maxTerrFt: number;
  maxAltFt: number;
}

/** Arrotonda per eccesso alle centinaia di piedi. */
export const ceil100 = (ft: number) => Math.ceil(ft / 100 - 1e-9) * 100;

/** Estrae i bounding box (con margine) necessari per leggere il terreno lungo la rotta. */
export function profileBbox(wps: Pick<Waypoint, "lat" | "lon">[], corridorNm: number) {
  const m = corridorNm / 60 + 0.02;
  return {
    minLat: Math.min(...wps.map((w) => w.lat)) - m, maxLat: Math.max(...wps.map((w) => w.lat)) + m,
    minLon: Math.min(...wps.map((w) => w.lon)) - m * 1.5, maxLon: Math.max(...wps.map((w) => w.lon)) + m * 1.5,
  };
}

/** `elevM(lat, lon)` restituisce la quota del suolo in metri (NaN se il dato manca: trattato come 0). */
export function computeProfile(wps: Waypoint[], elevM: (lat: number, lon: number) => number, opts: ProfileOpts = DEFAULT_PROFILE_OPTS): Profile | null {
  if (wps.length < 2) return null;
  const el = (lat: number, lon: number) => { const v = elevM(lat, lon); return Number.isFinite(v) ? v * FT_PER_M : 0; };
  const step = Math.max(0.05, opts.stepNm);
  const cum: number[] = [0];
  for (let i = 1; i < wps.length; i++) cum.push(cum[i - 1] + distanceNm(wps[i - 1].lat, wps[i - 1].lon, wps[i].lat, wps[i].lon));
  const totalNm = cum[cum.length - 1];
  const wpOut: ProfWp[] = wps.map((w, i) => {
    const g = el(w.lat, w.lon);
    return { id: w.id, name: w.name, nm: cum[i], groundFt: g, altFt: w.altRef === "agl" ? g + w.altFt : w.altFt };
  });
  const offs = [-1, -0.5, 0, 0.5, 1].map((k) => k * opts.corridorNm);
  const stations: ProfStation[] = [];
  for (let i = 0; i < wps.length - 1; i++) {
    const a = wps[i], b = wps[i + 1], len = cum[i + 1] - cum[i];
    const n = Math.max(1, Math.ceil(len / step));
    const brg = initialBearing(a.lat, a.lon, b.lat, b.lon);
    for (let k = i === 0 ? 0 : 1; k <= n; k++) {
      const f = k / n, p = intermediatePoint(a.lat, a.lon, b.lat, b.lon, f);
      const terr = el(p.lat, p.lon);
      let mx = terr;
      if (opts.corridorNm > 0) for (const o of offs) { if (o === 0) continue; const q = destination(p.lat, p.lon, brg + (o < 0 ? -90 : 90), Math.abs(o)); mx = Math.max(mx, el(q.lat, q.lon)); }
      stations.push({ nm: cum[i] + len * f, lat: p.lat, lon: p.lon, terrFt: terr, maxFt: mx, altFt: wpOut[i].altFt + (wpOut[i + 1].altFt - wpOut[i].altFt) * f });
    }
  }
  const legs: ProfLeg[] = [];
  for (let i = 0; i < wps.length - 1; i++) {
    const inLeg = stations.filter((s) => s.nm >= cum[i] - 1e-6 && s.nm <= cum[i + 1] + 1e-6);
    const mx = Math.max(wpOut[i].groundFt, wpOut[i + 1].groundFt, ...inLeg.map((s) => s.maxFt));
    legs.push({ fromId: wps[i].id, toId: wps[i + 1].id, startNm: cum[i], endNm: cum[i + 1], nm: cum[i + 1] - cum[i], msaFt: ceil100(mx + opts.clearanceFt) });
  }
  const red: Profile["red"] = [];
  let open: number | null = null;
  for (const s of stations) {
    const low = s.altFt < s.terrFt + opts.clearanceFt - 1e-6;
    if (low && open === null) open = s.nm;
    if (!low && open !== null) { red.push({ startNm: open, endNm: s.nm }); open = null; }
  }
  if (open !== null) red.push({ startNm: open, endNm: totalNm });
  return {
    totalNm, stations, wps: wpOut, legs, red,
    overallMsaFt: Math.max(...legs.map((l) => l.msaFt)),
    maxTerrFt: Math.max(...stations.map((s) => s.terrFt)),
    maxAltFt: Math.max(...wpOut.map((w) => w.altFt)),
  };
}
