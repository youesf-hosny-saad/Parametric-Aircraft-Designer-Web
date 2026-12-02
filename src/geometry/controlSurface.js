/**
 * Parametric control surface geometry and hinge kinematics.
 * Generates 3D wedge/airfoil-profiled control surface meshes in local hinge coordinates,
 * plus world hinge origin and hinge axis unit vector so animation rotates cleanly about the true hinge line.
 */

import { evalNaca4At } from './airfoil.js';
import { buildLoftedMeshData, clamp, DEG_TO_RAD, lerp } from './math.js';
import { evalHorizontalStation, evalVerticalStation } from './planform.js';

/**
 * Clamp a spanwise control-surface band [yPos, yPos + length] to fit within [0, maxSpan].
 * If yPos exceeds maxSpan (as in legacy preset values), places the surface cleanly near the outboard edge.
 * @param {number} yPos
 * @param {number} length
 * @param {number} maxSpan
 * @returns {{ sIn: number, sOut: number }}
 */
export function clampControlSpan(yPos, length, maxSpan) {
  const len = clamp(length, 0.2, maxSpan);
  if (yPos >= maxSpan - 0.1) {
    const sOut = maxSpan * 0.96;
    const sIn = Math.max(0.1, sOut - Math.min(len, maxSpan * 0.36));
    return { sIn, sOut };
  }
  const sIn = clamp(yPos, 0, maxSpan - 0.15);
  const sOut = clamp(sIn + len, sIn + 0.15, maxSpan);
  return { sIn, sOut };
}

/**
 * Build a horizontal control surface (flap, aileron, slat, elevator) for one side (+1 or -1).
 * Mesh vertices are expressed relative to hingeOrigin so rotating the Group around hingeAxis
 * deflects the surface cleanly about its true 3D hinge line.
 * @param {object} surfaceCfg - Wing or HT config
 * @param {object} cs - Control surface descriptor { length, depth, yPos, isLeadingEdge, symmetric }
 * @param {number} side - +1 (starboard) or -1 (port)
 * @returns {{ meshData: object, hingeOrigin: [number,number,number], hingeAxis: [number,number,number] } | null}
 */
export function buildHorizontalControlSurface(surfaceCfg, cs, side) {
  const halfSpan = Math.max(0.2, surfaceCfg.span * 0.5);
  const { sIn, sOut } = clampControlSpan(cs.yPos ?? 0, cs.length ?? 1.5, halfSpan);
  if (sOut - sIn < 0.08) return null;

  const numSpan = 6;
  const ringsWorld = [];
  const hingePts = [];

  for (let i = 0; i <= numSpan; i++) {
    const s = lerp(sIn, sOut, i / numSpan);
    const st = evalHorizontalStation(surfaceCfg, s);
    const depth = clamp(cs.depth || 0.5, 0.08, st.chord * 0.65);
    const twistRad = -st.twistDeg * DEG_TO_RAD;
    const cosT = Math.cos(twistRad);
    const sinT = Math.sin(twistRad);
    const pivotX = 0.25 * st.chord;

    const toWorld = (xLocal, zLocal) => {
      const dx = xLocal - pivotX;
      const xr = dx * cosT - zLocal * sinT + pivotX;
      const zr = dx * sinT + zLocal * cosT;
      return {
        x: st.xLE + xr,
        y: side * st.y,
        z: st.z + zr,
      };
    };

    const xcStart = cs.isLeadingEdge ? 0 : Math.max(0.25, 1 - depth / st.chord);
    const xcEnd = cs.isLeadingEdge ? Math.min(0.45, depth / st.chord) : 1;
    const xcHinge = cs.isLeadingEdge ? xcEnd : xcStart;

    const hSample = evalNaca4At(st.airfoil, xcHinge, st.chord, st.thickness * 1.04);
    hingePts.push(toWorld(xcHinge * st.chord, hSample.yc));

    // Build closed airfoil wedge ring from xcStart..xcEnd
    const samples = 8;
    const upper = [];
    const lower = [];
    for (let k = 0; k <= samples; k++) {
      const xc = lerp(xcStart, xcEnd, k / samples);
      const pt = evalNaca4At(st.airfoil, xc, st.chord, st.thickness * 1.05);
      // Slight +0.008 m Z-offset envelope avoids coplanar overlap with main skin
      upper.push(toWorld(pt.xU, pt.zU + 0.006));
      lower.push(toWorld(pt.xL, pt.zL - 0.006));
    }
    const ring = [...upper.slice().reverse(), ...lower.slice(1)];
    ringsWorld.push(ring);
  }

  const h0 = hingePts[0];
  const h1 = hingePts[hingePts.length - 1];
  const ax = h1.x - h0.x;
  const ay = h1.y - h0.y;
  const az = h1.z - h0.z;
  const len = Math.hypot(ax, ay, az) || 1;

  // Express rings relative to h0
  const localRings = ringsWorld.map((ring) =>
    ring.map((p) => ({ x: p.x - h0.x, y: p.y - h0.y, z: p.z - h0.z }))
  );

  // Flip axis sign on port side so positive deflection moves trailing edge down (+angle) consistently
  const axisSign = side > 0 ? 1 : -1;
  return {
    meshData: buildLoftedMeshData(localRings, {
      capStart: true,
      capEnd: true,
      flipWinding: side > 0,
    }),
    hingeOrigin: [h0.x, h0.y, h0.z],
    hingeAxis: [(axisSign * ax) / len, (axisSign * ay) / len, (axisSign * az) / len],
  };
}

/**
 * Build Rudder control surface(s) matching single, twin, or 4-tail vertical configuration.
 * @param {object} vt
 * @param {number} [centerAxisZ=0.25]
 * @returns {Array<{ meshData: object, hingeOrigin: [number,number,number], hingeAxis: [number,number,number] }>}
 */
export function buildRudderSurfaces(vt, centerAxisZ = 0.25) {
  const H = Math.max(0.2, vt.height);
  const rud = vt.rudder;
  const { sIn, sOut } = clampControlSpan(rud.zPos ?? 0, rud.length ?? 1.5, H);
  if (sOut - sIn < 0.08) return [];

  const buildFinRudder = (side, baseOffsetY) => {
    const numSpan = 6;
    const ringsWorld = [];
    const hingePts = [];
    const cantSign = side === 0 ? 1 : Math.sign(side);
    const cantRad = cantSign * (vt.dihedral || 0) * DEG_TO_RAD;
    const cosC = Math.cos(cantRad);
    const sinC = Math.sin(cantRad);

    for (let i = 0; i <= numSpan; i++) {
      const h = lerp(sIn, sOut, i / numSpan);
      const st = evalVerticalStation(vt, h);
      const depth = clamp(rud.depth || 0.5, 0.08, st.chord * 0.65);
      const xcStart = Math.max(0.25, 1 - depth / st.chord);
      const twistRad = st.twistDeg * DEG_TO_RAD;
      const cosT = Math.cos(twistRad);
      const sinT = Math.sin(twistRad);
      const pivotX = 0.25 * st.chord;

      const toWorld = (xLocal, yAirfoil) => {
        const dx = xLocal - pivotX;
        const xr = dx * cosT - yAirfoil * sinT + pivotX;
        const yr = dx * sinT + yAirfoil * cosT;
        return {
          x: st.xLE + xr,
          y: baseOffsetY + cantSign * st.yCant + yr * cosC,
          z: st.z - yr * sinC,
        };
      };

      hingePts.push(toWorld(xcStart * st.chord, 0));
      const samples = 7;
      const posSide = [];
      const negSide = [];
      for (let k = 0; k <= samples; k++) {
        const xc = lerp(xcStart, 1, k / samples);
        const pt = evalNaca4At(st.airfoil, xc, st.chord, st.thickness * 1.06);
        posSide.push(toWorld(pt.xU, pt.zU + 0.005));
        negSide.push(toWorld(pt.xL, pt.zL - 0.005));
      }
      ringsWorld.push([...posSide.slice().reverse(), ...negSide.slice(1)]);
    }
    return { ringsWorld, hingePts };
  };

  const finConfigs = [];
  if (vt.fourVerticalTails) {
    const base = buildFinRudder(0, 0);
    for (const angleDeg of [0, 90, 180, 270]) {
      const a = angleDeg * DEG_TO_RAD;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      const rotPt = (p) => ({
        x: p.x,
        y: p.y * cosA - (p.z - centerAxisZ) * sinA,
        z: centerAxisZ + p.y * sinA + (p.z - centerAxisZ) * cosA,
      });
      finConfigs.push({
        ringsWorld: base.ringsWorld.map((r) => r.map(rotPt)),
        hingePts: base.hingePts.map(rotPt),
      });
    }
  } else if (vt.twoVerticalTails) {
    const halfDist = 0.5 * Math.max(0, vt.distance || 0);
    finConfigs.push(buildFinRudder(1, halfDist));
    finConfigs.push(buildFinRudder(-1, -halfDist));
  } else {
    finConfigs.push(buildFinRudder(0, 0));
  }

  return finConfigs.map(({ ringsWorld, hingePts }) => {
    const h0 = hingePts[0];
    const h1 = hingePts[hingePts.length - 1];
    const ax = h1.x - h0.x;
    const ay = h1.y - h0.y;
    const az = h1.z - h0.z;
    const len = Math.hypot(ax, ay, az) || 1;
    const localRings = ringsWorld.map((ring) =>
      ring.map((p) => ({ x: p.x - h0.x, y: p.y - h0.y, z: p.z - h0.z }))
    );
    return {
      meshData: buildLoftedMeshData(localRings, { capStart: true, capEnd: true, flipWinding: false }),
      hingeOrigin: [h0.x, h0.y, h0.z],
      hingeAxis: [ax / len, ay / len, az / len],
    };
  });
}
