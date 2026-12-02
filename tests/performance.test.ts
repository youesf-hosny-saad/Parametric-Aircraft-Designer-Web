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

test('Version 4 presets evaluate cleanly without NaN across Fighter, Bayraktar Prop, VTOL, and Unpowered Glider', async () => {
  const { createPresetConfig } = await import('../src/state/presets.js');
  for (const id of ['f16', 'f35', 'su57', 'tb2', 'akinci', 'kizilelma', 's100', 'mq8c', 'asw27', 'nimbus4']) {
    const cfg = createPresetConfig(id);
    const res = analyzeFlightPerformance(cfg);
    const field = computeTakeoffAndLanding(cfg);
    assert.ok(Number.isFinite(res.maxSpeedAtAlt), `${id} maxSpeed finite`);
    assert.ok(Number.isFinite(res.maxRocAtAlt), `${id} maxRoc finite`);
    assert.ok(Number.isFinite(field.landingTotal15m), `${id} landing finite`);
    if (id === 'asw27' || id === 'nimbus4') {
      assert.equal(cfg.performance.engineType, 'glider');
      assert.ok(res.maxRocAtAlt < 0, `${id} unpowered sink rate negative`);
      assert.equal(field.takeoffGroundRoll, 0);
    } else if (id === 's100' || id === 'mq8c') {
      assert.equal(res.wingMetrics.isRotorcraft, true);
      assert.equal(field.takeoffGroundRoll, 0);
      assert.equal(res.vsClean, 0);
    } else {
      assert.ok(res.maxRocAtAlt > 0, `${id} positive climb`);
      assert.ok(field.takeoffGroundRoll > 50);
    }
  }
});

test('Version 5 VTOL ↔ Fixed-Wing presets evaluate cleanly including F-35B STOVL and 4.5–6.2 kg drones', async () => {
  const { createPresetConfig } = await import('../src/state/presets.js');
  for (const id of ['v22', 'f35b', 'v280', 'aw609', 'xv15', 'cl84', 'xc142', 'wingtra', 'trinity', 'deltaquad']) {
    const cfg = createPresetConfig(id);
    const res = analyzeFlightPerformance(cfg);
    const field = computeTakeoffAndLanding(cfg);
    assert.ok(Number.isFinite(res.maxSpeedAtAlt) && res.maxSpeedAtAlt > 0, `${id} maxSpeed > 0`);
    assert.ok(Number.isFinite(res.maxRocAtAlt) && res.maxRocAtAlt > 0, `${id} maxRoc > 0`);
    assert.ok(Number.isFinite(field.takeoffGroundRoll), `${id} takeoff finite`);
    assert.ok(Number.isFinite(field.landingGroundRoll), `${id} landing finite`);
    if (id === 'f35b') {
      assert.equal(res.wingMetrics.vtolMode, 'stovl');
      assert.ok(field.takeoffGroundRoll > 50 && field.takeoffGroundRoll < 300, `F-35B STOVL roll=${field.takeoffGroundRoll}`);
      assert.equal(field.landingGroundRoll, 0);
    } else {
      assert.equal(field.takeoffGroundRoll, 0, `${id} VTOL takeoff=0`);
      assert.equal(field.landingGroundRoll, 0, `${id} VTOL landing=0`);
    }
  }
});

