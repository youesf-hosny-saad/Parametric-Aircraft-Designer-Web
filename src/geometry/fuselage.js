/**
 * Fuselage parametric lofting, section resampling, and surface sampling.
 * Axes: X nose->tail (X=0 at nose), Y spanwise (right=+), Z up.
 */

import {
  buildLoftedMeshData,
  computePchipSlopes,
  evaluatePchip,
} from './math.js';
import { generateSectionPoints } from './section.js';

/**
 * Get the role label for section i (1-indexed) out of N sections.
 * @param {number} index1 - 1-based section index
 * @param {number} n - Total number of sections
 * @returns {string}
 */
export function getSectionRole(index1, n) {
  if (n === 7) {
    const map7 = { 1: 'NOSE', 4: 'COCKPIT', 5: 'COCKPIT', 6: 'AFT BODY', 7: 'ENGINE EXIT' };
    return map7[index1] || '';
  }
  if (n === 12) {
    if (index1 === 1) return 'NOSE';
    if (index1 >= 5 && index1 <= 8) return 'COCKPIT';
    if (index1 === 11) return 'AFT BODY';
    if (index1 === 12) return 'ENGINE EXIT';
    return '';
  }
  if (n === 18) {
    if (index1 === 1) return 'NOSE';
    if (index1 >= 8 && index1 <= 12) return 'COCKPIT';
    if (index1 === 17) return 'AFT BODY';
    if (index1 === 18) return 'ENGINE EXIT';
    return '';
  }
  if (index1 === 1) return 'NOSE';
  if (index1 === n) return 'ENGINE EXIT';
  if (index1 === n - 1) return 'AFT BODY';
  const frac = (index1 - 1) / Math.max(1, n - 1);
  if (frac >= 0.40 && frac <= 0.68) return 'COCKPIT';
  return '';
}

/**
 * Format dropdown label for a section.
 * @param {number} index0 - 0-based section index
 * @param {number} n - Total sections
 * @returns {string}
 */
export function formatSectionLabel(index0, n) {
  const i1 = index0 + 1;
  const role = getSectionRole(i1, n);
  return role ? `Section ${i1} - ${role}` : `Section ${i1}`;
}

/**
 * Resample existing fuselage sections into newCount sections using PCHIP along X.
 * X_i = (i - 1) * L / (N - 1)
 * @param {Array<object>} sections
 * @param {number} newCount
 * @param {number} length
 * @returns {Array<any>}
 */
export function resampleFuselageSections(sections, newCount, length) {
  const n = Math.max(5, Math.min(30, Math.round(newCount)));
  const sorted = [...sections].sort((a, b) => a.x - b.x);
  const oldL = Math.max(1e-4, sorted[sorted.length - 1].x - sorted[0].x);
  const xsNorm = sorted.map((s) => (s.x - sorted[0].x) / oldL);

  const keys = ['z', 'upperZ', 'lowerZ', 'rightY', 'leftY', 'baseWidth', 'topWidth'];
  const slopes = {};
  const vals = {};
  for (const k of keys) {
    vals[k] = sorted.map((s) => Number(s[k]) || 0);
    slopes[k] = computePchipSlopes(xsNorm, vals[k]);
  }

  const out = [];
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const x = Number(((i * length) / (n - 1)).toFixed(4));
    // Nearest original section for discrete shape
    let nearest = sorted[0];
    let bestD = Infinity;
    for (let j = 0; j < sorted.length; j++) {
      const d = Math.abs(xsNorm[j] - u);
      if (d < bestD) {
        bestD = d;
        nearest = sorted[j];
      }
    }

    const z = evaluatePchip(xsNorm, vals.z, slopes.z, u);
    const upperZ = Math.max(z + 0.01, evaluatePchip(xsNorm, vals.upperZ, slopes.upperZ, u));
    const lowerZ = Math.min(z - 0.01, evaluatePchip(xsNorm, vals.lowerZ, slopes.lowerZ, u));
    const rightY = Math.max(0.01, evaluatePchip(xsNorm, vals.rightY, slopes.rightY, u));
    const leftY = Math.min(-0.01, evaluatePchip(xsNorm, vals.leftY, slopes.leftY, u));
    const baseWidth = Math.max(0, evaluatePchip(xsNorm, vals.baseWidth, slopes.baseWidth, u));
    const topWidth = Math.max(0, evaluatePchip(xsNorm, vals.topWidth, slopes.topWidth, u));

    out.push({
      x,
      z: Number(z.toFixed(4)),
      upperZ: Number(upperZ.toFixed(4)),
      lowerZ: Number(lowerZ.toFixed(4)),
      rightY: Number(rightY.toFixed(4)),
      leftY: Number(leftY.toFixed(4)),
      shape: nearest.shape || 'Pentagon',
      pts: i === 0 ? 6 : 24,
      baseWidth: Number(baseWidth.toFixed(4)),
      topWidth: Number(topWidth.toFixed(4)),
    });
  }
  return out;
}

/**
 * Create a PCHIP interpolator object for fuselage parameters along X.
 * @param {Array<object>} sections
 */
export function createFuselageSampler(sections) {
  const sorted = [...sections].sort((a, b) => a.x - b.x);
  // Ensure strictly increasing xs
  const xs = [];
  for (let i = 0; i < sorted.length; i++) {
    const prev = i > 0 ? xs[i - 1] + 1e-4 : -Infinity;
    xs.push(Math.max(prev, sorted[i].x));
  }

  const keys = ['z', 'upperZ', 'lowerZ', 'rightY', 'leftY', 'baseWidth', 'topWidth'];
  const vals = {};
  const slopes = {};
  for (const k of keys) {
    vals[k] = sorted.map((s) => Number(s[k]) || 0);
    slopes[k] = computePchipSlopes(xs, vals[k]);
  }

  /**
   * Sample interpolated section descriptor at x [m].
   * @param {number} x
   */
  return function sampleAtX(x) {
    let nearest = sorted[0];
    let bestD = Infinity;
    for (let i = 0; i < xs.length; i++) {
      const d = Math.abs(xs[i] - x);
      if (d < bestD) {
        bestD = d;
        nearest = sorted[i];
      }
    }
    const z = evaluatePchip(xs, vals.z, slopes.z, x);
    return {
      x,
      z,
      upperZ: Math.max(z + 1e-3, evaluatePchip(xs, vals.upperZ, slopes.upperZ, x)),
      lowerZ: Math.min(z - 1e-3, evaluatePchip(xs, vals.lowerZ, slopes.lowerZ, x)),
      rightY: Math.max(1e-3, evaluatePchip(xs, vals.rightY, slopes.rightY, x)),
      leftY: Math.min(-1e-3, evaluatePchip(xs, vals.leftY, slopes.leftY, x)),
      baseWidth: Math.max(0, evaluatePchip(xs, vals.baseWidth, slopes.baseWidth, x)),
      topWidth: Math.max(0, evaluatePchip(xs, vals.topWidth, slopes.topWidth, x)),
      shape: nearest.shape || 'Pentagon',
      pts: 24,
    };
  };
}

/**
 * Build 3D lofted fuselage mesh data (~100 longitudinal stations) + section rings.
 * @param {object} fuselage - { length, sections }
 * @returns {{
 *   meshData: { positions: Float32Array, indices: Uint32Array, uvs: Float32Array },
 *   rings: Array<Array<{x:number, y:number, z:number}>>,
 *   bounds: { minY: number, maxY: number, minZ: number, maxZ: number }
 * }}
 */
export function buildFuselageGeometryData(fuselage) {
  const sections = [...fuselage.sections].sort((a, b) => a.x - b.x);
  const sampleAtX = createFuselageSampler(sections);
  const xMin = sections[0].x;
  const xMax = sections[sections.length - 1].x;

  // Merge ~96 uniform stations + exact section X positions for crisp ring alignment
  const stationSet = new Set();
  const baseSteps = 96;
  for (let i = 0; i <= baseSteps; i++) {
    stationSet.add(Number((xMin + ((xMax - xMin) * i) / baseSteps).toFixed(5)));
  }
  for (const sec of sections) {
    stationSet.add(Number(sec.x.toFixed(5)));
  }
  const stationXs = Array.from(stationSet).sort((a, b) => a - b);

  const ringPts = 28;
  const loftRings = [];
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (const sx of stationXs) {
    const desc = sampleAtX(sx);
    desc.pts = ringPts;
    const { points } = generateSectionPoints(desc);
    const ring3d = points.map((pt) => {
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
      if (pt.z < minZ) minZ = pt.z;
      if (pt.z > maxZ) maxZ = pt.z;
      return { x: sx, y: pt.y, z: pt.z };
    });
    loftRings.push(ring3d);
  }

  const meshData = buildLoftedMeshData(loftRings, {
    capStart: true,
    capEnd: true,
    flipWinding: false,
  });

  // Exact section rings (using each section's own PTS) for black/red edge outlines
  const rings = sections.map((sec) => {
    const { points } = generateSectionPoints(sec);
    return points.map((pt) => ({ x: sec.x, y: pt.y, z: pt.z }));
  });

  return {
    meshData,
    rings,
    bounds: { minY, maxY, minZ, maxZ },
  };
}
