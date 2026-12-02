/**
 * Version 4 Engineering Aircraft Model Presets Catalog.
 * 10 famous & diverse aircraft across 4 categories with accurate dimensions and geometry,
 * plus the original parametric fighter baseline.
 * Coordinate system: X nose->tail (X=0 nose), Y spanwise (+ right), Z vertical up. Units: m & deg.
 */

import { resampleFuselageSections } from '../geometry/fuselage.js';
import { computeBreakChord } from '../geometry/planform.js';
import { createDefaultConfig } from './defaults.js';

export const AIRCRAFT_PRESET_GROUPS = [
  {
    label: 'Fighter Jets',
    items: [
      { id: 'f16', name: 'F-16 Fighting Falcon' },
      { id: 'f35', name: 'F-35 Lightning II' },
      { id: 'su57', name: 'Su-57 Felon' },
    ],
  },
  {
    label: 'Bayraktar Series',
    items: [
      { id: 'tb2', name: 'Bayraktar TB2' },
      { id: 'akinci', name: 'Bayraktar Akıncı' },
      { id: 'kizilelma', name: 'Bayraktar Kızılelma (Jet)' },
    ],
  },
  {
    label: 'UAV VTOL',
    items: [
      { id: 's100', name: 'Schiebel Camcopter S-100' },
      { id: 'mq8c', name: 'MQ-8C Fire Scout' },
    ],
  },
  {
    label: 'Long-range Gliders (unpowered)',
    items: [
      { id: 'asw27', name: 'Schleicher ASW 27' },
      { id: 'nimbus4', name: 'Schempp-Hirth Nimbus-4' },
    ],
  },
  {
    label: 'Reference',
    items: [
      { id: 'baseline', name: 'Parametric Fighter Baseline' },
    ],
  },
];

/**
 * Helper: build 12 smoothly lofted fuselage sections from engineering key stations.
 * Each station specifies { xFrac, z, up, dn, ry, shape?, baseRatio?, topRatio? }.
 */
function buildSculptedSections12(length, keyStations) {
  const raw = keyStations.map((st, idx) => {
    const ry = Math.max(0.015, st.ry);
    const up = Math.max(0.015, st.up);
    const dn = Math.max(0.015, st.dn);
    const shape = st.shape || 'Ellipse';
    const baseRatio = st.baseRatio ?? (shape === 'Pentagon' ? 0.85 : shape === 'Hexagon' ? 0.55 : 0);
    const topRatio = st.topRatio ?? (shape === 'Hexagon' ? 0.45 : 0);
    return {
      x: Number((st.xFrac * length).toFixed(4)),
      z: Number(st.z.toFixed(4)),
      upperZ: Number((st.z + up).toFixed(4)),
      lowerZ: Number((st.z - dn).toFixed(4)),
      rightY: Number(ry.toFixed(4)),
      leftY: Number((-ry).toFixed(4)),
      shape,
      pts: idx === 0 ? 6 : 24,
      baseWidth: Number((ry * baseRatio).toFixed(4)),
      topWidth: Number((ry * topRatio).toFixed(4)),
    };
  });
  return resampleFuselageSections(raw, 12, length);
}

function finalizeBreakChords(cfg) {
  cfg.wing.breakChord = computeBreakChord(
    cfg.wing.rootChord,
    cfg.wing.taper,
    cfg.wing.span * 0.5,
    cfg.wing.breakSpan
  );
  cfg.horizontalTail.breakChord = computeBreakChord(
    cfg.horizontalTail.rootChord,
    cfg.horizontalTail.taper,
    cfg.horizontalTail.span * 0.5,
    cfg.horizontalTail.breakSpan
  );
  cfg.verticalTail.breakChord = computeBreakChord(
    cfg.verticalTail.chord,
    cfg.verticalTail.taper,
    cfg.verticalTail.height,
    cfg.verticalTail.breakHeight
  );
  return cfg;
}

const PRESET_BUILDERS = {
  // 1. F-16 Fighting Falcon (L = 15.06 m, b = 9.96 m, single F110 engine, chin inlet, single tall fin)
  f16() {
    const cfg = createDefaultConfig();
    const L = 15.06;
    cfg.ui.presetId = 'f16';
    cfg.fuselage.length = L;
    cfg.fuselage.color = '#8e969e';
    cfg.fuselage.sections = buildSculptedSections12(L, [
      { xFrac: 0.0, z: -0.22, up: 0.02, dn: 0.02, ry: 0.025, shape: 'Ellipse' },
      { xFrac: 0.14, z: -0.05, up: 0.46, dn: 0.44, ry: 0.56, shape: 'Ellipse' },
      { xFrac: 0.30, z: 0.05, up: 0.62, dn: 0.58, ry: 0.80, shape: 'Pentagon', baseRatio: 0.65 },
      { xFrac: 0.50, z: 0.08, up: 0.68, dn: 0.66, ry: 0.96, shape: 'Pentagon', baseRatio: 0.72 },
      { xFrac: 0.72, z: 0.08, up: 0.65, dn: 0.62, ry: 0.84, shape: 'Ellipse' },
      { xFrac: 0.90, z: 0.06, up: 0.58, dn: 0.58, ry: 0.66, shape: 'Ellipse' },
      { xFrac: 1.0, z: 0.06, up: 0.52, dn: 0.52, ry: 0.54, shape: 'Ellipse' },
    ]);

    Object.assign(cfg.wing, {
      on: true,
      span: 9.96,
      rootChord: 5.05,
      taper: 0.23,
      sweep: 40,
      backSweep: -5,
      x: 5.45,
      z: 0.06,
      thickness: 0.24,
      airfoil: '2412',
      dihedral: 0,
      incidence: 1.5,
      color: '#8e969e',
      breakEnabled: true,
      breakSpan: 1.45,
      outboardTaper: 0.32,
      outboardSweep: 38,
      outboardThickness: 0.14,
      controlSurfaces: {
        ...cfg.wing.controlSurfaces,
        flap: { ...cfg.wing.controlSurfaces.flap, length: 1.8, depth: 0.48, yPos: 1.2 },
        aileron: { ...cfg.wing.controlSurfaces.aileron, length: 1.4, depth: 0.38, yPos: 3.1 },
        slats: { ...cfg.wing.controlSurfaces.slats, enabled: true, length: 2.4, depth: 0.25, yPos: 1.6 },
      },
    });
    Object.assign(cfg.wingFairing, {
      on: true,
      x: 6.1,
      y: 0.15,
      z: 0.06,
      innerL: 6.4,
      innerTh: 0.62,
      outerYExt: 0.75,
      color: '#8e969e',
    });
    Object.assign(cfg.horizontalTail, {
      on: true,
      span: 5.58,
      rootChord: 2.35,
      taper: 0.34,
      sweep: 40,
      x: 11.75,
      z: 0.04,
      thickness: 0.14,
      dihedral: -8,
      breakEnabled: false,
      color: '#8e969e',
      elevator: { ...cfg.horizontalTail.elevator, length: 1.6, depth: 0.5, yPos: 0.9 },
    });
    Object.assign(cfg.verticalTail, {
      on: true,
      fourVerticalTails: false,
      twoVerticalTails: false,
      distance: 0,
      height: 3.28,
      chord: 3.35,
      taper: 0.26,
      sweep: 46,
      x: 10.65,
      z: 0.64,
      thickness: 0.18,
      dihedral: 0,
      color: '#8e969e',
      breakEnabled: false,
      fairing: { ...cfg.verticalTail.fairing, on: true, x: 9.2, z: 0.62, innerL: 5.2, innerTh: 0.34, outerZExt: 0.35 },
      rudder: { ...cfg.verticalTail.rudder, length: 1.65, depth: 0.45, zPos: 1.1 },
    });
    Object.assign(cfg.cockpit, {
      on: true,
      x: 2.25,
      length: 3.55,
      bulb: 0.56,
      bulbPos: 0.36,
      edgeWidth: 0.86,
      endPull: 0.95,
      color: '#4b6580',
    });
    Object.assign(cfg.inlet, {
      on: true,
      type: 'chin',
      x: 2.75,
      yOffset: 0,
      z: -0.44,
      width: 0.92,
      height: 0.54,
      length: 4.5,
      lipSweep: 16,
      color: '#7f878f',
    });
    Object.assign(cfg.engines, {
      on: true,
      count: 1,
      placement: 'rear-fuselage',
      x: 12.6,
      yOffset: 0,
      z: 0.06,
      length: 2.15,
      diameter: 1.14,
      inletRatio: 0.96,
      nozzleRatio: 0.82,
      nozzleLength: 0.72,
      showPylons: false,
      hasPropeller: false,
      color: '#63686e',
    });
    Object.assign(cfg.performance, {
      mtowKg: 19200,
      fuelWeightKg: 3228,
      engineType: 'turbofan',
      seaLevelThrustN: 129400,
      clMaxClean: 1.38,
      clMaxTakeoff: 1.80,
      clMaxLanding: 2.10,
      cd0: 0.020,
      oswaldE: 0.81,
      altitudeM: 3000,
    });
    return finalizeBreakChords(cfg);
  },

  // 2. F-35 Lightning II (L = 15.67 m, b = 10.67 m, stealth chined hull, DSI inlets, twin canted tails)
  f35() {
    const cfg = createDefaultConfig();
    const L = 15.67;
    cfg.ui.presetId = 'f35';
    cfg.fuselage.length = L;
    cfg.fuselage.color = '#6f7780';
    cfg.fuselage.sections = buildSculptedSections12(L, [
      { xFrac: 0.0, z: -0.10, up: 0.02, dn: 0.02, ry: 0.025, shape: 'Diamond' },
      { xFrac: 0.14, z: 0.0, up: 0.52, dn: 0.44, ry: 0.68, shape: 'Hexagon', baseRatio: 0.65, topRatio: 0.40 },
      { xFrac: 0.28, z: 0.04, up: 0.72, dn: 0.64, ry: 1.12, shape: 'Hexagon', baseRatio: 0.72, topRatio: 0.44 },
      { xFrac: 0.52, z: 0.06, up: 0.80, dn: 0.72, ry: 1.32, shape: 'Pentagon', baseRatio: 0.86 },
      { xFrac: 0.76, z: 0.08, up: 0.74, dn: 0.68, ry: 1.24, shape: 'Pentagon', baseRatio: 0.84 },
      { xFrac: 0.92, z: 0.08, up: 0.68, dn: 0.64, ry: 0.98, shape: 'Hexagon', baseRatio: 0.70, topRatio: 0.52 },
      { xFrac: 1.0, z: 0.08, up: 0.58, dn: 0.58, ry: 0.68, shape: 'Ellipse' },
    ]);

    Object.assign(cfg.wing, {
      on: true,
      span: 10.67,
      rootChord: 5.45,
      taper: 0.24,
      sweep: 34,
      x: 5.55,
      z: 0.04,
      thickness: 0.28,
      airfoil: '2412',
      dihedral: 0,
      incidence: 1.0,
      color: '#6f7780',
      breakEnabled: false,
      controlSurfaces: {
        ...cfg.wing.controlSurfaces,
        flap: { ...cfg.wing.controlSurfaces.flap, length: 2.1, depth: 0.5, yPos: 1.4 },
        aileron: { ...cfg.wing.controlSurfaces.aileron, length: 1.5, depth: 0.4, yPos: 3.6 },
      },
    });
    Object.assign(cfg.wingFairing, {
      on: true,
      x: 6.3,
      y: 0.25,
      z: 0.04,
      innerL: 6.2,
      innerTh: 0.68,
      outerYExt: 0.85,
      color: '#6f7780',
    });
    Object.assign(cfg.horizontalTail, {
      on: true,
      span: 6.86,
      rootChord: 2.85,
      taper: 0.30,
      sweep: 38,
      x: 11.9,
      z: 0.08,
      thickness: 0.16,
      dihedral: 0,
      breakEnabled: false,
      color: '#6f7780',
      elevator: { ...cfg.horizontalTail.elevator, length: 1.9, depth: 0.55, yPos: 1.1 },
    });
    Object.assign(cfg.verticalTail, {
      on: true,
      fourVerticalTails: false,
      twoVerticalTails: true,
      distance: 1.68,
      height: 2.48,
      chord: 2.95,
      taper: 0.38,
      sweep: 40,
      x: 11.75,
      z: 0.56,
      thickness: 0.17,
      dihedral: 18,
      color: '#6f7780',
      breakEnabled: false,
      fairing: { ...cfg.verticalTail.fairing, on: false },
      rudder: { ...cfg.verticalTail.rudder, length: 1.4, depth: 0.42, zPos: 0.85 },
    });
    Object.assign(cfg.cockpit, {
      on: true,
      x: 2.35,
      length: 3.35,
      bulb: 0.48,
      bulbPos: 0.34,
      edgeWidth: 0.78,
      endPull: 0.9,
      color: '#806e3f',
    });
    Object.assign(cfg.inlet, {
      on: true,
      type: 'side',
      x: 3.65,
      yOffset: 0.94,
      z: 0.05,
      width: 0.72,
      height: 0.68,
      length: 4.1,
      lipSweep: 22,
      color: '#687079',
    });
    Object.assign(cfg.engines, {
      on: true,
      count: 1,
      placement: 'rear-fuselage',
      x: 13.0,
      yOffset: 0,
      z: 0.08,
      length: 2.25,
      diameter: 1.28,
      inletRatio: 0.94,
      nozzleRatio: 0.80,
      nozzleLength: 0.72,
      showPylons: false,
      hasPropeller: false,
      color: '#4e5359',
    });
    Object.assign(cfg.performance, {
      mtowKg: 29900,
      fuelWeightKg: 8278,
      engineType: 'turbofan',
      seaLevelThrustN: 191300,
      clMaxClean: 1.32,
      clMaxTakeoff: 1.72,
      clMaxLanding: 2.02,
      cd0: 0.019,
      oswaldE: 0.83,
      altitudeM: 3000,
    });
    return finalizeBreakChords(cfg);
  },

  // 3. Su-57 Felon (L = 20.10 m, b = 14.10 m, wide lifting body, twin engines, twin canted tails)
  su57() {
    const cfg = createDefaultConfig();
    const L = 20.10;
    cfg.ui.presetId = 'su57';
    cfg.fuselage.length = L;
    cfg.fuselage.color = '#8694a1';
    cfg.fuselage.sections = buildSculptedSections12(L, [
      { xFrac: 0.0, z: -0.25, up: 0.02, dn: 0.02, ry: 0.03, shape: 'Ellipse' },
      { xFrac: 0.14, z: -0.05, up: 0.56, dn: 0.42, ry: 0.74, shape: 'Pentagon', baseRatio: 0.75 },
      { xFrac: 0.28, z: 0.05, up: 0.68, dn: 0.48, ry: 1.35, shape: 'Hexagon', baseRatio: 0.85, topRatio: 0.55 },
      { xFrac: 0.48, z: 0.08, up: 0.74, dn: 0.52, ry: 1.85, shape: 'Hexagon', baseRatio: 0.88, topRatio: 0.60 },
      { xFrac: 0.72, z: 0.08, up: 0.68, dn: 0.48, ry: 1.72, shape: 'Hexagon', baseRatio: 0.86, topRatio: 0.62 },
      { xFrac: 0.90, z: 0.08, up: 0.54, dn: 0.42, ry: 1.48, shape: 'Hexagon', baseRatio: 0.82, topRatio: 0.66 },
      { xFrac: 1.0, z: 0.08, up: 0.44, dn: 0.38, ry: 1.15, shape: 'Ellipse' },
    ]);

    Object.assign(cfg.wing, {
      on: true,
      span: 14.10,
      rootChord: 7.60,
      taper: 0.18,
      sweep: 48,
      x: 6.20,
      z: 0.05,
      thickness: 0.30,
      airfoil: '2412',
      dihedral: 0,
      incidence: 1.5,
      color: '#8694a1',
      breakEnabled: true,
      breakSpan: 2.35,
      outboardTaper: 0.28,
      outboardSweep: 44,
      outboardThickness: 0.16,
      controlSurfaces: {
        ...cfg.wing.controlSurfaces,
        flap: { ...cfg.wing.controlSurfaces.flap, length: 2.8, depth: 0.6, yPos: 1.8 },
        aileron: { ...cfg.wing.controlSurfaces.aileron, length: 2.1, depth: 0.48, yPos: 4.7 },
      },
    });
    Object.assign(cfg.wingFairing, {
      on: true,
      x: 7.4,
      y: 0.35,
      z: 0.05,
      innerL: 8.4,
      innerTh: 0.75,
      outerYExt: 1.05,
      color: '#8694a1',
    });
    Object.assign(cfg.horizontalTail, {
      on: true,
      span: 9.40,
      rootChord: 3.45,
      taper: 0.30,
      sweep: 46,
      x: 15.10,
      z: 0.08,
      thickness: 0.18,
      dihedral: 0,
      breakEnabled: false,
      color: '#8694a1',
      elevator: { ...cfg.horizontalTail.elevator, length: 2.4, depth: 0.6, yPos: 1.8 },
    });
    Object.assign(cfg.verticalTail, {
      on: true,
      fourVerticalTails: false,
      twoVerticalTails: true,
      distance: 2.45,
      height: 2.42,
      chord: 2.85,
      taper: 0.42,
      sweep: 44,
      x: 15.60,
      z: 0.46,
      thickness: 0.18,
      dihedral: 26,
      color: '#8694a1',
      breakEnabled: false,
      fairing: { ...cfg.verticalTail.fairing, on: false },
      rudder: { ...cfg.verticalTail.rudder, length: 1.4, depth: 0.42, zPos: 0.8 },
    });
    Object.assign(cfg.cockpit, {
      on: true,
      x: 2.95,
      length: 4.15,
      bulb: 0.56,
      bulbPos: 0.34,
      edgeWidth: 0.70,
      endPull: 0.9,
      color: '#455c73',
    });
    Object.assign(cfg.inlet, {
      on: true,
      type: 'side',
      x: 6.45,
      yOffset: 1.05,
      z: -0.34,
      width: 0.92,
      height: 0.58,
      length: 5.2,
      lipSweep: 24,
      color: '#798591',
    });
    Object.assign(cfg.engines, {
      on: true,
      count: 2,
      placement: 'rear-fuselage',
      x: 16.55,
      yOffset: 0.98,
      z: 0.08,
      length: 2.85,
      diameter: 1.08,
      inletRatio: 0.95,
      nozzleRatio: 0.80,
      nozzleLength: 0.82,
      showPylons: false,
      hasPropeller: false,
      color: '#5a6067',
    });
    Object.assign(cfg.performance, {
      mtowKg: 35000,
      fuelWeightKg: 10300,
      engineType: 'turbofan',
      seaLevelThrustN: 294000,
      clMaxClean: 1.42,
      clMaxTakeoff: 1.82,
      clMaxLanding: 2.12,
      cd0: 0.020,
      oswaldE: 0.83,
      altitudeM: 3000,
    });
    return finalizeBreakChords(cfg);
  },

  // 4. Bayraktar TB2 (L = 6.50 m, b = 12.00 m, inverted V-tail, ventral skeg, rear pusher prop)
  tb2() {
    const cfg = createDefaultConfig();
    const L = 6.50;
    cfg.ui.presetId = 'tb2';
    cfg.fuselage.length = L;
    cfg.fuselage.color = '#9ca2a8';
    cfg.fuselage.sections = buildSculptedSections12(L, [
      { xFrac: 0.0, z: -0.05, up: 0.015, dn: 0.015, ry: 0.02, shape: 'Ellipse' },
      { xFrac: 0.14, z: 0.02, up: 0.25, dn: 0.20, ry: 0.26, shape: 'Ellipse' },
      { xFrac: 0.30, z: 0.05, up: 0.31, dn: 0.25, ry: 0.31, shape: 'Pentagon', baseRatio: 0.68 },
      { xFrac: 0.45, z: 0.05, up: 0.30, dn: 0.24, ry: 0.28, shape: 'Ellipse' },
      { xFrac: 0.56, z: 0.38, up: 0.13, dn: 0.13, ry: 0.14, shape: 'Ellipse' },
      { xFrac: 0.85, z: 0.44, up: 0.10, dn: 0.10, ry: 0.10, shape: 'Ellipse' },
      { xFrac: 1.0, z: 0.46, up: 0.08, dn: 0.08, ry: 0.08, shape: 'Ellipse' },
    ]);

    Object.assign(cfg.wing, {
      on: true,
      span: 12.00,
      rootChord: 0.92,
      taper: 0.62,
      sweep: 2,
      x: 2.15,
      z: 0.28,
      thickness: 0.11,
      airfoil: '2412',
      dihedral: 2.5,
      incidence: 2.0,
      color: '#9ca2a8',
      breakEnabled: false,
      controlSurfaces: {
        ...cfg.wing.controlSurfaces,
        flap: { ...cfg.wing.controlSurfaces.flap, length: 1.8, depth: 0.22, yPos: 0.55 },
        aileron: { ...cfg.wing.controlSurfaces.aileron, length: 1.9, depth: 0.18, yPos: 3.6 },
        slats: { ...cfg.wing.controlSurfaces.slats, enabled: false },
      },
    });
    Object.assign(cfg.wingFairing, {
      on: true,
      x: 2.25,
      y: 0,
      z: 0.28,
      innerL: 1.2,
      innerTh: 0.22,
      outerYExt: 0.35,
      color: '#9ca2a8',
    });
    // Signature inverted V-tail (negative dihedral -34 deg)
    Object.assign(cfg.horizontalTail, {
      on: true,
      span: 2.60,
      rootChord: 0.58,
      taper: 0.65,
      sweep: 12,
      x: 5.55,
      z: 0.48,
      thickness: 0.065,
      dihedral: -34,
      breakEnabled: false,
      color: '#9ca2a8',
      elevator: { ...cfg.horizontalTail.elevator, length: 0.95, depth: 0.16, yPos: 0.2 },
    });
    // Ventral centerline skeg (dihedral = 180 deg points downward)
    Object.assign(cfg.verticalTail, {
      on: true,
      fourVerticalTails: false,
      twoVerticalTails: false,
      distance: 0,
      height: 0.52,
      chord: 0.68,
      taper: 0.55,
      sweep: 24,
      x: 5.58,
      z: 0.36,
      thickness: 0.05,
      dihedral: 180,
      color: '#9ca2a8',
      breakEnabled: false,
      fairing: { ...cfg.verticalTail.fairing, on: false },
      rudder: { ...cfg.verticalTail.rudder, length: 0.3, depth: 0.14, zPos: 0.1 },
    });
    Object.assign(cfg.cockpit, {
      on: false,
    });
    // Under-nose EO/IR sensor ball scoop proxy + cooling intake
    Object.assign(cfg.inlet, {
      on: true,
      type: 'chin',
      x: 1.05,
      yOffset: 0,
      z: -0.18,
      width: 0.32,
      height: 0.28,
      length: 0.55,
      lipSweep: 0,
      color: '#34393f',
    });
    Object.assign(cfg.engines, {
      on: true,
      count: 1,
      placement: 'rear-fuselage',
      x: 2.85,
      yOffset: 0,
      z: 0.06,
      length: 0.72,
      diameter: 0.44,
      inletRatio: 0.85,
      nozzleRatio: 0.62,
      nozzleLength: 0.18,
      showPylons: false,
      hasPropeller: true,
      propPosition: 'pusher',
      propDiameter: 1.48,
      propBlades: 2,
      color: '#6e7378',
    });
    Object.assign(cfg.performance, {
      mtowKg: 700,
      fuelWeightKg: 140,
      engineType: 'piston-prop',
      seaLevelThrustN: 1800,
      seaLevelPowerW: 74570,
      clMaxClean: 1.45,
      clMaxTakeoff: 1.75,
      clMaxLanding: 1.95,
      cd0: 0.024,
      oswaldE: 0.84,
      altitudeM: 5500,
    });
    return finalizeBreakChords(cfg);
  },

  // 5. Bayraktar Akıncı (L = 12.20 m, b = 20.00 m, drooped dolphin nose, gull wing, twin tractor turboprops)
  akinci() {
    const cfg = createDefaultConfig();
    const L = 12.20;
    cfg.ui.presetId = 'akinci';
    cfg.fuselage.length = L;
    cfg.fuselage.color = '#9aa0a6';
    cfg.fuselage.sections = buildSculptedSections12(L, [
      { xFrac: 0.0, z: -0.58, up: 0.02, dn: 0.02, ry: 0.025, shape: 'Ellipse' },
      { xFrac: 0.12, z: -0.18, up: 0.46, dn: 0.42, ry: 0.42, shape: 'Ellipse' },
      { xFrac: 0.28, z: 0.12, up: 0.64, dn: 0.50, ry: 0.54, shape: 'Pentagon', baseRatio: 0.70 },
      { xFrac: 0.50, z: 0.14, up: 0.62, dn: 0.48, ry: 0.50, shape: 'Pentagon', baseRatio: 0.72 },
      { xFrac: 0.75, z: 0.16, up: 0.40, dn: 0.36, ry: 0.34, shape: 'Ellipse' },
      { xFrac: 0.92, z: 0.18, up: 0.28, dn: 0.26, ry: 0.22, shape: 'Ellipse' },
      { xFrac: 1.0, z: 0.20, up: 0.22, dn: 0.20, ry: 0.16, shape: 'Ellipse' },
    ]);

    Object.assign(cfg.wing, {
      on: true,
      span: 20.00,
      rootChord: 1.65,
      taper: 0.44,
      sweep: 12,
      x: 4.55,
      z: 0.28,
      thickness: 0.18,
      airfoil: '2412',
      dihedral: -4,
      incidence: 2.0,
      color: '#9aa0a6',
      breakEnabled: true,
      breakSpan: 3.10,
      outboardTaper: 0.48,
      outboardSweep: 16,
      outboardThickness: 0.12,
      outboardDihedral: 6.5,
      controlSurfaces: {
        ...cfg.wing.controlSurfaces,
        flap: { ...cfg.wing.controlSurfaces.flap, length: 2.4, depth: 0.34, yPos: 0.9 },
        aileron: { ...cfg.wing.controlSurfaces.aileron, length: 3.4, depth: 0.26, yPos: 6.0 },
        slats: { ...cfg.wing.controlSurfaces.slats, enabled: false },
      },
    });
    Object.assign(cfg.wingFairing, {
      on: true,
      x: 4.85,
      y: 0,
      z: 0.28,
      innerL: 2.4,
      innerTh: 0.36,
      outerYExt: 0.6,
      color: '#9aa0a6',
    });
    Object.assign(cfg.horizontalTail, {
      on: true,
      span: 5.40,
      rootChord: 1.15,
      taper: 0.48,
      sweep: 24,
      x: 10.35,
      z: 0.26,
      thickness: 0.11,
      dihedral: 6,
      breakEnabled: false,
      color: '#9aa0a6',
      elevator: { ...cfg.horizontalTail.elevator, length: 1.8, depth: 0.28, yPos: 0.5 },
    });
    Object.assign(cfg.verticalTail, {
      on: true,
      fourVerticalTails: false,
      twoVerticalTails: false,
      distance: 0,
      height: 2.20,
      chord: 2.15,
      taper: 0.36,
      sweep: 42,
      x: 9.75,
      z: 0.42,
      thickness: 0.12,
      dihedral: 0,
      color: '#9aa0a6',
      breakEnabled: false,
      fairing: { ...cfg.verticalTail.fairing, on: true, x: 8.6, z: 0.42, innerL: 2.8, innerTh: 0.24, outerZExt: 0.28 },
      rudder: { ...cfg.verticalTail.rudder, length: 1.2, depth: 0.32, zPos: 0.5 },
    });
    Object.assign(cfg.cockpit, {
      on: false,
    });
    Object.assign(cfg.inlet, {
      on: true,
      type: 'chin',
      x: 1.55,
      yOffset: 0,
      z: -0.34,
      width: 0.42,
      height: 0.34,
      length: 0.9,
      lipSweep: 0,
      color: '#2e343a',
    });
    Object.assign(cfg.engines, {
      on: true,
      count: 2,
      placement: 'under-wing',
      x: 3.70,
      yOffset: 2.55,
      z: 0.14,
      length: 2.35,
      diameter: 0.62,
      inletRatio: 0.72,
      nozzleRatio: 0.56,
      nozzleLength: 0.35,
      showPylons: true,
      hasPropeller: true,
      propPosition: 'tractor',
      propDiameter: 2.25,
      propBlades: 3,
      color: '#6b727a',
    });
    Object.assign(cfg.performance, {
      mtowKg: 6000,
      fuelWeightKg: 1450,
      engineType: 'piston-prop',
      seaLevelThrustN: 24000,
      seaLevelPowerW: 1118550, // 2 x 750 hp
      clMaxClean: 1.48,
      clMaxTakeoff: 1.85,
      clMaxLanding: 2.15,
      cd0: 0.022,
      oswaldE: 0.85,
      altitudeM: 9000,
    });
    return finalizeBreakChords(cfg);
  },

  // 6. Bayraktar Kızılelma (jet-powered variant) (L = 14.50 m, b = 10.00 m, canards + delta wing + twin canted fins + DSI inlets)
  kizilelma() {
    const cfg = createDefaultConfig();
    const L = 14.50;
    cfg.ui.presetId = 'kizilelma';
    cfg.fuselage.length = L;
    cfg.fuselage.color = '#555d66';
    cfg.fuselage.sections = buildSculptedSections12(L, [
      { xFrac: 0.0, z: -0.08, up: 0.02, dn: 0.02, ry: 0.025, shape: 'Diamond' },
      { xFrac: 0.14, z: 0.0, up: 0.44, dn: 0.32, ry: 0.64, shape: 'Hexagon', baseRatio: 0.75, topRatio: 0.42 },
      { xFrac: 0.30, z: 0.04, up: 0.56, dn: 0.40, ry: 0.92, shape: 'Pentagon', baseRatio: 0.86 },
      { xFrac: 0.54, z: 0.06, up: 0.62, dn: 0.44, ry: 1.04, shape: 'Pentagon', baseRatio: 0.88 },
      { xFrac: 0.78, z: 0.08, up: 0.58, dn: 0.44, ry: 0.96, shape: 'Hexagon', baseRatio: 0.80, topRatio: 0.52 },
      { xFrac: 0.93, z: 0.08, up: 0.52, dn: 0.42, ry: 0.76, shape: 'Ellipse' },
      { xFrac: 1.0, z: 0.08, up: 0.46, dn: 0.42, ry: 0.54, shape: 'Ellipse' },
    ]);

    // Main cranked delta wing
    Object.assign(cfg.wing, {
      on: true,
      span: 10.00,
      rootChord: 5.20,
      taper: 0.22,
      sweep: 44,
      x: 6.20,
      z: 0.06,
      thickness: 0.22,
      airfoil: '2412',
      dihedral: 0,
      incidence: 1.0,
      color: '#555d66',
      breakEnabled: true,
      breakSpan: 2.15,
      outboardTaper: 0.34,
      outboardSweep: 34,
      outboardThickness: 0.12,
      controlSurfaces: {
        ...cfg.wing.controlSurfaces,
        flap: { ...cfg.wing.controlSurfaces.flap, length: 1.8, depth: 0.48, yPos: 1.1 },
        aileron: { ...cfg.wing.controlSurfaces.aileron, length: 1.6, depth: 0.38, yPos: 3.1 },
      },
    });
    Object.assign(cfg.wingFairing, {
      on: true,
      x: 6.8,
      y: 0.2,
      z: 0.06,
      innerL: 5.4,
      innerTh: 0.45,
      outerYExt: 0.65,
      color: '#555d66',
    });
    // Forward canard foreplanes represented cleanly via Horizontal Tail group placed forward
    Object.assign(cfg.horizontalTail, {
      on: true,
      span: 3.90,
      rootChord: 1.55,
      taper: 0.34,
      sweep: 44,
      x: 3.45,
      z: 0.14,
      thickness: 0.11,
      dihedral: 4,
      breakEnabled: false,
      color: '#555d66',
      elevator: { ...cfg.horizontalTail.elevator, length: 1.1, depth: 0.32, yPos: 0.7 },
    });
    // Twin outward-canted vertical tails
    Object.assign(cfg.verticalTail, {
      on: true,
      fourVerticalTails: false,
      twoVerticalTails: true,
      distance: 1.25,
      height: 1.88,
      chord: 2.35,
      taper: 0.36,
      sweep: 46,
      x: 11.45,
      z: 0.48,
      thickness: 0.14,
      dihedral: 24,
      color: '#555d66',
      breakEnabled: false,
      fairing: { ...cfg.verticalTail.fairing, on: false },
      rudder: { ...cfg.verticalTail.rudder, length: 1.1, depth: 0.35, zPos: 0.55 },
    });
    Object.assign(cfg.cockpit, {
      on: false,
    });
    Object.assign(cfg.inlet, {
      on: true,
      type: 'side',
      x: 4.55,
      yOffset: 0.72,
      z: 0.06,
      width: 0.56,
      height: 0.52,
      length: 3.4,
      lipSweep: 22,
      color: '#4e555e',
    });
    Object.assign(cfg.engines, {
      on: true,
      count: 1,
      placement: 'rear-fuselage',
      x: 12.2,
      yOffset: 0,
      z: 0.08,
      length: 2.0,
      diameter: 0.98,
      inletRatio: 0.92,
      nozzleRatio: 0.76,
      nozzleLength: 0.62,
      showPylons: false,
      hasPropeller: false,
      color: '#3c4046',
    });
    Object.assign(cfg.performance, {
      mtowKg: 8500,
      fuelWeightKg: 2600,
      engineType: 'turbofan',
      seaLevelThrustN: 42000,
      clMaxClean: 1.36,
      clMaxTakeoff: 1.75,
      clMaxLanding: 2.05,
      cd0: 0.019,
      oswaldE: 0.82,
      altitudeM: 9000,
    });
    return finalizeBreakChords(cfg);
  },

  // 7. Schiebel Camcopter S-100 (Fuselage L = 3.11 m, Main rotor D = 3.40 m, 2-blade main & tail rotors, skids)
  s100() {
    const cfg = createDefaultConfig();
    const L = 3.11;
    cfg.ui.presetId = 's100';
    cfg.fuselage.length = L;
    cfg.fuselage.color = '#d5d8dc';
    cfg.fuselage.sections = buildSculptedSections12(L, [
      { xFrac: 0.0, z: -0.08, up: 0.02, dn: 0.02, ry: 0.02, shape: 'Ellipse' },
      { xFrac: 0.14, z: -0.02, up: 0.34, dn: 0.28, ry: 0.28, shape: 'Ellipse' },
      { xFrac: 0.32, z: 0.04, up: 0.44, dn: 0.34, ry: 0.32, shape: 'Pentagon', baseRatio: 0.72 },
      { xFrac: 0.48, z: 0.08, up: 0.40, dn: 0.28, ry: 0.28, shape: 'Ellipse' },
      { xFrac: 0.62, z: 0.14, up: 0.14, dn: 0.12, ry: 0.11, shape: 'Ellipse' },
      { xFrac: 0.85, z: 0.16, up: 0.09, dn: 0.08, ry: 0.075, shape: 'Ellipse' },
      { xFrac: 1.0, z: 0.17, up: 0.07, dn: 0.07, ry: 0.06, shape: 'Ellipse' },
    ]);

    cfg.wing.on = false;
    cfg.wingFairing.on = false;
    Object.assign(cfg.horizontalTail, {
      on: true,
      span: 0.82,
      rootChord: 0.22,
      taper: 0.75,
      sweep: 6,
      x: 2.74,
      z: 0.15,
      thickness: 0.03,
      dihedral: 0,
      breakEnabled: false,
      color: '#d5d8dc',
    });
    Object.assign(cfg.verticalTail, {
      on: true,
      fourVerticalTails: false,
      twoVerticalTails: false,
      distance: 0,
      height: 0.48,
      chord: 0.32,
      taper: 0.55,
      sweep: 28,
      x: 2.72,
      z: 0.16,
      thickness: 0.03,
      dihedral: 0,
      color: '#d5d8dc',
      breakEnabled: false,
      fairing: { ...cfg.verticalTail.fairing, on: false },
    });
    cfg.cockpit.on = false;
    Object.assign(cfg.inlet, {
      on: true,
      type: 'chin',
      x: 0.48,
      yOffset: 0,
      z: -0.22,
      width: 0.22,
      height: 0.20,
      length: 0.35,
      lipSweep: 0,
      color: '#2b3036',
    });
    Object.assign(cfg.engines, {
      on: true,
      count: 1,
      placement: 'rear-fuselage',
      x: 0.88,
      yOffset: 0,
      z: 0.26,
      length: 0.72,
      diameter: 0.28,
      inletRatio: 0.78,
      nozzleRatio: 0.60,
      nozzleLength: 0.18,
      showPylons: false,
      hasPropeller: false,
      color: '#63686f',
    });
    Object.assign(cfg.rotor, {
      on: true,
      mainRotorDiameter: 3.40,
      mainBladeCount: 2,
      mainBladeChord: 0.14,
      mastX: 1.12,
      mastZ: 0.42,
      mastHeight: 0.32,
      tailRotorDiameter: 0.62,
      tailBladeCount: 2,
      tailRotorX: 2.98,
      tailRotorY: 0.11,
      tailRotorZ: 0.18,
      skidsOn: true,
      skidWidth: 1.12,
      skidLength: 1.55,
      skidDrop: 0.38,
      color: '#343940',
    });
    Object.assign(cfg.performance, {
      mtowKg: 200,
      fuelWeightKg: 57,
      engineType: 'piston-prop',
      seaLevelThrustN: 2600,
      seaLevelPowerW: 41000, // 55 hp rotary
      clMaxClean: 1.25,
      clMaxTakeoff: 1.4,
      clMaxLanding: 1.4,
      cd0: 0.042,
      oswaldE: 0.76,
      altitudeM: 1500,
    });
    return finalizeBreakChords(cfg);
  },

  // 8. MQ-8C Fire Scout (Fuselage L = 10.60 m, Main rotor D = 10.67 m, 4-blade main rotor, Bell 407 fuselage)
  mq8c() {
    const cfg = createDefaultConfig();
    const L = 10.60;
    cfg.ui.presetId = 'mq8c';
    cfg.fuselage.length = L;
    cfg.fuselage.color = '#87919b';
    cfg.fuselage.sections = buildSculptedSections12(L, [
      { xFrac: 0.0, z: -0.22, up: 0.02, dn: 0.02, ry: 0.03, shape: 'Ellipse' },
      { xFrac: 0.12, z: 0.05, up: 0.56, dn: 0.42, ry: 0.56, shape: 'Ellipse' },
      { xFrac: 0.28, z: 0.18, up: 0.78, dn: 0.54, ry: 0.76, shape: 'Pentagon', baseRatio: 0.76 },
      { xFrac: 0.44, z: 0.22, up: 0.72, dn: 0.48, ry: 0.68, shape: 'Pentagon', baseRatio: 0.72 },
      { xFrac: 0.54, z: 0.34, up: 0.26, dn: 0.22, ry: 0.24, shape: 'Ellipse' },
      { xFrac: 0.84, z: 0.38, up: 0.16, dn: 0.14, ry: 0.15, shape: 'Ellipse' },
      { xFrac: 1.0, z: 0.40, up: 0.12, dn: 0.12, ry: 0.11, shape: 'Ellipse' },
    ]);

    cfg.wing.on = false;
    cfg.wingFairing.on = false;
    Object.assign(cfg.horizontalTail, {
      on: true,
      span: 2.25,
      rootChord: 0.52,
      taper: 0.78,
      sweep: 4,
      x: 8.85,
      z: 0.38,
      thickness: 0.06,
      dihedral: 0,
      breakEnabled: false,
      color: '#87919b',
    });
    Object.assign(cfg.verticalTail, {
      on: true,
      fourVerticalTails: false,
      twoVerticalTails: false,
      distance: 0,
      height: 1.25,
      chord: 0.92,
      taper: 0.42,
      sweep: 34,
      x: 9.55,
      z: 0.34,
      thickness: 0.08,
      dihedral: 0,
      color: '#87919b',
      breakEnabled: false,
      fairing: { ...cfg.verticalTail.fairing, on: false },
    });
    Object.assign(cfg.cockpit, {
      on: true,
      x: 0.65,
      length: 2.25,
      bulb: 0.32,
      bulbPos: 0.42,
      edgeWidth: 0.78,
      endPull: 0.85,
      color: '#34414f',
    });
    cfg.inlet.on = false;
    // Dorsal Rolls-Royce turboshaft cowling
    Object.assign(cfg.engines, {
      on: true,
      count: 1,
      placement: 'rear-fuselage',
      x: 2.85,
      yOffset: 0,
      z: 0.86,
      length: 2.15,
      diameter: 0.58,
      inletRatio: 0.78,
      nozzleRatio: 0.65,
      nozzleLength: 0.42,
      showPylons: false,
      hasPropeller: false,
      color: '#5f6770',
    });
    Object.assign(cfg.rotor, {
      on: true,
      mainRotorDiameter: 10.67,
      mainBladeCount: 4,
      mainBladeChord: 0.27,
      mastX: 3.45,
      mastZ: 0.94,
      mastHeight: 0.54,
      tailRotorDiameter: 1.65,
      tailBladeCount: 2,
      tailRotorX: 10.22,
      tailRotorY: 0.25,
      tailRotorZ: 0.56,
      skidsOn: true,
      skidWidth: 2.24,
      skidLength: 3.85,
      skidDrop: 0.64,
      color: '#32373d',
    });
    Object.assign(cfg.performance, {
      mtowKg: 2721,
      fuelWeightKg: 650,
      engineType: 'piston-prop',
      seaLevelThrustN: 26000,
      seaLevelPowerW: 606000, // 813 shp
      clMaxClean: 1.25,
      clMaxTakeoff: 1.4,
      clMaxLanding: 1.4,
      cd0: 0.036,
      oswaldE: 0.78,
      altitudeM: 2500,
    });
    return finalizeBreakChords(cfg);
  },

  // 9. Schleicher ASW 27 (L = 6.55 m, b = 15.00 m Standard Class Sailplane, T-tail, unpowered)
  asw27() {
    const cfg = createDefaultConfig();
    const L = 6.55;
    cfg.ui.presetId = 'asw27';
    cfg.fuselage.length = L;
    cfg.fuselage.color = '#f4f6f8';
    cfg.fuselage.sections = buildSculptedSections12(L, [
      { xFrac: 0.0, z: -0.08, up: 0.015, dn: 0.015, ry: 0.02, shape: 'Ellipse' },
      { xFrac: 0.14, z: -0.02, up: 0.24, dn: 0.20, ry: 0.24, shape: 'Ellipse' },
      { xFrac: 0.30, z: 0.04, up: 0.34, dn: 0.28, ry: 0.30, shape: 'Ellipse' },
      { xFrac: 0.45, z: 0.06, up: 0.32, dn: 0.26, ry: 0.27, shape: 'Ellipse' },
      { xFrac: 0.58, z: 0.08, up: 0.16, dn: 0.15, ry: 0.13, shape: 'Ellipse' },
      { xFrac: 0.85, z: 0.11, up: 0.11, dn: 0.11, ry: 0.085, shape: 'Ellipse' },
      { xFrac: 1.0, z: 0.13, up: 0.09, dn: 0.09, ry: 0.07, shape: 'Ellipse' },
    ]);

    Object.assign(cfg.wing, {
      on: true,
      span: 15.00,
      rootChord: 0.68,
      taper: 0.56,
      sweep: 1.5,
      x: 2.15,
      z: 0.12,
      thickness: 0.095,
      airfoil: '2412',
      dihedral: 2.5,
      incidence: 1.5,
      color: '#f4f6f8',
      breakEnabled: true,
      breakSpan: 4.50,
      outboardTaper: 0.45,
      outboardSweep: 4.5,
      outboardThickness: 0.065,
      outboardDihedral: 4.5,
      controlSurfaces: {
        ...cfg.wing.controlSurfaces,
        flap: { ...cfg.wing.controlSurfaces.flap, length: 2.8, depth: 0.14, yPos: 0.45 },
        aileron: { ...cfg.wing.controlSurfaces.aileron, length: 2.8, depth: 0.11, yPos: 4.5 },
        slats: { ...cfg.wing.controlSurfaces.slats, enabled: false },
      },
    });
    Object.assign(cfg.wingFairing, {
      on: true,
      x: 2.25,
      y: 0,
      z: 0.12,
      innerL: 0.95,
      innerTh: 0.16,
      outerYExt: 0.3,
      color: '#f4f6f8',
    });
    // T-tail high on fin tip
    Object.assign(cfg.horizontalTail, {
      on: true,
      span: 2.32,
      rootChord: 0.42,
      taper: 0.60,
      sweep: 6,
      x: 5.95,
      z: 1.18,
      thickness: 0.045,
      dihedral: 0,
      breakEnabled: false,
      color: '#f4f6f8',
      elevator: { ...cfg.horizontalTail.elevator, length: 0.9, depth: 0.12, yPos: 0.15 },
    });
    Object.assign(cfg.verticalTail, {
      on: true,
      fourVerticalTails: false,
      twoVerticalTails: false,
      distance: 0,
      height: 1.12,
      chord: 0.72,
      taper: 0.58,
      sweep: 22,
      x: 5.75,
      z: 0.12,
      thickness: 0.06,
      dihedral: 0,
      color: '#f4f6f8',
      breakEnabled: false,
      fairing: { ...cfg.verticalTail.fairing, on: false },
      rudder: { ...cfg.verticalTail.rudder, length: 0.95, depth: 0.18, zPos: 0.12 },
    });
    Object.assign(cfg.cockpit, {
      on: true,
      x: 0.78,
      length: 1.65,
      bulb: 0.25,
      bulbPos: 0.42,
      edgeWidth: 0.80,
      endPull: 0.9,
      color: '#3c5268',
    });
    cfg.inlet.on = false;
    Object.assign(cfg.engines, {
      on: false,
      count: 0,
      hasPropeller: false,
    });
    cfg.rotor.on = false;
    Object.assign(cfg.performance, {
      mtowKg: 500,
      fuelWeightKg: 0,
      engineType: 'glider',
      seaLevelThrustN: 0,
      seaLevelPowerW: 0,
      clMaxClean: 1.48,
      clMaxTakeoff: 1.65,
      clMaxLanding: 1.85,
      cd0: 0.011,
      oswaldE: 0.92,
      altitudeM: 2000,
    });
    return finalizeBreakChords(cfg);
  },

  // 10. Schempp-Hirth Nimbus-4 (L = 7.83 m, b = 26.50 m Open Class Sailplane, T-tail, unpowered)
  nimbus4() {
    const cfg = createDefaultConfig();
    const L = 7.83;
    cfg.ui.presetId = 'nimbus4';
    cfg.fuselage.length = L;
    cfg.fuselage.color = '#f4f6f8';
    cfg.fuselage.sections = buildSculptedSections12(L, [
      { xFrac: 0.0, z: -0.08, up: 0.015, dn: 0.015, ry: 0.02, shape: 'Ellipse' },
      { xFrac: 0.13, z: -0.02, up: 0.25, dn: 0.22, ry: 0.25, shape: 'Ellipse' },
      { xFrac: 0.29, z: 0.04, up: 0.36, dn: 0.30, ry: 0.32, shape: 'Ellipse' },
      { xFrac: 0.44, z: 0.06, up: 0.34, dn: 0.28, ry: 0.28, shape: 'Ellipse' },
      { xFrac: 0.56, z: 0.09, up: 0.17, dn: 0.16, ry: 0.135, shape: 'Ellipse' },
      { xFrac: 0.85, z: 0.12, up: 0.12, dn: 0.11, ry: 0.09, shape: 'Ellipse' },
      { xFrac: 1.0, z: 0.14, up: 0.10, dn: 0.09, ry: 0.075, shape: 'Ellipse' },
    ]);

    Object.assign(cfg.wing, {
      on: true,
      span: 26.50,
      rootChord: 0.84,
      taper: 0.52,
      sweep: 1.5,
      x: 2.38,
      z: 0.14,
      thickness: 0.11,
      airfoil: '2412',
      dihedral: 2.2,
      incidence: 1.5,
      color: '#f4f6f8',
      breakEnabled: true,
      breakSpan: 7.80,
      outboardTaper: 0.40,
      outboardSweep: 4.5,
      outboardThickness: 0.065,
      outboardDihedral: 4.8,
      controlSurfaces: {
        ...cfg.wing.controlSurfaces,
        flap: { ...cfg.wing.controlSurfaces.flap, length: 4.8, depth: 0.15, yPos: 0.55 },
        aileron: { ...cfg.wing.controlSurfaces.aileron, length: 5.0, depth: 0.12, yPos: 8.1 },
        slats: { ...cfg.wing.controlSurfaces.slats, enabled: false },
      },
    });
    Object.assign(cfg.wingFairing, {
      on: true,
      x: 2.5,
      y: 0,
      z: 0.14,
      innerL: 1.1,
      innerTh: 0.18,
      outerYExt: 0.4,
      color: '#f4f6f8',
    });
    Object.assign(cfg.horizontalTail, {
      on: true,
      span: 2.85,
      rootChord: 0.48,
      taper: 0.58,
      sweep: 6,
      x: 7.15,
      z: 1.34,
      thickness: 0.05,
      dihedral: 0,
      breakEnabled: false,
      color: '#f4f6f8',
      elevator: { ...cfg.horizontalTail.elevator, length: 1.1, depth: 0.13, yPos: 0.2 },
    });
    Object.assign(cfg.verticalTail, {
      on: true,
      fourVerticalTails: false,
      twoVerticalTails: false,
      distance: 0,
      height: 1.28,
      chord: 0.84,
      taper: 0.56,
      sweep: 24,
      x: 6.90,
      z: 0.14,
      thickness: 0.065,
      dihedral: 0,
      color: '#f4f6f8',
      breakEnabled: false,
      fairing: { ...cfg.verticalTail.fairing, on: false },
      rudder: { ...cfg.verticalTail.rudder, length: 1.1, depth: 0.20, zPos: 0.14 },
    });
    Object.assign(cfg.cockpit, {
      on: true,
      x: 0.88,
      length: 1.98,
      bulb: 0.27,
      bulbPos: 0.40,
      edgeWidth: 0.82,
      endPull: 0.9,
      color: '#3c5268',
    });
    cfg.inlet.on = false;
    Object.assign(cfg.engines, {
      on: false,
      count: 0,
      hasPropeller: false,
    });
    cfg.rotor.on = false;
    Object.assign(cfg.performance, {
      mtowKg: 750,
      fuelWeightKg: 0,
      engineType: 'glider',
      seaLevelThrustN: 0,
      seaLevelPowerW: 0,
      clMaxClean: 1.52,
      clMaxTakeoff: 1.70,
      clMaxLanding: 1.90,
      cd0: 0.010,
      oswaldE: 0.94,
      altitudeM: 2500,
    });
    return finalizeBreakChords(cfg);
  },

  baseline() {
    return createDefaultConfig();
  },
};

/**
 * Look up preset metadata by ID.
 * @param {string} id
 */
export function getPresetById(id) {
  for (const grp of AIRCRAFT_PRESET_GROUPS) {
    for (const item of grp.items) {
      if (item.id === id) return item;
    }
  }
  return { id: 'f16', name: 'F-16 Fighting Falcon' };
}

/**
 * Build a complete parametric configuration for the requested preset ID.
 * @param {string} [id='f16']
 * @returns {any}
 */
export function createPresetConfig(id = 'f16') {
  const fn = PRESET_BUILDERS[id] || PRESET_BUILDERS.f16;
  return fn();
}
