/** Simboli da carta aeronautica disegnati su canvas, in verde acceso, registrati come immagini MapLibre. */
export const AERO_GREEN = "#39ff14";
const OUT = "#052b00";
const S = 48; // pixel del canvas; mostrato a 24 px (pixelRatio 2)
const C = S / 2;

type Draw = (g: CanvasRenderingContext2D) => void;

function hexPath(g: CanvasRenderingContext2D, r: number) {
  g.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i; // vertici a 0°,60°… (lati piatti in alto/basso)
    const x = C + r * Math.cos(a), y = C + r * Math.sin(a);
    if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.closePath();
}
/** Contorno nero sotto, tratto verde sopra: leggibile su qualunque sfondo. */
function stroke(g: CanvasRenderingContext2D, w: number) {
  g.lineJoin = "round";
  g.strokeStyle = OUT; g.lineWidth = w + 3; g.stroke();
  g.strokeStyle = AERO_GREEN; g.lineWidth = w; g.stroke();
}
function dot(g: CanvasRenderingContext2D, r: number) {
  g.beginPath(); g.arc(C, C, r, 0, Math.PI * 2);
  g.fillStyle = OUT; g.fill();
  g.beginPath(); g.arc(C, C, r - 1.2, 0, Math.PI * 2);
  g.fillStyle = AERO_GREEN; g.fill();
}
/** Tre alette piene a 120° (VORTAC/TACAN), centrate sulle direzioni `a0`. */
function tabs(g: CanvasRenderingContext2D, r0: number, r1: number, w: number, a0: number) {
  for (let k = 0; k < 3; k++) {
    g.save(); g.translate(C, C); g.rotate(a0 + (k * 2 * Math.PI) / 3);
    g.fillStyle = OUT; g.fillRect(r0 - 1.5, -w / 2 - 1.5, r1 - r0 + 3, w + 3);
    g.fillStyle = AERO_GREEN; g.fillRect(r0, -w / 2, r1 - r0, w);
    g.restore();
  }
}

const ICONS: Record<string, Draw> = {
  // aeroporto: cerchio pieno con barra pista (disegnata orizzontale, ruotata dalla mappa)
  apt: (g) => {
    g.beginPath(); g.arc(C, C, 12, 0, Math.PI * 2);
    g.fillStyle = OUT; g.fill();
    g.beginPath(); g.arc(C, C, 10.5, 0, Math.PI * 2);
    g.fillStyle = AERO_GREEN; g.fill();
    g.fillStyle = OUT; g.fillRect(C - 18, C - 3.8, 36, 7.6);
    g.fillStyle = "#ffffff"; g.fillRect(C - 16.5, C - 2.3, 33, 4.6);
  },
  "nv-vor": (g) => { hexPath(g, 13); stroke(g, 3); dot(g, 3.2); },
  "nv-vordme": (g) => {
    g.beginPath(); g.rect(C - 17, C - 17, 34, 34); stroke(g, 3);
    hexPath(g, 11); stroke(g, 3); dot(g, 3);
  },
  "nv-vortac": (g) => {
    hexPath(g, 11); stroke(g, 3);
    // alette sui lati piatti alternati (a 30°, 150°, 270°)
    tabs(g, 9.5, 19, 7, Math.PI / 6); dot(g, 3);
  },
  "nv-tacan": (g) => {
    g.beginPath(); g.arc(C, C, 9, 0, Math.PI * 2); stroke(g, 3);
    tabs(g, 8, 18, 7, -Math.PI / 2); dot(g, 3);
  },
  "nv-dme": (g) => { g.beginPath(); g.rect(C - 12, C - 12, 24, 24); stroke(g, 3); dot(g, 3); },
  "nv-ndb": (g) => {
    g.setLineDash([3, 4.5]); g.beginPath(); g.arc(C, C, 13, 0, Math.PI * 2); stroke(g, 3);
    g.setLineDash([]); dot(g, 4);
  },
};

export const ICON_IDS = Object.keys(ICONS);

export function renderIcon(id: string): ImageData | null {
  const draw = ICONS[id];
  if (!draw || typeof document === "undefined") return null;
  const cv = document.createElement("canvas");
  cv.width = S; cv.height = S;
  const g = cv.getContext("2d");
  if (!g) return null;
  draw(g);
  return g.getImageData(0, 0, S, S);
}

/** Registra tutte le icone sulla mappa (idempotente). */
export function registerAeroIcons(map: { hasImage(id: string): boolean; addImage(id: string, d: ImageData, o?: { pixelRatio?: number }): void }) {
  for (const id of ICON_IDS) {
    if (map.hasImage(id)) continue;
    const d = renderIcon(id);
    if (d) map.addImage(id, d, { pixelRatio: 2 });
  }
}

/** Icona da usare per il tipo di radioaiuto di OurAirports. */
export function navIcon(type: string): string {
  switch (type) {
    case "VOR": return "nv-vor";
    case "VOR-DME": return "nv-vordme";
    case "VORTAC": return "nv-vortac";
    case "TACAN": return "nv-tacan";
    case "DME": return "nv-dme";
    default: return "nv-ndb"; // NDB, NDB-DME
  }
}
