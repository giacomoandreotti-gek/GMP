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
  const path = await pickFile("Missione GMP", ["gmp", "json"]);
  if (!path) return null;
  return { path, text: await invoke<string>("read_text_file", { path }) };
}

export async function saveMissionFile(suggested: string, text: string): Promise<string | null> {
  const path = await save({ defaultPath: suggested, filters: [{ name: "Missione GMP", extensions: ["gmp"] }] });
  if (!path) return null;
  await invoke("write_text_file", { path, contents: text });
  return path;
}
