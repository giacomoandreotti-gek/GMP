import { describe, expect, it } from "vitest";
import { computeLos, destM, domeCells, domeHeightFt, domeShells, NM, visibleAt, visibleIntervals, FT } from "./los";

const LAT = 35, LON = 36;
// pianura a 100 m
const flat = () => 100;
// cresta a est dell'emettitore: 8 km di distanza, 1500 m di quota, larga ~1 km
const ridge = (lat: number, lon: number) => {
  const east = (lon - LON) * 111320 * Math.cos((lat * Math.PI) / 180);
  return Math.abs(east - 8000) < 500 ? 1500 : 100;
};

describe("LOS", () => {
  it("destM: 60 nm verso nord = 1° di latitudine circa", () => {
    const [lo, la] = destM(0, 0, 0, 60 * NM);
    expect(la).toBeCloseTo(1, 1); expect(lo).toBeCloseTo(0, 5);
  });
  it("pianura: bersaglio a 500 ft AGL visibile ovunque entro l'orizzonte radar", () => {
    const m = computeLos({ lat: LAT, lon: LON, rangeM: 20000, elev: flat });
    const iv = visibleIntervals(m, 500 * FT);
    // 500 ft = 152 m sul suolo, antenna a 10 m: orizzonte ≈ 4.12(√10+√152) km >> 20 km? ≈ 63 km
    for (const a of iv) { expect(a).toHaveLength(1); expect(a[0][0]).toBe(0); expect(a[0][1]).toBeCloseTo(20000, -2); }
  });
  it("cresta: a est bersaglio basso nascosto dietro, a ovest tutto visibile", () => {
    const m = computeLos({ lat: LAT, lon: LON, rangeM: 20000, elev: ridge, emitterAglM: 10 });
    const iv = visibleIntervals(m, 100 * FT);
    const east = iv[90], west = iv[270];
    expect(west).toHaveLength(1);
    expect(east.length).toBeGreaterThanOrEqual(1);
    // davanti alla cresta visibile fino a ~7.5 km; dietro (9 km–20 km) nascosto
    expect(east[0][0]).toBe(0);
    expect(east[0][1]).toBeGreaterThan(7000); expect(east[0][1]).toBeLessThan(8200);
    const vis = (d: number) => east.some(([a, b]) => d >= a && d <= b);
    expect(vis(12000)).toBe(false);
    expect(vis(5000)).toBe(true);
  });
  it("cresta: un bersaglio molto alto riappare dietro la cresta (zona d'ombra finita)", () => {
    const m = computeLos({ lat: LAT, lon: LON, rangeM: 20000, elev: ridge, emitterAglM: 10 });
    const hi = visibleIntervals(m, 8000 * FT)[90];
    expect(hi.some(([a, b]) => 12000 >= a && 12000 <= b)).toBe(true);
  });
  it("il test di visibilità puntuale concorda con gli intervalli", () => {
    const m = computeLos({ lat: LAT, lon: LON, rangeM: 20000, elev: ridge });
    const k = Math.round(12000 / m.step);
    expect(visibleAt(m, 90, k, m.ground[90 * (m.n + 1) + k] + 30)).toBe(false);
    expect(visibleAt(m, 270, k, 100 + 30)).toBe(true);
  });
  it("cupola: altezza = distanza (10 nm → ~60.761 ft al centro), tetto 90.000 ft", () => {
    const R = 10 * NM;
    expect(domeHeightFt(R, 0, 90000)).toBeCloseTo(60761, -1);
    expect(domeHeightFt(R, R, 90000)).toBeCloseTo(0, 3);
    expect(domeHeightFt(30 * NM, 0, 90000)).toBe(90000); // vertice = tetto
    expect(domeHeightFt(30 * NM, 0, 20000)).toBe(20000);
    // mezza sfera: zero sul bordo, nessun piano piatto in cima (a metà raggio è a √(1-0.25) del vertice)
    expect(domeHeightFt(30 * NM, 15 * NM, 90000)).toBeCloseTo(90000 * Math.sqrt(0.75), 3);
    expect(domeHeightFt(30 * NM, 30 * NM, 90000)).toBeCloseTo(0, 3);
    const sh = domeShells(R, 90000, 10);
    expect(sh).toHaveLength(10);
    expect(sh[0].topM).toBeGreaterThan(sh[9].topM);
  });
  it("volume d'ingaggio: dietro la cresta il fondo sale sopra il terreno, in pianura coincide col suolo", () => {
    const m = computeLos({ lat: LAT, lon: LON, rangeM: 30 * NM, elev: ridge });
    const cells = domeCells(m, 90000, 60, 20);
    // celle a est oltre la cresta: fondo molto sopra il suolo; a ovest: fondo = suolo
    const nearest = (az: number, ringIdx: number) => cells.reduce((best, c) => {
      const [lo, la] = c.centre; const b = (Math.atan2((lo - LON) * Math.cos((la * Math.PI) / 180), la - LAT) * 180) / Math.PI;
      const brg = (b + 360) % 360; const dd = Math.abs(brg - az);
      const rr = Math.hypot((lo - LON) * 111320 * Math.cos((la * Math.PI) / 180), (la - LAT) * 110574);
      const score = dd + Math.abs(rr - ringIdx) / 5000;
      return !best || score < best.s ? { s: score, c } : best;
    }, null as null | { s: number; c: (typeof cells)[number] })?.c;
    const far = 0.9 * 30 * NM;
    const east = nearest(93, far)!, west = nearest(273, far)!;
    expect(east.floorM - east.groundM).toBeGreaterThan(3000);
    expect(west.floorM - west.groundM).toBeLessThan(400); // solo orizzonte radar (curvatura)
    expect(east.topM).toBeGreaterThan(east.floorM);
  });
});
