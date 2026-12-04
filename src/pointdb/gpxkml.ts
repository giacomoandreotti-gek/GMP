/** Lettura tollerante di GPX e KML (solo punti). Senza DOMParser: gira anche nei test in Node. */
export interface DbPoint { name: string; lat: number; lon: number; desc: string; group: string; eleM: number | null }
export interface ParsedPoints { points: DbPoint[]; skipped: number; format: "gpx" | "kml" }

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
export function decodeXml(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_m, c: string) => c.replace(/&/g, "&amp;").replace(/</g, "&lt;")) // il CDATA è testo puro
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] === "#") {
        const c = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(c) && c > 0 && c < 0x110000 ? String.fromCodePoint(c) : m;
      }
      return ENT[e.toLowerCase()] ?? m;
    });
}
const textOf = (xml: string, tag: string): string => {
  const m = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i").exec(xml);
  return m ? decodeXml(m[1]).trim() : "";
};
/** Le descrizioni KML sono spesso HTML: tolgo i tag. */
const plain = (s: string) => s.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const attr = (tag: string, name: string): string | null => {
  const m = new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i").exec(tag);
  return m ? (m[2] ?? m[3]) : null;
};
const valid = (lat: number, lon: number) => Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;

export function parseGpx(xml: string): ParsedPoints {
  const points: DbPoint[] = [];
  let skipped = 0;
  for (const m of xml.matchAll(/<wpt\b([^>]*?)(\/>|>([\s\S]*?)<\/wpt>)/gi)) {
    const lat = parseFloat(attr(m[1], "lat") ?? ""), lon = parseFloat(attr(m[1], "lon") ?? "");
    if (!valid(lat, lon)) { skipped++; continue; }
    const body = m[3] ?? "";
    const ele = parseFloat(textOf(body, "ele"));
    points.push({
      name: textOf(body, "name") || textOf(body, "cmt") || `WPT ${points.length + 1}`,
      lat, lon, desc: plain(textOf(body, "desc") || textOf(body, "cmt")),
      group: textOf(body, "type") || textOf(body, "sym"), eleM: Number.isFinite(ele) ? ele : null,
    });
  }
  return { points, skipped, format: "gpx" };
}

export function parseKml(xml: string): ParsedPoints {
  const points: DbPoint[] = [];
  let skipped = 0;
  const stack: string[] = [];
  const tok = [...xml.matchAll(/<(\/?)(Folder|Document)\b[^>]*>|<Placemark\b[^>]*>([\s\S]*?)<\/Placemark>/gi)];
  tok.forEach((m, i) => {
    if (m[2]) {
      if (m[1]) { stack.pop(); return; }
      // il nome della cartella è il primo <name> prima del contenuto successivo
      const from = m.index! + m[0].length, to = tok[i + 1]?.index ?? xml.length;
      stack.push(textOf(xml.slice(from, to).replace(/<(Style|StyleMap)\b[\s\S]*?<\/\1>/gi, ""), "name"));
      return;
    }
    const body = m[3];
    const pt = /<Point\b[^>]*>([\s\S]*?)<\/Point>/i.exec(body);
    const co = pt ? /<coordinates[^>]*>([\s\S]*?)<\/coordinates>/i.exec(pt[1]) : null;
    if (!co) { skipped++; return; } // linee, poligoni…
    const [lon, lat, ele] = co[1].trim().split(/[\s,]+/).map(parseFloat);
    if (!valid(lat, lon)) { skipped++; return; }
    points.push({
      name: textOf(body, "name") || `Punto ${points.length + 1}`, lat, lon,
      desc: plain(textOf(body, "description")), group: stack.filter(Boolean).slice(-1)[0] ?? "",
      eleM: Number.isFinite(ele) ? ele : null,
    });
  });
  return { points, skipped, format: "kml" };
}

/** Sceglie il formato dal contenuto, non dal nome del file. */
export function parsePointFile(text: string): ParsedPoints {
  const head = text.slice(0, 2000).toLowerCase();
  if (head.includes("<gpx")) return parseGpx(text);
  if (head.includes("<kml") || /<placemark/i.test(text)) return parseKml(text);
  throw new Error("Formato non riconosciuto: servono file GPX o KML/KMZ.");
}
