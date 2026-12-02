/**
 * Parametric Aircraft Designer Web - Application Entry Point.
 * Coordinates the desktop UI shell, AircraftStore, Three.js viewport,
 * incremental geometry rebuilds, control-surface animation, and JSON/STL I/O.
 */

import './style.css';
import { AircraftBuilder } from './geometry/aircraft.js';
import { parseConfigJson, saveConfigJson } from './io/json.js';
import { exportAircraftBinaryStl } from './io/stl.js';
import { AircraftViewport } from './scene/viewport.js';
import { AIRCRAFT_PRESET_GROUPS, createPresetConfig, getPresetById } from './state/presets.js';
import { AircraftStore } from './state/store.js';
import { PanelsRenderer } from './ui/panels.js';
import { StatusBar } from './ui/status.js';

const DESIGN_TABS = [
  'Fuselage',
  'Wing',
  'Wing Fairing',
  'Horizontal Tail',
  'Vertical Tail',
  'Cockpit',
  'Air Inlet',
  'Engines',
  'Rotor / VTOL',
];

function createApp() {
  const rootEl = document.getElementById('app');
  rootEl.innerHTML = '';

  const shell = document.createElement('div');
  shell.className = 'app-shell';

  // Top Title Bar
  const titlebar = document.createElement('header');
  titlebar.className = 'app-titlebar';
  const title = document.createElement('div');
  title.className = 'app-title';
  title.textContent = 'PARAMETRIC AIRCRAFT DESIGNER WEB - VERSION 5';

  const titleControls = document.createElement('div');
  titleControls.className = 'app-titlebar-controls';
  const presetLabel = document.createElement('label');
  presetLabel.className = 'preset-label';
  presetLabel.textContent = 'Initial Model:';
  const presetSelect = document.createElement('select');
  presetSelect.className = 'preset-select';
  presetSelect.setAttribute('aria-label', 'Initial Aircraft Model');
  for (const grp of AIRCRAFT_PRESET_GROUPS) {
    const og = document.createElement('optgroup');
    og.label = grp.label;
    for (const item of grp.items) {
      const opt = document.createElement('option');
      opt.value = item.id;
      opt.textContent = item.name;
      og.appendChild(opt);
    }
    presetSelect.appendChild(og);
  }
  presetSelect.value = 'v22';
  presetLabel.appendChild(presetSelect);

  const subtitle = document.createElement('div');
  subtitle.className = 'app-subtitle';
  subtitle.textContent = 'V5 • 20 Engineering Presets, VTOL Transition & Tilt-Rotor/Wing/STOVL';
  titleControls.append(presetLabel, subtitle);
  titlebar.append(title, titleControls);
  shell.appendChild(titlebar);

  // Main Workspace (Left Panel + Right Viewport)
  const workspace = document.createElement('div');
  workspace.className = 'app-workspace';

  // Left Column
  const leftCol = document.createElement('aside');
  leftCol.className = 'left-column';

  const topTabs = document.createElement('div');
  topTabs.className = 'top-tabs';
  topTabs.setAttribute('role', 'tablist');
  const btnDesignTab = document.createElement('button');
  btnDesignTab.type = 'button';
  btnDesignTab.className = 'top-tab-btn is-active';
  btnDesignTab.textContent = 'Design';
  btnDesignTab.setAttribute('role', 'tab');

  const btnFlyTab = document.createElement('button');
  btnFlyTab.type = 'button';
  btnFlyTab.className = 'top-tab-btn';
  btnFlyTab.textContent = 'Fly';
  btnFlyTab.setAttribute('role', 'tab');
  topTabs.append(btnDesignTab, btnFlyTab);

  const leftPanelBody = document.createElement('div');
  leftPanelBody.className = 'left-panel-body';

  // Scrollable Design Sub-Tabs Strip with < > arrows
  const subtabBar = document.createElement('div');
  subtabBar.className = 'subtab-bar';
  const btnPrevSub = document.createElement('button');
  btnPrevSub.type = 'button';
  btnPrevSub.className = 'subtab-scroll-arrow';
  btnPrevSub.textContent = '<';
  btnPrevSub.setAttribute('aria-label', 'Scroll design tabs left');
  const subtabStrip = document.createElement('div');
  subtabStrip.className = 'subtab-strip';
  const btnNextSub = document.createElement('button');
  btnNextSub.type = 'button';
  btnNextSub.className = 'subtab-scroll-arrow';
  btnNextSub.textContent = '>';
  btnNextSub.setAttribute('aria-label', 'Scroll design tabs right');

  const subtabButtons = new Map();
  for (const name of DESIGN_TABS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'subtab-btn';
    b.textContent = name;
    subtabStrip.appendChild(b);
    subtabButtons.set(name, b);
  }
  subtabBar.append(subtabStrip, btnPrevSub, btnNextSub);

  btnPrevSub.addEventListener('click', () => {
    subtabStrip.scrollBy({ left: -120, behavior: 'smooth' });
  });
  btnNextSub.addEventListener('click', () => {
    subtabStrip.scrollBy({ left: 120, behavior: 'smooth' });
  });

  const panelScroll = document.createElement('div');
  panelScroll.className = 'panel-scroll';

  leftPanelBody.append(subtabBar, panelScroll);

  // Left Footer: Az/El + Status line
  const leftFooter = document.createElement('div');
  leftFooter.className = 'left-footer';
  const azElSpan = document.createElement('span');
  azElSpan.className = 'az-el-readout';
  azElSpan.textContent = 'Az: -66 El: 16';
  const statusSpan = document.createElement('span');
  statusSpan.className = 'status-text';
  statusSpan.textContent = 'Ready';
  leftFooter.append(azElSpan, statusSpan);

  leftCol.append(topTabs, leftPanelBody, leftFooter);

  // Right Column
  const rightCol = document.createElement('main');
  rightCol.className = 'right-column';

  const viewportBox = document.createElement('div');
  viewportBox.className = 'viewport-container';

  const overlayStats = document.createElement('div');
  overlayStats.className = 'viewport-overlay-stats';
  overlayStats.setAttribute('data-testid', 'aircraft-metrics');

  const vpTitle = document.createElement('div');
  vpTitle.className = 'viewport-title';
  vpTitle.textContent = '3D AIRCRAFT';

  const canvasMount = document.createElement('div');
  canvasMount.className = 'viewport-canvas-mount';
  canvasMount.setAttribute('data-testid', 'viewport-mount');

  const axisLabelsLayer = document.createElement('div');
  axisLabelsLayer.className = 'axis-labels-layer';

  viewportBox.append(overlayStats, vpTitle, canvasMount, axisLabelsLayer);

  const flyRightWorkspace = document.createElement('div');
  flyRightWorkspace.className = 'fly-right-workspace hidden';

  // Bottom Toolbar: Aircraft Tools / Camera
  const toolsBox = document.createElement('div');
  toolsBox.className = 'tools-groupbox';
  const toolsTitle = document.createElement('div');
  toolsTitle.className = 'tools-groupbox-title';
  toolsTitle.textContent = 'Aircraft Tools / Camera';
  const toolsRow = document.createElement('div');
  toolsRow.className = 'tools-row';

  const makeToolBtn = (label) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    return b;
  };

  const btnSave = makeToolBtn('SAVE CONFIG');
  const btnLoad = makeToolBtn('LOAD CONFIG');
  const btnReset = makeToolBtn('RESET');
  const btnRotate = makeToolBtn('ROTATE 3D');
  const btnView3D = makeToolBtn('3D');
  const btnViewSide = makeToolBtn('SIDE');
  const btnViewTop = makeToolBtn('TOP');
  const btnViewFront = makeToolBtn('FRONT');
  const gapEl = document.createElement('span');
  gapEl.className = 'tools-gap';
  const btnPan = makeToolBtn('PAN');
  const btnZoomIn = makeToolBtn('ZOOM +');
  const btnZoomOut = makeToolBtn('ZOOM -');
  const btnStl = makeToolBtn('EXPORT STL');
  const btnUndo = makeToolBtn('UNDO');

  toolsRow.append(
    btnSave,
    btnLoad,
    btnReset,
    btnRotate,
    btnView3D,
    btnViewSide,
    btnViewTop,
    btnViewFront,
    gapEl,
    btnPan,
    btnZoomIn,
    btnZoomOut,
    btnStl,
    btnUndo
  );

  // Row 2: Glass View & Transparency % controls
  const displayRow = document.createElement('div');
  displayRow.className = 'tools-display-row';

  const btnGlass = makeToolBtn('GLASS VIEW');
  btnGlass.setAttribute('aria-pressed', 'false');

  const transpLabel = document.createElement('label');
  transpLabel.className = 'tools-disp-label';
  transpLabel.textContent = 'Transparency';

  const transpSlider = document.createElement('input');
  transpSlider.type = 'range';
  transpSlider.className = 'tools-transp-slider';
  transpSlider.min = '0';
  transpSlider.max = '90';
  transpSlider.step = '5';
  transpSlider.value = '0';
  transpSlider.setAttribute('aria-label', 'Aircraft transparency percentage');
  transpLabel.appendChild(transpSlider);

  const transpVal = document.createElement('span');
  transpVal.className = 'tools-transp-val';
  transpVal.setAttribute('data-testid', 'transparency-value');
  transpVal.textContent = '0%';

  const presetBtns = new Map();
  for (const pct of [0, 25, 50, 75]) {
    const b = makeToolBtn(`${pct}%`);
    b.classList.add('tools-pct-btn');
    b.setAttribute('aria-label', `Set transparency ${pct}%`);
    presetBtns.set(pct, b);
  }

  const vtolWrap = document.createElement('div');
  vtolWrap.className = 'tools-vtol-wrap hidden';

  const vtolLabel = document.createElement('label');
  vtolLabel.className = 'tools-disp-label';
  vtolLabel.textContent = 'VTOL Transition';

  const btnCruiseVtol = makeToolBtn('CRUISE 0°');
  btnCruiseVtol.setAttribute('aria-label', 'Set VTOL transition to Cruise 0 degrees');

  const transitionSlider = document.createElement('input');
  transitionSlider.type = 'range';
  transitionSlider.className = 'tools-vtol-slider';
  transitionSlider.min = '0';
  transitionSlider.max = '95';
  transitionSlider.step = '1';
  transitionSlider.value = '90';
  transitionSlider.setAttribute('aria-label', 'VTOL transition angle in degrees');
  vtolLabel.appendChild(transitionSlider);

  const vtolVal = document.createElement('span');
  vtolVal.className = 'tools-vtol-val';
  vtolVal.setAttribute('data-testid', 'vtol-transition-value');
  vtolVal.textContent = '90°';

  const btnHoverVtol = makeToolBtn('HOVER 90°');
  btnHoverVtol.setAttribute('aria-label', 'Set VTOL transition to Hover 90 degrees');

  const btnAnimVtol = makeToolBtn('ANIMATE VTOL');
  btnAnimVtol.setAttribute('aria-pressed', 'false');

  vtolWrap.append(btnCruiseVtol, vtolLabel, vtolVal, btnHoverVtol, btnAnimVtol);

  displayRow.append(
    btnGlass,
    transpLabel,
    transpVal,
    ...Array.from(presetBtns.values()),
    vtolWrap
  );

  toolsBox.append(toolsTitle, toolsRow, displayRow);

  // Hidden file input for LOAD CONFIG
  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = '.json,application/json';
  fileInput.className = 'hidden';
  toolsBox.appendChild(fileInput);

  rightCol.append(viewportBox, flyRightWorkspace, toolsBox);
  workspace.append(leftCol, rightCol);
  shell.appendChild(workspace);
  rootEl.appendChild(shell);

  // Instantiate Core Subsystems (Version 5 opens on Bell Boeing V-22 Osprey tiltrotor)
  const store = new AircraftStore(createPresetConfig('v22'));
  const statusBar = new StatusBar(azElSpan, statusSpan);
  const aircraftBuilder = new AircraftBuilder();
  const viewport = new AircraftViewport(canvasMount, axisLabelsLayer, aircraftBuilder.root, {
    onAzElChange: (az, el) => statusBar.setAzEl(az, el),
    onStatusChange: (msg) => statusBar.setStatus(msg),
  });

  const syncCameraToolButtons = () => {
    btnRotate.classList.toggle('is-active', viewport.rotateEnabled);
    btnPan.classList.toggle('is-active', viewport.panEnabled);
    btnView3D.classList.toggle('is-active', viewport.activeView === '3D');
    btnViewSide.classList.toggle('is-active', viewport.activeView === 'SIDE');
    btnViewTop.classList.toggle('is-active', viewport.activeView === 'TOP');
    btnViewFront.classList.toggle('is-active', viewport.activeView === 'FRONT');
  };

  const syncDisplayControls = (state) => {
    const disp = state.display || { glassMode: false, transparencyPct: 0 };
    const pct = Math.max(0, Math.min(90, Math.round(Number(disp.transparencyPct) || 0)));
    btnGlass.classList.toggle('is-active', Boolean(disp.glassMode));
    btnGlass.setAttribute('aria-pressed', disp.glassMode ? 'true' : 'false');
    transpSlider.value = String(pct);
    transpVal.textContent = `${pct}%`;
    for (const [val, b] of presetBtns.entries()) {
      b.classList.toggle('is-active', pct === val);
    }
    if (state.ui?.presetId && presetSelect.value !== state.ui.presetId) {
      presetSelect.value = state.ui.presetId;
    }

    const vt = state.vtol;
    const vtolVisible = Boolean(vt?.on);
    vtolWrap.classList.toggle('hidden', !vtolVisible);
    if (vtolVisible) {
      const deg = Math.max(0, Math.min(95, Math.round(Number(vt.transitionDeg) || 0)));
      transitionSlider.value = String(deg);
      vtolVal.textContent = `${deg}°`;
      btnCruiseVtol.classList.toggle('is-active', deg <= 5);
      btnHoverVtol.classList.toggle('is-active', deg >= 85);
      btnAnimVtol.classList.toggle('is-active', Boolean(vt.animating));
      btnAnimVtol.setAttribute('aria-pressed', vt.animating ? 'true' : 'false');
      btnAnimVtol.textContent = vt.animating ? 'STOP VTOL' : 'ANIMATE VTOL';
    }
  };

  const updateOverlayStats = (state) => {
    const m = aircraftBuilder.computeOverlayMetrics(state);
    const lines = [
      `L = ${m.length.toFixed(2)} m`,
      `Max width = ${m.maxWidth.toFixed(2)} m`,
      `Wing span = ${m.wingSpan.toFixed(2)} m`,
    ];
    if (m.rotorDiameter > 0) {
      lines.push(`Rotor dia = ${m.rotorDiameter.toFixed(2)} m`);
    }
    overlayStats.innerHTML = lines.join('<br>');
  };

  // Control-surface & VTOL transition sinusoidal animation callback
  const ensureAnimationLoop = () => {
    const s = store.getState();
    const anyAnim =
      Object.values(s.wing.controlSurfaces).some((c) => c.animating) ||
      s.horizontalTail.elevator.animating ||
      s.verticalTail.rudder.animating ||
      Boolean(s.vtol?.on && s.vtol?.animating);
    if (!anyAnim) return;

    viewport.addAnimationLoop((_dt, nowSec) => {
      const cur = store.getState();
      let active = false;
      const omega = 3.2; // rad/s oscillation
      const wave = Math.sin(nowSec * omega);

      for (const cs of Object.values(cur.wing.controlSurfaces)) {
        if (cs.animating && cur.wing.controlSurfacesOn && cs.enabled) {
          const mid = 0.5 * (cs.minDeg + cs.maxDeg);
          const amp = 0.5 * (cs.maxDeg - cs.minDeg);
          cs.deflection = mid + amp * wave;
          active = true;
        }
      }

      const el = cur.horizontalTail.elevator;
      if (el.animating && cur.horizontalTail.elevatorOn) {
        const mid = 0.5 * (el.minDeg + el.maxDeg);
        const amp = 0.5 * (el.maxDeg - el.minDeg);
        el.deflection = mid + amp * wave;
        active = true;
      }

      const rud = cur.verticalTail.rudder;
      if (rud.animating && rud.on) {
        rud.deflection = (rud.maxDeflection || 20) * wave;
        active = true;
      }

      if (cur.vtol?.on && cur.vtol?.animating) {
        const deg = 45 + 45 * Math.sin(nowSec * 1.35);
        cur.vtol.transitionDeg = deg;
        const rDeg = Math.round(deg);
        transitionSlider.value = String(rDeg);
        vtolVal.textContent = `${rDeg}°`;
        active = true;
      }

      aircraftBuilder.applyControlDeflections(cur);
      return active;
    });
  };

  const panels = new PanelsRenderer(panelScroll, flyRightWorkspace, store, {
    onControlSurfaceAnimateChange: () => {
      ensureAnimationLoop();
      viewport.requestRender();
    },
  });

  const syncTabsVisibility = (state) => {
    const isFly = state.ui.topTab === 'Fly';
    btnDesignTab.classList.toggle('is-active', !isFly);
    btnFlyTab.classList.toggle('is-active', isFly);
    subtabBar.classList.toggle('hidden', isFly);
    viewportBox.classList.toggle('hidden', isFly);
    flyRightWorkspace.classList.toggle('hidden', !isFly);

    for (const [name, b] of subtabButtons.entries()) {
      const active = state.ui.designTab === name;
      b.classList.toggle('is-active', active);
      if (active && !isFly) {
        b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    }
    btnUndo.disabled = !store.canUndo();
  };

  // Debounce timer for rapid geometry changes
  let rebuildTimer = 0;
  let pendingDirty = new Set();

  const applyStoreUpdate = (state, meta) => {
    statusBar.setStatus(meta.status);
    syncTabsVisibility(state);
    syncDisplayControls(state);

    for (const d of meta.dirty || ['all']) {
      pendingDirty.add(d);
    }

    const flush = () => {
      const dirtyList = Array.from(pendingDirty);
      pendingDirty.clear();
      const geoDirty = dirtyList.filter(
        (d) => d !== 'performance' && d !== 'ui' && d !== 'display' && d !== 'vtol-pose'
      );
      if (geoDirty.length > 0) {
        aircraftBuilder.rebuild(state, geoDirty);
        viewport.updateBoundsFromState(state);
        updateOverlayStats(state);
        viewport.requestRender();
      } else {
        aircraftBuilder.applyControlDeflections(state);
        aircraftBuilder.applyDisplayAppearance(state);
        viewport.requestRender();
      }
      if (!dirtyList.every((d) => d === 'display' || d === 'vtol-pose')) {
        panels.render();
      }
    };

    // Immediate for tab/UI/display/vtol-pose switches; lightweight micro-debounce for rapid field edits
    if (
      meta.dirty?.includes('ui') ||
      meta.dirty?.includes('all') ||
      meta.dirty?.includes('display') ||
      meta.dirty?.includes('vtol-pose')
    ) {
      clearTimeout(rebuildTimer);
      flush();
    } else {
      clearTimeout(rebuildTimer);
      rebuildTimer = window.setTimeout(flush, 12);
    }
  };

  store.subscribe(applyStoreUpdate);

  // Preset Model Switcher
  presetSelect.addEventListener('change', () => {
    const id = presetSelect.value;
    const info = getPresetById(id);
    const nextCfg = createPresetConfig(id);
    // Preserve current active design/fly tab & display settings when browsing models
    const curState = store.getState();
    nextCfg.ui.topTab = curState.ui.topTab;
    nextCfg.ui.units = curState.ui.units;
    nextCfg.display = { ...(curState.display || { glassMode: false, transparencyPct: 0 }) };
    store.loadPreset(nextCfg, info.name);
    viewport.setViewPreset(viewport.activeView, true);
    syncCameraToolButtons();
    if (nextCfg.ui.topTab === 'Design') {
      viewport.handleResize();
    }
  });

  // Top Tabs & Sub-Tabs Handlers
  btnDesignTab.addEventListener('click', () => {
    store.update(
      (d) => {
        d.ui.topTab = 'Design';
      },
      { dirty: ['ui'], recordUndo: false, status: 'Design workspace' }
    );
    viewport.handleResize();
  });

  btnFlyTab.addEventListener('click', () => {
    store.update(
      (d) => {
        d.ui.topTab = 'Fly';
      },
      { dirty: ['performance'], recordUndo: false, status: 'Flight performance analysis' }
    );
  });

  for (const [name, b] of subtabButtons.entries()) {
    b.addEventListener('click', () => {
      store.update(
        (d) => {
          d.ui.topTab = 'Design';
          d.ui.designTab = name;
        },
        { dirty: ['ui'], recordUndo: false, status: `${name} tab selected` }
      );
    });
  }

  // Camera & Tools Handlers
  btnSave.addEventListener('click', () => {
    saveConfigJson(store.getState());
    statusBar.setStatus('Configuration saved as JSON');
  });

  btnLoad.addEventListener('click', () => {
    fileInput.value = '';
    fileInput.click();
  });

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const cfg = parseConfigJson(text);
      store.loadConfig(cfg);
      ensureAnimationLoop();
    } catch (err) {
      statusBar.setStatus(`Load failed: ${err.message}`);
    }
  });

  btnReset.addEventListener('click', () => {
    store.reset();
    viewport.setViewPreset('3D', true);
    syncCameraToolButtons();
  });

  btnRotate.addEventListener('click', () => {
    viewport.toggleRotate3D();
    syncCameraToolButtons();
  });

  btnView3D.addEventListener('click', () => {
    viewport.setViewPreset('3D');
    syncCameraToolButtons();
  });

  btnViewSide.addEventListener('click', () => {
    viewport.setViewPreset('SIDE');
    syncCameraToolButtons();
  });

  btnViewTop.addEventListener('click', () => {
    viewport.setViewPreset('TOP');
    syncCameraToolButtons();
  });

  btnViewFront.addEventListener('click', () => {
    viewport.setViewPreset('FRONT');
    syncCameraToolButtons();
  });

  btnPan.addEventListener('click', () => {
    viewport.togglePan();
    syncCameraToolButtons();
  });

  btnZoomIn.addEventListener('click', () => viewport.zoomStep(0.84));
  btnZoomOut.addEventListener('click', () => viewport.zoomStep(1.18));

  btnStl.addEventListener('click', () => {
    exportAircraftBinaryStl(aircraftBuilder.root);
    statusBar.setStatus('Exported binary STL of visible components');
  });

  btnUndo.addEventListener('click', () => {
    if (!store.undo()) {
      statusBar.setStatus('Nothing to undo');
    }
  });

  // Glass View & Transparency % Handlers
  btnGlass.addEventListener('click', () => {
    store.update(
      (d) => {
        if (!d.display) d.display = { glassMode: false, transparencyPct: 0 };
        d.display.glassMode = !d.display.glassMode;
        if (d.display.glassMode && d.display.transparencyPct === 0) {
          d.display.transparencyPct = 65;
        } else if (!d.display.glassMode && d.display.transparencyPct === 65) {
          d.display.transparencyPct = 0;
        }
      },
      {
        dirty: ['display'],
        status: store.getState().display?.glassMode
          ? 'Glass view OFF'
          : 'Glass view ON (65% transparency)',
      }
    );
  });

  transpSlider.addEventListener('input', () => {
    const pct = Number(transpSlider.value);
    store.update(
      (d) => {
        if (!d.display) d.display = { glassMode: false, transparencyPct: 0 };
        d.display.transparencyPct = pct;
        if (pct === 0) d.display.glassMode = false;
      },
      {
        dirty: ['display'],
        recordUndo: false,
        status: `Aircraft transparency = ${pct}%`,
      }
    );
  });

  transpSlider.addEventListener('change', () => {
    const pct = Number(transpSlider.value);
    store.update(
      (d) => {
        if (!d.display) d.display = { glassMode: false, transparencyPct: 0 };
        d.display.transparencyPct = pct;
        if (pct === 0) d.display.glassMode = false;
      },
      {
        dirty: ['display'],
        recordUndo: true,
        status: `Aircraft transparency set to ${pct}%`,
      }
    );
  });

  for (const [pct, b] of presetBtns.entries()) {
    b.addEventListener('click', () => {
      store.update(
        (d) => {
          if (!d.display) d.display = { glassMode: false, transparencyPct: 0 };
          d.display.transparencyPct = pct;
          if (pct === 0) d.display.glassMode = false;
        },
        {
          dirty: ['display'],
          status: pct === 0 ? 'Solid surface view (0% transparency)' : `Aircraft transparency set to ${pct}%`,
        }
      );
    });
  }

  // VTOL Quick Transition Handlers
  const setVtolAngle = (deg, recordUndo = true) => {
    store.update(
      (d) => {
        if (!d.vtol) d.vtol = createPresetConfig('v22').vtol;
        d.vtol.on = true;
        d.vtol.animating = false;
        d.vtol.transitionDeg = deg;
      },
      {
        dirty: ['vtol-pose'],
        recordUndo,
        status: `VTOL transition = ${deg}° (${deg >= 75 ? 'Hover' : deg <= 15 ? 'Cruise' : 'Conversion'})`,
      }
    );
  };

  btnCruiseVtol.addEventListener('click', () => setVtolAngle(0, true));
  btnHoverVtol.addEventListener('click', () => setVtolAngle(90, true));

  transitionSlider.addEventListener('input', () => {
    setVtolAngle(Number(transitionSlider.value), false);
  });

  transitionSlider.addEventListener('change', () => {
    setVtolAngle(Number(transitionSlider.value), true);
  });

  btnAnimVtol.addEventListener('click', () => {
    const cur = store.getState();
    const next = !Boolean(cur.vtol?.animating);
    store.update(
      (d) => {
        if (!d.vtol) d.vtol = createPresetConfig('v22').vtol;
        d.vtol.on = true;
        d.vtol.animating = next;
      },
      {
        dirty: ['vtol-pose'],
        recordUndo: false,
        status: next ? 'Animating VTOL Cruise ↔ Hover transition' : 'VTOL transition stopped',
      }
    );
    ensureAnimationLoop();
  });

  // Initial Build & Paint
  const initState = store.getState();
  aircraftBuilder.rebuild(initState, ['all']);
  viewport.updateBoundsFromState(initState);
  viewport.setViewPreset('3D', true);
  updateOverlayStats(initState);
  syncTabsVisibility(initState);
  syncCameraToolButtons();
  syncDisplayControls(initState);
  panels.render();
  viewport.requestRender();
}

createApp();
