export const MAX_ONLINE_SOURCES = 2;

interface BaseSource { id: string; name: string; enabled: boolean; opacity: number }
export interface OnlineSource extends BaseSource {
  kind: "online"; urlTemplate: string; attribution: string; maxZoom: number;
}
export interface OfflineSource extends BaseSource {
  kind: "mbtiles" | "geotiff"; path: string;
  boundsLonLat?: [number, number, number, number];
  minZoom?: number; maxZoom?: number;
}
export type MapSource = OnlineSource | OfflineSource;

export const PRESETS: Omit<OnlineSource, "id" | "enabled" | "opacity">[] = [
  { kind: "online", name: "OpenStreetMap", urlTemplate: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: "© OpenStreetMap contributors", maxZoom: 19 },
  { kind: "online", name: "OpenTopoMap", urlTemplate: "https://tile.opentopomap.org/{z}/{x}/{y}.png",
    attribution: "© OpenStreetMap contributors, SRTM · stile © OpenTopoMap (CC-BY-SA)", maxZoom: 17 },
];

export const countOnline = (s: MapSource[]) => s.filter((x) => x.kind === "online").length;
export const canAddOnline = (s: MapSource[]) => countOnline(s) < MAX_ONLINE_SOURCES;

export function validateUrlTemplate(url: string): string | null {
  if (!/^https:\/\//i.test(url)) return "L'indirizzo deve iniziare con https://";
  for (const k of ["{z}", "{x}", "{y}"]) if (!url.includes(k)) return `Manca il segnaposto ${k}`;
  return null;
}

let n = 0;
export const newSourceId = () => `src${Date.now().toString(36)}${(n++).toString(36)}`;

/** Aggiunge una sorgente. Lancia Error se supera il limite di sorgenti online o l'URL non è valido. */
export function addSource(list: MapSource[], s: MapSource): MapSource[] {
  if (s.kind === "online") {
    if (!canAddOnline(list)) {
      throw new Error(`Massimo ${MAX_ONLINE_SOURCES} sorgenti online: rimuovine una prima di aggiungerne un'altra`);
    }
    const bad = validateUrlTemplate(s.urlTemplate);
    if (bad) throw new Error(bad);
  }
  return [...list, s];
}

export const removeSource = (list: MapSource[], id: string) => list.filter((s) => s.id !== id);

export function moveSource(list: MapSource[], id: string, dir: -1 | 1): MapSource[] {
  const i = list.findIndex((s) => s.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return list;
  const out = [...list];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

export const updateSource = (list: MapSource[], id: string, patch: Partial<MapSource>): MapSource[] =>
  list.map((s) => (s.id === id ? ({ ...s, ...patch } as MapSource) : s));

/** Normalizza l'elenco letto dal disco, scartando voci non valide e rispettando il limite online. */
export function sanitizeSources(raw: unknown): MapSource[] {
  if (!Array.isArray(raw)) return [];
  let out: MapSource[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object" || typeof r.id !== "string" || typeof r.name !== "string") continue;
    const base = { id: r.id, name: r.name, enabled: r.enabled !== false,
      opacity: typeof r.opacity === "number" ? Math.min(1, Math.max(0, r.opacity)) : 1 };
    try {
      if (r.kind === "online") {
        out = addSource(out, { ...base, kind: "online", urlTemplate: String(r.urlTemplate),
          attribution: String(r.attribution ?? ""), maxZoom: Number(r.maxZoom) || 18 });
      } else if ((r.kind === "mbtiles" || r.kind === "geotiff") && typeof r.path === "string") {
        out.push({ ...base, kind: r.kind, path: r.path, boundsLonLat: r.boundsLonLat, minZoom: r.minZoom, maxZoom: r.maxZoom });
      }
    } catch { /* voce scartata */ }
  }
  return out;
}

const KEY = "gmp.sources.v1";
export function loadSources(): MapSource[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return sanitizeSources(JSON.parse(raw));
  } catch { /* ignora */ }
  const p = PRESETS[0];
  return [{ ...p, id: newSourceId(), enabled: true, opacity: 1 }];
}
export function saveSources(s: MapSource[]) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignora */ }
}
