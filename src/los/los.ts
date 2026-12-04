/**
 * Visibilità radar/ottica (LOS) di una minaccia sul terreno, con curvatura terrestre (raggio effettivo 4/3).
 * Su ogni azimut si campiona il profilo del terreno; un bersaglio a distanza d e quota z è visibile se la
 * visuale dall'emettitore non incontra nessun rilievo più vicino. Funzioni pure: il terreno arriva da `elev`.
 */
export const FT = 0.3048;
export const NM = 1852;
const R_EARTH = 6371008.8;
const RE_EFF = (R_EARTH * 4) / 3;
const D2R = Math.PI / 180;

/** Punto a distanza `d` metri lungo l'azimut `az` (gradi) – sfera. Ritorna [lon, lat]. */
export function destM(lat: number, lon: number, az: number, d: number): [number, number] {
  const δ = d / R_EARTH, θ = az * D2R, φ1 = lat * D2R, λ1 = lon * D2R;
  const φ2 = Math.asin(Math.sin(φ1) * Math.cos(δ) + Math.cos(φ1) * Math.sin(δ) * Math.cos(θ));
  const λ2 = λ1 + Math.atan2(Math.sin(θ) * Math.sin(δ) * Math.cos(φ1), Math.cos(δ) - Math.sin(φ1) * Math.sin(φ2));
  return [((((λ2 / D2R) + 540) % 360) - 180), φ2 / D2R];
}

export interface LosParams {
  lat: number; lon: number; rangeM: number;
  /** altezza dell'antenna/emettitore sopra il suolo (m) */
  emitterAglM?: number;
  elev: (lat: number, lon: number) => number;
  azimuths?: number;
}
export interface LosModel {
  lat: number; lon: number; rangeM: number; azN: number; step: number; n: number;
  /** quota del suolo sotto l'emettitore (m) e dell'antenna (m) */
  z0: number; h0: number;
  ground: Float32Array; // azN × (n+1)
  maxTan: Float32Array; // massimo della tangente d'elevazione dei rilievi PRIMA di ogni campione
}

export function computeLos(p: LosParams): LosModel {
  const azN = p.azimuths ?? 360;
  const step = Math.max(100, p.rangeM / 600);
  const n = Math.max(1, Math.ceil(p.rangeM / step));
  const z0 = p.elev(p.lat, p.lon);
  const h0 = z0 + (p.emitterAglM ?? 10);
  const ground = new Float32Array(azN * (n + 1));
  const maxTan = new Float32Array(azN * (n + 1));
  for (let a = 0; a < azN; a++) {
    const az = (a * 360) / azN, o = a * (n + 1);
    let mx = -Infinity;
    ground[o] = z0; maxTan[o] = -Infinity;
    for (let k = 1; k <= n; k++) {
      const d = k * step;
      const [lo, la] = destM(p.lat, p.lon, az, d);
      const g = p.elev(la, lo);
      ground[o + k] = g;
      maxTan[o + k] = mx;
      const t = (g - (d * d) / (2 * RE_EFF) - h0) / d;
      if (t > mx) mx = t;
    }
  }
  return { lat: p.lat, lon: p.lon, rangeM: p.rangeM, azN, step, n, z0, h0, ground, maxTan };
}

/** Il bersaglio a quota assoluta `zt` (m) al campione k dell'azimut a è visibile dall'emettitore? */
export function visibleAt(m: LosModel, a: number, k: number, zt: number): boolean {
  if (k <= 0) return true;
  const d = k * m.step;
  const t = (zt - (d * d) / (2 * RE_EFF) - m.h0) / d;
  return t >= m.maxTan[a * (m.n + 1) + k] - 1e-9;
}

/** Per ogni azimut, gli intervalli di distanza (m) in cui un bersaglio a `aglM` sopra il suolo è visibile. */
export function visibleIntervals(m: LosModel, aglM: number): [number, number][][] {
  const out: [number, number][][] = [];
  for (let a = 0; a < m.azN; a++) {
    const list: [number, number][] = [];
    let start = -1;
    const o = a * (m.n + 1);
    for (let k = 0; k <= m.n; k++) {
      const v = visibleAt(m, a, k, m.ground[o + k] + aglM);
      if (v && start < 0) start = k;
      if ((!v || k === m.n) && start >= 0) {
        const end = v ? k : k - 1;
        list.push([Math.max(0, (start - (start === 0 ? 0 : 0.5)) * m.step), Math.min(m.rangeM, (end + (end === m.n ? 0 : 0.5)) * m.step)]);
        start = -1;
      }
    }
    out.push(list);
  }
  return out;
}

/** Superficie visibile come MultiPolygon di spicchi (lon,lat), leggermente sovrapposti per non lasciare fessure. */
export function visiblePolygons(m: LosModel, aglM: number): GeoJSON.Position[][][] {
  const iv = visibleIntervals(m, aglM);
  const hw = (360 / m.azN) / 2 * 1.06;
  const polys: GeoJSON.Position[][][] = [];
  for (let a = 0; a < m.azN; a++) {
    const az = (a * 360) / m.azN;
    for (const [d0, d1] of iv[a]) {
      if (d1 - d0 < m.step * 0.25) continue;
      const ring: GeoJSON.Position[] = [];
      if (d0 <= 0) ring.push([m.lon, m.lat]); else ring.push(destM(m.lat, m.lon, az - hw, d0), destM(m.lat, m.lon, az + hw, d0));
      ring.push(destM(m.lat, m.lon, az + hw, d1), destM(m.lat, m.lon, az - hw, d1));
      ring.push(ring[0]);
      polys.push([ring]);
    }
  }
  return polys;
}

/**
 * Quota della cupola (ft sopra l'emettitore) alla distanza d (m): mezza sfera con il vertice al centro
 * (pari al raggio, al massimo `capFt`) che scende a zero sul bordo. Se il tetto è inferiore al raggio la sfera si schiaccia (semi-ellissoide).
 */
export function domeHeightFt(rangeM: number, dM: number, capFt: number): number {
  const R = rangeM / FT, apex = Math.min(R, capFt);
  const x = Math.min(1, Math.max(0, dM / FT / R));
  return apex * Math.sqrt(1 - x * x);
}
export const DOME_MAX_FT = 90000;
export const DOME_RINGS = 20;
export const domeCap = (ceilingFt: number | undefined) => Math.min(DOME_MAX_FT, ceilingFt && ceilingFt > 0 ? ceilingFt : DOME_MAX_FT);

export interface DomeCell {
  ring: GeoJSON.Position[]; centre: [number, number]; // lon, lat
  /** quote assolute (m): suolo sotto la cella, limite inferiore visibile (>= suolo), sommità della cupola */
  groundM: number; floorM: number; topM: number;
}

/** Profilo a gradini della cupola: per ogni anello distanza interna/esterna e quota della superficie (m sopra il sito). */
export function domeShells(rangeM: number, capFt: number, rings = DOME_RINGS) {
  const out: { r0: number; r1: number; topM: number; mid: number }[] = [];
  for (let i = 0; i < rings; i++) {
    const r0 = (rangeM * i) / rings, r1 = (rangeM * (i + 1)) / rings, mid = (r0 + r1) / 2;
    out.push({ r0, r1, mid, topM: domeHeightFt(rangeM, mid, capFt) * FT });
  }
  return out;
}

/** Quota minima (m MSL) sopra la quale un bersaglio a distanza k·step sull'azimut a è visibile. */
export function floorAt(m: LosModel, a: number, k: number): number {
  const g = m.ground[a * (m.n + 1) + k];
  if (k <= 0) return g;
  const d = k * m.step, mt = m.maxTan[a * (m.n + 1) + k];
  if (!Number.isFinite(mt)) return g;
  return Math.max(g, m.h0 + mt * d + (d * d) / (2 * RE_EFF));
}

/**
 * Celle (spicchio × anello) del volume d'ingaggio: dal limite inferiore imposto dal terreno
 * fino alla superficie della cupola. Le celle interamente sotto il terreno/ombra sono scartate.
 */
export function domeCells(m: LosModel, capFt: number, sectors = 60, rings = DOME_RINGS): DomeCell[] {
  const cells: DomeCell[] = [];
  const shells = domeShells(m.rangeM, capFt, rings);
  for (let s = 0; s < sectors; s++) {
    const a0 = (s * 360) / sectors, a1 = ((s + 1) * 360) / sectors, ac = (a0 + a1) / 2;
    const a = Math.round(ac / (360 / m.azN)) % m.azN;
    for (const sh of shells) {
      const k = Math.min(m.n, Math.max(1, Math.round(sh.mid / m.step)));
      const topM = m.z0 + sh.topM, groundM = m.ground[a * (m.n + 1) + k], floorM = floorAt(m, a, k);
      if (topM - floorM < 50) continue; // tutta la cella è nell'ombra del terreno
      const ring: GeoJSON.Position[] = [];
      const sub = 3;
      for (let j = 0; j <= sub; j++) ring.push(sh.r0 === 0 ? [m.lon, m.lat] : destM(m.lat, m.lon, a0 + ((a1 - a0) * j) / sub, sh.r0));
      for (let j = sub; j >= 0; j--) ring.push(destM(m.lat, m.lon, a0 + ((a1 - a0) * j) / sub, sh.r1));
      ring.push(ring[0]);
      cells.push({ ring, centre: destM(m.lat, m.lon, ac, sh.mid), groundM, floorM, topM });
    }
  }
  return cells;
}
