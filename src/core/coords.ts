import { forward as mgrsForward, toPoint as mgrsToPoint } from "mgrs";

export type CoordFormat = "dec" | "dms" | "ddm" | "mgrs";
export const COORD_FORMATS: { id: CoordFormat; label: string }[] = [
  { id: "dec", label: "Decimali" },
  { id: "dms", label: "Gradi-primi-secondi" },
  { id: "ddm", label: "Gradi e primi (DCS)" },
  { id: "mgrs", label: "MGRS" },
];

function split(v: number) {
  const a = Math.abs(v);
  const d = Math.floor(a);
  return { d, rest: (a - d) * 60 };
}

export function formatCoord(lat: number, lon: number, fmt: CoordFormat): string {
  const ns = lat >= 0 ? "N" : "S", ew = lon >= 0 ? "E" : "W";
  switch (fmt) {
    case "dec":
      return `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
    case "ddm": {
      const a = split(lat), b = split(lon);
      return `${ns} ${String(a.d).padStart(2, "0")}°${a.rest.toFixed(3).padStart(6, "0")}' ${ew} ${String(b.d).padStart(3, "0")}°${b.rest.toFixed(3).padStart(6, "0")}'`;
    }
    case "dms": {
      const f = (v: number, deg: number) => {
        const { d, rest } = split(v);
        let m = Math.floor(rest), s = Math.round((rest - m) * 600) / 10;
        if (s >= 60) { s = 0; m += 1; }
        return `${String(d).padStart(deg, "0")}°${String(m).padStart(2, "0")}'${s.toFixed(1).padStart(4, "0")}"`;
      };
      return `${ns}${f(lat, 2)} ${ew}${f(lon, 3)}`;
    }
    case "mgrs": {
      if (lat > 84 || lat < -80) return formatCoord(lat, lon, "dec");
      const s = mgrsForward([lon, lat], 5); // es. 36SXE1234567890
      const m = /^(\d{1,2}[C-X])([A-Z]{2})(\d{5})(\d{5})$/.exec(s);
      return m ? `${m[1]} ${m[2]} ${m[3]} ${m[4]}` : s;
    }
  }
}

const valid = (lat: number, lon: number) => Math.abs(lat) <= 90 && Math.abs(lon) <= 180;

/** Legge una coordinata in uno dei formati noti. Restituisce null se non riconosciuta. */
export function parseCoord(text: string): { lat: number; lon: number } | null {
  const t = text.trim();
  if (!t) return null;

  // MGRS: nessuna lettera di emisfero N/S/E/W "sola"; es. "36S XE 12345 67890"
  const compact = t.replace(/\s+/g, "").toUpperCase();
  if (/^\d{1,2}[C-HJ-NP-X][A-HJ-NP-Z]{2}(\d{2}|\d{4}|\d{6}|\d{8}|\d{10})$/.test(compact)) {
    try {
      const [lon, lat] = mgrsToPoint(compact);
      return valid(lat, lon) ? { lat, lon } : null;
    } catch { return null; }
  }

  // Con lettere di emisfero: prefisso ("N 37°12.1' E 032°31.4'") o suffisso ("37°12'08"N 32°31'25"E")
  const up = t.toUpperCase().replace(/[,;]/g, " ");
  let m = /^([NS])\s*([^NSEW]+?)\s*([EW])\s*([^NSEW]+)$/.exec(up);
  let latPart: string | undefined, lonPart: string | undefined, ns = "", ew = "";
  if (m) { ns = m[1]; latPart = m[2]; ew = m[3]; lonPart = m[4]; }
  else if ((m = /^([^NSEW]+?)\s*([NS])\s*([^NSEW]+?)\s*([EW])$/.exec(up))) { latPart = m[1]; ns = m[2]; lonPart = m[3]; ew = m[4]; }
  if (latPart !== undefined && lonPart !== undefined) {
    const conv = (s: string, max: number): number | null => {
      const n = s.match(/\d+(?:\.\d+)?/g)?.map(Number);
      if (!n || n.length === 0 || n.length > 3) return null;
      const v = n[0] + (n[1] ?? 0) / 60 + (n[2] ?? 0) / 3600;
      return n.slice(1).some((x) => x >= 60) || v > max ? null : v;
    };
    const la = conv(latPart, 90), lo = conv(lonPart, 180);
    if (la === null || lo === null) return null;
    return { lat: ns === "S" ? -la : la, lon: ew === "W" ? -lo : lo };
  }

  // Decimali con segno: "37.2, 32.5" o "37.2 -32.5"
  const d = /^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/.exec(t);
  if (d) { const lat = +d[1], lon = +d[2]; return valid(lat, lon) ? { lat, lon } : null; }
  return null;
}
