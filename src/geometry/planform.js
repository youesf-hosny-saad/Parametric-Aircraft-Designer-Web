/**
 * Lifting surface planform math & 3D lofting for Main Wing, Horizontal Tail, and Vertical Tail.
 * Supports inboard/outboard break-span segments, NACA 4-digit airfoils, sweep, taper, dihedral,
 * incidence, washout, twin canted tails, and four-tail (cruciform) layout.
 */

import { generateNaca4Loop } from './airfoil.js';
import { buildLoftedMeshData, clamp, DEG_TO_RAD, lerp } from './math.js';

/**
 * Compute linear break chord: root + (tip - root) * (breakSpan / halfSpan).
 * @param {number} rootChord [m]
 * @param {number} taper - tip/root ratio
 * @param {number} halfSpan [m]
 * @param {number} breakSpan [m]
 * @returns {number} [m]
 */
export function computeBreakChord(rootChord, taper, halfSpan, breakSpan) {
  const tipChord = rootChord * taper;
  const f = clamp(breakSpan / Math.max(1e-6, halfSpan), 0, 1);
  return Number((rootChord + (tipChord - rootChord) * f).toFixed(4));
}

/**
 * Compute wing reference area S [m^2], span b [m], aspect ratio AR, and MAC [m]
 * by integrating the half-planform trapezoid(s) and doubling.
 * @param {object} wing
 * @returns {{ area: number, span: number, aspectRatio: number, mac: number }}
 */
export function computeWingPlanformMetrics(wing) {
  const b = Math.max(0.1, wing.span);
  const halfSpan = b * 0.5;
  if (!wing.breakEnabled || wing.breakSpan <= 0 || wing.breakSpan >= halfSpan) {
    const cr = Math.max(0.05, wing.rootChord);
    const ct = Math.max(0.01, cr * wing.taper);
    const area = (cr + ct) * halfSpan;
    const lam = ct / cr;
    const mac = (2 / 3) * cr * ((1 + lam + lam * lam) / (1 + lam));
    return {
      area,
      span: b,
      aspectRatio: (b * b) / Math.max(1e-4, area),
      mac,
    };
  }

  const s1 = clamp(wing.breakSpan, 0.01, halfSpan - 0.01);
  const s2 = halfSpan - s1;
  const c0 = Math.max(0.05, wing.rootChord);
  const cb = Math.max(0.02, wing.breakChord);
  const ct = Math.max(0.01, cb * wing.outboardTaper);
  const areaHalf = 0.5 * (c0 + cb) * s1 + 0.5 * (cb + ct) * s2;
  const area = 2 * areaHalf;
  const mac =
    (2 / Math.max(1e-4, area)) *
    ((s1 / 3) * (c0 * c0 + c0 * cb + cb * cb) + (s2 / 3) * (cb * cb + cb * ct + ct * ct));
  return {
    area,
    span: b,
    aspectRatio: (b * b) / Math.max(1e-4, area),
    mac,
  };
}

/**
 * Evaluate spanwise station geometry for a horizontal lifting surface (Wing or HT)
 * on the +Y (starboard) half-span, s in [0, halfSpan].
 * @param {object} cfg
 * @param {number} s - Spanwise distance from centerline [m]
 * @returns {{ xLE: number, y: number, z: number, chord: number, thickness: number, twistDeg: number, airfoil: string }}
 */
export function evalHorizontalStation(cfg, s) {
  const halfSpan = Math.max(0.05, cfg.span * 0.5);
  const ss = clamp(s, 0, halfSpan);
  const hasBreak = Boolean(cfg.breakEnabled && cfg.breakSpan > 0.01 && cfg.breakSpan < halfSpan - 0.01);
  const sBreak = hasBreak ? cfg.breakSpan : halfSpan;

  const sweepInRad = cfg.sweep * DEG_TO_RAD;
  const dihInRad = (cfg.dihedral || 0) * DEG_TO_RAD;
  const incIn = cfg.incidence || 0;
  const washIn = cfg.washout || 0;

  if (!hasBreak || ss <= sBreak) {
    const f = ss / Math.max(1e-6, sBreak);
    const endChord = hasBreak ? cfg.breakChord : cfg.rootChord * cfg.taper;
    const chord = lerp(cfg.rootChord, Math.max(0.02, endChord), f);
    const xLE = cfg.x + ss * Math.tan(sweepInRad);
    const z = cfg.z + ss * Math.tan(dihInRad);
    const tipThick = cfg.thickness * (endChord / Math.max(1e-6, cfg.rootChord));
    const thickness = lerp(cfg.thickness, Math.max(0.005, tipThick), f);
    const twistDeg = incIn + washIn * (ss / halfSpan);
    return {
      xLE,
      y: ss,
      z,
      chord,
      thickness,
      twistDeg,
      airfoil: cfg.airfoil || '2412',
    };
  }

  // Outboard panel
  const ds = ss - sBreak;
  const outSpan = Math.max(1e-4, halfSpan - sBreak);
  const fOut = ds / outSpan;

  const xBreakLE = cfg.x + sBreak * Math.tan(sweepInRad) + (cfg.xOffset || 0);
  const zBreak = cfg.z + sBreak * Math.tan(dihInRad) + (cfg.zOffset || 0);
  const cBreak = Math.max(0.02, cfg.breakChord);
  const cTip = Math.max(0.01, cBreak * cfg.outboardTaper);

  const sweepOutRad = (cfg.outboardSweep ?? cfg.sweep) * DEG_TO_RAD;
  const dihOutRad = (cfg.outboardDihedral ?? 0) * DEG_TO_RAD;
  const xLE = xBreakLE + ds * Math.tan(sweepOutRad);
  const z = zBreak + ds * Math.tan(dihOutRad);
  const chord = lerp(cBreak, cTip, fOut);

  const tBreak = Math.max(0.005, cfg.outboardThickness ?? cfg.thickness * (cBreak / Math.max(1e-6, cfg.rootChord)));
  const tTip = Math.max(0.004, tBreak * cfg.outboardTaper);
  const thickness = lerp(tBreak, tTip, fOut);

  const twistBreak = incIn + washIn * (sBreak / halfSpan) + (cfg.outboardIncidence || 0);
  const twistDeg = twistBreak + (cfg.outboardWashout || 0) * fOut;

  return {
    xLE,
    y: ss,
    z,
    chord,
    thickness,
    twistDeg,
    airfoil: cfg.outboardAirfoil || cfg.airfoil || '2412',
  };
}

/**
 * Evaluate spanwise station geometry for a Vertical Tail along local height h in [0, height].
 * Returns local planar coordinates (xLE, spanPos=h, lateralOffset, chord, thickness, twistDeg, airfoil).
 * @param {object} vt
 * @param {number} h - Height along tail span [m]
 */
export function evalVerticalStation(vt, h) {
  const H = Math.max(0.05, vt.height);
  const hh = clamp(h, 0, H);
  const hasBreak = Boolean(vt.breakEnabled && vt.breakHeight > 0.01 && vt.breakHeight < H - 0.01);
  const hBreak = hasBreak ? vt.breakHeight : H;
  const sweepInRad = vt.sweep * DEG_TO_RAD;
  const dihInRad = (vt.dihedral || 0) * DEG_TO_RAD; // outward cant angle for twin tails

  if (!hasBreak || hh <= hBreak) {
    const f = hh / Math.max(1e-6, hBreak);
    const endChord = hasBreak ? vt.breakChord : vt.chord * vt.taper;
    const chord = lerp(vt.chord, Math.max(0.02, endChord), f);
    const xLE = vt.x + hh * Math.tan(sweepInRad);
    const yCant = hh * Math.sin(dihInRad);
    const zPos = vt.z + hh * Math.cos(dihInRad);
    const tipThick = vt.thickness * (endChord / Math.max(1e-6, vt.chord));
    const thickness = lerp(vt.thickness, Math.max(0.005, tipThick), f);
    const twistDeg = (vt.incidence || 0) + (vt.washout || 0) * (hh / H);
    return {
      xLE,
      yCant,
      z: zPos,
      h: hh,
      chord,
      thickness,
      twistDeg,
      airfoil: vt.airfoil || '0012',
    };
  }

  const dh = hh - hBreak;
  const outH = Math.max(1e-4, H - hBreak);
  const fOut = dh / outH;
  const xBreakLE = vt.x + hBreak * Math.tan(sweepInRad) + (vt.xOffset || 0);
  const yBreak = hBreak * Math.sin(dihInRad) + (vt.yOffset || 0);
  const zBreak = vt.z + hBreak * Math.cos(dihInRad);
  const cBreak = Math.max(0.02, vt.breakChord);
  const cTip = Math.max(0.01, cBreak * vt.outboardTaper);

  const sweepOutRad = (vt.outboardSweep ?? vt.sweep) * DEG_TO_RAD;
  const dihOutRad = (vt.outboardDihedral ?? vt.dihedral ?? 0) * DEG_TO_RAD;

  const xLE = xBreakLE + dh * Math.tan(sweepOutRad);
  const yCant = yBreak + dh * Math.sin(dihOutRad);
  const zPos = zBreak + dh * Math.cos(dihOutRad);
  const chord = lerp(cBreak, cTip, fOut);

  const tBreak = Math.max(0.005, vt.outboardThickness ?? vt.thickness * (cBreak / Math.max(1e-6, vt.chord)));
  const tTip = Math.max(0.004, tBreak * vt.outboardTaper);
  const thickness = lerp(tBreak, tTip, fOut);
  const twistDeg = (vt.incidence || 0) + (vt.outboardIncidence || 0) + (vt.outboardWashout || 0) * fOut;

  return {
    xLE,
    yCant,
    z: zPos,
    h: hh,
    chord,
    thickness,
    twistDeg,
    airfoil: vt.outboardAirfoil || vt.airfoil || '0012',
  };
}

/**
 * Sample 3D ring points for a horizontal surface at spanwise station s (side = +1 or -1).
 * @param {object} cfg
 * @param {number} s
 * @param {number} side - +1 (right/starboard) or -1 (left/port)
 * @param {number} [halfSamples=20]
 * @returns {Array<{x:number, y:number, z:number}>}
 */
export function sampleHorizontalAirfoilRing(cfg, s, side = 1, halfSamples = 20) {
  const st = evalHorizontalStation(cfg, s);
  const loop = generateNaca4Loop(st.airfoil, st.chord, st.thickness, halfSamples);
  const twistRad = -st.twistDeg * DEG_TO_RAD; // positive incidence pitches nose up (+Z at LE)
  const cosT = Math.cos(twistRad);
  const sinT = Math.sin(twistRad);
  const pivotX = 0.25 * st.chord;

  return loop.map((pt) => {
    const dx = pt.x - pivotX;
    const dz = pt.z;
    const xr = dx * cosT - dz * sinT + pivotX;
    const zr = dx * sinT + dz * cosT;
    return {
      x: st.xLE + xr,
      y: side * st.y,
      z: st.z + zr,
    };
  });
}

/**
 * Build starboard (+Y) and port (-Y) lofted mesh data for a horizontal lifting surface (Wing or HT).
 * @param {object} cfg
 * @returns {{ starboard: object, port: object, bounds: { minY: number, maxY: number, minZ: number, maxZ: number } }}
 */
export function buildHorizontalSurfaceMeshes(cfg) {
  const halfSpan = Math.max(0.05, cfg.span * 0.5);
  const hasBreak = Boolean(cfg.breakEnabled && cfg.breakSpan > 0.01 && cfg.breakSpan < halfSpan - 0.01);

  const stations = [];
  const nIn = hasBreak ? 10 : 16;
  const sMaxIn = hasBreak ? cfg.breakSpan : halfSpan;
  for (let i = 0; i <= nIn; i++) {
    stations.push((sMaxIn * i) / nIn);
  }
  if (hasBreak) {
    const nOut = 10;
    for (let i = 1; i <= nOut; i++) {
      stations.push(cfg.breakSpan + ((halfSpan - cfg.breakSpan) * i) / nOut);
    }
  }

  const starboardRings = stations.map((s) => sampleHorizontalAirfoilRing(cfg, s, 1, 20));
  const portRings = stations.map((s) => sampleHorizontalAirfoilRing(cfg, s, -1, 20));

  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const ring of [...starboardRings, ...portRings]) {
    for (const p of ring) {
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
  }

  return {
    starboard: buildLoftedMeshData(starboardRings, {
      capStart: true,
      capEnd: true,
      flipWinding: true,
    }),
    port: buildLoftedMeshData(portRings, {
      capStart: true,
      capEnd: true,
      flipWinding: false,
    }),
    bounds: { minY, maxY, minZ, maxZ },
  };
}

/**
 * Sample 3D ring points for a single vertical tail fin at height h along span.
 * @param {object} vt
 * @param {number} h
 * @param {number} side - +1 (+Y starboard fin, leans +Y) or -1 (-Y port fin, leans -Y), or 0 (centerline)
 * @param {number} baseOffsetY - Root lateral offset [m]
 * @param {number} [halfSamples=18]
 * @returns {Array<{x:number, y:number, z:number}>}
 */
export function sampleVerticalAirfoilRing(vt, h, side = 1, baseOffsetY = 0, halfSamples = 18) {
  const st = evalVerticalStation(vt, h);
  const loop = generateNaca4Loop(st.airfoil, st.chord, st.thickness, halfSamples);
  const twistRad = st.twistDeg * DEG_TO_RAD;
  const cosT = Math.cos(twistRad);
  const sinT = Math.sin(twistRad);
  const pivotX = 0.25 * st.chord;
  const cantSign = side === 0 ? 1 : Math.sign(side);

  // Airfoil thickness lies laterally along Y (or normal to canted fin plane)
  const cantRad = cantSign * (vt.dihedral || 0) * DEG_TO_RAD;
  const cosC = Math.cos(cantRad);
  const sinC = Math.sin(cantRad);

  return loop.map((pt) => {
    const dx = pt.x - pivotX;
    const dyLocal = pt.z; // airfoil half-thickness in lateral direction
    const xr = dx * cosT - dyLocal * sinT + pivotX;
    const yr = dx * sinT + dyLocal * cosT;
    return {
      x: st.xLE + xr,
      y: baseOffsetY + cantSign * st.yCant + yr * cosC,
      z: st.z - yr * sinC,
    };
  });
}

/**
 * Build all Vertical Tail fin meshes according to single, twin, or four-tail mode.
 * @param {object} vt
 * @param {number} [centerAxisZ=0.25] - Fuselage axis Z for 90-degree cruciform rotation
 * @returns {{ parts: Array<object>, bounds: { minY: number, maxY: number, minZ: number, maxZ: number } }}
 */
export function buildVerticalTailMeshes(vt, centerAxisZ = 0.25) {
  const H = Math.max(0.05, vt.height);
  const hasBreak = Boolean(vt.breakEnabled && vt.breakHeight > 0.01 && vt.breakHeight < H - 0.01);
  const hs = [];
  const nIn = hasBreak ? 8 : 12;
  const hMaxIn = hasBreak ? vt.breakHeight : H;
  for (let i = 0; i <= nIn; i++) hs.push((hMaxIn * i) / nIn);
  if (hasBreak) {
    for (let i = 1; i <= 8; i++) {
      hs.push(vt.breakHeight + ((H - vt.breakHeight) * i) / 8);
    }
  }

  const fins = [];
  if (vt.fourVerticalTails) {
    // 4 fins at 0, 90, 180, 270 deg around fuselage axis (y=0, z=centerAxisZ)
    const baseRings = hs.map((h) => sampleVerticalAirfoilRing(vt, h, 0, 0, 18));
    for (const angleDeg of [0, 90, 180, 270]) {
      const a = angleDeg * DEG_TO_RAD;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      const rotRings = baseRings.map((ring) =>
        ring.map((p) => {
          const dy = p.y;
          const dz = p.z - centerAxisZ;
          return {
            x: p.x,
            y: dy * cosA - dz * sinA,
            z: centerAxisZ + dy * sinA + dz * cosA,
          };
        })
      );
      fins.push(rotRings);
    }
  } else if (vt.twoVerticalTails) {
    const halfDist = 0.5 * Math.max(0, vt.distance || 0);
    fins.push(hs.map((h) => sampleVerticalAirfoilRing(vt, h, 1, halfDist, 18)));
    fins.push(hs.map((h) => sampleVerticalAirfoilRing(vt, h, -1, -halfDist, 18)));
  } else {
    fins.push(hs.map((h) => sampleVerticalAirfoilRing(vt, h, 0, 0, 18)));
  }

  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  const parts = fins.map((rings) => {
    for (const ring of rings) {
      for (const p of ring) {
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
        if (p.z < minZ) minZ = p.z;
        if (p.z > maxZ) maxZ = p.z;
      }
    }
    return buildLoftedMeshData(rings, { capStart: true, capEnd: true, flipWinding: false });
  });

  return { parts, bounds: { minY, maxY, minZ, maxZ } };
}
