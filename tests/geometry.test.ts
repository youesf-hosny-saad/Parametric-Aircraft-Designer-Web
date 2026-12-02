import test from 'node:test';
import assert from 'node:assert/strict';

import { createDefaultConfig } from '../src/state/defaults.js';
import { AircraftStore } from '../src/state/store.js';
import {
  formatSectionLabel,
  getSectionRole,
  resampleFuselageSections,
  buildFuselageGeometryData,
} from '../src/geometry/fuselage.js';
import { generateSectionPoints } from '../src/geometry/section.js';
import { computeBreakChord, computeWingPlanformMetrics } from '../src/geometry/planform.js';
import { evalNaca4At, generateNaca4Loop } from '../src/geometry/airfoil.js';
import { buildHorizontalFairingMeshes } from '../src/geometry/fairing.js';
import { buildHorizontalControlSurface } from '../src/geometry/controlSurface.js';

import {
  applyEnginePlacementPreset,
  buildEnginesGeometryData,
  computeEngineInstances,
} from '../src/geometry/engine.js';

test('Default V2 fuselage has N=12 sections spanning 0..18 m with expected roles', () => {
  const cfg: any = createDefaultConfig();
  assert.equal(cfg.fuselage.nSections, 12);
  assert.equal(cfg.fuselage.sections.length, 12);
  assert.ok(Math.abs(cfg.fuselage.sections[0].x - 0) < 1e-6);
  assert.ok(Math.abs(cfg.fuselage.sections[11].x - 18) < 1e-6);
  assert.equal(cfg.fuselage.sections[0].pts, 6);
  assert.equal(cfg.fuselage.sections[1].pts, 24);
  assert.equal(getSectionRole(1, 12), 'NOSE');
  assert.equal(getSectionRole(5, 12), 'COCKPIT');
  assert.equal(getSectionRole(8, 12), 'COCKPIT');
  assert.equal(getSectionRole(11, 12), 'AFT BODY');
  assert.equal(getSectionRole(12, 12), 'ENGINE EXIT');
  assert.equal(formatSectionLabel(10, 12), 'Section 11 - AFT BODY');

  // Preserve N=7 compatibility check
  assert.equal(getSectionRole(1, 7), 'NOSE');
  assert.equal(getSectionRole(4, 7), 'COCKPIT');
  assert.equal(getSectionRole(6, 7), 'AFT BODY');
  assert.equal(getSectionRole(7, 7), 'ENGINE EXIT');
});

test('Resampling fuselage to N=18 puts Section 8 (COCKPIT) at X = 7.412', () => {
  const cfg: any = createDefaultConfig();
  const resampled = resampleFuselageSections(cfg.fuselage.sections, 18, 18);
  assert.equal(resampled.length, 18);
  assert.ok(Math.abs(resampled[7].x - 7.4118) < 1e-3, `Expected ~7.412, got ${resampled[7].x}`);
  assert.equal(getSectionRole(8, 18), 'COCKPIT');
  assert.equal(getSectionRole(12, 18), 'COCKPIT');
  assert.equal(getSectionRole(17, 18), 'AFT BODY');
  assert.equal(getSectionRole(18, 18), 'ENGINE EXIT');
  assert.equal(resampled[0].pts, 6);
  assert.equal(resampled[1].pts, 24);
});

test('Horizontal Tail and Vertical Tail default break chords match 2.9 and 2.52', () => {
  const cfg: any = createDefaultConfig();
  const htBreak = computeBreakChord(
    cfg.horizontalTail.rootChord,
    cfg.horizontalTail.taper,
    cfg.horizontalTail.span * 0.5,
    cfg.horizontalTail.breakSpan
  );
  const vtBreak = computeBreakChord(
    cfg.verticalTail.chord,
    cfg.verticalTail.taper,
    cfg.verticalTail.height,
    cfg.verticalTail.breakHeight
  );
  assert.ok(Math.abs(htBreak - 2.9) < 1e-6, `HT break chord ${htBreak}`);
  assert.ok(Math.abs(vtBreak - 2.52) < 1e-6, `VT break chord ${vtBreak}`);
});

test('Section generator produces exact PTS and valid extreme points across all shapes', () => {
  const cfg: any = createDefaultConfig();
  const sec = cfg.fuselage.sections[4];
  for (const shape of ['Pentagon', 'Ellipse', 'Rectangle', 'Diamond', 'Hexagon']) {
    const out = generateSectionPoints({ ...sec, shape });
    assert.equal(out.points.length, 24);
    assert.ok(out.points[out.topIndex].z >= sec.upperZ - 1e-3);
    assert.ok(out.points[out.bottomIndex].z <= sec.lowerZ + 1e-3);
    assert.ok(out.points[out.rightIndex].y >= sec.rightY - 1e-3);
    assert.ok(out.points[out.leftIndex].y <= sec.leftY + 1e-3);
  }
});

test('Fuselage lofting generates valid non-empty BufferGeometry arrays and 12 rings', () => {
  const cfg: any = createDefaultConfig();
  const res = buildFuselageGeometryData(cfg.fuselage);
  assert.ok(res.meshData.positions.length > 3000);
  assert.ok(res.meshData.indices.length > 3000);
  assert.equal(res.rings.length, 12);
});

test('NACA 4-digit generator produces specified root thickness and closed loop', () => {
  const pt = evalNaca4At('2412', 0.3, 10, 0.5);
  const localThickness = pt.zU - pt.zL;
  assert.ok(Math.abs(localThickness - 0.5) < 0.02, `Expected ~0.5 m thickness, got ${localThickness}`);
  const loop = generateNaca4Loop('2412', 10, 0.5, 20);
  assert.equal(loop.length, 40);
});

test('Wing planform metrics and fairing/control surface builders succeed cleanly', () => {
  const cfg: any = createDefaultConfig();
  const metrics = computeWingPlanformMetrics(cfg.wing);
  // Wing span 14, root 10, tip 1 => area = (10+1)*7 = 77 m^2, AR = 196/77 = 2.545
  assert.ok(Math.abs(metrics.area - 77) < 1e-6);
  assert.ok(Math.abs(metrics.aspectRatio - 196 / 77) < 1e-4);

  const fairing = buildHorizontalFairingMeshes(cfg.wingFairing, cfg.wing);
  assert.equal(fairing.parts.length, 2);
  assert.ok(fairing.parts[0].positions.length > 0);

  const cs = buildHorizontalControlSurface(cfg.wing, cfg.wing.controlSurfaces.aileron, 1);
  assert.ok(cs !== null);
  const axisLen = Math.hypot(...cs.hingeAxis);
  assert.ok(Math.abs(axisLen - 1) < 1e-6);
});

test('AircraftStore supports 50+ undo snapshots and reverts edits cleanly', () => {
  const store = new AircraftStore();
  for (let i = 1; i <= 55; i++) {
    store.update((d: any) => {
      d.wing.span = 14 + i;
    });
  }
  assert.equal(store.getState().wing.span, 69);
  for (let i = 0; i < 50; i++) {
    assert.equal(store.undo(), true);
  }
  assert.equal(store.getState().wing.span, 19);
});

test('Multi-engine builder supports 1..4 engines, presets, and pylons', () => {
  const cfg: any = createDefaultConfig();
  assert.equal(cfg.engines.count, 2);

  for (const count of [1, 2, 3, 4]) {
    cfg.engines.count = count;
    cfg.engines.placement = count === 4 ? 'under-wing' : count === 3 ? 'fuselage-side' : 'rear-fuselage';
    applyEnginePlacementPreset(cfg.engines, cfg);
    const instances = computeEngineInstances(cfg.engines, cfg);
    assert.equal(instances.length, count);

    const mesh = buildEnginesGeometryData(cfg.engines, cfg);
    assert.equal(mesh.cowls.length, count);
    assert.equal(mesh.nozzles.length, count);
    assert.equal(mesh.darkInteriors.length, count * 2);
    if (cfg.engines.showPylons) {
      assert.equal(mesh.pylons.length, count);
    }
    assert.ok(mesh.cowls[0].positions.length > 100);
    assert.ok(mesh.nozzles[0].indices.length > 50);
  }
});

test('AircraftBuilder display appearance supports Glass mode and transparency percentages', async () => {
  const { AircraftBuilder } = await import('../src/geometry/aircraft.js');
  const cfg: any = createDefaultConfig();
  assert.equal(cfg.display.glassMode, false);
  assert.equal(cfg.display.transparencyPct, 0);

  const builder = new AircraftBuilder();
  builder.rebuild(cfg, ['all']);

  cfg.display.glassMode = true;
  cfg.display.transparencyPct = 50;
  builder.applyDisplayAppearance(cfg);

  let checkedMat: any = null;
  builder.groups.fuselage.traverse((n: any) => {
    if (n.isMesh && !checkedMat) checkedMat = n.material;
  });
  assert.ok(checkedMat);
  assert.equal(checkedMat.transparent, true);
  assert.ok(Math.abs(checkedMat.opacity - 0.5) < 1e-6);
  assert.equal(checkedMat.depthWrite, false);
  assert.equal(checkedMat.clearcoat, 1.0);

  cfg.display.glassMode = false;
  cfg.display.transparencyPct = 0;
  builder.applyDisplayAppearance(cfg);
  assert.equal(checkedMat.transparent, false);
  assert.equal(checkedMat.opacity, 1);
  assert.equal(checkedMat.depthWrite, true);
  assert.equal(checkedMat.clearcoat, 0);
});

test('Version 4 & 5 catalog provides all 20 famous aircraft presets with accurate dimensions and valid 3D meshes', async () => {
  const { AIRCRAFT_PRESET_GROUPS, createPresetConfig } = await import('../src/state/presets.js');
  const { AircraftBuilder } = await import('../src/geometry/aircraft.js');

  const ids = AIRCRAFT_PRESET_GROUPS
    .filter((g) => g.label !== 'Reference')
    .flatMap((g) => g.items.map((i) => i.id));
  assert.equal(ids.length, 20);

  const expectedDims: Record<string, { length: number; span: number; rotorDia?: number }> = {
    f16: { length: 15.06, span: 9.96 },
    f35: { length: 15.67, span: 10.67 },
    su57: { length: 20.10, span: 14.10 },
    tb2: { length: 6.50, span: 12.00 },
    akinci: { length: 12.20, span: 20.00 },
    kizilelma: { length: 14.50, span: 10.00 },
    s100: { length: 3.11, span: 0, rotorDia: 3.40 },
    mq8c: { length: 10.60, span: 0, rotorDia: 10.67 },
    asw27: { length: 6.55, span: 15.00 },
    nimbus4: { length: 7.83, span: 26.50 },
    v22: { length: 17.48, span: 14.00, rotorDia: 11.61 },
    f35b: { length: 15.60, span: 10.67 },
    v280: { length: 15.40, span: 15.20, rotorDia: 10.67 },
    aw609: { length: 13.40, span: 11.70, rotorDia: 7.92 },
    xv15: { length: 12.83, span: 9.80, rotorDia: 7.62 },
    cl84: { length: 16.34, span: 10.16, rotorDia: 4.27 },
    xc142: { length: 17.71, span: 20.57, rotorDia: 4.72 },
    wingtra: { length: 0.72, span: 1.25, rotorDia: 0.42 },
    trinity: { length: 1.22, span: 2.39, rotorDia: 0.36 },
    deltaquad: { length: 1.38, span: 2.35, rotorDia: 0.44 },
  };

  const builder = new AircraftBuilder();
  for (const id of ids) {
    const cfg = createPresetConfig(id);
    assert.equal(cfg.fuselage.nSections, 12);
    assert.equal(cfg.fuselage.sections.length, 12);
    assert.ok(Math.abs(cfg.fuselage.length - expectedDims[id].length) < 1e-6, `${id} length`);
    builder.rebuild(cfg, ['all']);
    const metrics = builder.computeOverlayMetrics(cfg);
    assert.ok(Math.abs(metrics.length - expectedDims[id].length) < 1e-6, `${id} metric length`);
    assert.ok(Math.abs(metrics.wingSpan - expectedDims[id].span) < 1e-6, `${id} metric span`);

    if (expectedDims[id].rotorDia) {
      if (cfg.rotor.on) {
        assert.ok(Math.abs(metrics.rotorDiameter - expectedDims[id].rotorDia!) < 1e-6);
        assert.ok(builder.groups.rotor.visible);
        assert.ok(builder.groups.rotor.children.length >= 6);
      } else {
        assert.equal(cfg.vtol.on, true);
        assert.ok(Math.abs(metrics.rotorDiameter - expectedDims[id].rotorDia!) < 1e-6, `${id} vtol rotorDia`);
        assert.ok(builder.groups.vtol.visible);
        assert.ok(builder.groups.vtol.children.length >= 1);
      }
    }
    if (id === 'f35b') {
      assert.equal(cfg.vtol.on, true);
      assert.equal(cfg.vtol.mode, 'stovl');
      assert.ok(builder.groups.vtol.visible);
      assert.ok(builder.vtolPivots.length >= 2);
    }
    if (id === 'tb2' || id === 'akinci') {
      assert.equal(cfg.engines.hasPropeller, true);
      assert.ok(builder.groups.engines.children.length > 2);
    }
    if (id === 'asw27' || id === 'nimbus4') {
      assert.equal(cfg.engines.count, 0);
      assert.equal(builder.groups.engines.visible, false);
    }
  }
});

test('Version 5 VTOL transition articulates pivots cleanly between 0° Cruise and 90° Hover', async () => {
  const { createPresetConfig } = await import('../src/state/presets.js');
  const { AircraftBuilder } = await import('../src/geometry/aircraft.js');

  const builder = new AircraftBuilder();

  // Tiltrotor (V-22)
  const v22 = createPresetConfig('v22');
  builder.rebuild(v22, ['all']);
  assert.ok(builder.vtolPivots.length >= 2);
  v22.vtol.transitionDeg = 0;
  builder.applyControlDeflections(v22);
  assert.ok(Math.abs(builder.vtolPivots[0].group.quaternion.y) < 1e-6);
  v22.vtol.transitionDeg = 90;
  builder.applyControlDeflections(v22);
  assert.ok(Math.abs(builder.vtolPivots[0].group.quaternion.y) > 0.65);

  // Tilt-wing (XC-142 pivots wing + engines together)
  const xc142 = createPresetConfig('xc142');
  builder.rebuild(xc142, ['all']);
  xc142.vtol.transitionDeg = 55;
  builder.applyControlDeflections(xc142);
  assert.ok(Math.abs(builder.groups.wing.rotation.y - (55 * Math.PI) / 180) < 1e-5);
  assert.ok(Math.abs(builder.groups.engines.rotation.y - (55 * Math.PI) / 180) < 1e-5);

  // Tailsitter (WingtraOne pitches entire aircraft root 90 deg nose-up)
  const wingtra = createPresetConfig('wingtra');
  builder.rebuild(wingtra, ['all']);
  wingtra.vtol.transitionDeg = 90;
  builder.applyControlDeflections(wingtra);
  assert.ok(Math.abs(builder.root.rotation.y - Math.PI / 2) < 1e-5);
  wingtra.vtol.transitionDeg = 0;
  builder.applyControlDeflections(wingtra);
  assert.ok(Math.abs(builder.root.rotation.y) < 1e-6);
});

