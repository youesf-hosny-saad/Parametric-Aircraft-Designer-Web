/**
 * Three.js Aircraft Assembly Manager.
 * Rebuilds only the geometry groups affected by a state change,
 * disposes old geometries and materials cleanly, and updates control-surface hinge rotations.
 */

import * as THREE from 'three';
import { buildCockpitGeometryData } from './cockpit.js';
import { buildHorizontalControlSurface, buildRudderSurfaces } from './controlSurface.js';
import { buildEnginesGeometryData } from './engine.js';
import { buildHorizontalFairingMeshes, buildVerticalFairingMeshes } from './fairing.js';
import { buildFuselageGeometryData } from './fuselage.js';
import { buildInletGeometryData } from './inlet.js';
import { DEG_TO_RAD } from './math.js';
import { buildHorizontalSurfaceMeshes, buildVerticalTailMeshes } from './planform.js';
import { buildRotorGeometryData } from './rotor.js';
import { buildVtolGeometryData } from './vtol.js';

function createBufferGeometry(meshData) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(meshData.positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(meshData.uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(meshData.indices, 1));
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function disposeGroupContents(group) {
  while (group.children.length > 0) {
    const child = group.children[0];
    group.remove(child);
    child.traverse((node) => {
      if (node.geometry) node.geometry.dispose();
      if (node.material) {
        if (Array.isArray(node.material)) {
          node.material.forEach((m) => m.dispose());
        } else {
          node.material.dispose();
        }
      }
    });
  }
}

function makeSurfaceMaterial(hexColor, opts = {}) {
  const baseRoughness = opts.roughness ?? 0.38;
  const baseMetalness = opts.metalness ?? 0.22;
  const baseClearcoat = opts.clearcoat ?? 0;
  const baseClearcoatRoughness = opts.clearcoatRoughness ?? 0.1;
  const mat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(hexColor || '#9a9a9a'),
    roughness: baseRoughness,
    metalness: baseMetalness,
    clearcoat: baseClearcoat,
    clearcoatRoughness: baseClearcoatRoughness,
    reflectivity: 0.65,
    side: THREE.DoubleSide,
  });
  mat.userData.baseSurface = {
    roughness: baseRoughness,
    metalness: baseMetalness,
    clearcoat: baseClearcoat,
    clearcoatRoughness: baseClearcoatRoughness,
    isCanopy: Boolean(opts.isCanopy),
  };
  return mat;
}

export class AircraftBuilder {
  constructor() {
    this.root = new THREE.Group();
    this.root.name = 'AircraftRoot';

    this.groups = {
      fuselage: new THREE.Group(),
      wing: new THREE.Group(),
      wingFairing: new THREE.Group(),
      horizontalTail: new THREE.Group(),
      verticalTail: new THREE.Group(),
      cockpit: new THREE.Group(),
      inlet: new THREE.Group(),
      engines: new THREE.Group(),
      rotor: new THREE.Group(),
      vtol: new THREE.Group(),
    };

    for (const [key, grp] of Object.entries(this.groups)) {
      grp.name = key;
      this.root.add(grp);
    }

    // Track bounds per component for live overlay metrics
    this.componentBounds = {
      fuselage: null,
      horizontalTail: null,
      verticalTail: null,
      rotor: null,
      vtol: null,
    };

    // Animated hinge pivots: { flap: [{group, axis, sign}], ... }
    this.hingePivots = {
      flap: [],
      aileron: [],
      slats: [],
      elevator: [],
      rudder: [],
    };
    this.vtolPivots = [];
  }

  /**
   * Rebuild affected component groups based on dirty flags.
   * @param {object} state
   * @param {string[]} dirty
   */
  rebuild(state, dirty = ['all']) {
    const all = dirty.includes('all');

    if (all || dirty.includes('fuselage')) {
      this.rebuildFuselage(state);
    }
    if (all || dirty.includes('wing')) {
      this.rebuildWing(state);
    }
    if (all || dirty.includes('wingFairing') || dirty.includes('wing')) {
      this.rebuildWingFairing(state);
    }
    if (all || dirty.includes('horizontalTail')) {
      this.rebuildHorizontalTail(state);
    }
    if (all || dirty.includes('verticalTail') || dirty.includes('fuselage')) {
      this.rebuildVerticalTail(state);
    }
    if (all || dirty.includes('cockpit') || dirty.includes('fuselage')) {
      this.rebuildCockpit(state);
    }
    if (all || dirty.includes('inlet')) {
      this.rebuildInlet(state);
    }
    if (all || dirty.includes('engines') || dirty.includes('wing') || dirty.includes('fuselage')) {
      this.rebuildEngines(state);
    }
    if (all || dirty.includes('rotor') || dirty.includes('fuselage')) {
      this.rebuildRotor(state);
    }
    if (all || dirty.includes('vtol') || dirty.includes('wing') || dirty.includes('fuselage')) {
      this.rebuildVtol(state);
    }

    this.applyControlDeflections(state);
    this.applyDisplayAppearance(state);
  }

  rebuildFuselage(state) {
    const grp = this.groups.fuselage;
    disposeGroupContents(grp);
    const fus = state.fuselage;
    grp.visible = Boolean(fus.on);
    if (!fus.on) {
      this.componentBounds.fuselage = null;
      return;
    }

    const { meshData, rings, bounds } = buildFuselageGeometryData(fus);
    this.componentBounds.fuselage = bounds;

    const mat = makeSurfaceMaterial(fus.color, { roughness: 0.36, metalness: 0.25 });
    const mesh = new THREE.Mesh(createBufferGeometry(meshData), mat);
    mesh.name = 'FuselageMesh';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    grp.add(mesh);

    // Section rings (black) and selected section ring (red)
    const selIdx = Math.max(0, Math.min(rings.length - 1, state.ui.selectedSectionIndex || 0));
    const blackMat = new THREE.LineBasicMaterial({ color: 0x111111 });
    const redMat = new THREE.LineBasicMaterial({ color: 0xdd1111 });

    rings.forEach((ring, idx) => {
      const isSelected = idx === selIdx;
      const showRing = isSelected ? fus.showSelectedSection : fus.showEdges;
      if (!showRing) return;

      const pts = ring.map((p) => new THREE.Vector3(p.x, p.y, p.z));
      pts.push(pts[0].clone());
      // Slight radial outward nudge (0.9%) so edge rings render solidly above lofted skin
      const cx = ring.reduce((acc, p) => acc + p.x, 0) / ring.length;
      const cz = ring.reduce((acc, p) => acc + p.z, 0) / ring.length;
      for (const p of pts) {
        p.y *= 1.009;
        p.z = cz + (p.z - cz) * 1.009;
        p.x = cx;
      }
      const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const line = new THREE.Line(lineGeo, isSelected ? redMat.clone() : blackMat.clone());
      line.userData.isEdgeOverlay = true;
      line.renderOrder = isSelected ? 3 : 2;
      grp.add(line);
    });
    blackMat.dispose();
    redMat.dispose();
  }

  rebuildWing(state) {
    const grp = this.groups.wing;
    disposeGroupContents(grp);
    this.hingePivots.flap = [];
    this.hingePivots.aileron = [];
    this.hingePivots.slats = [];

    const w = state.wing;
    grp.visible = Boolean(w.on);
    if (!w.on) return;

    const { starboard, port } = buildHorizontalSurfaceMeshes(w);
    const mat = makeSurfaceMaterial(w.color, { roughness: 0.38, metalness: 0.22 });
    const stMesh = new THREE.Mesh(createBufferGeometry(starboard), mat);
    const ptMesh = new THREE.Mesh(createBufferGeometry(port), mat.clone());
    stMesh.castShadow = true;
    ptMesh.castShadow = true;
    grp.add(stMesh, ptMesh);

    if (w.controlSurfacesOn) {
      const csMat = makeSurfaceMaterial(w.color, { roughness: 0.48, metalness: 0.16 });
      for (const key of ['flap', 'aileron', 'slats']) {
        const cs = w.controlSurfaces[key];
        if (!cs || !cs.enabled) continue;
        for (const side of [1, -1]) {
          const built = buildHorizontalControlSurface(w, cs, side);
          if (!built) continue;
          const pivot = new THREE.Group();
          pivot.position.set(...built.hingeOrigin);
          const csMesh = new THREE.Mesh(createBufferGeometry(built.meshData), csMat.clone());
          csMesh.castShadow = true;
          pivot.add(csMesh);
          grp.add(pivot);
          const sign = cs.symmetric ? 1 : side;
          this.hingePivots[key].push({
            group: pivot,
            axis: new THREE.Vector3(...built.hingeAxis),
            sign,
          });
        }
      }
      csMat.dispose();
    }
  }

  rebuildWingFairing(state) {
    const grp = this.groups.wingFairing;
    disposeGroupContents(grp);
    const wf = state.wingFairing;
    grp.visible = Boolean(wf.on);
    if (!wf.on) return;

    const { parts } = buildHorizontalFairingMeshes(wf, state.wing);
    const mat = makeSurfaceMaterial(wf.color, { roughness: 0.28, metalness: 0.26 });
    parts.forEach((p, idx) => {
      const mesh = new THREE.Mesh(createBufferGeometry(p), idx === 0 ? mat : mat.clone());
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      grp.add(mesh);
    });
  }

  rebuildHorizontalTail(state) {
    const grp = this.groups.horizontalTail;
    disposeGroupContents(grp);
    this.hingePivots.elevator = [];

    const ht = state.horizontalTail;
    grp.visible = Boolean(ht.on);
    if (!ht.on) {
      this.componentBounds.horizontalTail = null;
      return;
    }

    const { starboard, port, bounds } = buildHorizontalSurfaceMeshes(ht);
    this.componentBounds.horizontalTail = bounds;
    const mat = makeSurfaceMaterial(ht.color, { roughness: 0.38, metalness: 0.22 });
    const stMesh = new THREE.Mesh(createBufferGeometry(starboard), mat);
    const ptMesh = new THREE.Mesh(createBufferGeometry(port), mat.clone());
    stMesh.castShadow = true;
    ptMesh.castShadow = true;
    grp.add(stMesh, ptMesh);

    if (ht.elevatorOn) {
      const elMat = makeSurfaceMaterial(ht.color, { roughness: 0.48, metalness: 0.16 });
      const elCfg = { ...ht.elevator, isLeadingEdge: false, symmetric: true };
      for (const side of [1, -1]) {
        const built = buildHorizontalControlSurface(ht, elCfg, side);
        if (!built) continue;
        const pivot = new THREE.Group();
        pivot.position.set(...built.hingeOrigin);
        const elMesh = new THREE.Mesh(createBufferGeometry(built.meshData), elMat.clone());
        pivot.add(elMesh);
        grp.add(pivot);
        this.hingePivots.elevator.push({
          group: pivot,
          axis: new THREE.Vector3(...built.hingeAxis),
          sign: 1,
        });
      }
      elMat.dispose();
    }

    if (ht.fairing && ht.fairing.on) {
      const { parts } = buildHorizontalFairingMeshes(ht.fairing, ht);
      const fMat = makeSurfaceMaterial(ht.fairing.color, { roughness: 0.28, metalness: 0.26 });
      parts.forEach((p, idx) => {
        grp.add(new THREE.Mesh(createBufferGeometry(p), idx === 0 ? fMat : fMat.clone()));
      });
    }
  }

  rebuildVerticalTail(state) {
    const grp = this.groups.verticalTail;
    disposeGroupContents(grp);
    this.hingePivots.rudder = [];

    const vt = state.verticalTail;
    grp.visible = Boolean(vt.on);
    if (!vt.on) {
      this.componentBounds.verticalTail = null;
      return;
    }

    const aftSec = state.fuselage.sections[state.fuselage.sections.length - 1];
    const centerAxisZ = aftSec ? aftSec.z : 0.25;

    const { parts, bounds } = buildVerticalTailMeshes(vt, centerAxisZ);
    this.componentBounds.verticalTail = bounds;
    const mat = makeSurfaceMaterial(vt.color, { roughness: 0.38, metalness: 0.22 });
    parts.forEach((p, idx) => {
      const mesh = new THREE.Mesh(createBufferGeometry(p), idx === 0 ? mat : mat.clone());
      mesh.castShadow = true;
      grp.add(mesh);
    });

    if (vt.rudder && vt.rudder.on) {
      const rudMat = makeSurfaceMaterial(vt.rudder.color || vt.color, { roughness: 0.48, metalness: 0.16 });
      const builtList = buildRudderSurfaces(vt, centerAxisZ);
      for (const built of builtList) {
        const pivot = new THREE.Group();
        pivot.position.set(...built.hingeOrigin);
        const rMesh = new THREE.Mesh(createBufferGeometry(built.meshData), rudMat.clone());
        pivot.add(rMesh);
        grp.add(pivot);
        this.hingePivots.rudder.push({
          group: pivot,
          axis: new THREE.Vector3(...built.hingeAxis),
          sign: 1,
        });
      }
      rudMat.dispose();
    }

    if (vt.fairing && vt.fairing.on) {
      const { parts: fParts } = buildVerticalFairingMeshes(vt.fairing, vt, centerAxisZ);
      const fMat = makeSurfaceMaterial(vt.fairing.color, { roughness: 0.28, metalness: 0.26 });
      fParts.forEach((p, idx) => {
        grp.add(new THREE.Mesh(createBufferGeometry(p), idx === 0 ? fMat : fMat.clone()));
      });
    }
  }

  rebuildCockpit(state) {
    const grp = this.groups.cockpit;
    disposeGroupContents(grp);
    const ck = state.cockpit;
    grp.visible = Boolean(ck.on);
    if (!ck.on) return;

    const { meshData } = buildCockpitGeometryData(ck, state.fuselage);
    const mat = makeSurfaceMaterial(ck.color || '#465d75', {
      roughness: 0.12,
      metalness: 0.25,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      isCanopy: true,
    });
    const mesh = new THREE.Mesh(createBufferGeometry(meshData), mat);
    mesh.castShadow = true;
    grp.add(mesh);
  }

  rebuildInlet(state) {
    const grp = this.groups.inlet;
    disposeGroupContents(grp);
    const inl = state.inlet;
    grp.visible = Boolean(inl.on);
    if (!inl.on) return;

    const { shells, throats } = buildInletGeometryData(inl);
    const shellMat = makeSurfaceMaterial(inl.color, { roughness: 0.36, metalness: 0.25 });
    const throatMat = makeSurfaceMaterial('#1b1d20', { roughness: 0.85, metalness: 0.05 });

    shells.forEach((s, idx) => {
      const m = new THREE.Mesh(createBufferGeometry(s), idx === 0 ? shellMat : shellMat.clone());
      m.castShadow = true;
      grp.add(m);
    });
    throats.forEach((t, idx) => {
      grp.add(new THREE.Mesh(createBufferGeometry(t), idx === 0 ? throatMat : throatMat.clone()));
    });
  }

  rebuildEngines(state) {
    const grp = this.groups.engines;
    disposeGroupContents(grp);
    const eng = state.engines;
    if (!eng || !eng.on || Number(eng.count) <= 0) {
      grp.visible = false;
      return;
    }
    grp.visible = true;

    const { cowls, nozzles, darkInteriors, pylons, propellers } = buildEnginesGeometryData(eng, state);
    const cowlMat = makeSurfaceMaterial(eng.color || '#6e7378', { roughness: 0.32, metalness: 0.35 });
    const nozzleMat = makeSurfaceMaterial('#35393f', { roughness: 0.28, metalness: 0.55 });
    const darkMat = makeSurfaceMaterial('#181a1d', { roughness: 0.88, metalness: 0.08 });
    const pylonMat = makeSurfaceMaterial('#8c9096', { roughness: 0.38, metalness: 0.24 });
    const propMat = makeSurfaceMaterial('#2b2f36', { roughness: 0.34, metalness: 0.42 });

    cowls.forEach((c, idx) => {
      const m = new THREE.Mesh(createBufferGeometry(c), idx === 0 ? cowlMat : cowlMat.clone());
      m.castShadow = true;
      m.receiveShadow = true;
      grp.add(m);
    });
    if (cowls.length === 0) cowlMat.dispose();

    nozzles.forEach((n, idx) => {
      const m = new THREE.Mesh(createBufferGeometry(n), idx === 0 ? nozzleMat : nozzleMat.clone());
      m.castShadow = true;
      grp.add(m);
    });
    if (nozzles.length === 0) nozzleMat.dispose();

    darkInteriors.forEach((d, idx) => {
      grp.add(new THREE.Mesh(createBufferGeometry(d), idx === 0 ? darkMat : darkMat.clone()));
    });
    if (darkInteriors.length === 0) darkMat.dispose();

    pylons.forEach((p, idx) => {
      const m = new THREE.Mesh(createBufferGeometry(p), idx === 0 ? pylonMat : pylonMat.clone());
      m.castShadow = true;
      grp.add(m);
    });
    if (pylons.length === 0) pylonMat.dispose();

    (propellers || []).forEach((p, idx) => {
      const m = new THREE.Mesh(createBufferGeometry(p), idx === 0 ? propMat : propMat.clone());
      m.castShadow = true;
      grp.add(m);
    });
    if (!propellers || propellers.length === 0) propMat.dispose();
  }

  rebuildRotor(state) {
    const grp = this.groups.rotor;
    disposeGroupContents(grp);
    const rot = state.rotor;
    if (!rot || !rot.on) {
      grp.visible = false;
      this.componentBounds.rotor = null;
      return;
    }
    grp.visible = true;

    const { hubs, blades, skids, bounds } = buildRotorGeometryData(rot, state);
    this.componentBounds.rotor = bounds;

    const hubMat = makeSurfaceMaterial('#474c54', { roughness: 0.36, metalness: 0.45 });
    const bladeMat = makeSurfaceMaterial(rot.color || '#363b42', { roughness: 0.42, metalness: 0.25 });
    const skidMat = makeSurfaceMaterial('#595f66', { roughness: 0.40, metalness: 0.40 });

    hubs.forEach((h, idx) => {
      const m = new THREE.Mesh(createBufferGeometry(h), idx === 0 ? hubMat : hubMat.clone());
      m.castShadow = true;
      grp.add(m);
    });
    if (hubs.length === 0) hubMat.dispose();

    blades.forEach((b, idx) => {
      const m = new THREE.Mesh(createBufferGeometry(b), idx === 0 ? bladeMat : bladeMat.clone());
      m.castShadow = true;
      grp.add(m);
    });
    if (blades.length === 0) bladeMat.dispose();

    skids.forEach((s, idx) => {
      const m = new THREE.Mesh(createBufferGeometry(s), idx === 0 ? skidMat : skidMat.clone());
      m.castShadow = true;
      grp.add(m);
    });
    if (skids.length === 0) skidMat.dispose();
  }

  rebuildVtol(state) {
    const grp = this.groups.vtol;
    disposeGroupContents(grp);
    this.vtolPivots = [];
    const vt = state.vtol;
    if (!vt || !vt.on) {
      grp.visible = false;
      this.componentBounds.vtol = null;
      return;
    }
    grp.visible = true;

    const { staticBodies, staticBlades, staticDarks, pivots, bounds } = buildVtolGeometryData(vt, state);
    this.componentBounds.vtol = bounds;

    const bodyColor = state.fuselage?.color || '#7c848c';
    const bodyMat = makeSurfaceMaterial(bodyColor, { roughness: 0.34, metalness: 0.34 });
    const bladeMat = makeSurfaceMaterial(vt.color || '#2c3138', { roughness: 0.42, metalness: 0.25 });
    const darkMat = makeSurfaceMaterial('#1c1f24', { roughness: 0.85, metalness: 0.10 });

    staticBodies.forEach((b, idx) => {
      const m = new THREE.Mesh(createBufferGeometry(b), idx === 0 ? bodyMat : bodyMat.clone());
      m.castShadow = true;
      grp.add(m);
    });
    staticBlades.forEach((b, idx) => {
      const m = new THREE.Mesh(createBufferGeometry(b), idx === 0 ? bladeMat : bladeMat.clone());
      m.castShadow = true;
      grp.add(m);
    });
    staticDarks.forEach((b, idx) => {
      const m = new THREE.Mesh(createBufferGeometry(b), idx === 0 ? darkMat : darkMat.clone());
      grp.add(m);
    });

    for (const p of pivots) {
      const pivotGroup = new THREE.Group();
      pivotGroup.position.set(...p.pivotOrigin);
      p.bodies.forEach((b) => {
        const m = new THREE.Mesh(createBufferGeometry(b), bodyMat.clone());
        m.castShadow = true;
        pivotGroup.add(m);
      });
      p.blades.forEach((b) => {
        const m = new THREE.Mesh(createBufferGeometry(b), bladeMat.clone());
        m.castShadow = true;
        pivotGroup.add(m);
      });
      p.darks.forEach((b) => {
        const m = new THREE.Mesh(createBufferGeometry(b), darkMat.clone());
        pivotGroup.add(m);
      });
      grp.add(pivotGroup);
      this.vtolPivots.push({
        group: pivotGroup,
        axis: new THREE.Vector3(...p.axis),
        sign: p.sign ?? 1,
        scale: p.scale ?? 1,
      });
    }

    if (staticBodies.length === 0 && pivots.length === 0) bodyMat.dispose();
    if (staticBlades.length === 0 && pivots.length === 0) bladeMat.dispose();
    if (staticDarks.length === 0 && pivots.length === 0) darkMat.dispose();
  }

  /**
   * Apply current deflection angles [deg] to all active control surface & VTOL transition pivots.
   * @param {object} state
   */
  applyControlDeflections(state) {
    const wcs = state.wing.controlSurfaces;
    for (const key of ['flap', 'aileron', 'slats']) {
      const deg = wcs[key]?.deflection || 0;
      for (const p of this.hingePivots[key]) {
        p.group.quaternion.setFromAxisAngle(p.axis, deg * p.sign * DEG_TO_RAD);
      }
    }

    const elDeg = state.horizontalTail.elevator?.deflection || 0;
    for (const p of this.hingePivots.elevator) {
      p.group.quaternion.setFromAxisAngle(p.axis, elDeg * p.sign * DEG_TO_RAD);
    }

    const rudDeg = state.verticalTail.rudder?.deflection || 0;
    for (const p of this.hingePivots.rudder) {
      p.group.quaternion.setFromAxisAngle(p.axis, rudDeg * p.sign * DEG_TO_RAD);
    }

    const vt = state.vtol;
    const tDeg = vt?.on ? Math.max(0, Math.min(100, Number(vt.transitionDeg) || 0)) : 0;
    for (const p of this.vtolPivots) {
      p.group.quaternion.setFromAxisAngle(p.axis, tDeg * p.sign * p.scale * DEG_TO_RAD);
    }

    const setPivotY = (group, px, pz, rad) => {
      if (Math.abs(rad) < 1e-6) {
        group.rotation.set(0, 0, 0);
        group.position.set(0, 0, 0);
        return;
      }
      const c = Math.cos(rad);
      const s = Math.sin(rad);
      group.rotation.set(0, rad, 0);
      group.position.set(px - (px * c + pz * s), 0, pz - (-px * s + pz * c));
    };

    if (vt?.on && vt.mode === 'tiltwing') {
      const px = vt.wingPivotX ?? 6.0;
      const pz = vt.wingPivotZ ?? 0.9;
      const rad = tDeg * DEG_TO_RAD;
      setPivotY(this.groups.wing, px, pz, rad);
      setPivotY(this.groups.wingFairing, px, pz, rad);
      setPivotY(this.groups.engines, px, pz, rad);
      this.root.rotation.set(0, 0, 0);
      this.root.position.set(0, 0, 0);
    } else if (vt?.on && vt.mode === 'tailsitter') {
      setPivotY(this.groups.wing, 0, 0, 0);
      setPivotY(this.groups.wingFairing, 0, 0, 0);
      setPivotY(this.groups.engines, 0, 0, 0);
      const px = vt.wingPivotX ?? (state.fuselage.length || 0.72) * 0.55;
      const pz = vt.wingPivotZ ?? 0;
      setPivotY(this.root, px, pz, tDeg * DEG_TO_RAD);
    } else {
      setPivotY(this.groups.wing, 0, 0, 0);
      setPivotY(this.groups.wingFairing, 0, 0, 0);
      setPivotY(this.groups.engines, 0, 0, 0);
      this.root.rotation.set(0, 0, 0);
      this.root.position.set(0, 0, 0);
    }
  }

  /**
   * Apply Glass view mode and global transparency percentage [0..95] across all aircraft meshes.
   * @param {any} state
   */
  applyDisplayAppearance(state) {
    const disp = state.display || { glassMode: false, transparencyPct: 0 };
    const pct = Math.max(0, Math.min(95, Number(disp.transparencyPct) || 0));
    const glass = Boolean(disp.glassMode);
    const opacity = Math.max(0.05, Math.min(1, 1 - pct / 100));
    const isTranslucent = opacity < 0.995;

    this.root.traverse((node) => {
      if (!node.isMesh || !node.material) return;
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      for (const m of mats) {
        const base = m.userData?.baseSurface;
        if (!base) continue;

        if (glass) {
          m.roughness = 0.08;
          m.metalness = 0.12;
          m.clearcoat = 1.0;
          m.clearcoatRoughness = 0.06;
          m.reflectivity = 0.95;
          m.envMapIntensity = 1.55;
        } else {
          m.roughness = base.roughness;
          m.metalness = base.metalness;
          m.clearcoat = base.clearcoat;
          m.clearcoatRoughness = base.clearcoatRoughness;
          m.reflectivity = 0.65;
          m.envMapIntensity = 1.0;
        }

        // Preserve slightly higher visibility on canopy when full glass is active
        const matOpacity = base.isCanopy && isTranslucent ? Math.min(0.85, opacity + 0.12) : opacity;
        m.transparent = isTranslucent;
        m.opacity = matOpacity;
        m.depthWrite = !isTranslucent;
        m.needsUpdate = true;
      }

      if (isTranslucent) {
        node.renderOrder = 1;
      } else {
        node.renderOrder = 0;
      }
    });
  }

  /**
   * Compute live overlay metrics:
   * L = fuselage length
   * Max width = max Y-extent of fuselage + tails
   * Wing span = wing span
   * @param {object} state
   */
  computeOverlayMetrics(state) {
    const L = state.fuselage.on ? Number(state.fuselage.length) || 0 : 0;
    const span = state.wing.on ? Number(state.wing.span) || 0 : 0;
    const vtolDia =
      state.vtol?.on && state.vtol.mode !== 'stovl' && state.vtol.mode !== 'tiltwing'
        ? Number(state.vtol.proprotorDiameter) || 0
        : state.vtol?.on && state.vtol.mode === 'tiltwing' && state.engines?.hasPropeller
        ? Number(state.engines.propDiameter) || 0
        : 0;
    const rotorDiameter = state.rotor?.on
      ? Number(state.rotor.mainRotorDiameter) || 0
      : vtolDia;

    let minY = Infinity;
    let maxY = -Infinity;
    for (const key of ['fuselage', 'horizontalTail', 'verticalTail', 'rotor', 'vtol']) {
      const b = this.componentBounds[key];
      if (!b) continue;
      if (b.minY < minY) minY = b.minY;
      if (b.maxY > maxY) maxY = b.maxY;
    }
    const maxWidth = Number.isFinite(minY) && Number.isFinite(maxY) ? Math.max(0, maxY - minY) : 0;

    return {
      length: L,
      maxWidth,
      wingSpan: span,
      rotorDiameter,
    };
  }
}
