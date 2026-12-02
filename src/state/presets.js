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
    label: 'Large / Military VTOL ↔ Fixed-Wing',
    items: [
      { id: 'v22', name: 'Bell Boeing V-22 Osprey' },
      { id: 'f35b', name: 'Lockheed Martin F-35B Lightning II' },
      { id: 'v280', name: 'Bell V-280 Valor' },
      { id: 'aw609', name: 'Leonardo AW609' },
      { id: 'xv15', name: 'Bell XV-15' },
    ],
  },
  {
    label: 'Medium / Experimental Tilt-Wing',
    items: [
      { id: 'cl84', name: 'Canadair CL-84 Dynavert' },
      { id: 'xc142', name: 'LTV XC-142' },
    ],
  },
  {
    label: 'Small Hybrid VTOL Fixed-Wing Drones',
    items: [
      { id: 'wingtra', name: 'WingtraOne (Tailsitter)' },
      { id: 'trinity', name: 'Quantum Systems Trinity F90+' },
      { id: 'deltaquad', name: 'DeltaQuad Pro / Baby Shark VTOL' },
    ],
  },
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

  // ===========================================================================
  // VERSION 5: VTOL <-> Fixed-Wing Transition Aircraft (10 Models)
  // ===========================================================================

  // 11. Bell Boeing V-22 Osprey (L = 17.48 m, Wing b = 14.00 m, Rotor D = 11.61 m, H-tail)
  v22() {
    const cfg = createDefaultConfig();
    const L = 17.48;
    cfg.ui.presetId = 'v22';
    cfg.fuselage.length = L;
    cfg.fuselage.color = '#7b838c';
    cfg.fuselage.sections = buildSculptedSections12(L, [
      { xFrac: 0.0, z: -0.18, up: 0.03, dn: 0.03, ry: 0.04, shape: 'Ellipse' },
      { xFrac: 0.08, z: -0.04, up: 0.65, dn: 0.56, ry: 0.72, shape: 'Hexagon', baseRatio: 0.75, topRatio: 0.45 },
      { xFrac: 0.22, z: 0.14, up: 1.05, dn: 0.85, ry: 1.18, shape: 'Hexagon', baseRatio: 0.84, topRatio: 0.58 },
      { xFrac: 0.50, z: 0.16, up: 1.10, dn: 0.86, ry: 1.24, shape: 'Rectangle', baseRatio: 0.90 },
      { xFrac: 0.72, z: 0.30, up: 0.90, dn: 0.65, ry: 1.02, shape: 'Hexagon', baseRatio: 0.80, topRatio: 0.62 },
      { xFrac: 0.88, z: 0.52, up: 0.54, dn: 0.46, ry: 0.68, shape: 'Ellipse' },
      { xFrac: 1.0, z: 0.62, up: 0.34, dn: 0.32, ry: 0.44, shape: 'Ellipse' },
    ]);

    Object.assign(cfg.wing, {
      on: true,
      span: 14.00,
      rootChord: 2.55,
      taper: 0.86,
      sweep: -4,
      x: 6.20,
      z: 0.82,
      thickness: 0.42,
      airfoil: '2412',
      dihedral: 3.5,
      incidence: 2.0,
      color: '#7b838c',
      breakEnabled: false,
      controlSurfaces: {
        ...cfg.wing.controlSurfaces,
        flap: { ...cfg.wing.controlSurfaces.flap, length: 2.8, depth: 0.55, yPos: 1.3 },
        aileron: { ...cfg.wing.controlSurfaces.aileron, length: 2.4, depth: 0.48, yPos: 4.1 },
        slats: { ...cfg.wing.controlSurfaces.slats, enabled: false },
      },
    });
    Object.assign(cfg.wingFairing, {
      on: true,
      x: 6.1,
      y: 0.2,
      z: 0.82,
      innerL: 3.4,
      innerTh: 0.52,
      outerYExt: 0.65,
      color: '#7b838c',
    });
    // Signature H-tail
    Object.assign(cfg.horizontalTail, {
      on: true,
      span: 5.64,
      rootChord: 1.65,
      taper: 0.88,
      sweep: 2,
      x: 15.10,
      z: 0.78,
      thickness: 0.16,
      dihedral: 0,
      breakEnabled: false,
      color: '#7b838c',
      elevator: { ...cfg.horizontalTail.elevator, length: 2.1, depth: 0.42, yPos: 0.45 },
    });
    Object.assign(cfg.verticalTail, {
      on: true,
      fourVerticalTails: false,
      twoVerticalTails: true,
      distance: 5.56,
      height: 2.55,
      chord: 2.05,
      taper: 0.72,
      sweep: 24,
      x: 14.85,
      z: 0.18,
      thickness: 0.16,
      dihedral: 0,
      color: '#7b838c',
      breakEnabled: false,
      fairing: { ...cfg.verticalTail.fairing, on: false },
      rudder: { ...cfg.verticalTail.rudder, length: 1.4, depth: 0.45, zPos: 0.4 },
    });
    Object.assign(cfg.cockpit, {
      on: true,
      x: 1.15,
      length: 2.55,
      bulb: 0.34,
      bulbPos: 0.38,
      edgeWidth: 0.88,
      endPull: 0.8,
      color: '#3f5266',
    });
    // Lower fuselage landing-gear sponson pods
    Object.assign(cfg.inlet, {
      on: true,
      type: 'side',
      x: 5.8,
      yOffset: 1.38,
      z: -0.45,
      width: 0.56,
      height: 0.56,
      length: 4.8,
      lipSweep: 14,
      color: '#6e7680',
    });
    Object.assign(cfg.engines, {
      on: false,
      count: 2,
      hasPropeller: false,
    });
    cfg.rotor.on = false;
    Object.assign(cfg.vtol, {
      on: true,
      mode: 'tiltrotor',
      transitionDeg: 90,
      animating: false,
      proprotorDiameter: 11.61,
      bladeCount: 3,
      bladeChord: 0.58,
      nacelleX: 6.75,
      nacelleY: 7.00,
      nacelleZ: 1.24,
      nacelleLength: 3.65,
      nacelleDiameter: 1.22,
      tiltNacelleBody: true,
      color: '#2e333a',
    });
    Object.assign(cfg.performance, {
      mtowKg: 23859,
      fuelWeightKg: 5400,
      engineType: 'piston-prop',
      seaLevelThrustN: 245000,
      seaLevelPowerW: 9172000, // 2 x 6,150 shp
      clMaxClean: 1.45,
      clMaxTakeoff: 1.85,
      clMaxLanding: 2.10,
      cd0: 0.028,
      oswaldE: 0.80,
      altitudeM: 4500,
    });
    return finalizeBreakChords(cfg);
  },

  // 12. Lockheed Martin F-35B Lightning II (STOVL: Dorsal Lift Fan + Hinged Door + 3BSM Swivel Nozzle)
  f35b() {
    const cfg = PRESET_BUILDERS.f35();
    cfg.ui.presetId = 'f35b';
    cfg.fuselage.length = 15.60;
    cfg.fuselage.color = '#6b737c';
    // Shorter STOVL canopy to clear the dorsal lift-fan bay behind the cockpit
    Object.assign(cfg.cockpit, {
      on: true,
      x: 2.10,
      length: 2.65,
      bulb: 0.46,
      bulbPos: 0.36,
      edgeWidth: 0.78,
      endPull: 0.85,
      color: '#7c6b3d',
    });
    // Core engine barrel terminates before 3-bearing swivel nozzle
    Object.assign(cfg.engines, {
      on: true,
      count: 1,
      placement: 'rear-fuselage',
      x: 11.95,
      yOffset: 0,
      z: 0.08,
      length: 1.55,
      diameter: 1.26,
      inletRatio: 0.94,
      nozzleRatio: 0.92,
      nozzleLength: 0.08,
      showPylons: false,
      hasPropeller: false,
      color: '#50565d',
    });
    Object.assign(cfg.vtol, {
      on: true,
      mode: 'stovl',
      transitionDeg: 90,
      animating: false,
      liftFanX: 5.75,
      liftFanZ: 0.08,
      liftFanDiameter: 1.34,
      swivelNozzleX: 13.45,
      swivelNozzleZ: 0.08,
      swivelNozzleDiameter: 1.24,
      color: '#2a2e33',
    });
    Object.assign(cfg.performance, {
      mtowKg: 27200,
      fuelWeightKg: 6125,
      engineType: 'turbofan',
      seaLevelThrustN: 182400, // STOVL vertical thrust system
      clMaxClean: 1.32,
      clMaxTakeoff: 1.72,
      clMaxLanding: 2.02,
      cd0: 0.020,
      oswaldE: 0.82,
      altitudeM: 3000,
    });
    return finalizeBreakChords(cfg);
  },

  // 13. Bell V-280 Valor (L = 15.40 m, b = 15.20 m, Rotor D = 10.67 m, V-tail, fixed rear engines + tilting proprotors)
  v280() {
    const cfg = createDefaultConfig();
    const L = 15.40;
    cfg.ui.presetId = 'v280';
    cfg.fuselage.length = L;
    cfg.fuselage.color = '#606870';
    cfg.fuselage.sections = buildSculptedSections12(L, [
      { xFrac: 0.0, z: -0.14, up: 0.02, dn: 0.02, ry: 0.03, shape: 'Ellipse' },
      { xFrac: 0.12, z: -0.02, up: 0.56, dn: 0.44, ry: 0.64, shape: 'Pentagon', baseRatio: 0.72 },
      { xFrac: 0.28, z: 0.08, up: 0.82, dn: 0.58, ry: 0.94, shape: 'Hexagon', baseRatio: 0.82, topRatio: 0.52 },
      { xFrac: 0.50, z: 0.10, up: 0.80, dn: 0.56, ry: 0.90, shape: 'Hexagon', baseRatio: 0.80, topRatio: 0.50 },
      { xFrac: 0.66, z: 0.26, up: 0.36, dn: 0.28, ry: 0.38, shape: 'Ellipse' },
      { xFrac: 0.86, z: 0.34, up: 0.24, dn: 0.20, ry: 0.24, shape: 'Ellipse' },
      { xFrac: 1.0, z: 0.38, up: 0.16, dn: 0.14, ry: 0.14, shape: 'Ellipse' },
    ]);

    Object.assign(cfg.wing, {
      on: true,
      span: 15.20,
      rootChord: 2.15,
      taper: 0.86,
      sweep: -2,
      x: 5.55,
      z: 0.72,
      thickness: 0.34,
      airfoil: '2412',
      dihedral: 2.0,
      incidence: 2.0,
      color: '#606870',
      breakEnabled: false,
      controlSurfaces: {
        ...cfg.wing.controlSurfaces,
        flap: { ...cfg.wing.controlSurfaces.flap, length: 2.6, depth: 0.45, yPos: 1.1 },
        aileron: { ...cfg.wing.controlSurfaces.aileron, length: 2.5, depth: 0.40, yPos: 4.4 },
        slats: { ...cfg.wing.controlSurfaces.slats, enabled: false },
      },
    });
    Object.assign(cfg.wingFairing, {
      on: true,
      x: 5.5,
      y: 0.15,
      z: 0.72,
      innerL: 2.8,
      innerTh: 0.42,
      outerYExt: 0.6,
      color: '#606870',
    });
    // Signature V-tail (upward +34 deg dihedral, no separate central vertical fin)
    Object.assign(cfg.horizontalTail, {
      on: true,
      span: 5.15,
      rootChord: 1.48,
      taper: 0.56,
      sweep: 24,
      x: 13.05,
      z: 0.48,
      thickness: 0.14,
      dihedral: 34,
      breakEnabled: false,
      color: '#606870',
      elevator: { ...cfg.horizontalTail.elevator, length: 1.8, depth: 0.38, yPos: 0.4 },
    });
    cfg.verticalTail.on = false;
    Object.assign(cfg.cockpit, {
      on: true,
      x: 1.05,
      length: 2.45,
      bulb: 0.32,
      bulbPos: 0.38,
      edgeWidth: 0.86,
      endPull: 0.8,
      color: '#344250',
    });
    cfg.inlet.on = false;
    Object.assign(cfg.engines, {
      on: false,
      count: 2,
      hasPropeller: false,
    });
    cfg.rotor.on = false;
    Object.assign(cfg.vtol, {
      on: true,
      mode: 'tiltrotor',
      transitionDeg: 90,
      animating: false,
      proprotorDiameter: 10.67,
      bladeCount: 3,
      bladeChord: 0.52,
      nacelleX: 6.15,
      nacelleY: 7.60,
      nacelleZ: 0.98,
      nacelleLength: 3.15,
      nacelleDiameter: 1.06,
      tiltNacelleBody: false, // V-280 fixed turboshaft nacelles + tilting proprotor hubs!
      color: '#282d33',
    });
    Object.assign(cfg.performance, {
      mtowKg: 14000,
      fuelWeightKg: 2900,
      engineType: 'piston-prop',
      seaLevelThrustN: 170000,
      seaLevelPowerW: 7457000, // 2 x 5,000 shp
      clMaxClean: 1.42,
      clMaxTakeoff: 1.82,
      clMaxLanding: 2.05,
      cd0: 0.025,
      oswaldE: 0.82,
      altitudeM: 4500,
    });
    return finalizeBreakChords(cfg);
  },

  // 14. Leonardo AW609 (Civil Tiltrotor: L = 13.40 m, Wing b = 11.70 m, Rotor D = 7.92 m, T-tail)
  aw609() {
    const cfg = createDefaultConfig();
    const L = 13.40;
    cfg.ui.presetId = 'aw609';
    cfg.fuselage.length = L;
    cfg.fuselage.color = '#f0f3f6';
    cfg.fuselage.sections = buildSculptedSections12(L, [
      { xFrac: 0.0, z: -0.18, up: 0.02, dn: 0.02, ry: 0.03, shape: 'Ellipse' },
      { xFrac: 0.12, z: -0.02, up: 0.54, dn: 0.42, ry: 0.58, shape: 'Ellipse' },
      { xFrac: 0.28, z: 0.08, up: 0.80, dn: 0.62, ry: 0.82, shape: 'Ellipse' },
      { xFrac: 0.52, z: 0.10, up: 0.78, dn: 0.60, ry: 0.80, shape: 'Ellipse' },
      { xFrac: 0.72, z: 0.16, up: 0.50, dn: 0.42, ry: 0.46, shape: 'Ellipse' },
      { xFrac: 0.88, z: 0.24, up: 0.28, dn: 0.24, ry: 0.26, shape: 'Ellipse' },
      { xFrac: 1.0, z: 0.30, up: 0.18, dn: 0.16, ry: 0.16, shape: 'Ellipse' },
    ]);

    Object.assign(cfg.wing, {
      on: true,
      span: 11.70,
      rootChord: 1.78,
      taper: 0.78,
      sweep: -4,
      x: 5.20,
      z: 0.68,
      thickness: 0.26,
      airfoil: '2412',
      dihedral: 2.5,
      incidence: 2.0,
      color: '#f0f3f6',
      breakEnabled: false,
      controlSurfaces: {
        ...cfg.wing.controlSurfaces,
        flap: { ...cfg.wing.controlSurfaces.flap, length: 2.1, depth: 0.36, yPos: 0.9 },
        aileron: { ...cfg.wing.controlSurfaces.aileron, length: 1.9, depth: 0.30, yPos: 3.3 },
        slats: { ...cfg.wing.controlSurfaces.slats, enabled: false },
      },
    });
    Object.assign(cfg.wingFairing, {
      on: true,
      x: 5.1,
      y: 0.1,
      z: 0.68,
      innerL: 2.3,
      innerTh: 0.34,
      outerYExt: 0.5,
      color: '#f0f3f6',
    });
    // Signature T-tail
    Object.assign(cfg.horizontalTail, {
      on: true,
      span: 4.65,
      rootChord: 1.15,
      taper: 0.62,
      sweep: 16,
      x: 11.90,
      z: 2.36,
      thickness: 0.11,
      dihedral: 0,
      breakEnabled: false,
      color: '#f0f3f6',
      elevator: { ...cfg.horizontalTail.elevator, length: 1.6, depth: 0.28, yPos: 0.3 },
    });
    Object.assign(cfg.verticalTail, {
      on: true,
      fourVerticalTails: false,
      twoVerticalTails: false,
      distance: 0,
      height: 2.15,
      chord: 1.85,
      taper: 0.54,
      sweep: 36,
      x: 10.95,
      z: 0.34,
      thickness: 0.14,
      dihedral: 0,
      color: '#f0f3f6',
      breakEnabled: false,
      fairing: { ...cfg.verticalTail.fairing, on: false },
      rudder: { ...cfg.verticalTail.rudder, length: 1.2, depth: 0.36, zPos: 0.35 },
    });
    Object.assign(cfg.cockpit, {
      on: true,
      x: 1.15,
      length: 2.15,
      bulb: 0.28,
      bulbPos: 0.38,
      edgeWidth: 0.84,
      endPull: 0.8,
      color: '#3b5066',
    });
    cfg.inlet.on = false;
    Object.assign(cfg.engines, {
      on: false,
      count: 2,
      hasPropeller: false,
    });
    cfg.rotor.on = false;
    Object.assign(cfg.vtol, {
      on: true,
      mode: 'tiltrotor',
      transitionDeg: 90,
      animating: false,
      proprotorDiameter: 7.92,
      bladeCount: 3,
      bladeChord: 0.42,
      nacelleX: 5.55,
      nacelleY: 5.85,
      nacelleZ: 0.94,
      nacelleLength: 2.55,
      nacelleDiameter: 0.84,
      tiltNacelleBody: true,
      color: '#313740',
    });
    Object.assign(cfg.performance, {
      mtowKg: 8165,
      fuelWeightKg: 1250,
      engineType: 'piston-prop',
      seaLevelThrustN: 88000,
      seaLevelPowerW: 2893000, // 2 x 1,940 shp PT6C-67A
      clMaxClean: 1.44,
      clMaxTakeoff: 1.80,
      clMaxLanding: 2.05,
      cd0: 0.024,
      oswaldE: 0.83,
      altitudeM: 7600,
    });
    return finalizeBreakChords(cfg);
  },

  // 15. Bell XV-15 (Experimental Tiltrotor: L = 12.83 m, Wing b = 9.80 m, Rotor D = 7.62 m, H-tail)
  xv15() {
    const cfg = createDefaultConfig();
    const L = 12.83;
    cfg.ui.presetId = 'xv15';
    cfg.fuselage.length = L;
    cfg.fuselage.color = '#e3e7ec';
    cfg.fuselage.sections = buildSculptedSections12(L, [
      { xFrac: 0.0, z: -0.14, up: 0.02, dn: 0.02, ry: 0.03, shape: 'Ellipse' },
      { xFrac: 0.14, z: -0.02, up: 0.48, dn: 0.36, ry: 0.52, shape: 'Ellipse' },
      { xFrac: 0.32, z: 0.06, up: 0.66, dn: 0.48, ry: 0.66, shape: 'Ellipse' },
      { xFrac: 0.52, z: 0.08, up: 0.64, dn: 0.46, ry: 0.62, shape: 'Ellipse' },
      { xFrac: 0.72, z: 0.14, up: 0.38, dn: 0.32, ry: 0.36, shape: 'Ellipse' },
      { xFrac: 0.90, z: 0.22, up: 0.22, dn: 0.20, ry: 0.20, shape: 'Ellipse' },
      { xFrac: 1.0, z: 0.26, up: 0.16, dn: 0.14, ry: 0.14, shape: 'Ellipse' },
    ]);

    Object.assign(cfg.wing, {
      on: true,
      span: 9.80,
      rootChord: 1.60,
      taper: 1.0,
      sweep: -6.5,
      x: 4.95,
      z: 0.56,
      thickness: 0.24,
      airfoil: '2412',
      dihedral: 2.0,
      incidence: 2.0,
      color: '#e3e7ec',
      breakEnabled: false,
      controlSurfaces: {
        ...cfg.wing.controlSurfaces,
        flap: { ...cfg.wing.controlSurfaces.flap, length: 1.8, depth: 0.34, yPos: 0.8 },
        aileron: { ...cfg.wing.controlSurfaces.aileron, length: 1.6, depth: 0.30, yPos: 2.9 },
        slats: { ...cfg.wing.controlSurfaces.slats, enabled: false },
      },
    });
    Object.assign(cfg.wingFairing, {
      on: true,
      x: 4.9,
      y: 0.1,
      z: 0.56,
      innerL: 2.0,
      innerTh: 0.30,
      outerYExt: 0.45,
      color: '#e3e7ec',
    });
    Object.assign(cfg.horizontalTail, {
      on: true,
      span: 3.91,
      rootChord: 1.22,
      taper: 1.0,
      sweep: 0,
      x: 10.65,
      z: 0.58,
      thickness: 0.12,
      dihedral: 0,
      breakEnabled: false,
      color: '#e3e7ec',
    });
    Object.assign(cfg.verticalTail, {
      on: true,
      fourVerticalTails: false,
      twoVerticalTails: true,
      distance: 3.88,
      height: 1.65,
      chord: 1.35,
      taper: 0.72,
      sweep: 18,
      x: 10.55,
      z: 0.04,
      thickness: 0.11,
      dihedral: 0,
      color: '#e3e7ec',
      breakEnabled: false,
      fairing: { ...cfg.verticalTail.fairing, on: false },
    });
    Object.assign(cfg.cockpit, {
      on: true,
      x: 1.15,
      length: 2.05,
      bulb: 0.26,
      bulbPos: 0.38,
      edgeWidth: 0.84,
      endPull: 0.8,
      color: '#3a5066',
    });
    cfg.inlet.on = false;
    Object.assign(cfg.engines, {
      on: false,
      count: 2,
      hasPropeller: false,
    });
    cfg.rotor.on = false;
    Object.assign(cfg.vtol, {
      on: true,
      mode: 'tiltrotor',
      transitionDeg: 90,
      animating: false,
      proprotorDiameter: 7.62,
      bladeCount: 3,
      bladeChord: 0.38,
      nacelleX: 5.05,
      nacelleY: 4.90,
      nacelleZ: 0.78,
      nacelleLength: 2.45,
      nacelleDiameter: 0.82,
      tiltNacelleBody: true,
      color: '#2e3339',
    });
    Object.assign(cfg.performance, {
      mtowKg: 5897,
      fuelWeightKg: 680,
      engineType: 'piston-prop',
      seaLevelThrustN: 68000,
      seaLevelPowerW: 2311000, // 2 x 1,550 shp T53
      clMaxClean: 1.42,
      clMaxTakeoff: 1.78,
      clMaxLanding: 2.02,
      cd0: 0.025,
      oswaldE: 0.82,
      altitudeM: 4500,
    });
    return finalizeBreakChords(cfg);
  },

  // 16. Canadair CL-84 Dynavert (Classic Tilt-Wing: L = 16.34 m, b = 10.16 m, Twin 4.27 m Props + Tail Pitch Rotor)
  cl84() {
    const cfg = createDefaultConfig();
    const L = 16.34;
    cfg.ui.presetId = 'cl84';
    cfg.fuselage.length = L;
    cfg.fuselage.color = '#d8dde2';
    cfg.fuselage.sections = buildSculptedSections12(L, [
      { xFrac: 0.0, z: -0.18, up: 0.02, dn: 0.02, ry: 0.03, shape: 'Ellipse' },
      { xFrac: 0.12, z: -0.02, up: 0.56, dn: 0.44, ry: 0.62, shape: 'Hexagon', baseRatio: 0.78, topRatio: 0.50 },
      { xFrac: 0.28, z: 0.08, up: 0.82, dn: 0.64, ry: 0.82, shape: 'Rectangle', baseRatio: 0.90 },
      { xFrac: 0.50, z: 0.10, up: 0.80, dn: 0.62, ry: 0.78, shape: 'Rectangle', baseRatio: 0.90 },
      { xFrac: 0.70, z: 0.24, up: 0.44, dn: 0.34, ry: 0.42, shape: 'Pentagon', baseRatio: 0.78 },
      { xFrac: 0.88, z: 0.36, up: 0.24, dn: 0.22, ry: 0.22, shape: 'Ellipse' },
      { xFrac: 1.0, z: 0.40, up: 0.16, dn: 0.14, ry: 0.14, shape: 'Ellipse' },
    ]);

    Object.assign(cfg.wing, {
      on: true,
      span: 10.16,
      rootChord: 2.15,
      taper: 1.0,
      sweep: 0,
      x: 5.20,
      z: 0.86,
      thickness: 0.30,
      airfoil: '2412',
      dihedral: 0,
      incidence: 2.0,
      color: '#d8dde2',
      breakEnabled: false,
      controlSurfaces: {
        ...cfg.wing.controlSurfaces,
        flap: { ...cfg.wing.controlSurfaces.flap, length: 2.4, depth: 0.48, yPos: 1.1 },
        aileron: { ...cfg.wing.controlSurfaces.aileron, length: 1.6, depth: 0.40, yPos: 3.4 },
        slats: { ...cfg.wing.controlSurfaces.slats, enabled: false },
      },
    });
    cfg.wingFairing.on = false;
    Object.assign(cfg.horizontalTail, {
      on: true,
      span: 5.08,
      rootChord: 1.38,
      taper: 0.92,
      sweep: 2,
      x: 13.55,
      z: 0.52,
      thickness: 0.14,
      dihedral: 0,
      breakEnabled: false,
      color: '#d8dde2',
    });
    // Twin endplate fins + central fin behavior modeled cleanly via twin endplate fins
    Object.assign(cfg.verticalTail, {
      on: true,
      fourVerticalTails: false,
      twoVerticalTails: true,
      distance: 5.02,
      height: 1.65,
      chord: 1.55,
      taper: 0.72,
      sweep: 20,
      x: 13.45,
      z: 0.04,
      thickness: 0.12,
      dihedral: 0,
      color: '#d8dde2',
      breakEnabled: false,
      fairing: { ...cfg.verticalTail.fairing, on: false },
    });
    Object.assign(cfg.cockpit, {
      on: true,
      x: 1.05,
      length: 2.25,
      bulb: 0.32,
      bulbPos: 0.36,
      edgeWidth: 0.88,
      endPull: 0.8,
      color: '#3b4e61',
    });
    cfg.inlet.on = false;
    // Twin wing-mounted turboprops that tilt together with the wing
    Object.assign(cfg.engines, {
      on: true,
      count: 2,
      placement: 'under-wing',
      x: 4.75,
      yOffset: 2.15,
      z: 0.74,
      length: 2.65,
      diameter: 0.76,
      inletRatio: 0.76,
      nozzleRatio: 0.62,
      nozzleLength: 0.38,
      showPylons: false,
      hasPropeller: true,
      propPosition: 'tractor',
      propDiameter: 4.27,
      propBlades: 4,
      color: '#767d86',
    });
    cfg.rotor.on = false;
    Object.assign(cfg.vtol, {
      on: true,
      mode: 'tiltwing',
      transitionDeg: 55,
      animating: false,
      wingPivotX: 6.15,
      wingPivotZ: 0.86,
      rearRotorOn: true,
      rearRotorDiameter: 2.13,
      rearRotorBlades: 3,
      rearRotorX: 16.05,
      rearRotorZ: 0.56,
      color: '#2e3339',
    });
    Object.assign(cfg.performance, {
      mtowKg: 6577,
      fuelWeightKg: 1100,
      engineType: 'piston-prop',
      seaLevelThrustN: 72000,
      seaLevelPowerW: 2237000, // 2 x 1,500 shp T53
      clMaxClean: 1.48,
      clMaxTakeoff: 1.90,
      clMaxLanding: 2.15,
      cd0: 0.027,
      oswaldE: 0.81,
      altitudeM: 3500,
    });
    return finalizeBreakChords(cfg);
  },

  // 17. LTV XC-142 (Large Quad-Prop Tilt-Wing Transport: L = 17.71 m, b = 20.57 m, 4 x 4.72 m Props + Tail Rotor)
  xc142() {
    const cfg = createDefaultConfig();
    const L = 17.71;
    cfg.ui.presetId = 'xc142';
    cfg.fuselage.length = L;
    cfg.fuselage.color = '#c8cfd7';
    cfg.fuselage.sections = buildSculptedSections12(L, [
      { xFrac: 0.0, z: -0.22, up: 0.03, dn: 0.03, ry: 0.04, shape: 'Ellipse' },
      { xFrac: 0.09, z: -0.05, up: 0.76, dn: 0.62, ry: 0.88, shape: 'Hexagon', baseRatio: 0.80, topRatio: 0.50 },
      { xFrac: 0.24, z: 0.14, up: 1.24, dn: 0.94, ry: 1.32, shape: 'Rectangle', baseRatio: 0.92 },
      { xFrac: 0.54, z: 0.16, up: 1.26, dn: 0.94, ry: 1.32, shape: 'Rectangle', baseRatio: 0.92 },
      { xFrac: 0.72, z: 0.42, up: 0.90, dn: 0.58, ry: 0.96, shape: 'Hexagon', baseRatio: 0.82, topRatio: 0.65 },
      { xFrac: 0.89, z: 0.74, up: 0.46, dn: 0.36, ry: 0.48, shape: 'Ellipse' },
      { xFrac: 1.0, z: 0.88, up: 0.26, dn: 0.24, ry: 0.26, shape: 'Ellipse' },
    ]);

    Object.assign(cfg.wing, {
      on: true,
      span: 20.57,
      rootChord: 3.10,
      taper: 0.72,
      sweep: 2,
      x: 5.85,
      z: 1.24,
      thickness: 0.44,
      airfoil: '2412',
      dihedral: 0,
      incidence: 2.0,
      color: '#c8cfd7',
      breakEnabled: false,
      controlSurfaces: {
        ...cfg.wing.controlSurfaces,
        flap: { ...cfg.wing.controlSurfaces.flap, length: 4.8, depth: 0.68, yPos: 1.6 },
        aileron: { ...cfg.wing.controlSurfaces.aileron, length: 3.4, depth: 0.52, yPos: 6.4 },
        slats: { ...cfg.wing.controlSurfaces.slats, enabled: false },
      },
    });
    cfg.wingFairing.on = false;
    Object.assign(cfg.horizontalTail, {
      on: true,
      span: 8.10,
      rootChord: 2.15,
      taper: 0.65,
      sweep: 12,
      x: 14.70,
      z: 1.18,
      thickness: 0.18,
      dihedral: 0,
      breakEnabled: false,
      color: '#c8cfd7',
    });
    Object.assign(cfg.verticalTail, {
      on: true,
      fourVerticalTails: false,
      twoVerticalTails: false,
      distance: 0,
      height: 3.35,
      chord: 2.95,
      taper: 0.52,
      sweep: 32,
      x: 14.15,
      z: 1.02,
      thickness: 0.20,
      dihedral: 0,
      color: '#c8cfd7',
      breakEnabled: false,
      fairing: { ...cfg.verticalTail.fairing, on: false },
    });
    Object.assign(cfg.cockpit, {
      on: true,
      x: 1.05,
      length: 2.65,
      bulb: 0.36,
      bulbPos: 0.34,
      edgeWidth: 0.88,
      endPull: 0.8,
      color: '#3c5064',
    });
    cfg.inlet.on = false;
    // 4 wing-mounted interconnected turboprops
    Object.assign(cfg.engines, {
      on: true,
      count: 4,
      placement: 'under-wing',
      x: 5.15,
      yOffset: 2.95,
      outerSpacing: 3.40,
      z: 1.08,
      length: 3.25,
      diameter: 0.86,
      inletRatio: 0.78,
      nozzleRatio: 0.64,
      nozzleLength: 0.42,
      showPylons: false,
      hasPropeller: true,
      propPosition: 'tractor',
      propDiameter: 4.72,
      propBlades: 4,
      color: '#7a828a',
    });
    cfg.rotor.on = false;
    Object.assign(cfg.vtol, {
      on: true,
      mode: 'tiltwing',
      transitionDeg: 55,
      animating: false,
      wingPivotX: 7.05,
      wingPivotZ: 1.24,
      rearRotorOn: true,
      rearRotorDiameter: 2.44,
      rearRotorBlades: 3,
      rearRotorX: 17.55,
      rearRotorZ: 1.18,
      color: '#2d3238',
    });
    Object.assign(cfg.performance, {
      mtowKg: 18824,
      fuelWeightKg: 4500,
      engineType: 'piston-prop',
      seaLevelThrustN: 220000,
      seaLevelPowerW: 9187000, // 4 x 3,080 shp T64-GE-1
      clMaxClean: 1.50,
      clMaxTakeoff: 1.95,
      clMaxLanding: 2.20,
      cd0: 0.029,
      oswaldE: 0.80,
      altitudeM: 4500,
    });
    return finalizeBreakChords(cfg);
  },

  // 18. WingtraOne (Small Mapping Tailsitter VTOL Drone: L = 0.72 m, b = 1.25 m, Twin 0.42 m Tractor Rotors)
  wingtra() {
    const cfg = createDefaultConfig();
    const L = 0.72;
    cfg.ui.presetId = 'wingtra';
    cfg.fuselage.length = L;
    cfg.fuselage.color = '#444c56';
    cfg.fuselage.sections = buildSculptedSections12(L, [
      { xFrac: 0.0, z: 0.0, up: 0.015, dn: 0.015, ry: 0.02, shape: 'Ellipse' },
      { xFrac: 0.16, z: 0.0, up: 0.055, dn: 0.048, ry: 0.085, shape: 'Ellipse' },
      { xFrac: 0.36, z: 0.0, up: 0.068, dn: 0.058, ry: 0.105, shape: 'Ellipse' },
      { xFrac: 0.62, z: 0.0, up: 0.056, dn: 0.048, ry: 0.088, shape: 'Ellipse' },
      { xFrac: 0.86, z: 0.0, up: 0.032, dn: 0.028, ry: 0.052, shape: 'Ellipse' },
      { xFrac: 1.0, z: 0.0, up: 0.018, dn: 0.016, ry: 0.032, shape: 'Ellipse' },
    ]);

    Object.assign(cfg.wing, {
      on: true,
      span: 1.25,
      rootChord: 0.56,
      taper: 0.34,
      sweep: 28,
      x: 0.12,
      z: 0.0,
      thickness: 0.055,
      airfoil: '2412',
      dihedral: 1.5,
      incidence: 2.0,
      color: '#cfd6de',
      breakEnabled: false,
      controlSurfaces: {
        ...cfg.wing.controlSurfaces,
        flap: { ...cfg.wing.controlSurfaces.flap, enabled: false },
        aileron: { ...cfg.wing.controlSurfaces.aileron, length: 0.32, depth: 0.08, yPos: 0.28 },
        slats: { ...cfg.wing.controlSurfaces.slats, enabled: false },
      },
    });
    cfg.wingFairing.on = false;
    cfg.horizontalTail.on = false;
    // Twin winglets / vertical tail landing stands
    Object.assign(cfg.verticalTail, {
      on: true,
      fourVerticalTails: false,
      twoVerticalTails: true,
      distance: 0.78,
      height: 0.22,
      chord: 0.22,
      taper: 0.55,
      sweep: 18,
      x: 0.44,
      z: -0.07,
      thickness: 0.018,
      dihedral: 0,
      color: '#4c545f',
      breakEnabled: false,
      fairing: { ...cfg.verticalTail.fairing, on: false },
    });
    cfg.cockpit.on = false;
    cfg.inlet.on = false;
    Object.assign(cfg.engines, {
      on: false,
      count: 2,
      hasPropeller: false,
    });
    cfg.rotor.on = false;
    Object.assign(cfg.vtol, {
      on: true,
      mode: 'tailsitter',
      transitionDeg: 0, // 0 deg Cruise horizontal; slide to 90 deg for Tailsitter vertical pad hover!
      animating: false,
      proprotorDiameter: 0.42,
      bladeCount: 2,
      bladeChord: 0.032,
      nacelleX: 0.18,
      nacelleY: 0.31,
      nacelleZ: 0.01,
      nacelleLength: 0.14,
      nacelleDiameter: 0.06,
      wingPivotX: 0.42,
      wingPivotZ: 0.0,
      color: '#22262b',
    });
    Object.assign(cfg.performance, {
      mtowKg: 4.5,
      fuelWeightKg: 0.9,
      engineType: 'piston-prop',
      seaLevelThrustN: 80,
      seaLevelPowerW: 550,
      clMaxClean: 1.38,
      clMaxTakeoff: 1.55,
      clMaxLanding: 1.70,
      cd0: 0.026,
      oswaldE: 0.80,
      altitudeM: 500,
    });
    return finalizeBreakChords(cfg);
  },

  // 19. Quantum Systems Trinity F90+ (Tri-Tiltrotor eVTOL Mapping Drone: L = 1.22 m, b = 2.39 m)
  trinity() {
    const cfg = createDefaultConfig();
    const L = 1.22;
    cfg.ui.presetId = 'trinity';
    cfg.fuselage.length = L;
    cfg.fuselage.color = '#c7cfd8';
    cfg.fuselage.sections = buildSculptedSections12(L, [
      { xFrac: 0.0, z: -0.01, up: 0.012, dn: 0.012, ry: 0.015, shape: 'Ellipse' },
      { xFrac: 0.15, z: 0.0, up: 0.052, dn: 0.044, ry: 0.058, shape: 'Ellipse' },
      { xFrac: 0.34, z: 0.01, up: 0.064, dn: 0.054, ry: 0.066, shape: 'Ellipse' },
      { xFrac: 0.56, z: 0.02, up: 0.040, dn: 0.036, ry: 0.038, shape: 'Ellipse' },
      { xFrac: 0.82, z: 0.03, up: 0.024, dn: 0.022, ry: 0.024, shape: 'Ellipse' },
      { xFrac: 1.0, z: 0.04, up: 0.018, dn: 0.018, ry: 0.018, shape: 'Ellipse' },
    ]);

    Object.assign(cfg.wing, {
      on: true,
      span: 2.39,
      rootChord: 0.28,
      taper: 0.56,
      sweep: 8,
      x: 0.34,
      z: 0.04,
      thickness: 0.032,
      airfoil: '2412',
      dihedral: 2.5,
      incidence: 2.0,
      color: '#cfd6de',
      breakEnabled: false,
      controlSurfaces: {
        ...cfg.wing.controlSurfaces,
        flap: { ...cfg.wing.controlSurfaces.flap, enabled: false },
        aileron: { ...cfg.wing.controlSurfaces.aileron, length: 0.45, depth: 0.06, yPos: 0.65 },
        slats: { ...cfg.wing.controlSurfaces.slats, enabled: false },
      },
    });
    cfg.wingFairing.on = false;
    // Clean T-tail
    Object.assign(cfg.horizontalTail, {
      on: true,
      span: 0.58,
      rootChord: 0.13,
      taper: 0.68,
      sweep: 8,
      x: 1.06,
      z: 0.27,
      thickness: 0.016,
      dihedral: 0,
      breakEnabled: false,
      color: '#cfd6de',
    });
    Object.assign(cfg.verticalTail, {
      on: true,
      fourVerticalTails: false,
      twoVerticalTails: false,
      distance: 0,
      height: 0.24,
      chord: 0.18,
      taper: 0.58,
      sweep: 26,
      x: 1.00,
      z: 0.04,
      thickness: 0.016,
      dihedral: 0,
      color: '#cfd6de',
      breakEnabled: false,
      fairing: { ...cfg.verticalTail.fairing, on: false },
    });
    cfg.cockpit.on = false;
    cfg.inlet.on = false;
    Object.assign(cfg.engines, {
      on: false,
      count: 3,
      hasPropeller: false,
    });
    cfg.rotor.on = false;
    Object.assign(cfg.vtol, {
      on: true,
      mode: 'tritilt',
      transitionDeg: 90,
      animating: false,
      proprotorDiameter: 0.36,
      bladeCount: 2,
      bladeChord: 0.028,
      nacelleX: 0.30,
      nacelleY: 0.54,
      nacelleZ: 0.05,
      nacelleLength: 0.14,
      nacelleDiameter: 0.055,
      rearRotorOn: true,
      rearRotorDiameter: 0.38,
      rearRotorBlades: 2,
      rearRotorX: 1.10,
      rearRotorZ: 0.09,
      color: '#25292f',
    });
    Object.assign(cfg.performance, {
      mtowKg: 5.0,
      fuelWeightKg: 1.1,
      engineType: 'piston-prop',
      seaLevelThrustN: 95,
      seaLevelPowerW: 750,
      clMaxClean: 1.44,
      clMaxTakeoff: 1.68,
      clMaxLanding: 1.85,
      cd0: 0.021,
      oswaldE: 0.86,
      altitudeM: 500,
    });
    return finalizeBreakChords(cfg);
  },

  // 20. DeltaQuad Pro / Baby Shark VTOL (QuadPlane 4+1: L = 1.38 m, b = 2.35 m, 4 Lift Rotors + Pusher)
  deltaquad() {
    const cfg = createDefaultConfig();
    const L = 1.38;
    cfg.ui.presetId = 'deltaquad';
    cfg.fuselage.length = L;
    cfg.fuselage.color = '#424952';
    cfg.fuselage.sections = buildSculptedSections12(L, [
      { xFrac: 0.0, z: -0.01, up: 0.015, dn: 0.015, ry: 0.018, shape: 'Ellipse' },
      { xFrac: 0.15, z: 0.0, up: 0.068, dn: 0.058, ry: 0.082, shape: 'Pentagon', baseRatio: 0.72 },
      { xFrac: 0.36, z: 0.01, up: 0.082, dn: 0.068, ry: 0.105, shape: 'Pentagon', baseRatio: 0.76 },
      { xFrac: 0.56, z: 0.02, up: 0.058, dn: 0.048, ry: 0.078, shape: 'Ellipse' },
      { xFrac: 0.74, z: 0.08, up: 0.026, dn: 0.024, ry: 0.026, shape: 'Ellipse' },
      { xFrac: 1.0, z: 0.12, up: 0.018, dn: 0.018, ry: 0.018, shape: 'Ellipse' },
    ]);

    Object.assign(cfg.wing, {
      on: true,
      span: 2.35,
      rootChord: 0.42,
      taper: 0.52,
      sweep: 16,
      x: 0.34,
      z: 0.03,
      thickness: 0.045,
      airfoil: '2412',
      dihedral: 2.0,
      incidence: 2.0,
      color: '#4b535d',
      breakEnabled: false,
      controlSurfaces: {
        ...cfg.wing.controlSurfaces,
        flap: { ...cfg.wing.controlSurfaces.flap, length: 0.36, depth: 0.09, yPos: 0.22 },
        aileron: { ...cfg.wing.controlSurfaces.aileron, length: 0.42, depth: 0.08, yPos: 0.65 },
        slats: { ...cfg.wing.controlSurfaces.slats, enabled: false },
      },
    });
    cfg.wingFairing.on = false;
    // Inverted V-tail common on Baby Shark / CUAV / Holybro QuadPlane platforms
    Object.assign(cfg.horizontalTail, {
      on: true,
      span: 0.72,
      rootChord: 0.16,
      taper: 0.65,
      sweep: 12,
      x: 1.16,
      z: 0.13,
      thickness: 0.018,
      dihedral: -32,
      breakEnabled: false,
      color: '#4b535d',
    });
    cfg.verticalTail.on = false;
    cfg.cockpit.on = false;
    cfg.inlet.on = false;
    // Rear pusher cruise propeller
    Object.assign(cfg.engines, {
      on: true,
      count: 1,
      placement: 'rear-fuselage',
      x: 0.76,
      yOffset: 0,
      z: 0.03,
      length: 0.16,
      diameter: 0.11,
      inletRatio: 0.85,
      nozzleRatio: 0.65,
      nozzleLength: 0.04,
      showPylons: false,
      hasPropeller: true,
      propPosition: 'pusher',
      propDiameter: 0.38,
      propBlades: 2,
      color: '#2c3036',
    });
    cfg.rotor.on = false;
    Object.assign(cfg.vtol, {
      on: true,
      mode: 'quadplane',
      transitionDeg: 90,
      animating: false,
      proprotorDiameter: 0.44,
      bladeCount: 2,
      bladeChord: 0.034,
      boomY: 0.46,
      boomFrontX: 0.14,
      boomRearX: 1.00,
      boomZ: 0.04,
      color: '#23272d',
    });
    Object.assign(cfg.performance, {
      mtowKg: 6.2,
      fuelWeightKg: 1.4,
      engineType: 'piston-prop',
      seaLevelThrustN: 115,
      seaLevelPowerW: 900,
      clMaxClean: 1.42,
      clMaxTakeoff: 1.65,
      clMaxLanding: 1.85,
      cd0: 0.026,
      oswaldE: 0.82,
      altitudeM: 500,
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
  return { id: 'v22', name: 'Bell Boeing V-22 Osprey' };
}

/**
 * Build a complete parametric configuration for the requested preset ID.
 * @param {string} [id='v22']
 * @returns {any}
 */
export function createPresetConfig(id = 'v22') {
  const fn = PRESET_BUILDERS[id] || PRESET_BUILDERS.v22;
  return fn();
}
