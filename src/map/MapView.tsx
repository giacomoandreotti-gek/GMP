import { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { FuelPlan, Mission } from "../core/types";
import { greatCircleLine } from "../core/geo";
import type { MapSource } from "./sources";
import { fmtFuel } from "../ui/format";
import type { FuelUnit } from "../core/types";

interface Props {
  sources: MapSource[]; // solo quelle pronte
  mission: Mission;
  plan: FuelPlan;
  unit: FuelUnit;
  selectedId: string | null;
  addMode: boolean;
  fitBounds: { bounds: [number, number, number, number]; nonce: number } | null;
  onAdd: (lat: number, lon: number) => void;
  onMove: (id: string, lat: number, lon: number) => void;
  onSelect: (id: string) => void;
  onCursor: (lat: number, lon: number) => void;
}

const srcLayerId = (id: string) => `src-${id}`;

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

export function MapView(p: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const markers = useRef(new Map<string, maplibregl.Marker>());
  const cb = useRef(p);
  cb.current = p;
  const loaded = useRef(false);

  // Inizializzazione
  useEffect(() => {
    const m = new maplibregl.Map({
      container: box.current!,
      style: { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "#0e1318" } }] },
      center: [12.5, 42], zoom: 5, attributionControl: false,
      renderWorldCopies: false,
    });
    m.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");
    m.addControl(new maplibregl.ScaleControl({ unit: "nautical" }), "bottom-left");
    m.addControl(new maplibregl.NavigationControl({ showCompass: true }), "top-right");
    m.on("load", () => {
      m.addSource("route", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      m.addLayer({ id: "route-line", type: "line", source: "route",
        paint: { "line-color": "#ffb020", "line-width": 3 } });
      loaded.current = true;
      syncSources();
      syncRoute();
    });
    m.on("click", (e) => { if (cb.current.addMode) cb.current.onAdd(e.lngLat.lat, e.lngLat.lng); });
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
        paint: { "raster-opacity": s.opacity, "raster-fade-duration": 0 } }, "route-line");
    }
  }

  const structKey = p.sources.map((s) => `${s.id}|${s.enabled}|${s.kind === "online" ? s.urlTemplate : s.path}`).join(";");
  useEffect(syncSources, [structKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Opacità senza ricostruire
  useEffect(() => {
    const m = map.current;
    if (!m || !loaded.current) return;
    for (const s of p.sources) if (s.enabled && m.getLayer(srcLayerId(s.id))) m.setPaintProperty(srcLayerId(s.id), "raster-opacity", s.opacity);
  }, [p.sources]);

  function syncRoute() {
    const m = map.current;
    if (!m || !loaded.current) return;
    const w = cb.current.mission.waypoints;
    const coords: [number, number][] = [];
    for (let i = 0; i < w.length - 1; i++) coords.push(...greatCircleLine(w[i].lat, w[i].lon, w[i + 1].lat, w[i + 1].lon, 24));
    (m.getSource("route") as maplibregl.GeoJSONSource).setData({
      type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: coords },
    });
  }

  // Rotta + marker
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    syncRoute();
    const wps = p.mission.waypoints;
    const ids = new Set(wps.map((w) => w.id));
    for (const [id, mk] of markers.current) if (!ids.has(id)) { mk.remove(); markers.current.delete(id); }
    wps.forEach((w, i) => {
      let mk = markers.current.get(w.id);
      const fuel = p.plan.perWaypoint.find((x) => x.id === w.id);
      if (!mk) {
        const el = document.createElement("div");
        el.className = "wp-marker";
        el.addEventListener("click", (ev) => { ev.stopPropagation(); cb.current.onSelect(w.id); });
        mk = new maplibregl.Marker({ element: el, draggable: true, anchor: "left", offset: [-11, 0] }).setLngLat([w.lon, w.lat]).addTo(m);
        mk.on("dragend", () => { const ll = mk!.getLngLat(); cb.current.onMove(w.id, ll.lat, ll.lng); });
        markers.current.set(w.id, mk);
      } else {
        mk.setLngLat([w.lon, w.lat]);
      }
      const el = mk.getElement();
      el.classList.toggle("sel", w.id === p.selectedId);
      for (const st of ["ok", "joker", "bingo", "empty"]) el.classList.toggle(`st-${st}`, fuel?.status === st);
      el.innerHTML = `<span class="dot">${i + 1}</span><span class="lbl">${escapeHtml(w.name)}${
        fuel ? `<br>${fmtFuel(fuel.fuelRemainingLb, p.unit)} ${p.unit}` : ""}</span>`;
    });
  }, [p.mission.waypoints, p.plan, p.selectedId, p.unit]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (box.current) box.current.style.cursor = p.addMode ? "crosshair" : ""; }, [p.addMode]);
  useEffect(() => {
    if (p.fitBounds && map.current) map.current.fitBounds(p.fitBounds.bounds, { padding: 60, duration: 600, maxZoom: 12 });
  }, [p.fitBounds?.nonce]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={box} className="map" />;
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
