/**
 * International Standard Atmosphere (ISA) model from sea level up to 20,000 m
 * with optional temperature deviation deltaT [K or deg C].
 */

export const ISA_G0 = 9.80665;
export const ISA_R = 287.05287;
export const ISA_GAMMA = 1.4;
export const ISA_T0 = 288.15;
export const ISA_P0 = 101325;
export const ISA_RHO0 = 1.225;

/**
 * Evaluate atmospheric properties at geometric/geopotential altitude h [m].
 * @param {number} altitudeM - Altitude [m], clamped to [0, 20000]
 * @param {number} [deltaT=0] - ISA temperature offset [deg C / K]
 * @returns {{ h: number, T: number, p: number, rho: number, a: number, sigma: number }}
 */
export function computeIsa(altitudeM, deltaT = 0) {
  const h = Math.max(0, Math.min(20000, Number(altitudeM) || 0));
  const L = -0.0065;
  const hTrop = 11000;
  const T11 = ISA_T0 + L * hTrop; // 216.65 K
  const p11 = ISA_P0 * Math.pow(T11 / ISA_T0, -ISA_G0 / (L * ISA_R));

  let Tstd;
  let p;
  if (h <= hTrop) {
    Tstd = ISA_T0 + L * h;
    p = ISA_P0 * Math.pow(Tstd / ISA_T0, -ISA_G0 / (L * ISA_R));
  } else {
    Tstd = T11;
    p = p11 * Math.exp((-ISA_G0 * (h - hTrop)) / (ISA_R * Tstd));
  }

  const T = Math.max(150, Tstd + (Number(deltaT) || 0));
  const rho = p / (ISA_R * T);
  const a = Math.sqrt(ISA_GAMMA * ISA_R * T);
  const sigma = rho / ISA_RHO0;

  return { h, T, p, rho, a, sigma };
}
