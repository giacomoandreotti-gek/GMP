import { describe, expect, it } from "vitest";
import { writeArrayBuffer } from "geotiff";
import { crsDefinition, openGeoTiff, renderGeoTiffTile } from "./geotiff";

/** GeoTIFF RGB 4326 di prova: metà sinistra rossa, metà destra blu. Copre lon 0..10, lat 0..10. */
function makeTiff(w = 64, h = 64): ArrayBuffer {
  const vals = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 3;
      if (x < w / 2) { vals[o] = 255; } else { vals[o + 2] = 255; }
    }
  return writeArrayBuffer(vals, {
    width: w, height: h,
    SamplesPerPixel: 3, BitsPerSample: [8, 8, 8], PhotometricInterpretation: 2, PlanarConfiguration: 1,
    GTModelTypeGeoKey: 2, GTRasterTypeGeoKey: 1, GeographicTypeGeoKey: 4326,
    ModelPixelScale: [10 / w, 10 / h, 0], ModelTiepoint: [0, 0, 0, 0, 10, 0],
  }) as ArrayBuffer;
}

const reader = (buf: ArrayBuffer) => async (o: number, l: number) => buf.slice(o, o + l);

describe("GeoTIFF", () => {
  it("apre il file e calcola i limiti", async () => {
    const buf = makeTiff();
    const r = await openGeoTiff(buf.byteLength, reader(buf));
    expect(r.epsg).toBe(4326);
    expect(r.boundsLonLat[0]).toBeCloseTo(0, 4);
    expect(r.boundsLonLat[2]).toBeCloseTo(10, 4);
    expect(r.boundsLonLat[1]).toBeCloseTo(0, 4);
    expect(r.boundsLonLat[3]).toBeCloseTo(10, 4);
  });

  it("disegna un tile con i colori giusti e il georiferimento corretto", async () => {
    const buf = makeTiff();
    const r = await openGeoTiff(buf.byteLength, reader(buf));
    // z=6: tile XYZ con x=32 parte da lon 0; ogni tile è ~5.6° ⇒ x=32 copre lon 0..5.6 (zona rossa)
    const red = await renderGeoTiffTile(r, 6, 32, 31); // lat ~0..5.6 (y=31 sopra l'equatore)
    expect(red).not.toBeNull();
    const mid = (128 * 256 + 128) * 4;
    expect(Array.from(red!.slice(mid, mid + 4))).toEqual([255, 0, 0, 255]);
    // x=33 copre lon 5.6..11.2: in parte blu
    const blue = await renderGeoTiffTile(r, 6, 33, 31);
    const q = (128 * 256 + 20) * 4; // lon ~6.2: blu
    expect(Array.from(blue!.slice(q, q + 4))).toEqual([0, 0, 255, 255]);
    // oltre il bordo (lon > 10): trasparente
    const q2 = (128 * 256 + 250) * 4;
    expect(blue![q2 + 3]).toBe(0);
  });

  it("tile fuori dal raster = null", async () => {
    const buf = makeTiff();
    const r = await openGeoTiff(buf.byteLength, reader(buf));
    expect(await renderGeoTiffTile(r, 6, 10, 10)).toBeNull();
  });

  it("il nord sta in alto (non specchiato)", async () => {
    // metà alta rossa, metà bassa blu
    const w = 64, h = 64, vals = new Uint8Array(w * h * 3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) vals[(y * w + x) * 3 + (y < h / 2 ? 0 : 2)] = 255;
    const buf = writeArrayBuffer(vals, {
      width: w, height: h, SamplesPerPixel: 3, BitsPerSample: [8, 8, 8], PhotometricInterpretation: 2, PlanarConfiguration: 1,
      GTModelTypeGeoKey: 2, GTRasterTypeGeoKey: 1, GeographicTypeGeoKey: 4326,
      ModelPixelScale: [10 / w, 10 / h, 0], ModelTiepoint: [0, 0, 0, 0, 10, 0],
    }) as ArrayBuffer;
    const r = await openGeoTiff(buf.byteLength, reader(buf));
    // z=7: tile x=64 (lon 0..2.8). y=61 → lat ~5.6..8.4 (metà alta: rosso), y=63 → lat ~0..2.8 (metà bassa: blu)
    const top = await renderGeoTiffTile(r, 7, 64, 61);
    const bot = await renderGeoTiffTile(r, 7, 64, 63);
    const m = (128 * 256 + 128) * 4;
    expect(top![m]).toBe(255);
    expect(bot![m + 2]).toBe(255);
  });
});

describe("CRS", () => {
  it("riconosce UTM, Web Mercator e WGS84", () => {
    expect(crsDefinition(32633)).toContain("+zone=33");
    expect(crsDefinition(32733)).toContain("+south");
    expect(crsDefinition(3857)).toContain("merc");
    expect(crsDefinition(4326)).toContain("longlat");
  });
  it("rifiuta i CRS sconosciuti", () => expect(crsDefinition(99999)).toBeNull());
});

describe("GeoTIFF proiettato (UTM 33N)", () => {
  it("un punto noto (12.5E, 42N) finisce nel pixel giusto del tile", async () => {
    const proj4 = (await import("proj4")).default;
    const def = crsDefinition(32633)!;
    const [cx, cy] = proj4("+proj=longlat +datum=WGS84 +no_defs", def).forward([12.5, 42.0]);
    // raster 200x200 con pixel da 100 m (20 km), centrato sul punto
    const w = 200, h = 200, px = 100;
    const x0 = Math.round(cx - (w * px) / 2), y1 = Math.round(cy + (h * px) / 2);
    const vals = new Uint8Array(w * h * 3).fill(40);
    const col = Math.floor((cx - x0) / px), row = Math.floor((y1 - cy) / px);
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const o = ((row + dy) * w + (col + dx)) * 3; vals[o] = 255; vals[o + 1] = 0; vals[o + 2] = 0;
    }
    const buf = writeArrayBuffer(vals, {
      width: w, height: h, SamplesPerPixel: 3, BitsPerSample: [8, 8, 8], PhotometricInterpretation: 2, PlanarConfiguration: 1,
      GTModelTypeGeoKey: 1, GTRasterTypeGeoKey: 1, ProjectedCSTypeGeoKey: 32633,
      ModelPixelScale: [px, px, 0], ModelTiepoint: [0, 0, 0, x0, y1, 0],
    }) as ArrayBuffer;
    const r = await openGeoTiff(buf.byteLength, async (o, l) => buf.slice(o, o + l));
    expect(r.epsg).toBe(32633);
    expect(r.boundsLonLat[0]).toBeLessThan(12.5);
    expect(r.boundsLonLat[2]).toBeGreaterThan(12.5);

    const z = 12, n = 2 ** z;
    const tx = Math.floor(((12.5 + 180) / 360) * n);
    const latR = (42 * Math.PI) / 180;
    const fy = (1 - Math.log(Math.tan(latR) + 1 / Math.cos(latR)) / Math.PI) / 2 * n;
    const ty = Math.floor(fy);
    const tile = await renderGeoTiffTile(r, z, tx, ty);
    expect(tile).not.toBeNull();
    const pxX = Math.floor((((12.5 + 180) / 360) * n - tx) * 256);
    const pxY = Math.floor((fy - ty) * 256);
    const o = (pxY * 256 + pxX) * 4;
    expect(Array.from(tile!.slice(o, o + 4))).toEqual([255, 0, 0, 255]);
    // lontano dal punto (dentro il raster) deve essere lo sfondo grigio
    const far = (5 * 256 + 5) * 4;
    expect(tile![far]).toBe(40);
  });
});
