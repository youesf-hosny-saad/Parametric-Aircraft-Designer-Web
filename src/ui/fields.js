/**
 * Reusable compact desktop-style form controls (numeric stepper, select, checkbox, color button).
 */

/**
 * Compute readable text color (#111 or #fff) for a hex background color.
 */
function contrastText(hex) {
  const c = String(hex || '#9a9a9a').replace('#', '');
  const r = parseInt(c.slice(0, 2), 16) || 150;
  const g = parseInt(c.slice(2, 4), 16) || 150;
  const b = parseInt(c.slice(4, 6), 16) || 150;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.55 ? '#111111' : '#ffffff';
}

export function createGroupBox(title) {
  const box = document.createElement('div');
  box.className = 'group-box';
  const h = document.createElement('div');
  h.className = 'group-box-title';
  h.textContent = title;
  box.appendChild(h);
  return box;
}

export function createCheckbox({ label, checked, onChange }) {
  const lbl = document.createElement('label');
  lbl.className = 'checkbox-row';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = Boolean(checked);
  input.addEventListener('change', () => onChange(input.checked));
  const span = document.createElement('span');
  span.textContent = label;
  lbl.append(input, span);
  return lbl;
}

export function createSelect({ label, options, value, onChange, wideLabel = false, shortLabel = false }) {
  const row = document.createElement('div');
  row.className = 'field-row';

  if (label) {
    const lbl = document.createElement('label');
    lbl.className = `field-label${wideLabel ? ' wide' : shortLabel ? ' short' : ''}`;
    lbl.textContent = label;
    row.appendChild(lbl);
  }

  const sel = document.createElement('select');
  sel.setAttribute('aria-label', label || 'Select');
  for (const opt of options) {
    const o = document.createElement('option');
    if (typeof opt === 'object') {
      o.value = String(opt.value);
      o.textContent = opt.label;
    } else {
      o.value = String(opt);
      o.textContent = String(opt);
    }
    if (String(o.value) === String(value)) o.selected = true;
    sel.appendChild(o);
  }
  sel.addEventListener('change', () => onChange(sel.value));
  row.appendChild(sel);
  return row;
}

export function createTextField({ label, value, wideLabel = false, onChange }) {
  const row = document.createElement('div');
  row.className = 'field-row';
  const lbl = document.createElement('label');
  lbl.className = `field-label${wideLabel ? ' wide' : ''}`;
  lbl.textContent = label;

  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'stepper-input';
  input.value = String(value ?? '');
  input.setAttribute('aria-label', label);

  const commit = () => {
    const val = input.value.trim();
    if (val !== String(value ?? '')) {
      onChange(val);
    }
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commit();
      input.blur();
    }
  });
  input.addEventListener('blur', commit);

  row.append(lbl, input);
  return row;
}

export function createNumberStepper({
  label,
  value,
  step = 0.1,
  min = -Infinity,
  max = Infinity,
  decimals = 3,
  wideLabel = false,
  narrow = false,
  minusText = '-',
  plusText = '+',
  onChange,
}) {
  const row = document.createElement('div');
  row.className = 'field-row';

  const lbl = document.createElement('label');
  lbl.className = `field-label${wideLabel ? ' wide' : ''}`;
  lbl.textContent = label;

  const wrap = document.createElement('div');
  wrap.className = 'stepper-wrap';

  const input = document.createElement('input');
  input.type = 'text';
  input.className = `stepper-input${narrow ? ' narrow' : ''}`;
  input.setAttribute('aria-label', label);
  const fmt = (v) => {
    if (!Number.isFinite(v)) return '';
    return Number(v.toFixed(decimals)).toString();
  };
  input.value = fmt(value);

  const applyVal = (raw, source) => {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
      input.value = fmt(value);
      return;
    }
    const clamped = Math.max(min, Math.min(max, parsed));
    input.value = fmt(clamped);
    onChange(clamped, source);
  };

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      applyVal(input.value, 'input');
      input.blur();
    }
  });
  input.addEventListener('blur', () => {
    if (input.value !== fmt(value)) {
      applyVal(input.value, 'input');
    }
  });

  const btnMinus = document.createElement('button');
  btnMinus.type = 'button';
  btnMinus.className = 'step-btn';
  btnMinus.textContent = minusText;
  btnMinus.setAttribute('aria-label', `${label} decrease`);
  btnMinus.addEventListener('click', () => {
    const cur = Number(input.value);
    const base = Number.isFinite(cur) ? cur : value || 0;
    applyVal(base - step, 'minus');
  });

  const btnPlus = document.createElement('button');
  btnPlus.type = 'button';
  btnPlus.className = 'step-btn';
  btnPlus.textContent = plusText;
  btnPlus.setAttribute('aria-label', `${label} increase`);
  btnPlus.addEventListener('click', () => {
    const cur = Number(input.value);
    const base = Number.isFinite(cur) ? cur : value || 0;
    applyVal(base + step, 'plus');
  });

  wrap.append(input, btnMinus, btnPlus);
  row.append(lbl, wrap);
  return row;
}

export function createColorButton({ label = 'COLOR', color, onChange }) {
  const wrap = document.createElement('span');
  wrap.className = 'color-btn-wrap';

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'color-btn';
  btn.textContent = label;
  btn.style.background = color || '#9a9a9a';
  btn.style.color = contrastText(color);

  const picker = document.createElement('input');
  picker.type = 'color';
  picker.className = 'color-native-input';
  picker.value = color || '#9a9a9a';
  picker.setAttribute('aria-label', `${label} color picker`);
  picker.addEventListener('input', () => {
    btn.style.background = picker.value;
    btn.style.color = contrastText(picker.value);
    onChange(picker.value);
  });

  wrap.append(btn, picker);
  return wrap;
}
