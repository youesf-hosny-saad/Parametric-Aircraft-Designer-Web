import test from 'node:test';
import assert from 'node:assert/strict';

import { createDefaultConfig } from '../src/state/defaults.js';
import { computeIsa, ISA_P0, ISA_RHO0, ISA_T0 } from '../src/performance/isa.js';
import { analyzeFlightPerformance } from '../src/performance/aero.js';
import { computeTakeoffAndLanding } from '../src/performance/takeoff.js';

test('ISA model matches sea-level and 11 km tropopause standards', () => {
  const sl = computeIsa(0, 0);
  assert.ok(Math.abs(sl.T - ISA_T0) < 1e-6);
  assert.ok(Math.abs(sl.p - ISA_P0) < 1e-3);
  assert.ok(Math.abs(sl.rho - ISA_RHO0) < 1e-5);

  const trop = computeIsa(11000, 0);
  assert.ok(Math.abs(trop.T - 216.65) < 1e-4);
  assert.ok(Math.abs(trop.rho - 0.3639) < 1e-3);

  const hot = computeIsa(0, 15);
  assert.ok(Math.abs(hot.T - (ISA_T0 + 15)) < 1e-6);
  assert.ok(hot.rho < sl.rho);
});

test('Flight performance solver produces positive ceilings, speeds, and ROC for default fighter', () => {
  const cfg: any = createDefaultConfig();
  const res = analyzeFlightPerformance(cfg);
  assert.ok(res.vsClean > 30 && res.vsClean < 90, `Vs=${res.vsClean}`);
  assert.ok(res.maxSpeedAtAlt > res.vsClean * 2, `Vmax=${res.maxSpeedAtAlt}`);
  assert.ok(res.maxRocAtAlt > 20, `Max ROC=${res.maxRocAtAlt}`);
  assert.ok(res.serviceCeiling > 10000, `Service ceiling=${res.serviceCeiling}`);
  assert.ok(res.absoluteCeiling >= res.serviceCeiling);
  assert.equal(res.speedSweep.speeds.length, 81);
});

test('Piston-prop Gagg-Farrar model produces sensible lower speeds and thrust curves', () => {
  const cfg: any = createDefaultConfig();
  cfg.performance.engineType = 'piston-prop';
  cfg.performance.mtowKg = 4500;
  cfg.performance.seaLevelPowerW = 1200000;
  const res = analyzeFlightPerformance(cfg);
  assert.ok(res.maxSpeedAtAlt > res.vsClean);
  assert.ok(res.speedSweep.powerAvail[0] > 0);
});

test('Take-off and landing distances are realistic and finite', () => {
  const cfg: any = createDefaultConfig();
  const field = computeTakeoffAndLanding(cfg);
  assert.ok(field.takeoffGroundRoll > 100 && field.takeoffGroundRoll < 3000);
  assert.ok(field.takeoffTotal15m > field.takeoffGroundRoll);
  assert.ok(field.landingGroundRoll > 100 && field.landingGroundRoll < 3000);
  assert.ok(field.landingTotal15m > field.landingGroundRoll);
});
