/** Sagoma dell'F-16 vista dall'alto (muso in alto), bianca per l'uso come icona SDF colorabile. */
export const HALF: [number, number][] = [[0, 3], [3, 15], [4, 36], [35, 57], [36, 63], [6, 63], [6, 73], [19, 85], [19, 90], [4, 87], [2.5, 93]];

export function renderF16(size = 96): ImageData | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas"); c.width = c.height = size;
  const g = c.getContext("2d"); if (!g) return null;
  const k = size / 96, cx = size / 2;
  g.fillStyle = "#fff"; g.strokeStyle = "#fff"; g.lineJoin = "round"; g.lineWidth = 2 * k;
  g.beginPath();
  HALF.forEach(([x, y], i) => (i ? g.lineTo(cx + x * k, y * k) : g.moveTo(cx + x * k, y * k)));
  [...HALF].reverse().forEach(([x, y]) => g.lineTo(cx - x * k, y * k));
  g.closePath(); g.fill(); g.stroke();
  // presa d'aria ventrale e punte alari (missili): piccoli rettangoli
  g.fillRect(cx - 1.5 * k, 28 * k, 3 * k, 18 * k);
  g.fillRect(cx - 38 * k, 52 * k, 3 * k, 14 * k); g.fillRect(cx + 35 * k, 52 * k, 3 * k, 14 * k);
  return g.getImageData(0, 0, size, size);
}

export function registerF16(map: { hasImage(id: string): boolean; addImage(id: string, d: ImageData, o?: { pixelRatio?: number; sdf?: boolean }): void }) {
  if (map.hasImage("f16")) return;
  const d = renderF16();
  if (d) map.addImage("f16", d, { pixelRatio: 2, sdf: true });
}

/** Sagoma F-16 come SVG (muso in alto) per i marker DOM: segue la mappa in modo sincrono, senza il ritardo delle sorgenti GeoJSON. */
export function f16Svg(color: string, headingDeg: number, px = 38): string {
  const pts = [...HALF.map(([x, y]) => [48 + x, y]), ...[...HALF].reverse().map(([x, y]) => [48 - x, y])].map(([x, y]) => `${x},${y}`).join(" ");
  return `<svg width="${px}" height="${px}" viewBox="0 0 96 96" style="transform:rotate(${Math.round(headingDeg * 10) / 10}deg);display:block;filter:drop-shadow(0 1px 2px #000b)"><polygon points="${pts}" fill="${color}" stroke="#0b1016" stroke-width="3" stroke-linejoin="round"/></svg>`;
}
