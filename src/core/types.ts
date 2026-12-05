export type FuelUnit = "lb" | "kg";

export type WpKind = "takeoff" | "steerpoint" | "ip" | "target" | "egress" | "cap" | "landing";
export const WP_KINDS: { id: WpKind; label: string; short: string }[] = [
  { id: "takeoff", label: "Decollo", short: "TO" },
  { id: "steerpoint", label: "Steerpoint", short: "SP" },
  { id: "ip", label: "IP", short: "IP" },
  { id: "target", label: "Bersaglio", short: "TGT" },
  { id: "egress", label: "Egress", short: "EGR" },
  { id: "cap", label: "CAP / attesa", short: "CAP" },
  { id: "landing", label: "Atterraggio", short: "LND" },
];

import type { SpeedType } from "./speed";
export interface Waypoint {
  id: string;
  name: string;
  kind: WpKind;
  lat: number; // gradi decimali, WGS84
  lon: number;
  altFt: number; // quota in piedi: MSL, oppure sopra il suolo se altRef = "agl"
  /** Riferimento della quota: "msl" (default) o "agl" (sopra il suolo). */
  altRef?: "msl" | "agl";
  /** Velocità indicata (KIAS) da tenere per RAGGIUNGERE questo waypoint. Ignorata per il primo. */
  kias: number;
  /** Tipo di velocità di `kias` (nome storico: è il valore nell'unità scelta): ias (default), tas, gs o mach. */
  spd?: SpeedType;
  /** Minuti di attesa/combattimento su questo waypoint. */
  holdMin: number;
  /** Bloccato: non si sposta col mouse. */
  locked: boolean;
  /** Se importato da un .miz: indice del punto di rotta originale (serve per riscrivere il file). */
  dcsIdx?: number;
}

export interface WindLayer {
  altFt: number;
  dirFromDeg: number; // direzione DA cui soffia, vera
  speedKt: number;
}

export interface Radio { name: string; freq: string }

export type TimingMode = "takeoff" | "tot";

export interface Flight {
  id: string;
  callsign: string;
  aircraftId: string;
  /** Numero di velivoli del volo (informativo: il carburante è per singolo velivolo). */
  count: number;
  color: string;
  startFuelLb: number;
  storesWeightLb: number;
  startupTaxiLb: number;
  takeoffLb: number;
  bingoLb: number;
  jokerLb: number;
  loadout: string;
  /** Drag index della configurazione (usato dai velivoli con consumo a griglia). */
  dragIndex?: number;
  radios: Radio[];
  /** Origine DCS (import da .miz): tipo di velivolo, id del gruppo e coalizione. */
  dcsType?: string;
  dcsGroupId?: number;
  dcsCoalition?: string;
  /** "takeoff": ora di decollo data. "tot": ora su un waypoint data, il decollo si ricava. */
  timingMode: TimingMode;
  /** Minuti dalle 00:00 Zulu. */
  takeoffMin: number;
  totWaypointId: string | null;
  totMin: number;
  waypoints: Waypoint[];
}

export type ThreatKind = "sam" | "aaa" | "fighter" | "other";
export const THREAT_KINDS: { id: ThreatKind; label: string; color: string }[] = [
  { id: "sam", label: "SAM", color: "#ff4d4d" },
  { id: "aaa", label: "AAA", color: "#ff9a3c" },
  { id: "fighter", label: "Caccia / CAP nemica", color: "#d36bff" },
  { id: "other", label: "Altro", color: "#ffd24d" },
];
/** losAglFt = quota del bersaglio per il calcolo del terreno (ft sopra il suolo); ceilingFt = tetto della cupola 3D (vuoto = pari al raggio, max 90.000 ft). */
/** opacity = trasparenza del riempimento sulla mappa (0.05–1); default minacce 0.25, zone 0.5. */
export interface Threat { id: string; name: string; kind: ThreatKind; lat: number; lon: number; rangeNm: number; locked: boolean; losAglFt?: number; ceilingFt?: number; opacity?: number }

export type ZoneKind = "restricted" | "ops" | "danger" | "roz" | "flot" | "other";
export const ZONE_KINDS: { id: ZoneKind; label: string; color: string }[] = [
  { id: "restricted", label: "Vietata", color: "#ff4d4d" },
  { id: "ops", label: "Operazioni", color: "#4cc3ff" },
  { id: "danger", label: "Pericolosa", color: "#ffb020" },
  { id: "roz", label: "ROZ (JTAC)", color: "#3ddc84" },
  { id: "flot", label: "FLOT / linea", color: "#4cc3ff" },
  { id: "other", label: "Altro", color: "#9aa8b8" },
];
/** points: coppie [lat, lon]. */
/** maxAltFt = altezza massima (ft MSL) del cilindro 3D; usata per le ROZ. */
export interface Zone { id: string; name: string; kind: ZoneKind; points: [number, number][]; locked: boolean; maxAltFt?: number; opacity?: number;
  /** true = linea aperta (es. FLOT) invece di un poligono chiuso. */
  open?: boolean }

/** Disegni liberi sulla mappa: frecce, linee, cerchi, rettangoli e testi. points = [lat, lon]:
 * freccia = inizio/fine, linea = vertici, cerchio = centro + punto sul bordo, rettangolo = due angoli, testo = posizione. */
export type DrawKind = "arrow" | "line" | "circle" | "rect" | "text";
export const DRAW_KINDS: { id: DrawKind; label: string }[] = [
  { id: "arrow", label: "Freccia" }, { id: "line", label: "Linea" }, { id: "circle", label: "Cerchio" }, { id: "rect", label: "Rettangolo" }, { id: "text", label: "Testo" },
];
export interface Drawing { id: string; kind: DrawKind; points: [number, number][]; text?: string; color: string; width: number; size?: number; locked?: boolean; name?: string;
  /** Stile della linea (default continua), trasparenza di linea e di riempimento (0–1), punte di freccia agli estremi (freccia: fine=true se non indicato). */
  dash?: DashStyle; opacity?: number; fillOpacity?: number; arrowStart?: boolean; arrowEnd?: boolean }
export type DashStyle = "solid" | "dash" | "dot" | "dashdot" | "dashdotdot";
export const DASH_STYLES: { id: DashStyle; label: string; array: number[] | null }[] = [
  { id: "solid", label: "Continua", array: null }, { id: "dash", label: "Tratteggio", array: [4, 2] }, { id: "dot", label: "Punti", array: [0.1, 2] },
  { id: "dashdot", label: "Tratto-punto", array: [4, 2, 0.1, 2] }, { id: "dashdotdot", label: "Tratto-punto-punto", array: [4, 2, 0.1, 2, 0.1, 2] },
];

/** Punti catalogati sulla mappa: navigazione, bersagli, intelligence... Ogni categoria ha simbolo e colore proprio. */
export type PointKind = "nav" | "target" | "intel" | "tanker" | "base" | "hazard" | "other";
export const POINT_KINDS: { id: PointKind; label: string; color: string; glyph: string }[] = [
  { id: "nav", label: "Navigazione", color: "#4cc3ff", glyph: "" },
  { id: "target", label: "Target", color: "#ff4d4d", glyph: "" },
  { id: "intel", label: "Intelligence", color: "#c9a0ff", glyph: "i" },
  { id: "tanker", label: "Rifornimento", color: "#ffb020", glyph: "T" },
  { id: "base", label: "Base / amico", color: "#7be07b", glyph: "" },
  { id: "hazard", label: "Pericolo", color: "#ffd24d", glyph: "!" },
  { id: "other", label: "Altro", color: "#9aa8b8", glyph: "" },
];
export interface MapPoint {
  id: string; name: string; kind: PointKind; lat: number; lon: number;
  notes: string;
  /** Colore personalizzato (#rrggbb); se assente vale quello della categoria. */
  color?: string;
  locked: boolean;
}

export interface Bullseye { name: string; lat: number; lon: number; locked: boolean }

/** Meteo impostabile a mano o importato da DCS (.miz). La stessa struttura accoglierà il meteo reale. */
export interface Weather {
  source: "manual" | "dcs" | "real";
  qnhHpa: number;
  tempC: number;
  visibilityM: number;
  cloudPreset: string;
  cloudBaseFt: number;
  cloudThicknessFt: number;
  cloudDensity: number;
  /** Precipitazioni come in DCS: 0 nessuna, 1 pioggia, 2 temporale, 3 neve, 4 bufera di neve. */
  precip: number;
  fogEnabled: boolean;
  fogVisibilityM: number;
  fogThicknessFt: number;
  dustEnabled: boolean;
  dustVisibilityM: number;
  /** Turbolenza al suolo, valore DCS grezzo. */
  turbulence: number;
  /** Origine dei dati reali (fonte, ora, avvertenze). */
  note?: string;
}

/** Collegamento a una missione DCS importata. */
export interface DcsLink {
  theatre: string;
  fileName: string;
  year: number; month: number; day: number;
  /** Ora locale di inizio missione, secondi dalle 00:00. */
  startTimeSec: number;
}

export const HOLDING_KINDS = [
  { id: "holding", label: "Holding", color: "#4cc9f0" },
  { id: "aar", label: "AAR (rifornimento)", color: "#2ee6a8" },
  { id: "cap", label: "CAP", color: "#ffb020" },
  { id: "orbit", label: "Orbita", color: "#c792ea" },
] as const;
export type HoldingKind = (typeof HOLDING_KINDS)[number]["id"];

/** Hippodrome (holding/orbita). Se `wpId` è impostato il fix coincide col waypoint e la durata è la sua attesa. */
export interface Holding {
  id: string;
  name: string;
  kind: HoldingKind;
  /** Fix (fine del tratto inbound). Con `wpId` è ignorato: vale la posizione del waypoint. */
  lat: number;
  lon: number;
  /** Rotta vera di avvicinamento al fix (inbound), gradi. */
  inboundDeg: number;
  /** Lunghezza dei tratti rettilinei, NM. */
  legNm: number;
  /** Distanza tra i due tratti (diametro delle virate), NM. */
  widthNm: number;
  /** Virate a destra (orario) se true. */
  clockwise: boolean;
  color: string;
  minAltFt?: number;
  maxAltFt?: number;
  freq?: string;
  /** Durata in stazione, minuti (se `wpId` è impostato vale l'attesa del waypoint). */
  onStationMin: number;
  locked: boolean;
  /** Waypoint (di qualunque volo) a cui è agganciato. */
  wpId?: string;
  /** Con `wpId`: la rotta inbound segue la tratta che arriva al waypoint. */
  autoCourse?: boolean;
}

export interface Mission {
  version: 2;
  name: string;
  /** Variazione magnetica in gradi, positiva a est (rotta magnetica = vera - variazione). */
  magVarDeg: number;
  wind: WindLayer[];
  bullseye: Bullseye | null;
  flights: Flight[];
  threats: Threat[];
  zones: Zone[];
  points: MapPoint[];
  /** Disegni liberi (frecce, testi...). Assente nei file vecchi. */
  drawings?: Drawing[];
  /** Holding e orbite. Assente nei file vecchi. */
  holdings?: Holding[];
  weather?: Weather;
  dcs?: DcsLink;
}

export interface LegResult {
  fromId: string;
  toId: string;
  distNm: number;
  courseTrue: number;
  headingTrue: number;
  tasKt: number;
  gsKt: number;
  timeMin: number;
  fuelLb: number;
  holdMin: number;
  holdFuelLb: number;
  windDirFrom: number;
  windKt: number;
}

export type FuelStatus = "ok" | "joker" | "bingo" | "empty";

export interface WaypointFuel {
  id: string;
  /** Tempo cumulato dal decollo, minuti. */
  etaMin: number;
  fuelRemainingLb: number;
  status: FuelStatus;
}

export interface FuelPlan {
  legs: LegResult[];
  perWaypoint: WaypointFuel[];
  totalDistNm: number;
  totalTimeMin: number;
  totalFuelUsedLb: number;
  landingFuelLb: number;
  warnings: string[];
}

/** Consumo a griglia (da file velivolo "grid"): fette per drag index e peso, ciascuna con una tabella quota × velocità. */
export interface GridModel {
  speedType: "mach" | "kcas";
  speeds: number[];
  alts: number[];
  groups: { di: number; weights: { weightLb: number; flow: number[][] }[] }[];
  isa?: { devC: number[]; factor: number[] };
}

export interface AircraftProfile {
  id: string;
  name: string;
  /** Segnala che i numeri NON sono dati ufficiali. */
  approximate: boolean;
  emptyWeightLb: number;
  internalFuelLb: number;
  /** Consumo (lb/h) a peso di riferimento e KIAS di riferimento. */
  flowTable: { altFt: number; lbPerHr: number }[];
  refKias: number;
  refGrossWeightLb: number;
  /** Quanto cresce il consumo per ogni 10% di peso in più. */
  weightSensitivity: number;
  climbFlowFactor: number;
  descentFlowFactor: number;
  loiterKias: number;
  defaultStartupTaxiLb: number;
  defaultTakeoffLb: number;
  /** Moltiplicatore globale per tarare il modello sui voli di prova. */
  calibration: number;
  /** Se presente, il consumo di crociera si legge da qui (flowTable/refKias/... restano ma non sono usati). */
  grid?: GridModel;
}

export const DEFAULT_THREAT_OPACITY = 0.25;
export const DEFAULT_ZONE_OPACITY = 0.5;
