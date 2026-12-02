import maplibregl from "maplibre-gl";
import { hgtTile } from "../platform";

/** Origine del terreno 3D. "both" = file HGT locali e, dove mancano, DEM online. */
export type TerrainMode = "off" | "online" | "hgt" | "both";

export interface TerrainPrefs { mode: TerrainMode; hgtDir: string | null; exag: number; view3d: boolean }
export const DEFAULT_TERRAIN: TerrainPrefs = { mode: "off", hgtDir: null, exag: 1.3, view3d: false };

/** Tile DEM pubblici (AWS Terrain Tiles, codifica terrarium). Sovrascrivibile solo per i test automatici. */
export const AWS_DEM_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
export const onlineDemUrl = (): string =>
  (typeof window !== "undefined" && (window as unknown as { __GMP_DEM_URL?: string }).__GMP_DEM_URL) || AWS_DEM_URL;

/** Modalità realmente utilizzabile: senza cartella HGT aperta si ripiega sull'online (o su nulla). */
export function effectiveMode(mode: TerrainMode, hgtReady: boolean): TerrainMode {
  if (mode === "hgt") return hgtReady ? "hgt" : "off";
  if (mode === "both") return hgtReady ? "both" : "online";
  return mode;
}

export interface DemSourceDef { tiles: string[]; maxzoom: number }

export function demSource(mode: TerrainMode): DemSourceDef | null {
  switch (mode) {
    case "off": return null;
    case "online": return { tiles: [onlineDemUrl()], maxzoom: 14 };
    case "hgt": return { tiles: ["dem://hgt/{z}/{x}/{y}"], maxzoom: 12 };
    case "both": return { tiles: ["dem://both/{z}/{x}/{y}"], maxzoom: 12 };
  }
}

/** Tile terrarium a quota zero (mare), usato dove nessuna fonte ha dati. */
async function flatTile(): Promise<ArrayBuffer> {
  const c = new OffscreenCanvas(256, 256);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "rgb(128,0,0)"; // 128*256 - 32768 = 0 m
  ctx.fillRect(0, 0, 256, 256);
  return (await c.convertToBlob({ type: "image/png" })).arrayBuffer();
}

async function rgbaToPng(rgba: Uint8Array): Promise<ArrayBuffer> {
  const c = new OffscreenCanvas(256, 256);
  c.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(rgba), 256, 256), 0, 0);
  return (await c.convertToBlob({ type: "image/png" })).arrayBuffer();
}

let registered = false;
/** Protocollo `dem://{hgt|both}/z/x/y`: legge i file HGT in Rust; per "both" ripiega sul DEM online. */
export function registerDemProtocol() {
  if (registered) return;
  registered = true;
  maplibregl.addProtocol("dem", async (params, abort) => {
    const m = /^dem:\/\/([a-z]+)\/(\d+)\/(\d+)\/(\d+)/.exec(params.url);
    if (!m) throw new Error(`URL DEM non valido: ${params.url}`);
    const [mode, z, x, y] = [m[1], +m[2], +m[3], +m[4]];
    const local = new Uint8Array(await hgtTile(z, x, y));
    if (local.byteLength) return { data: await rgbaToPng(local) };
    if (mode === "both") {
      try {
        const url = onlineDemUrl().replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y));
        const r = await fetch(url, { signal: abort.signal });
        if (r.ok) return { data: await r.arrayBuffer() };
      } catch { /* offline: quota zero */ }
    }
    return { data: await flatTile() };
  });
}
