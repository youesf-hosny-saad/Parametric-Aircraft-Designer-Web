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

test('Default N=7 fuselage has sections at X = 0, 3, 6, 9, 12, 15, 18 and expected roles', () => {
  const cfg: any = createDefaultConfig();
  assert.equal(cfg.fuselage.sections.length, 7);
  assert.deepEqual(
    cfg.fuselage.sections.map((s: any) => s.x),
    [0, 3, 6, 9, 12, 15, 18]
  );
  assert.equal(getSectionRole(1, 7), 'NOSE');
  assert.equal(getSectionRole(4, 7), 'COCKPIT');
  assert.equal(getSectionRole(5, 7), 'COCKPIT');
  assert.equal(getSectionRole(6, 7), 'AFT BODY');
  assert.equal(getSectionRole(7, 7), 'ENGINE EXIT');
  assert.equal(formatSectionLabel(5, 7), 'Section 6 - AFT BODY');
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

test('Fuselage lofting generates valid non-empty BufferGeometry arrays and 7 rings', () => {
  const cfg: any = createDefaultConfig();
  const res = buildFuselageGeometryData(cfg.fuselage);
  assert.ok(res.meshData.positions.length > 3000);
  assert.ok(res.meshData.indices.length > 3000);
  assert.equal(res.rings.length, 7);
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
