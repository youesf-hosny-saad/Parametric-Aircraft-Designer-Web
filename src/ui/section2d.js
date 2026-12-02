/**
 * 2D HTML5 <canvas> Cross-Section Editor for the selected fuselage section.
 * Plots Z [m] vs Y [m] with auto-fit bounds, dotted crosshair at (Y=0, Z=Section Z),
 * black closed polyline, red numbered control points, and special colored points:
 *   blue = top, green = bottom, magenta = right-most.
 * Supports dragging Top, Bottom, Right, or Left points to edit the section directly.
 */

import { generateSectionPoints } from '../geometry/section.js';

function niceTicks(min, max, targetCount = 5) {
  const span = Math.max(1e-4, max - min);
  const rawStep = span / targetCount;
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const norm = rawStep / mag;
  let step;
  if (norm < 1.5) step = 1 * mag;
  else if (norm < 3) step = 2 * mag;
  else if (norm < 7) step = 5 * mag;
  else step = 10 * mag;

  const start = Math.ceil(min / step) * step;
  const ticks = [];
  for (let v = start; v <= max + step * 0.01; v += step) {
    ticks.push(Number(v.toFixed(4)));
  }
  return ticks;
}

export class Section2DEditor {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {(patch: object) => void} onDragCommit
   */
  constructor(canvas, onDragCommit) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onDragCommit = onDragCommit;

    this.currentSection = null;
    this.currentIndex = 0;
    this.plotTransform = null;
    this.draggingRole = null; // 'top' | 'bottom' | 'right' | 'left' | null
    this.dragStartPatch = null;

    this.bindPointerEvents();
  }

  bindPointerEvents() {
    const getLocalCoords = (e) => {
      const rect = this.canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };

    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.plotTransform || !this.currentSection) return;
      const { x, y } = getLocalCoords(e);
      const handles = this.plotTransform.handles;
      for (const h of handles) {
        if (Math.hypot(x - h.px, y - h.py) <= 10) {
          this.draggingRole = h.role;
          this.canvas.setPointerCapture(e.pointerId);
          e.preventDefault();
          break;
        }
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.draggingRole || !this.plotTransform || !this.currentSection) return;
      const { x, y } = getLocalCoords(e);
      const { toWorldY, toWorldZ } = this.plotTransform;
      const wy = Number(toWorldY(x).toFixed(3));
      const wz = Number(toWorldZ(y).toFixed(3));

      const s = this.currentSection;
      const patch = {};
      if (this.draggingRole === 'top') {
        patch.upperZ = Math.max(s.z + 0.02, wz);
      } else if (this.draggingRole === 'bottom') {
        patch.lowerZ = Math.min(s.z - 0.02, wz);
      } else if (this.draggingRole === 'right') {
        patch.rightY = Math.max(0.02, wy);
      } else if (this.draggingRole === 'left') {
        patch.leftY = Math.min(-0.02, wy);
      }
      this.dragStartPatch = patch;
      this.draw({ ...s, ...patch }, this.currentIndex);
    });

    const finishDrag = (e) => {
      if (!this.draggingRole) return;
      if (this.canvas.hasPointerCapture(e.pointerId)) {
        this.canvas.releasePointerCapture(e.pointerId);
      }
      const role = this.draggingRole;
      const patch = this.dragStartPatch;
      this.draggingRole = null;
      this.dragStartPatch = null;
      if (patch && this.onDragCommit) {
        this.onDragCommit(patch, role);
      }
    };

    this.canvas.addEventListener('pointerup', finishDrag);
    this.canvas.addEventListener('pointercancel', finishDrag);
  }

  draw(section, index0) {
    this.currentSection = section;
    this.currentIndex = index0;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = Math.max(240, this.canvas.clientWidth || 320);
    const cssH = Math.max(200, this.canvas.clientHeight || 250);
    if (this.canvas.width !== Math.round(cssW * dpr) || this.canvas.height !== Math.round(cssH * dpr)) {
      this.canvas.width = Math.round(cssW * dpr);
      this.canvas.height = Math.round(cssH * dpr);
    }

    const ctx = this.ctx;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, cssW, cssH);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, cssW, cssH);

    const { points, topIndex, rightIndex, bottomIndex, leftIndex } = generateSectionPoints(section);

    // Compute equal-aspect auto-fit plot bounds
    const padL = 44;
    const padR = 14;
    const padT = 26;
    const padB = 34;
    const plotW = Math.max(60, cssW - padL - padR);
    const plotH = Math.max(60, cssH - padT - padB);

    const yMinRaw = Math.min(section.leftY, -0.05);
    const yMaxRaw = Math.max(section.rightY, 0.05);
    const zMinRaw = Math.min(section.lowerZ, section.z - 0.05);
    const zMaxRaw = Math.max(section.upperZ, section.z + 0.05);

    const yMid = 0.5 * (yMinRaw + yMaxRaw);
    const zMid = 0.5 * (zMinRaw + zMaxRaw);
    const halfSpanY = Math.max(0.05, 0.5 * (yMaxRaw - yMinRaw)) * 1.18;
    const halfSpanZ = Math.max(0.05, 0.5 * (zMaxRaw - zMinRaw)) * 1.18;
    const scale = Math.min(plotW / (2 * halfSpanY), plotH / (2 * halfSpanZ));

    const yMin = yMid - plotW / (2 * scale);
    const yMax = yMid + plotW / (2 * scale);
    const zMin = zMid - plotH / (2 * scale);
    const zMax = zMid + plotH / (2 * scale);

    const toPxX = (yVal) => padL + ((yVal - yMin) / (yMax - yMin)) * plotW;
    const toPxY = (zVal) => padT + ((zMax - zVal) / (zMax - zMin)) * plotH;
    const toWorldY = (px) => yMin + ((px - padL) / plotW) * (yMax - yMin);
    const toWorldZ = (py) => zMax - ((py - padT) / plotH) * (zMax - zMin);

    this.plotTransform = {
      toWorldY,
      toWorldZ,
      handles: [
        { role: 'top', px: toPxX(points[topIndex].y), py: toPxY(points[topIndex].z) },
        { role: 'bottom', px: toPxX(points[bottomIndex].y), py: toPxY(points[bottomIndex].z) },
        { role: 'right', px: toPxX(points[rightIndex].y), py: toPxY(points[rightIndex].z) },
        { role: 'left', px: toPxX(points[leftIndex].y), py: toPxY(points[leftIndex].z) },
      ],
    };

    // Title
    ctx.fillStyle = '#111111';
    ctx.font = 'bold 10px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    const titleText = `Section ${index0 + 1} | X = ${section.x.toFixed(3)} | Z = ${section.z.toFixed(3)} | Upper = ${section.upperZ.toFixed(3)} | Lower = ${section.lowerZ.toFixed(3)} | Right = ${section.rightY.toFixed(3)}`;
    ctx.fillText(titleText, cssW * 0.5, 14, cssW - 12);

    // Plot box
    ctx.strokeStyle = '#333333';
    ctx.lineWidth = 1;
    ctx.strokeRect(padL, padT, plotW, plotH);

    // Ticks
    ctx.font = '10px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = '#222222';
    const yTicks = niceTicks(yMin, yMax, 5);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (const yt of yTicks) {
      const px = toPxX(yt);
      if (px < padL + 2 || px > padL + plotW - 2) continue;
      ctx.beginPath();
      ctx.moveTo(px, padT + plotH);
      ctx.lineTo(px, padT + plotH - 4);
      ctx.stroke();
      ctx.fillText(String(yt), px, padT + plotH + 4);
    }

    const zTicks = niceTicks(zMin, zMax, 5);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (const zt of zTicks) {
      const py = toPxY(zt);
      if (py < padT + 2 || py > padT + plotH - 2) continue;
      ctx.beginPath();
      ctx.moveTo(padL, py);
      ctx.lineTo(padL + 4, py);
      ctx.stroke();
      ctx.fillText(String(zt), padL - 4, py);
    }

    // Axis labels
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText('Y [m]', padL + plotW * 0.5, cssH - 2);

    ctx.save();
    ctx.translate(12, padT + plotH * 0.5);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText('Z [m]', 0, 0);
    ctx.restore();

    // Dotted crosshair at (Y = 0, Z = section.z)
    ctx.save();
    ctx.beginPath();
    ctx.rect(padL, padT, plotW, plotH);
    ctx.clip();

    ctx.strokeStyle = '#444444';
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 3]);
    const x0 = toPxX(0);
    const z0 = toPxY(section.z);
    ctx.beginPath();
    ctx.moveTo(x0, padT);
    ctx.lineTo(x0, padT + plotH);
    ctx.moveTo(padL, z0);
    ctx.lineTo(padL + plotW, z0);
    ctx.stroke();
    ctx.setLineDash([]);

    // Closed black polyline
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    points.forEach((pt, idx) => {
      const px = toPxX(pt.y);
      const py = toPxY(pt.z);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.stroke();

    // Red numbered control points + colored special points
    ctx.font = '9px "Segoe UI", Arial, sans-serif';
    points.forEach((pt, idx) => {
      const px = toPxX(pt.y);
      const py = toPxY(pt.z);
      let fill = '#d91e18';
      let radius = 3.2;
      if (idx === topIndex) {
        fill = '#0033ff';
        radius = 5;
      } else if (idx === bottomIndex) {
        fill = '#00aa22';
        radius = 5;
      } else if (idx === rightIndex) {
        fill = '#d900d9';
        radius = 5;
      }
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.arc(px, py, radius, 0, Math.PI * 2);
      ctx.fill();

      // Number label
      ctx.fillStyle = '#222222';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText(String(idx + 1), px + 4, py - 2);
    });

    ctx.restore();
    ctx.restore();
  }
}
