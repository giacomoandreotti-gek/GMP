import type { WindLayer } from "./types";
import { norm360 } from "./geo";

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

/** Vento interpolato per quota (componenti vettoriali, non direzione). */
export function windAt(layers: WindLayer[], altFt: number): { dirFromDeg: number; speedKt: number } {
  if (layers.length === 0) return { dirFromDeg: 0, speedKt: 0 };
  const s = [...layers].sort((a, b) => a.altFt - b.altFt);
  if (altFt <= s[0].altFt) return { dirFromDeg: s[0].dirFromDeg, speedKt: s[0].speedKt };
  const last = s[s.length - 1];
  if (altFt >= last.altFt) return { dirFromDeg: last.dirFromDeg, speedKt: last.speedKt };
  let i = 0;
  while (s[i + 1].altFt < altFt) i++;
  const a = s[i], b = s[i + 1];
  const t = (altFt - a.altFt) / (b.altFt - a.altFt);
  const comp = (l: WindLayer) => ({
    u: -l.speedKt * Math.sin(rad(l.dirFromDeg)), // verso est
    v: -l.speedKt * Math.cos(rad(l.dirFromDeg)), // verso nord
  });
  const ca = comp(a), cb = comp(b);
  const u = ca.u + (cb.u - ca.u) * t;
  const v = ca.v + (cb.v - ca.v) * t;
  return { dirFromDeg: norm360(deg(Math.atan2(-u, -v))), speedKt: Math.hypot(u, v) };
}

/** Triangolo del vento: da rotta vera, TAS e vento ricava prua e ground speed. */
export function windTriangle(
  courseTrue: number, tasKt: number, windFromDeg: number, windKt: number,
): { headingTrue: number; gsKt: number; windExceedsTas: boolean } {
  if (windKt === 0) return { headingTrue: courseTrue, gsKt: tasKt, windExceedsTas: false };
  const theta = rad(windFromDeg - courseTrue);
  const cross = windKt * Math.sin(theta);
  if (Math.abs(cross) >= tasKt) {
    return { headingTrue: courseTrue, gsKt: Math.max(30, tasKt - windKt), windExceedsTas: true };
  }
  const wca = Math.asin(cross / tasKt);
  const gs = tasKt * Math.cos(wca) - windKt * Math.cos(theta);
  return {
    headingTrue: norm360(courseTrue + deg(wca)),
    gsKt: Math.max(30, gs),
    windExceedsTas: gs < 30,
  };
}
