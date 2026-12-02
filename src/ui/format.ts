import type { FuelUnit } from "../core/types";

export const LB_PER_KG = 2.2046226218;
export const toUnit = (lb: number, u: FuelUnit) => (u === "kg" ? lb / LB_PER_KG : lb);
export const fromUnit = (v: number, u: FuelUnit) => (u === "kg" ? v * LB_PER_KG : v);
export const fmtFuel = (lb: number, u: FuelUnit) => Math.round(toUnit(lb, u)).toLocaleString("it-IT");

export function fmtTime(min: number): string {
  const t = Math.round(min);
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
}

function dms(v: number, pos: string, neg: string): string {
  const a = Math.abs(v);
  const d = Math.floor(a);
  const m = Math.floor((a - d) * 60);
  const s = ((a - d) * 60 - m) * 60;
  return `${pos === "N" || pos === "S" ? String(d).padStart(2, "0") : String(d).padStart(3, "0")}°${String(m).padStart(2, "0")}'${s.toFixed(1).padStart(4, "0")}"${v >= 0 ? pos : neg}`;
}
export const fmtLatLon = (lat: number, lon: number) => `${dms(lat, "N", "S")} ${dms(lon, "E", "W")}`;
export const fmtBrg = (deg: number) => String(Math.round(deg) % 360).padStart(3, "0") + "°";
