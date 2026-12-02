/**
 * Preliminary aerodynamic & propulsion flight-performance calculations.
 * Equations (SI units: m, kg, N, W, m/s):
 *   CL = 2 * W / (rho * V^2 * S)
 *   CD = CD0 + K * CL^2,  K = 1 / (pi * e * AR)
 *   Jet thrust lapse: T = T0 * (rho / rho0)^m  (m = 0.70 turbojet, 0.85 turbofan)
 *   Prop power lapse (Gagg-Farrar): P = P0 * (1.132 * (rho / rho0) - 0.132)
 *   ROC = (T_avail - T_req) * V / W
 */

import { computeWingPlanformMetrics } from '../geometry/planform.js';
import { computeIsa, ISA_G0 } from './isa.js';

/**
 * Available thrust [N] at density ratio sigma and airspeed V [m/s].
 * @param {any} perf
 * @param {number} sigma - rho / rho0
 * @param {number} V - True airspeed [m/s]
 * @returns {number} [N]
 */
export function computeThrustAvailable(perf, sigma, V) {
  if (perf.engineType === 'glider') {
    return 0;
  }
  if (perf.engineType === 'piston-prop') {
    const lapse = Math.max(0, 1.132 * sigma - 0.132);
    const etaP = 0.8;
    const pAvail = Math.max(0, perf.seaLevelPowerW * lapse);
    // Static thrust cap near V->0 to avoid singularity
    return Math.min(pAvail * 0.12, (etaP * pAvail) / Math.max(12, V));
  }
  const m = perf.engineType === 'turbojet' ? 0.7 : 0.85;
  return Math.max(0, perf.seaLevelThrustN * Math.pow(Math.max(0, sigma), m));
}

/**
 * Resolve lifting reference metrics (fixed wing or VTOL rotor disk equivalent).
 * @param {any} state
 */
export function resolveAeroReference(state) {
  if (!state.wing?.on && state.rotor?.on) {
    const d = Math.max(1, Number(state.rotor.mainRotorDiameter) || 3.4);
    const diskArea = Math.PI * (0.5 * d) * (0.5 * d);
    const area = Math.max(1.2, diskArea * 0.24);
    return {
      area,
      aspectRatio: 6.0,
      span: d,
      mac: d * 0.25,
      isRotorcraft: true,
      diskArea,
      vtolMode: null,
    };
  }
  const wingRes = computeWingPlanformMetrics(state.wing);
  return {
    ...wingRes,
    isRotorcraft: false,
    vtolMode: state.vtol?.on ? state.vtol.mode || 'tiltrotor' : null,
  };
}

/**
 * Compute induced drag factor K = 1 / (pi * e * AR).
 * @param {number} e - Oswald efficiency
 * @param {number} ar - Aspect ratio
 * @returns {number}
 */
export function computeK(e, ar) {
  return 1 / (Math.PI * Math.max(0.2, e) * Math.max(0.5, ar));
}

/**
 * Compute stall speed Vs [m/s].
 * Vs = sqrt(2 * W / (rho * S * CL_max))
 * @param {number} weightN
 * @param {number} rho
 * @param {number} areaS
 * @param {number} clMax
 * @returns {number} [m/s]
 */
export function computeStallSpeed(weightN, rho, areaS, clMax) {
  return Math.sqrt((2 * weightN) / Math.max(1e-4, rho * areaS * clMax));
}

/**
 * Run complete performance sweep at selected altitude + altitude envelope up to 20 km.
 * @param {any} state - Full app state
 */
export function analyzeFlightPerformance(state) {
  const perf = state.performance;
  const wingMetrics = resolveAeroReference(state);
  const S = Math.max(0.15, wingMetrics.area);
  const AR = Math.max(1, wingMetrics.aspectRatio);
  const K = computeK(perf.oswaldE, AR);
  const W = Math.max(1, perf.mtowKg) * ISA_G0;

  const atm = computeIsa(perf.altitudeM, perf.isaTempOffsetC);
  const vsClean = wingMetrics.isRotorcraft ? 0 : computeStallSpeed(W, atm.rho, S, perf.clMaxClean);
  const vsTakeoff = wingMetrics.isRotorcraft ? 0 : computeStallSpeed(W, atm.rho, S, perf.clMaxTakeoff);
  const vsLanding = wingMetrics.isRotorcraft ? 0 : computeStallSpeed(W, atm.rho, S, perf.clMaxLanding);

  // Speed sweep at design altitude
  const isGlider = perf.engineType === 'glider';
  const vStart = wingMetrics.isRotorcraft ? 12 : Math.max(6, vsClean * 0.85);
  const vEnd = wingMetrics.isRotorcraft
    ? 110
    : isGlider || perf.engineType === 'piston-prop'
    ? Math.max(vStart + 30, W < 200 ? 55 : 140)
    : Math.max(vStart + 120, 420);
  const nPts = 80;

  const speeds = [];
  const thrustReq = [];
  const thrustAvail = [];
  const powerReq = [];
  const powerAvail = [];
  const rocCurve = [];

  for (let i = 0; i <= nPts; i++) {
    const V = vStart + ((vEnd - vStart) * i) / nPts;
    const q = 0.5 * atm.rho * V * V;
    const cl = W / Math.max(1e-4, q * S);
    const cd = perf.cd0 + K * cl * cl;
    const tr = q * S * cd;
    const ta = computeThrustAvailable(perf, atm.sigma, V);
    const roc = ((ta - tr) * V) / W;

    speeds.push(V);
    thrustReq.push(tr);
    thrustAvail.push(ta);
    powerReq.push(tr * V);
    powerAvail.push(ta * V);
    rocCurve.push(roc);
  }

  const maxSpeedAtAlt = isGlider
    ? findBestGlideSpeed(W, S, perf, K, atm, vsClean)
    : findMaxSpeedAtAltitude(W, S, perf, K, atm, wingMetrics.isRotorcraft);
  const maxRocAtAlt = Math.max(...rocCurve);

  // Altitude sweep 0..20,000 m
  const altitudes = [];
  const rocMaxVsAlt = [];
  const vMaxVsAlt = [];
  const vMinVsAlt = [];
  const vStallVsAlt = [];

  for (let h = 0; h <= 20000; h += 500) {
    const aH = computeIsa(h, perf.isaTempOffsetC);
    const vsH = wingMetrics.isRotorcraft ? 0 : computeStallSpeed(W, aH.rho, S, perf.clMaxClean);
    const { vMin, vMax, rocMax } = evaluateAltitudeSlice(W, S, perf, K, aH, vsH, wingMetrics.isRotorcraft);
    altitudes.push(h);
    rocMaxVsAlt.push(rocMax);
    vMaxVsAlt.push(vMax);
    vMinVsAlt.push(vMin);
    vStallVsAlt.push(vsH);
  }

  // Interpolate ceilings from rocMaxVsAlt
  const serviceCeiling = isGlider ? 0 : findAltitudeCrossing(altitudes, rocMaxVsAlt, 0.5);
  const absoluteCeiling = isGlider ? 0 : findAltitudeCrossing(altitudes, rocMaxVsAlt, 0.0);

  return {
    wingMetrics,
    weightN: W,
    atmosphere: atm,
    vsClean,
    vsTakeoff,
    vsLanding,
    maxSpeedAtAlt,
    maxRocAtAlt,
    serviceCeiling,
    absoluteCeiling,
    speedSweep: {
      speeds,
      thrustReq,
      thrustAvail,
      powerReq,
      powerAvail,
      rocCurve,
    },
    altitudeSweep: {
      altitudes,
      rocMaxVsAlt,
      vMaxVsAlt,
      vMinVsAlt,
      vStallVsAlt,
    },
  };
}

function findBestGlideSpeed(W, S, perf, K, atm, vsClean) {
  const clBest = Math.sqrt(Math.max(1e-4, perf.cd0 / Math.max(1e-5, K)));
  const vBg = Math.sqrt((2 * W) / Math.max(1e-4, atm.rho * S * clBest));
  return Math.max(vsClean * 1.15, vBg);
}

function evaluateAltitudeSlice(W, S, perf, K, atm, vsH, isRotorcraft = false) {
  let rocMax = -Infinity;
  let vMin = null;
  let vMax = null;
  const vSweepMin = isRotorcraft ? 10 : Math.max(6, vsH * 0.9);
  const vSweepMax = isRotorcraft || perf.engineType === 'piston-prop' ? 180 : 550;
  const steps = 140;

  let prevV = null;
  let prevDiff = null;
  for (let i = 0; i <= steps; i++) {
    const V = vSweepMin + ((vSweepMax - vSweepMin) * i) / steps;
    const q = 0.5 * atm.rho * V * V;
    const cl = W / Math.max(1e-4, q * S);
    const cd = perf.cd0 + K * cl * cl;
    const tr = q * S * cd;
    const ta = computeThrustAvailable(perf, atm.sigma, V);
    const diff = ta - tr;
    const roc = (diff * V) / W;

    if (roc > rocMax) rocMax = roc;
    if (V >= vsH && diff >= 0) {
      if (vMin === null) {
        if (prevV !== null && prevDiff !== null && prevDiff < 0 && prevV >= vsH) {
          const frac = -prevDiff / Math.max(1e-9, diff - prevDiff);
          vMin = prevV + frac * (V - prevV);
        } else {
          vMin = V;
        }
      }
      vMax = V;
    } else if (vMax !== null && prevV !== null && prevDiff !== null && prevDiff >= 0 && diff < 0) {
      const frac = prevDiff / Math.max(1e-9, prevDiff - diff);
      vMax = prevV + frac * (V - prevV);
    }
    prevV = V;
    prevDiff = diff;
  }

  return {
    vMin,
    vMax,
    rocMax,
  };
}

function findMaxSpeedAtAltitude(W, S, perf, K, atm, isRotorcraft = false) {
  const vs = isRotorcraft ? 10 : computeStallSpeed(W, atm.rho, S, perf.clMaxClean);
  const res = evaluateAltitudeSlice(W, S, perf, K, atm, vs, isRotorcraft);
  return res.vMax ?? vs;
}

function findAltitudeCrossing(alts, rocs, targetRoc) {
  if (rocs[0] <= targetRoc) return 0;
  for (let i = 1; i < alts.length; i++) {
    if (rocs[i] <= targetRoc) {
      const f = (rocs[i - 1] - targetRoc) / Math.max(1e-6, rocs[i - 1] - rocs[i]);
      return alts[i - 1] + f * (alts[i] - alts[i - 1]);
    }
  }
  return alts[alts.length - 1];
}
