/** Archivio persistente (IndexedDB) delle banche dati punti importate; restano tra una sessione e l'altra. */
import type { DbPoint } from "./gpxkml";

export interface PointLayer { id: string; name: string; color: string; visible: boolean; points: DbPoint[] }

const DB = "gmp-pointdb", STORE = "layers";
const open = () => new Promise<IDBDatabase>((res, rej) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "id" });
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});
const tx = async <T,>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
  const db = await open();
  return new Promise<T>((res, rej) => {
    const r = f(db.transaction(STORE, mode).objectStore(STORE));
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
};
export const listLayers = async (): Promise<PointLayer[]> => { try { return await tx("readonly", (s) => s.getAll() as IDBRequest<PointLayer[]>); } catch { return []; } };
export const saveLayer = (l: PointLayer) => tx("readwrite", (s) => s.put(l)).then(() => undefined);
export const deleteLayer = (id: string) => tx("readwrite", (s) => s.delete(id)).then(() => undefined);

const PALETTE = ["#ff9f1c", "#2ec4ff", "#ff4fd8", "#b6ff3b", "#ffd60a", "#9d7bff", "#ff5d5d"];
export const nextColor = (n: number) => PALETTE[n % PALETTE.length];
export const layerGeoJson = (layers: PointLayer[]): GeoJSON.FeatureCollection => ({
  type: "FeatureCollection",
  features: layers.filter((l) => l.visible).flatMap((l) => l.points.map((p, i) => ({
    type: "Feature" as const, geometry: { type: "Point" as const, coordinates: [p.lon, p.lat] },
    properties: { layer: l.id, idx: i, name: p.name, color: l.color },
  }))),
});
