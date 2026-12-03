import { describe, expect, it } from "vitest";
import { dcsToLatLon, findTheatre, latLonToDcs } from "./theatres";

describe("teatri DCS", () => {
  const syria = findTheatre("Syria")!;
  it("Siria: punto di parcheggio dell'aeroporto di Minakh", () => {
    const p = dcsToLatLon(syria, 163441.79715572, 107192.0582448);
    expect(p.lat).toBeCloseTo(36.52, 1);
    expect(p.lon).toBeCloseTo(37.04, 1);
  });
  it("andata e ritorno senza perdita (<1 cm)", () => {
    for (const t of ["Syria", "Caucasus", "Nevada", "PersianGulf"]) {
      const th = findTheatre(t)!;
      const ll = dcsToLatLon(th, -123456.7, 98765.4);
      const back = latLonToDcs(th, ll.lat, ll.lon);
      expect(Math.abs(back.x + 123456.7)).toBeLessThan(0.01);
      expect(Math.abs(back.y - 98765.4)).toBeLessThan(0.01);
    }
  });
  it("nome teatro senza distinzione di maiuscole; sconosciuto = undefined", () => {
    expect(findTheatre("syria")?.id).toBe("Syria");
    expect(findTheatre("Atlantide")).toBeUndefined();
  });
});
