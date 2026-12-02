import { createDefaultConfig } from './defaults.js';

const MAX_UNDO = 60;

/**
 * Deep clone helper for plain JSON-serializable state objects.
 * @param {any} value
 * @returns {any}
 */
export function deepClone(value) {
  return JSON.parse(JSON.stringify(value));
}

/**
 * Central state store with >= 50 undo snapshots and scoped change events.
 */
export class AircraftStore {
  constructor(initialConfig = createDefaultConfig()) {
    this.defaultPresetConfig = deepClone(initialConfig);
    this.state = deepClone(initialConfig);
    this.undoStack = [];
    this.listeners = new Set();
    this.statusMessage = 'Ready';
  }

  /** @returns {any} */
  getState() {
    return this.state;
  }

  canUndo() {
    return this.undoStack.length > 0;
  }

  /**
   * Push current configuration snapshot to undo stack before mutating.
   */
  pushUndo() {
    this.undoStack.push(deepClone(this.state));
    if (this.undoStack.length > MAX_UNDO) {
      this.undoStack.shift();
    }
  }

  /**
   * Apply a mutation to state, optionally recording an undo snapshot.
   * @param {(draft: object) => void} mutator
   * @param {object} [options]
   * @param {string} [options.status]
   * @param {string[]} [options.dirty] - Affected geometry components ('fuselage'|'wing'|'wingFairing'|'horizontalTail'|'verticalTail'|'cockpit'|'inlet'|'performance'|'ui'|'all')
   * @param {boolean} [options.recordUndo=true]
   */
  update(mutator, options = {}) {
    const { status, dirty = ['all'], recordUndo = true } = options;
    if (recordUndo) {
      this.pushUndo();
    }
    mutator(this.state);
    if (status) {
      this.statusMessage = status;
    }
    this.emit({ dirty, status: this.statusMessage });
  }

  undo() {
    if (this.undoStack.length === 0) return false;
    this.state = this.undoStack.pop();
    this.statusMessage = 'Undo last edit';
    this.emit({ dirty: ['all'], status: this.statusMessage });
    return true;
  }

  reset() {
    this.pushUndo();
    const activePreset = this.state?.ui?.presetId || 'baseline';
    this.state = activePreset === 'baseline' ? createDefaultConfig() : deepClone(this.defaultPresetConfig || createDefaultConfig());
    this.statusMessage = 'Configuration reset to model default';
    this.emit({ dirty: ['all'], status: this.statusMessage });
  }

  loadPreset(config, name) {
    this.pushUndo();
    this.defaultPresetConfig = deepClone(config);
    this.state = deepClone(config);
    this.statusMessage = `Loaded model: ${name}`;
    this.emit({ dirty: ['all'], status: this.statusMessage });
  }

  loadConfig(config) {
    this.pushUndo();
    const fresh = createDefaultConfig();
    this.state = mergeDefaults(fresh, config);
    this.statusMessage = 'Configuration loaded';
    this.emit({ dirty: ['all'], status: this.statusMessage });
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(meta) {
    for (const fn of this.listeners) {
      fn(this.state, meta);
    }
  }
}

function mergeDefaults(base, incoming) {
  if (!incoming || typeof incoming !== 'object') return base;
  const out = Array.isArray(base) ? [...base] : { ...base };
  for (const key of Object.keys(incoming)) {
    if (key in base && base[key] && typeof base[key] === 'object' && !Array.isArray(base[key])) {
      out[key] = mergeDefaults(base[key], incoming[key]);
    } else {
      out[key] = deepClone(incoming[key]);
    }
  }
  return out;
}
