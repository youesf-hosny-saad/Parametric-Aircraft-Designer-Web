/**
 * Take-off and landing distance calculations via numerical time/velocity integration.
 * Take-off: ground roll integrating dV/dt = (g/W)[T - D - mu(W - L)] to V_LOF = 1.1*Vs,
 *           then rotation (3 s), transition arc, and climb to 15 m obstacle.
 * Landing: approach from 15 m at 1.3*Vs, flare, and braking ground roll.
 */

import { computeK, computeStallSpeed, computeThrustAvailable, resolveAeroReference } from './aero.js';
import { computeIsa, ISA_G0 } from './isa.js';

/**
 * Compute take-off and landing field distances at sea level (or configured ISA offset).
 * @param {any} state
 * @returns {{
 *   takeoffGroundRoll: number,
 *   takeoffAirborne: number,
 *   takeoffTotal15m: number,
 *   landingApproach: number,
 *   landingGroundRoll: number,
 *   landingTotal15m: number,
 *   vLof: number,
 *   vApproach: number
 * }}
 */
export function computeTakeoffAndLanding(state) {
  const perf = state.performance;
  const wingMetrics = resolveAeroReference(state);
  const vtolMode = wingMetrics.vtolMode;
  if (wingMetrics.isRotorcraft || (vtolMode && vtolMode !== 'stovl')) {
    return {
      takeoffGroundRoll: 0,
      takeoffAirborne: 0,
      takeoffTotal15m: 0,
      landingApproach: 0,
      landingGroundRoll: 0,
      landingTotal15m: 0,
      vLof: 0,
      vApproach: 0,
    };
  }
  if (vtolMode === 'stovl') {
    return {
      takeoffGroundRoll: 115,
      takeoffAirborne: 45,
      takeoffTotal15m: 160,
      landingApproach: 0,
      landingGroundRoll: 0,
      landingTotal15m: 0,
      vLof: 44,
      vApproach: 0,
    };
  }

  const S = Math.max(0.15, wingMetrics.area);
  const AR = Math.max(1, wingMetrics.aspectRatio);
  const K = computeK(perf.oswaldE, AR);
  const W = Math.max(1, perf.mtowKg) * ISA_G0;

  // Use sea level (or runway elevation = 0 m with ISA offset) for field performance
  const atm = computeIsa(0, perf.isaTempOffsetC);
  const vsTO = computeStallSpeed(W, atm.rho, S, perf.clMaxTakeoff);
  const vsLD = computeStallSpeed(W, atm.rho, S, perf.clMaxLanding);
  const vLof = 1.1 * vsTO;
  const vApp = 1.3 * vsLD;
  const mu = Math.max(0.005, perf.runwayFriction);

  const dt = 0.05;
  let sGround = 0;
  let takeoffAirborne = 0;

  if (perf.engineType !== 'glider') {
    // 1. Take-off ground roll integration
    let V = 0;
    const clGround = 0.35; // typical ground roll lift coefficient
    for (let step = 0; step < 3000 && V < vLof; step++) {
      const q = 0.5 * atm.rho * V * V;
      const L = Math.min(W, q * S * clGround);
      const cd = perf.cd0 + 0.015 + K * clGround * clGround; // +0.015 gear/flap drag increment
      const D = q * S * cd;
      const T = computeThrustAvailable(perf, atm.sigma, V);
      const accel = (ISA_G0 / W) * (T - D - mu * Math.max(0, W - L));
      if (accel <= 0.02 && step > 20) {
        // Insufficient thrust to reach V_LOF
        sGround = 9999;
        break;
      }
      const nextV = V + Math.max(0.02, accel) * dt;
      sGround += 0.5 * (V + nextV) * dt;
      V = nextV;
    }

    // Rotation (2.5 s) + transition + climb to 15 m obstacle
    const sRot = vLof * 2.5;
    const clClimb = perf.clMaxTakeoff / 1.21;
    const qClimb = 0.5 * atm.rho * vLof * vLof;
    const cdClimb = perf.cd0 + 0.015 + K * clClimb * clClimb;
    const dClimb = qClimb * S * cdClimb;
    const tClimb = computeThrustAvailable(perf, atm.sigma, vLof);
    const sinGamma = Math.max(0.03, Math.min(0.45, (tClimb - dClimb) / W));
    const rTrans = (vLof * vLof) / (0.15 * ISA_G0);
    const hTrans = rTrans * (1 - Math.cos(Math.asin(sinGamma)));
    const sTrans = rTrans * sinGamma;
    const hRem = Math.max(0, 15 - hTrans);
    const sClimb = hRem / Math.tan(Math.asin(sinGamma));
    takeoffAirborne = sRot + sTrans + sClimb;
  }

  // 2. Landing approach + flare + braking roll
  const gammaApp = 3.0 * (Math.PI / 180);
  const hFlare = 4.0;
  const sApp = Math.max(0, 15 - hFlare) / Math.tan(gammaApp);
  const sFlare = vApp * 2.0;
  const landingApproach = sApp + sFlare;

  let vL = 1.15 * vsLD; // touchdown speed
  let sBrake = 0;
  const muBrake = Math.max(0.35, mu * 10); // braking friction
  const clBrake = 0.2;
  for (let step = 0; step < 3000 && vL > 0.5; step++) {
    const q = 0.5 * atm.rho * vL * vL;
    const L = Math.min(W, q * S * clBrake);
    const cd = perf.cd0 + 0.03 + K * clBrake * clBrake;
    const D = q * S * cd;
    const tIdle = 0.04 * computeThrustAvailable(perf, atm.sigma, vL);
    const decel = (ISA_G0 / W) * (D + muBrake * Math.max(0, W - L) - tIdle);
    const nextV = Math.max(0, vL - Math.max(0.5, decel) * dt);
    sBrake += 0.5 * (vL + nextV) * dt;
    vL = nextV;
  }

  return {
    takeoffGroundRoll: sGround,
    takeoffAirborne,
    takeoffTotal15m: sGround + takeoffAirborne,
    landingApproach,
    landingGroundRoll: sBrake,
    landingTotal15m: landingApproach + sBrake,
    vLof,
    vApproach: vApp,
  };
}
