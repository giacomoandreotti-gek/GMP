import type { AircraftProfile } from "../types";

/**
 * F-16C — PROFILO PROVVISORIO.
 * I numeri sono stime indicative per far funzionare il programma: NON sono
 * dati ufficiali. Vanno tarati con voli di prova nel simulatore (campo
 * `calibration`) o sostituiti con i dati del manuale / dei log Tacview.
 */
export const F16: AircraftProfile = {
  id: "f16c",
  name: "F-16C Viper (stima)",
  approximate: true,
  emptyWeightLb: 19700,
  internalFuelLb: 7000,
  refKias: 350,
  refGrossWeightLb: 26000,
  flowTable: [
    { altFt: 0, lbPerHr: 7000 },
    { altFt: 10000, lbPerHr: 5600 },
    { altFt: 20000, lbPerHr: 4400 },
    { altFt: 30000, lbPerHr: 3500 },
    { altFt: 40000, lbPerHr: 3000 },
  ],
  weightSensitivity: 0.12,
  climbFlowFactor: 1.6,
  descentFlowFactor: 0.45,
  loiterKias: 300,
  defaultStartupTaxiLb: 450,
  defaultTakeoffLb: 900,
  calibration: 1,
};
