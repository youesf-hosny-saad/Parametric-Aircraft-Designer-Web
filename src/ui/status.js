/**
 * Status line and Az/El readout controller.
 */

export class StatusBar {
  constructor(azElElement, statusElement) {
    this.azElElement = azElElement;
    this.statusElement = statusElement;
  }

  setAzEl(az, el) {
    this.azElElement.textContent = `Az: ${az} El: ${el}`;
  }

  setStatus(msg) {
    this.statusElement.textContent = msg || '';
    this.statusElement.title = msg || '';
  }
}
