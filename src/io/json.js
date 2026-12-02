/**
 * JSON configuration save/load helpers.
 */

/**
 * Trigger browser download of the full aircraft configuration as JSON.
 * @param {object} state
 * @param {string} [filename='aircraft_config.json']
 */
export function saveConfigJson(state, filename = 'aircraft_config.json') {
  const payload = JSON.stringify(state, null, 2);
  const blob = new Blob([payload], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Parse and validate an uploaded configuration JSON string.
 * @param {string} jsonText
 * @returns {object}
 */
export function parseConfigJson(jsonText) {
  const parsed = JSON.parse(jsonText);
  if (!parsed || typeof parsed !== 'object' || !parsed.fuselage || !parsed.wing) {
    throw new Error('Invalid aircraft configuration JSON');
  }
  return parsed;
}
