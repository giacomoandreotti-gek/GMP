import { fmtSpeed } from "./speed";
import type { Mission } from "./types";
import { POINT_KINDS, THREAT_KINDS, ZONE_KINDS } from "./types";
import { circlePolygon } from "./geo";

const FT = 0.3048;
export const esc = (s: string) =>
  s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const num = (n: number) => String(Math.round(n * 1e7) / 1e7);
const hex = (c: string) => c.replace("#", "").toLowerCase();
/** KML usa colori aabbggrr. */
const kmlColor = (c: string, a = "ff") => { const h = hex(c); return `${a}${h.slice(4, 6)}${h.slice(2, 4)}${h.slice(0, 2)}`; };

/** GPX 1.1: waypoint e rotte per volo, minacce come waypoint, zone e cerchi come tracce chiuse. */
export function toGpx(m: Mission): string {
  const o: string[] = [];
  o.push(`<?xml version="1.0" encoding="UTF-8"?>`);
  o.push(`<gpx version="1.1" creator="Gek Mission Planning Station" xmlns="http://www.topografix.com/GPX/1/1">`);
  o.push(`<metadata><name>${esc(m.name)}</name></metadata>`);
  for (const f of m.flights) for (const w of f.waypoints)
    o.push(`<wpt lat="${num(w.lat)}" lon="${num(w.lon)}"><ele>${num(w.altFt * FT)}</ele><name>${esc(`${f.callsign} ${w.name}`)}</name><type>${w.kind}</type></wpt>`);
  for (const t of m.threats)
    o.push(`<wpt lat="${num(t.lat)}" lon="${num(t.lon)}"><name>${esc(t.name)}</name><desc>Minaccia ${t.kind}, raggio ${t.rangeNm} nm</desc><type>threat</type></wpt>`);
  for (const t of m.points)
    o.push(`<wpt lat="${num(t.lat)}" lon="${num(t.lon)}"><name>${esc(t.name)}</name>${t.notes ? `<desc>${esc(t.notes)}</desc>` : ""}<type>${t.kind}</type></wpt>`);
  if (m.bullseye) o.push(`<wpt lat="${num(m.bullseye.lat)}" lon="${num(m.bullseye.lon)}"><name>${esc(m.bullseye.name)}</name><type>bullseye</type></wpt>`);
  for (const f of m.flights) {
    o.push(`<rte><name>${esc(f.callsign)}</name>`);
    for (const w of f.waypoints)
      o.push(`<rtept lat="${num(w.lat)}" lon="${num(w.lon)}"><ele>${num(w.altFt * FT)}</ele><name>${esc(w.name)}</name></rtept>`);
    o.push(`</rte>`);
  }
  const trk = (name: string, pts: [number, number][]) =>
    o.push(`<trk><name>${esc(name)}</name><trkseg>${pts.map(([la, lo]) => `<trkpt lat="${num(la)}" lon="${num(lo)}"/>`).join("")}</trkseg></trk>`);
  for (const z of m.zones) if (z.points.length >= 3) trk(`Zona ${z.name}`, [...z.points, z.points[0]]);
  for (const t of m.threats) if (t.rangeNm > 0) trk(`Raggio ${t.name}`, circlePolygon(t.lat, t.lon, t.rangeNm, 48).map(([lo, la]) => [la, lo]));
  o.push(`</gpx>`);
  return o.join("\n");
}

/** KML 2.2 (Google Earth): una cartella per volo, minacce con cerchio, zone, bullseye. Le quote sono MSL. */
export function toKml(m: Mission): string {
  const o: string[] = [];
  o.push(`<?xml version="1.0" encoding="UTF-8"?>`);
  o.push(`<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${esc(m.name)}</name>`);
  const style = (id: string, color: string, fill = false) =>
    o.push(`<Style id="${id}"><LineStyle><color>${kmlColor(color)}</color><width>3</width></LineStyle><PolyStyle><color>${kmlColor(color, fill ? "40" : "00")}</color><fill>${fill ? 1 : 0}</fill></PolyStyle></Style>`);
  m.flights.forEach((f, i) => style(`f${i}`, f.color));
  for (const k of THREAT_KINDS) style(`t-${k.id}`, k.color, true);
  for (const k of ZONE_KINDS) style(`z-${k.id}`, k.color, true);
  m.points.forEach((t, i) => style(`p${i}`, t.color ?? POINT_KINDS.find((k) => k.id === t.kind)!.color));

  m.flights.forEach((f, i) => {
    o.push(`<Folder><name>${esc(f.callsign)}</name>`);
    if (f.waypoints.length >= 2)
      o.push(`<Placemark><name>Rotta ${esc(f.callsign)}</name><styleUrl>#f${i}</styleUrl><LineString><altitudeMode>absolute</altitudeMode><coordinates>${
        f.waypoints.map((w) => `${num(w.lon)},${num(w.lat)},${num(w.altFt * FT)}`).join(" ")}</coordinates></LineString></Placemark>`);
    for (const w of f.waypoints)
      o.push(`<Placemark><name>${esc(w.name)}</name><description>${esc(`${w.kind}, ${w.altFt} ft${w.altRef === "agl" ? " AGL" : ""}, ${fmtSpeed(w.spd, w.kias)}`)}</description><Point><altitudeMode>absolute</altitudeMode><coordinates>${num(w.lon)},${num(w.lat)},${num(w.altFt * FT)}</coordinates></Point></Placemark>`);
    o.push(`</Folder>`);
  });
  if (m.threats.length) {
    o.push(`<Folder><name>Minacce</name>`);
    for (const t of m.threats) {
      o.push(`<Placemark><name>${esc(t.name)}</name><Point><coordinates>${num(t.lon)},${num(t.lat)},0</coordinates></Point></Placemark>`);
      if (t.rangeNm > 0)
        o.push(`<Placemark><name>${esc(`${t.name} (${t.rangeNm} nm)`)}</name><styleUrl>#t-${t.kind}</styleUrl><Polygon><outerBoundaryIs><LinearRing><coordinates>${
          circlePolygon(t.lat, t.lon, t.rangeNm, 48).map(([lo, la]) => `${num(lo)},${num(la)},0`).join(" ")}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>`);
    }
    o.push(`</Folder>`);
  }
  if (m.zones.length) {
    o.push(`<Folder><name>Zone</name>`);
    for (const z of m.zones) {
      if (z.points.length < 3) continue;
      const ring = [...z.points, z.points[0]].map(([la, lo]) => `${num(lo)},${num(la)},0`).join(" ");
      o.push(`<Placemark><name>${esc(z.name)}</name><styleUrl>#z-${z.kind}</styleUrl><Polygon><outerBoundaryIs><LinearRing><coordinates>${ring}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>`);
    }
    o.push(`</Folder>`);
  }
  if (m.points.length) {
    o.push(`<Folder><name>Punti</name>`);
    m.points.forEach((t, i) => o.push(`<Placemark><name>${esc(t.name)}</name><description>${esc(`${POINT_KINDS.find((k) => k.id === t.kind)!.label}${t.notes ? ": " + t.notes : ""}`)}</description><styleUrl>#p${i}</styleUrl><Point><coordinates>${num(t.lon)},${num(t.lat)},0</coordinates></Point></Placemark>`));
    o.push(`</Folder>`);
  }
  if (m.bullseye)
    o.push(`<Placemark><name>${esc(m.bullseye.name)}</name><Point><coordinates>${num(m.bullseye.lon)},${num(m.bullseye.lat)},0</coordinates></Point></Placemark>`);
  o.push(`</Document></kml>`);
  return o.join("\n");
}
