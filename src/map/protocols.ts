import maplibregl from "maplibre-gl";
import { fileReadRange, fileSize, mbtilesClose, mbtilesOpen, mbtilesTile, type MbtilesInfo } from "../platform";
import { openGeoTiff, renderGeoTiffTile, type GeoRaster } from "./geotiff";

/** PNG 1x1 trasparente: MapLibre non accetta risposte vuote per i tile raster. */
const EMPTY_PNG = Uint8Array.from(atob(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="),
  (c) => c.charCodeAt(0)).buffer;

const rasters = new Map<string, GeoRaster>();
let registered = false;

async function rgbaToPng(rgba: Uint8ClampedArray): Promise<ArrayBuffer> {
  const img = new ImageData(new Uint8ClampedArray(rgba), 256, 256);
  const canvas = new OffscreenCanvas(256, 256);
  canvas.getContext("2d")!.putImageData(img, 0, 0);
  return (await canvas.convertToBlob({ type: "image/png" })).arrayBuffer();
}

const parse = (url: string) => {
  const m = /^[a-z]+:\/\/([^/]+)\/(\d+)\/(\d+)\/(\d+)/.exec(url);
  if (!m) throw new Error(`URL tile non valido: ${url}`);
  return { id: m[1], z: +m[2], x: +m[3], y: +m[4] };
};

/** Da chiamare una volta all'avvio. */
export function registerOfflineProtocols() {
  if (registered) return;
  registered = true;

  maplibregl.addProtocol("mbt", async (params) => {
    const { id, z, x, y } = parse(params.url);
    const data = await mbtilesTile(id, z, x, y);
    return { data: data.byteLength ? data : EMPTY_PNG };
  });

  maplibregl.addProtocol("gtif", async (params) => {
    const { id, z, x, y } = parse(params.url);
    const r = rasters.get(id);
    if (!r) throw new Error("GeoTIFF non aperto");
    const rgba = await renderGeoTiffTile(r, z, x, y);
    return { data: rgba ? await rgbaToPng(rgba) : EMPTY_PNG };
  });
}

export async function attachMbtiles(id: string, path: string): Promise<MbtilesInfo> {
  return mbtilesOpen(id, path);
}

export async function attachGeoTiff(id: string, path: string): Promise<GeoRaster> {
  const size = await fileSize(path);
  const r = await openGeoTiff(size, (o, l) => fileReadRange(path, o, l));
  rasters.set(id, r);
  return r;
}

export async function detach(id: string, kind: "mbtiles" | "geotiff") {
  if (kind === "mbtiles") await mbtilesClose(id).catch(() => {});
  else rasters.delete(id);
}
