/**
 * Pure mathematical and 3D lofting utilities.
 * Units: meters and radians/degrees as noted.
 */

export const DEG_TO_RAD = Math.PI / 180;
export const RAD_TO_DEG = 180 / Math.PI;

/**
 * Clamp value v to [min, max].
 * @param {number} v
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
export function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

/**
 * Linear interpolation between a and b at t in [0, 1].
 * @param {number} a
 * @param {number} b
 * @param {number} t
 * @returns {number}
 */
export function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Smooth cosine / Hermite blend s(t) = 3t^2 - 2t^3.
 * @param {number} t
 * @returns {number}
 */
export function smoothstep01(t) {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

/**
 * Compute Fritsch-Carlson monotone piecewise cubic Hermite (PCHIP) slopes.
 * Formula: weighted harmonic mean of adjacent secants where signs agree, else 0.
 * @param {number[]} xs - Strictly increasing sample coordinates [m]
 * @param {number[]} ys - Sample values
 * @returns {number[]} Derivatives dy/dx at each node
 */
export function computePchipSlopes(xs, ys) {
  const n = xs.length;
  const d = new Array(n).fill(0);
  if (n < 2) return d;

  const h = new Array(n - 1);
  const delta = new Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    h[i] = Math.max(1e-9, xs[i + 1] - xs[i]);
    delta[i] = (ys[i + 1] - ys[i]) / h[i];
  }

  if (n === 2) {
    d[0] = delta[0];
    d[1] = delta[0];
    return d;
  }

  for (let i = 1; i < n - 1; i++) {
    if (delta[i - 1] * delta[i] > 0) {
      const w1 = 2 * h[i] + h[i - 1];
      const w2 = h[i] + 2 * h[i - 1];
      d[i] = (w1 + w2) / (w1 / delta[i - 1] + w2 / delta[i]);
    } else {
      d[i] = 0;
    }
  }

  // Endpoint slopes with non-overshoot clamping
  d[0] = endpointSlope(h[0], h[1], delta[0], delta[1]);
  d[n - 1] = endpointSlope(h[n - 2], h[n - 3], delta[n - 2], delta[n - 3]);
  return d;
}

function endpointSlope(h0, h1, d0, d1) {
  let d = ((2 * h0 + h1) * d0 - h0 * d1) / (h0 + h1);
  if (Math.sign(d) !== Math.sign(d0)) {
    d = 0;
  } else if (Math.sign(d0) !== Math.sign(d1) && Math.abs(d) > Math.abs(3 * d0)) {
    d = 3 * d0;
  }
  return d;
}

/**
 * Evaluate a PCHIP interpolant at query coordinate x.
 * @param {number[]} xs - Strictly increasing nodes
 * @param {number[]} ys - Node values
 * @param {number[]} slopes - Precomputed slopes from computePchipSlopes
 * @param {number} x - Query coordinate
 * @returns {number}
 */
export function evaluatePchip(xs, ys, slopes, x) {
  const n = xs.length;
  if (n === 0) return 0;
  if (n === 1 || x <= xs[0]) return ys[0];
  if (x >= xs[n - 1]) return ys[n - 1];

  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] <= x) lo = mid;
    else hi = mid;
  }

  const h = Math.max(1e-9, xs[lo + 1] - xs[lo]);
  const t = (x - xs[lo]) / h;
  const t2 = t * t;
  const t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;
  return h00 * ys[lo] + h10 * h * slopes[lo] + h01 * ys[lo + 1] + h11 * h * slopes[lo + 1];
}

/**
 * Build indexed triangle buffers (positions, indices, uvs) from ordered closed rings.
 * Each ring has M points [ {x, y, z} ] wound consistently.
 * @param {Array<Array<{x:number, y:number, z:number}>>} rings
 * @param {object} [options]
 * @param {boolean} [options.capStart=false]
 * @param {boolean} [options.capEnd=false]
 * @param {boolean} [options.flipWinding=false]
 * @returns {{ positions: Float32Array, indices: Uint32Array, uvs: Float32Array }}
 */
export function buildLoftedMeshData(rings, options = {}) {
  const { capStart = false, capEnd = false, flipWinding = false } = options;
  const numRings = rings.length;
  if (numRings < 2 || rings[0].length < 3) {
    return {
      positions: new Float32Array(0),
      indices: new Uint32Array(0),
      uvs: new Float32Array(0),
    };
  }

  const ringLen = rings[0].length;
  // Duplicate seam vertex (ringLen + 1) for clean UV/normal seam wrapping
  const cols = ringLen + 1;
  const posList = [];
  const uvList = [];
  const idxList = [];

  for (let i = 0; i < numRings; i++) {
    const u = i / (numRings - 1);
    const ring = rings[i];
    for (let j = 0; j < cols; j++) {
      const p = ring[j % ringLen];
      posList.push(p.x, p.y, p.z);
      uvList.push(u, j / ringLen);
    }
  }

  for (let i = 0; i < numRings - 1; i++) {
    const r0 = i * cols;
    const r1 = (i + 1) * cols;
    for (let j = 0; j < ringLen; j++) {
      const a = r0 + j;
      const b = r1 + j;
      const c = r1 + j + 1;
      const d = r0 + j + 1;
      if (!flipWinding) {
        idxList.push(a, b, c, a, c, d);
      } else {
        idxList.push(a, c, b, a, d, c);
      }
    }
  }

  if (capStart) {
    addFlatCap(rings[0], posList, uvList, idxList, !flipWinding);
  }
  if (capEnd) {
    addFlatCap(rings[numRings - 1], posList, uvList, idxList, flipWinding);
  }

  return {
    positions: new Float32Array(posList),
    indices: new Uint32Array(idxList),
    uvs: new Float32Array(uvList),
  };
}

function addFlatCap(ring, posList, uvList, idxList, reverse) {
  const n = ring.length;
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (let i = 0; i < n; i++) {
    cx += ring[i].x;
    cy += ring[i].y;
    cz += ring[i].z;
  }
  cx /= n;
  cy /= n;
  cz /= n;

  const centerIdx = posList.length / 3;
  posList.push(cx, cy, cz);
  uvList.push(0.5, 0.5);

  const startIdx = posList.length / 3;
  for (let i = 0; i <= n; i++) {
    const p = ring[i % n];
    posList.push(p.x, p.y, p.z);
    uvList.push(0.5, i / n);
  }

  for (let i = 0; i < n; i++) {
    const v1 = startIdx + i;
    const v2 = startIdx + i + 1;
    if (!reverse) {
      idxList.push(centerIdx, v1, v2);
    } else {
      idxList.push(centerIdx, v2, v1);
    }
  }
}
