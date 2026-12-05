import { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { DASH_STYLES } from "../core/types";
import { flightTimes, fmtClock } from "../core/timing";
import type { Bullseye, Drawing, Holding, Flight, FuelPlan, FuelUnit, MapPoint, Threat, Zone } from "../core/types";
import { drawingFeatures } from "../draw/shapes";
import { holdingPath } from "../holding/holding";
import { pointColor, pointSvg } from "./pointIcon";
import { DEFAULT_THREAT_OPACITY, DEFAULT_ZONE_OPACITY, THREAT_KINDS, ZONE_KINDS } from "../core/types";
import { circlePolygon, distanceNm, greatCircleLine, initialBearing, intermediatePoint } from "../core/geo";
import type { MapSource } from "./sources";
import { fmtFuel } from "../ui/format";
import { registerAeroIcons } from "../aero/icons";
import { f16Svg, registerF16 } from "../rehearsal/f16";
import { demSource, type TerrainMode } from "./terrain";

export type Tool = "none" | "wp" | "threat" | "zone" | "measure" | "bullseye" | "point" | "draw" | "holding";

export interface FlightView { flight: Flight; plan: FuelPlan }

interface Props {
  sources: MapSource[];
  /** Origine DEM già risolta (off = nessun terreno); view3d inclina la camera. */
  terrain: { mode: TerrainMode; exag: number; view3d: boolean };
  flights: FlightView[];
  activeId: string;
  threats: Threat[];
  points: MapPoint[];
  selectedPointId: string | null;
  onMovePoint: (id: string, lat: number, lon: number) => void;
  onSelectPoint: (id: string) => void;
  zones: Zone[];
  /** Disegni liberi e anteprima di quello in corso. */
  drawings: Drawing[];
  holdings: { h: Holding; lat: number; lon: number; inboundDeg: number; linked: boolean }[];
  selectedHoldingId: string | null;
  onSelectHolding: (id: string) => void;
  onMoveHolding: (id: string, lat: number, lon: number) => void;
  drawDraft: Drawing | null;
  onMoveDrawingText: (id: string, lat: number, lon: number) => void;
  selectedDrawingId: string | null;
  onSelectDrawing: (id: string | null) => void;
  onMoveDrawingVertex: (id: string, i: number, lat: number, lon: number) => void;
  onMoveDrawing: (id: string, dLat: number, dLon: number) => void;
  onInsertDrawingVertex: (id: string, i: number, lat: number, lon: number) => void;
  onRemoveDrawingVertex: (id: string, i: number) => void;
  /** Inserisce un waypoint nel volo attivo alla posizione `idx` (clic sul «+» tra due waypoint). */
  onInsertWp: (idx: number, lat: number, lon: number) => void;
  /** Area visibile (LOS) calcolata per alcune minacce, cupole e cilindri 3D (già in coordinate e quote pronte). */
  losAreas: GeoJSON.FeatureCollection;
  volumes: { domes: GeoJSON.FeatureCollection; rozs: GeoJSON.FeatureCollection };
  bullseye: Bullseye | null;
  unit: FuelUnit;
  magVarDeg: number;
  selectedId: string | null;
  selectedZoneId: string | null;
  lockAll: boolean;
  tool: Tool;
  zoneDraft: [number, number][];
  measure: [number, number][];
  /** Aeroporti da mostrare (GeoJSON con id, ident, size) e posizione di quello selezionato. */
  airports: GeoJSON.FeatureCollection | null;
  airportSel: { lat: number; lon: number } | null;
  /** Radioaiuti (VOR, VORTAC, TACAN, DME, NDB) e interruttori di visibilità. */
  navaids: GeoJSON.FeatureCollection | null;
  aeroShow: { apt: boolean; nav: boolean };
  /** Banche dati punti importate (GPX/KML) e punto selezionato. */
  userPoints: GeoJSON.FeatureCollection | null;
  userPointSel: { lat: number; lon: number } | null;
  onSelectUserPoint: (layer: string, idx: number) => void;
  onSelectAirport: (id: number | null) => void;
  fitBounds: { bounds: [number, number, number, number]; nonce: number } | null;
  onClick: (lat: number, lon: number) => void;
  onMoveWp: (id: string, lat: number, lon: number) => void;
  onMoveThreat: (id: string, lat: number, lon: number) => void;
  onMoveBullseye: (lat: number, lon: number) => void;
  /** Rehearsal: aerei da mostrare in questo istante (null = disattivato). */
  rehearsal: GeoJSON.Feature[] | null;
  onSelectWp: (id: string) => void;
  /** Tasto destro su un elemento: menu a tendina (blocca / rinomina). */
  onContextMenu: (kind: "wp" | "threat" | "zone" | "point" | "bullseye" | "drawing" | "holding", id: string, x: number, y: number) => void;
  /** Doppio clic su un elemento: apre la finestra corrispondente. */
  onSelectFlight: (id: string) => void;
  onMapContext: (lat: number, lon: number, x: number, y: number) => void;
  onOpen: (kind: "wp" | "threat" | "zone" | "point" | "bullseye" | "drawing" | "holding", id: string) => void;
  onDeselectAll: () => void;
  selectedThreatId: string | null; onSelectThreat: (id: string) => void;
  bullseyeSelected: boolean; onSelectBullseye: () => void;
  onSelectZone: (id: string | null) => void;
  onMoveZoneVertex: (zoneId: string, idx: number, lat: number, lon: number) => void;
  onMoveZone: (zoneId: string, dLat: number, dLon: number) => void;
  onInsertZoneVertex: (zoneId: string, idx: number, lat: number, lon: number) => void;
  onRemoveZoneVertex: (zoneId: string, idx: number) => void;
  onCursor: (lat: number, lon: number) => void;
}

const HOVER_LAYERS = ["airports-large", "airports-medium", "airports-small", "navaids-major", "navaids-minor", "userpts-pt"];
let hoverPopup: maplibregl.Popup | null = null;
let hoverKey = "";
const escHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
/** Niente etichette GL (nessun server di caratteri offline): nome e dati in un popup al passaggio del mouse. */
function hover(m: maplibregl.Map, f: maplibregl.MapGeoJSONFeature | undefined) {
  const key = f ? `${f.layer.id}|${f.properties?.id ?? f.properties?.layer}|${f.properties?.idx ?? ""}` : "";
  if (key === hoverKey) return;
  hoverKey = key;
  hoverPopup?.remove(); hoverPopup = null;
  if (!f || f.geometry.type !== "Point") return;
  const pr = f.properties ?? {};
  const html = f.layer.id.startsWith("airports") ? `<b>${escHtml(String(pr.ident))}</b> ${escHtml(String(pr.name))}`
    : f.layer.id.startsWith("navaids") ? `<b>${escHtml(String(pr.ident))}</b> ${escHtml(String(pr.type))} ${escHtml(String(pr.freq ?? ""))}<br>${escHtml(String(pr.name))}`
    : `<b>${escHtml(String(pr.name))}</b>`;
  hoverPopup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 12, className: "hoverpop" })
    .setLngLat(f.geometry.coordinates as [number, number]).setHTML(html).addTo(m);
}
function showNavPopup(m: maplibregl.Map, f: maplibregl.MapGeoJSONFeature) {
  if (f.geometry.type !== "Point") return;
  const pr = f.properties ?? {};
  const [lon, lat] = f.geometry.coordinates;
  new maplibregl.Popup({ offset: 12, className: "hoverpop" }).setLngLat([lon, lat]).setHTML(
    `<b>${escHtml(String(pr.ident))}</b> · ${escHtml(String(pr.type))}<br>${escHtml(String(pr.name))}<br>${escHtml(String(pr.freq ?? ""))}${pr.ch ? ` · canale ${escHtml(String(pr.ch))}` : ""}<br>${lat.toFixed(4)}, ${lon.toFixed(4)}`).addTo(m);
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
  onDragEnd?: (lat: number, lon: number) => void; onClick?: () => void; onDblClick?: () => void; onContext?: (ev: MouseEvent) => void; style?: Record<string, string>;
}

function reconcile(map: maplibregl.Map, store: Map<string, maplibregl.Marker>, items: MarkerItem[]) {
  const keys = new Set(items.map((i) => i.key));
  for (const [k, mk] of store) if (!keys.has(k)) { mk.remove(); store.delete(k); }
  for (const it of items) {
    let mk = store.get(it.key);
    if (!mk) {
      const el = document.createElement("div");
      mk = new maplibregl.Marker({ element: el, draggable: !!it.draggable, anchor: it.anchor ?? "center", offset: it.offset ?? [0, 0] })
        .setLngLat([it.lng, it.lat]).addTo(map);
      const m = mk;
      el.addEventListener("click", (ev) => { ev.stopPropagation(); (el as any)._onClick?.(); });
      el.addEventListener("dblclick", (ev) => { ev.stopPropagation(); ev.preventDefault(); (el as any)._onDbl?.(); });
      el.addEventListener("contextmenu", (ev) => { ev.preventDefault(); ev.stopPropagation(); (el as any)._onContext?.(ev); });
      m.on("dragend", () => { const ll = m.getLngLat(); (el as any)._onDragEnd?.(ll.lat, ll.lng); });
      store.set(it.key, mk);
    } else {
      mk.setLngLat([it.lng, it.lat]);
    }
    const el = mk.getElement() as HTMLElement & { _onClick?: () => void; _onDbl?: () => void; _onDragEnd?: (a: number, b: number) => void; _onContext?: (ev: MouseEvent) => void };
    el._onClick = it.onClick; el._onDbl = it.onDblClick; el._onDragEnd = it.onDragEnd; el._onContext = it.onContext;
    mk.setDraggable(!!it.draggable);
    // classList: non cancellare "maplibregl-marker", che posiziona l'elemento
    for (const c of [...el.classList]) if (c !== "maplibregl-marker" && !c.startsWith("maplibregl-")) el.classList.remove(c);
    for (const c of it.className.split(" ").filter(Boolean)) el.classList.add(c);
    if (el.innerHTML !== it.html) el.innerHTML = it.html;
    for (const [k, v] of Object.entries(it.style ?? {})) el.style.setProperty(k, v);
  }
}

/** Etichette degli aerei del Rehearsal (marker DOM: lo stile non ha glifi per il testo su livelli). */
function useRehearsalLabels(map: React.MutableRefObject<maplibregl.Map | null>, loaded: React.MutableRefObject<boolean>, features: GeoJSON.Feature[] | null) {
  const store = useRef(new Map<string, maplibregl.Marker>());
  useEffect(() => {
    const m = map.current; if (!m || !loaded.current) return;
    const icons: MarkerItem[] = (features ?? []).map((f) => {
      const [lng, lat] = (f.geometry as GeoJSON.Point).coordinates;
      return { key: `rha:${f.properties!.id}`, lng, lat, className: "rh-ac", anchor: "center" as const, html: f16Svg(String(f.properties!.color), Number(f.properties!.hdg) || 0) };
    });
    const items: MarkerItem[] = [...icons, ...(features ?? []).filter((f) => f.properties?.label).map((f) => {
      const [lng, lat] = (f.geometry as GeoJSON.Point).coordinates;
      const lines = String(f.properties!.label).split("\n").map((l) => esc(l)).join("<br>");
      return { key: `rh:${f.properties!.id}`, lng, lat, className: "rh-label", anchor: "top" as const, offset: [0, 22] as [number, number], html: `<span style="border-color:${f.properties!.color}">${lines}</span>` };
    })];
    reconcile(m, store.current, items);
  }, [features]); // eslint-disable-line react-hooks/exhaustive-deps
}

export function MapView(p: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const markers = useRef(new Map<string, maplibregl.Marker>());
  const loaded = useRef(false);
  useRehearsalLabels(map, loaded, p.rehearsal);
  const cb = useRef(p);
  cb.current = p;

  useEffect(() => {
    const m = new maplibregl.Map({
      container: box.current!,
      style: { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "#0e1318" } }] },
      center: [12.5, 42], zoom: 5, attributionControl: false, renderWorldCopies: false, doubleClickZoom: false, maxPitch: 80,
    });
    m.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");
    m.addControl(new maplibregl.ScaleControl({ unit: "nautical" }), "bottom-left");
    m.addControl(new maplibregl.NavigationControl({ showCompass: true }), "top-right");
    m.on("load", () => {
      for (const id of ["zones", "threats", "rings", "routes", "otherwps", "draft", "drawings", "holdings"]) m.addSource(id, { type: "geojson", data: EMPTY });
      m.addLayer({ id: "zones-fill", type: "fill", source: "zones", paint: { "fill-color": ["get", "color"], "fill-opacity": ["get", "op"] } });
      m.addLayer({ id: "zones-line", type: "line", source: "zones", filter: ["!=", ["get", "open"], true], paint: { "line-color": ["get", "color"], "line-width": ["case", ["get", "selected"], 4, 2], "line-dasharray": [3, 2] } });
      m.addLayer({ id: "zones-open", type: "line", source: "zones", filter: ["==", ["get", "open"], true], layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": ["get", "color"], "line-width": ["case", ["get", "selected"], 6, 4], "line-opacity": ["get", "lop"] } });
      m.addLayer({ id: "holdings-line", type: "line", source: "holdings", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ["get", "color"], "line-width": ["case", ["get", "sel"], 4, 2.6] } });
      m.addLayer({ id: "drawings-fill", type: "fill", source: "drawings", filter: ["==", ["get", "fill"], true], paint: { "fill-color": ["get", "color"], "fill-opacity": ["get", "fop"] } });
      for (const ds of DASH_STYLES) {
        m.addLayer({ id: ds.id === "solid" ? "drawings-line" : `drawings-line-${ds.id}`, type: "line", source: "drawings", filter: ["all", ["!=", ["get", "fill"], true], ["==", ["get", "dash"], ds.id]],
          layout: { "line-cap": ds.array ? "butt" : "round", "line-join": "round" },
          paint: { "line-color": ["get", "color"], "line-width": ["get", "width"], "line-opacity": ["get", "lop"], ...(ds.array ? { "line-dasharray": ds.array } : {}) } });
      }
      for (const id of ["los", "domes", "rozs"]) m.addSource(id, { type: "geojson", data: EMPTY });
      m.addLayer({ id: "threats-fill", type: "fill", source: "threats", filter: ["!=", ["get", "los"], true], paint: { "fill-color": ["get", "color"], "fill-opacity": ["get", "op"] } });
      m.addLayer({ id: "los-fill", type: "fill", source: "los", paint: { "fill-color": ["get", "color"], "fill-opacity": ["get", "op"], "fill-antialias": false } });
      m.addLayer({ id: "threats-line", type: "line", source: "threats", filter: ["!=", ["get", "los"], true], paint: { "line-color": ["get", "color"], "line-width": 2 } });
      m.addLayer({ id: "threats-line-los", type: "line", source: "threats", filter: ["==", ["get", "los"], true], paint: { "line-color": ["get", "color"], "line-width": 1.2, "line-opacity": 0.6, "line-dasharray": [2, 3] } });
      m.addLayer({ id: "domes-3d", type: "fill-extrusion", source: "domes", paint: { "fill-extrusion-color": ["get", "color"], "fill-extrusion-height": ["get", "h"], "fill-extrusion-base": ["get", "b"], "fill-extrusion-opacity": 0.2, "fill-extrusion-vertical-gradient": false } });
      m.addLayer({ id: "rozs-3d", type: "fill-extrusion", source: "rozs", paint: { "fill-extrusion-color": ["get", "color"], "fill-extrusion-height": ["get", "h"], "fill-extrusion-base": ["get", "b"], "fill-extrusion-opacity": 0.4 } });
      m.addLayer({ id: "rings-line", type: "line", source: "rings", paint: { "line-color": "#ffffff", "line-opacity": 0.35, "line-width": 1, "line-dasharray": [2, 3] } });
      m.addLayer({ id: "routes-line", type: "line", source: "routes", paint: {
        "line-color": ["get", "color"], "line-width": ["case", ["get", "active"], 3.5, 2], "line-opacity": ["case", ["get", "active"], 1, 0.65] } });
      m.addLayer({ id: "otherwps-pt", type: "circle", source: "otherwps", paint: {
        "circle-radius": 4, "circle-color": ["get", "color"], "circle-stroke-color": "#000", "circle-stroke-width": 1 } });
      m.addLayer({ id: "draft-line", type: "line", source: "draft", filter: ["==", ["geometry-type"], "LineString"],
        paint: { "line-color": "#ffffff", "line-width": 2, "line-dasharray": [2, 2] } });
      m.addLayer({ id: "draft-pt", type: "circle", source: "draft", filter: ["==", ["geometry-type"], "Point"],
        paint: { "circle-radius": 5, "circle-color": "#ffffff", "circle-stroke-color": "#000", "circle-stroke-width": 1.5 } });
      m.addSource("airports", { type: "geojson", data: EMPTY });
      m.addSource("airsel", { type: "geojson", data: EMPTY });
      registerAeroIcons(m);
      m.addSource("navaids", { type: "geojson", data: EMPTY });
      m.addSource("userpts", { type: "geojson", data: EMPTY });
      m.addSource("userptsel", { type: "geojson", data: EMPTY });
      m.addLayer({ id: "userpts-pt", type: "circle", source: "userpts", paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 3, 2.5, 10, 5], "circle-color": ["get", "color"], "circle-stroke-color": "#000", "circle-stroke-width": 1, "circle-opacity": 0.95 } });
      m.addLayer({ id: "userptsel-ring", type: "circle", source: "userptsel", paint: { "circle-radius": 10, "circle-color": "#ffffff", "circle-opacity": 0.12, "circle-stroke-color": "#fff", "circle-stroke-width": 2 } });
      const navSize = ["interpolate", ["linear"], ["zoom"], 4, 0.6, 9, 0.9, 13, 1.1] as maplibregl.ExpressionSpecification;
      // radioaiuti principali (VOR/VORTAC/TACAN) da zoom 5; DME e NDB solo ravvicinati
      m.addLayer({ id: "navaids-major", type: "symbol", source: "navaids", minzoom: 5, filter: ["==", ["get", "major"], true],
        layout: { "icon-image": ["get", "icon"], "icon-size": navSize, "icon-allow-overlap": true } });
      m.addLayer({ id: "navaids-minor", type: "symbol", source: "navaids", minzoom: 9, filter: ["==", ["get", "major"], false],
        layout: { "icon-image": ["get", "icon"], "icon-size": navSize, "icon-allow-overlap": true } });
      // aeroporti: cerchio con barra pista orientata come la pista principale
      for (const [sz, minzoom, k] of [["large", 2, 1], ["medium", 5, 0.85], ["small", 8, 0.7]] as const)
        m.addLayer({ id: `airports-${sz}`, type: "symbol", source: "airports", minzoom, filter: ["==", ["get", "size"], sz],
          layout: { "icon-image": "apt", "icon-size": k, "icon-rotate": ["get", "rot"], "icon-rotation-alignment": "map", "icon-allow-overlap": true } });
      m.addLayer({ id: "airsel-ring", type: "circle", source: "airsel", paint: { "circle-radius": 11, "circle-color": "#39ff14", "circle-opacity": 0.15, "circle-stroke-color": "#39ff14", "circle-stroke-width": 2 } });
      // Rehearsal: aerei animati (icona F-16 colorata col volo, ruotata sulla prua)
      registerF16(m);
      m.addSource("rehearsal", { type: "geojson", data: EMPTY });
      m.addLayer({ id: "rehearsal-ac", type: "symbol", source: "rehearsal",
        layout: { "icon-image": "f16", "icon-size": 0.8, "icon-rotate": ["get", "hdg"], "icon-rotation-alignment": "map", "icon-pitch-alignment": "map", "icon-allow-overlap": true, "icon-ignore-placement": true },
        paint: { "icon-color": ["get", "color"], "icon-halo-color": "#000", "icon-halo-width": 1.5 } });
      loaded.current = true;
      syncAirports();
      syncSources();
      syncOverlays();
      syncTerrain();
    });
    m.on("contextmenu", (e) => {
      if (cb.current.tool !== "none") return;
      e.originalEvent.preventDefault();
      const box: [[number, number], [number, number]] = [[e.point.x - 7, e.point.y - 7], [e.point.x + 7, e.point.y + 7]];
      const dl = ["drawings-fill", ...DASH_STYLES.map((d) => (d.id === "solid" ? "drawings-line" : `drawings-line-${d.id}`))].filter((l) => m.getLayer(l));
      const dr = m.queryRenderedFeatures(box, { layers: dl })[0];
      const { clientX: x, clientY: y } = e.originalEvent;
      if (dr) { cb.current.onContextMenu("drawing", dr.properties?.id as string, x, y); return; }
      const z = m.queryRenderedFeatures(box, { layers: ["zones-fill", "zones-open"].filter((l) => m.getLayer(l)) })[0];
      if (z) { cb.current.onContextMenu("zone", z.properties?.id as string, x, y); return; }
      cb.current.onMapContext(e.lngLat.lat, e.lngLat.lng, x, y);
    });
    m.on("dblclick", (e) => {
      if (cb.current.tool !== "none") return;
      const box: [[number, number], [number, number]] = [[e.point.x - 7, e.point.y - 7], [e.point.x + 7, e.point.y + 7]];
      const dl = ["drawings-fill", ...DASH_STYLES.map((d) => (d.id === "solid" ? "drawings-line" : `drawings-line-${d.id}`))].filter((l) => m.getLayer(l));
      const dr = m.queryRenderedFeatures(box, { layers: dl })[0];
      if (dr) { cb.current.onOpen("drawing", dr.properties?.id as string); return; }
      const z = m.queryRenderedFeatures(box, { layers: ["zones-fill", "zones-open"].filter((l) => m.getLayer(l)) })[0];
      if (z) cb.current.onOpen("zone", z.properties?.id as string);
    });
    m.on("click", (e) => {
      if (cb.current.tool === "none") {
        const ap = m.queryRenderedFeatures(e.point, { layers: ["airports-large", "airports-medium", "airports-small"].filter((l) => m.getLayer(l)) })[0];
        if (ap) { cb.current.onSelectAirport(ap.properties?.id as number); return; }
        const nv = m.queryRenderedFeatures(e.point, { layers: ["navaids-major", "navaids-minor"].filter((l) => m.getLayer(l)) })[0];
        if (nv) { showNavPopup(m, nv); return; }
        const up = m.queryRenderedFeatures(e.point, { layers: ["userpts-pt"] })[0];
        if (up) { cb.current.onSelectUserPoint(up.properties?.layer as string, up.properties?.idx as number); return; }
        const rt = m.queryRenderedFeatures([[e.point.x - 6, e.point.y - 6], [e.point.x + 6, e.point.y + 6]], { layers: ["otherwps-pt", "routes-line"].filter((l) => m.getLayer(l)) }).find((f) => f.properties?.fid && f.properties.fid !== cb.current.activeId);
        if (rt) { cb.current.onSelectFlight(rt.properties!.fid as string); return; }
        const dr = m.queryRenderedFeatures([[e.point.x - 7, e.point.y - 7], [e.point.x + 7, e.point.y + 7]], { layers: ["drawings-fill", ...DASH_STYLES.map((d) => (d.id === "solid" ? "drawings-line" : `drawings-line-${d.id}`))].filter((l) => m.getLayer(l)) })[0];
        if (dr) { cb.current.onSelectDrawing(dr.properties?.id as string); cb.current.onSelectZone(null); return; }
        cb.current.onSelectDrawing(null);
        const f = m.queryRenderedFeatures([[e.point.x - 6, e.point.y - 6], [e.point.x + 6, e.point.y + 6]], { layers: ["zones-fill", "zones-open"] })[0];
        if (f) { cb.current.onSelectZone(f.properties?.id as string); return; }
        cb.current.onSelectZone(null); cb.current.onDeselectAll();
      }
      cb.current.onClick(e.lngLat.lat, e.lngLat.lng);
    });
    m.on("mousemove", (e) => {
      cb.current.onCursor(e.lngLat.lat, e.lngLat.lng);
      const hit = m.queryRenderedFeatures(e.point, { layers: HOVER_LAYERS.filter((l) => m.getLayer(l)) })[0];
      const rt = !hit && cb.current.tool === "none" && m.queryRenderedFeatures([[e.point.x - 5, e.point.y - 5], [e.point.x + 5, e.point.y + 5]], { layers: ["otherwps-pt", "routes-line"].filter((l) => m.getLayer(l)) }).find((f) => f.properties?.fid && f.properties.fid !== cb.current.activeId);
      m.getCanvas().style.cursor = (hit || rt) && cb.current.tool === "none" ? "pointer" : "";
      hover(m, hit);
    });
    const ro = new ResizeObserver(() => m.resize());
    ro.observe(box.current!);
    map.current = m;
    (window as unknown as { __gmpMap?: maplibregl.Map }).__gmpMap = m; // per i test automatici
    return () => { ro.disconnect(); m.remove(); map.current = null; loaded.current = false; markers.current.clear(); };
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

  /** Terreno 3D: sorgente raster-dem + setTerrain; le mappe raster vengono drappeggiate sul rilievo. */
  function syncTerrain() {
    const m = map.current;
    if (!m || !loaded.current) return;
    const t = cb.current.terrain;
    const def = t.mode === "off" ? null : demSource(t.mode);
    const hasSrc = !!m.getSource("dem");
    const curKey = (m.getSource("dem") as unknown as { _gmpKey?: string } | undefined)?._gmpKey;
    const wantKey = def ? def.tiles[0] : null;
    if (hasSrc && curKey !== wantKey) { m.setTerrain(null); if (m.getLayer("dem-shade")) m.removeLayer("dem-shade"); m.removeSource("dem"); }
    if (def && !m.getSource("dem")) {
      m.addSource("dem", { type: "raster-dem", tiles: def.tiles, tileSize: 256, maxzoom: def.maxzoom, encoding: "terrarium" });
      (m.getSource("dem") as unknown as { _gmpKey: string })._gmpKey = def.tiles[0];
    }
    // ombreggiatura del rilievo: sotto le mappe raster, così si vede il terreno anche senza mappe caricate
    if (def && !m.getLayer("dem-shade")) {
      const firstMap = m.getStyle().layers.find((l) => l.id.startsWith("src-"))?.id ?? OVERLAY_FIRST;
      m.addLayer({ id: "dem-shade", type: "hillshade", source: "dem",
        paint: { "hillshade-exaggeration": 0.9, "hillshade-shadow-color": "#000000", "hillshade-highlight-color": "#c9d6e3", "hillshade-accent-color": "#566a7e" } }, firstMap);
    }
    if (def && t.view3d) m.setTerrain({ source: "dem", exaggeration: t.exag });
    else m.setTerrain(null);
    const wantPitch = def && t.view3d ? 60 : 0;
    if (def && t.view3d && m.getPitch() < 5) m.easeTo({ pitch: wantPitch, duration: 600 });
    if (!(def && t.view3d) && m.getPitch() > 0) m.easeTo({ pitch: 0, bearing: 0, duration: 400 });
  }
  const terrainKey = `${p.terrain.mode}|${p.terrain.exag}|${p.terrain.view3d}`;
  useEffect(syncTerrain, [terrainKey]); // eslint-disable-line react-hooks/exhaustive-deps

  function syncAirports() {
    const m = map.current;
    if (!m || !loaded.current) return;
    const q = cb.current;
    (m.getSource("airports") as maplibregl.GeoJSONSource | undefined)?.setData(q.airports ?? EMPTY);
    (m.getSource("navaids") as maplibregl.GeoJSONSource | undefined)?.setData(q.navaids ?? EMPTY);
    const one = (s: { lat: number; lon: number } | null): GeoJSON.FeatureCollection => s
      ? { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [s.lon, s.lat] } }] } : EMPTY;
    (m.getSource("airsel") as maplibregl.GeoJSONSource | undefined)?.setData(one(q.airportSel));
    (m.getSource("userpts") as maplibregl.GeoJSONSource | undefined)?.setData(q.userPoints ?? EMPTY);
    (m.getSource("userptsel") as maplibregl.GeoJSONSource | undefined)?.setData(one(q.userPointSel));
    const vis = (ids: string[], on: boolean) => { for (const id of ids) if (m.getLayer(id)) m.setLayoutProperty(id, "visibility", on ? "visible" : "none"); };
    vis(["airports-large", "airports-medium", "airports-small", "airsel-ring"], q.aeroShow.apt);
    vis(["navaids-major", "navaids-minor"], q.aeroShow.nav);
  }
  useEffect(syncAirports, [p.airports, p.navaids, p.userPoints, p.aeroShow.apt, p.aeroShow.nav, p.airportSel?.lat, p.airportSel?.lon, p.userPointSel?.lat, p.userPointSel?.lon]); // eslint-disable-line react-hooks/exhaustive-deps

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
      if (coords.length) routes.push({ type: "Feature", properties: { color: flight.color, active: flight.id === q.activeId, fid: flight.id }, geometry: { type: "LineString", coordinates: coords } });
      if (flight.id !== q.activeId) for (const x of w) others.push({ type: "Feature", properties: { color: flight.color, fid: flight.id }, geometry: { type: "Point", coordinates: [x.lon, x.lat] } });
    }
    set("routes", routes); set("otherwps", others);

    const losIds = new Set(q.losAreas.features.map((f) => f.properties?.id as string));
    set("threats", q.threats.map((t) => ({ ...poly(circlePolygon(t.lat, t.lon, t.rangeNm)),
      properties: { color: THREAT_KINDS.find((k) => k.id === t.kind)!.color, los: losIds.has(t.id), op: t.opacity ?? DEFAULT_THREAT_OPACITY } })));
    (m.getSource("los") as maplibregl.GeoJSONSource).setData(q.losAreas);
    (m.getSource("domes") as maplibregl.GeoJSONSource).setData(q.volumes.domes);
    (m.getSource("rozs") as maplibregl.GeoJSONSource).setData(q.volumes.rozs);
    set("zones", q.zones.filter((z) => z.points.length >= (z.open ? 2 : 3)).map((z) => {
      const op = z.opacity ?? DEFAULT_ZONE_OPACITY;
      const properties = { id: z.id, op, lop: Math.max(0.7, op), open: z.open === true, selected: z.id === q.selectedZoneId, color: ZONE_KINDS.find((k) => k.id === z.kind)!.color };
      return z.open
        ? { type: "Feature" as const, properties, geometry: { type: "LineString" as const, coordinates: z.points.map(([la, lo]) => [lo, la]) } }
        : { ...poly([...z.points, z.points[0]].map(([la, lo]) => [lo, la] as [number, number])), properties };
    }));
    set("drawings", q.drawings.flatMap(drawingFeatures));
    set("holdings", q.holdings.map(({ h, lat, lon, inboundDeg }) => ({ type: "Feature" as const, properties: { id: h.id, color: h.color, sel: h.id === q.selectedHoldingId },
      geometry: { type: "LineString" as const, coordinates: holdingPath({ lat, lon }, inboundDeg, h.legNm, h.widthNm, h.clockwise).map(([la, lo]) => [lo, la]) } })));
    set("rings", q.bullseye ? [10, 20, 30, 40, 50, 60].map((r) => ({ type: "Feature" as const, properties: {},
      geometry: { type: "LineString" as const, coordinates: circlePolygon(q.bullseye!.lat, q.bullseye!.lon, r, 90) } })) : []);

    const draft: GeoJSON.Feature[] = [];
    const dz = q.zoneDraft.map(([la, lo]) => [lo, la] as [number, number]);
    if (dz.length >= 2) draft.push({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: dz } });
    for (const c of dz) draft.push({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: c } });
    const ms = q.measure.map(([la, lo]) => [lo, la] as [number, number]);
    if (ms.length === 2) draft.push({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: greatCircleLine(q.measure[0][0], q.measure[0][1], q.measure[1][0], q.measure[1][1], 48) } });
    for (const c of ms) draft.push({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: c } });
    if (q.drawDraft) {
      const dd = q.drawDraft;
      for (const f of drawingFeatures(dd)) draft.push({ ...f, properties: { ...f.properties, draft: true } });
      for (const [la, lo] of dd.points) draft.push({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [lo, la] } });
    }
    set("draft", draft);
  }

  function syncMarkers() {
    const m = map.current;
    if (!m) return;
    const q = cb.current;
    const items: MarkerItem[] = [];
    const active = q.flights.find((f) => f.flight.id === q.activeId);
    const times = active ? flightTimes(active.flight, active.plan) : null;
    if (active) {
      active.flight.waypoints.forEach((w, i) => {
        const fuel = active.plan.perWaypoint.find((x) => x.id === w.id);
        const zt = times?.clock.get(w.id);
        const lk = q.lockAll || w.locked;
        items.push({
          key: `wp:${w.id}`, lng: w.lon, lat: w.lat, draggable: !lk,
          className: `wp-marker ${lk ? "locked" : ""} ${w.id === q.selectedId ? "sel" : ""} ${fuel ? "st-" + fuel.status : ""}`,
          html: `${w.kind === "target"
            ? `<span class="dot k-target"><svg viewBox="0 0 22 22"><polygon points="11,1.5 21,20 1,20" fill="${active.flight.color}" stroke="#1b1300" stroke-width="2" stroke-linejoin="round"/></svg><b>${i + 1}</b></span>`
            : `<span class="dot k-${w.kind}" style="background:${active.flight.color}">${i + 1}</span>`}<span class="lbl">${esc(w.name)}${zt !== undefined ? `<br><span class="zt">${fmtClock(zt)}</span>` : ""}${fuel ? `<br>${fuel.status === "empty" ? "VUOTO" : `${fmtFuel(fuel.fuelRemainingLb, q.unit)} ${q.unit}`}` : ""}</span>`,
          onDragEnd: (la, lo) => cb.current.onMoveWp(w.id, la, lo), onClick: () => cb.current.onSelectWp(w.id), onDblClick: () => cb.current.onOpen("wp", w.id), onContext: (ev) => cb.current.onContextMenu("wp", w.id, ev.clientX, ev.clientY),
        });
      });
    }
    if (active && !q.lockAll) {
      const w = active.flight.waypoints;
      for (let i = 0; i < w.length - 1; i++) {
        const mid = intermediatePoint(w[i].lat, w[i].lon, w[i + 1].lat, w[i + 1].lon, 0.5);
        items.push({ key: `wm:${w[i].id}:${w[i + 1].id}`, lng: mid.lon, lat: mid.lat, className: "zone-mid wp-mid", html: "+", anchor: "center", offset: [0, 0],
          onClick: () => cb.current.onInsertWp(i + 1, mid.lat, mid.lon) });
      }
    }
    for (const d of q.drawings) {
      if (d.kind !== "text") continue;
      const dl = q.lockAll || !!d.locked;
      items.push({ key: `dr:${d.id}`, lng: d.points[0][1], lat: d.points[0][0], draggable: !dl, anchor: "center", offset: [0, 0], className: `draw-text ${d.id === q.selectedDrawingId ? "sel" : ""}`,
        html: `<span style="color:${d.color};font-size:${d.size ?? 16}px">${esc(d.text ?? "")}</span>`,
        onClick: () => cb.current.onSelectDrawing(d.id), onDblClick: () => cb.current.onOpen("drawing", d.id), onContext: (ev) => cb.current.onContextMenu("drawing", d.id, ev.clientX, ev.clientY),
        onDragEnd: (la, lo) => cb.current.onMoveDrawingText(d.id, la, lo) });
    }
    const sd = q.drawings.find((d) => d.id === q.selectedDrawingId);
    if (sd && sd.kind !== "text" && !(q.lockAll || sd.locked)) {
      const n = sd.points.length;
      sd.points.forEach(([la, lo], i) => {
        items.push({ key: `dv:${sd.id}:${i}`, lng: lo, lat: la, draggable: true, className: "zone-vertex", html: "",
          onDragEnd: (a, b2) => cb.current.onMoveDrawingVertex(sd.id, i, a, b2),
          onContext: () => { if (sd.kind === "line" && n > 2) cb.current.onRemoveDrawingVertex(sd.id, i); } });
        if (sd.kind === "line" && i < n - 1) {
          const [la2, lo2] = sd.points[i + 1];
          items.push({ key: `dm:${sd.id}:${i}`, lng: (lo + lo2) / 2, lat: (la + la2) / 2, className: "zone-mid", html: "+",
            onClick: () => cb.current.onInsertDrawingVertex(sd.id, i + 1, (la + la2) / 2, (lo + lo2) / 2) });
        }
      });
      const cla = sd.points.reduce((a, x) => a + x[0], 0) / n, clo = sd.points.reduce((a, x) => a + x[1], 0) / n;
      items.push({ key: `dc:${sd.id}`, lng: clo, lat: cla, draggable: true, offset: [0, 22], className: "zone-move", html: "✥",
        onDragEnd: (a, b2) => cb.current.onMoveDrawing(sd.id, a - cla, b2 - clo) });
    }
    for (const { h, lat, lon, inboundDeg, linked } of q.holdings) {
      const lk = q.lockAll || h.locked || linked;
      const fl = h.minAltFt || h.maxAltFt ? ` · ${[h.minAltFt, h.maxAltFt].filter((x) => x).map((x) => (x! >= 18000 ? `FL${Math.round(x! / 100)}` : `${x}ft`)).join("–")}` : "";
      items.push({ key: `hd:${h.id}`, lng: lon, lat, draggable: !lk, offset: linked ? [0, -30] : [0, 0], className: `hold-marker ${lk ? "locked" : ""} ${h.id === q.selectedHoldingId ? "sel" : ""}`,
        html: `<svg viewBox="0 0 24 24" style="transform:rotate(${inboundDeg}deg)"><path d="M12 2 L20 20 L12 15 L4 20 Z" fill="${h.color}" stroke="#0b1016" stroke-width="1.6" stroke-linejoin="round"/></svg><span class="lbl">${esc(h.name)}${esc(fl)}</span>`,
        onDragEnd: (la, lo) => cb.current.onMoveHolding(h.id, la, lo), onClick: () => cb.current.onSelectHolding(h.id), onDblClick: () => cb.current.onOpen("holding", h.id), onContext: (ev) => cb.current.onContextMenu("holding", h.id, ev.clientX, ev.clientY) });
    }
    for (const t of q.threats) {
      const col = THREAT_KINDS.find((k) => k.id === t.kind)!.color;
      const lk = q.lockAll || t.locked;
      items.push({ key: `th:${t.id}`, lng: t.lon, lat: t.lat, draggable: !lk, className: `thr-marker ${lk ? "locked" : ""} ${t.id === q.selectedThreatId ? "sel" : ""}`,
        html: `<span class="tdot" style="background:${col}"></span><span class="lbl">${esc(t.name)} · ${t.rangeNm} nm</span>`,
        onDragEnd: (la, lo) => cb.current.onMoveThreat(t.id, la, lo), onClick: () => cb.current.onSelectThreat(t.id), onDblClick: () => cb.current.onOpen("threat", t.id), onContext: (ev) => cb.current.onContextMenu("threat", t.id, ev.clientX, ev.clientY) });
    }
    for (const t of q.points) {
      const lk = q.lockAll || t.locked;
      items.push({ key: `pt:${t.id}`, lng: t.lon, lat: t.lat, draggable: !lk, className: `pt-marker ${lk ? "locked" : ""} ${t.id === q.selectedPointId ? "sel" : ""}`,
        html: `${pointSvg(t.kind, pointColor(t))}<span class="lbl">${esc(t.name)}</span>`,
        onDragEnd: (la, lo) => cb.current.onMovePoint(t.id, la, lo), onClick: () => cb.current.onSelectPoint(t.id), onDblClick: () => cb.current.onOpen("point", t.id), onContext: (ev) => cb.current.onContextMenu("point", t.id, ev.clientX, ev.clientY) });
    }
    for (const z of q.zones) {
      if (z.points.length < (z.open ? 2 : 3)) continue;
      const la = z.points.reduce((s, x) => s + x[0], 0) / z.points.length, lo = z.points.reduce((s, x) => s + x[1], 0) / z.points.length;
      const col = ZONE_KINDS.find((k) => k.id === z.kind)!.color;
      items.push({ key: `zn:${z.id}`, lng: lo, lat: la, anchor: "center", offset: [0, 0], className: "zone-label",
        html: `<span style="color:${col}">${esc(z.name)}</span>`, onClick: () => cb.current.onSelectZone(z.id), onDblClick: () => cb.current.onOpen("zone", z.id), onContext: (ev) => cb.current.onContextMenu("zone", z.id, ev.clientX, ev.clientY) });
    }
    if (q.bullseye) {
      const b = q.bullseye;
      const lk = q.lockAll || b.locked;
      items.push({ key: "be", lng: b.lon, lat: b.lat, draggable: !lk, anchor: "center", offset: [0, 0], className: `be-marker ${lk ? "locked" : ""} ${q.bullseyeSelected ? "sel" : ""}`,
        html: `<span class="bdot">⊕</span><span class="lbl">${esc(b.name)}</span>`,
        onDragEnd: (la, lo) => cb.current.onMoveBullseye(la, lo), onClick: () => cb.current.onSelectBullseye(), onDblClick: () => cb.current.onOpen("bullseye", "be"), onContext: (ev) => cb.current.onContextMenu("bullseye", "be", ev.clientX, ev.clientY) });
    }
    const sz = q.zones.find((z) => z.id === q.selectedZoneId);
    if (sz && !(q.lockAll || sz.locked)) {
      const n = sz.points.length;
      sz.points.forEach(([la, lo], i) => {
        items.push({ key: `zv:${sz.id}:${i}`, lng: lo, lat: la, draggable: true, className: "zone-vertex", html: "",
          onDragEnd: (a, b2) => cb.current.onMoveZoneVertex(sz.id, i, a, b2),
          onContext: () => { if (n > (sz.open ? 2 : 3)) cb.current.onRemoveZoneVertex(sz.id, i); } });
        if (sz.open && i === n - 1) return;
        const [la2, lo2] = sz.points[(i + 1) % n];
        items.push({ key: `zm:${sz.id}:${i}`, lng: (lo + lo2) / 2, lat: (la + la2) / 2, className: "zone-mid", html: "+",
          onClick: () => cb.current.onInsertZoneVertex(sz.id, i + 1, (la + la2) / 2, (lo + lo2) / 2) });
      });
      const cla = sz.points.reduce((a, x) => a + x[0], 0) / n, clo = sz.points.reduce((a, x) => a + x[1], 0) / n;
      items.push({ key: `zc:${sz.id}`, lng: clo, lat: cla, draggable: true, offset: [0, 22], className: "zone-move", html: "✥",
        onDragEnd: (a, b2) => cb.current.onMoveZone(sz.id, a - cla, b2 - clo) });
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
    [p.flights, p.activeId, p.threats, p.zones, p.bullseye, p.zoneDraft, p.measure, p.selectedZoneId, p.losAreas, p.volumes, p.drawings, p.drawDraft, p.holdings, p.selectedHoldingId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (map.current) syncMarkers(); },
    [p.flights, p.activeId, p.threats, p.points, p.selectedPointId, p.zones, p.bullseye, p.selectedId, p.selectedZoneId, p.lockAll, p.unit, p.measure, p.magVarDeg, p.drawings, p.selectedDrawingId, p.holdings, p.selectedHoldingId, p.selectedThreatId, p.bullseyeSelected]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (box.current) box.current.style.cursor = p.tool !== "none" ? "crosshair" : ""; }, [p.tool]);
  useEffect(() => {
    if (p.fitBounds && map.current) map.current.fitBounds(p.fitBounds.bounds, { padding: 60, duration: 600, maxZoom: 12 });
  }, [p.fitBounds?.nonce]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={box} className="map" />;
}
