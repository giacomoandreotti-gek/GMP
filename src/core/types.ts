export type FuelUnit = "lb" | "kg";

export interface Waypoint {
  id: string;
  name: string;
  lat: number; // gradi decimali, WGS84
  lon: number;
  altFt: number; // quota in piedi (MSL)
  /** Velocità indicata (KIAS) da tenere per RAGGIUNGERE questo waypoint. Ignorata per il primo. */
  kias: number;
  /** Minuti di attesa/combattimento su questo waypoint. */
  holdMin: number;
}

export interface WindLayer {
  altFt: number;
  dirFromDeg: number; // direzione DA cui soffia, vera
  speedKt: number;
}

export interface Mission {
  version: 1;
  name: string;
  aircraftId: string;
  startFuelLb: number;
  storesWeightLb: number;
  startupTaxiLb: number;
  takeoffLb: number;
  bingoLb: number;
  jokerLb: number;
  wind: WindLayer[];
  waypoints: Waypoint[];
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
}
