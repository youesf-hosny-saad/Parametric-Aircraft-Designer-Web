/**
 * Version 5 VTOL <-> Fixed-Wing Transition Geometry Builder.
 * Supports 6 hybrid VTOL architectures with live transition articulation (0 deg Cruise -> 90 deg Hover):
 *   1. 'tiltrotor'  - Wingtip tilting proprotors (V-22 Osprey, V-280 Valor, AW609, XV-15)
 *   2. 'stovl'      - Dorsal Lift Fan + Hinged Door + 3-Bearing Swivel Nozzle (F-35B Lightning II)
 *   3. 'tiltwing'   - Pivoting wing + props (handled in AircraftBuilder) + Tail pitch rotor (CL-84, XC-142)
 *   4. 'tailsitter' - Twin forward motors + tail-fin landing pads (WingtraOne)
 *   5. 'tritilt'    - 2 wing tilting tractor rotors + 1 rear tilting tail rotor (Trinity F90+)
 *   6. 'quadplane'  - Twin carbon lift booms + 4 vertical VTOL lift rotors (DeltaQuad Pro / Baby Shark)
 *
 * Axes: X nose->tail (forward = -X), Y spanwise (+ right), Z vertical up.
 */

import { generateNaca4Loop } from './airfoil.js';
import { buildLoftedMeshData, clamp, DEG_TO_RAD, smoothstep01 } from './math.js';

function makeTube(p0, p1, r0, r1, nPts = 14) {
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const dz = p1.z - p0.z;
  const len = Math.hypot(dx, dy, dz) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const uz = dz / len;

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

  const makeRing = (c, rad) => {
    const ring = [];
    for (let k = 0; k < nPts; k++) {
      const th = (2 * Math.PI * k) / nPts;
      const cs = Math.cos(th);
      const sn = Math.sin(th);
      ring.push({
        x: c.x + rad * (cs * n1x + sn * n2x),
        y: c.y + rad * (cs * n1y + sn * n2y),
        z: c.z + rad * (cs * n1z + sn * n2z),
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

function makeRevolvedBody(stations, nPts = 20, axis = 'x') {
  const rings = stations.map((st) => {
    const ring = [];
    for (let k = 0; k < nPts; k++) {
      const a = (2 * Math.PI * k) / nPts;
      const ca = Math.cos(a) * st.r;
      const sa = Math.sin(a) * st.r;
      if (axis === 'z') {
        ring.push({ x: (st.x || 0) + ca, y: (st.y || 0) + sa, z: st.pos });
      } else {
        ring.push({ x: st.pos, y: (st.y || 0) + ca, z: (st.z || 0) + sa });
      }
    }
    return ring;
  });
  return buildLoftedMeshData(rings, { capStart: true, capEnd: true, flipWinding: false });
}

function buildRotorBlades(center, axis, diameter, bladeCount, chord, azOffset = 0.42) {
  const blades = [];
  const count = clamp(Math.round(bladeCount || 3), 2, 12);
  const radius = Math.max(0.12, (diameter || 2.0) * 0.5);
  const cMax = clamp(chord || radius * 0.14, 0.025, 0.9);
  const foil = generateNaca4Loop('0012', cMax, cMax * 0.13, 8);
  const rRoot = radius * 0.11;

  for (let b = 0; b < count; b++) {
    const az = azOffset + (2 * Math.PI * b) / count;
    const cosA = Math.cos(az);
    const sinA = Math.sin(az);
    const rings = [];

    for (const [rFrac, cScale, twistDeg] of [
      [0, 0.58, 30],
      [0.35, 1.0, 20],
      [0.85, 0.86, 12],
      [1.0, 0.54, 8],
    ]) {
      const r = rRoot + (radius - rRoot) * rFrac;
      const tw = twistDeg * DEG_TO_RAD;
      const cosTw = Math.cos(tw);
      const sinTw = Math.sin(tw);

      const ring = foil.map((pt) => {
        const cx = (pt.x - 0.3 * cMax) * cScale;
        const cz = pt.z * cScale;
        const dAxial = cx * sinTw + cz * cosTw;
        const dTang = cx * cosTw - cz * sinTw;

        if (axis === 'z') {
          return {
            x: center.x + r * cosA - dTang * sinA,
            y: center.y + r * sinA + dTang * cosA,
            z: center.z + dAxial,
          };
        }
        return {
          x: center.x + dAxial,
          y: center.y + r * cosA - dTang * sinA,
          z: center.z + r * sinA + dTang * cosA,
        };
      });
      rings.push(ring);
    }

    blades.push(buildLoftedMeshData(rings, { capStart: true, capEnd: true, flipWinding: false }));
  }

  return blades;
}

function buildTiltNacelleAndRotorUnit(cfg, side, localCenter, includeBody = true) {
  const bodies = [];
  const blades = [];
  const darks = [];

  const nLen = Math.max(0.25, cfg.nacelleLength || 2.8);
  const nR = Math.max(0.06, (cfg.nacelleDiameter || 0.95) * 0.5);
  const fwdX = -nLen * 0.34;
  const aftX = nLen * 0.66;
  const spinLen = Math.max(0.12, nR * 1.15);

  if (includeBody) {
    // Aerodynamic engine nacelle barrel centered around pivot (x = 0)
    const nStations = [];
    for (let i = 0; i <= 10; i++) {
      const u = i / 10;
      const pos = fwdX + (aftX - fwdX) * u;
      let rScale = 1.0;
      if (u < 0.25) {
        rScale = 0.72 + 0.28 * smoothstep01(u / 0.25);
      } else if (u > 0.65) {
        rScale = 1.0 - 0.28 * smoothstep01((u - 0.65) / 0.35);
      }
      nStations.push({ pos, r: nR * rScale });
    }
    bodies.push(makeRevolvedBody(nStations, 20, 'x'));

    // Dark exhaust outlet plug at aftX
    darks.push(
      makeRevolvedBody(
        [
          { pos: aftX - nLen * 0.05, r: nR * 0.55 },
          { pos: aftX + nLen * 0.02, r: nR * 0.65 },
        ],
        16,
        'x'
      )
    );
  } else {
    // Compact tilting proprotor gearbox nose (e.g. Bell V-280 Valor)
    const gbLen = Math.max(0.55, nLen * 0.42);
    bodies.push(
      makeRevolvedBody(
        [
          { pos: -gbLen * 0.75, r: nR * 0.62 },
          { pos: -gbLen * 0.2, r: nR * 0.88 },
          { pos: gbLen * 0.35, r: nR * 0.82 },
        ],
        18,
        'x'
      )
    );
  }

  // Forward proprotor spinner + mast shaft
  const noseX = includeBody ? fwdX : -Math.max(0.42, nLen * 0.32);
  const spinStations = [];
  for (let i = 0; i <= 6; i++) {
    const u = i / 6;
    spinStations.push({
      pos: noseX - spinLen * u,
      r: Math.max(0.015, nR * 0.64 * Math.pow(1 - u, 0.78)),
    });
  }
  bodies.push(makeRevolvedBody(spinStations, 16, 'x'));

  // Twisted proprotor blades in Y-Z plane at spinner collar
  const bladeX = noseX - spinLen * 0.42;
  blades.push(
    ...buildRotorBlades(
      { x: bladeX, y: 0, z: 0 },
      'x',
      cfg.proprotorDiameter || 10.0,
      cfg.bladeCount || 3,
      cfg.bladeChord || 0.42,
      side > 0 ? 0.42 : 0.92
    )
  );

  return {
    pivotOrigin: [localCenter.x, localCenter.y, localCenter.z],
    axis: [0, 1, 0],
    sign: 1,
    scale: 1,
    bodies,
    blades,
    darks,
  };
}

function buildBoxLoop(cx, cy, cz, dx, dy, dz) {
  const hx = dx * 0.5;
  const hy = dy * 0.5;
  const hz = dz * 0.5;
  const ring = (x) => [
    { x, y: cy - hy, z: cz - hz },
    { x, y: cy + hy, z: cz - hz },
    { x, y: cy + hy, z: cz + hz },
    { x, y: cy - hy, z: cz + hz },
  ];
  return buildLoftedMeshData([ring(cx - hx), ring(cx + hx)], {
    capStart: true,
    capEnd: true,
    flipWinding: false,
  });
}

function buildStovlHardware(cfg, state) {
  const staticBodies = [];
  const staticBlades = [];
  const staticDarks = [];
  const pivots = [];

  const fanX = cfg.liftFanX || 5.55;
  const fanD = clamp(cfg.liftFanDiameter || 1.34, 0.5, 2.5);
  const fanR = fanD * 0.5;
  const fusSections = state.fuselage?.sections || [];
  let fusTopZ = 0.76;
  let fusBotZ = -0.62;
  for (const s of fusSections) {
    if (Math.abs(s.x - fanX) < 2.2) {
      fusTopZ = Math.max(fusTopZ, s.upperZ);
      fusBotZ = Math.min(fusBotZ, s.lowerZ);
    }
  }

  // 1. Dorsal Lift-Fan Collar & Recessed Dark Plenum + 12-blade Lift Fan
  staticBodies.push(
    makeRevolvedBody(
      [
        { pos: fusTopZ - 0.14, x: fanX, y: 0, r: fanR * 1.12 },
        { pos: fusTopZ + 0.04, x: fanX, y: 0, r: fanR * 1.06 },
      ],
      24,
      'z'
    )
  );
  staticDarks.push(
    makeRevolvedBody(
      [
        { pos: fusTopZ - 0.18, x: fanX, y: 0, r: fanR * 0.94 },
        { pos: fusTopZ + 0.02, x: fanX, y: 0, r: fanR * 0.94 },
      ],
      24,
      'z'
    )
  );
  staticBlades.push(
    ...buildRotorBlades({ x: fanX, y: 0, z: fusTopZ + 0.01 }, 'z', fanD * 0.9, 10, fanD * 0.11, 0.25)
  );

  // 2. Ventral Lift-Fan Exhaust Nozzle & Roll-Control Wing-Root Bleed Posts
  staticDarks.push(
    makeRevolvedBody(
      [
        { pos: fusBotZ - 0.16, x: fanX, y: 0, r: fanR * 0.78 },
        { pos: fusBotZ + 0.08, x: fanX, y: 0, r: fanR * 0.88 },
      ],
      20,
      'z'
    )
  );
  const wingZ = state.wing?.z ?? 0.04;
  for (const side of [1, -1]) {
    staticDarks.push(
      makeRevolvedBody(
        [
          { pos: wingZ - 0.18, x: fanX + 2.6, y: side * 2.05, r: 0.16 },
          { pos: wingZ + 0.02, x: fanX + 2.6, y: side * 2.05, r: 0.19 },
        ],
        14,
        'z'
      )
    );
  }

  // 3. Hinged Dorsal Lift-Fan Bay Door (pivots open upward around forward hinge)
  const doorOriginX = fanX - fanR * 1.04;
  const doorOriginZ = fusTopZ + 0.04;
  const doorLen = fanD * 1.04;
  pivots.push({
    pivotOrigin: [doorOriginX, 0, doorOriginZ],
    axis: [0, 1, 0],
    sign: -1,
    scale: 0.92,
    bodies: [buildBoxLoop(doorLen * 0.5, 0, 0.025, doorLen, fanD * 0.98, 0.05)],
    blades: [],
    darks: [],
  });

  // 4. 3-Bearing Swivel Module (3BSM) Exhaust Nozzle at rear
  const nozX = cfg.swivelNozzleX || 13.45;
  const nozZ = cfg.swivelNozzleZ ?? 0.08;
  const nozR = Math.max(0.25, (cfg.swivelNozzleDiameter || 1.24) * 0.5);
  const nozLen = 1.65;
  const outerRings = [];
  for (let i = 0; i <= 8; i++) {
    const u = i / 8;
    const lx = u * nozLen;
    const rad = nozR * (0.98 - 0.18 * smoothstep01(u));
    const ring = [];
    for (let k = 0; k < 22; k++) {
      const a = (2 * Math.PI * k) / 22;
      ring.push({ x: lx, y: rad * Math.cos(a), z: rad * Math.sin(a) });
    }
    outerRings.push(ring);
  }
  const innerNoz = makeRevolvedBody(
    [
      { pos: 0.08, r: nozR * 0.72 },
      { pos: nozLen * 0.98, r: nozR * 0.75 },
    ],
    18,
    'x'
  );
  pivots.push({
    pivotOrigin: [nozX, 0, nozZ],
    axis: [0, 1, 0],
    sign: 1,
    scale: 1,
    bodies: [buildLoftedMeshData(outerRings, { capStart: false, capEnd: false, flipWinding: false })],
    blades: [],
    darks: [innerNoz],
  });

  return { staticBodies, staticBlades, staticDarks, pivots };
}

/**
 * Build complete VTOL transition hardware meshes & pivot specs.
 * @param {any} vtolCfg
 * @param {any} state
 */
export function buildVtolGeometryData(vtolCfg, state) {
  const staticBodies = [];
  const staticBlades = [];
  const staticDarks = [];
  const pivots = [];

  const mode = vtolCfg.mode || 'tiltrotor';

  if (mode === 'tiltrotor') {
    const nX = vtolCfg.nacelleX ?? 6.2;
    const nY = Math.max(0.5, vtolCfg.nacelleY ?? 7.0);
    const nZ = vtolCfg.nacelleZ ?? 1.0;
    const tiltBody = vtolCfg.tiltNacelleBody !== false;

    for (const side of [1, -1]) {
      const yPos = side * nY;
      if (!tiltBody) {
        // Fixed rear turboshaft nacelle on wingtip (e.g. Bell V-280 Valor)
        const nLen = Math.max(1.2, vtolCfg.nacelleLength || 3.0);
        const nR = Math.max(0.25, (vtolCfg.nacelleDiameter || 0.98) * 0.5);
        staticBodies.push(
          makeRevolvedBody(
            [
              { pos: nX - nLen * 0.12, y: yPos, z: nZ, r: nR * 0.9 },
              { pos: nX + nLen * 0.35, y: yPos, z: nZ, r: nR },
              { pos: nX + nLen * 0.85, y: yPos, z: nZ, r: nR * 0.76 },
            ],
            18,
            'x'
          )
        );
        staticDarks.push(
          makeRevolvedBody(
            [
              { pos: nX + nLen * 0.80, y: yPos, z: nZ, r: nR * 0.56 },
              { pos: nX + nLen * 0.88, y: yPos, z: nZ, r: nR * 0.64 },
            ],
            14,
            'x'
          )
        );
      }
      // Wingtip pivot collar / sponson mount
      staticBodies.push(
        makeTube(
          { x: nX, y: side * Math.max(0.2, nY - 0.45), z: state.wing?.z ?? nZ },
          { x: nX, y: yPos, z: nZ },
          0.24,
          0.26,
          12
        )
      );
      pivots.push(buildTiltNacelleAndRotorUnit(vtolCfg, side, { x: nX, y: yPos, z: nZ }, tiltBody));
    }
  } else if (mode === 'stovl') {
    const stovl = buildStovlHardware(vtolCfg, state);
    staticBodies.push(...stovl.staticBodies);
    staticBlades.push(...stovl.staticBlades);
    staticDarks.push(...stovl.staticDarks);
    pivots.push(...stovl.pivots);
  } else if (mode === 'tiltwing') {
    // Wing + wing-mounted engines tilt cleanly in AircraftBuilder;
    // Build the horizontal tail pitch-control rotor at aft boom tip (CL-84 / XC-142)
    if (vtolCfg.rearRotorOn !== false) {
      const rx = vtolCfg.rearRotorX ?? 16.0;
      const rz = vtolCfg.rearRotorZ ?? 0.9;
      const rD = vtolCfg.rearRotorDiameter || 2.15;
      staticBodies.push(
        makeRevolvedBody(
          [
            { pos: rz - 0.18, x: rx, y: 0, r: 0.14 },
            { pos: rz + 0.16, x: rx, y: 0, r: 0.11 },
          ],
          14,
          'z'
        )
      );
      staticBlades.push(
        ...buildRotorBlades({ x: rx, y: 0, z: rz + 0.12 }, 'z', rD, vtolCfg.rearRotorBlades || 3, rD * 0.09, 0.3)
      );
    }
  } else if (mode === 'tailsitter') {
    // WingtraOne twin forward tractor motor pods + rear fin landing pads
    const nX = vtolCfg.nacelleX ?? 0.15;
    const nY = vtolCfg.nacelleY ?? 0.30;
    const nZ = vtolCfg.nacelleZ ?? 0.0;
    for (const side of [1, -1]) {
      const unit = buildTiltNacelleAndRotorUnit(vtolCfg, side, { x: nX, y: side * nY, z: nZ }, true);
      staticBodies.push(
        ...unit.bodies.map((m) => shiftMeshData(m, nX, side * nY, nZ))
      );
      staticBlades.push(
        ...unit.blades.map((m) => shiftMeshData(m, nX, side * nY, nZ))
      );
      staticDarks.push(
        ...unit.darks.map((m) => shiftMeshData(m, nX, side * nY, nZ))
      );
      // Tail landing skid feet on twin vertical fins
      const padX = (state.verticalTail?.x || 0.42) + (state.verticalTail?.chord || 0.25);
      const padY = side * ((state.verticalTail?.distance || 0.78) * 0.5);
      staticBodies.push(
        makeTube(
          { x: padX - 0.04, y: padY, z: (state.verticalTail?.z || -0.06) + 0.04 },
          { x: padX + 0.06, y: padY, z: (state.verticalTail?.z || -0.06) + 0.04 },
          0.018,
          0.022,
          10
        )
      );
    }
  } else if (mode === 'tritilt') {
    // Quantum Systems Trinity F90+: 2 wing-mounted tilting tractor rotors + 1 rear tilting rotor
    const nX = vtolCfg.nacelleX ?? 0.32;
    const nY = vtolCfg.nacelleY ?? 0.52;
    const nZ = vtolCfg.nacelleZ ?? 0.04;
    for (const side of [1, -1]) {
      staticBodies.push(
        makeTube(
          { x: nX + 0.06, y: side * nY, z: nZ },
          { x: nX + 0.14, y: side * nY, z: state.wing?.z ?? nZ },
          0.024,
          0.024,
          10
        )
      );
      pivots.push(buildTiltNacelleAndRotorUnit(vtolCfg, side, { x: nX, y: side * nY, z: nZ }, true));
    }
    const rx = vtolCfg.rearRotorX ?? 1.04;
    const rz = vtolCfg.rearRotorZ ?? 0.08;
    const rearCfg = {
      ...vtolCfg,
      proprotorDiameter: vtolCfg.rearRotorDiameter || vtolCfg.proprotorDiameter || 0.38,
      bladeCount: vtolCfg.rearRotorBlades || vtolCfg.bladeCount || 2,
      nacelleLength: Math.max(0.12, (vtolCfg.nacelleLength || 0.14) * 0.9),
      nacelleDiameter: Math.max(0.05, (vtolCfg.nacelleDiameter || 0.07) * 0.95),
    };
    pivots.push(buildTiltNacelleAndRotorUnit(rearCfg, 1, { x: rx, y: 0, z: rz }, true));
  } else if (mode === 'quadplane') {
    // DeltaQuad Pro / Baby Shark VTOL: twin carbon booms + 4 vertical lift rotors
    const boomY = Math.max(0.15, vtolCfg.boomY ?? 0.46);
    const fx = vtolCfg.boomFrontX ?? 0.14;
    const rx = vtolCfg.boomRearX ?? 1.02;
    const bz = vtolCfg.boomZ ?? 0.05;
    const rD = Math.max(0.18, vtolCfg.proprotorDiameter || 0.46);
    const bladeCnt = vtolCfg.bladeCount || 2;
    const chord = vtolCfg.bladeChord || rD * 0.09;
    const boomR = clamp((rx - fx) * 0.016, 0.012, 0.06);

    for (const side of [1, -1]) {
      const yB = side * boomY;
      // Longitudinal carbon VTOL boom
      staticBodies.push(makeTube({ x: fx - 0.04, y: yB, z: bz }, { x: rx + 0.04, y: yB, z: bz }, boomR, boomR, 12));
      // Front & rear vertical motor bells + lift rotors
      for (const mx of [fx, rx]) {
        staticBodies.push(
          makeRevolvedBody(
            [
              { pos: bz - boomR * 1.1, x: mx, y: yB, r: boomR * 2.1 },
              { pos: bz + boomR * 2.4, x: mx, y: yB, r: boomR * 2.2 },
            ],
            14,
            'z'
          )
        );
        staticBlades.push(
          ...buildRotorBlades(
            { x: mx, y: yB, z: bz + boomR * 2.6 },
            'z',
            rD,
            bladeCnt,
            chord,
            mx === fx ? 0.35 : 1.05
          )
        );
      }
    }
  }

  return {
    staticBodies,
    staticBlades,
    staticDarks,
    pivots,
    bounds: computeVtolBounds(vtolCfg, state),
  };
}

function shiftMeshData(meshData, dx, dy, dz) {
  const src = meshData.positions;
  const out = new Float32Array(src.length);
  for (let i = 0; i < src.length; i += 3) {
    out[i] = src[i] + dx;
    out[i + 1] = src[i + 1] + dy;
    out[i + 2] = src[i + 2] + dz;
  }
  return {
    positions: out,
    uvs: new Float32Array(meshData.uvs),
    indices: new Uint32Array(meshData.indices),
  };
}

/**
 * Compute bounding box covering active VTOL transition envelopes.
 * @param {any} vtolCfg
 * @param {any} state
 */
export function computeVtolBounds(vtolCfg, state) {
  if (!vtolCfg || !vtolCfg.on) return null;
  const mode = vtolCfg.mode || 'tiltrotor';
  const r = Math.max(0.15, (vtolCfg.proprotorDiameter || 1.0) * 0.5);

  if (mode === 'tiltrotor') {
    const nX = vtolCfg.nacelleX ?? 6.2;
    const nY = vtolCfg.nacelleY ?? 7.0;
    const nZ = vtolCfg.nacelleZ ?? 1.0;
    return {
      minX: nX - r - 0.4,
      maxX: nX + Math.max(r, vtolCfg.nacelleLength || 2.5) + 0.4,
      minY: -(nY + r),
      maxY: nY + r,
      minZ: Math.min(-1.0, nZ - r),
      maxZ: nZ + r + 0.5,
    };
  }
  if (mode === 'tiltwing') {
    const px = vtolCfg.wingPivotX ?? 6.0;
    const pz = vtolCfg.wingPivotZ ?? 0.9;
    const wingC = state.wing?.rootChord || 2.5;
    const propR = state.engines?.hasPropeller ? (state.engines.propDiameter || 3.5) * 0.5 : 1.5;
    return {
      minX: Math.min(0, px - wingC - propR),
      maxX: Math.max(state.fuselage?.length || 16, (vtolCfg.rearRotorX || 15) + (vtolCfg.rearRotorDiameter || 2) * 0.5),
      minY: -(state.wing?.span || 10) * 0.5,
      maxY: (state.wing?.span || 10) * 0.5,
      minZ: Math.min(-1.0, pz - wingC * 0.8),
      maxZ: pz + Math.max(wingC, propR) + 0.8,
    };
  }
  if (mode === 'tailsitter') {
    const L = state.fuselage?.length || 0.72;
    const nY = vtolCfg.nacelleY ?? 0.3;
    return {
      minX: -r,
      maxX: L + 0.15,
      minY: -Math.max((state.wing?.span || 1.25) * 0.5, nY + r),
      maxY: Math.max((state.wing?.span || 1.25) * 0.5, nY + r),
      minZ: -0.5,
      maxZ: Math.max(0.6, L * 0.85),
    };
  }
  if (mode === 'tritilt') {
    const nX = vtolCfg.nacelleX ?? 0.32;
    const nY = vtolCfg.nacelleY ?? 0.52;
    const rx = vtolCfg.rearRotorX ?? 1.04;
    const rRear = (vtolCfg.rearRotorDiameter || 0.38) * 0.5;
    return {
      minX: Math.min(0, nX - r),
      maxX: Math.max(state.fuselage?.length || 1.22, rx + rRear),
      minY: -(nY + r),
      maxY: nY + r,
      minZ: -0.3,
      maxZ: 0.65,
    };
  }
  if (mode === 'quadplane') {
    const boomY = vtolCfg.boomY ?? 0.46;
    const fx = vtolCfg.boomFrontX ?? 0.14;
    const rx = vtolCfg.boomRearX ?? 1.02;
    return {
      minX: Math.min(0, fx - r),
      maxX: Math.max(state.fuselage?.length || 1.38, rx + r),
      minY: -(boomY + r),
      maxY: boomY + r,
      minZ: -0.3,
      maxZ: 0.6,
    };
  }
  // stovl (F-35B)
  return {
    minX: 0,
    maxX: (vtolCfg.swivelNozzleX || 13.45) + 1.8,
    minY: -2.2,
    maxY: 2.2,
    minZ: -1.8,
    maxZ: 2.2,
  };
}
