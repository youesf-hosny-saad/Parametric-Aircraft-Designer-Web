/**
 * Parametric Air Inlet generator (extensible registry pattern).
 * Supports 'side' (mirrored fighter side scoops) and 'chin' (belly-mounted scoop).
 */

import { buildLoftedMeshData, clamp, DEG_TO_RAD, lerp, smoothstep01 } from './math.js';

/**
 * Build a single rounded-rectangular scoop lofted from swept front lip back into fuselage.
 * @param {object} p - { xStart, yCenter, zCenter, width, height, length, lipSweepDeg, sideSign }
 */
function buildScoopMeshes({ xStart, yCenter, zCenter, width, height, length, lipSweepDeg, sideSign }) {
  const nStations = 12;
  const nPts = 20;
  const sweepRad = clamp(lipSweepDeg, -45, 45) * DEG_TO_RAD;
  const rings = [];

  for (let i = 0; i <= nStations; i++) {
    const u = i / nStations; // 0 = front lip, 1 = aft blend into fuselage
    const xBase = xStart + u * length;
    // Taper width/height smoothly into the fuselage aft
    const taper = 1 - 0.72 * smoothstep01(Math.max(0, (u - 0.25) / 0.75));
    const hw = 0.5 * width * taper;
    const hh = 0.5 * height * taper;
    // Slightly pull center inward aft so it blends smoothly with fuselage
    const yc = yCenter - sideSign * 0.25 * width * smoothstep01(u);
    const zc = zCenter;

    const ring = [];
    for (let k = 0; k < nPts; k++) {
      const a = (2 * Math.PI * k) / nPts;
      // Superellipse (n=3) gives crisp rounded-rectangular fighter intake look
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      const ry = Math.sign(cosA) * Math.pow(Math.abs(cosA), 0.65) * hw;
      const rz = Math.sign(sinA) * Math.pow(Math.abs(sinA), 0.65) * hh;
      // Swept front lip (top/inboard edge forward or aft depending on lipSweep)
      const lipShift = (1 - smoothstep01(Math.min(1, u * 3))) * rz * Math.tan(sweepRad);
      ring.push({
        x: xBase + lipShift,
        y: yc + ry,
        z: zc + rz,
      });
    }
    rings.push(ring);
  }

  // Dark recessed throat plug right inside the front lip
  const throatRings = [];
  for (let i = 0; i <= 2; i++) {
    const u = i * 0.04;
    const xBase = xStart + 0.08 + u * length;
    const hw = 0.42 * width;
    const hh = 0.42 * height;
    const ring = [];
    for (let k = 0; k < nPts; k++) {
      const a = (2 * Math.PI * k) / nPts;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      const ry = Math.sign(cosA) * Math.pow(Math.abs(cosA), 0.65) * hw;
      const rz = Math.sign(sinA) * Math.pow(Math.abs(sinA), 0.65) * hh;
      const lipShift = rz * Math.tan(sweepRad);
      ring.push({ x: xBase + lipShift, y: yCenter + ry, z: zCenter + rz });
    }
    throatRings.push(ring);
  }

  return {
    shell: buildLoftedMeshData(rings, { capStart: false, capEnd: true, flipWinding: false }),
    throat: buildLoftedMeshData(throatRings, { capStart: true, capEnd: true, flipWinding: false }),
  };
}

const INLET_BUILDERS = {
  side(cfg) {
    const shells = [];
    const throats = [];
    for (const sideSign of [1, -1]) {
      const res = buildScoopMeshes({
        xStart: cfg.x,
        yCenter: sideSign * Math.abs(cfg.yOffset),
        zCenter: cfg.z,
        width: cfg.width,
        height: cfg.height,
        length: cfg.length,
        lipSweepDeg: cfg.lipSweep,
        sideSign,
      });
      shells.push(res.shell);
      throats.push(res.throat);
    }
    return { shells, throats };
  },
  chin(cfg) {
    const res = buildScoopMeshes({
      xStart: cfg.x,
      yCenter: 0,
      zCenter: cfg.z - 0.5 * cfg.height,
      width: cfg.width * 1.35,
      height: cfg.height,
      length: cfg.length,
      lipSweepDeg: cfg.lipSweep,
      sideSign: 0,
    });
    return { shells: [res.shell], throats: [res.throat] };
  },
};

/**
 * Build inlet mesh parts for the configured inlet type.
 * @param {object} inletCfg
 */
export function buildInletGeometryData(inletCfg) {
  const builder = INLET_BUILDERS[inletCfg.type] || INLET_BUILDERS.side;
  return builder(inletCfg);
}
