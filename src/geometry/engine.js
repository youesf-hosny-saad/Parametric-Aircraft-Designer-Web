/**
 * Parametric Multi-Engine Nacelle, Nozzle & Pylon Geometry Builder (Version 2).
 * Supports 1 to 4 engines and presets:
 *   'rear-fuselage' | 'under-wing' | 'over-wing' | 'fuselage-side' | 'custom'
 * Coordinate system: X nose->tail, Y spanwise (+ right), Z vertical up.
 */

import { generateNaca4Loop } from './airfoil.js';
import { buildLoftedMeshData, clamp, DEG_TO_RAD, smoothstep01 } from './math.js';

export const ENGINE_PLACEMENTS = [
  { value: 'rear-fuselage', label: 'Rear Fuselage' },
  { value: 'under-wing', label: 'Under Wing' },
  { value: 'over-wing', label: 'Over Wing' },
  { value: 'fuselage-side', label: 'Fuselage Side' },
  { value: 'custom', label: 'Custom XYZ' },
];

/**
 * Compute recommended engine coordinates when the user switches placement preset or count.
 * Mutates `enginesCfg` in place.
 * @param {any} enginesCfg
 * @param {any} state
 */
export function applyEnginePlacementPreset(enginesCfg, state) {
  const count = clamp(Math.round(Number(enginesCfg.count) || 1), 1, 4);
  const fusLen = Math.max(6, Number(state.fuselage?.length) || 18);
  const aftSec = state.fuselage?.sections?.[state.fuselage.sections.length - 1];
  const aftZ = aftSec ? Number(aftSec.z) : 0.28;
  const w = state.wing || { x: 5, z: 0.05, span: 14, rootChord: 10, sweep: 40 };
  const halfSpan = Math.max(2, (Number(w.span) || 14) * 0.5);

  enginesCfg.count = count;

  switch (enginesCfg.placement) {
    case 'under-wing': {
      const yInner = Number(clamp(halfSpan * 0.32, 1.5, 4.5).toFixed(2));
      const xInboardLE = w.x + yInner * Math.tan((w.sweep || 0) * DEG_TO_RAD);
      enginesCfg.x = Number((xInboardLE - 0.55).toFixed(2));
      enginesCfg.yOffset = count === 1 ? 0 : yInner;
      enginesCfg.outerSpacing = Number(clamp(halfSpan * 0.26, 1.2, 3.2).toFixed(2));
      enginesCfg.z = Number((w.z - 0.58).toFixed(2));
      enginesCfg.centerX = Number(Math.max(1, fusLen - 2.6).toFixed(2));
      enginesCfg.centerZ = Number((aftZ + 0.55).toFixed(2));
      enginesCfg.length = 2.95;
      enginesCfg.diameter = 0.90;
      enginesCfg.nozzleLength = 0.52;
      enginesCfg.showPylons = true;
      break;
    }
    case 'over-wing': {
      const yInner = Number(clamp(halfSpan * 0.28, 1.4, 4.0).toFixed(2));
      const xInboardLE = w.x + yInner * Math.tan((w.sweep || 0) * DEG_TO_RAD);
      enginesCfg.x = Number((xInboardLE + 0.25).toFixed(2));
      enginesCfg.yOffset = count === 1 ? 0 : yInner;
      enginesCfg.outerSpacing = Number(clamp(halfSpan * 0.25, 1.2, 3.0).toFixed(2));
      enginesCfg.z = Number((w.z + 0.62).toFixed(2));
      enginesCfg.centerX = Number(Math.max(1, fusLen - 2.6).toFixed(2));
      enginesCfg.centerZ = Number((aftZ + 0.65).toFixed(2));
      enginesCfg.length = 2.85;
      enginesCfg.diameter = 0.84;
      enginesCfg.nozzleLength = 0.50;
      enginesCfg.showPylons = true;
      break;
    }
    case 'fuselage-side': {
      enginesCfg.x = Number((fusLen * 0.63).toFixed(2));
      enginesCfg.yOffset = count === 1 ? 0 : 1.58;
      enginesCfg.outerSpacing = 0.95;
      enginesCfg.z = Number((aftZ + 0.22).toFixed(2));
      enginesCfg.centerX = Number((fusLen * 0.68).toFixed(2));
      enginesCfg.centerZ = Number((aftZ + 0.85).toFixed(2));
      enginesCfg.length = 3.1;
      enginesCfg.diameter = 0.82;
      enginesCfg.nozzleLength = 0.52;
      enginesCfg.showPylons = true;
      break;
    }
    case 'rear-fuselage':
    default: {
      enginesCfg.x = Number(Math.max(1, fusLen - 2.4).toFixed(2));
      enginesCfg.yOffset = count === 1 ? 0 : 0.52;
      enginesCfg.outerSpacing = 0.92;
      enginesCfg.z = Number(aftZ.toFixed(2));
      enginesCfg.centerX = Number(Math.max(1, fusLen - 2.5).toFixed(2));
      enginesCfg.centerZ = Number((aftZ + 0.72).toFixed(2));
      enginesCfg.length = 2.65;
      enginesCfg.diameter = count === 1 ? 1.12 : 0.88;
      enginesCfg.nozzleLength = 0.58;
      enginesCfg.showPylons = false;
      break;
    }
  }
}

/**
 * Resolve individual engine placement instances from state.engines & airframe state.
 * @param {any} eng
 * @param {any} state
 * @returns {Array<{
 *   index: number,
 *   x: number,
 *   y: number,
 *   z: number,
 *   length: number,
 *   diameter: number,
 *   inletRatio: number,
 *   nozzleRatio: number,
 *   nozzleLength: number,
 *   pitchDeg: number,
 *   toeDeg: number,
 *   isWingMounted: boolean,
 *   isOverWing: boolean,
 *   isSidePod: boolean,
 *   isCenterTail: boolean
 * }>}
 */
export function computeEngineInstances(eng, state) {
  const rawCount = Number(eng.count);
  if (rawCount <= 0) return [];
  const count = clamp(Math.round(rawCount || 1), 1, 4);
  const placement = eng.placement || 'rear-fuselage';
  const baseX = Number(eng.x) || 15.6;
  const yOff = Math.max(0, Number(eng.yOffset) || 0);
  const outerGap = Math.max(0.2, Number(eng.outerSpacing) || 1.8);
  const baseZ = Number(eng.z) || 0;
  const centerX = Number.isFinite(Number(eng.centerX)) ? Number(eng.centerX) : baseX;
  const centerZ = Number.isFinite(Number(eng.centerZ)) ? Number(eng.centerZ) : baseZ + 0.7;

  const isWingMounted = placement === 'under-wing' || placement === 'over-wing';
  const isOverWing = placement === 'over-wing';
  const isSidePod = placement === 'fuselage-side';
  const wingSweepRad = ((state.wing?.sweep || 0) * DEG_TO_RAD);

  const common = {
    length: Math.max(0.4, Number(eng.length) || 2.6),
    diameter: Math.max(0.2, Number(eng.diameter) || 0.88),
    inletRatio: clamp(Number(eng.inletRatio) || 0.92, 0.4, 1.2),
    nozzleRatio: clamp(Number(eng.nozzleRatio) || 0.78, 0.35, 1.15),
    nozzleLength: Math.max(0.1, Number(eng.nozzleLength) || 0.55),
    pitchDeg: clamp(Number(eng.pitchDeg) || 0, -25, 25),
    toeDeg: clamp(Number(eng.toeDeg) || 0, -25, 25),
    isWingMounted,
    isOverWing,
    isSidePod,
  };

  const list = [];

  if (count === 1) {
    list.push({
      index: 0,
      x: baseX,
      y: placement === 'custom' ? Number(eng.yOffset) || 0 : 0,
      z: baseZ,
      isCenterTail: false,
      ...common,
    });
  } else if (count === 2) {
    const y = Math.max(0.05, yOff);
    list.push({ index: 0, x: baseX, y, z: baseZ, isCenterTail: false, ...common });
    list.push({ index: 1, x: baseX, y: -y, z: baseZ, isCenterTail: false, ...common });
  } else if (count === 3) {
    const y = Math.max(0.2, yOff);
    list.push({ index: 0, x: baseX, y, z: baseZ, isCenterTail: false, ...common });
    list.push({ index: 1, x: baseX, y: -y, z: baseZ, isCenterTail: false, ...common });
    list.push({
      index: 2,
      x: centerX,
      y: 0,
      z: centerZ,
      isCenterTail: true,
      ...common,
      isWingMounted: false,
    });
  } else {
    // 4 engines: inner pair + outer pair (staggered along wing sweep if wing-mounted)
    const yIn = Math.max(0.2, yOff);
    const yOut = yIn + outerGap;
    const xStagger = isWingMounted ? outerGap * Math.tan(wingSweepRad) * 0.75 : 0;
    list.push({ index: 0, x: baseX, y: yIn, z: baseZ, isCenterTail: false, ...common });
    list.push({ index: 1, x: baseX, y: -yIn, z: baseZ, isCenterTail: false, ...common });
    list.push({ index: 2, x: baseX + xStagger, y: yOut, z: baseZ, isCenterTail: false, ...common });
    list.push({ index: 3, x: baseX + xStagger, y: -yOut, z: baseZ, isCenterTail: false, ...common });
  }

  return list;
}

function rotatePointAroundOrigin(lx, ly, lz, pitchRad, toeRad) {
  // Pitch around Y (+pitch raises nose / lowers tail or vice-versa: +pitch nose up -> -x goes +z)
  const cosP = Math.cos(pitchRad);
  const sinP = Math.sin(pitchRad);
  const x1 = lx * cosP + lz * sinP;
  const z1 = -lx * sinP + lz * cosP;
  // Toe around Z
  const cosT = Math.cos(toeRad);
  const sinT = Math.sin(toeRad);
  return {
    x: x1 * cosT - ly * sinT,
    y: x1 * sinT + ly * cosT,
    z: z1,
  };
}

function buildSingleEngineUnit(inst) {
  const rMax = inst.diameter * 0.5;
  const L = inst.length;
  const Lnoz = inst.nozzleLength;
  const pitchRad = inst.pitchDeg * DEG_TO_RAD;
  const toeRad = (inst.y >= 0 ? 1 : -1) * inst.toeDeg * DEG_TO_RAD;
  const nPts = 24;

  const toWorld = (lx, ly, lz) => {
    const r = rotatePointAroundOrigin(lx, ly, lz, pitchRad, toeRad);
    return { x: inst.x + r.x, y: inst.y + r.y, z: inst.z + r.z };
  };

  // 1. Nacelle Cowl (0 .. L)
  const cowlStations = 14;
  const cowlRings = [];
  for (let i = 0; i <= cowlStations; i++) {
    const u = i / cowlStations;
    const lx = u * L;
    // Aerodynamic nacelle barrel contour: smooth lip growth -> max barrel at u=0.35 -> aft boat-tail
    let radScale;
    if (u < 0.32) {
      const s = smoothstep01(u / 0.32);
      radScale = inst.inletRatio + (1 - inst.inletRatio) * s;
    } else {
      const s = smoothstep01((u - 0.32) / 0.68);
      const aftScale = 0.88;
      radScale = 1 - (1 - aftScale) * s;
    }
    const rad = rMax * radScale;
    const ring = [];
    for (let k = 0; k < nPts; k++) {
      const a = (2 * Math.PI * k) / nPts;
      ring.push(toWorld(lx, rad * Math.cos(a), rad * Math.sin(a)));
    }
    cowlRings.push(ring);
  }
  const cowl = buildLoftedMeshData(cowlRings, { capStart: false, capEnd: false, flipWinding: false });

  // 2. Front Intake Inner Lip & Dark Compressor Spinner Plug
  const darkRings = [];
  const intakeSteps = [
    { lx: 0.0, r: rMax * inst.inletRatio },
    { lx: 0.08 * L, r: rMax * inst.inletRatio * 0.82 },
    { lx: 0.22 * L, r: rMax * inst.inletRatio * 0.78 },
  ];
  for (const st of intakeSteps) {
    const ring = [];
    for (let k = 0; k < nPts; k++) {
      const a = (2 * Math.PI * k) / nPts;
      ring.push(toWorld(st.lx, st.r * Math.cos(a), st.r * Math.sin(a)));
    }
    darkRings.push(ring);
  }
  const intakeDark = buildLoftedMeshData(darkRings, { capStart: false, capEnd: true, flipWinding: true });

  // 3. Exhaust Nozzle Outer Collar (L .. L + Lnoz)
  const nozStations = 6;
  const nozRings = [];
  for (let i = 0; i <= nozStations; i++) {
    const u = i / nozStations;
    const lx = L + u * Lnoz;
    // Slight convergent-divergent profile at the collar
    const r = rMax * (0.88 - (0.88 - inst.nozzleRatio) * smoothstep01(u));
    const ring = [];
    for (let k = 0; k < nPts; k++) {
      const a = (2 * Math.PI * k) / nPts;
      ring.push(toWorld(lx, r * Math.cos(a), r * Math.sin(a)));
    }
    nozRings.push(ring);
  }
  const nozzle = buildLoftedMeshData(nozRings, { capStart: false, capEnd: false, flipWinding: false });

  // 4. Exhaust Dark Inner Cavity (inside nozzle)
  const exRings = [];
  const rExit = rMax * inst.nozzleRatio;
  for (const [lx, rad] of [
    [L + Lnoz * 0.15, rExit * 0.74],
    [L + Lnoz, rExit * 0.90],
  ]) {
    const ring = [];
    for (let k = 0; k < nPts; k++) {
      const a = (2 * Math.PI * k) / nPts;
      ring.push(toWorld(lx, rad * Math.cos(a), rad * Math.sin(a)));
    }
    exRings.push(ring);
  }
  const exhaustDark = buildLoftedMeshData(exRings, { capStart: true, capEnd: false, flipWinding: true });

  return { cowl, nozzle, intakeDark, exhaustDark };
}

function buildEnginePylon(inst, state) {
  const rMax = inst.diameter * 0.5;
  const pylonChordRoot = inst.length * 0.72;
  const pylonChordTip = inst.length * 0.58;
  const thickness = Math.max(0.08, inst.diameter * 0.14);
  const foilPts = generateNaca4Loop('0012', 1, 0.12, 12); // normalized chord=1

  const p0 = { x: inst.x + inst.length * 0.16, y: inst.y, z: inst.z };
  let p1;

  if (inst.isWingMounted) {
    const wingZ = Number(state.wing?.z) || 0;
    const targetZ = inst.isOverWing
      ? Math.min(wingZ + 0.05, inst.z - rMax * 0.7)
      : Math.max(wingZ - 0.05, inst.z + rMax * 0.7);
    const wingXLE = (state.wing?.x || 5) + Math.abs(inst.y) * Math.tan(((state.wing?.sweep || 0) * DEG_TO_RAD));
    p1 = {
      x: Math.max(p0.x, wingXLE + 0.2),
      y: inst.y,
      z: targetZ,
    };
  } else if (inst.isCenterTail) {
    const aftSec = state.fuselage?.sections?.[state.fuselage.sections.length - 1];
    const fusZ = aftSec ? aftSec.z : 0.25;
    p1 = {
      x: inst.x + inst.length * 0.22,
      y: 0,
      z: Math.min(fusZ + 0.35, inst.z - rMax * 0.5),
    };
  } else {
    // Side pod horizontal strut into fuselage
    const yTarget = Math.sign(inst.y || 1) * Math.min(Math.abs(inst.y) * 0.45, 0.9);
    p1 = {
      x: inst.x + inst.length * 0.2,
      y: yTarget,
      z: inst.z,
    };
  }

  // Span direction determines thickness axis
  const dy = Math.abs(p1.y - p0.y);
  const dz = Math.abs(p1.z - p0.z);
  const horizontalStrut = dy > dz;

  const makeRing = (base, chordLen) =>
    foilPts.map((pt) => {
      const lx = base.x + pt.x * chordLen;
      if (horizontalStrut) {
        return { x: lx, y: base.y, z: base.z + (pt.z / 0.12) * thickness };
      }
      return { x: lx, y: base.y + (pt.z / 0.12) * thickness, z: base.z };
    });

  const rings = [makeRing(p0, pylonChordRoot), makeRing(p1, pylonChordTip)];
  return buildLoftedMeshData(rings, { capStart: true, capEnd: true, flipWinding: false });
}

function buildPropellerAssembly(inst, engCfg) {
  const parts = [];
  const propD = clamp(Number(engCfg.propDiameter) || inst.diameter * 2.4, 0.5, 6.0);
  const propR = propD * 0.5;
  const blades = clamp(Math.round(Number(engCfg.propBlades) || 3), 2, 5);
  const isPusher = engCfg.propPosition === 'pusher';
  const pitchRad = inst.pitchDeg * DEG_TO_RAD;
  const toeRad = (inst.y >= 0 ? 1 : -1) * inst.toeDeg * DEG_TO_RAD;

  const toWorld = (lx, ly, lz) => {
    const r = rotatePointAroundOrigin(lx, ly, lz, pitchRad, toeRad);
    return { x: inst.x + r.x, y: inst.y + r.y, z: inst.z + r.z };
  };

  // Spinner cone at nose (tractor) or tail (pusher)
  const spinXBase = isPusher ? inst.length + inst.nozzleLength * 0.5 : 0;
  const spinXTip = isPusher ? spinXBase + inst.diameter * 0.58 : -inst.diameter * 0.55;
  const spinR = inst.diameter * 0.44 * (isPusher ? inst.nozzleRatio : inst.inletRatio);
  const spinRings = [];
  const nPts = 18;
  for (let i = 0; i <= 5; i++) {
    const u = i / 5;
    const lx = spinXBase + (spinXTip - spinXBase) * u;
    const rad = Math.max(0.012, spinR * Math.pow(1 - u, 0.75));
    const ring = [];
    for (let k = 0; k < nPts; k++) {
      const a = (2 * Math.PI * k) / nPts;
      ring.push(toWorld(lx, rad * Math.cos(a), rad * Math.sin(a)));
    }
    spinRings.push(ring);
  }
  parts.push(buildLoftedMeshData(spinRings, { capStart: true, capEnd: true, flipWinding: isPusher }));

  // Propeller blades radiating in Y-Z plane
  const bladeX = (spinXBase + spinXTip) * 0.5;
  const maxChord = clamp(propD * 0.085, 0.05, 0.45);
  const foil = generateNaca4Loop('0012', maxChord, maxChord * 0.14, 8);
  const bladeAngleBase = 0.42;

  for (let b = 0; b < blades; b++) {
    const az = bladeAngleBase + (2 * Math.PI * b) / blades;
    const cosA = Math.cos(az);
    const sinA = Math.sin(az);
    const rings = [];
    for (const [rFrac, cScale, twistDeg] of [
      [0.12, 0.55, 34],
      [0.45, 1.0, 22],
      [0.85, 0.82, 14],
      [1.0, 0.42, 10],
    ]) {
      const r = propR * rFrac;
      const tw = twistDeg * DEG_TO_RAD;
      const cosTw = Math.cos(tw);
      const sinTw = Math.sin(tw);
      const ring = foil.map((pt) => {
        const cx = (pt.x - 0.35 * maxChord) * cScale;
        const cz = pt.z * cScale;
        const dx = cx * sinTw + cz * cosTw;
        const dt = cx * cosTw - cz * sinTw;
        return toWorld(bladeX + dx, r * cosA - dt * sinA, r * sinA + dt * cosA);
      });
      rings.push(ring);
    }
    parts.push(buildLoftedMeshData(rings, { capStart: true, capEnd: true, flipWinding: false }));
  }

  return parts;
}

/**
 * Build all engine nacelles, exhaust nozzles, dark interiors, propellers, and optional pylons.
 * @param {any} enginesCfg
 * @param {any} state
 * @returns {{
 *   instances: Array<any>,
 *   cowls: Array<any>,
 *   nozzles: Array<any>,
 *   darkInteriors: Array<any>,
 *   pylons: Array<any>,
 *   propellers: Array<any>,
 *   bounds: { minX: number, maxX: number, minY: number, maxY: number, minZ: number, maxZ: number } | null
 * }}
 */
export function buildEnginesGeometryData(enginesCfg, state) {
  const instances = computeEngineInstances(enginesCfg, state);
  const cowls = [];
  const nozzles = [];
  const darkInteriors = [];
  const pylons = [];
  const propellers = [];

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (const inst of instances) {
    const unit = buildSingleEngineUnit(inst);
    cowls.push(unit.cowl);
    nozzles.push(unit.nozzle);
    darkInteriors.push(unit.intakeDark, unit.exhaustDark);

    const r = Math.max(inst.diameter * 0.5, enginesCfg.hasPropeller ? (enginesCfg.propDiameter || 1.5) * 0.5 : 0);
    minX = Math.min(minX, inst.x);
    maxX = Math.max(maxX, inst.x + inst.length + inst.nozzleLength);
    minY = Math.min(minY, inst.y - r);
    maxY = Math.max(maxY, inst.y + r);
    minZ = Math.min(minZ, inst.z - r);
    maxZ = Math.max(maxZ, inst.z + r);

    if (enginesCfg.showPylons && (inst.isWingMounted || inst.isSidePod || inst.isCenterTail)) {
      pylons.push(buildEnginePylon(inst, state));
    }
    if (enginesCfg.hasPropeller) {
      propellers.push(...buildPropellerAssembly(inst, enginesCfg));
    }
  }

  return {
    instances,
    cowls,
    nozzles,
    darkInteriors,
    pylons,
    propellers,
    bounds: instances.length
      ? { minX, maxX, minY, maxY, minZ, maxZ }
      : null,
  };
}
