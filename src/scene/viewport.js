/**
 * Three.js 3D Viewport with MATLAB-style dynamic axes box, ticks, labels,
 * RoomEnvironment PBR lighting, software-WebGL pacing, OrbitControls, and camera presets.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { DEG_TO_RAD, RAD_TO_DEG } from '../geometry/math.js';
import { computeVtolBounds } from '../geometry/vtol.js';

THREE.Object3D.DEFAULT_UP.set(0, 0, 1);

function detectSoftwareGl() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class AircraftViewport {
  /**
   * @param {HTMLElement} mountEl
   * @param {HTMLElement} labelsLayerEl
   * @param {THREE.Group} aircraftRoot
   * @param {object} callbacks - { onAzElChange, onStatusChange }
   */
  constructor(mountEl, labelsLayerEl, aircraftRoot, callbacks = {}) {
    this.mountEl = mountEl;
    this.labelsLayerEl = labelsLayerEl;
    this.aircraftRoot = aircraftRoot;
    this.callbacks = callbacks;

    this.isSoftwareGl = detectSoftwareGl();
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xf5f5f5);

    const w = Math.max(200, mountEl.clientWidth || 800);
    const h = Math.max(200, mountEl.clientHeight || 600);
    const aspect = w / h;

    this.perspCamera = new THREE.PerspectiveCamera(34, aspect, 0.1, 400);
    this.perspCamera.up.set(0, 0, 1);

    const frustum = 14;
    this.orthoCamera = new THREE.OrthographicCamera(
      (-frustum * aspect) / 2,
      (frustum * aspect) / 2,
      frustum / 2,
      -frustum / 2,
      0.1,
      400
    );
    this.orthoCamera.up.set(0, 0, 1);

    this.activeCamera = this.perspCamera;
    this.activeView = '3D';
    this.rotateEnabled = true;
    this.panEnabled = false;
    this.orthoFrustum = frustum;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    mountEl.appendChild(this.renderer.domElement);

    // Studio environment reflection for metallic/specular highlights
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    pmrem.dispose();

    // Balanced 3-point studio lighting
    const hemi = new THREE.HemisphereLight(0xdbe8f8, 0xb8b2aa, 0.95);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.55);
    keyLight.position.set(-14, -18, 22);
    keyLight.castShadow = !this.isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -15;
    keyLight.shadow.camera.right = 15;
    keyLight.shadow.camera.top = 15;
    keyLight.shadow.camera.bottom = -15;
    keyLight.shadow.bias = -0.0005;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xdceaff, 0.75);
    rimLight.position.set(24, 16, 12);
    this.scene.add(rimLight);

    this.scene.add(this.aircraftRoot);

    // MATLAB axes box group
    this.axesGroup = new THREE.Group();
    this.axesGroup.name = 'MatlabAxesBox';
    this.scene.add(this.axesGroup);
    this.axesBounds = { xMin: 0, xMax: 18, yMin: -7, yMax: 7, zMin: -1.5, zMax: 3 };
    this.labelAnchors = [];
    this.currentWallConfigKey = '';

    // OrbitControls
    this.target = new THREE.Vector3(9, 0, 0.25);
    this.controls = new OrbitControls(this.activeCamera, this.renderer.domElement);
    this.controls.target.copy(this.target);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 140;
    this.controls.addEventListener('change', () => {
      this.syncAzEl();
      this.updateDynamicWallsIfNeeded();
      this.requestRender();
    });
    this.controls.addEventListener('start', () => {
      this.syncAzEl();
    });

    // Render scheduling state
    this.renderBusy = false;
    this.renderDirty = false;
    this.frameId = 0;
    this.animating = false;
    this.animCallbacks = new Set();
    this.lastAnimTime = 0;
    this._projVec = new THREE.Vector3();

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.mountEl);

    this.setViewPreset('3D', true);
    this.rebuildAxesBox();
  }

  /**
   * Update axes box bounds to wrap the aircraft cleanly with MATLAB-like rounded intervals.
   * @param {object} state
   */
  updateBoundsFromState(state) {
    const L = Math.max(0.5, state.fuselage.length || 18);
    const htTipX = state.horizontalTail.on
      ? state.horizontalTail.x +
        state.horizontalTail.span * 0.5 * Math.tan((state.horizontalTail.sweep * Math.PI) / 180) +
        state.horizontalTail.rootChord * state.horizontalTail.taper
      : L;
    const vtTipX = state.verticalTail.on
      ? state.verticalTail.x +
        state.verticalTail.height * Math.tan((state.verticalTail.sweep * Math.PI) / 180) +
        state.verticalTail.chord * state.verticalTail.taper
      : L;

    let engMaxX = L;
    let engMaxY = 0;
    let engMinZ = -0.5;
    let engMaxZ = 1.0;
    if (state.engines?.on && Number(state.engines.count) > 0) {
      const e = state.engines;
      const r = Math.max((e.diameter || 0.9) * 0.5, e.hasPropeller ? (e.propDiameter || 1.6) * 0.5 : 0);
      const aft = (e.x || 15.6) + (e.length || 2.6) + (e.nozzleLength || 0.55);
      const centerAft = (e.centerX || e.x || 15.6) + (e.length || 2.6) + (e.nozzleLength || 0.55);
      engMaxX = Math.max(aft, e.count === 3 ? centerAft : 0);
      const latMax =
        e.count >= 4
          ? (e.yOffset || 0) + (e.outerSpacing || 1.8) + r
          : e.count >= 2
          ? (e.yOffset || 0) + r
          : Math.abs(e.yOffset || 0) + r;
      engMaxY = latMax;
      engMinZ = Math.min(-0.5, (e.z || 0) - r - 0.25);
      engMaxZ = Math.max(1.0, (e.z || 0) + r + 0.35, e.count === 3 ? (e.centerZ || 0) + r + 0.35 : 1.0);
    }

    let rotorMaxX = 0;
    let rotorMaxY = 0;
    let rotorMinZ = -0.5;
    let rotorMaxZ = 1.0;
    if (state.rotor?.on) {
      const rot = state.rotor;
      const mainR = (rot.mainRotorDiameter || 3.4) * 0.5;
      rotorMaxX = Math.max((rot.mastX || 1) + mainR, (rot.tailRotorX || 3) + (rot.tailRotorDiameter || 0.6) * 0.5);
      rotorMaxY = mainR;
      rotorMaxZ = (rot.mastZ || 0.5) + (rot.mastHeight || 0.35) + 0.5;
      rotorMinZ = rot.skidsOn !== false ? -((rot.skidDrop || 0.42) + 0.65) : -1.0;
    }

    const vtolB = state.vtol?.on ? computeVtolBounds(state.vtol, state) : null;
    const vtolMaxX = vtolB ? vtolB.maxX : 0;
    const vtolMaxY = vtolB ? Math.max(Math.abs(vtolB.minY), Math.abs(vtolB.maxY)) : 0;
    const vtolMinZ = vtolB ? vtolB.minZ : -0.5;
    const vtolMaxZ = vtolB ? vtolB.maxZ : 1.0;

    const maxX = Math.max(L, htTipX, vtTipX, engMaxX, rotorMaxX, vtolMaxX);
    const smallScale = maxX <= 3.0 && (state.wing?.span || 0) <= 3.5;

    const halfSpan = Math.max(
      smallScale ? 0.5 : 1.5,
      state.wing.on ? state.wing.span * 0.5 : 0.6,
      state.horizontalTail.on ? state.horizontalTail.span * 0.5 : 0.4,
      engMaxY,
      rotorMaxY,
      vtolMaxY
    );
    const yLim = smallScale
      ? Number((Math.ceil(halfSpan * 2) / 2).toFixed(1))
      : halfSpan <= 3
      ? Math.ceil(halfSpan)
      : Math.ceil(halfSpan / 2) * 2;

    const vtTop = state.verticalTail.on
      ? state.verticalTail.z + Math.max(0.2, state.verticalTail.height) + (smallScale ? 0.15 : 0.5)
      : smallScale
      ? 0.5
      : 2.0;
    const zMax = smallScale
      ? Math.max(0.5, Number((Math.ceil(Math.max(vtTop, engMaxZ, rotorMaxZ, vtolMaxZ) * 2) / 2).toFixed(1)))
      : Math.max(2.0, Math.ceil(Math.max(vtTop, engMaxZ, rotorMaxZ, vtolMaxZ)));
    const zMin = smallScale
      ? Math.min(-0.5, Math.floor(Math.min(engMinZ, rotorMinZ, vtolMinZ) * 2) / 2)
      : Math.min(-1.0, Math.floor(Math.min(engMinZ, rotorMinZ, vtolMinZ) * 2) / 2);

    const xMax = smallScale
      ? Number((Math.ceil(maxX * 2) / 2).toFixed(1))
      : maxX <= 8
      ? Math.ceil(maxX)
      : Math.ceil(maxX / 2) * 2;
    const spanMax = Math.max(xMax, yLim * 2, 1.5);
    this.controls.minDistance = Math.max(0.5, Math.min(4, spanMax * 0.14));

    this.axesBounds = {
      xMin: 0,
      xMax,
      yMin: -yLim,
      yMax: yLim,
      zMin,
      zMax,
    };
    this.target.set(this.axesBounds.xMax * 0.5, 0, (zMin + zMax) * 0.15);
    this.rebuildAxesBox();
    this.requestRender();
  }

  /**
   * Compute MATLAB Azimuth / Elevation from current camera position relative to target.
   */
  getAzEl() {
    const offset = this.activeCamera.position.clone().sub(this.target);
    const r = offset.length() || 1;
    const el = Math.asin(THREE.MathUtils.clamp(offset.z / r, -1, 1)) * RAD_TO_DEG;
    const horiz = Math.hypot(offset.x, offset.y);
    let az = 0;
    if (horiz > 1e-4) {
      az = Math.atan2(offset.x, -offset.y) * RAD_TO_DEG;
    }
    return { az: Math.round(az), el: Math.round(el) };
  }

  syncAzEl() {
    const { az, el } = this.getAzEl();
    if (this.callbacks.onAzElChange) {
      this.callbacks.onAzElChange(az, el);
    }
  }

  /**
   * Position camera using MATLAB Azimuth / Elevation angles.
   */
  setCameraAzEl(azDeg, elDeg, distance) {
    const az = azDeg * DEG_TO_RAD;
    const el = elDeg * DEG_TO_RAD;
    const dir = new THREE.Vector3(
      Math.cos(el) * Math.sin(az),
      -Math.cos(el) * Math.cos(az),
      Math.sin(el)
    );
    this.activeCamera.position.copy(this.target).addScaledVector(dir, distance);
    if (Math.abs(elDeg) > 88) {
      // Top view: align X nose->tail along screen horizontal/vertical cleanly
      this.activeCamera.up.set(0, 1, 0);
    } else {
      this.activeCamera.up.set(0, 0, 1);
    }
    this.activeCamera.lookAt(this.target);
    this.controls.target.copy(this.target);
    this.controls.update();
    this.syncAzEl();
    this.updateDynamicWallsIfNeeded();
    this.requestRender();
  }

  setViewPreset(viewName, silent = false) {
    this.activeView = viewName;
    const w = Math.max(200, this.mountEl.clientWidth || 800);
    const h = Math.max(200, this.mountEl.clientHeight || 600);
    const aspect = w / h;

    const spanL = this.axesBounds.xMax - this.axesBounds.xMin;
    const spanW = this.axesBounds.yMax - this.axesBounds.yMin;
    const spanH = this.axesBounds.zMax - this.axesBounds.zMin;
    const maxDim = Math.max(spanL, spanW, spanH * 2.15, 1.5);

    if (viewName === '3D') {
      this.activeCamera = this.perspCamera;
      this.controls.object = this.perspCamera;
      this.setCameraAzEl(-66, 16, maxDim * 1.65);
    } else {
      this.activeCamera = this.orthoCamera;
      this.controls.object = this.orthoCamera;
      this.orthoFrustum = maxDim * 1.14;
      this.updateOrthoFrustum(aspect);
      const orthoDist = Math.max(15, maxDim * 2.5);
      if (viewName === 'SIDE') {
        this.setCameraAzEl(0, 0, orthoDist);
      } else if (viewName === 'TOP') {
        this.setCameraAzEl(0, 90, orthoDist);
      } else if (viewName === 'FRONT') {
        this.setCameraAzEl(-90, 0, orthoDist);
      }
    }
    this.rebuildAxesBox();

    this.applyControlMode();
    if (!silent && this.callbacks.onStatusChange) {
      this.callbacks.onStatusChange(`${viewName} VIEW`);
    }
    this.requestRender();
  }

  toggleRotate3D() {
    this.rotateEnabled = !this.rotateEnabled;
    if (this.rotateEnabled) this.panEnabled = false;
    this.applyControlMode();
    if (this.callbacks.onStatusChange) {
      this.callbacks.onStatusChange(
        this.rotateEnabled
          ? '3D rotation enabled - drag aircraft with mouse'
          : '3D rotation disabled'
      );
    }
  }

  togglePan() {
    this.panEnabled = !this.panEnabled;
    this.applyControlMode();
    if (this.callbacks.onStatusChange) {
      this.callbacks.onStatusChange(
        this.panEnabled ? 'Pan mode enabled - drag to pan' : 'Pan mode disabled'
      );
    }
  }

  applyControlMode() {
    this.controls.enableRotate = this.rotateEnabled;
    this.controls.enablePan = true;
    this.controls.enableZoom = true;
    if (this.panEnabled) {
      this.controls.mouseButtons.LEFT = THREE.MOUSE.PAN;
    } else if (this.rotateEnabled) {
      this.controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
    } else {
      this.controls.mouseButtons.LEFT = null;
    }
    this.controls.mouseButtons.RIGHT = THREE.MOUSE.PAN;
    this.controls.mouseButtons.MIDDLE = THREE.MOUSE.DOLLY;
  }

  zoomStep(factor) {
    if (this.activeCamera === this.perspCamera) {
      const offset = this.perspCamera.position.clone().sub(this.target);
      const nextDist = THREE.MathUtils.clamp(offset.length() * factor, 0.75, 130);
      offset.setLength(nextDist);
      this.perspCamera.position.copy(this.target).add(offset);
      this.controls.update();
    } else {
      this.orthoFrustum = THREE.MathUtils.clamp(this.orthoFrustum * factor, 0.75, 80);
      const w = Math.max(200, this.mountEl.clientWidth || 800);
      const h = Math.max(200, this.mountEl.clientHeight || 600);
      this.updateOrthoFrustum(w / h);
    }
    if (this.callbacks.onStatusChange) {
      this.callbacks.onStatusChange(factor < 1 ? '3D zoom in' : '3D zoom out');
    }
    this.requestRender();
  }

  updateOrthoFrustum(aspect) {
    this.orthoCamera.left = (-this.orthoFrustum * aspect) / 2;
    this.orthoCamera.right = (this.orthoFrustum * aspect) / 2;
    this.orthoCamera.top = this.orthoFrustum / 2;
    this.orthoCamera.bottom = -this.orthoFrustum / 2;
    this.orthoCamera.updateProjectionMatrix();
  }

  handleResize() {
    const w = Math.max(200, this.mountEl.clientWidth || 800);
    const h = Math.max(200, this.mountEl.clientHeight || 600);
    const aspect = w / h;
    this.perspCamera.aspect = aspect;
    this.perspCamera.updateProjectionMatrix();
    this.updateOrthoFrustum(aspect);
    this.renderer.setSize(w, h);
    this.requestRender();
  }

  updateDynamicWallsIfNeeded() {
    const camPos = this.activeCamera.position;
    const xBack = camPos.x < this.target.x ? 'max' : 'min';
    const yBack = camPos.y < this.target.y ? 'max' : 'min';
    const key = `${xBack}|${yBack}`;
    if (key !== this.currentWallConfigKey) {
      this.currentWallConfigKey = key;
      this.rebuildAxesBox();
    }
  }

  /**
   * Build MATLAB-style 3D axes box: floor + two back walls, light grid, ticks, and projected label anchors.
   */
  rebuildAxesBox() {
    while (this.axesGroup.children.length > 0) {
      const c = this.axesGroup.children[0];
      this.axesGroup.remove(c);
      if (c.geometry) c.geometry.dispose();
      if (c.material) c.material.dispose();
    }
    this.labelAnchors = [];

    const { xMin, xMax, yMin, yMax, zMin, zMax } = this.axesBounds;
    const camPos = this.activeCamera.position;
    const xWall = camPos.x < this.target.x ? xMax : xMin;
    const yWall = camPos.y < this.target.y ? yMax : yMin;
    const xFront = xWall === xMax ? xMin : xMax;
    const yFront = yWall === yMax ? yMin : yMax;

    // Transparent floor & translucent walls so the underside of the aircraft is never occluded
    const floorMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.04,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: 2,
      polygonOffsetUnits: 2,
    });
    const wallMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: 2,
      polygonOffsetUnits: 2,
    });
    const addQuad = (p0, p1, p2, p3, mat, order) => {
      const g = new THREE.BufferGeometry();
      const verts = new Float32Array([
        p0[0], p0[1], p0[2],
        p1[0], p1[1], p1[2],
        p2[0], p2[1], p2[2],
        p0[0], p0[1], p0[2],
        p2[0], p2[1], p2[2],
        p3[0], p3[1], p3[2],
      ]);
      g.setAttribute('position', new THREE.BufferAttribute(verts, 3));
      const mesh = new THREE.Mesh(g, mat);
      mesh.renderOrder = order;
      this.axesGroup.add(mesh);
    };
    // Floor (z = zMin) — transparent so looking from below reveals the aircraft belly
    addQuad([xMin, yMin, zMin], [xMax, yMin, zMin], [xMax, yMax, zMin], [xMin, yMax, zMin], floorMat, -10);
    // Back X wall (x = xWall)
    addQuad([xWall, yMin, zMin], [xWall, yMax, zMin], [xWall, yMax, zMax], [xWall, yMin, zMax], wallMat, -10);
    // Back Y wall (y = yWall)
    addQuad([xMin, yWall, zMin], [xMax, yWall, zMin], [xMax, yWall, zMax], [xMin, yWall, zMax], wallMat, -10);

    // Grid lines
    const gridVerts = [];
    const pushGrid = (a, b) => gridVerts.push(a[0], a[1], a[2], b[0], b[1], b[2]);

    const xSpan = xMax - xMin;
    const ySpan = yMax - yMin;
    const zSpan = zMax - zMin;
    const xStep = xSpan <= 2.5 ? 0.5 : xSpan <= 8 ? 1 : xSpan <= 24 ? 2 : 4;
    const yStep = ySpan <= 2.5 ? 0.5 : ySpan <= 6 ? 1 : ySpan >= 22 ? 4 : 2;
    const zStep = zSpan <= 1.6 ? 0.5 : zSpan >= 8 ? 2 : 1;

    const zStart = zStep < 1 ? Math.ceil(zMin * 2) / 2 : Math.ceil(zMin);
    const yStart = Math.ceil((yMin - 1e-4) / yStep) * yStep;

    for (let x = xMin; x <= xMax + 1e-4; x += xStep) {
      pushGrid([x, yMin, zMin], [x, yMax, zMin]);
      pushGrid([x, yWall, zMin], [x, yWall, zMax]);
    }
    for (let y = yStart; y <= yMax + 1e-4; y += yStep) {
      pushGrid([xMin, y, zMin], [xMax, y, zMin]);
      pushGrid([xWall, y, zMin], [xWall, y, zMax]);
    }
    for (let z = zStart; z <= zMax + 1e-4; z += zStep) {
      pushGrid([xMin, yWall, z], [xMax, yWall, z]);
      pushGrid([xWall, yMin, z], [xWall, yMax, z]);
    }

    const gridGeo = new THREE.BufferGeometry();
    gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(gridVerts, 3));
    const gridMat = new THREE.LineBasicMaterial({
      color: 0xd0d0d0,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    const gridLines = new THREE.LineSegments(gridGeo, gridMat);
    gridLines.renderOrder = -9;
    this.axesGroup.add(gridLines);

    // Bounding box dark outline (all 12 edges)
    const boxVerts = [];
    const pushEdge = (a, b) => boxVerts.push(a[0], a[1], a[2], b[0], b[1], b[2]);
    // Bottom & top rectangles
    pushEdge([xMin, yMin, zMin], [xMax, yMin, zMin]);
    pushEdge([xMax, yMin, zMin], [xMax, yMax, zMin]);
    pushEdge([xMax, yMax, zMin], [xMin, yMax, zMin]);
    pushEdge([xMin, yMax, zMin], [xMin, yMin, zMin]);

    pushEdge([xMin, yMin, zMax], [xMax, yMin, zMax]);
    pushEdge([xMax, yMin, zMax], [xMax, yMax, zMax]);
    pushEdge([xMax, yMax, zMax], [xMin, yMax, zMax]);
    pushEdge([xMin, yMax, zMax], [xMin, yMin, zMax]);

    // Vertical corners
    pushEdge([xMin, yMin, zMin], [xMin, yMin, zMax]);
    pushEdge([xMax, yMin, zMin], [xMax, yMin, zMax]);
    pushEdge([xMax, yMax, zMin], [xMax, yMax, zMax]);
    pushEdge([xMin, yMax, zMin], [xMin, yMax, zMax]);

    const boxGeo = new THREE.BufferGeometry();
    boxGeo.setAttribute('position', new THREE.Float32BufferAttribute(boxVerts, 3));
    const boxMat = new THREE.LineBasicMaterial({ color: 0x444444 });
    const boxLines = new THREE.LineSegments(boxGeo, boxMat);
    boxLines.renderOrder = -8;
    this.axesGroup.add(boxLines);

    // Tick anchors & Axis title anchors on front-facing edges
    const yTickSide = yFront;
    const xTickSide = xFront;
    const ySign = yTickSide === yMax ? 1 : -1;
    const xSign = xTickSide === xMax ? 1 : -1;

    const showX = this.activeView !== 'FRONT';
    const showY = this.activeView !== 'SIDE';
    const showZ = this.activeView !== 'TOP';

    const isOrthoSide = this.activeView === 'SIDE';
    const isOrthoFront = this.activeView === 'FRONT';
    const isOrthoTop = this.activeView === 'TOP';

    const refSpan = Math.max(xSpan, ySpan, 2);
    const tickPad = Math.max(0.08, Math.min(0.65, refSpan * 0.045));
    const titlePad = tickPad * 2.7;
    const zTickPad = Math.max(0.06, Math.min(0.4, refSpan * 0.03));
    const zTitlePad = zTickPad * 3.2;

    const fmtTick = (val) => String(Number(val.toFixed(2)));

    if (showX) {
      for (let x = xMin; x <= xMax + 1e-4; x += xStep) {
        this.labelAnchors.push({
          pos: isOrthoSide || isOrthoTop
            ? new THREE.Vector3(x, yTickSide, zMin)
            : new THREE.Vector3(x, yTickSide + ySign * tickPad, zMin),
          text: fmtTick(x),
          isTitle: false,
          screenDx: 0,
          screenDy: isOrthoSide || isOrthoTop ? 12 : 0,
        });
      }
      this.labelAnchors.push({
        pos: isOrthoSide || isOrthoTop
          ? new THREE.Vector3(0.5 * (xMin + xMax), yTickSide, zMin)
          : new THREE.Vector3(0.5 * (xMin + xMax), yTickSide + ySign * titlePad, zMin),
        text: 'X [m]',
        isTitle: true,
        screenDx: 0,
        screenDy: isOrthoSide || isOrthoTop ? 27 : 8,
      });
    }

    if (showY) {
      for (let y = yStart; y <= yMax + 1e-4; y += yStep) {
        if (Math.abs(y - yMin) < 1e-4 || Math.abs(y - yMax) < 1e-4) continue;
        this.labelAnchors.push({
          pos: isOrthoFront || isOrthoTop
            ? new THREE.Vector3(xTickSide, y, zMin)
            : new THREE.Vector3(xTickSide + xSign * tickPad, y, zMin),
          text: fmtTick(y),
          isTitle: false,
          screenDx: isOrthoTop ? -14 : 0,
          screenDy: isOrthoFront ? 12 : 0,
        });
      }
      this.labelAnchors.push({
        pos: isOrthoFront || isOrthoTop
          ? new THREE.Vector3(xTickSide, 0.5 * (yMin + yMax), zMin)
          : new THREE.Vector3(xTickSide + xSign * titlePad, 0.5 * (yMin + yMax), zMin),
        text: 'Y [m]',
        isTitle: true,
        screenDx: isOrthoTop ? -36 : 0,
        screenDy: isOrthoFront ? 27 : 8,
      });
    }

    if (showZ) {
      for (let z = zStart; z <= zMax + 1e-4; z += zStep) {
        this.labelAnchors.push({
          pos: isOrthoSide || isOrthoFront
            ? new THREE.Vector3(xTickSide, yWall, z)
            : new THREE.Vector3(xTickSide + xSign * zTickPad, yWall, z),
          text: fmtTick(z),
          isTitle: false,
          screenDx: isOrthoSide || isOrthoFront ? 12 : 0,
          screenDy: 0,
        });
      }
      this.labelAnchors.push({
        pos: isOrthoSide || isOrthoFront
          ? new THREE.Vector3(xTickSide, yWall, 0.5 * (zMin + zMax))
          : new THREE.Vector3(xTickSide + xSign * zTitlePad, yWall, 0.5 * (zMin + zMax)),
        text: 'Z [m]',
        isTitle: true,
        screenDx: isOrthoSide || isOrthoFront ? 32 : 12,
        screenDy: 0,
      });
    }

    this.syncAxisDomLabels();
  }

  syncAxisDomLabels() {
    const w = this.mountEl.clientWidth || 800;
    const h = this.mountEl.clientHeight || 600;
    // Rebuild DOM label pool if length changed
    if (this.labelsLayerEl.childElementCount !== this.labelAnchors.length) {
      this.labelsLayerEl.innerHTML = '';
      for (const anchor of this.labelAnchors) {
        const span = document.createElement('span');
        span.className = anchor.isTitle ? 'axis-title-label' : 'axis-tick-label';
        span.textContent = anchor.text;
        this.labelsLayerEl.appendChild(span);
      }
    }

    const children = this.labelsLayerEl.children;
    for (let i = 0; i < this.labelAnchors.length; i++) {
      const anchor = this.labelAnchors[i];
      const el = children[i];
      const expectedClass = anchor.isTitle ? 'axis-title-label' : 'axis-tick-label';
      if (el.className !== expectedClass) el.className = expectedClass;
      if (el.textContent !== anchor.text) el.textContent = anchor.text;
      this._projVec.copy(anchor.pos).project(this.activeCamera);
      if (this._projVec.z > 1) {
        el.style.display = 'none';
        continue;
      }
      const sx = (this._projVec.x * 0.5 + 0.5) * w + (anchor.screenDx || 0);
      const sy = (-this._projVec.y * 0.5 + 0.5) * h + (anchor.screenDy || 0);
      el.style.display = 'block';
      el.style.left = `${sx.toFixed(1)}px`;
      el.style.top = `${sy.toFixed(1)}px`;
    }
  }

  /**
   * Register per-frame callback used during active control-surface animations.
   * @param {(dt: number, nowSec: number) => boolean} fn - returns true if still active
   */
  addAnimationLoop(fn) {
    this.animCallbacks.add(fn);
    this.startLoopIfNeeded();
  }

  startLoopIfNeeded() {
    if (this.animating) return;
    this.animating = true;
    this.lastAnimTime = performance.now();
    const tick = () => {
      if (!this.animating) return;
      const now = performance.now();
      const dt = Math.min(0.1, (now - this.lastAnimTime) / 1000);
      this.lastAnimTime = now;

      let anyActive = false;
      for (const fn of this.animCallbacks) {
        if (fn(dt, now / 1000)) anyActive = true;
      }

      this.controls.update();
      this.renderer.render(this.scene, this.activeCamera);
      this.syncAxisDomLabels();

      if (!anyActive) {
        this.animating = false;
        return;
      }

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.afterDraw(tick);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  afterDraw(cb) {
    const gl = this.renderer.getContext();
    const sync = gl.fenceSync && gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!sync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    gl.flush();
    const poll = () => {
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  requestRender() {
    if (this.animating) return;
    if (this.renderBusy) {
      this.renderDirty = true;
      return;
    }
    this.renderBusy = true;
    this.frameId = requestAnimationFrame(() => {
      this.renderDirty = false;
      this.controls.update();
      this.renderer.render(this.scene, this.activeCamera);
      this.syncAxisDomLabels();
      const done = () => {
        this.renderBusy = false;
        if (this.renderDirty) this.requestRender();
      };
      if (this.isSoftwareGl) {
        this.afterDraw(done);
      } else {
        done();
      }
    });
  }

  dispose() {
    this.animating = false;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    this.controls.dispose();
    if (this.envRT) this.envRT.dispose();
    this.renderer.dispose();
  }
}
