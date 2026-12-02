import { describe, expect, it } from "vitest";
import { addSource, moveSource, sanitizeSources, validateUrlTemplate, canAddOnline, MAX_ONLINE_SOURCES, type MapSource } from "./sources";

const online = (id: string): MapSource => ({ id, kind: "online", name: id, enabled: true, opacity: 1,
  urlTemplate: "https://x.example/{z}/{x}/{y}.png", attribution: "", maxZoom: 18 });
const off = (id: string): MapSource => ({ id, kind: "mbtiles", name: id, enabled: true, opacity: 1, path: "C:\\m.mbtiles" });

describe("sorgenti mappa", () => {
  it("accetta al massimo 2 sorgenti online", () => {
    let l: MapSource[] = [];
    l = addSource(l, online("a")); l = addSource(l, online("b"));
    expect(canAddOnline(l)).toBe(false);
    expect(() => addSource(l, online("c"))).toThrow(/Massimo 2/);
    expect(MAX_ONLINE_SOURCES).toBe(2);
  });
  it("le sorgenti offline non contano nel limite", () => {
    let l: MapSource[] = [online("a"), online("b")];
    l = addSource(l, off("o1")); l = addSource(l, off("o2")); l = addSource(l, { id: "o3", kind: "geotiff", name: "o3", enabled: true, opacity: 1, path: "C:\\g.tif" });
    expect(l).toHaveLength(5);
  });
  it("valida il modello di URL", () => {
    expect(validateUrlTemplate("http://x/{z}/{x}/{y}.png")).toMatch(/https/);
    expect(validateUrlTemplate("https://x/{z}/{x}.png")).toMatch(/\{y\}/);
    expect(validateUrlTemplate("https://x/{z}/{x}/{y}.png")).toBeNull();
  });
  it("sanitize rispetta il limite anche su dati salvati manomessi", () => {
    const raw = [online("a"), online("b"), online("c"), off("o")];
    const out = sanitizeSources(raw);
    expect(out.filter((s) => s.kind === "online")).toHaveLength(2);
    expect(out.some((s) => s.id === "o")).toBe(true);
    expect(sanitizeSources("boh")).toEqual([]);
  });
  it("riordina", () => {
    const l = [online("a"), off("b"), off("c")];
    expect(moveSource(l, "c", -1).map((s) => s.id)).toEqual(["a", "c", "b"]);
    expect(moveSource(l, "a", -1)).toBe(l);
  });
});
