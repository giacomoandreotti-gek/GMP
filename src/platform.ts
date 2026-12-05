/** Ponte verso Tauri. Nel browser (sviluppo) le funzioni offline non sono disponibili. */
import { invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";

export const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export interface MbtilesInfo {
  name: string; format: string; min_zoom: number; max_zoom: number;
  bounds: [number, number, number, number] | null; tile_size: number;
}

export const mbtilesOpen = (id: string, path: string) => invoke<MbtilesInfo>("mbtiles_open", { id, path });
export const mbtilesClose = (id: string) => invoke<void>("mbtiles_close", { id });
export const mbtilesTile = (id: string, z: number, x: number, y: number) =>
  invoke<ArrayBuffer>("mbtiles_tile", { id, z, x, y });
export interface HgtInfo { files: number; bounds: [number, number, number, number]; sizes: number[]; }
export const hgtOpenDir = (path: string) => invoke<HgtInfo>("hgt_open_dir", { path });
export const hgtClose = () => invoke<void>("hgt_close");
export const hgtTile = (z: number, x: number, y: number) => invoke<ArrayBuffer>("hgt_tile", { z, x, y });
export async function pickFolder(): Promise<string | null> {
  const r = await open({ directory: true, multiple: false });
  return typeof r === "string" ? r : null;
}
export const fileSize = (path: string) => invoke<number>("file_size", { path });
export const fileReadRange = (path: string, offset: number, len: number) =>
  invoke<ArrayBuffer>("file_read_range", { path, offset, len });

export async function pickFile(name: string, extensions: string[]): Promise<string | null> {
  const r = await open({ multiple: false, filters: [{ name, extensions }] });
  return typeof r === "string" ? r : null;
}

export async function loadMissionFile(): Promise<{ path: string; text: string } | null> {
  const path = await pickFile("Missione GMPS", ["gmp", "json"]);
  if (!path) return null;
  return { path, text: await invoke<string>("read_text_file", { path }) };
}

export async function saveMissionFile(suggested: string, text: string): Promise<string | null> {
  const path = await save({ defaultPath: suggested, filters: [{ name: "Missione GMPS", extensions: ["gmp"] }] });
  if (!path) return null;
  await invoke("write_text_file", { path, contents: text });
  return path;
}

/** Salva byte in un percorso scelto dall'utente (Tauri) oppure scarica il file (browser). Restituisce il percorso o null se annullato. */
export async function saveBytes(suggested: string, data: Uint8Array | string, filterName: string, ext: string, mime: string): Promise<string | null> {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  if (!isTauri) { downloadBytes(suggested, bytes, mime); return suggested; }
  const path = await save({ defaultPath: suggested, filters: [{ name: filterName, extensions: [ext] }] });
  if (!path) return null;
  await writeBytes(path, bytes);
  return path;
}

export const writeBytes = (path: string, bytes: Uint8Array) =>
  invoke<void>("write_bytes_file", bytes, { headers: { "x-path": encodeURIComponent(path) } });

export function downloadBytes(name: string, bytes: Uint8Array, mime: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Legge un intero file (fino a 64 MB) dal disco. */
export async function readFileBytes(path: string): Promise<Uint8Array> {
  const size = await fileSize(path);
  return new Uint8Array(await fileReadRange(path, 0, size));
}

/** Scarica testo/JSON da un host consentito: via Rust nell'app (niente CORS), via fetch nel browser. */
export async function httpGetText(url: string): Promise<string> {
  if (isTauri) return invoke<string>("http_get_text", { url });
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}

export const aeroDir = () => invoke<string>("aero_dir");
export const aeroDownload = (url: string, name: string) => invoke<number>("aero_download", { url, name });
export const readTextFile = (path: string) => invoke<string>("read_text_file", { path });

export interface AircraftDirs { bundled: string; user: string }
export const aircraftDirs = () => invoke<AircraftDirs>("aircraft_dirs");
export const aircraftReadDir = (path: string) => invoke<{ name: string; text: string }[]>("aircraft_read_dir", { path });
export const openFolder = (path: string) => invoke<void>("open_folder", { path });
export const writeTextFile = (path: string, contents: string) => invoke<void>("write_text_file", { path, contents });
