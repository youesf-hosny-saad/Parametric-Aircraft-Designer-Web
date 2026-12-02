/**
 * Renders all Design sub-tabs and the Fly preliminary performance analysis UI + Chart.js plots.
 */

import Chart from 'chart.js/auto';
import { applyEnginePlacementPreset, ENGINE_PLACEMENTS } from '../geometry/engine.js';
import { formatSectionLabel, resampleFuselageSections } from '../geometry/fuselage.js';
import { computeBreakChord } from '../geometry/planform.js';
import { analyzeFlightPerformance } from '../performance/aero.js';
import { computeTakeoffAndLanding } from '../performance/takeoff.js';
import { createDefaultConfig, FUSELAGE_PTS_OPTIONS, FUSELAGE_SHAPES } from '../state/defaults.js';
import {
  createCheckbox,
  createColorButton,
  createGroupBox,
  createNumberStepper,
  createSelect,
  createTextField,
} from './fields.js';
import { Section2DEditor } from './section2d.js';

export class PanelsRenderer {
  /**
   * @param {HTMLElement} panelContainer
   * @param {HTMLElement} flyRightContainer
   * @param {import('../state/store.js').AircraftStore} store
   * @param {object} callbacks - { onControlSurfaceAnimateChange }
   */
  constructor(panelContainer, flyRightContainer, store, callbacks = {}) {
    this.panelContainer = panelContainer;
    this.flyRightContainer = flyRightContainer;
    this.store = store;
    this.callbacks = callbacks;
    this.section2d = null;
    this.charts = [];
  }

  render() {
    const state = this.store.getState();
    this.panelContainer.innerHTML = '';
    this.section2d = null;

    if (state.ui.topTab === 'Fly') {
      this.renderFlyLeftPanel(state);
      this.renderFlyRightWorkspace(state);
      return;
    }

    switch (state.ui.designTab) {
      case 'Fuselage':
        this.renderFuselageTab(state);
        break;
      case 'Wing':
        this.renderWingTab(state);
        break;
      case 'Wing Fairing':
        this.renderWingFairingTab(state);
        break;
      case 'Horizontal Tail':
        this.renderHorizontalTailTab(state);
        break;
      case 'Vertical Tail':
        this.renderVerticalTailTab(state);
        break;
      case 'Cockpit':
        this.renderCockpitTab(state);
        break;
      case 'Air Inlet':
        this.renderAirInletTab(state);
        break;
      case 'Engines':
        this.renderEnginesTab(state);
        break;
      case 'Rotor / VTOL':
        this.renderRotorTab(state);
        break;
      default:
        this.renderFuselageTab(state);
    }
  }

  renderFuselageTab(state) {
    const fus = state.fuselage;
    const n = fus.sections.length;
    const selIdx = Math.max(0, Math.min(n - 1, state.ui.selectedSectionIndex || 0));
    const sec = fus.sections[selIdx];

    this.panelContainer.appendChild(
      createCheckbox({
        label: 'SHOW FUSELAGE EDGES',
        checked: fus.showEdges,
        onChange: (val) =>
          this.store.update(
            (d) => {
              d.fuselage.showEdges = val;
            },
            { dirty: ['fuselage'], status: `Fuselage edges ${val ? 'ON' : 'OFF'}` }
          ),
      })
    );

    this.panelContainer.appendChild(
      createCheckbox({
        label: 'SHOW SELECTED SECTION',
        checked: fus.showSelectedSection,
        onChange: (val) =>
          this.store.update(
            (d) => {
              d.fuselage.showSelectedSection = val;
            },
            { dirty: ['fuselage'], status: `Selected section highlight ${val ? 'ON' : 'OFF'}` }
          ),
      })
    );

    this.panelContainer.appendChild(
      createNumberStepper({
        label: 'Length [m]',
        value: fus.length,
        step: 0.5,
        min: 2,
        max: 80,
        decimals: 2,
        onChange: (val) =>
          this.store.update(
            (d) => {
              const oldL = Math.max(0.1, d.fuselage.length);
              const ratio = val / oldL;
              d.fuselage.length = val;
              d.fuselage.sections.forEach((s) => {
                s.x = Number((s.x * ratio).toFixed(4));
              });
            },
            { dirty: ['fuselage', 'cockpit', 'verticalTail'], status: `Fuselage length = ${val.toFixed(2)} m` }
          ),
      })
    );

    // Row: Section dropdown | N= dropdown | COLOR
    const secRow = document.createElement('div');
    secRow.className = 'field-row';
    const secOpts = fus.sections.map((_, i) => ({ value: i, label: formatSectionLabel(i, n) }));
    const secSelWrap = createSelect({
      label: 'Section',
      options: secOpts,
      value: selIdx,
      onChange: (v) => {
        const idx = Number(v);
        const s = this.store.getState().fuselage.sections[idx];
        this.store.update(
          (d) => {
            d.ui.selectedSectionIndex = idx;
          },
          {
            dirty: ['fuselage'],
            recordUndo: false,
            status: `Selected Section ${idx + 1} | Z = ${s.z.toFixed(3)} m`,
          }
        );
      },
    });
    secSelWrap.style.marginBottom = '0';
    secSelWrap.querySelector('.field-label').style.width = '52px';

    const nOpts = [];
    for (let k = 5; k <= 30; k++) nOpts.push({ value: k, label: String(k) });
    const nWrap = createSelect({
      label: 'N=',
      options: nOpts,
      value: n,
      shortLabel: true,
      onChange: (v) => {
        const newN = Number(v);
        this.store.update(
          (d) => {
            d.fuselage.nSections = newN;
            d.fuselage.sections = resampleFuselageSections(
              d.fuselage.sections,
              newN,
              d.fuselage.length
            );
            d.ui.selectedSectionIndex = Math.min(d.ui.selectedSectionIndex, newN - 1);
          },
          { dirty: ['fuselage', 'cockpit', 'verticalTail'], status: `Fuselage rebuilt with ${newN} sections` }
        );
      },
    });
    nWrap.style.marginBottom = '0';

    const colorBtn = createColorButton({
      label: 'COLOR',
      color: fus.color,
      onChange: (hex) =>
        this.store.update(
          (d) => {
            d.fuselage.color = hex;
          },
          { dirty: ['fuselage'], status: `Fuselage color set to ${hex}` }
        ),
    });

    secRow.append(secSelWrap, nWrap, colorBtn);
    this.panelContainer.appendChild(secRow);

    // Row: Edit mode | PTS
    const modeRow = document.createElement('div');
    modeRow.className = 'field-row';
    const modeWrap = createSelect({
      label: 'Edit mode',
      options: ['Cross Section', 'Side Profile', 'Planform'],
      value: state.ui.editMode,
      onChange: (v) =>
        this.store.update(
          (d) => {
            d.ui.editMode = v;
          },
          { dirty: ['ui'], recordUndo: false, status: `Edit mode: ${v}` }
        ),
    });
    modeWrap.style.marginBottom = '0';
    modeWrap.querySelector('.field-label').style.width = '58px';

    const ptsWrap = createSelect({
      label: 'PTS',
      options: FUSELAGE_PTS_OPTIONS,
      value: sec.pts,
      shortLabel: true,
      onChange: (v) =>
        this.store.update(
          (d) => {
            d.fuselage.sections[selIdx].pts = Number(v);
          },
          { dirty: ['fuselage'], status: `Section ${selIdx + 1} PTS = ${v}` }
        ),
    });
    ptsWrap.style.marginBottom = '0';
    modeRow.append(modeWrap, ptsWrap);
    this.panelContainer.appendChild(modeRow);

    // Row: Section Z | SHAPE
    const zShapeRow = document.createElement('div');
    zShapeRow.className = 'field-row';
    const zStepper = createNumberStepper({
      label: 'Section Z [m]',
      value: sec.z,
      step: 0.025,
      minusText: 'Z-',
      plusText: 'Z+',
      narrow: true,
      decimals: 3,
      onChange: (val) =>
        this.store.update(
          (d) => {
            const s = d.fuselage.sections[selIdx];
            const dz = val - s.z;
            s.z = Number(val.toFixed(4));
            s.upperZ = Number((s.upperZ + dz).toFixed(4));
            s.lowerZ = Number((s.lowerZ + dz).toFixed(4));
          },
          {
            dirty: ['fuselage', 'cockpit'],
            status: `Section ${selIdx + 1} vertical position = ${val.toFixed(3)} m`,
          }
        ),
    });
    zStepper.style.marginBottom = '0';
    zStepper.querySelector('.field-label').style.width = '74px';

    const shapeWrap = createSelect({
      label: 'SHAPE',
      options: FUSELAGE_SHAPES,
      value: sec.shape,
      shortLabel: true,
      onChange: (v) =>
        this.store.update(
          (d) => {
            d.fuselage.sections[selIdx].shape = v;
          },
          { dirty: ['fuselage'], status: `Section ${selIdx + 1} shape changed to ${v}` }
        ),
    });
    shapeWrap.style.marginBottom = '0';
    zShapeRow.append(zStepper, shapeWrap);
    this.panelContainer.appendChild(zShapeRow);

    // Split: Left column (X, Upper Z, Lower Z, Right Y, Left Y, Base width, Top width) + Right column (SECTION SIZE)
    const split = document.createElement('div');
    split.className = 'inline-split';

    const leftCol = document.createElement('div');
    leftCol.className = 'inline-col';

    leftCol.appendChild(
      createNumberStepper({
        label: 'X [m]',
        value: sec.x,
        step: 0.25,
        min: 0,
        max: fus.length,
        minusText: 'X-',
        plusText: 'X+',
        narrow: true,
        decimals: 3,
        onChange: (val) =>
          this.store.update(
            (d) => {
              d.fuselage.sections[selIdx].x = Number(val.toFixed(4));
            },
            { dirty: ['fuselage', 'cockpit'], status: `Section ${selIdx + 1} X = ${val.toFixed(3)} m` }
          ),
      })
    );
    leftCol.querySelector('.field-label').style.width = '68px';

    const makeSecDimStepper = (label, key, minVal, maxVal) => {
      const row = createNumberStepper({
        label,
        value: sec[key],
        step: 0.05,
        min: minVal,
        max: maxVal,
        narrow: true,
        decimals: 3,
        onChange: (val) =>
          this.store.update(
            (d) => {
              d.fuselage.sections[selIdx][key] = Number(val.toFixed(4));
            },
            { dirty: ['fuselage', 'cockpit'], status: `Section ${selIdx + 1} ${label} = ${val.toFixed(3)} m` }
          ),
      });
      row.querySelector('.field-label').style.width = '68px';
      return row;
    };

    leftCol.appendChild(makeSecDimStepper('Upper Z [m]', 'upperZ', sec.z + 0.005, 10));
    leftCol.appendChild(makeSecDimStepper('Lower Z [m]', 'lowerZ', -10, sec.z - 0.005));
    leftCol.appendChild(makeSecDimStepper('Right Y [m]', 'rightY', 0.005, 15));
    leftCol.appendChild(makeSecDimStepper('Left Y [m]', 'leftY', -15, -0.005));
    leftCol.appendChild(makeSecDimStepper('Base width', 'baseWidth', 0, 20));
    leftCol.appendChild(makeSecDimStepper('Top width', 'topWidth', 0, 20));

    // Right column: SECTION SIZE box
    const rightCol = document.createElement('div');
    rightCol.style.width = '112px';
    rightCol.style.flexShrink = '0';
    const sizeBox = createGroupBox('SECTION SIZE');

    const scaleSection = (axis, factor) => {
      const pct = factor > 1 ? '10%' : '-10%';
      this.store.update(
        (d) => {
          const s = d.fuselage.sections[selIdx];
          if (axis === 'width' || axis === 'uniform') {
            const yc = 0.5 * (s.rightY + s.leftY);
            s.rightY = Number((yc + (s.rightY - yc) * factor).toFixed(4));
            s.leftY = Number((yc + (s.leftY - yc) * factor).toFixed(4));
            s.baseWidth = Number((s.baseWidth * factor).toFixed(4));
            s.topWidth = Number((s.topWidth * factor).toFixed(4));
          }
          if (axis === 'height' || axis === 'uniform') {
            s.upperZ = Number((s.z + (s.upperZ - s.z) * factor).toFixed(4));
            s.lowerZ = Number((s.z + (s.lowerZ - s.z) * factor).toFixed(4));
          }
        },
        {
          dirty: ['fuselage', 'cockpit'],
          status:
            axis === 'uniform'
              ? `Section ${selIdx + 1} resized by ${pct}`
              : `Section ${selIdx + 1} ${axis.toUpperCase()} changed by ${pct}`,
        }
      );
    };

    const addSizeRow = (lblText, axis) => {
      const r = document.createElement('div');
      r.className = 'field-row';
      r.style.justifyContent = 'space-between';
      const l = document.createElement('span');
      l.textContent = lblText;
      l.style.fontSize = '10px';
      const btns = document.createElement('span');
      btns.className = 'stepper-wrap';
      const bM = document.createElement('button');
      bM.type = 'button';
      bM.className = 'step-btn';
      bM.textContent = '-';
      bM.setAttribute('aria-label', `${lblText} shrink 10%`);
      bM.addEventListener('click', () => scaleSection(axis, 0.9));
      const bP = document.createElement('button');
      bP.type = 'button';
      bP.className = 'step-btn';
      bP.textContent = '+';
      bP.setAttribute('aria-label', `${lblText} grow 10%`);
      bP.addEventListener('click', () => scaleSection(axis, 1.1));
      btns.append(bM, bP);
      r.append(l, btns);
      sizeBox.appendChild(r);
    };

    addSizeRow('WIDTH', 'width');
    addSizeRow('HEIGHT', 'height');
    addSizeRow('UNIFORM', 'uniform');
    rightCol.appendChild(sizeBox);

    split.append(leftCol, rightCol);
    this.panelContainer.appendChild(split);

    // 2D Section Editor Canvas
    const canvasWrap = document.createElement('div');
    canvasWrap.className = 'section2d-box';
    const canvas = document.createElement('canvas');
    canvas.className = 'section2d-canvas';
    canvasWrap.appendChild(canvas);
    this.panelContainer.appendChild(canvasWrap);

    this.section2d = new Section2DEditor(canvas, (patch, role) => {
      this.store.update(
        (d) => {
          Object.assign(d.fuselage.sections[selIdx], patch);
        },
        {
          dirty: ['fuselage', 'cockpit'],
          status: `Section ${selIdx + 1} ${role} handle dragged`,
        }
      );
    });
    requestAnimationFrame(() => {
      if (this.section2d) this.section2d.draw(sec, selIdx);
    });
  }

  renderWingTab(state) {
    const w = state.wing;
    const topRow = document.createElement('div');
    topRow.className = 'field-row';
    topRow.style.justifyContent = 'space-between';
    topRow.appendChild(
      createCheckbox({
        label: 'Main wing ON',
        checked: w.on,
        onChange: (val) =>
          this.store.update(
            (d) => {
              d.wing.on = val;
            },
            { dirty: ['wing'], status: `Main wing ${val ? 'ON' : 'OFF'}` }
          ),
      })
    );
    topRow.appendChild(
      createColorButton({
        label: 'COLOR',
        color: w.color,
        onChange: (hex) =>
          this.store.update(
            (d) => {
              d.wing.color = hex;
            },
            { dirty: ['wing'], status: `Main wing color set to ${hex}` }
          ),
      })
    );
    this.panelContainer.appendChild(topRow);

    const recomputeWingBreak = (d) => {
      d.wing.breakChord = computeBreakChord(
        d.wing.rootChord,
        d.wing.taper,
        d.wing.span * 0.5,
        d.wing.breakSpan
      );
    };

    const addWingNum = (label, key, step, min, max, decimals = 2, onAfter) => {
      this.panelContainer.appendChild(
        createNumberStepper({
          label,
          value: w[key],
          step,
          min,
          max,
          decimals,
          wideLabel: true,
          onChange: (val) =>
            this.store.update(
              (d) => {
                d.wing[key] = val;
                if (onAfter) onAfter(d, val);
              },
              { dirty: ['wing', 'wingFairing'], status: `Wing ${label} = ${val}` }
            ),
        })
      );
    };

    addWingNum('Span [m]', 'span', 0.5, 1, 60, 2, recomputeWingBreak);
    addWingNum('Root chord [m]', 'rootChord', 0.25, 0.5, 30, 2, recomputeWingBreak);
    addWingNum('Taper', 'taper', 0.05, 0.05, 1.5, 3, recomputeWingBreak);
    addWingNum('Sweep [deg]', 'sweep', 1, -60, 75, 1);
    addWingNum('Back sweep [deg]', 'backSweep', 1, -75, 75, 1, (d, val) => {
      const halfSpan = Math.max(0.1, d.wing.span * 0.5);
      const xTipLE = d.wing.x + halfSpan * Math.tan((d.wing.sweep * Math.PI) / 180);
      const xTipTE = d.wing.x + d.wing.rootChord + halfSpan * Math.tan((val * Math.PI) / 180);
      const tipChord = Math.max(0.15, xTipTE - xTipLE);
      d.wing.taper = Number((tipChord / Math.max(0.1, d.wing.rootChord)).toFixed(3));
      recomputeWingBreak(d);
    });
    addWingNum('Wing X [m]', 'x', 0.25, -5, 40, 2);
    addWingNum('Wing Z [m]', 'z', 0.05, -5, 5, 3);
    addWingNum('Thickness [m]', 'thickness', 0.05, 0.02, 4, 3);

    this.panelContainer.appendChild(
      createTextField({
        label: 'Airfoil (NACA)',
        value: w.airfoil,
        wideLabel: true,
        onChange: (val) =>
          this.store.update(
            (d) => {
              d.wing.airfoil = val;
            },
            { dirty: ['wing', 'wingFairing'], status: `Wing airfoil = NACA ${val}` }
          ),
      })
    );
    addWingNum('Inboard dihedral [deg]', 'dihedral', 1, -30, 30, 1);
    addWingNum('Washout [deg]', 'washout', 0.5, -15, 15, 1);
    addWingNum('Incidence [deg]', 'incidence', 0.5, -15, 15, 1);

    // CONTROL SURFACES group
    const csGroup = createGroupBox('CONTROL SURFACES');
    csGroup.appendChild(
      createCheckbox({
        label: 'CONTROL SURFACES ON',
        checked: w.controlSurfacesOn,
        onChange: (val) =>
          this.store.update(
            (d) => {
              d.wing.controlSurfacesOn = val;
            },
            { dirty: ['wing'], status: `Wing control surfaces ${val ? 'ON' : 'OFF'}` }
          ),
      })
    );

    const csList = document.createElement('div');
    csList.className = 'cs-grid';
    for (const key of ['flap', 'aileron', 'slats']) {
      const cs = w.controlSurfaces[key];
      const card = document.createElement('div');
      card.className = 'cs-card';

      const hdr = document.createElement('div');
      hdr.className = 'cs-card-header';
      const title = document.createElement('span');
      title.className = 'cs-card-title';
      title.textContent = cs.label;
      const chk = createCheckbox({
        label: 'ON',
        checked: cs.enabled,
        onChange: (val) =>
          this.store.update(
            (d) => {
              d.wing.controlSurfaces[key].enabled = val;
            },
            { dirty: ['wing'], status: `${cs.label} ${val ? 'ON' : 'OFF'}` }
          ),
      });
      chk.style.marginBottom = '0';
      hdr.append(title, chk);
      card.appendChild(hdr);

      const grid = document.createElement('div');
      grid.className = 'cs-mini-fields';
      const addMini = (lbl, field, val) => {
        const box = document.createElement('div');
        box.className = 'cs-mini-field';
        const l = document.createElement('label');
        l.textContent = lbl;
        const inp = document.createElement('input');
        inp.type = 'text';
        inp.value = String(val);
        inp.setAttribute('aria-label', `${cs.label} ${lbl}`);
        const commit = () => {
          const n = Number(inp.value);
          if (Number.isFinite(n) && n !== val) {
            this.store.update(
              (d) => {
                d.wing.controlSurfaces[key][field] = n;
              },
              { dirty: ['wing'], status: `${cs.label} ${lbl} = ${n}` }
            );
          }
        };
        inp.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
            inp.blur();
          }
        });
        inp.addEventListener('blur', commit);
        box.append(l, inp);
        grid.appendChild(box);
      };
      addMini('Length', 'length', cs.length);
      addMini('Depth', 'depth', cs.depth);
      addMini('Y pos', 'yPos', cs.yPos);
      addMini('MIN [deg]', 'minDeg', cs.minDeg);
      addMini('MAX [deg]', 'maxDeg', cs.maxDeg);
      card.appendChild(grid);

      const acts = document.createElement('div');
      acts.className = 'cs-actions';
      const btnAnim = document.createElement('button');
      btnAnim.type = 'button';
      btnAnim.textContent = 'ANIMATE';
      if (cs.animating) btnAnim.classList.add('is-active');
      btnAnim.addEventListener('click', () => {
        this.store.update(
          (d) => {
            d.wing.controlSurfacesOn = true;
            d.wing.controlSurfaces[key].enabled = true;
            d.wing.controlSurfaces[key].animating = true;
          },
          { dirty: ['wing'], recordUndo: false, status: `Animating ${cs.label}` }
        );
        if (this.callbacks.onControlSurfaceAnimateChange) {
          this.callbacks.onControlSurfaceAnimateChange();
        }
      });

      const btnStop = document.createElement('button');
      btnStop.type = 'button';
      btnStop.textContent = 'STOP';
      btnStop.addEventListener('click', () => {
        this.store.update(
          (d) => {
            d.wing.controlSurfaces[key].animating = false;
            d.wing.controlSurfaces[key].deflection = 0;
          },
          { dirty: ['ui'], recordUndo: false, status: `${cs.label} stopped (0 deg)` }
        );
        if (this.callbacks.onControlSurfaceAnimateChange) {
          this.callbacks.onControlSurfaceAnimateChange();
        }
      });

      acts.append(btnAnim, btnStop);
      card.appendChild(acts);
      csList.appendChild(card);
    }
    csGroup.appendChild(csList);
    this.panelContainer.appendChild(csGroup);

    // BREAK SPAN / OUTBOARD WING group
    const brkGroup = createGroupBox('BREAK SPAN / OUTBOARD WING');
    brkGroup.appendChild(
      createCheckbox({
        label: 'Enable break span',
        checked: w.breakEnabled,
        onChange: (val) =>
          this.store.update(
            (d) => {
              d.wing.breakEnabled = val;
              recomputeWingBreak(d);
            },
            { dirty: ['wing'], status: `Wing break span ${val ? 'ON' : 'OFF'}` }
          ),
      })
    );

    const addOutNum = (label, key, step, min, max, decimals = 2, onAfter) => {
      brkGroup.appendChild(
        createNumberStepper({
          label,
          value: w[key],
          step,
          min,
          max,
          decimals,
          wideLabel: true,
          onChange: (val) =>
            this.store.update(
              (d) => {
                d.wing[key] = val;
                if (onAfter) onAfter(d);
              },
              { dirty: ['wing'], status: `Wing ${label} = ${val}` }
            ),
        })
      );
    };

    addOutNum('Break span [m]', 'breakSpan', 0.2, 0.2, w.span * 0.49, 2, recomputeWingBreak);
    addOutNum('Break chord [m]', 'breakChord', 0.1, 0.2, 20, 3);
    addOutNum('Outboard taper', 'outboardTaper', 0.05, 0.05, 1.5, 3);
    addOutNum('Outboard sweep', 'outboardSweep', 1, -60, 75, 1);
    addOutNum('Outboard back sweep', 'outboardBackSweep', 1, -75, 75, 1);
    addOutNum('X offset [m]', 'xOffset', 0.1, -5, 5, 2);
    addOutNum('Z offset [m]', 'zOffset', 0.05, -3, 3, 2);
    addOutNum('Thickness [m]', 'outboardThickness', 0.02, 0.01, 2, 3);
    addOutNum('Dihedral [deg]', 'outboardDihedral', 1, -30, 30, 1);
    addOutNum('Washout [deg]', 'outboardWashout', 0.5, -15, 15, 1);
    addOutNum('Incidence [deg]', 'outboardIncidence', 0.5, -15, 15, 1);
    brkGroup.appendChild(
      createTextField({
        label: 'Airfoil (NACA)',
        value: w.outboardAirfoil,
        wideLabel: true,
        onChange: (val) =>
          this.store.update(
            (d) => {
              d.wing.outboardAirfoil = val;
            },
            { dirty: ['wing'], status: `Wing outboard airfoil = NACA ${val}` }
          ),
      })
    );
    const note = document.createElement('div');
    note.className = 'note-text';
    note.textContent = 'The outboard section uses the same flap / aileron / slat controls above.';
    brkGroup.appendChild(note);
    this.panelContainer.appendChild(brkGroup);
  }

  renderWingFairingTab(state) {
    const wf = state.wingFairing;
    const box = createGroupBox('Wing Fairing - Fuselage / Wing Junction');

    const topRow = document.createElement('div');
    topRow.className = 'field-row';
    topRow.style.justifyContent = 'space-between';
    topRow.appendChild(
      createCheckbox({
        label: 'ON',
        checked: wf.on,
        onChange: (val) =>
          this.store.update(
            (d) => {
              d.wingFairing.on = val;
            },
            { dirty: ['wingFairing'], status: `Wing fairing ${val ? 'ON' : 'OFF'}` }
          ),
      })
    );
    topRow.appendChild(
      createColorButton({
        label: 'COLOR',
        color: wf.color,
        onChange: (hex) =>
          this.store.update(
            (d) => {
              d.wingFairing.color = hex;
            },
            { dirty: ['wingFairing'], status: `Wing fairing color set to ${hex}` }
          ),
      })
    );
    box.appendChild(topRow);

    const addFairingNum = (label, key, step, min, max, decimals = 2) => {
      box.appendChild(
        createNumberStepper({
          label,
          value: wf[key],
          step,
          min,
          max,
          decimals,
          wideLabel: true,
          onChange: (val) =>
            this.store.update(
              (d) => {
                d.wingFairing[key] = val;
              },
              {
                dirty: ['wingFairing'],
                status: 'Wing fairing updated; outer profile follows wing geometry',
              }
            ),
        })
      );
    };

    addFairingNum('X [m]', 'x', 0.25, -5, 40, 2);
    addFairingNum('Y [m]', 'y', 0.1, 0, 10, 2);
    addFairingNum('Z [m]', 'z', 0.05, -5, 5, 3);
    addFairingNum('Inner L [m]', 'innerL', 0.25, 0.5, 30, 2);
    addFairingNum('Inner Th. [m]', 'innerTh', 0.1, 0.05, 6, 2);
    addFairingNum('Outer Y Ext [m]', 'outerYExt', 0.1, 0.05, 10, 2);

    const note = document.createElement('div');
    note.className = 'note-text';
    note.textContent = 'OUTER PROFILE FOLLOWS THE WING SECTION AT ITS Y POSITION';
    box.appendChild(note);
    this.panelContainer.appendChild(box);
  }

  renderHorizontalTailTab(state) {
    const ht = state.horizontalTail;
    const topRow = document.createElement('div');
    topRow.className = 'field-row';
    topRow.style.justifyContent = 'space-between';
    topRow.appendChild(
      createCheckbox({
        label: 'HORIZONTAL TAIL ON',
        checked: ht.on,
        onChange: (val) =>
          this.store.update(
            (d) => {
              d.horizontalTail.on = val;
            },
            { dirty: ['horizontalTail'], status: `Horizontal tail ${val ? 'ON' : 'OFF'}` }
          ),
      })
    );
    topRow.appendChild(
      createColorButton({
        label: 'COLOR',
        color: ht.color,
        onChange: (hex) =>
          this.store.update(
            (d) => {
              d.horizontalTail.color = hex;
            },
            { dirty: ['horizontalTail'], status: `Horizontal tail color set to ${hex}` }
          ),
      })
    );
    this.panelContainer.appendChild(topRow);

    this.panelContainer.appendChild(
      createCheckbox({
        label: 'ELEVATOR ON/OFF',
        checked: ht.elevatorOn,
        onChange: (val) =>
          this.store.update(
            (d) => {
              d.horizontalTail.elevatorOn = val;
            },
            { dirty: ['horizontalTail'], status: `Elevator ${val ? 'ON' : 'OFF'}` }
          ),
      })
    );

    const recomputeHtBreak = (d) => {
      d.horizontalTail.breakChord = computeBreakChord(
        d.horizontalTail.rootChord,
        d.horizontalTail.taper,
        d.horizontalTail.span * 0.5,
        d.horizontalTail.breakSpan
      );
    };

    const addHtNum = (label, key, step, min, max, decimals = 2, onAfter) => {
      this.panelContainer.appendChild(
        createNumberStepper({
          label,
          value: ht[key],
          step,
          min,
          max,
          decimals,
          wideLabel: true,
          onChange: (val) =>
            this.store.update(
              (d) => {
                d.horizontalTail[key] = val;
                if (onAfter) onAfter(d, val);
              },
              { dirty: ['horizontalTail'], status: 'Horizontal-tail inputs applied' }
            ),
        })
      );
    };

    addHtNum('Span [m]', 'span', 0.25, 0.5, 30, 2, recomputeHtBreak);
    addHtNum('Root chord [m]', 'rootChord', 0.1, 0.2, 15, 2, recomputeHtBreak);
    addHtNum('Taper', 'taper', 0.05, 0.05, 1.5, 3, recomputeHtBreak);
    addHtNum('Sweep [deg]', 'sweep', 1, -60, 75, 1);
    addHtNum('Back Sweep [deg]', 'backSweep', 1, -75, 75, 1);
    addHtNum('Tail X [m]', 'x', 0.25, -5, 45, 2);
    addHtNum('Tail Z [m]', 'z', 0.05, -5, 5, 3);
    addHtNum('Thickness [m]', 'thickness', 0.05, 0.02, 3, 3);
    this.panelContainer.appendChild(
      createTextField({
        label: 'Airfoil (NACA)',
        value: ht.airfoil,
        wideLabel: true,
        onChange: (val) =>
          this.store.update(
            (d) => {
              d.horizontalTail.airfoil = val;
            },
            { dirty: ['horizontalTail'], status: 'Horizontal-tail inputs applied' }
          ),
      })
    );
    addHtNum('Inboard dihedral [deg]', 'dihedral', 1, -30, 30, 1);
    addHtNum('Washout [deg]', 'washout', 0.5, -15, 15, 1);
    addHtNum('Incidence [deg]', 'incidence', 0.5, -15, 15, 1);

    // ELEVATOR group
    const elBox = createGroupBox('ELEVATOR');
    const elGrid = document.createElement('div');
    elGrid.className = 'cs-mini-fields';
    const addElMini = (lbl, key, val) => {
      const wrap = document.createElement('div');
      wrap.className = 'cs-mini-field';
      const l = document.createElement('label');
      l.textContent = lbl;
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.value = String(val);
      inp.setAttribute('aria-label', `Elevator ${lbl}`);
      const commit = () => {
        const n = Number(inp.value);
        if (Number.isFinite(n) && n !== val) {
          this.store.update(
            (d) => {
              d.horizontalTail.elevator[key] = n;
            },
            { dirty: ['horizontalTail'], status: 'Horizontal-tail inputs applied' }
          );
        }
      };
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          commit();
          inp.blur();
        }
      });
      inp.addEventListener('blur', commit);
      wrap.append(l, inp);
      elGrid.appendChild(wrap);
    };
    addElMini('Length', 'length', ht.elevator.length);
    addElMini('Depth', 'depth', ht.elevator.depth);
    addElMini('Y pos', 'yPos', ht.elevator.yPos);
    addElMini('MIN [deg]', 'minDeg', ht.elevator.minDeg);
    addElMini('MAX [deg]', 'maxDeg', ht.elevator.maxDeg);
    elBox.appendChild(elGrid);

    const elActs = document.createElement('div');
    elActs.className = 'cs-actions';
    const btnElAnim = document.createElement('button');
    btnElAnim.type = 'button';
    btnElAnim.textContent = 'ANIMATE ELEVATOR';
    if (ht.elevator.animating) btnElAnim.classList.add('is-active');
    btnElAnim.addEventListener('click', () => {
      this.store.update(
        (d) => {
          d.horizontalTail.elevatorOn = true;
          d.horizontalTail.elevator.animating = true;
        },
        { dirty: ['horizontalTail'], recordUndo: false, status: 'Animating elevator' }
      );
      if (this.callbacks.onControlSurfaceAnimateChange) {
        this.callbacks.onControlSurfaceAnimateChange();
      }
    });
    const btnElStop = document.createElement('button');
    btnElStop.type = 'button';
    btnElStop.textContent = 'STOP';
    btnElStop.addEventListener('click', () => {
      this.store.update(
        (d) => {
          d.horizontalTail.elevator.animating = false;
          d.horizontalTail.elevator.deflection = 0;
        },
        { dirty: ['ui'], recordUndo: false, status: 'Elevator stopped (0 deg)' }
      );
      if (this.callbacks.onControlSurfaceAnimateChange) {
        this.callbacks.onControlSurfaceAnimateChange();
      }
    });
    elActs.append(btnElAnim, btnElStop);
    elBox.appendChild(elActs);
    this.panelContainer.appendChild(elBox);

    // HT Fairing group
    const htf = ht.fairing;
    const htfBox = createGroupBox('Horizontal Tail Fairing - Tail / Fuselage Junction');
    const htfHdr = document.createElement('div');
    htfHdr.className = 'field-row';
    htfHdr.style.justifyContent = 'space-between';
    htfHdr.appendChild(
      createCheckbox({
        label: 'ON',
        checked: htf.on,
        onChange: (val) =>
          this.store.update(
            (d) => {
              d.horizontalTail.fairing.on = val;
            },
            { dirty: ['horizontalTail'], status: `Horizontal tail fairing ${val ? 'ON' : 'OFF'}` }
          ),
      })
    );
    htfHdr.appendChild(
      createColorButton({
        label: 'COLOR',
        color: htf.color,
        onChange: (hex) =>
          this.store.update(
            (d) => {
              d.horizontalTail.fairing.color = hex;
            },
            { dirty: ['horizontalTail'], status: `HT fairing color set to ${hex}` }
          ),
      })
    );
    htfBox.appendChild(htfHdr);

    for (const [lbl, k, st, dec] of [
      ['X [m]', 'x', 0.2, 2],
      ['Y [m]', 'y', 0.05, 2],
      ['Z [m]', 'z', 0.02, 3],
      ['Inner L [m]', 'innerL', 0.2, 2],
      ['Inner Th. [m]', 'innerTh', 0.05, 2],
      ['Outer Y Ext [m]', 'outerYExt', 0.05, 2],
    ]) {
      htfBox.appendChild(
        createNumberStepper({
          label: lbl,
          value: htf[k],
          step: st,
          decimals: dec,
          wideLabel: true,
          onChange: (val) =>
            this.store.update(
              (d) => {
                d.horizontalTail.fairing[k] = val;
              },
              { dirty: ['horizontalTail'], status: 'Horizontal-tail inputs applied' }
            ),
        })
      );
    }
    const htfNote = document.createElement('div');
    htfNote.className = 'note-text';
    htfNote.textContent = 'OUTER PROFILE FOLLOWS THE HORIZONTAL-TAIL SECTION';
    htfBox.appendChild(htfNote);
    this.panelContainer.appendChild(htfBox);

    // HT Break Span group
    const brkBox = createGroupBox('HORIZONTAL TAIL BREAK SPAN (OPTIONAL)');
    brkBox.appendChild(
      createCheckbox({
        label: 'Enable',
        checked: ht.breakEnabled,
        onChange: (val) =>
          this.store.update(
            (d) => {
              d.horizontalTail.breakEnabled = val;
              recomputeHtBreak(d);
            },
            { dirty: ['horizontalTail'], status: `HT break span ${val ? 'ON' : 'OFF'}` }
          ),
      })
    );
    for (const [lbl, k, st, dec, after] of [
      ['Break span [m]', 'breakSpan', 0.1, 2, recomputeHtBreak],
      ['Break chord [m]', 'breakChord', 0.1, 3, null],
      ['Outboard taper', 'outboardTaper', 0.05, 3, null],
      ['Outboard sweep', 'outboardSweep', 1, 1, null],
      ['Outboard Back Sweep', 'outboardBackSweep', 1, 1, null],
      ['X offset [m]', 'xOffset', 0.1, 2, null],
      ['Z offset [m]', 'zOffset', 0.05, 2, null],
      ['Thickness [m]', 'outboardThickness', 0.05, 3, null],
      ['Outboard dihedral', 'outboardDihedral', 1, 1, null],
      ['Washout [deg]', 'outboardWashout', 0.5, 1, null],
      ['Incidence [deg]', 'outboardIncidence', 0.5, 1, null],
    ]) {
      brkBox.appendChild(
        createNumberStepper({
          label: lbl,
          value: ht[k],
          step: st,
          decimals: dec,
          wideLabel: true,
          onChange: (val) =>
            this.store.update(
              (d) => {
                d.horizontalTail[k] = val;
                if (after) after(d);
              },
              { dirty: ['horizontalTail'], status: 'Horizontal-tail inputs applied' }
            ),
        })
      );
    }
    brkBox.appendChild(
      createTextField({
        label: 'Airfoil (NACA)',
        value: ht.outboardAirfoil,
        wideLabel: true,
        onChange: (val) =>
          this.store.update(
            (d) => {
              d.horizontalTail.outboardAirfoil = val;
            },
            { dirty: ['horizontalTail'], status: 'Horizontal-tail inputs applied' }
          ),
      })
    );
    const brkNote = document.createElement('div');
    brkNote.className = 'note-text';
    brkNote.textContent = 'Outboard section uses the same elevator controls and follows the local tail geometry.';
    brkBox.appendChild(brkNote);
    this.panelContainer.appendChild(brkBox);
  }

  renderVerticalTailTab(state) {
    const vt = state.verticalTail;

    const fourBox = createGroupBox('FOUR VERTICAL TAILS (90 DEG)');
    fourBox.appendChild(
      createCheckbox({
        label: 'Four vertical tails (0/90/180/270 deg)',
        checked: vt.fourVerticalTails,
        onChange: (val) =>
          this.store.update(
            (d) => {
              d.verticalTail.fourVerticalTails = val;
            },
            { dirty: ['verticalTail'], status: `Four vertical tails ${val ? 'ON' : 'OFF'}` }
          ),
      })
    );
    this.panelContainer.appendChild(fourBox);

    const twinBox = createGroupBox('TWIN VERTICAL TAIL');
    twinBox.appendChild(
      createCheckbox({
        label: 'TWO VERTICAL TAILS',
        checked: vt.twoVerticalTails,
        onChange: (val) =>
          this.store.update(
            (d) => {
              d.verticalTail.twoVerticalTails = val;
            },
            { dirty: ['verticalTail'], status: `Two vertical tails ${val ? 'ON' : 'OFF'}` }
          ),
      })
    );
    twinBox.appendChild(
      createNumberStepper({
        label: 'Distance [m]',
        value: vt.distance,
        step: 0.1,
        min: 0,
        max: 12,
        decimals: 2,
        wideLabel: true,
        onChange: (val) =>
          this.store.update(
            (d) => {
              d.verticalTail.distance = val;
            },
            { dirty: ['verticalTail'], status: `Twin tail distance = ${val.toFixed(2)} m` }
          ),
      })
    );
    this.panelContainer.appendChild(twinBox);

    const vtBox = createGroupBox('Vertical Tail');
    const vtHdr = document.createElement('div');
    vtHdr.className = 'field-row';
    vtHdr.style.justifyContent = 'space-between';
    vtHdr.appendChild(
      createCheckbox({
        label: 'VERTICAL TAIL ON',
        checked: vt.on,
        onChange: (val) =>
          this.store.update(
            (d) => {
              d.verticalTail.on = val;
            },
            { dirty: ['verticalTail'], status: `Vertical tail ${val ? 'ON' : 'OFF'}` }
          ),
      })
    );
    vtHdr.appendChild(
      createColorButton({
        label: 'COLOR',
        color: vt.color,
        onChange: (hex) =>
          this.store.update(
            (d) => {
              d.verticalTail.color = hex;
            },
            { dirty: ['verticalTail'], status: `Vertical tail color set to ${hex}` }
          ),
      })
    );
    vtBox.appendChild(vtHdr);

    const recomputeVtBreak = (d) => {
      d.verticalTail.breakChord = computeBreakChord(
        d.verticalTail.chord,
        d.verticalTail.taper,
        d.verticalTail.height,
        d.verticalTail.breakHeight
      );
    };

    const addVtNum = (label, key, step, min, max, decimals = 2, after) => {
      vtBox.appendChild(
        createNumberStepper({
          label,
          value: vt[key],
          step,
          min,
          max,
          decimals,
          wideLabel: true,
          onChange: (val) =>
            this.store.update(
              (d) => {
                d.verticalTail[key] = val;
                if (after) after(d);
              },
              { dirty: ['verticalTail'], status: `Vertical tail ${label} = ${val}` }
            ),
        })
      );
    };

    addVtNum('Height [m]', 'height', 0.1, 0.2, 12, 2, recomputeVtBreak);
    addVtNum('Chord [m]', 'chord', 0.1, 0.2, 15, 2, recomputeVtBreak);
    addVtNum('Taper', 'taper', 0.05, 0.05, 1.5, 3, recomputeVtBreak);
    addVtNum('Sweep [deg]', 'sweep', 1, -60, 75, 1);
    addVtNum('X [m]', 'x', vt.posStep || 0.1, -5, 45, 2);
    addVtNum('Z [m]', 'z', vt.posStep || 0.1, -5, 10, 2);
    addVtNum('Thickness [m]', 'thickness', 0.05, 0.02, 2, 3);
    addVtNum('Pos step [m]', 'posStep', 0.05, 0.01, 2, 2);
    vtBox.appendChild(
      createTextField({
        label: 'Airfoil (NACA)',
        value: vt.airfoil,
        wideLabel: true,
        onChange: (val) =>
          this.store.update(
            (d) => {
              d.verticalTail.airfoil = val;
            },
            { dirty: ['verticalTail'], status: `Vertical tail airfoil = NACA ${val}` }
          ),
      })
    );
    addVtNum('Back Sweep [deg]', 'backSweep', 1, -75, 75, 1);
    addVtNum('Inboard dihedral [deg]', 'dihedral', 1, -45, 60, 1);
    addVtNum('Washout [deg]', 'washout', 0.5, -15, 15, 1);
    addVtNum('Incidence [deg]', 'incidence', 0.5, -15, 15, 1);
    this.panelContainer.appendChild(vtBox);

    // RUDDER
    const rudBox = createGroupBox('RUDDER');
    rudBox.appendChild(
      createCheckbox({
        label: 'ON/OFF',
        checked: vt.rudder.on,
        onChange: (val) =>
          this.store.update(
            (d) => {
              d.verticalTail.rudder.on = val;
            },
            { dirty: ['verticalTail'], status: `Rudder ${val ? 'ON' : 'OFF'}` }
          ),
      })
    );
    const rudGrid = document.createElement('div');
    rudGrid.className = 'cs-mini-fields';
    const addRudMini = (lbl, key, val) => {
      const wrap = document.createElement('div');
      wrap.className = 'cs-mini-field';
      const l = document.createElement('label');
      l.textContent = lbl;
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.value = String(val);
      inp.setAttribute('aria-label', `Rudder ${lbl}`);
      const commit = () => {
        const n = Number(inp.value);
        if (Number.isFinite(n) && n !== val) {
          this.store.update(
            (d) => {
              d.verticalTail.rudder[key] = n;
            },
            { dirty: ['verticalTail'], status: `Rudder ${lbl} = ${n}` }
          );
        }
      };
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          commit();
          inp.blur();
        }
      });
      inp.addEventListener('blur', commit);
      wrap.append(l, inp);
      rudGrid.appendChild(wrap);
    };
    addRudMini('Length', 'length', vt.rudder.length);
    addRudMini('Depth', 'depth', vt.rudder.depth);
    addRudMini('Z pos', 'zPos', vt.rudder.zPos);
    addRudMini('Max defl [deg]', 'maxDeflection', vt.rudder.maxDeflection);
    rudBox.appendChild(rudGrid);

    const rudActs = document.createElement('div');
    rudActs.className = 'cs-actions';
    const btnRAnim = document.createElement('button');
    btnRAnim.type = 'button';
    btnRAnim.textContent = 'ANIMATE RUDDER';
    if (vt.rudder.animating) btnRAnim.classList.add('is-active');
    btnRAnim.addEventListener('click', () => {
      this.store.update(
        (d) => {
          d.verticalTail.rudder.on = true;
          d.verticalTail.rudder.animating = true;
        },
        { dirty: ['verticalTail'], recordUndo: false, status: 'Animating rudder' }
      );
      if (this.callbacks.onControlSurfaceAnimateChange) {
        this.callbacks.onControlSurfaceAnimateChange();
      }
    });
    const btnRStop = document.createElement('button');
    btnRStop.type = 'button';
    btnRStop.textContent = 'STOP';
    btnRStop.addEventListener('click', () => {
      this.store.update(
        (d) => {
          d.verticalTail.rudder.animating = false;
          d.verticalTail.rudder.deflection = 0;
        },
        { dirty: ['ui'], recordUndo: false, status: 'Rudder stopped (0 deg)' }
      );
      if (this.callbacks.onControlSurfaceAnimateChange) {
        this.callbacks.onControlSurfaceAnimateChange();
      }
    });
    rudActs.append(btnRAnim, btnRStop);
    rudBox.appendChild(rudActs);
    this.panelContainer.appendChild(rudBox);

    // VT Fairing
    const vtf = vt.fairing;
    const vtfBox = createGroupBox('Vertical Tail Fairing - Tail / Fuselage Junction');
    const vtfHdr = document.createElement('div');
    vtfHdr.className = 'field-row';
    vtfHdr.style.justifyContent = 'space-between';
    vtfHdr.appendChild(
      createCheckbox({
        label: 'ON',
        checked: vtf.on,
        onChange: (val) =>
          this.store.update(
            (d) => {
              d.verticalTail.fairing.on = val;
            },
            { dirty: ['verticalTail'], status: `Vertical tail fairing ${val ? 'ON' : 'OFF'}` }
          ),
      })
    );
    vtfHdr.appendChild(
      createColorButton({
        label: 'COLOR',
        color: vtf.color,
        onChange: (hex) =>
          this.store.update(
            (d) => {
              d.verticalTail.fairing.color = hex;
            },
            { dirty: ['verticalTail'], status: `VT fairing color set to ${hex}` }
          ),
      })
    );
    vtfBox.appendChild(vtfHdr);
    for (const [lbl, k, st, dec] of [
      ['X [m]', 'x', 0.25, 2],
      ['Y [m]', 'y', 0.05, 2],
      ['Z [m]', 'z', 0.05, 2],
      ['Inner L [m]', 'innerL', 0.25, 2],
      ['Inner Th. [m]', 'innerTh', 0.05, 2],
      ['Outer Z Ext [m]', 'outerZExt', 0.05, 2],
    ]) {
      vtfBox.appendChild(
        createNumberStepper({
          label: lbl,
          value: vtf[k],
          step: st,
          decimals: dec,
          wideLabel: true,
          onChange: (val) =>
            this.store.update(
              (d) => {
                d.verticalTail.fairing[k] = val;
              },
              { dirty: ['verticalTail'], status: 'Vertical tail fairing updated' }
            ),
        })
      );
    }
    const vtfNote = document.createElement('div');
    vtfNote.className = 'note-text';
    vtfNote.textContent = 'OUTER PROFILE FOLLOWS THE VERTICAL-TAIL SECTION';
    vtfBox.appendChild(vtfNote);
    this.panelContainer.appendChild(vtfBox);

    // BREAK HEIGHT / OUTBOARD VERTICAL TAIL
    const vtbBox = createGroupBox('BREAK HEIGHT / OUTBOARD VERTICAL TAIL');
    vtbBox.appendChild(
      createCheckbox({
        label: 'Enable break span',
        checked: vt.breakEnabled,
        onChange: (val) =>
          this.store.update(
            (d) => {
              d.verticalTail.breakEnabled = val;
              recomputeVtBreak(d);
            },
            { dirty: ['verticalTail'], status: `VT break height ${val ? 'ON' : 'OFF'}` }
          ),
      })
    );
    for (const [lbl, k, st, dec, after] of [
      ['Break height [m]', 'breakHeight', 0.1, 2, recomputeVtBreak],
      ['Break chord [m]', 'breakChord', 0.1, 3, null],
      ['Outboard taper', 'outboardTaper', 0.05, 3, null],
      ['Outboard sweep', 'outboardSweep', 1, 1, null],
      ['Outboard Back Sweep', 'outboardBackSweep', 1, 1, null],
      ['X offset [m]', 'xOffset', 0.1, 2, null],
      ['Y offset [m]', 'yOffset', 0.1, 2, null],
      ['Thickness [m]', 'outboardThickness', 0.02, 3, null],
      ['Outboard dihedral', 'outboardDihedral', 1, 1, null],
      ['Washout [deg]', 'outboardWashout', 0.5, 1, null],
      ['Incidence [deg]', 'outboardIncidence', 0.5, 1, null],
    ]) {
      vtbBox.appendChild(
        createNumberStepper({
          label: lbl,
          value: vt[k],
          step: st,
          decimals: dec,
          wideLabel: true,
          onChange: (val) =>
            this.store.update(
              (d) => {
                d.verticalTail[k] = val;
                if (after) after(d);
              },
              { dirty: ['verticalTail'], status: `Vertical tail ${lbl} = ${val}` }
            ),
        })
      );
    }
    vtbBox.appendChild(
      createTextField({
        label: 'Airfoil (NACA)',
        value: vt.outboardAirfoil,
        wideLabel: true,
        onChange: (val) =>
          this.store.update(
            (d) => {
              d.verticalTail.outboardAirfoil = val;
            },
            { dirty: ['verticalTail'], status: `VT outboard airfoil = NACA ${val}` }
          ),
      })
    );
    const vtbNote = document.createElement('div');
    vtbNote.className = 'note-text';
    vtbNote.textContent =
      'Outboard section uses the same rudder controls and follows the local tail geometry. Break height is measured upward from the tail root; local height remains unchanged.';
    vtbBox.appendChild(vtbNote);
    this.panelContainer.appendChild(vtbBox);
  }

  renderCockpitTab(state) {
    const ck = state.cockpit;
    const box = createGroupBox('Cockpit / Canopy - Fuselage Tangent Surface');
    const hdr = document.createElement('div');
    hdr.className = 'field-row';
    hdr.style.justifyContent = 'space-between';
    hdr.appendChild(
      createCheckbox({
        label: 'COCKPIT ON',
        checked: ck.on,
        onChange: (val) =>
          this.store.update(
            (d) => {
              d.cockpit.on = val;
            },
            { dirty: ['cockpit'], status: `Cockpit / canopy ${val ? 'ON' : 'OFF'}` }
          ),
      })
    );
    hdr.appendChild(
      createColorButton({
        label: 'COLOR',
        color: ck.color,
        onChange: (hex) =>
          this.store.update(
            (d) => {
              d.cockpit.color = hex;
            },
            { dirty: ['cockpit'], status: `Cockpit color set to ${hex}` }
          ),
      })
    );
    box.appendChild(hdr);

    const addCkNum = (label, key, step, min, max, decimals = 2) => {
      box.appendChild(
        createNumberStepper({
          label,
          value: ck[key],
          step,
          min,
          max,
          decimals,
          wideLabel: true,
          onChange: (val) =>
            this.store.update(
              (d) => {
                d.cockpit[key] = val;
              },
              { dirty: ['cockpit'], status: `Cockpit ${label} = ${val}` }
            ),
        })
      );
    };
    box.appendChild(
      createNumberStepper({
        label: 'START X [m]',
        value: Number.isFinite(Number(ck.x)) ? Number(ck.x) : 2.5,
        step: 0.1,
        min: 0.1,
        max: Math.max(2, state.fuselage.length - 0.5),
        decimals: 2,
        wideLabel: true,
        onChange: (val) =>
          this.store.update(
            (d) => {
              d.cockpit.x = val;
            },
            { dirty: ['cockpit'], status: `Cockpit start X = ${val.toFixed(2)} m` }
          ),
      })
    );
    addCkNum('LENGTH [m]', 'length', 0.2, 0.4, 14, 2);
    addCkNum('BULB (up / down)', 'bulb', 0.05, -0.5, 2, 2);
    addCkNum('BULB POS.', 'bulbPos', 0.05, 0.1, 0.9, 2);
    addCkNum('EDGE WIDTH', 'edgeWidth', 0.05, 0.2, 0.98, 2);
    addCkNum('END PULL', 'endPull', 0.05, 0.1, 2.5, 2);

    const rstRow = document.createElement('div');
    rstRow.className = 'field-row';
    const rstBtn = document.createElement('button');
    rstBtn.type = 'button';
    rstBtn.textContent = 'RESET';
    rstBtn.addEventListener('click', () => {
      const def = createDefaultConfig().cockpit;
      this.store.update(
        (d) => {
          d.cockpit = { ...def, on: d.cockpit.on };
        },
        { dirty: ['cockpit'], status: 'Cockpit parameters reset' }
      );
    });
    rstRow.appendChild(rstBtn);
    box.appendChild(rstRow);

    this.panelContainer.appendChild(box);
  }

  renderAirInletTab(state) {
    const inl = state.inlet;
    const box = createGroupBox('Air Inlet - Parametric Scoop');
    const hdr = document.createElement('div');
    hdr.className = 'field-row';
    hdr.style.justifyContent = 'space-between';
    hdr.appendChild(
      createCheckbox({
        label: 'AIR INLET ON',
        checked: inl.on,
        onChange: (val) =>
          this.store.update(
            (d) => {
              d.inlet.on = val;
            },
            { dirty: ['inlet'], status: `Air inlet ${val ? 'ON' : 'OFF'}` }
          ),
      })
    );
    hdr.appendChild(
      createColorButton({
        label: 'COLOR',
        color: inl.color,
        onChange: (hex) =>
          this.store.update(
            (d) => {
              d.inlet.color = hex;
            },
            { dirty: ['inlet'], status: `Air inlet color set to ${hex}` }
          ),
      })
    );
    box.appendChild(hdr);

    box.appendChild(
      createSelect({
        label: 'Inlet Type',
        options: [
          { value: 'side', label: 'Side (Mirrored)' },
          { value: 'chin', label: 'Chin (Belly)' },
        ],
        value: inl.type,
        wideLabel: true,
        onChange: (val) =>
          this.store.update(
            (d) => {
              d.inlet.type = val;
            },
            { dirty: ['inlet'], status: `Air inlet type changed to ${val}` }
          ),
      })
    );

    for (const [lbl, k, st, min, max, dec] of [
      ['X [m]', 'x', 0.25, 0, 20, 2],
      ['Y offset [m]', 'yOffset', 0.05, 0, 5, 2],
      ['Z [m]', 'z', 0.05, -3, 3, 2],
      ['Width [m]', 'width', 0.05, 0.1, 3, 2],
      ['Height [m]', 'height', 0.05, 0.1, 3, 2],
      ['Length [m]', 'length', 0.25, 0.5, 12, 2],
      ['Lip sweep [deg]', 'lipSweep', 2, -45, 45, 1],
    ]) {
      box.appendChild(
        createNumberStepper({
          label: lbl,
          value: inl[k],
          step: st,
          min,
          max,
          decimals: dec,
          wideLabel: true,
          onChange: (val) =>
            this.store.update(
              (d) => {
                d.inlet[k] = val;
              },
              { dirty: ['inlet'], status: `Air inlet ${lbl} = ${val}` }
            ),
        })
      );
    }
    this.panelContainer.appendChild(box);
  }

  renderEnginesTab(state) {
    const eng = state.engines;
    const isImp = state.ui.units === 'Imperial';

    const topBox = createGroupBox('Engines - Count & Placement');
    const hdr = document.createElement('div');
    hdr.className = 'field-row';
    hdr.style.justifyContent = 'space-between';
    hdr.appendChild(
      createCheckbox({
        label: 'ENGINES ON',
        checked: eng.on,
        onChange: (val) =>
          this.store.update(
            (d) => {
              d.engines.on = val;
            },
            { dirty: ['engines'], status: `Engines ${val ? 'ON' : 'OFF'}` }
          ),
      })
    );
    hdr.appendChild(
      createColorButton({
        label: 'COLOR',
        color: eng.color,
        onChange: (hex) =>
          this.store.update(
            (d) => {
              d.engines.color = hex;
            },
            { dirty: ['engines'], status: `Engine cowl color set to ${hex}` }
          ),
      })
    );
    topBox.appendChild(hdr);

    topBox.appendChild(
      createSelect({
        label: 'Number of Engines',
        options: [
          { value: 0, label: '0 Engines (Unpowered Glider)' },
          { value: 1, label: '1 Engine (Single)' },
          { value: 2, label: '2 Engines (Twin)' },
          { value: 3, label: '3 Engines (Tri-Engine)' },
          { value: 4, label: '4 Engines (Quad)' },
        ],
        value: eng.count,
        wideLabel: true,
        onChange: (val) => {
          const nextCount = Number(val);
          this.store.update(
            (d) => {
              const prevCount = Math.max(1, d.engines.count || 1);
              d.engines.count = nextCount;
              if (nextCount === 0) {
                d.engines.on = false;
                d.performance.engineType = 'glider';
                d.performance.seaLevelThrustN = 0;
                d.performance.seaLevelPowerW = 0;
              } else {
                d.engines.on = true;
                if (d.engines.placement !== 'custom') {
                  applyEnginePlacementPreset(d.engines, d);
                }
                const ratio = nextCount / prevCount;
                d.performance.seaLevelThrustN = Math.round(d.performance.seaLevelThrustN * ratio);
                d.performance.seaLevelPowerW = Math.round(d.performance.seaLevelPowerW * ratio);
              }
            },
            {
              dirty: ['engines', 'performance'],
              status: nextCount === 0 ? 'Unpowered glider (0 engines)' : `Engine count set to ${nextCount} (${eng.placement})`,
            }
          );
        },
      })
    );

    topBox.appendChild(
      createSelect({
        label: 'Placement',
        options: ENGINE_PLACEMENTS,
        value: eng.placement,
        wideLabel: true,
        onChange: (val) =>
          this.store.update(
            (d) => {
              d.engines.placement = val;
              if (val !== 'custom') {
                applyEnginePlacementPreset(d.engines, d);
              }
            },
            {
              dirty: ['engines'],
              status: `Engine placement changed to ${val}`,
            }
          ),
      })
    );

    topBox.appendChild(
      createCheckbox({
        label: 'SHOW MOUNTING PYLONS',
        checked: eng.showPylons,
        onChange: (val) =>
          this.store.update(
            (d) => {
              d.engines.showPylons = val;
            },
            { dirty: ['engines'], status: `Engine pylons ${val ? 'ON' : 'OFF'}` }
          ),
      })
    );

    const effCount = Math.max(0, Number(eng.count) || 0);
    const propInfo = document.createElement('div');
    propInfo.className = 'note-text';
    if (effCount === 0 || state.performance.engineType === 'glider') {
      propInfo.textContent = 'Unpowered configuration (0 thrust / glider)';
    } else if (state.performance.engineType === 'piston-prop') {
      const totalKw = state.performance.seaLevelPowerW * 0.001;
      const totalHp = state.performance.seaLevelPowerW * 0.00134102;
      propInfo.textContent = isImp
        ? `Total SL Power: ${totalHp.toFixed(0)} hp (${effCount} x ${(totalHp / effCount).toFixed(0)} hp)`
        : `Total SL Power: ${totalKw.toFixed(1)} kW (${effCount} x ${(totalKw / effCount).toFixed(1)} kW)`;
    } else {
      const perEngThrustKN = (state.performance.seaLevelThrustN / effCount) * 0.001;
      const perEngThrustLbf = (state.performance.seaLevelThrustN / effCount) * 0.224809;
      propInfo.textContent = isImp
        ? `Total SL Thrust: ${(state.performance.seaLevelThrustN * 0.224809).toFixed(0)} lbf (${effCount} x ${perEngThrustLbf.toFixed(0)} lbf)`
        : `Total SL Thrust: ${(state.performance.seaLevelThrustN * 0.001).toFixed(1)} kN (${effCount} x ${perEngThrustKN.toFixed(1)} kN)`;
    }
    topBox.appendChild(propInfo);
    this.panelContainer.appendChild(topBox);

    const posBox = createGroupBox('Position & Spacing');
    const addEngNum = (box, label, key, step, min, max, dec = 2) => {
      box.appendChild(
        createNumberStepper({
          label,
          value: eng[key],
          step,
          min,
          max,
          decimals: dec,
          wideLabel: true,
          onChange: (val) =>
            this.store.update(
              (d) => {
                d.engines[key] = val;
              },
              { dirty: ['engines'], status: `Engines ${label} = ${val}` }
            ),
        })
      );
    };

    addEngNum(posBox, 'Axial X [m]', 'x', 0.25, -2, 45, 2);
    addEngNum(posBox, eng.count === 1 ? 'Lateral Y [m]' : 'Inner Y offset [m]', 'yOffset', 0.1, eng.count === 1 ? -10 : 0.05, 15, 2);
    if (eng.count === 4) {
      addEngNum(posBox, 'Outer Y gap [m]', 'outerSpacing', 0.1, 0.3, 12, 2);
    }
    addEngNum(posBox, 'Vertical Z [m]', 'z', 0.05, -5, 6, 2);
    if (eng.count === 3) {
      addEngNum(posBox, 'Center Eng X [m]', 'centerX', 0.25, -2, 45, 2);
      addEngNum(posBox, 'Center Eng Z [m]', 'centerZ', 0.05, -5, 8, 2);
    }
    this.panelContainer.appendChild(posBox);

    const geoBox = createGroupBox('Nacelle & Nozzle Geometry');
    addEngNum(geoBox, 'Nacelle Length [m]', 'length', 0.15, 0.5, 12, 2);
    addEngNum(geoBox, 'Diameter [m]', 'diameter', 0.05, 0.2, 4, 2);
    addEngNum(geoBox, 'Nozzle Length [m]', 'nozzleLength', 0.05, 0.1, 3, 2);
    addEngNum(geoBox, 'Inlet Ratio', 'inletRatio', 0.02, 0.4, 1.15, 2);
    addEngNum(geoBox, 'Nozzle Ratio', 'nozzleRatio', 0.02, 0.4, 1.1, 2);
    addEngNum(geoBox, 'Pitch [deg]', 'pitchDeg', 1, -20, 20, 1);
    addEngNum(geoBox, 'Toe Angle [deg]', 'toeDeg', 1, -20, 20, 1);

    const rstRow = document.createElement('div');
    rstRow.className = 'field-row';
    rstRow.style.marginTop = '4px';
    const btnSnap = document.createElement('button');
    btnSnap.type = 'button';
    btnSnap.textContent = 'AUTO-FIT PRESET';
    btnSnap.addEventListener('click', () => {
      this.store.update(
        (d) => {
          if (d.engines.placement === 'custom') d.engines.placement = 'rear-fuselage';
          applyEnginePlacementPreset(d.engines, d);
        },
        { dirty: ['engines'], status: `Engines aligned to ${eng.placement} preset` }
      );
    });
    rstRow.appendChild(btnSnap);
    geoBox.appendChild(rstRow);

    this.panelContainer.appendChild(geoBox);

    const propellerBox = createGroupBox('Propeller (Turboprop / Piston-Prop)');
    propellerBox.appendChild(
      createCheckbox({
        label: 'PROPELLER ON',
        checked: Boolean(eng.hasPropeller),
        onChange: (val) =>
          this.store.update(
            (d) => {
              d.engines.hasPropeller = val;
            },
            { dirty: ['engines'], status: `Propeller ${val ? 'ON' : 'OFF'}` }
          ),
      })
    );
    propellerBox.appendChild(
      createSelect({
        label: 'Prop Position',
        options: [
          { value: 'tractor', label: 'Tractor (Nose)' },
          { value: 'pusher', label: 'Pusher (Aft)' },
        ],
        value: eng.propPosition || 'tractor',
        wideLabel: true,
        onChange: (val) =>
          this.store.update(
            (d) => {
              d.engines.propPosition = val;
            },
            { dirty: ['engines'], status: `Propeller position: ${val}` }
          ),
      })
    );
    addEngNum(propellerBox, 'Prop Diameter [m]', 'propDiameter', 0.1, 0.5, 5.5, 2);
    addEngNum(propellerBox, 'Blade Count', 'propBlades', 1, 2, 5, 0);
    this.panelContainer.appendChild(propellerBox);
  }

  renderRotorTab(state) {
    const vt = state.vtol || createDefaultConfig().vtol;
    const vtolBox = createGroupBox('VTOL ↔ Fixed-Wing Transition System');
    const vHdr = document.createElement('div');
    vHdr.className = 'field-row';
    vHdr.style.justifyContent = 'space-between';
    vHdr.appendChild(
      createCheckbox({
        label: 'VTOL TRANSITION ON',
        checked: Boolean(vt.on),
        onChange: (val) =>
          this.store.update(
            (d) => {
              if (!d.vtol) d.vtol = createDefaultConfig().vtol;
              d.vtol.on = val;
            },
            { dirty: ['vtol'], status: `VTOL transition system ${val ? 'ON' : 'OFF'}` }
          ),
      })
    );
    vHdr.appendChild(
      createColorButton({
        label: 'COLOR',
        color: vt.color || '#32373e',
        onChange: (hex) =>
          this.store.update(
            (d) => {
              if (!d.vtol) d.vtol = createDefaultConfig().vtol;
              d.vtol.color = hex;
            },
            { dirty: ['vtol'], status: `VTOL rotor color set to ${hex}` }
          ),
      })
    );
    vtolBox.appendChild(vHdr);

    vtolBox.appendChild(
      createSelect({
        label: 'VTOL Mode',
        options: [
          { value: 'tiltrotor', label: 'Tiltrotor (V-22 / V-280 / AW609 / XV-15)' },
          { value: 'stovl', label: 'STOVL Lift-Fan + Swivel (F-35B)' },
          { value: 'tiltwing', label: 'Tilt-Wing (CL-84 / XC-142)' },
          { value: 'tailsitter', label: 'Tailsitter (WingtraOne)' },
          { value: 'tritilt', label: 'Tri-Tiltrotor (Trinity F90+)' },
          { value: 'quadplane', label: 'QuadPlane 4+1 (DeltaQuad / Baby Shark)' },
        ],
        value: vt.mode || 'tiltrotor',
        wideLabel: true,
        onChange: (val) =>
          this.store.update(
            (d) => {
              if (!d.vtol) d.vtol = createDefaultConfig().vtol;
              d.vtol.mode = val;
            },
            { dirty: ['vtol', 'wing', 'engines'], status: `VTOL architecture set to ${val}` }
          ),
      })
    );

    vtolBox.appendChild(
      createNumberStepper({
        label: 'Transition [deg]',
        value: Number(vt.transitionDeg) || 0,
        step: 5,
        min: 0,
        max: 95,
        decimals: 0,
        wideLabel: true,
        onChange: (val) =>
          this.store.update(
            (d) => {
              if (!d.vtol) d.vtol = createDefaultConfig().vtol;
              d.vtol.transitionDeg = val;
              d.vtol.animating = false;
            },
            { dirty: ['ui'], status: `VTOL transition = ${val.toFixed(0)} deg (${val >= 75 ? 'Hover' : val <= 15 ? 'Cruise' : 'Convert'})` }
          ),
      })
    );

    const vActs = document.createElement('div');
    vActs.className = 'cs-actions';
    for (const [lbl, deg] of [
      ['CRUISE 0°', 0],
      ['45°', 45],
      ['HOVER 90°', 90],
    ]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = lbl;
      if (Math.round(vt.transitionDeg || 0) === deg) b.classList.add('is-active');
      b.addEventListener('click', () => {
        this.store.update(
          (d) => {
            if (!d.vtol) d.vtol = createDefaultConfig().vtol;
            d.vtol.on = true;
            d.vtol.animating = false;
            d.vtol.transitionDeg = deg;
          },
          { dirty: ['vtol'], status: `VTOL transition = ${deg} deg` }
        );
      });
      vActs.appendChild(b);
    }

    const btnAnimV = document.createElement('button');
    btnAnimV.type = 'button';
    btnAnimV.textContent = vt.animating ? 'STOP' : 'ANIMATE';
    if (vt.animating) btnAnimV.classList.add('is-active');
    btnAnimV.addEventListener('click', () => {
      const next = !vt.animating;
      this.store.update(
        (d) => {
          if (!d.vtol) d.vtol = createDefaultConfig().vtol;
          d.vtol.on = true;
          d.vtol.animating = next;
        },
        { dirty: ['vtol'], recordUndo: false, status: next ? 'Animating VTOL Cruise ↔ Hover transition' : 'VTOL transition stopped' }
      );
      if (this.callbacks.onControlSurfaceAnimateChange) {
        this.callbacks.onControlSurfaceAnimateChange();
      }
    });
    vActs.appendChild(btnAnimV);
    vtolBox.appendChild(vActs);

    const addVtolNum = (box, label, key, step, min, max, dec = 2) => {
      box.appendChild(
        createNumberStepper({
          label,
          value: vt[key] ?? 0,
          step,
          min,
          max,
          decimals: dec,
          wideLabel: true,
          onChange: (val) =>
            this.store.update(
              (d) => {
                if (!d.vtol) d.vtol = createDefaultConfig().vtol;
                d.vtol[key] = val;
              },
              { dirty: ['vtol'], status: `VTOL ${label} = ${val}` }
            ),
        })
      );
    };

    const mode = vt.mode || 'tiltrotor';
    if (mode === 'tiltrotor' || mode === 'tritilt' || mode === 'tailsitter') {
      addVtolNum(vtolBox, 'Proprotor Dia [m]', 'proprotorDiameter', 0.1, 0.15, 16, 2);
      addVtolNum(vtolBox, 'Blade Count', 'bladeCount', 1, 2, 6, 0);
      addVtolNum(vtolBox, 'Blade Chord [m]', 'bladeChord', 0.02, 0.015, 1.2, 3);
      addVtolNum(vtolBox, 'Nacelle X [m]', 'nacelleX', 0.1, -1, 20, 2);
      addVtolNum(vtolBox, 'Nacelle Y [m]', 'nacelleY', 0.1, 0.05, 14, 2);
      addVtolNum(vtolBox, 'Nacelle Z [m]', 'nacelleZ', 0.05, -2, 5, 2);
      if (mode === 'tiltrotor') {
        vtolBox.appendChild(
          createCheckbox({
            label: 'TILT FULL NACELLE BODY',
            checked: vt.tiltNacelleBody !== false,
            onChange: (val) =>
              this.store.update(
                (d) => {
                  d.vtol.tiltNacelleBody = val;
                },
                { dirty: ['vtol'], status: `Full nacelle tilt ${val ? 'ON' : 'OFF (Fixed Engine)'}` }
              ),
          })
        );
      }
      if (mode === 'tritilt') {
        addVtolNum(vtolBox, 'Rear Rotor X [m]', 'rearRotorX', 0.05, 0.2, 20, 2);
        addVtolNum(vtolBox, 'Rear Rotor Dia [m]', 'rearRotorDiameter', 0.05, 0.15, 6, 2);
      }
    } else if (mode === 'stovl') {
      addVtolNum(vtolBox, 'Lift Fan X [m]', 'liftFanX', 0.1, 1, 15, 2);
      addVtolNum(vtolBox, 'Lift Fan Dia [m]', 'liftFanDiameter', 0.05, 0.5, 3, 2);
      addVtolNum(vtolBox, 'Swivel Nozzle X [m]', 'swivelNozzleX', 0.1, 5, 20, 2);
      addVtolNum(vtolBox, 'Swivel Nozzle Dia [m]', 'swivelNozzleDiameter', 0.05, 0.4, 2.5, 2);
    } else if (mode === 'tiltwing') {
      addVtolNum(vtolBox, 'Wing Pivot X [m]', 'wingPivotX', 0.1, 1, 16, 2);
      addVtolNum(vtolBox, 'Wing Pivot Z [m]', 'wingPivotZ', 0.05, -1, 4, 2);
      addVtolNum(vtolBox, 'Tail Rotor X [m]', 'rearRotorX', 0.2, 5, 25, 2);
      addVtolNum(vtolBox, 'Tail Rotor Dia [m]', 'rearRotorDiameter', 0.1, 0.5, 5, 2);
    } else if (mode === 'quadplane') {
      addVtolNum(vtolBox, 'Lift Rotor Dia [m]', 'proprotorDiameter', 0.05, 0.15, 4, 2);
      addVtolNum(vtolBox, 'Boom Y [m]', 'boomY', 0.05, 0.1, 5, 2);
      addVtolNum(vtolBox, 'Front Rotor X [m]', 'boomFrontX', 0.05, 0, 10, 2);
      addVtolNum(vtolBox, 'Rear Rotor X [m]', 'boomRearX', 0.05, 0.2, 15, 2);
    }
    this.panelContainer.appendChild(vtolBox);

    const rot = state.rotor || createDefaultConfig().rotor;
    const mainBox = createGroupBox('Helicopter Rotorcraft & Landing Skids');
    const hdr = document.createElement('div');
    hdr.className = 'field-row';
    hdr.style.justifyContent = 'space-between';
    hdr.appendChild(
      createCheckbox({
        label: 'ROTOR SYSTEM ON',
        checked: Boolean(rot.on),
        onChange: (val) =>
          this.store.update(
            (d) => {
              if (!d.rotor) d.rotor = createDefaultConfig().rotor;
              d.rotor.on = val;
            },
            { dirty: ['rotor'], status: `Rotor system ${val ? 'ON' : 'OFF'}` }
          ),
      })
    );
    hdr.appendChild(
      createColorButton({
        label: 'COLOR',
        color: rot.color || '#363b42',
        onChange: (hex) =>
          this.store.update(
            (d) => {
              if (!d.rotor) d.rotor = createDefaultConfig().rotor;
              d.rotor.color = hex;
            },
            { dirty: ['rotor'], status: `Rotor blade color set to ${hex}` }
          ),
      })
    );
    mainBox.appendChild(hdr);

    const addRotNum = (box, label, key, step, min, max, dec = 2) => {
      box.appendChild(
        createNumberStepper({
          label,
          value: rot[key] ?? 0,
          step,
          min,
          max,
          decimals: dec,
          wideLabel: true,
          onChange: (val) =>
            this.store.update(
              (d) => {
                if (!d.rotor) d.rotor = createDefaultConfig().rotor;
                d.rotor[key] = val;
              },
              { dirty: ['rotor'], status: `Rotor ${label} = ${val}` }
            ),
        })
      );
    };

    addRotNum(mainBox, 'Main Diameter [m]', 'mainRotorDiameter', 0.25, 1.0, 22.0, 2);
    addRotNum(mainBox, 'Main Blades', 'mainBladeCount', 1, 2, 6, 0);
    addRotNum(mainBox, 'Blade Chord [m]', 'mainBladeChord', 0.02, 0.05, 0.8, 2);
    addRotNum(mainBox, 'Mast X [m]', 'mastX', 0.1, 0.2, 20, 2);
    addRotNum(mainBox, 'Mast Z [m]', 'mastZ', 0.05, -1, 5, 2);
    addRotNum(mainBox, 'Mast Height [m]', 'mastHeight', 0.05, 0.1, 3, 2);
    this.panelContainer.appendChild(mainBox);

    const tailBox = createGroupBox('Tail Rotor & Landing Skids');
    addRotNum(tailBox, 'Tail Diameter [m]', 'tailRotorDiameter', 0.05, 0.2, 5.0, 2);
    addRotNum(tailBox, 'Tail Blades', 'tailBladeCount', 1, 2, 4, 0);
    addRotNum(tailBox, 'Tail Rotor X [m]', 'tailRotorX', 0.1, 0.5, 25, 2);
    addRotNum(tailBox, 'Tail Rotor Y [m]', 'tailRotorY', 0.02, -1, 1, 2);
    addRotNum(tailBox, 'Tail Rotor Z [m]', 'tailRotorZ', 0.05, -1, 5, 2);
    tailBox.appendChild(
      createCheckbox({
        label: 'LANDING SKIDS ON',
        checked: rot.skidsOn !== false,
        onChange: (val) =>
          this.store.update(
            (d) => {
              if (!d.rotor) d.rotor = createDefaultConfig().rotor;
              d.rotor.skidsOn = val;
            },
            { dirty: ['rotor'], status: `Landing skids ${val ? 'ON' : 'OFF'}` }
          ),
      })
    );
    addRotNum(tailBox, 'Skid Width [m]', 'skidWidth', 0.1, 0.4, 5, 2);
    addRotNum(tailBox, 'Skid Length [m]', 'skidLength', 0.1, 0.6, 8, 2);
    addRotNum(tailBox, 'Skid Drop [m]', 'skidDrop', 0.05, 0.15, 2.5, 2);
    this.panelContainer.appendChild(tailBox);
  }

  renderFlyLeftPanel(state) {
    const perf = state.performance;
    const isImp = state.ui.units === 'Imperial';

    // Unit toggle
    const unitBox = createGroupBox('Units & Flight Conditions');
    unitBox.appendChild(
      createSelect({
        label: 'Unit System',
        options: ['SI', 'Imperial'],
        value: state.ui.units,
        wideLabel: true,
        onChange: (val) =>
          this.store.update(
            (d) => {
              d.ui.units = val;
            },
            { dirty: ['performance'], recordUndo: false, status: `Performance units set to ${val}` }
          ),
      })
    );

    const KG_TO_LB = 2.2046226;
    const N_TO_LBF = 0.2248089;
    const W_TO_HP = 0.00134102;
    const M_TO_FT = 3.2808399;

    const addPerfNum = (labelSI, labelImp, key, factorToImp, stepSI, minSI, maxSI, dec = 2) => {
      const dispVal = isImp ? perf[key] * factorToImp : perf[key];
      const step = isImp ? Number((stepSI * factorToImp).toPrecision(2)) : stepSI;
      unitBox.appendChild(
        createNumberStepper({
          label: isImp ? labelImp : labelSI,
          value: dispVal,
          step,
          min: minSI * (isImp ? factorToImp : 1),
          max: maxSI * (isImp ? factorToImp : 1),
          decimals: dec,
          wideLabel: true,
          onChange: (val) => {
            const siVal = isImp ? val / factorToImp : val;
            this.store.update(
              (d) => {
                d.performance[key] = siVal;
              },
              { dirty: ['performance'], status: `Performance ${key} updated` }
            );
          },
        })
      );
    };

    addPerfNum('MTOW [kg]', 'MTOW [lb]', 'mtowKg', KG_TO_LB, 100, 1, 150000, 1);
    addPerfNum('Fuel weight [kg]', 'Fuel weight [lb]', 'fuelWeightKg', KG_TO_LB, 50, 0, 80000, 1);

    unitBox.appendChild(
      createSelect({
        label: 'Engine type',
        options: [
          { value: 'turbofan', label: 'Turbofan' },
          { value: 'turbojet', label: 'Turbojet' },
          { value: 'piston-prop', label: 'Piston-Prop / Turboshaft / Electric' },
          { value: 'glider', label: 'Unpowered Glider' },
        ],
        value: perf.engineType,
        wideLabel: true,
        onChange: (val) =>
          this.store.update(
            (d) => {
              d.performance.engineType = val;
            },
            { dirty: ['performance'], status: `Engine type: ${val}` }
          ),
      })
    );

    if (perf.engineType === 'piston-prop') {
      addPerfNum('SL Power [W]', 'SL Power [hp]', 'seaLevelPowerW', W_TO_HP, 1000, 100, 20000000, 0);
    } else if (perf.engineType !== 'glider') {
      addPerfNum('SL Thrust [N]', 'SL Thrust [lbf]', 'seaLevelThrustN', N_TO_LBF, 5000, 50, 500000, 0);
    }

    addPerfNum('Altitude [m]', 'Altitude [ft]', 'altitudeM', M_TO_FT, 500, 0, 20000, 0);
    addPerfNum('ISA dT [C]', 'ISA dT [F]', 'isaTempOffsetC', 1.8, 5, -40, 40, 1);

    this.panelContainer.appendChild(unitBox);

    const aeroBox = createGroupBox('Aerodynamics & Runway');
    const addDirect = (lbl, key, step, min, max, dec = 3) => {
      aeroBox.appendChild(
        createNumberStepper({
          label: lbl,
          value: perf[key],
          step,
          min,
          max,
          decimals: dec,
          wideLabel: true,
          onChange: (val) =>
            this.store.update(
              (d) => {
                d.performance[key] = val;
              },
              { dirty: ['performance'], status: `Performance ${lbl} = ${val}` }
            ),
        })
      );
    };

    addDirect('CL_max Clean', 'clMaxClean', 0.05, 0.4, 3.0, 2);
    addDirect('CL_max Take-off', 'clMaxTakeoff', 0.05, 0.5, 3.5, 2);
    addDirect('CL_max Landing', 'clMaxLanding', 0.05, 0.5, 4.0, 2);
    addDirect('CD0 (Zero-lift)', 'cd0', 0.002, 0.005, 0.1, 4);
    addDirect('Oswald e', 'oswaldE', 0.02, 0.3, 1.0, 2);
    addDirect('Runway mu', 'runwayFriction', 0.005, 0.005, 0.2, 3);
    this.panelContainer.appendChild(aeroBox);
  }

  destroyCharts() {
    for (const c of this.charts) {
      c.destroy();
    }
    this.charts = [];
  }

  renderFlyRightWorkspace(state) {
    this.destroyCharts();
    this.flyRightContainer.innerHTML = '';

    const isImp = state.ui.units === 'Imperial';
    const perf = analyzeFlightPerformance(state);
    const field = computeTakeoffAndLanding(state);

    // Unit multipliers
    const uArea = isImp ? 10.76391 : 1;
    const uSpeed = isImp ? 1.943844 : 1; // m/s -> kt
    const uDist = isImp ? 3.28084 : 1;
    const uRoc = isImp ? 196.8504 : 1; // m/s -> ft/min
    const uForce = isImp ? 0.224809 : 0.001; // N -> lbf or kN
    const uPower = isImp ? 0.00134102 : 0.001; // W -> hp or kW

    const lArea = isImp ? 'ft²' : 'm²';
    const lSpeed = isImp ? 'kt' : 'm/s';
    const lDist = isImp ? 'ft' : 'm';
    const lRoc = isImp ? 'ft/min' : 'm/s';
    const lForce = isImp ? 'lbf' : 'kN';
    const lPower = isImp ? 'hp' : 'kW';

    // Summary Results Table
    const isGlider = state.performance.engineType === 'glider';
    const isRotor = Boolean(perf.wingMetrics.isRotorcraft);
    const vtolMode = perf.wingMetrics.vtolMode;
    const isVtolHybrid = Boolean(vtolMode && vtolMode !== 'stovl');
    const isStovl = vtolMode === 'stovl';
    const engLabel = isGlider ? '0x Glider' : `${state.engines?.count ?? 1}x`;
    const table = document.createElement('table');
    table.className = 'fly-table';
    table.innerHTML = `
      <thead>
        <tr>
          <th>Geometry / Atmosphere</th>
          <th>Value</th>
          <th>Flight Performance</th>
          <th>Value</th>
          <th>Field Performance (15 m / 50 ft)</th>
          <th>Value</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>${isRotor ? 'Rotor Eq. Area / Engines' : 'Wing Area S / Engines'}</td>
          <td class="num">${(perf.wingMetrics.area * uArea).toFixed(2)} ${lArea} (${engLabel})</td>
          <td>${isRotor ? 'Minimum Hover Speed' : 'Stall Speed Vs (Clean Cruise)'}</td>
          <td class="num">${isRotor ? `0.0 ${lSpeed} (VTOL)` : `${(perf.vsClean * uSpeed).toFixed(1)} ${lSpeed}`}</td>
          <td>Take-off Ground Roll</td>
          <td class="num">${isRotor || isVtolHybrid ? '0 (VTOL)' : isStovl ? `${(field.takeoffGroundRoll * uDist).toFixed(0)} ${lDist} (STOVL)` : isGlider ? 'Tow / Winch' : `${(field.takeoffGroundRoll * uDist).toFixed(0)} ${lDist}`}</td>
        </tr>
        <tr>
          <td>Aspect Ratio AR</td>
          <td class="num">${perf.wingMetrics.aspectRatio.toFixed(2)}</td>
          <td>${isGlider ? 'Best L/D Glide Speed' : 'Max Level Speed Vmax'}</td>
          <td class="num">${(perf.maxSpeedAtAlt * uSpeed).toFixed(1)} ${lSpeed}</td>
          <td>Total Take-off Distance</td>
          <td class="num">${isRotor || isVtolHybrid ? '0 (VTOL)' : isGlider ? 'Tow / Winch' : `${(field.takeoffTotal15m * uDist).toFixed(0)} ${lDist}`}</td>
        </tr>
        <tr>
          <td>Air Density rho</td>
          <td class="num">${perf.atmosphere.rho.toFixed(4)} kg/m³</td>
          <td>${isGlider ? 'Min Sink Rate' : 'Max Rate of Climb'}</td>
          <td class="num">${(perf.maxRocAtAlt * uRoc).toFixed(2)} ${lRoc}</td>
          <td>Landing Ground Roll</td>
          <td class="num">${isRotor || isVtolHybrid || isStovl ? '0 (VTOL)' : `${(field.landingGroundRoll * uDist).toFixed(0)} ${lDist}`}</td>
        </tr>
        <tr>
          <td>Service / Abs. Ceiling</td>
          <td class="num">${isGlider ? 'Unpowered' : `${(perf.serviceCeiling * uDist).toFixed(0)} / ${(perf.absoluteCeiling * uDist).toFixed(0)} ${lDist}`}</td>
          <td>${vtolMode ? 'VTOL Transition / Cruise Stall' : 'Lift-Off / Approach Speed'}</td>
          <td class="num">${isRotor || isVtolHybrid ? `0 (VTOL) / ${(perf.vsClean * uSpeed).toFixed(1)} ${lSpeed}` : isStovl ? `STOVL / Vertical` : `${(field.vLof * uSpeed).toFixed(1)} / ${(field.vApproach * uSpeed).toFixed(1)} ${lSpeed}`}</td>
          <td>Total Landing Distance</td>
          <td class="num">${isRotor || isVtolHybrid || isStovl ? '0 (VTOL)' : `${(field.landingTotal15m * uDist).toFixed(0)} ${lDist}`}</td>
        </tr>
      </tbody>
    `;
    this.flyRightContainer.appendChild(table);

    // 4 Chart.js cards
    const grid = document.createElement('div');
    grid.className = 'fly-charts-grid';
    this.flyRightContainer.appendChild(grid);

    const makeCard = (title) => {
      const card = document.createElement('div');
      card.className = 'fly-chart-card';
      const t = document.createElement('div');
      t.className = 'fly-chart-title';
      t.textContent = title;
      const wrap = document.createElement('div');
      wrap.className = 'fly-chart-wrap';
      const canvas = document.createElement('canvas');
      wrap.appendChild(canvas);
      card.append(t, wrap);
      grid.appendChild(card);
      return canvas;
    };

    const isProp = state.performance.engineType === 'piston-prop';
    const vLabels = perf.speedSweep.speeds.map((v) => (v * uSpeed).toFixed(0));
    const altLabels = perf.altitudeSweep.altitudes.map((h) => (h * uDist).toFixed(0));

    // Chart 1: Thrust / Power Required vs Available
    const c1 = makeCard(
      isProp
        ? `Power Required vs Available [${lPower} vs ${lSpeed}]`
        : `Thrust Required vs Available [${lForce} vs ${lSpeed}]`
    );
    this.charts.push(
      new Chart(c1, {
        type: 'line',
        data: {
          labels: vLabels,
          datasets: [
            {
              label: isProp ? `Power Available (${lPower})` : `Thrust Available (${lForce})`,
              data: (isProp ? perf.speedSweep.powerAvail : perf.speedSweep.thrustAvail).map(
                (v) => v * (isProp ? uPower : uForce)
              ),
              borderColor: '#1d5fa7',
              borderWidth: 2,
              pointRadius: 0,
            },
            {
              label: isProp ? `Power Required (${lPower})` : `Thrust Required (${lForce})`,
              data: (isProp ? perf.speedSweep.powerReq : perf.speedSweep.thrustReq).map(
                (v) => v * (isProp ? uPower : uForce)
              ),
              borderColor: '#c53030',
              borderWidth: 2,
              pointRadius: 0,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: false,
          plugins: { legend: { labels: { boxWidth: 12, font: { size: 10 } } } },
          scales: {
            x: { title: { display: true, text: `Airspeed [${lSpeed}]`, font: { size: 10 } }, ticks: { maxTicksLimit: 8, font: { size: 9 } } },
            y: { beginAtZero: true, ticks: { font: { size: 9 } } },
          },
        },
      })
    );

    // Chart 2: ROC vs Airspeed
    const c2 = makeCard(`Rate of Climb vs Airspeed [${lRoc}]`);
    this.charts.push(
      new Chart(c2, {
        type: 'line',
        data: {
          labels: vLabels,
          datasets: [
            {
              label: `ROC (${lRoc})`,
              data: perf.speedSweep.rocCurve.map((r) => r * uRoc),
              borderColor: '#2f855a',
              borderWidth: 2,
              pointRadius: 0,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: false,
          plugins: { legend: { labels: { boxWidth: 12, font: { size: 10 } } } },
          scales: {
            x: { title: { display: true, text: `Airspeed [${lSpeed}]`, font: { size: 10 } }, ticks: { maxTicksLimit: 8, font: { size: 9 } } },
            y: { ticks: { font: { size: 9 } } },
          },
        },
      })
    );

    // Chart 3: Max Speed & Max ROC vs Altitude
    const c3 = makeCard(`Max Speed [${lSpeed}] & Max ROC [${lRoc}] vs Altitude`);
    this.charts.push(
      new Chart(c3, {
        type: 'line',
        data: {
          labels: altLabels,
          datasets: [
            {
              label: `Vmax (${lSpeed})`,
              data: perf.altitudeSweep.vMaxVsAlt.map((v) => (v == null ? null : v * uSpeed)),
              borderColor: '#1d5fa7',
              borderWidth: 2,
              pointRadius: 0,
              yAxisID: 'y',
            },
            {
              label: `Max ROC (${lRoc})`,
              data: perf.altitudeSweep.rocMaxVsAlt.map((r) => r * uRoc),
              borderColor: '#d97706',
              borderWidth: 2,
              pointRadius: 0,
              yAxisID: 'y1',
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: false,
          plugins: { legend: { labels: { boxWidth: 12, font: { size: 10 } } } },
          scales: {
            x: { title: { display: true, text: `Altitude [${lDist}]`, font: { size: 10 } }, ticks: { maxTicksLimit: 8, font: { size: 9 } } },
            y: { position: 'left', ticks: { font: { size: 9 } } },
            y1: { position: 'right', grid: { drawOnChartArea: false }, ticks: { font: { size: 9 } } },
          },
        },
      })
    );

    // Chart 4: Flight Envelope (Altitude vs Speed)
    const c4 = makeCard(`Flight Envelope (Altitude [${lDist}] vs Airspeed [${lSpeed}])`);
    this.charts.push(
      new Chart(c4, {
        type: 'line',
        data: {
          datasets: [
            {
              label: `Vmax (${lSpeed})`,
              data: perf.altitudeSweep.altitudes
                .map((h, i) =>
                  perf.altitudeSweep.vMaxVsAlt[i] == null
                    ? null
                    : { x: perf.altitudeSweep.vMaxVsAlt[i] * uSpeed, y: h * uDist }
                )
                .filter(Boolean),
              borderColor: '#1d5fa7',
              borderWidth: 2,
              pointRadius: 0,
              showLine: true,
            },
            {
              label: `Vmin (${lSpeed})`,
              data: perf.altitudeSweep.altitudes
                .map((h, i) =>
                  perf.altitudeSweep.vMinVsAlt[i] == null
                    ? null
                    : { x: perf.altitudeSweep.vMinVsAlt[i] * uSpeed, y: h * uDist }
                )
                .filter(Boolean),
              borderColor: '#c53030',
              borderWidth: 2,
              pointRadius: 0,
              showLine: true,
            },
            {
              label: `Vstall (${lSpeed})`,
              data: perf.altitudeSweep.altitudes.map((h, i) => ({
                x: perf.altitudeSweep.vStallVsAlt[i] * uSpeed,
                y: h * uDist,
              })),
              borderColor: '#718096',
              borderDash: [4, 4],
              borderWidth: 1.5,
              pointRadius: 0,
              showLine: true,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: false,
          plugins: { legend: { labels: { boxWidth: 12, font: { size: 10 } } } },
          scales: {
            x: { type: 'linear', title: { display: true, text: `Airspeed [${lSpeed}]`, font: { size: 10 } }, ticks: { font: { size: 9 } } },
            y: { beginAtZero: true, title: { display: true, text: `Altitude [${lDist}]`, font: { size: 10 } }, ticks: { font: { size: 9 } } },
          },
        },
      })
    );
  }
}
