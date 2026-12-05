import { fmtSpeed, type SpeedType } from "../core/speed";
import type { Flight, FuelPlan } from "../core/types";
import { flightTimes } from "../core/timing";
import { initialBearing, intermediatePoint } from "../core/geo";
import { pointOnLoop } from "../holding/holding";

const DAY = 1440;
const wrap = (m: number) => ((m % DAY) + DAY) % DAY;

export interface Seg {
  t0: number; t1: number;
  a: { lat: number; lon: number; altFt: number };
  b: { lat: number; lon: number; altFt: number; kias: number; spd?: SpeedType };
  course: number; gsKt: number; hold: boolean;
  /** Se presente, in sosta si percorre questo circuito (holding) alla velocità `loopGs`. */
  loop?: [number, number][]; loopGs?: number;
}
export interface Track { id: string; callsign: string; color: string; count: number; aircraft: string; startMin: number; endMin: number; segs: Seg[] }
export interface Sample { lat: number; lon: number; headingDeg: number; altFt: number; kias: number; spd?: SpeedType; gsKt: number; hold: boolean }

/**
 * Traiettoria temporale di un volo: da decollo (o TOT) a ultimo waypoint, tratta per tratta, con le soste (hold) ai waypoint.
 * Gli orari sono in minuti Zulu "continui" a partire dal primo decollo `s0` (un volo che decolla dopo mezzanotte resta dopo gli altri).
 */
export function buildTrack(f: Flight, plan: FuelPlan, s0: number, loops: Record<string, [number, number][]> = {}): Track | null {
  const w = f.waypoints;
  if (w.length < 2 || plan.legs.length !== w.length - 1) return null;
  const start = s0 + wrap(flightTimes(f, plan).takeoffMin - s0);
  const segs: Seg[] = [];
  let cur = start;
  for (let i = 0; i < w.length - 1; i++) {
    const leg = plan.legs[i], a = w[i], b = w[i + 1];
    segs.push({ t0: cur, t1: cur + leg.timeMin, a: { lat: a.lat, lon: a.lon, altFt: a.altFt }, b: { lat: b.lat, lon: b.lon, altFt: b.altFt, kias: b.kias, spd: b.spd },
      course: leg.headingTrue, gsKt: leg.gsKt, hold: false });
    cur += leg.timeMin;
    if (b.holdMin > 0) {
      segs.push({ t0: cur, t1: cur + b.holdMin, a: { lat: b.lat, lon: b.lon, altFt: b.altFt }, b: { lat: b.lat, lon: b.lon, altFt: b.altFt, kias: b.kias, spd: b.spd }, course: leg.headingTrue, gsKt: 0, hold: true, ...(loops[b.id] ? { loop: loops[b.id], loopGs: leg.gsKt } : {}) });
      cur += b.holdMin;
    }
  }
  return { id: f.id, callsign: f.callsign, color: f.color, count: f.count || 1, aircraft: f.aircraftId, startMin: start, endMin: cur, segs };
}

/** Intervallo [primo decollo, ultimo arrivo] dell'insieme delle tracce. */
export function trackRange(tracks: Track[]): [number, number] | null {
  if (!tracks.length) return null;
  return [Math.min(...tracks.map((t) => t.startMin)), Math.max(...tracks.map((t) => t.endMin))];
}

/** Primo decollo tra i voli (riferimento per gli orari continui). */
export function firstTakeoff(flights: { flight: Flight; plan: FuelPlan }[]): number {
  const t = flights.filter((v) => v.flight.waypoints.length >= 2).map((v) => flightTimes(v.flight, v.plan).takeoffMin);
  return t.length ? Math.min(...t) : 0;
}

/** Posizione, prua e quota al minuto `t`; null prima del decollo e dopo l'arrivo. */
export function sampleTrack(tr: Track, t: number): Sample | null {
  if (t < tr.startMin || t > tr.endMin) return null;
  const seg = tr.segs.find((s) => t >= s.t0 && t <= s.t1) ?? tr.segs[tr.segs.length - 1];
  const dur = seg.t1 - seg.t0;
  if (seg.hold && seg.loop && seg.loopGs) {
    const q = pointOnLoop(seg.loop, (seg.loopGs * (t - seg.t0)) / 60);
    return { lat: q.lat, lon: q.lon, headingDeg: q.headingDeg, altFt: seg.a.altFt, kias: seg.b.kias, spd: seg.b.spd, gsKt: seg.loopGs, hold: true };
  }
  const f = dur > 0 ? Math.min(1, Math.max(0, (t - seg.t0) / dur)) : 1;
  const p = intermediatePoint(seg.a.lat, seg.a.lon, seg.b.lat, seg.b.lon, f);
  const altFt = seg.a.altFt + (seg.b.altFt - seg.a.altFt) * f;
  const ahead = intermediatePoint(seg.a.lat, seg.a.lon, seg.b.lat, seg.b.lon, Math.min(1, f + 0.02));
  const same = Math.abs(ahead.lat - p.lat) + Math.abs(ahead.lon - p.lon) < 1e-9;
  const headingDeg = seg.hold || same ? seg.course : initialBearing(p.lat, p.lon, seg.b.lat, seg.b.lon);
  return { lat: p.lat, lon: p.lon, headingDeg, altFt, kias: seg.b.kias, spd: seg.b.spd, gsKt: seg.gsKt, hold: seg.hold };
}

const fmtAlt = (ft: number) => (ft >= 18000 ? `FL${String(Math.round(ft / 1000) * 10).padStart(3, "0")}` : `${Math.round(ft / 100) * 100} ft`);

export type LabelMode = "full" | "name" | "none";
export function rehearsalFeatures(tracks: Track[], t: number, labels: LabelMode, onlyId?: string | null): GeoJSON.Feature[] {
  const out: GeoJSON.Feature[] = [];
  for (const tr of tracks) {
    if (onlyId && tr.id !== onlyId) continue;
    const s = sampleTrack(tr, t);
    if (!s) continue;
    const name = tr.count > 1 ? `${tr.callsign} ×${tr.count}` : tr.callsign;
    const label = labels === "none" ? "" : labels === "name" ? name : `${name}\n${fmtAlt(s.altFt)} · ${fmtSpeed(s.spd, s.kias)}${s.hold ? " · HOLD" : ""}`;
    out.push({ type: "Feature", properties: { id: tr.id, color: tr.color, hdg: s.headingDeg, label }, geometry: { type: "Point", coordinates: [s.lon, s.lat] } });
  }
  return out;
}
