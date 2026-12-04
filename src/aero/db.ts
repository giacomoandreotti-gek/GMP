import { parseCsv } from "./csv";
import { distanceNm } from "../core/geo";

export type AirportSize = "large" | "medium" | "small";
export interface Runway { le: string; he: string; lengthFt: number; widthFt: number; surface: string; lighted: boolean; closed: boolean; leHdg: number | null; heHdg: number | null }
export interface Freq { type: string; desc: string; mhz: number }
export interface Airport {
  id: number; ident: string; icao: string; iata: string; name: string; size: AirportSize;
  lat: number; lon: number; elevFt: number; country: string; city: string;
  runways: Runway[]; freqs: Freq[];
}
export interface Navaid { id: number; ident: string; name: string; type: string; freqKhz: number; lat: number; lon: number; elevFt: number; country: string; dmeChannel: string; airport: string }

export interface AeroDb {
  source: string;
  airports: Airport[];
  byIdent: Map<string, Airport>;
  navaids: Navaid[];
}

const num = (s: string | undefined, d = 0) => { const v = parseFloat(s ?? ""); return Number.isFinite(v) ? v : d; };
const numOrNull = (s: string | undefined) => { const v = parseFloat(s ?? ""); return Number.isFinite(v) ? v : null; };
const SIZE: Record<string, AirportSize> = { large_airport: "large", medium_airport: "medium", small_airport: "small" };

export interface OurAirportsFiles { airports: string; runways?: string; frequencies?: string; navaids?: string }

/** Costruisce il database dai CSV di OurAirports (pubblico dominio). Si tengono aeroporti attivi, esclusi eliporti e idroscali. */
export function buildOurAirports(f: OurAirportsFiles, source = "OurAirports"): AeroDb {
  const airports: Airport[] = [];
  const byRef = new Map<number, Airport>();
  const byIdent = new Map<string, Airport>();
  for (const r of parseCsv(f.airports)) {
    const size = SIZE[r.type];
    if (!size) continue;
    const lat = numOrNull(r.latitude_deg), lon = numOrNull(r.longitude_deg);
    if (lat === null || lon === null) continue;
    const a: Airport = {
      id: num(r.id), ident: r.ident, icao: r.icao_code || (/^[A-Z]{4}$/.test(r.ident) ? r.ident : ""), iata: r.iata_code, name: r.name, size,
      lat, lon, elevFt: num(r.elevation_ft), country: r.iso_country, city: r.municipality, runways: [], freqs: [],
    };
    airports.push(a); byRef.set(a.id, a); byIdent.set(a.ident.toUpperCase(), a);
  }
  if (f.runways) for (const r of parseCsv(f.runways)) {
    const a = byRef.get(num(r.airport_ref));
    if (!a) continue;
    a.runways.push({ le: r.le_ident, he: r.he_ident, lengthFt: num(r.length_ft), widthFt: num(r.width_ft), surface: r.surface, lighted: r.lighted === "1", closed: r.closed === "1",
      leHdg: numOrNull(r.le_heading_degT), heHdg: numOrNull(r.he_heading_degT) });
  }
  if (f.frequencies) for (const r of parseCsv(f.frequencies)) {
    const a = byRef.get(num(r.airport_ref));
    const mhz = numOrNull(r.frequency_mhz);
    if (a && mhz !== null) a.freqs.push({ type: r.type, desc: r.description, mhz });
  }
  const navaids: Navaid[] = [];
  if (f.navaids) for (const r of parseCsv(f.navaids)) {
    const lat = numOrNull(r.latitude_deg), lon = numOrNull(r.longitude_deg);
    if (lat === null || lon === null) continue;
    navaids.push({ id: num(r.id), ident: r.ident, name: r.name, type: r.type, freqKhz: num(r.frequency_khz), lat, lon, elevFt: num(r.elevation_ft),
      country: r.iso_country, dmeChannel: r.dme_channel, airport: r.associated_airport });
  }
  return { source, airports, byIdent, navaids };
}

/** Ricerca per ICAO/IATA/nome/città: codici esatti per primi, poi inizio nome, poi contenuto. */
export function searchAirports(db: AeroDb, query: string, limit = 25, sizes: AirportSize[] = ["large", "medium", "small"]): Airport[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const scored: [number, Airport][] = [];
  for (const a of db.airports) {
    if (!sizes.includes(a.size)) continue;
    const id = a.ident.toLowerCase(), icao = a.icao.toLowerCase(), iata = a.iata.toLowerCase(), name = a.name.toLowerCase(), city = a.city.toLowerCase();
    let s = 0;
    if (id === q || icao === q) s = 100; else if (iata === q) s = 95;
    else if (id.startsWith(q) || icao.startsWith(q)) s = 80;
    else if (name.startsWith(q) || city.startsWith(q)) s = 60;
    else if (name.includes(q) || city.includes(q)) s = 40;
    if (s) scored.push([s + (a.size === "large" ? 3 : a.size === "medium" ? 1 : 0), a]);
  }
  return scored.sort((x, y) => y[0] - x[0]).slice(0, limit).map((x) => x[1]);
}

export function navaidsNear(db: AeroDb, lat: number, lon: number, radiusNm: number): (Navaid & { distNm: number })[] {
  const dLat = radiusNm / 60, dLon = radiusNm / (60 * Math.max(0.05, Math.cos(lat * Math.PI / 180)));
  const out: (Navaid & { distNm: number })[] = [];
  for (const n of db.navaids) {
    if (Math.abs(n.lat - lat) > dLat || Math.abs(n.lon - lon) > dLon) continue;
    const d = distanceNm(lat, lon, n.lat, n.lon);
    if (d <= radiusNm) out.push({ ...n, distNm: d });
  }
  return out.sort((a, b) => a.distNm - b.distNm);
}

export function nearestAirport(db: AeroDb, lat: number, lon: number, maxNm = 5): Airport | null {
  let best: Airport | null = null, bd = maxNm;
  for (const a of db.airports) {
    if (Math.abs(a.lat - lat) > maxNm / 60 + 0.1) continue;
    const d = distanceNm(lat, lon, a.lat, a.lon);
    if (d < bd) { bd = d; best = a; }
  }
  return best;
}

/** Prua (gradi veri) della pista aperta più lunga, per orientare il simbolo; null se ignota. */
export function mainRunwayHeading(a: Airport): number | null {
  let best: Runway | null = null;
  for (const r of a.runways) if (!r.closed && (r.leHdg !== null || r.heHdg !== null) && (!best || r.lengthFt > best.lengthFt)) best = r;
  if (!best) return null;
  const h = best.leHdg ?? best.heHdg!;
  return ((h % 180) + 180) % 180;
}

/** GeoJSON per il livello mappa: `rot` ruota la barra pista (disegnata orizzontale = prua 90°). */
export function airportsGeoJson(db: AeroDb): GeoJSON.FeatureCollection {
  return { type: "FeatureCollection", features: db.airports.map((a) => {
    const h = mainRunwayHeading(a);
    return { type: "Feature", geometry: { type: "Point", coordinates: [a.lon, a.lat] },
      properties: { id: a.id, ident: a.ident, name: a.name, size: a.size, rot: h === null ? 0 : h - 90 } } as GeoJSON.Feature;
  }) };
}

const MAJOR_NAV = new Set(["VOR", "VOR-DME", "VORTAC", "TACAN"]);
/** Radioaiuti per la mappa: `major` = VOR/VORTAC/TACAN (visibili prima), DME/NDB solo a zoom alto. */
export function navaidsGeoJson(db: AeroDb, navIcon: (type: string) => string): GeoJSON.FeatureCollection {
  return { type: "FeatureCollection", features: db.navaids.map((n) => ({
    type: "Feature", geometry: { type: "Point", coordinates: [n.lon, n.lat] },
    properties: { id: n.id, ident: n.ident, name: n.name, type: n.type, icon: navIcon(n.type), major: MAJOR_NAV.has(n.type),
      freq: n.freqKhz > 30000 && n.type !== "NDB" && n.type !== "NDB-DME" ? `${(n.freqKhz / 1000).toFixed(2)} MHz` : n.freqKhz ? `${n.freqKhz} kHz` : "", ch: n.dmeChannel },
  } as GeoJSON.Feature)) };
}
