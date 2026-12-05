/** Geometria e risoluzione degli hippodrome (holding / orbite). */
import { destination, distanceNm, initialBearing, norm360 } from "../core/geo";
import type { Flight, Holding, Waypoint } from "../core/types";

export interface Resolved { lat: number; lon: number; inboundDeg: number; onStationMin: number; wp?: Waypoint; flight?: Flight }

/** Rotta vera con cui si arriva al waypoint `i` (tratta precedente; per il primo, quella successiva). */
export function inboundCourse(wps: Waypoint[], i: number): number {
  if (wps.length < 2) return 0;
  if (i > 0) return Math.round(initialBearing(wps[i - 1].lat, wps[i - 1].lon, wps[i].lat, wps[i].lon));
  return Math.round(initialBearing(wps[0].lat, wps[0].lon, wps[1].lat, wps[1].lon));
}

/** Posizione/rotta/durata effettive: se agganciato a un waypoint segue quello. Un wpId non più esistente = holding libero. */
export function resolveHolding(h: Holding, flights: Flight[]): Resolved {
  if (h.wpId) for (const f of flights) {
    const i = f.waypoints.findIndex((w) => w.id === h.wpId);
    if (i >= 0) {
      const w = f.waypoints[i];
      return { lat: w.lat, lon: w.lon, inboundDeg: h.autoCourse ? inboundCourse(f.waypoints, i) : h.inboundDeg, onStationMin: w.holdMin, wp: w, flight: f };
    }
  }
  return { lat: h.lat, lon: h.lon, inboundDeg: h.inboundDeg, onStationMin: h.onStationMin };
}

/** Contorno chiuso dell'hippodrome come [lat, lon], con partenza dal fix (primo e ultimo punto: tratto inbound → fix). */
export function holdingPath(fix: { lat: number; lon: number }, inboundDeg: number, legNm: number, widthNm: number, clockwise: boolean, stepDeg = 10): [number, number][] {
  const L = Math.max(0.1, legNm), W = Math.max(0.1, widthNm);
  const dir = clockwise ? 1 : -1, side = inboundDeg + 90 * dir;
  const pt = (p: { lat: number; lon: number }): [number, number] => [p.lat, p.lon];
  const start = destination(fix.lat, fix.lon, inboundDeg + 180, L);
  const arc = (c: { lat: number; lon: number }, b0: number) => {
    const out: [number, number][] = [];
    for (let a = stepDeg; a < 180; a += stepDeg) out.push(pt(destination(c.lat, c.lon, b0 + dir * a, W / 2)));
    return out;
  };
  const c1 = destination(fix.lat, fix.lon, side, W / 2);
  const o1 = destination(fix.lat, fix.lon, side, W);
  const o2 = destination(start.lat, start.lon, side, W);
  const c2 = destination(start.lat, start.lon, side, W / 2);
  return [
    pt(fix),
    ...arc(c1, norm360(side + 180)), pt(o1),
    pt(o2), ...arc(c2, norm360(side)),
    pt(start), pt(fix),
  ];
}

export function pathLengthNm(path: [number, number][]): number {
  let d = 0;
  for (let i = 1; i < path.length; i++) d += distanceNm(path[i - 1][0], path[i - 1][1], path[i][0], path[i][1]);
  return d;
}

/** Punto e prua dopo aver percorso `dNm` lungo il circuito (che si ripete). */
export function pointOnLoop(path: [number, number][], dNm: number): { lat: number; lon: number; headingDeg: number } {
  const total = pathLengthNm(path);
  let d = total > 0 ? ((dNm % total) + total) % total : 0;
  for (let i = 1; i < path.length; i++) {
    const seg = distanceNm(path[i - 1][0], path[i - 1][1], path[i][0], path[i][1]);
    if (seg <= 0) continue;
    if (d <= seg) {
      const f = d / seg;
      return { lat: path[i - 1][0] + (path[i][0] - path[i - 1][0]) * f, lon: path[i - 1][1] + (path[i][1] - path[i - 1][1]) * f, headingDeg: initialBearing(path[i - 1][0], path[i - 1][1], path[i][0], path[i][1]) };
    }
    d -= seg;
  }
  return { lat: path[0][0], lon: path[0][1], headingDeg: 0 };
}

let n = 0;
/** Nuovo holding con valori di default (10×5 NM, virate a destra). */
export function newHolding(lat: number, lon: number, inboundDeg: number, kind: Holding["kind"] = "holding", name?: string): Holding {
  return {
    id: `hd_${Date.now().toString(36)}${(n++).toString(36)}${Math.random().toString(36).slice(2, 4)}`,
    name: name ?? "HOLD", kind, lat, lon, inboundDeg: norm360(Math.round(inboundDeg)), legNm: 10, widthNm: 5, clockwise: true,
    color: kind === "aar" ? "#2ee6a8" : kind === "cap" ? "#ffb020" : kind === "orbit" ? "#c792ea" : "#4cc9f0", onStationMin: 10, locked: false,
  };
}

export const FIG_QUICK: [number, number][] = [[10, 5], [20, 10], [15, 5], [50, 20]];
