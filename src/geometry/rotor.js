/**
 * Parametric VTOL Rotorcraft Geometry Builder (Version 4).
 * Builds Main Rotor (mast, hub, airfoil blades), Tail Rotor, and Tubular Landing Skids.
 * Axes: X nose->tail, Y spanwise (+ right), Z vertical up.
 */

import { generateNaca4Loop } from './airfoil.js';
import { buildLoftedMeshData, clamp, DEG_TO_RAD } from './math.js';

function buildCylinder(p0, p1, r0, r1, nPts = 14) {
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const dz = p1.z - p0.z;
  const len = Math.hypot(dx, dy, dz) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const uz = dz / len;

  // Orthonormal basis perpendicular to u
  let rx = 0;
  let ry = 0;
  let rz = 1;
  if (Math.abs(uz) > 0.9) {
    rx = 1;
    ry = 0;
    rz = 0;
  }
  const ax = uy * rz - uz * ry;
  const ay = uz * rx - ux * rz;
  const az = ux * ry - uy * rx;
  const aLen = Math.hypot(ax, ay, az) || 1;
  const n1x = ax / aLen;
  const n1y = ay / aLen;
  const n1z = az / aLen;
  const n2x = uy * n1z - uz * n1y;
  const n2y = uz * n1x - ux * n1z;
  const n2z = ux * n1y - uy * n1x;

  const makeRing = (center, rad) => {
    const ring = [];
    for (let k = 0; k < nPts; k++) {
      const th = (2 * Math.PI * k) / nPts;
      const c = Math.cos(th);
      const s = Math.sin(th);
      ring.push({
        x: center.x + rad * (c * n1x + s * n2x),
        y: center.y + rad * (c * n1y + s * n2y),
        z: center.z + rad * (c * n1z + s * n2z),
      });
    }
    return ring;
  };

  return buildLoftedMeshData([makeRing(p0, r0), makeRing(p1, r1)], {
    capStart: true,
    capEnd: true,
    flipWinding: false,
  });
}

function buildMainRotorBlades(cfg) {
  const blades = [];
  const count = clamp(Math.round(cfg.mainBladeCount || 2), 2, 6);
  const radius = Math.max(0.5, (cfg.mainRotorDiameter || 3.4) * 0.5);
  const chord = clamp(cfg.mainBladeChord || 0.16, 0.04, 1.0);
  const thickness = chord * 0.12;
  const hubZ = (cfg.mastZ || 0.6) + (cfg.mastHeight || 0.35);
  const hubX = cfg.mastX || 1.05;
  const foil = generateNaca4Loop('0012', chord, thickness, 10);
  const rRoot = Math.max(0.1, radius * 0.10);
  const pitchRad = 6 * DEG_TO_RAD;
  const cosP = Math.cos(pitchRad);
  const sinP = Math.sin(pitchRad);

  for (let b = 0; b < count; b++) {
    // Azimuth offset of 22 deg gives natural angled rotor silhouette in 3D & SIDE views
    const az = ((2 * Math.PI * b) / count) + 0.38;
    const cosA = Math.cos(az);
    const sinA = Math.sin(az);
    const rings = [];

    for (const [rFrac, cScale] of [
      [0, 0.72],
      [0.12, 1.0],
      [0.88, 1.0],
      [1.0, 0.78],
    ]) {
      const r = rRoot + (radius - rRoot) * rFrac;
      const droop = -0.015 * radius * rFrac * rFrac;
      const ring = foil.map((pt) => {
        const cx = (pt.x - 0.25 * chord) * cScale;
        const cz = pt.z * cScale;
        const tChord = cx * cosP - cz * sinP;
        const tVert = cx * sinP + cz * cosP;
        // Blade radial vector = (cosA, sinA), chord tangential vector = (-sinA, cosA)
        return {
          x: hubX + r * cosA - tChord * sinA,
          y: r * sinA + tChord * cosA,
          z: hubZ + droop + tVert,
        };
      });
      rings.push(ring);
    }

    blades.push(buildLoftedMeshData(rings, { capStart: true, capEnd: true, flipWinding: false }));
  }

  return blades;
}

function buildTailRotorBlades(cfg) {
  const blades = [];
  const count = clamp(Math.round(cfg.tailBladeCount || 2), 2, 4);
  const radius = Math.max(0.15, (cfg.tailRotorDiameter || 0.62) * 0.5);
  const chord = Math.max(0.03, radius * 0.16);
  const thickness = chord * 0.12;
  const cx = cfg.tailRotorX || 3.0;
  const cy = cfg.tailRotorY ?? 0.14;
  const cz = cfg.tailRotorZ || 0.20;
  const foil = generateNaca4Loop('0012', chord, thickness, 8);
  const rRoot = radius * 0.16;

  for (let b = 0; b < count; b++) {
    const az = ((2 * Math.PI * b) / count) + 0.45;
    const cosA = Math.cos(az);
    const sinA = Math.sin(az);
    const rings = [rRoot, radius].map((r, idx) => {
      const sc = idx === 0 ? 0.8 : 0.72;
      return foil.map((pt) => {
        const tx = (pt.x - 0.25 * chord) * sc;
        const ty = pt.z * sc;
        // Tail rotor spins in X-Z plane with thrust along Y
        return {
          x: cx + r * cosA - tx * sinA,
          y: cy + ty,
          z: cz + r * sinA + tx * cosA,
        };
      });
    });
    blades.push(buildLoftedMeshData(rings, { capStart: true, capEnd: true, flipWinding: false }));
  }

  return blades;
}

function buildSkids(cfg, state) {
  const skids = [];
  const halfW = Math.max(0.25, (cfg.skidWidth || 1.2) * 0.5);
  const len = Math.max(0.5, cfg.skidLength || 1.8);
  const mastX = cfg.mastX || 1.05;
  const xFront = mastX - len * 0.52;
  const xBack = mastX + len * 0.48;
  const fuselageSecs = state.fuselage?.sections || [];
  const midSec = fuselageSecs[Math.floor(fuselageSecs.length * 0.35)];
  const bellyZ = midSec ? midSec.lowerZ : -0.35;
  const skidZ = bellyZ - Math.max(0.15, cfg.skidDrop || 0.42);
  const tubeR = clamp(len * 0.018, 0.018, 0.06);

  const attachX1 = mastX - len * 0.26;
  const attachX2 = mastX + len * 0.24;
  const hullY = Math.min(halfW * 0.55, midSec ? midSec.rightY * 0.6 : 0.25);

  for (const side of [1, -1]) {
    const ySkid = side * halfW;
    // Main horizontal skid runner + upturned toe
    skids.push(
      buildCylinder(
        { x: xFront + len * 0.12, y: ySkid, z: skidZ },
        { x: xBack, y: ySkid, z: skidZ },
        tubeR,
        tubeR,
        10
      )
    );
    skids.push(
      buildCylinder(
        { x: xFront, y: ySkid, z: skidZ + len * 0.08 },
        { x: xFront + len * 0.12, y: ySkid, z: skidZ },
        tubeR * 0.88,
        tubeR,
        10
      )
    );
    // Forward & aft cross-tube struts up to fuselage belly
    skids.push(
      buildCylinder(
        { x: attachX1, y: ySkid, z: skidZ },
        { x: attachX1, y: side * hullY, z: bellyZ + 0.06 },
        tubeR * 0.85,
        tubeR * 0.85,
        10
      )
    );
    skids.push(
      buildCylinder(
        { x: attachX2, y: ySkid, z: skidZ },
        { x: attachX2, y: side * hullY, z: bellyZ + 0.06 },
        tubeR * 0.85,
        tubeR * 0.85,
        10
      )
    );
  }

  return skids;
}

/**
 * Build complete VTOL Rotorcraft meshes (mast, hubs, main/tail blades, landing skids).
 * @param {any} rotorCfg
 * @param {any} state
 */
export function buildRotorGeometryData(rotorCfg, state) {
  const hubX = rotorCfg.mastX || 1.05;
  const baseZ = (rotorCfg.mastZ || 0.6) - 0.15;
  const topZ = (rotorCfg.mastZ || 0.6) + (rotorCfg.mastHeight || 0.35);
  const mastR = clamp((rotorCfg.mainRotorDiameter || 3.4) * 0.025, 0.04, 0.18);

  const hubs = [
    // Main rotor mast + hub cap
    buildCylinder({ x: hubX, y: 0, z: baseZ }, { x: hubX, y: 0, z: topZ + mastR * 0.8 }, mastR, mastR * 1.35, 16),
    // Tail rotor hub shaft
    buildCylinder(
      { x: rotorCfg.tailRotorX || 3.0, y: 0, z: rotorCfg.tailRotorZ || 0.2 },
      { x: rotorCfg.tailRotorX || 3.0, y: rotorCfg.tailRotorY ?? 0.14, z: rotorCfg.tailRotorZ || 0.2 },
      mastR * 0.45,
      mastR * 0.55,
      12
    ),
  ];

  const blades = [
    ...buildMainRotorBlades(rotorCfg),
    ...buildTailRotorBlades(rotorCfg),
  ];

  const skids = rotorCfg.skidsOn !== false ? buildSkids(rotorCfg, state) : [];

  const mainR = (rotorCfg.mainRotorDiameter || 3.4) * 0.5;
  const skidDrop = rotorCfg.skidsOn !== false ? (rotorCfg.skidDrop || 0.42) + 0.5 : 0;

  return {
    hubs,
    blades,
    skids,
    bounds: {
      minX: Math.min(hubX - mainR, rotorCfg.mastX - (rotorCfg.skidLength || 1.8) * 0.55),
      maxX: Math.max(hubX + mainR, (rotorCfg.tailRotorX || 3.0) + (rotorCfg.tailRotorDiameter || 0.6) * 0.5),
      minY: -mainR,
      maxY: mainR,
      minZ: -skidDrop,
      maxZ: topZ + mastR * 1.4,
    },
  };
}
