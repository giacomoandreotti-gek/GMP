/** Geometria dei disegni liberi → GeoJSON per la mappa. Funzioni pure. */
import type { Drawing } from "../core/types";
import { destM } from "../los/los";
import { distanceNm, initialBearing } from "../core/geo";

const NM = 1852;
type Pos = [number, number]; // lon, lat
const ll = ([la, lo]: [number, number]): Pos => [lo, la];

/** Le due ali della punta di freccia (lon,lat) all'estremo `b` di un segmento a→b. */
export function arrowHead(a: [number, number], b: [number, number]): [Pos, Pos] {
  const dNm = distanceNm(a[0], a[1], b[0], b[1]);
  const back = (initialBearing(b[0], b[1], a[0], a[1]) + 360) % 360; // dalla punta verso la coda
  const len = Math.max(dNm * 0.2, 0.02) * NM;
  return [destM(b[0], b[1], back - 28, len), destM(b[0], b[1], back + 28, len)];
}

export function circleRing(center: [number, number], edge: [number, number], steps = 72): Pos[] {
  const r = distanceNm(center[0], center[1], edge[0], edge[1]) * NM;
  const out: Pos[] = [];
  for (let i = 0; i <= steps; i++) out.push(destM(center[0], center[1], (i * 360) / steps, r));
  return out;
}

export function rectRing(a: [number, number], b: [number, number]): Pos[] {
  return [[a[1], a[0]], [b[1], a[0]], [b[1], b[0]], [a[1], b[0]], [a[1], a[0]]];
}

/** Features (linee e poligoni) di un disegno; il testo non ne ha: si disegna con un marker HTML. */
export function drawingFeatures(d: Drawing): GeoJSON.Feature[] {
  const props = { id: d.id, color: d.color, width: d.width };
  const line = (coordinates: Pos[]): GeoJSON.Feature => ({ type: "Feature", properties: props, geometry: { type: "LineString", coordinates } });
  switch (d.kind) {
    case "arrow": {
      const [a, b] = d.points;
      const [w1, w2] = arrowHead(a, b);
      return [line([ll(a), ll(b)]), line([w1, ll(b), w2])];
    }
    case "line": return [line(d.points.map(ll))];
    case "circle": {
      const ring = circleRing(d.points[0], d.points[1]);
      return [{ type: "Feature", properties: { ...props, fill: true }, geometry: { type: "Polygon", coordinates: [ring] } }];
    }
    case "rect": {
      const ring = rectRing(d.points[0], d.points[1]);
      return [{ type: "Feature", properties: { ...props, fill: true }, geometry: { type: "Polygon", coordinates: [ring] } }];
    }
    default: return [];
  }
}
