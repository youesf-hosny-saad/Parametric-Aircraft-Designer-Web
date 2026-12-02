/**
 * Three.js Aircraft Assembly Manager.
 * Rebuilds only the geometry groups affected by a state change,
 * disposes old geometries and materials cleanly, and updates control-surface hinge rotations.
 */

import * as THREE from 'three';
import { buildCockpitGeometryData } from './cockpit.js';
import { buildHorizontalControlSurface, buildRudderSurfaces } from './controlSurface.js';
import { buildHorizontalFairingMeshes, buildVerticalFairingMeshes } from './fairing.js';
import { buildFuselageGeometryData } from './fuselage.js';
import { buildInletGeometryData } from './inlet.js';
import { DEG_TO_RAD } from './math.js';
import { buildHorizontalSurfaceMeshes, buildVerticalTailMeshes } from './planform.js';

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
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(hexColor || '#9a9a9a'),
    roughness: opts.roughness ?? 0.38,
    metalness: opts.metalness ?? 0.22,
    side: THREE.DoubleSide,
  });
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
    };

    // Animated hinge pivots: { flap: [{group, axis, sign}], ... }
    this.hingePivots = {
      flap: [],
      aileron: [],
      slats: [],
      elevator: [],
      rudder: [],
    };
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

    this.applyControlDeflections(state);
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
    const mat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(ck.color || '#465d75'),
      roughness: 0.12,
      metalness: 0.25,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      side: THREE.DoubleSide,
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

  /**
   * Apply current deflection angles [deg] to all active control surface hinge pivots.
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

    let minY = Infinity;
    let maxY = -Infinity;
    for (const key of ['fuselage', 'horizontalTail', 'verticalTail']) {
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
    };
  }
}
