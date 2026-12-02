/**
 * 2D fuselage cross-section generator.
 * Produces ordered closed rings of PTS vertices in (Y, Z) plane [meters].
 * Clockwise starting from top (0, upperZ):
 *   top -> right -> bottom -> left -> back to top.
 */

import { clamp, lerp } from './math.js';

/**
 * Generate PTS points for a fuselage cross-section.
 * @param {object} sec - Section parameters { z, upperZ, lowerZ, rightY, leftY, shape, pts, baseWidth, topWidth }
 * @returns {{
 *   points: Array<{ y: number, z: number }>,
 *   topIndex: number,
 *   rightIndex: number,
 *   bottomIndex: number,
 *   leftIndex: number
 * }}
 */
export function generateSectionPoints(sec) {
  const pts = Math.max(6, Math.round(sec.pts || 24));
  const shape = sec.shape || 'Pentagon';
  const zRef = sec.z;
  const upperZ = Math.max(sec.upperZ, zRef + 1e-4);
  const lowerZ = Math.min(sec.lowerZ, zRef - 1e-4);
  const rightY = Math.max(1e-4, sec.rightY);
  const leftY = Math.min(-1e-4, sec.leftY);
  const totalWidth = rightY - leftY;
  const baseWidth = clamp(
    Number.isFinite(sec.baseWidth) ? sec.baseWidth : totalWidth * 0.45,
    0,
    totalWidth * 0.95
  );
  const topWidth = clamp(
    Number.isFinite(sec.topWidth) ? sec.topWidth : 0,
    0,
    totalWidth * 0.95
  );

  // Sample dense continuous profile (360 samples) keyed at exact extreme landmarks,
  // then pick PTS points cleanly including exact top, right, bottom, left landmarks.
  const q1 = Math.max(1, Math.round(pts / 4));
  const q2 = Math.max(2, Math.round(pts / 2));
  const q3 = Math.max(3, Math.round((3 * pts) / 4));

  const counts = [q1, q2 - q1, q3 - q2, pts - q3];
  const points = [];

  for (let seg = 0; seg < 4; seg++) {
    const nSeg = counts[seg];
    for (let k = 0; k < nSeg; k++) {
      const t = k / nSeg; // t in [0, 1)
      const pt = evalQuadrantPoint(shape, seg, t, {
        zRef,
        upperZ,
        lowerZ,
        rightY,
        leftY,
        baseWidth,
        topWidth,
      });
      points.push(pt);
    }
  }

  // Determine exact extreme indices for 2D editor markers
  let topIndex = 0;
  let bottomIndex = q2;
  let rightIndex = q1;
  let leftIndex = q3;
  for (let i = 0; i < points.length; i++) {
    if (points[i].z > points[topIndex].z) topIndex = i;
    if (points[i].z < points[bottomIndex].z) bottomIndex = i;
    if (points[i].y > points[rightIndex].y) rightIndex = i;
    if (points[i].y < points[leftIndex].y) leftIndex = i;
  }

  return { points, topIndex, rightIndex, bottomIndex, leftIndex };
}

function evalQuadrantPoint(shape, seg, t, p) {
  const { zRef, upperZ, lowerZ, rightY, leftY, baseWidth, topWidth } = p;
  const yCenter = 0.5 * (rightY + leftY);
  const halfBase = 0.5 * baseWidth;
  const halfTop = 0.5 * topWidth;
  const topR = clamp(yCenter + halfTop, leftY, rightY);
  const topL = clamp(yCenter - halfTop, leftY, rightY);
  const botR = clamp(yCenter + halfBase, leftY, rightY);
  const botL = clamp(yCenter - halfBase, leftY, rightY);

  if (shape === 'Rectangle') {
    // Upper-right: (0, upperZ) -> (rightY, upperZ) -> (rightY, zRef)
    // Lower-right: (rightY, zRef) -> (rightY, lowerZ) -> (0, lowerZ)
    if (seg === 0) {
      return t < 0.5
        ? { y: lerp(0, rightY, t * 2), z: upperZ }
        : { y: rightY, z: lerp(upperZ, zRef, (t - 0.5) * 2) };
    }
    if (seg === 1) {
      return t < 0.5
        ? { y: rightY, z: lerp(zRef, lowerZ, t * 2) }
        : { y: lerp(rightY, 0, (t - 0.5) * 2), z: lowerZ };
    }
    if (seg === 2) {
      return t < 0.5
        ? { y: lerp(0, leftY, t * 2), z: lowerZ }
        : { y: leftY, z: lerp(lowerZ, zRef, (t - 0.5) * 2) };
    }
    return t < 0.5
      ? { y: leftY, z: lerp(zRef, upperZ, t * 2) }
      : { y: lerp(leftY, 0, (t - 0.5) * 2), z: upperZ };
  }

  if (shape === 'Diamond') {
    if (seg === 0) return { y: lerp(0, rightY, t), z: lerp(upperZ, zRef, t) };
    if (seg === 1) return { y: lerp(rightY, 0, t), z: lerp(zRef, lowerZ, t) };
    if (seg === 2) return { y: lerp(0, leftY, t), z: lerp(lowerZ, zRef, t) };
    return { y: lerp(leftY, 0, t), z: lerp(zRef, upperZ, t) };
  }

  if (shape === 'Hexagon') {
    // Chamfered top and flat bottom
    const tFrac = halfTop > 1e-4 ? 0.25 : 0;
    const bFrac = halfBase > 1e-4 ? 0.35 : 0.35;
    const hr = Math.max(halfBase, 0.38 * rightY);
    const hl = Math.max(halfBase, 0.38 * Math.abs(leftY));
    if (seg === 0) {
      if (t < tFrac && halfTop > 1e-4) {
        return { y: lerp(0, topR, t / tFrac), z: upperZ };
      }
      const u = (t - tFrac) / (1 - tFrac);
      return { y: lerp(halfTop > 1e-4 ? topR : 0, rightY, u), z: lerp(upperZ, zRef, u) };
    }
    if (seg === 1) {
      if (t < 1 - bFrac) {
        const u = t / (1 - bFrac);
        return { y: lerp(rightY, yCenter + hr, u), z: lerp(zRef, lowerZ, u) };
      }
      const u = (t - (1 - bFrac)) / bFrac;
      return { y: lerp(yCenter + hr, 0, u), z: lowerZ };
    }
    if (seg === 2) {
      if (t < bFrac) {
        const u = t / bFrac;
        return { y: lerp(0, yCenter - hl, u), z: lowerZ };
      }
      const u = (t - bFrac) / (1 - bFrac);
      return { y: lerp(yCenter - hl, leftY, u), z: lerp(lowerZ, zRef, u) };
    }
    if (t < 1 - tFrac) {
      const u = t / (1 - tFrac);
      return { y: lerp(leftY, halfTop > 1e-4 ? topL : 0, u), z: lerp(zRef, upperZ, u) };
    }
    const u = (t - (1 - tFrac)) / Math.max(1e-6, tFrac);
    return { y: lerp(topL, 0, u), z: upperZ };
  }

  if (shape === 'Ellipse') {
    if (seg === 0) {
      const a = t * (Math.PI / 2);
      return { y: rightY * Math.sin(a), z: zRef + (upperZ - zRef) * Math.cos(a) };
    }
    if (seg === 1) {
      const a = t * (Math.PI / 2);
      return { y: rightY * Math.cos(a), z: zRef + (lowerZ - zRef) * Math.sin(a) };
    }
    if (seg === 2) {
      const a = t * (Math.PI / 2);
      return { y: leftY * Math.sin(a), z: zRef + (lowerZ - zRef) * Math.cos(a) };
    }
    const a = t * (Math.PI / 2);
    return { y: leftY * Math.cos(a), z: zRef + (upperZ - zRef) * Math.sin(a) };
  }

  // Default: 'Pentagon'
  // Upper half: elliptical arch (with optional flat topWidth) widest at zRef.
  // Lower half: straight chamfered walls tapering from widest at zRef to flat bottom baseWidth at lowerZ.
  const flatBotSplit = baseWidth > 1e-4 ? 0.55 : 1.0;
  if (seg === 0) {
    if (halfTop > 1e-4 && t < 0.25) {
      return { y: lerp(0, topR, t / 0.25), z: upperZ };
    }
    const u = halfTop > 1e-4 ? (t - 0.25) / 0.75 : t;
    const a = u * (Math.PI / 2);
    const yStart = halfTop > 1e-4 ? topR : 0;
    return {
      y: yStart + (rightY - yStart) * Math.sin(a),
      z: zRef + (upperZ - zRef) * Math.cos(a),
    };
  }
  if (seg === 1) {
    if (t < flatBotSplit) {
      const u = t / flatBotSplit;
      return {
        y: lerp(rightY, botR, u),
        z: lerp(zRef, lowerZ, u),
      };
    }
    const u = (t - flatBotSplit) / (1 - flatBotSplit);
    return {
      y: lerp(botR, 0, u),
      z: lowerZ,
    };
  }
  if (seg === 2) {
    const leftFlatSplit = 1 - flatBotSplit;
    if (t < leftFlatSplit) {
      const u = t / Math.max(1e-6, leftFlatSplit);
      return {
        y: lerp(0, botL, u),
        z: lowerZ,
      };
    }
    const u = (t - leftFlatSplit) / Math.max(1e-6, 1 - leftFlatSplit);
    return {
      y: lerp(botL, leftY, u),
      z: lerp(lowerZ, zRef, u),
    };
  }
  // seg === 3: Left -> Top
  if (halfTop > 1e-4 && t > 0.75) {
    return { y: lerp(topL, 0, (t - 0.75) / 0.25), z: upperZ };
  }
  const u = halfTop > 1e-4 ? t / 0.75 : t;
  const a = u * (Math.PI / 2);
  const yEnd = halfTop > 1e-4 ? topL : 0;
  return {
    y: yEnd + (leftY - yEnd) * Math.cos(a),
    z: zRef + (upperZ - zRef) * Math.sin(a),
  };
}
