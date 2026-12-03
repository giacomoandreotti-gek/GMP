import type { MapPoint, PointKind } from "../core/types";
import { POINT_KINDS } from "../core/types";

export const pointColor = (p: Pick<MapPoint, "kind" | "color">) => p.color ?? POINT_KINDS.find((k) => k.id === p.kind)!.color;

/** Simbolo SVG 22×22 per categoria: forme diverse, riconoscibili anche senza il colore. */
export function pointSvg(kind: PointKind, color: string): string {
  const st = `fill="${color}" stroke="#000" stroke-width="1.6" stroke-linejoin="round"`;
  const txt = (t: string) => `<text x="11" y="15.5" text-anchor="middle" font-size="12" font-weight="800" font-family="Arial,sans-serif" fill="#000">${t}</text>`;
  let body: string;
  switch (kind) {
    case "nav": body = `<polygon points="11,1.5 20.5,11 11,20.5 1.5,11" ${st}/>`; break;
    case "target": body = `<circle cx="11" cy="11" r="7.5" ${st} fill-opacity="0.35"/><path d="M11 1v6M11 15v6M1 11h6M15 11h6" stroke="#000" stroke-width="2.4"/><path d="M11 1v6M11 15v6M1 11h6M15 11h6" stroke="${color}" stroke-width="1.2"/><circle cx="11" cy="11" r="1.6" fill="${color}" stroke="#000" stroke-width="1"/>`; break;
    case "intel": body = `<polygon points="6,2 16,2 21,11 16,20 6,20 1,11" ${st}/>${txt("i")}`; break;
    case "tanker": body = `<rect x="2" y="2" width="18" height="18" rx="2.5" ${st}/>${txt("T")}`; break;
    case "base": body = `<polygon points="11,1.5 20.5,9 17.5,20.5 4.5,20.5 1.5,9" ${st}/>`; break;
    case "hazard": body = `<polygon points="11,1.5 21,20 1,20" ${st}/>${txt("!").replace('y="15.5"', 'y="18"')}`; break;
    default: body = `<circle cx="11" cy="11" r="7.5" ${st}/>`;
  }
  return `<svg class="pt-svg" width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">${body}</svg>`;
}
