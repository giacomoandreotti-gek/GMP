import { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Bullseye, Flight, FuelPlan, FuelUnit, Threat, Zone } from "../core/types";
import { THREAT_KINDS, ZONE_KINDS } from "../core/types";
import { circlePolygon, distanceNm, greatCircleLine, initialBearing } from "../core/geo";
import type { MapSource } from "./sources";
import { fmtFuel } from "../ui/format";

export type Tool = "none" | "wp" | "threat" | "zone" | "measure" | "bullseye";

export interface FlightView { flight: Flight; plan: FuelPlan }

interface Props {
  sources: MapSource[];
  flights: FlightView[];
  activeId: string;
  threats: Threat[];
  zones: Zone[];
  bullseye: Bullseye | null;
  unit: FuelUnit;
  magVarDeg: number;
  selectedId: string | null;
  tool: Tool;
  zoneDraft: [number, number][];
  measure: [number, number][];
  fitBounds: { bounds: [number, number, number, number]; nonce: number } | null;
  onClick: (lat: number, lon: number) => void;
  onMoveWp: (id: string, lat: number, lon: number) => void;
  onMoveThreat: (id: string, lat: number, lon: number) => void;
  onMoveBullseye: (lat: number, lon: number) => void;
  onSelectWp: (id: string) => void;
  onCursor: (lat: number, lon: number) => void;
}

const srcLayerId = (id: string) => `src-${id}`;
const OVERLAY_FIRST = "zones-fill"; // le mappe raster vanno sotto questo livello
const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

function rasterDef(s: MapSource): maplibregl.RasterSourceSpecification {
  if (s.kind === "online") {
    return { type: "raster", tiles: [s.urlTemplate], tileSize: 256, maxzoom: s.maxZoom, attribution: s.attribution };
  }
  const scheme = s.kind === "mbtiles" ? "mbt" : "gtif";
  return {
    type: "raster", tiles: [`${scheme}://${s.id}/{z}/{x}/{y}`], tileSize: 256,
    minzoom: s.minZoom ?? 0, maxzoom: s.maxZoom ?? 19,
    bounds: s.boundsLonLat, attribution: s.name,
  };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const poly = (ring: [number, number][]): GeoJSON.Feature<GeoJSON.Polygon> =>
  ({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [ring] } });

interface MarkerItem {
  key: string; lng: number; lat: number; className: string; html: string;
  draggable?: boolean; anchor?: maplibregl.PositionAnchor; offset?: [number, number];
  onDragEnd?: (lat: number, lon: number) => void; onClick?: () => void; style?: Record<string, string>;
}

function reconcile(map: maplibregl.Map, store: Map<string, maplibregl.Marker>, items: MarkerItem[]) {
  const keys = new Set(items.map((i) => i.key));
  for (const [k, mk] of store) if (!keys.has(k)) { mk.remove(); store.delete(k); }
  for (const it of items) {
    let mk = store.get(it.key);
    if (!mk) {
      const el = document.createElement("div");
      mk = new maplibregl.Marker({ element: el, draggable: !!it.draggable, anchor: it.anchor ?? "left", offset: it.offset ?? [-11, 0] })
        .setLngLat([it.lng, it.lat]).addTo(map);
      const m = mk;
      el.addEventListener("click", (ev) => { ev.stopPropagation(); (el as any)._onClick?.(); });
      m.on("dragend", () => { const ll = m.getLngLat(); (el as any)._onDragEnd?.(ll.lat, ll.lng); });
      store.set(it.key, mk);
    } else {
      mk.setLngLat([it.lng, it.lat]);
    }
    const el = mk.getElement() as HTMLElement & { _onClick?: () => void; _onDragEnd?: (a: number, b: number) => void };
    el._onClick = it.onClick; el._onDragEnd = it.onDragEnd;
    // classList: non cancellare "maplibregl-marker", che posiziona l'elemento
    for (const c of [...el.classList]) if (c !== "maplibregl-marker" && !c.startsWith("maplibregl-")) el.classList.remove(c);
    for (const c of it.className.split(" ").filter(Boolean)) el.classList.add(c);
    if (el.innerHTML !== it.html) el.innerHTML = it.html;
    for (const [k, v] of Object.entries(it.style ?? {})) el.style.setProperty(k, v);
  }
}

export function MapView(p: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const markers = useRef(new Map<string, maplibregl.Marker>());
  const loaded = useRef(false);
  const cb = useRef(p);
  cb.current = p;

  useEffect(() => {
    const m = new maplibregl.Map({
      container: box.current!,
      style: { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "#0e1318" } }] },
      center: [12.5, 42], zoom: 5, attributionControl: false, renderWorldCopies: false, doubleClickZoom: false,
    });
    m.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");
    m.addControl(new maplibregl.ScaleControl({ unit: "nautical" }), "bottom-left");
    m.addControl(new maplibregl.NavigationControl({ showCompass: true }), "top-right");
    m.on("load", () => {
      for (const id of ["zones", "threats", "rings", "routes", "otherwps", "draft"]) m.addSource(id, { type: "geojson", data: EMPTY });
      m.addLayer({ id: "zones-fill", type: "fill", source: "zones", paint: { "fill-color": ["get", "color"], "fill-opacity": 0.14 } });
      m.addLayer({ id: "zones-line", type: "line", source: "zones", paint: { "line-color": ["get", "color"], "line-width": 2, "line-dasharray": [3, 2] } });
      m.addLayer({ id: "threats-fill", type: "fill", source: "threats", paint: { "fill-color": ["get", "color"], "fill-opacity": 0.12 } });
      m.addLayer({ id: "threats-line", type: "line", source: "threats", paint: { "line-color": ["get", "color"], "line-width": 2 } });
      m.addLayer({ id: "rings-line", type: "line", source: "rings", paint: { "line-color": "#ffffff", "line-opacity": 0.35, "line-width": 1, "line-dasharray": [2, 3] } });
      m.addLayer({ id: "routes-line", type: "line", source: "routes", paint: {
        "line-color": ["get", "color"], "line-width": ["case", ["get", "active"], 3.5, 2], "line-opacity": ["case", ["get", "active"], 1, 0.65] } });
      m.addLayer({ id: "otherwps-pt", type: "circle", source: "otherwps", paint: {
        "circle-radius": 4, "circle-color": ["get", "color"], "circle-stroke-color": "#000", "circle-stroke-width": 1 } });
      m.addLayer({ id: "draft-line", type: "line", source: "draft", filter: ["==", ["geometry-type"], "LineString"],
        paint: { "line-color": "#ffffff", "line-width": 2, "line-dasharray": [2, 2] } });
      m.addLayer({ id: "draft-pt", type: "circle", source: "draft", filter: ["==", ["geometry-type"], "Point"],
        paint: { "circle-radius": 5, "circle-color": "#ffffff", "circle-stroke-color": "#000", "circle-stroke-width": 1.5 } });
      loaded.current = true;
      syncSources();
      syncOverlays();
    });
    m.on("click", (e) => cb.current.onClick(e.lngLat.lat, e.lngLat.lng));
    m.on("mousemove", (e) => cb.current.onCursor(e.lngLat.lat, e.lngLat.lng));
    map.current = m;
    return () => { m.remove(); map.current = null; loaded.current = false; markers.current.clear(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function syncSources() {
    const m = map.current;
    if (!m || !loaded.current) return;
    for (const l of m.getStyle().layers) if (l.id.startsWith("src-")) m.removeLayer(l.id);
    for (const id of Object.keys(m.getStyle().sources)) if (id.startsWith("src-")) m.removeSource(id);
    for (const s of cb.current.sources) {
      if (!s.enabled) continue;
      m.addSource(srcLayerId(s.id), rasterDef(s));
      m.addLayer({ id: srcLayerId(s.id), type: "raster", source: srcLayerId(s.id),
        paint: { "raster-opacity": s.opacity, "raster-fade-duration": 0 } }, OVERLAY_FIRST);
    }
  }
  const structKey = p.sources.map((s) => `${s.id}|${s.enabled}|${s.kind === "online" ? s.urlTemplate : s.path}`).join(";");
  useEffect(syncSources, [structKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const m = map.current;
    if (!m || !loaded.current) return;
    for (const s of p.sources) if (s.enabled && m.getLayer(srcLayerId(s.id))) m.setPaintProperty(srcLayerId(s.id), "raster-opacity", s.opacity);
  }, [p.sources]);

  function syncOverlays() {
    const m = map.current;
    if (!m || !loaded.current) return;
    const q = cb.current;
    const set = (id: string, features: GeoJSON.Feature[]) =>
      (m.getSource(id) as maplibregl.GeoJSONSource).setData({ type: "FeatureCollection", features });

    // rotte di tutti i voli + waypoint degli altri voli
    const routes: GeoJSON.Feature[] = [], others: GeoJSON.Feature[] = [];
    for (const { flight } of q.flights) {
      const w = flight.waypoints;
      const coords: [number, number][] = [];
      for (let i = 0; i < w.length - 1; i++) coords.push(...greatCircleLine(w[i].lat, w[i].lon, w[i + 1].lat, w[i + 1].lon, 24));
      if (coords.length) routes.push({ type: "Feature", properties: { color: flight.color, active: flight.id === q.activeId }, geometry: { type: "LineString", coordinates: coords } });
      if (flight.id !== q.activeId) for (const x of w) others.push({ type: "Feature", properties: { color: flight.color }, geometry: { type: "Point", coordinates: [x.lon, x.lat] } });
    }
    set("routes", routes); set("otherwps", others);

    set("threats", q.threats.map((t) => ({ ...poly(circlePolygon(t.lat, t.lon, t.rangeNm)),
      properties: { color: THREAT_KINDS.find((k) => k.id === t.kind)!.color } })));
    set("zones", q.zones.filter((z) => z.points.length >= 3).map((z) => ({ ...poly([...z.points, z.points[0]].map(([la, lo]) => [lo, la] as [number, number])),
      properties: { color: ZONE_KINDS.find((k) => k.id === z.kind)!.color } })));
    set("rings", q.bullseye ? [10, 20, 30, 40, 50, 60].map((r) => ({ type: "Feature" as const, properties: {},
      geometry: { type: "LineString" as const, coordinates: circlePolygon(q.bullseye!.lat, q.bullseye!.lon, r, 90) } })) : []);

    const draft: GeoJSON.Feature[] = [];
    const dz = q.zoneDraft.map(([la, lo]) => [lo, la] as [number, number]);
    if (dz.length >= 2) draft.push({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: dz } });
    for (const c of dz) draft.push({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: c } });
    const ms = q.measure.map(([la, lo]) => [lo, la] as [number, number]);
    if (ms.length === 2) draft.push({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: greatCircleLine(q.measure[0][0], q.measure[0][1], q.measure[1][0], q.measure[1][1], 48) } });
    for (const c of ms) draft.push({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: c } });
    set("draft", draft);
  }

  function syncMarkers() {
    const m = map.current;
    if (!m) return;
    const q = cb.current;
    const items: MarkerItem[] = [];
    const active = q.flights.find((f) => f.flight.id === q.activeId);
    if (active) {
      active.flight.waypoints.forEach((w, i) => {
        const fuel = active.plan.perWaypoint.find((x) => x.id === w.id);
        items.push({
          key: `wp:${w.id}`, lng: w.lon, lat: w.lat, draggable: true,
          className: `wp-marker ${w.id === q.selectedId ? "sel" : ""} ${fuel ? "st-" + fuel.status : ""}`,
          html: `<span class="dot k-${w.kind}" style="background:${active.flight.color}">${i + 1}</span><span class="lbl">${esc(w.name)}${fuel ? `<br>${fuel.status === "empty" ? "VUOTO" : `${fmtFuel(fuel.fuelRemainingLb, q.unit)} ${q.unit}`}` : ""}</span>`,
          onDragEnd: (la, lo) => cb.current.onMoveWp(w.id, la, lo), onClick: () => cb.current.onSelectWp(w.id),
        });
      });
    }
    for (const t of q.threats) {
      const col = THREAT_KINDS.find((k) => k.id === t.kind)!.color;
      items.push({ key: `th:${t.id}`, lng: t.lon, lat: t.lat, draggable: true, className: "thr-marker",
        html: `<span class="tdot" style="background:${col}"></span><span class="lbl">${esc(t.name)} · ${t.rangeNm} nm</span>`,
        onDragEnd: (la, lo) => cb.current.onMoveThreat(t.id, la, lo) });
    }
    for (const z of q.zones) {
      if (z.points.length < 3) continue;
      const la = z.points.reduce((s, x) => s + x[0], 0) / z.points.length, lo = z.points.reduce((s, x) => s + x[1], 0) / z.points.length;
      const col = ZONE_KINDS.find((k) => k.id === z.kind)!.color;
      items.push({ key: `zn:${z.id}`, lng: lo, lat: la, anchor: "center", offset: [0, 0], className: "zone-label",
        html: `<span style="color:${col}">${esc(z.name)}</span>` });
    }
    if (q.bullseye) {
      const b = q.bullseye;
      items.push({ key: "be", lng: b.lon, lat: b.lat, draggable: true, anchor: "center", offset: [0, 0], className: "be-marker",
        html: `<span class="bdot">⊕</span><span class="lbl">${esc(b.name)}</span>`,
        onDragEnd: (la, lo) => cb.current.onMoveBullseye(la, lo) });
    }
    if (q.measure.length === 2) {
      const [a, b] = q.measure;
      const d = distanceNm(a[0], a[1], b[0], b[1]);
      const brg = (initialBearing(a[0], a[1], b[0], b[1]) - q.magVarDeg + 360) % 360;
      items.push({ key: "ms", lng: (a[1] + b[1]) / 2, lat: (a[0] + b[0]) / 2, anchor: "center", offset: [0, -14], className: "measure-label",
        html: `${d.toFixed(1)} nm · ${String(Math.round(brg) % 360).padStart(3, "0")}°${q.magVarDeg ? "M" : "V"}` });
    }
    reconcile(m, markers.current, items);
  }

  useEffect(() => { if (loaded.current) syncOverlays(); },
    [p.flights, p.activeId, p.threats, p.zones, p.bullseye, p.zoneDraft, p.measure]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (map.current) syncMarkers(); },
    [p.flights, p.activeId, p.threats, p.zones, p.bullseye, p.selectedId, p.unit, p.measure, p.magVarDeg]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (box.current) box.current.style.cursor = p.tool !== "none" ? "crosshair" : ""; }, [p.tool]);
  useEffect(() => {
    if (p.fitBounds && map.current) map.current.fitBounds(p.fitBounds.bounds, { padding: 60, duration: 600, maxZoom: 12 });
  }, [p.fitBounds?.nonce]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={box} className="map" />;
}
