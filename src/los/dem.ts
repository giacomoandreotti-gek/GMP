/** Lettura delle quote dal DEM (tile terrarium) per il calcolo LOS, indipendente dalla vista 3D della mappa. */
import { hgtTile } from "../platform";
import { onlineDemUrl, type TerrainMode } from "../map/terrain";

const TS = 256;
const MAX_TILES = 64;

export interface Bbox { minLon: number; minLat: number; maxLon: number; maxLat: number }
const tx = (lon: number, z: number) => ((lon + 180) / 360) * 2 ** z;
const ty = (lat: number, z: number) => {
  const φ = (Math.max(-85.05, Math.min(85.05, lat)) * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(φ) + 1 / Math.cos(φ)) / Math.PI) / 2) * 2 ** z;
};

/** Zoom più alto (≤ maxZ) per cui l'area richiede al massimo MAX_TILES tile. */
export function pickZoom(b: Bbox, maxZ: number): number {
  for (let z = maxZ; z > 6; z--) {
    const nx = Math.floor(tx(b.maxLon, z)) - Math.floor(tx(b.minLon, z)) + 1;
    const ny = Math.floor(ty(b.minLat, z)) - Math.floor(ty(b.maxLat, z)) + 1;
    if (nx * ny <= MAX_TILES) return z;
  }
  return 6;
}

export class DemSampler {
  private tiles = new Map<string, Float32Array | null>();
  private z = 10;
  constructor(private mode: Exclude<TerrainMode, "off">) {}

  /** Scarica (e conserva) i tile che coprono l'area. */
  async ensure(b: Bbox): Promise<{ z: number; total: number; missing: number }> {
    this.z = pickZoom(b, this.mode === "online" ? 12 : 12);
    const z = this.z;
    const keys: [number, number][] = [];
    for (let x = Math.floor(tx(b.minLon, z)); x <= Math.floor(tx(b.maxLon, z)); x++)
      for (let y = Math.floor(ty(b.maxLat, z)); y <= Math.floor(ty(b.minLat, z)); y++) keys.push([x, y]);
    let done = 0;
    const queue = keys.filter(([x, y]) => !this.tiles.has(`${z}/${x}/${y}`));
    const worker = async () => {
      for (let q = queue.pop(); q; q = queue.pop()) {
        this.tiles.set(`${z}/${q[0]}/${q[1]}`, await this.load(z, q[0], q[1]));
        done++;
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    return { z, total: keys.length, missing: keys.filter(([x, y]) => !this.tiles.get(`${z}/${x}/${y}`)).length };
  }

  private async load(z: number, x: number, y: number): Promise<Float32Array | null> {
    try {
      if (this.mode !== "online") {
        const raw = new Uint8Array(await hgtTile(z, x, y));
        if (raw.byteLength === TS * TS * 4) return decode(raw);
        if (this.mode === "hgt") return null;
      }
      const url = onlineDemUrl().replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y));
      const r = await fetch(url);
      if (!r.ok) return null;
      const bmp = await createImageBitmap(await r.blob());
      const c = new OffscreenCanvas(TS, TS);
      const g = c.getContext("2d", { willReadFrequently: true })!;
      g.drawImage(bmp, 0, 0);
      return decode(g.getImageData(0, 0, TS, TS).data);
    } catch { return null; }
  }

  private px(gx: number, gy: number): number {
    const t = this.tiles.get(`${this.z}/${Math.floor(gx / TS)}/${Math.floor(gy / TS)}`);
    return t ? t[(gy - Math.floor(gy / TS) * TS) * TS + (gx - Math.floor(gx / TS) * TS)] : 0;
  }
  /** Quota in metri (interpolazione bilineare); 0 dove manca il dato. */
  elev = (lat: number, lon: number): number => {
    const fx = tx(lon, this.z) * TS - 0.5, fy = ty(lat, this.z) * TS - 0.5;
    const x0 = Math.floor(fx), y0 = Math.floor(fy), ax = fx - x0, ay = fy - y0;
    return (this.px(x0, y0) * (1 - ax) + this.px(x0 + 1, y0) * ax) * (1 - ay) + (this.px(x0, y0 + 1) * (1 - ax) + this.px(x0 + 1, y0 + 1) * ax) * ay;
  };
}

function decode(rgba: Uint8Array | Uint8ClampedArray): Float32Array {
  const out = new Float32Array(TS * TS);
  for (let i = 0; i < TS * TS; i++) out[i] = rgba[i * 4] * 256 + rgba[i * 4 + 1] + rgba[i * 4 + 2] / 256 - 32768;
  return out;
}

/** Riquadro (gradi) che contiene un cerchio di raggio `rM` metri attorno a un punto. */
export function bboxAround(lat: number, lon: number, rM: number): Bbox {
  const dLat = rM / 111320, dLon = rM / (111320 * Math.max(0.05, Math.cos((lat * Math.PI) / 180)));
  return { minLat: lat - dLat, maxLat: lat + dLat, minLon: lon - dLon, maxLon: lon + dLon };
}
