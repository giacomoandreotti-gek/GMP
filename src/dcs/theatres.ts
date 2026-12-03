import proj4 from "proj4";

/**
 * Proiezioni dei teatri DCS: Transverse Mercator (k=0.9996) con meridiano centrale e falsi offset propri.
 * Coordinate DCS: x = nord, y = est (metri). Verificato solo su Siria (aeroporto di Minakh, 36.52°N 37.04°E);
 * gli altri teatri usano i parametri noti dalla comunità e vanno controllati su un file reale prima di fidarsene.
 */
export interface Theatre {
  id: string;
  label: string;
  cm: number; fe: number; fn: number;
  /** Fuso orario (ore) usato da DCS per l'ora locale della missione. */
  tz: number;
  verified: boolean;
}

export const THEATRES: Theatre[] = [
  { id: "Syria", label: "Siria", cm: 39, fe: 282801.00000000003, fn: -3879865.9999999935, tz: 3, verified: true },
  { id: "Caucasus", label: "Caucaso", cm: 33, fe: -99516.9999999732, fn: -4998114.999999984, tz: 4, verified: false },
  { id: "Nevada", label: "Nevada", cm: -117, fe: -0.0, fn: -4410028.063999966, tz: -8, verified: false },
  { id: "Normandy", label: "Normandia", cm: -3, fe: -195526.00000000204, fn: -5484812.99999998, tz: 0, verified: false },
  { id: "PersianGulf", label: "Golfo Persico", cm: 57, fe: 75755.99999999645, fn: -2894933.0000000377, tz: 4, verified: false },
  { id: "MarianaIslands", label: "Marianne", cm: 147, fe: 238417.99999989968, fn: -1491840.000000001, tz: 10, verified: false },
  { id: "SouthAtlantic", label: "Sud Atlantico", cm: -57, fe: 147639.99999999997, fn: -3452558.9999999995, tz: -3, verified: false },
  { id: "Sinai", label: "Sinai", cm: 33, fe: 169221.9999999585, fn: -3325312.9999999693, tz: 2, verified: false },
  { id: "Kola", label: "Kola", cm: 21, fe: -62702.00000000019, fn: -7653057.999999955, tz: 3, verified: false },
  { id: "Afghanistan", label: "Afghanistan", cm: 63, fe: -300149.9999999864, fn: -3759657.000000045, tz: 4.5, verified: false },
  { id: "Iraq", label: "Iraq", cm: 45, fe: 72290.00000000745, fn: -3680057.0000000377, tz: 3, verified: false },
];

export const findTheatre = (id: string): Theatre | undefined => THEATRES.find((t) => t.id.toLowerCase() === id.trim().toLowerCase());

const defs = (t: Theatre) => `+proj=tmerc +lat_0=0 +lon_0=${t.cm} +k=0.9996 +x_0=${t.fe} +y_0=${t.fn} +datum=WGS84 +units=m +no_defs`;

/** Coordinate DCS (x nord, y est) → lat/lon WGS84. */
export function dcsToLatLon(t: Theatre, x: number, y: number): { lat: number; lon: number } {
  const [lon, lat] = proj4(defs(t), "WGS84", [y, x]);
  return { lat, lon };
}

/** lat/lon WGS84 → coordinate DCS. */
export function latLonToDcs(t: Theatre, lat: number, lon: number): { x: number; y: number } {
  const [y, x] = proj4("WGS84", defs(t), [lon, lat]);
  return { x, y };
}
