/**
 * Analytical NACA 4-digit airfoil section generator.
 * Thickness parameter is maximum physical thickness in meters at the section;
 * the 4-digit code provides normalized camber (M, P) and normalized thickness distribution.
 */

import { clamp } from './math.js';

/**
 * Parse a NACA 4-digit code string (e.g. "2412", "0012").
 * @param {string} code
 * @returns {{ m: number, p: number, tRatio: number }}
 */
export function parseNaca4(code) {
  const digits = String(code || '0012').replace(/\D/g, '').padStart(4, '0').slice(0, 4);
  const m = Number(digits[0]) / 100;
  const p = Number(digits[1]) / 10;
  const tRatio = Math.max(0.01, Number(digits.slice(2, 4)) / 100);
  return { m, p, tRatio };
}

/**
 * Evaluate NACA 4-digit upper and lower coordinates at normalized chord x/c in [0, 1].
 * @param {string} code - 4-digit NACA code
 * @param {number} xc - Normalized chordwise location [0..1]
 * @param {number} chord - Local chord [m]
 * @param {number} maxThickness - Maximum physical thickness [m]
 * @returns {{ xU: number, zU: number, xL: number, zL: number, yc: number }}
 */
export function evalNaca4At(code, xc, chord, maxThickness) {
  const { m, p } = parseNaca4(code);
  const x = clamp(xc, 0, 1);

  // Standard NACA half-thickness ratio peaks at 0.500 at x~0.30 (total thickness = 1.000 * t_max).
  const ytNorm =
    5 *
    (0.2969 * Math.sqrt(x) -
      0.1260 * x -
      0.3516 * x * x +
      0.2843 * x * x * x -
      0.1036 * x * x * x * x);
  const yt = maxThickness * ytNorm;

  let yc = 0;
  let dyc = 0;
  if (m > 0 && p > 0 && p < 1) {
    if (x < p) {
      yc = (m / (p * p)) * (2 * p * x - x * x);
      dyc = ((2 * m) / (p * p)) * (p - x);
    } else {
      const om = 1 - p;
      yc = (m / (om * om)) * (1 - 2 * p + 2 * p * x - x * x);
      dyc = ((2 * m) / (om * om)) * (p - x);
    }
  }

  const theta = Math.atan(dyc);
  const sinT = Math.sin(theta);
  const cosT = Math.cos(theta);

  return {
    xU: (x - (yt / Math.max(1e-6, chord)) * sinT) * chord,
    zU: yc * chord + yt * cosT,
    xL: (x + (yt / Math.max(1e-6, chord)) * sinT) * chord,
    zL: yc * chord - yt * cosT,
    yc: yc * chord,
  };
}

/**
 * Generate a closed airfoil loop starting at TE, going over upper surface to LE,
 * and returning along lower surface to TE (cosine spacing).
 * @param {string} code
 * @param {number} chord [m]
 * @param {number} maxThickness [m]
 * @param {number} [halfSamples=24]
 * @returns {Array<{ xc: number, x: number, z: number }>}
 */
export function generateNaca4Loop(code, chord, maxThickness, halfSamples = 24) {
  const upper = [];
  const lower = [];

  for (let i = 0; i <= halfSamples; i++) {
    const beta = (Math.PI * i) / halfSamples;
    const xc = 0.5 * (1 - Math.cos(beta)); // 0 (LE) -> 1 (TE)
    const pt = evalNaca4At(code, xc, chord, maxThickness);
    upper.push({ xc, x: pt.xU, z: pt.zU });
    lower.push({ xc, x: pt.xL, z: pt.zL });
  }

  // Loop order: TE -> upper -> LE -> lower -> TE (excluding duplicate LE and TE)
  const loop = [];
  for (let i = halfSamples; i >= 0; i--) {
    loop.push(upper[i]);
  }
  for (let i = 1; i < halfSamples; i++) {
    loop.push(lower[i]);
  }
  return loop;
}
