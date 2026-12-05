import { isaTempK, kiasToTas } from "./atmosphere";
import { windTriangle } from "./wind";

/** Tipo di velocità di un waypoint: indicata (IAS), vera (TAS), al suolo (GS) o Mach. */
export type SpeedType = "ias" | "tas" | "gs" | "mach";
export const SPEED_TYPES: { id: SpeedType; label: string; unit: string; min: number; max: number; step: number }[] = [
  { id: "ias", label: "IAS", unit: "kt", min: 80, max: 700, step: 10 },
  { id: "tas", label: "TAS", unit: "kt", min: 80, max: 1100, step: 10 },
  { id: "gs", label: "GS", unit: "kt", min: 60, max: 1100, step: 10 },
  { id: "mach", label: "Mach", unit: "", min: 0.2, max: 2.5, step: 0.01 },
];
export const speedInfo = (t: SpeedType | undefined) => SPEED_TYPES.find((x) => x.id === (t ?? "ias"))!;

/** Velocità del suono (kt) alla quota, atmosfera ISA. */
export const speedOfSoundKt = (altFt: number) => 38.967854 * Math.sqrt(isaTempK(altFt));

/** KTAS → KIAS (inverso di kiasToTas, per bisezione). */
export function tasToKias(tas: number, altFt: number): number {
  let lo = 0, hi = tas + 1;
  while (kiasToTas(hi, altFt) < tas) hi *= 2;
  for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (kiasToTas(mid, altFt) < tas) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

/** TAS in assenza di vento (la GS conta come TAS). */
export function speedTas(type: SpeedType | undefined, value: number, altFt: number): number {
  switch (type ?? "ias") {
    case "tas": case "gs": return value;
    case "mach": return value * speedOfSoundKt(altFt);
    default: return kiasToTas(value, altFt);
  }
}

/** Converte un valore in un altro tipo mantenendo la stessa velocità (senza vento). */
export function convertSpeed(from: SpeedType | undefined, value: number, to: SpeedType, altFt: number): number {
  const tas = speedTas(from, value, altFt);
  const v = to === "ias" ? tasToKias(tas, altFt) : to === "mach" ? tas / speedOfSoundKt(altFt) : tas;
  return to === "mach" ? Math.round(v * 100) / 100 : Math.round(v);
}

export interface ResolvedSpeed { tasKt: number; gsKt: number; headingTrue: number; windExceedsTas: boolean; kiasEq: number }

/** TAS, GS e prua per una tratta: con GS imposta la TAS è quella che dà la GS richiesta col vento dato. */
export function resolveSpeed(type: SpeedType | undefined, value: number, altFt: number, courseTrue: number, windFromDeg: number, windKt: number): ResolvedSpeed {
  const t = type ?? "ias";
  if (t === "gs") {
    const toward = ((windFromDeg + 180) * Math.PI) / 180, c = (courseTrue * Math.PI) / 180;
    const x = value * Math.sin(c) - windKt * Math.sin(toward), y = value * Math.cos(c) - windKt * Math.cos(toward);
    const tas = Math.max(30, Math.hypot(x, y));
    const heading = ((Math.atan2(x, y) * 180) / Math.PI + 360) % 360;
    return { tasKt: tas, gsKt: value, headingTrue: windKt === 0 ? courseTrue : heading, windExceedsTas: false, kiasEq: tasToKias(tas, altFt) };
  }
  const tas = speedTas(t, value, altFt);
  const tri = windTriangle(courseTrue, tas, windFromDeg, windKt);
  return { tasKt: tas, gsKt: tri.gsKt, headingTrue: tri.headingTrue, windExceedsTas: tri.windExceedsTas, kiasEq: t === "ias" ? value : tasToKias(tas, altFt) };
}

/** Testo breve: «350 IAS», «M0.85». */
export function fmtSpeed(type: SpeedType | undefined, value: number): string {
  const t = type ?? "ias";
  return t === "mach" ? `M${value.toFixed(2)}` : `${Math.round(value)} ${speedInfo(t).label}`;
}
