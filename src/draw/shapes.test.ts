import { describe, expect, it } from "vitest";
import { arrowHead, circleRing, drawingFeatures, rectRing } from "./shapes";
import { parseDrawings } from "../core/mission";
import { distanceNm } from "../core/geo";

describe("disegni", () => {
  it("punta di freccia: due ali simmetriche all'estremo, lunghe il 20% del segmento", () => {
    const a: [number, number] = [35, 36], b: [number, number] = [35, 37]; // verso est
    const [w1, w2] = arrowHead(a, b);
    const seg = distanceNm(a[0], a[1], b[0], b[1]);
    const l1 = distanceNm(b[0], b[1], w1[1], w1[0]), l2 = distanceNm(b[0], b[1], w2[1], w2[0]);
    expect(l1).toBeCloseTo(seg * 0.2, 1); expect(l2).toBeCloseTo(l1, 3);
    expect(w1[0]).toBeLessThan(b[1]); expect(w2[0]).toBeLessThan(b[1]); // le ali stanno dietro la punta
    expect((w1[1] - b[0]) * (w2[1] - b[0])).toBeLessThan(0); // una a nord, una a sud
  });
  it("cerchio: i punti distano dal centro quanto il bordo scelto", () => {
    const c: [number, number] = [35, 36], e: [number, number] = [35, 36.2];
    const r = distanceNm(c[0], c[1], e[0], e[1]);
    const ring = circleRing(c, e);
    expect(ring[0]).toEqual(ring.at(-1));
    for (const [lo, la] of ring) expect(distanceNm(c[0], c[1], la, lo)).toBeCloseTo(r, 1);
  });
  it("rettangolo chiuso a 5 punti", () => { const r = rectRing([1, 2], [3, 4]); expect(r).toHaveLength(5); expect(r[0]).toEqual(r[4]); });
  it("features: freccia = asta + punta, linea = 1, testo = nessuna", () => {
    const base = { id: "d", color: "#fff", width: 3 };
    expect(drawingFeatures({ ...base, kind: "arrow", points: [[0, 0], [0, 1]] })).toHaveLength(2);
    expect(drawingFeatures({ ...base, kind: "line", points: [[0, 0], [0, 1], [1, 1]] })).toHaveLength(1);
    expect(drawingFeatures({ ...base, kind: "text", points: [[0, 0]], text: "x" })).toHaveLength(0);
  });
  it("parseDrawings scarta gli elementi non validi e limita i valori", () => {
    const r = parseDrawings([
      { kind: "arrow", points: [[0, 0], [1, 1]], color: "#ff0000", width: 50 },
      { kind: "arrow", points: [[0, 0]] },
      { kind: "boh", points: [[0, 0], [1, 1]] },
      { kind: "text", points: [[2, 3]], text: "FLOT", size: 99, color: "rosso" },
    ]);
    expect(r).toHaveLength(2);
    expect(r[0].width).toBe(10); expect(r[0].color).toBe("#ff0000");
    expect(r[1]).toMatchObject({ kind: "text", text: "FLOT", size: 48, color: "#ffffff" });
    expect(parseDrawings(undefined)).toEqual([]);
  });
  it("stili: tratteggio e opacità finiscono nelle proprietà; le punte restano continue", () => {
    const base = { id: "d", color: "#fff", width: 3 };
    const f = drawingFeatures({ ...base, kind: "line", points: [[0, 0], [0, 1]], dash: "dashdot", opacity: 0.5, arrowStart: true, arrowEnd: true });
    expect(f).toHaveLength(3);
    expect(f[0].properties).toMatchObject({ dash: "dashdot", lop: 0.5 });
    expect(f[1].properties?.dash).toBe("solid"); expect(f[2].properties?.dash).toBe("solid");
    expect(drawingFeatures({ ...base, kind: "arrow", points: [[0, 0], [0, 1]], arrowEnd: false })).toHaveLength(1);
    const c = drawingFeatures({ ...base, kind: "circle", points: [[0, 0], [0, 1]], fillOpacity: 0.4 });
    expect(c).toHaveLength(2); expect(c[0].properties?.fop).toBe(0.4);
  });
  it("parseDrawings conserva stile, opacità e frecce, scarta valori non validi", () => {
    const [d] = parseDrawings([{ kind: "line", points: [[0, 0], [1, 1]], dash: "dot", opacity: 7, arrowEnd: true, color: "#112233", width: 3 }, ]);
    expect(d).toMatchObject({ dash: "dot", opacity: 1, arrowEnd: true });
    expect(parseDrawings([{ kind: "line", points: [[0, 0], [1, 1]], dash: "boh" }])[0].dash).toBeUndefined();
  });
});
