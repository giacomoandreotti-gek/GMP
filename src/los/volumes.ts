/** Geometrie GeoJSON per la mappa: area visibile 2D delle minacce, cupole 3D e cilindri delle ROZ. */
import type { Threat, Zone } from "../core/types";
import { DEFAULT_THREAT_OPACITY, THREAT_KINDS, ZONE_KINDS } from "../core/types";
import { destM, domeCap, domeCells, domeShells, FT, NM, visiblePolygons, type LosModel } from "./los";

export const losKey = (t: Threat, mode: string) => [t.lat, t.lon, t.rangeNm, t.losAglFt ?? DEFAULT_AGL_FT, mode].join("|");
export const DEFAULT_AGL_FT = 1000;
const threatColor = (t: Threat) => THREAT_KINDS.find((k) => k.id === t.kind)!.color;

/** Area in cui la minaccia vede un bersaglio alla quota AGL scelta (spicchi di terreno non oscurato). */
export function losAreaFeature(t: Threat, m: LosModel): GeoJSON.Feature {
  return { type: "Feature", properties: { id: t.id, color: threatColor(t), op: t.opacity ?? DEFAULT_THREAT_OPACITY },
    geometry: { type: "MultiPolygon", coordinates: visiblePolygons(m, (t.losAglFt ?? DEFAULT_AGL_FT) * FT) } };
}

function ringPoly(lat: number, lon: number, r0: number, r1: number, steps = 72): GeoJSON.Position[][] {
  const outer: GeoJSON.Position[] = [];
  for (let i = 0; i <= steps; i++) outer.push(destM(lat, lon, (i * 360) / steps, r1));
  if (r0 <= 0) return [outer];
  const inner: GeoJSON.Position[] = [];
  for (let i = steps; i >= 0; i--) inner.push(destM(lat, lon, (i * 360) / steps, r0));
  return [outer, inner];
}

/** Cupola piena (senza terreno): anelli a gradini dal suolo del sito; le quote sono relative al terreno sotto il centro. */
export function domeRingFeatures(t: Threat, exag: number): GeoJSON.Feature[] {
  const R = t.rangeNm * NM;
  if (R <= 0) return [];
  return domeShells(R, domeCap(t.ceilingFt)).map((s) => ({
    type: "Feature" as const, properties: { color: threatColor(t), b: 0, h: Math.max(1, s.topM * exag) },
    geometry: { type: "Polygon" as const, coordinates: ringPoly(t.lat, t.lon, s.r0, s.r1) },
  }));
}

/** Volume d'ingaggio con il terreno: ogni cella va dal fondo visibile alla superficie della cupola (quote assolute × esagerazione). */
export function domeCellFeatures(t: Threat, m: LosModel, exag: number): GeoJSON.Feature[] {
  return domeCells(m, domeCap(t.ceilingFt)).map((c) => {
    const b = Math.max(0, (c.floorM - c.groundM) * exag);
    return { type: "Feature" as const, properties: { color: threatColor(t), b, h: Math.max(b + 1, (c.topM - c.groundM) * exag) },
      geometry: { type: "Polygon" as const, coordinates: [c.ring] } };
  });
}

/** Cilindro (prisma) delle ROZ fino alla quota massima, indipendente dal calcolo LOS. `ground` = quota del suolo sotto il centro (m). */
export function rozFeature(z: Zone, groundM: number, exag: number): GeoJSON.Feature | null {
  if (z.kind !== "roz" || z.open || z.points.length < 3) return null;
  const top = ((z.maxAltFt ?? 10000) * FT - groundM) * exag;
  return { type: "Feature", properties: { id: z.id, color: ZONE_KINDS.find((k) => k.id === "roz")!.color, b: 0, h: Math.max(10, top) },
    geometry: { type: "Polygon", coordinates: [[...z.points, z.points[0]].map(([la, lo]) => [lo, la])] } };
}

export const zoneCentroid = (z: Zone): [number, number] => [z.points.reduce((s, p) => s + p[0], 0) / z.points.length, z.points.reduce((s, p) => s + p[1], 0) / z.points.length];
