/**
 * Fuselage-to-lifting-surface fairing generator (Wing Fairing, HT Fairing, VT Fairing).
 * Smoothly lofts from an inner lens-shaped profile (length Inner L, thickness Inner Th.)
 * at (X, Y, Z) out to the lifting surface's local airfoil section at Outer Y/Z Ext.
 */

import { buildLoftedMeshData, DEG_TO_RAD, lerp, smoothstep01 } from './math.js';
import { sampleHorizontalAirfoilRing, sampleVerticalAirfoilRing } from './planform.js';

/**
 * Generate a closed lens-shaped profile loop in (x, z) matching the vertex count and ordering
 * of sampleHorizontalAirfoilRing (TE -> upper -> LE -> lower -> TE).
 * @param {number} centerX
 * @param {number} yPos
 * @param {number} centerZ
 * @param {number} innerL
 * @param {number} innerTh
 * @param {number} halfSamples
 */
function buildHorizontalLensLoop(centerX, yPos, centerZ, innerL, innerTh, halfSamples = 20) {
  const halfL = Math.max(0.05, innerL * 0.5);
  const halfT = Math.max(0.01, innerTh * 0.5);
  const upper = [];
  const lower = [];

  for (let i = 0; i <= halfSamples; i++) {
    const beta = (Math.PI * i) / halfSamples;
    const xc = 0.5 * (1 - Math.cos(beta)); // 0 (LE) .. 1 (TE)
    const x = centerX - halfL + xc * innerL;
    // Parabolic/cosine biconvex lens profile vanishing smoothly at LE and TE
    const env = Math.sin(Math.PI * xc);
    const dz = halfT * Math.pow(Math.max(0, env), 0.78);
    upper.push({ x, y: yPos, z: centerZ + dz });
    lower.push({ x, y: yPos, z: centerZ - dz });
  }

  const loop = [];
  for (let i = halfSamples; i >= 0; i--) loop.push(upper[i]);
  for (let i = 1; i < halfSamples; i++) loop.push(lower[i]);
  return loop;
}

/**
 * Build mirrored Wing Fairing or Horizontal Tail Fairing mesh data.
 * @param {object} fairingCfg - { x, y, z, innerL, innerTh, outerYExt }
 * @param {object} surfaceCfg - Main wing or Horizontal Tail config
 * @returns {{ parts: Array<any> }}
 */
export function buildHorizontalFairingMeshes(fairingCfg, surfaceCfg) {
  const halfSpan = Math.max(0.2, surfaceCfg.span * 0.5);
  const outerS = Math.min(halfSpan * 0.95, Math.max(0.05, Math.abs(fairingCfg.outerYExt)));
  const yIn = Math.abs(fairingCfg.y || 0);
  const halfSamples = 20;
  const nStations = 12;

  const parts = [];
  for (const side of [1, -1]) {
    const innerRing = buildHorizontalLensLoop(
      fairingCfg.x,
      side * yIn,
      fairingCfg.z,
      fairingCfg.innerL,
      fairingCfg.innerTh,
      halfSamples
    );
    const outerRing = sampleHorizontalAirfoilRing(surfaceCfg, outerS, side, halfSamples);

    const rings = [];
    for (let i = 0; i <= nStations; i++) {
      const t = i / nStations;
      // Smooth blend curve produces a subtle concave-convex root fillet
      const b = smoothstep01(t);
      const yVal = lerp(side * yIn, side * outerS, t);
      const ring = innerRing.map((pIn, k) => {
        const pOut = outerRing[k];
        return {
          x: lerp(pIn.x, pOut.x, b),
          y: yVal,
          z: lerp(pIn.z, pOut.z, b),
        };
      });
      rings.push(ring);
    }

    parts.push(
      buildLoftedMeshData(rings, {
        capStart: true,
        capEnd: true,
        flipWinding: side > 0,
      })
    );
  }
  return { parts };
}

/**
 * Build Vertical Tail Fairing mesh data (respects single, twin, or 4-tail configuration).
 * @param {object} fairingCfg - { x, y, z, innerL, innerTh, outerZExt }
 * @param {object} vt - Vertical Tail config
 * @param {number} [centerAxisZ=0.25]
 */
export function buildVerticalFairingMeshes(fairingCfg, vt, centerAxisZ = 0.25) {
  const halfSamples = 18;
  const nStations = 10;
  const outerH = Math.min(vt.height * 0.9, Math.max(0.05, Math.abs(fairingCfg.outerZExt)));

  const buildOne = (side, baseOffsetY) => {
    const halfL = Math.max(0.05, fairingCfg.innerL * 0.5);
    const halfT = Math.max(0.01, fairingCfg.innerTh * 0.5);
    const upper = [];
    const lower = [];
    for (let i = 0; i <= halfSamples; i++) {
      const beta = (Math.PI * i) / halfSamples;
      const xc = 0.5 * (1 - Math.cos(beta));
      const x = fairingCfg.x - halfL + xc * fairingCfg.innerL;
      const dy = halfT * Math.pow(Math.max(0, Math.sin(Math.PI * xc)), 0.78);
      upper.push({ x, y: baseOffsetY + (fairingCfg.y || 0) + dy, z: fairingCfg.z });
      lower.push({ x, y: baseOffsetY + (fairingCfg.y || 0) - dy, z: fairingCfg.z });
    }
    const innerRing = [...upper.slice().reverse(), ...lower.slice(1, halfSamples)];
    const outerRing = sampleVerticalAirfoilRing(vt, outerH, side, baseOffsetY, halfSamples);

    const rings = [];
    for (let i = 0; i <= nStations; i++) {
      const t = i / nStations;
      const b = smoothstep01(t);
      rings.push(
        innerRing.map((pIn, k) => {
          const pOut = outerRing[k];
          return {
            x: lerp(pIn.x, pOut.x, b),
            y: lerp(pIn.y, pOut.y, b),
            z: lerp(pIn.z, pOut.z, t),
          };
        })
      );
    }
    return rings;
  };

  const finRingsList = [];
  if (vt.fourVerticalTails) {
    const base = buildOne(0, 0);
    for (const angleDeg of [0, 90, 180, 270]) {
      const a = angleDeg * DEG_TO_RAD;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      finRingsList.push(
        base.map((ring) =>
          ring.map((p) => ({
            x: p.x,
            y: p.y * cosA - (p.z - centerAxisZ) * sinA,
            z: centerAxisZ + p.y * sinA + (p.z - centerAxisZ) * cosA,
          }))
        )
      );
    }
  } else if (vt.twoVerticalTails) {
    const halfDist = 0.5 * Math.max(0, vt.distance || 0);
    finRingsList.push(buildOne(1, halfDist));
    finRingsList.push(buildOne(-1, -halfDist));
  } else {
    finRingsList.push(buildOne(0, 0));
  }

  return {
    parts: finRingsList.map((rings) =>
      buildLoftedMeshData(rings, { capStart: true, capEnd: true, flipWinding: false })
    ),
  };
}
