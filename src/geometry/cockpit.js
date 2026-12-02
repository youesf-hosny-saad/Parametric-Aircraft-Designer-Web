/**
 * Parametric Cockpit / Canopy surface tangent to the fuselage's upper spine
 * across the COCKPIT sections.
 */

import { createFuselageSampler, getSectionRole } from './fuselage.js';
import { buildLoftedMeshData, clamp, lerp } from './math.js';
import { generateSectionPoints } from './section.js';

/**
 * Smoothly interpolate the fuselage upper surface Z at lateral coordinate y
 * by linearly interpolating across the sorted upper-half cross-section curve.
 * @param {object} secDesc
 * @param {number} yQuery
 * @returns {number}
 */
function evalFuselageUpperZAtY(secDesc, yQuery) {
  const { points } = generateSectionPoints({ ...secDesc, pts: 48 });
  const upper = points
    .filter((p) => p.z >= secDesc.z - 1e-3)
    .sort((a, b) => a.y - b.y);
  if (upper.length === 0) return secDesc.upperZ;
  if (yQuery <= upper[0].y) return upper[0].z;
  if (yQuery >= upper[upper.length - 1].y) return upper[upper.length - 1].z;

  for (let i = 0; i < upper.length - 1; i++) {
    const a = upper[i];
    const b = upper[i + 1];
    if (yQuery >= a.y && yQuery <= b.y) {
      const t = (yQuery - a.y) / Math.max(1e-6, b.y - a.y);
      return lerp(a.z, b.z, t);
    }
  }
  return secDesc.upperZ;
}

/**
 * Build canopy 3D BufferGeometry data.
 * @param {object} cockpit - { length, bulb, bulbPos, edgeWidth, endPull }
 * @param {object} fuselage - { length, sections }
 */
export function buildCockpitGeometryData(cockpit, fuselage) {
  const sections = [...fuselage.sections].sort((a, b) => a.x - b.x);
  const n = sections.length;

  // Locate COCKPIT section span; position canopy smoothly over the forward cockpit zone
  const cockpitXs = [];
  for (let i = 0; i < n; i++) {
    if (getSectionRole(i + 1, n) === 'COCKPIT') {
      cockpitXs.push(sections[i].x);
    }
  }
  const fMin = sections[0].x;
  const fMax = sections[sections.length - 1].x;
  const cFirst = cockpitXs.length > 0 ? Math.min(...cockpitXs) : fMin + 0.35 * (fMax - fMin);

  const len = clamp(cockpit.length || 4.3, 0.5, Math.max(1, fuselage.length * 0.85));
  const defaultStart = cFirst - 0.85 * len;
  const rawStart = Number.isFinite(Number(cockpit.x)) ? Number(cockpit.x) : defaultStart;
  const xStart = clamp(rawStart, fMin + 0.18, fMax - len - 0.15);
  const xEnd = xStart + len;

  const sampleAtX = createFuselageSampler(sections);
  const uPeak = clamp(cockpit.bulbPos ?? 0.3, 0.08, 0.92);
  const bulb = cockpit.bulb ?? 0.5;
  const edgeW = clamp(cockpit.edgeWidth ?? 0.85, 0.15, 0.98);
  const endPull = clamp(cockpit.endPull ?? 0.8, 0.1, 2.5);

  const nLong = 36;
  const nArc = 20;
  const rings = [];

  for (let i = 0; i <= nLong; i++) {
    const u = i / nLong;
    const x = lerp(xStart, xEnd, u);
    const sec = sampleAtX(x);

    // Smooth teardrop canopy longitudinal envelope peaking at uPeak
    let env;
    if (u <= uPeak) {
      const t = u / uPeak;
      env = Math.pow(Math.max(0, Math.sin(0.5 * Math.PI * t)), 0.78);
    } else {
      const t = (1 - u) / (1 - uPeak);
      env = Math.pow(Math.max(0, Math.sin(0.5 * Math.PI * t)), 0.85 + 0.65 * endPull);
    }

    // Sleek fighter canopy half-width (~52% of edgeWidth * local fuselage half-width)
    const planEnvelope = Math.pow(Math.max(0, Math.sin(Math.PI * u)), 0.45);
    const halfBaseR = Math.max(0.02, sec.rightY * edgeW * 0.54 * planEnvelope);
    const halfBaseL = Math.max(0.02, Math.abs(sec.leftY) * edgeW * 0.54 * planEnvelope);
    const peakHeight = bulb * env;

    const ring = [];
    for (let k = 0; k <= nArc; k++) {
      const theta = (Math.PI * k) / nArc; // 0 (right) -> pi (left)
      const cosT = Math.cos(theta);
      const y = cosT >= 0 ? cosT * halfBaseR : cosT * halfBaseL;
      const zSkin = evalFuselageUpperZAtY(sec, y);
      const zCrown = zSkin + peakHeight * Math.pow(Math.sin(theta), 0.85);
      ring.push({ x, y, z: zCrown });
    }
    for (let k = nArc - 1; k >= 1; k--) {
      const theta = (Math.PI * k) / nArc;
      const cosT = Math.cos(theta);
      const y = cosT >= 0 ? cosT * halfBaseR : cosT * halfBaseL;
      const zSkin = evalFuselageUpperZAtY(sec, y);
      ring.push({ x, y, z: zSkin - 0.03 });
    }
    rings.push(ring);
  }

  return {
    meshData: buildLoftedMeshData(rings, { capStart: true, capEnd: true, flipWinding: false }),
  };
}
