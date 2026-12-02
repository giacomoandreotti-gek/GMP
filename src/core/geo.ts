export const EARTH_RADIUS_NM = 3440.065;
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

export const norm360 = (d: number) => ((d % 360) + 360) % 360;

/** Distanza ortodromica in miglia nautiche (haversine). */
export function distanceNm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_NM * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Rotta iniziale vera (0-360) lungo l'ortodromica. */
export function initialBearing(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const p1 = rad(lat1), p2 = rad(lat2), dl = rad(lon2 - lon1);
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return norm360(deg(Math.atan2(y, x)));
}

/** Punto alla frazione f (0-1) dell'ortodromica tra due punti. */
export function intermediatePoint(
  lat1: number, lon1: number, lat2: number, lon2: number, f: number,
): { lat: number; lon: number } {
  const d = distanceNm(lat1, lon1, lat2, lon2) / EARTH_RADIUS_NM;
  if (d === 0) return { lat: lat1, lon: lon1 };
  const a = Math.sin((1 - f) * d) / Math.sin(d);
  const b = Math.sin(f * d) / Math.sin(d);
  const p1 = rad(lat1), l1 = rad(lon1), p2 = rad(lat2), l2 = rad(lon2);
  const x = a * Math.cos(p1) * Math.cos(l1) + b * Math.cos(p2) * Math.cos(l2);
  const y = a * Math.cos(p1) * Math.sin(l1) + b * Math.cos(p2) * Math.sin(l2);
  const z = a * Math.sin(p1) + b * Math.sin(p2);
  return { lat: deg(Math.atan2(z, Math.hypot(x, y))), lon: deg(Math.atan2(y, x)) };
}

/** Punti dell'ortodromica per disegnarla sulla mappa (lon, lat). */
export function greatCircleLine(
  lat1: number, lon1: number, lat2: number, lon2: number, steps = 32,
): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const p = intermediatePoint(lat1, lon1, lat2, lon2, i / steps);
    out.push([p.lon, p.lat]);
  }
  return out;
}

/** Punto raggiunto partendo da (lat,lon) con rotta vera `brgDeg` per `distNm` miglia. */
export function destination(lat: number, lon: number, brgDeg: number, distNm: number): { lat: number; lon: number } {
  const d = distNm / EARTH_RADIUS_NM, b = rad(brgDeg), p1 = rad(lat), l1 = rad(lon);
  const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(b));
  const l2 = l1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
  return { lat: deg(p2), lon: ((deg(l2) + 540) % 360) - 180 };
}

/** Poligono chiuso (lon, lat) che approssima un cerchio di raggio `rNm`. */
export function circlePolygon(lat: number, lon: number, rNm: number, steps = 64): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const p = destination(lat, lon, (i / steps) * 360, rNm);
    out.push([p.lon, p.lat]);
  }
  return out;
}

/** Rotta (vera, DAL punto di riferimento verso il punto) e distanza, come si legge dal bullseye. */
export function fromReference(refLat: number, refLon: number, lat: number, lon: number): { brgDeg: number; distNm: number } {
  return { brgDeg: initialBearing(refLat, refLon, lat, lon), distNm: distanceNm(refLat, refLon, lat, lon) };
}

/** Rotta magnetica da rotta vera (variazione positiva a est). */
export const toMagnetic = (trueDeg: number, magVarDeg: number) => norm360(trueDeg - magVarDeg);
