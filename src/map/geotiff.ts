import { BaseClient, BaseResponse, fromCustomClient, type GeoTIFF, type GeoTIFFImage } from "geotiff";
import proj4 from "proj4";

export type ReadRange = (offset: number, length: number) => Promise<ArrayBuffer>;

/** Client "HTTP finto": traduce le richieste Range di geotiff.js in letture di file. */
class RangeResponse extends BaseResponse {
  constructor(private data: ArrayBuffer, private start: number, private total: number) { super(); }
  get status() { return 206 as unknown as void; }
  get ok() { return true; }
  getHeader(name: string) {
    if (name.toLowerCase() === "content-range") {
      return `bytes ${this.start}-${this.start + this.data.byteLength - 1}/${this.total}`;
    }
    return "";
  }
  getData() { return this.data as unknown as ArrayBuffer; }
}

class RangeClient extends BaseClient {
  constructor(private readRange: ReadRange, private total: number) { super("gmp://file"); }
  async request({ headers }: { headers: HeadersInit; signal: AbortSignal } = {} as never) {
    const range = (headers as Record<string, string>)["Range"] ?? "";
    const m = /bytes=(\d+)-(\d+)/.exec(range);
    if (!m) throw new Error("Richiesta senza intervallo");
    const start = Number(m[1]);
    const end = Math.min(Number(m[2]), this.total - 1);
    const data = await this.readRange(start, Math.max(0, end - start + 1));
    return new RangeResponse(data, start, this.total) as unknown as BaseResponse;
  }
}

// ---------- Sistemi di riferimento ----------

/** Definizioni proj4 aggiuntive (EPSG -> stringa proj4). Estendibile con registerCrs. */
const EXTRA_CRS: Record<number, string> = {
  3035: "+proj=laea +lat_0=52 +lon_0=10 +x_0=4321000 +y_0=3210000 +ellps=GRS80 +units=m +no_defs",
};
export function registerCrs(epsg: number, proj4def: string) { EXTRA_CRS[epsg] = proj4def; }

/** Restituisce la definizione proj4 per un codice EPSG, o null se non supportato. */
export function crsDefinition(epsg: number): string | null {
  if (epsg === 4326 || epsg === 4258 || epsg === 4269) return "+proj=longlat +datum=WGS84 +no_defs"; // 4258/4269: differenza < 1-2 m
  if (epsg === 3857 || epsg === 900913) return "+proj=merc +a=6378137 +b=6378137 +lat_ts=0 +lon_0=0 +x_0=0 +y_0=0 +k=1 +units=m +nadgrids=@null +no_defs";
  if (epsg >= 32601 && epsg <= 32660) return `+proj=utm +zone=${epsg - 32600} +datum=WGS84 +units=m +no_defs`;
  if (epsg >= 32701 && epsg <= 32760) return `+proj=utm +zone=${epsg - 32700} +south +datum=WGS84 +units=m +no_defs`;
  if (epsg >= 25828 && epsg <= 25838) return `+proj=utm +zone=${epsg - 25800} +ellps=GRS80 +units=m +no_defs`; // ETRS89 / UTM
  return EXTRA_CRS[epsg] ?? null;
}

// ---------- Raster ----------

interface Level { image: GeoTIFFImage; width: number; height: number; resX: number; resY: number }

export interface GeoRaster {
  levels: Level[]; // dal più dettagliato al più grossolano
  bbox: [number, number, number, number]; // minx, miny, maxx, maxy nel CRS del file
  fromLonLat: (lon: number, lat: number) => [number, number];
  toLonLat: (x: number, y: number) => [number, number];
  /** [ovest, sud, est, nord] in gradi. */
  boundsLonLat: [number, number, number, number];
  samples: number;
  bits: number;
  photometric: number;
  colorMap: Uint16Array | number[] | null;
  noData: number | null;
  epsg: number;
}

function epsgOf(geoKeys: Record<string, number> | null | undefined): number {
  const k = geoKeys ?? {};
  const code = k.ProjectedCSTypeGeoKey || k.GeographicTypeGeoKey;
  if (!code || code === 32767) {
    throw new Error("GeoTIFF senza codice EPSG (sistema di riferimento personalizzato): non supportato");
  }
  return code;
}

export async function openGeoTiff(size: number, readRange: ReadRange): Promise<GeoRaster> {
  const tiff: GeoTIFF = await fromCustomClient(new RangeClient(readRange, size), { blockSize: 128 * 1024, cacheSize: 200 });
  const first = await tiff.getImage(0);

  const epsg = epsgOf(first.getGeoKeys() as Record<string, number> | null);
  const def = crsDefinition(epsg);
  if (!def) throw new Error(`Sistema di riferimento EPSG:${epsg} non supportato (supportati: WGS84, Web Mercator, UTM, ETRS89-UTM, LAEA Europa)`);

  let bbox: number[];
  try { bbox = first.getBoundingBox(); }
  catch { throw new Error("GeoTIFF ruotato o senza georeferenziazione: non supportato"); }

  const samples = first.getSamplesPerPixel();
  const bits = first.getBitsPerSample(0);
  const dir = first.fileDirectory as Record<string, any>;
  const photometric: number = dir.PhotometricInterpretation ?? 1;
  if (bits !== 8 && bits !== 16) throw new Error(`GeoTIFF a ${bits} bit non supportato (servono immagini RGB o a toni di grigio a 8/16 bit)`);
  if (![1, 2, 3, 4].includes(samples)) throw new Error(`GeoTIFF con ${samples} bande non supportato`);
  if (samples === 1 && photometric !== 3 && bits === 16) {
    throw new Error("GeoTIFF di elevazione/dati a 16 bit non supportato come sfondo");
  }

  const count = await tiff.getImageCount();
  const levels: Level[] = [];
  const baseW = first.getWidth();
  const baseResX = (bbox[2] - bbox[0]) / baseW;
  const baseResY = (bbox[3] - bbox[1]) / first.getHeight();
  for (let i = 0; i < count; i++) {
    const image = i === 0 ? first : await tiff.getImage(i);
    // overview: stessa estensione, risoluzione scalata
    const w = image.getWidth(), h = image.getHeight();
    levels.push({ image, width: w, height: h, resX: baseResX * (baseW / w), resY: baseResY * (first.getHeight() / h) });
  }
  levels.sort((a, b) => a.resX - b.resX);

  const fwd = proj4("+proj=longlat +datum=WGS84 +no_defs", def);
  const fromLonLat = (lon: number, lat: number) => fwd.forward([lon, lat]) as [number, number];
  const toLonLat = (x: number, y: number) => fwd.inverse([x, y]) as [number, number];

  const corners = [[bbox[0], bbox[1]], [bbox[2], bbox[1]], [bbox[2], bbox[3]], [bbox[0], bbox[3]]]
    .map(([x, y]) => toLonLat(x, y));
  const lons = corners.map((c) => c[0]), lats = corners.map((c) => c[1]);

  return {
    levels,
    bbox: bbox as [number, number, number, number],
    fromLonLat, toLonLat,
    boundsLonLat: [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)],
    samples, bits, photometric,
    colorMap: dir.ColorMap ?? null,
    noData: first.getGDALNoData(),
    epsg,
  };
}

// ---------- Rendering dei tile ----------

const R = 6378137;
const WORLD = 2 * Math.PI * R;
const TILE = 256;
const GRID = 16; // celle per lato nella griglia di trasformazione
const MAX_WINDOW_PIXELS = 40_000_000;
const MAX_READ_SIDE = 768;

/**
 * Disegna il tile XYZ (z,x,y) come RGBA 256x256.
 * Restituisce null se il tile non interseca il raster (o è troppo oneroso da leggere).
 */
export async function renderGeoTiffTile(r: GeoRaster, z: number, x: number, y: number): Promise<Uint8ClampedArray | null> {
  const ts = WORLD / 2 ** z;
  const mx0 = -WORLD / 2 + x * ts;
  const my0 = WORLD / 2 - y * ts;

  // Griglia (GRID+1)^2 di coordinate nel CRS del file, ai bordi dei pixel.
  const N = GRID + 1;
  const gx = new Float64Array(N * N), gy = new Float64Array(N * N);
  let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const mx = mx0 + (i / GRID) * ts;
      const my = my0 - (j / GRID) * ts;
      const lon = (mx / R) * (180 / Math.PI);
      const lat = (2 * Math.atan(Math.exp(my / R)) - Math.PI / 2) * (180 / Math.PI);
      let px: number, py: number;
      try { [px, py] = r.fromLonLat(lon, Math.max(-89.9, Math.min(89.9, lat))); }
      catch { return null; }
      if (!Number.isFinite(px) || !Number.isFinite(py)) return null;
      gx[j * N + i] = px; gy[j * N + i] = py;
      if (px < minx) minx = px; if (px > maxx) maxx = px;
      if (py < miny) miny = py; if (py > maxy) maxy = py;
    }
  }
  const [bx0, by0, bx1, by1] = r.bbox;
  if (maxx < bx0 || minx > bx1 || maxy < by0 || miny > by1) return null;

  // Livello (overview) adatto: il più grossolano con risoluzione <= a quella richiesta.
  const wantRes = (maxx - minx) / TILE;
  let level = r.levels[0];
  for (const l of r.levels) if (l.resX <= wantRes) level = l;

  const cl = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  const wx0 = cl(Math.floor((minx - bx0) / level.resX) - 1, 0, level.width);
  const wx1 = cl(Math.ceil((maxx - bx0) / level.resX) + 1, 0, level.width);
  const wy0 = cl(Math.floor((by1 - maxy) / level.resY) - 1, 0, level.height);
  const wy1 = cl(Math.ceil((by1 - miny) / level.resY) + 1, 0, level.height);
  const winW = wx1 - wx0, winH = wy1 - wy0;
  if (winW <= 0 || winH <= 0) return null;
  if (winW * winH > MAX_WINDOW_PIXELS) return null; // senza overview: troppo pesante a questo zoom

  const scale = Math.min(1, MAX_READ_SIDE / Math.max(winW, winH));
  const outW = Math.max(1, Math.round(winW * scale)), outH = Math.max(1, Math.round(winH * scale));
  const data = (await level.image.readRasters({
    window: [wx0, wy0, wx1, wy1], interleave: true, width: outW, height: outH, resampleMethod: "nearest",
  })) as unknown as ArrayLike<number>;

  const spp = r.samples;
  const div = r.bits === 16 ? 257 : 1;
  const out = new Uint8ClampedArray(TILE * TILE * 4);
  const cm = r.colorMap;

  for (let j = 0; j < TILE; j++) {
    const fj = ((j + 0.5) / TILE) * GRID;
    const j0 = Math.min(GRID - 1, Math.floor(fj)), tj = fj - j0;
    for (let i = 0; i < TILE; i++) {
      const fi = ((i + 0.5) / TILE) * GRID;
      const i0 = Math.min(GRID - 1, Math.floor(fi)), ti = fi - i0;
      const a = j0 * N + i0, b = a + 1, c = a + N, d = c + 1;
      const px = (gx[a] * (1 - ti) + gx[b] * ti) * (1 - tj) + (gx[c] * (1 - ti) + gx[d] * ti) * tj;
      const py = (gy[a] * (1 - ti) + gy[b] * ti) * (1 - tj) + (gy[c] * (1 - ti) + gy[d] * ti) * tj;
      if (px < bx0 || px >= bx1 || py <= by0 || py > by1) continue;
      const col = (px - bx0) / level.resX - wx0;
      const row = (by1 - py) / level.resY - wy0;
      const sx = Math.min(outW - 1, Math.floor(col * (outW / winW)));
      const sy = Math.min(outH - 1, Math.floor(row * (outH / winH)));
      if (sx < 0 || sy < 0) continue;
      const o = (sy * outW + sx) * spp;
      const q = (j * TILE + i) * 4;
      let rr: number, gg: number, bb: number, aa = 255;

      if (r.photometric === 3 && cm) { // palette
        const idx = data[o];
        const n = cm.length / 3;
        rr = (cm[idx] as number) / 257; gg = (cm[n + idx] as number) / 257; bb = (cm[2 * n + idx] as number) / 257;
      } else if (spp <= 2) {
        rr = gg = bb = data[o] / div;
        if (r.photometric === 0) rr = gg = bb = 255 - rr;
        if (spp === 2) aa = data[o + 1] / div;
      } else {
        rr = data[o] / div; gg = data[o + 1] / div; bb = data[o + 2] / div;
        if (spp === 4) aa = data[o + 3] / div;
      }
      if (r.noData !== null && data[o] === r.noData && (spp < 3 || (data[o + 1] === r.noData && data[o + 2] === r.noData))) continue;
      out[q] = rr; out[q + 1] = gg; out[q + 2] = bb; out[q + 3] = aa;
    }
  }
  return out;
}
