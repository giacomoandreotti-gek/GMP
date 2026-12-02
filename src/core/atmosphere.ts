/** Atmosfera standard ISA (quote in piedi). */
const T0 = 288.15; // K
const TROPOPAUSE_FT = 36089;

export function isaTempK(altFt: number): number {
  return altFt <= TROPOPAUSE_FT ? T0 - 0.0019812 * altFt : 216.65;
}

/** Rapporto di densità sigma = rho/rho0. */
export function densityRatio(altFt: number): number {
  const theta = isaTempK(altFt) / T0;
  const delta =
    altFt <= TROPOPAUSE_FT
      ? theta ** 5.25588
      : 0.22336 * Math.exp(-(altFt - TROPOPAUSE_FT) / 20806.7);
  return delta / theta;
}

/**
 * KIAS -> KTAS. Approssimazione: KIAS ~ KEAS (compressibilità trascurata),
 * adeguata a un calcolo di pianificazione sotto M0.9.
 */
export function kiasToTas(kias: number, altFt: number): number {
  return kias / Math.sqrt(densityRatio(altFt));
}
