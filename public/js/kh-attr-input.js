// --- Attribute value input/display by dataType (node attributes) ---
// Boolean values follow the engine convention '1'/'0'; legacy 'true'/'false' are read as well.
const KH_ATTR_INT_TYPES = ['integer', 'int'];
const KH_ATTR_DECIMAL_TYPES = ['number', 'float', 'decimal', 'double'];

function khAttrIsTrue(value) {
  return value === '1' || String(value ?? '').toLowerCase() === 'true';
}

function khAttrOptions(attributeType) {
  try {
    const opts = JSON.parse(attributeType?.options ?? '[]');
    return Array.isArray(opts) ? opts : [];
  } catch {
    return [];
  }
}

// attributeType: { dataType, options }. opts: value, disabled, onChange(value), placeholder, inline (compact style),
// pickerOpts (extra khNodePicker options for auen_node). Returns { getValue, setValue, setDisabled }.
function khAttrInput(container, attributeType, opts = {}) {
  const { value = '', disabled = false, onChange = null, placeholder = 'valore', inline = false, pickerOpts = {} } = opts;
  const dataType = attributeType?.dataType ?? 'string';
  const cls = inline ? 'attr-inline-input' : '';
  const fire = () => { if (onChange) onChange(api.getValue()); };
  let api;

  if (dataType === 'auen_node') {
    container.innerHTML = '<div class="attr-node-picker"></div>';
    const picker = khNodePicker(container.firstElementChild, {
      compact: true, ...pickerOpts, value: value || null, disabled, onChange: fire,
    });
    api = {
      getValue: () => picker.getValue(),
      setValue: v => picker.setValue(v || null),
      setDisabled: d => picker.setDisabled(d),
    };
    return api;
  }

  if (dataType === 'boolean') {
    container.innerHTML = `
      <label class="kh-attr-switch">
        <input type="checkbox" />
        <span class="kh-attr-switch-track"></span>
        <span class="kh-attr-switch-text"></span>
      </label>`;
    const chk = container.querySelector('input');
    const text = container.querySelector('.kh-attr-switch-text');
    const sync = () => { text.textContent = chk.checked ? 'Sì' : 'No'; };
    chk.addEventListener('change', () => { sync(); fire(); });
    api = {
      getValue: () => (chk.checked ? '1' : '0'),
      setValue(v) { chk.checked = khAttrIsTrue(v); sync(); },
      setDisabled(d) { chk.disabled = !!d; },
    };
  } else if (dataType === 'select') {
    const optsHtml = khAttrOptions(attributeType)
      .map(o => `<option value="${esc(o.value)}">${esc(o.label ?? o.value)}</option>`).join('');
    container.innerHTML = `<select class="${cls}"><option value="">— seleziona —</option>${optsHtml}</select>`;
    const sel = container.querySelector('select');
    sel.addEventListener('change', fire);
    api = {
      getValue: () => sel.value,
      setValue(v) { sel.value = v ?? ''; },
      setDisabled(d) { sel.disabled = !!d; },
    };
  } else {
    let html;
    if (KH_ATTR_INT_TYPES.includes(dataType)) {
      html = `<input type="number" step="1" class="${cls}" placeholder="0" />`;
    } else if (KH_ATTR_DECIMAL_TYPES.includes(dataType)) {
      html = `<input type="number" step="any" class="${cls}" placeholder="0" />`;
    } else if (dataType === 'json') {
      html = `<textarea rows="3" class="${cls}" placeholder="${esc(placeholder)}"></textarea>`;
    } else {
      html = `<input type="text" class="${cls}" placeholder="${esc(placeholder)}" />`;
    }
    container.innerHTML = html;
    const el = container.firstElementChild;
    el.addEventListener('input', fire);
    api = {
      getValue: () => el.value,
      setValue(v) { el.value = v ?? ''; },
      setDisabled(d) { el.disabled = !!d; },
    };
  }

  api.setValue(value);
  api.setDisabled(disabled);
  return api;
}

// Readable HTML for a stored attribute value (already escaped).
function khAttrDisplay(attributeType, value) {
  const dataType = attributeType?.dataType;
  if (dataType === 'boolean') {
    return khAttrIsTrue(value)
      ? '<span class="kh-attr-bool kh-attr-bool-on" title="ON">&#x2713; Sì</span>'
      : '<span class="kh-attr-bool kh-attr-bool-off" title="OFF">&#x2717; No</span>';
  }
  if (dataType === 'auen_node') {
    const node = auenNodes.find(n => n.id === Number(value));
    if (!node) return `<code>#${esc(value)}</code>`;
    return `<span title="${esc(node.description ?? '')}"><code>${esc(node.code ?? '')}</code> <span class="muted-text">#${esc(node.id)}</span></span>`;
  }
  if (dataType === 'select') {
    const opt = khAttrOptions(attributeType).find(o => String(o.value) === String(value));
    return opt
      ? `<span title="${esc(value)}">${esc(opt.label ?? opt.value)}</span>`
      : `<code>${esc(value)}</code>`;
  }
  return `<code>${esc(value)}</code>`;
}
