// --- Node Types ---
async function _fetchNodeTypeEditFlag() {
  try {
    const res = await fetch('/api/cfg/configurations/autoengine.allow_node_type_edit');
    if (res.ok) {
      const cfg = await res.json();
      nodeTypeEditAllowed = cfg.valBool !== false; // default true if config exists but not explicitly false
    } else {
      nodeTypeEditAllowed = true; // config not found → allow by default
    }
  } catch {
    nodeTypeEditAllowed = true;
  }
}

async function fetchNodeTypes() {
  setTableLoading('node-type-table');
  try {
    const [, data] = await Promise.all([
      _fetchNodeTypeEditFlag(),
      fetch('/api/auen/node-types').then(r => r.json()),
    ]);
    auenNodeTypes = data;
  } catch {
    showToast('Errore caricamento node types', true);
    auenNodeTypes = [];
  }
  renderNodeTypes();
}

function renderNodeTypes() {
  const tbody = document.querySelector('#node-type-table tbody');
  if (!tbody) return;
  if (auenNodeTypes.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" class="empty-cell">Nessun node type</td></tr>';
    return;
  }
  tbody.innerHTML = auenNodeTypes.map(nt => `
    <tr>
      <td>${esc(nt.id)}</td>
      <td>${esc(nt.name)}</td>
      <td>${esc(nt.iconSlug ?? '—')}</td>
      <td>${categoryBadge(nt.category)}</td>
      <td>${esc(nt.valueType ?? 'boolean')}</td>
      <td class="actions">
        ${nodeTypeEditAllowed ? `
        <button title="Modifica" onclick="openNodeTypeModal(${nt.id})">&#x270F;&#xFE0F;</button>
        <button title="Elimina" onclick="deleteNodeType(${nt.id})">&#x1F5D1;&#xFE0F;</button>` : ''}
      </td>
    </tr>`).join('');
}

async function onNodeTypeCategoryChange() {
  const category = document.getElementById('nt-category-select').value;
  const row = document.getElementById('nt-value-type-row');
  const select = document.getElementById('nt-value-type-select');
  if (!category) {
    row.classList.remove('hidden');
    return;
  }
  try {
    const res = await fetch(`/api/auen/node-types/allowed-value-types/${category}`);
    const allowed = await res.json();
    if (!Array.isArray(allowed) || allowed.length === 0) {
      row.classList.add('hidden');
      select.value = 'boolean';
      return;
    }
    const current = select.value;
    const allOptions = ['boolean', 'number', 'string'];
    select.innerHTML = allOptions
      .filter(v => allowed.includes(v))
      .map(v => `<option value="${v}">${v}</option>`)
      .join('');
    select.value = allowed.includes(current) ? current : allowed[0];
    row.classList.remove('hidden');
  } catch {
    row.classList.remove('hidden');
  }
}

async function openNodeTypeModal(id = null) {
  const nt = id != null ? auenNodeTypes.find(x => x.id === id) : null;
  const form = document.getElementById('node-type-form');
  form.reset();
  form.recordId.value = nt?.id ?? '';
  form.name.value = nt?.name ?? '';
  form.iconSlug.value = nt?.iconSlug ?? '';
  form.category.value = nt?.category ?? '';
  await onNodeTypeCategoryChange();
  form.valueType.value = nt?.valueType ?? 'boolean';
  document.querySelector('#node-type-modal .modal-title').textContent =
    nt ? 'Modifica Node Type' : 'Nuovo Node Type';

  const attrsSection = document.getElementById('node-type-attrs-section');
  if (id != null) {
    attrsSection.classList.remove('hidden');
    ntCurrentAttrs = [];
    _populateNtAttrTypeSelect();
    document.getElementById('nt-attr-type-select').value = '';
    document.getElementById('nt-attr-is-required').checked = false;
    await _loadNodeTypeAttrs(id);
  } else {
    attrsSection.classList.add('hidden');
    document.getElementById('node-type-attrs-list').innerHTML = '';
  }

  document.getElementById('node-type-modal').classList.add('show');
}

// --- Attribute hierarchy helpers (one level: parent → children) ---
function orderAttrsByHierarchy(items, idOf, parentOf) {
  const ids = new Set(items.map(idOf));
  const out = [];
  items.filter(x => parentOf(x) == null || !ids.has(parentOf(x))).forEach(root => {
    out.push({ item: root, isChild: parentOf(root) != null });
    items.filter(c => parentOf(c) != null && parentOf(c) === idOf(root))
      .forEach(c => out.push({ item: c, isChild: true }));
  });
  return out;
}

function attrTypeOptionHtml(at, isChild) {
  const prefix = isChild ? '&nbsp;&nbsp;└ ' : '';
  return `<option value="${at.id}">${prefix}${esc(at.code)} (${esc(at.dataType)})</option>`;
}

async function apiErrorMessage(res, fallback) {
  const body = await res.json().catch(() => null);
  const msg = body?.message;
  if (Array.isArray(msg)) return msg.join('; ');
  return msg || fallback;
}

let ntCurrentAttrs = [];

function _populateNtAttrTypeSelect() {
  const select = document.getElementById('nt-attr-type-select');
  const associatedIds = new Set(ntCurrentAttrs.map(a => a.attributeId));
  const available = auenAttributeTypes.filter(at => at.parentId == null || associatedIds.has(at.parentId));
  select.innerHTML = '<option value="">— seleziona attributo —</option>' +
    orderAttrsByHierarchy(available, at => at.id, at => at.parentId ?? null)
      .map(({ item, isChild }) => attrTypeOptionHtml(item, isChild))
      .join('');
}

async function _loadNodeTypeAttrs(nodeTypeId) {
  try {
    const res = await fetch(`/api/auen/node-types/${nodeTypeId}/attributes`);
    const attrs = await res.json();
    ntCurrentAttrs = attrs;
    renderNodeTypeAttributesList(nodeTypeId, attrs);
    _populateNtAttrTypeSelect();
  } catch {
    showToast('Errore caricamento attributi del tipo', true);
  }
}

function renderNodeTypeAttributesList(nodeTypeId, attrs) {
  const container = document.getElementById('node-type-attrs-list');
  if (!container) return;
  if (attrs.length === 0) {
    container.innerHTML = '<p class="muted-text attr-empty">Nessun attributo associato</p>';
    return;
  }
  const ordered = orderAttrsByHierarchy(attrs, a => a.attributeId, a => a.attribute?.parentId ?? null);
  container.innerHTML = `
    <table class="attr-table">
      <thead><tr><th>Attributo</th><th>Data Type</th><th>Obbligatorio</th><th></th></tr></thead>
      <tbody>
        ${ordered.map(({ item: a, isChild }) => `
        <tr>
          <td${isChild ? ' class="attr-child-label"' : ''}>${esc(a.attribute?.code ?? `#${a.attributeId}`)}</td>
          <td>${esc(a.attribute?.dataType ?? '')}</td>
          <td style="text-align:center">
            <input type="checkbox" ${a.isRequired ? 'checked' : ''}
              onchange="toggleNodeTypeAttributeRequired(${nodeTypeId}, ${a.attributeId}, this.checked)" />
          </td>
          <td class="actions">
            <button type="button" title="Rimuovi"
              onclick="removeNodeTypeAttribute(${nodeTypeId}, ${a.attributeId})">&#x1F5D1;&#xFE0F;</button>
          </td>
        </tr>`).join('')}
      </tbody>
    </table>`;
}

async function addNodeTypeAttribute() {
  const nodeTypeId = document.getElementById('node-type-form').recordId.value;
  const attributeId = document.getElementById('nt-attr-type-select').value;
  const isRequired = document.getElementById('nt-attr-is-required').checked;
  if (!attributeId) { showToast('Seleziona un attributo', true); return; }
  try {
    const res = await fetch(`/api/auen/node-types/${nodeTypeId}/attributes/${attributeId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isRequired }),
    });
    if (res.ok) {
      document.getElementById('nt-attr-type-select').value = '';
      document.getElementById('nt-attr-is-required').checked = false;
      await _loadNodeTypeAttrs(Number(nodeTypeId));
    } else {
      showToast(await apiErrorMessage(res, 'Errore aggiunta attributo'), true);
    }
  } catch {
    showToast('Errore di rete', true);
  }
}

async function removeNodeTypeAttribute(nodeTypeId, attributeId) {
  const children = ntCurrentAttrs.filter(a => a.attribute?.parentId === attributeId);
  const msg = '<p>Rimuovere questo attributo dal tipo?</p>' + (children.length > 0
    ? `<p>Verranno rimossi anche gli attributi figli associati: ${esc(children.map(a => a.attribute?.code ?? `#${a.attributeId}`).join(', '))}</p>`
    : '');
  if (!await khConfirm(msg, { title: 'Rimuovi attributo', okLabel: 'Elimina', cancelLabel: 'Annulla', danger: true, html: true })) return;
  try {
    const res = await fetch(`/api/auen/node-types/${nodeTypeId}/attributes/${attributeId}`, { method: 'DELETE' });
    showToast(res.ok ? 'Attributo rimosso' : await apiErrorMessage(res, 'Errore rimozione'), !res.ok);
    if (res.ok) await _loadNodeTypeAttrs(nodeTypeId);
  } catch {
    showToast('Errore di rete', true);
  }
}

async function toggleNodeTypeAttributeRequired(nodeTypeId, attributeId, isRequired) {
  try {
    const res = await fetch(`/api/auen/node-types/${nodeTypeId}/attributes/${attributeId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isRequired }),
    });
    if (!res.ok) showToast(await apiErrorMessage(res, 'Errore aggiornamento'), true);
  } catch {
    showToast('Errore di rete', true);
  }
}

async function handleNodeTypeSubmit(e) {
  e.preventDefault();
  const form = e.target;
  const id = form.recordId.value;
  const dto = {
    name: form.name.value,
    iconSlug: form.iconSlug.value || undefined,
    category: form.category.value,
    valueType: form.valueType.value,
  };
  try {
    const res = await fetch(id ? `/api/auen/node-types/${id}` : '/api/auen/node-types', {
      method: id ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(dto),
    });
    if (res.ok) {
      showToast(id ? 'Node type aggiornato' : 'Node type creato');
      closeModal('node-type-modal');
      await fetchNodeTypes();
    } else {
      showToast('Errore durante il salvataggio', true);
    }
  } catch {
    showToast('Errore di rete', true);
  }
}

async function deleteNodeType(id) {
  if (!await khConfirm('Eliminare questo node type?', { title: 'Elimina node type', okLabel: 'Elimina', cancelLabel: 'Annulla', danger: true })) return;
  try {
    const res = await fetch(`/api/auen/node-types/${id}`, { method: 'DELETE' });
    showToast(res.ok ? 'Node type eliminato' : 'Errore eliminazione', !res.ok);
    if (res.ok) fetchNodeTypes();
  } catch {
    showToast('Errore di rete', true);
  }
}

// --- Attribute Types ---
async function fetchAttributeTypes() {
  setTableLoading('attribute-type-table');
  try {
    const res = await fetch('/api/auen/attribute-types');
    auenAttributeTypes = await res.json();
  } catch {
    showToast('Errore caricamento attribute types', true);
    auenAttributeTypes = [];
  }
  renderAttributeTypes();
}

function renderAttributeTypes() {
  const tbody = document.querySelector('#attribute-type-table tbody');
  if (!tbody) return;
  if (auenAttributeTypes.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" class="empty-cell">Nessun attribute type</td></tr>';
    return;
  }
  const ordered = orderAttrsByHierarchy(auenAttributeTypes, at => at.id, at => at.parentId ?? null);
  tbody.innerHTML = ordered.map(({ item: at, isChild }) => `
    <tr>
      <td>${esc(at.id)}</td>
      <td${isChild ? ' class="attr-child-label"' : ''}><code>${esc(at.code)}</code></td>
      <td>${at.parentCode ? `<code>${esc(at.parentCode)}</code>` : '—'}</td>
      <td>${esc(at.description ?? '—')}</td>
      <td>${esc(at.dataType)}</td>
      <td class="actions">
        <button title="Modifica" onclick="openAttributeTypeModal(${at.id})">&#x270F;&#xFE0F;</button>
        <button title="Elimina" onclick="deleteAttributeType(${at.id})">&#x1F5D1;&#xFE0F;</button>
      </td>
    </tr>`).join('');
}

function onAttrTypeDataTypeChange(sel) {
  const isSelect = sel.value === 'select';
  document.getElementById('at-options-row').classList.toggle('hidden', !isSelect);
}

function openAttributeTypeModal(id = null) {
  const at = id != null ? auenAttributeTypes.find(x => x.id === id) : null;
  const form = document.getElementById('attribute-type-form');
  form.reset();
  form.recordId.value = at?.id ?? '';
  form.code.value = at?.code ?? '';
  form.description.value = at?.description ?? '';
  form.dataType.value = at?.dataType ?? '';
  if (at?.options) form.elements['options'].value = at.options;
  onAttrTypeDataTypeChange(form.dataType);
  const parentSel = document.getElementById('at-parent-select');
  const hasChildren = at != null && auenAttributeTypes.some(x => x.parentId === at.id);
  parentSel.innerHTML = '<option value="">— nessuno —</option>' +
    auenAttributeTypes
      .filter(x => x.parentId == null && x.id !== at?.id)
      .map(x => `<option value="${x.id}">${esc(x.code)}</option>`)
      .join('');
  parentSel.value = at?.parentId != null ? String(at.parentId) : '';
  parentSel.disabled = hasChildren;
  document.getElementById('at-parent-note').classList.toggle('hidden', !hasChildren);
  document.querySelector('#attribute-type-modal .modal-title').textContent =
    at ? 'Modifica Attribute Type' : 'Nuovo Attribute Type';
  document.getElementById('attribute-type-modal').classList.add('show');
}

async function handleAttributeTypeSubmit(e) {
  e.preventDefault();
  const form = e.target;
  const id = form.recordId.value;
  const dto = {
    code: form.code.value,
    description: form.description.value || undefined,
    dataType: form.dataType.value,
    options: form.dataType.value === 'select' ? (form.elements['options']?.value || undefined) : undefined,
  };
  const parentSel = document.getElementById('at-parent-select');
  if (!parentSel.disabled) dto.parentId = parentSel.value ? Number(parentSel.value) : null;
  try {
    const res = await fetch(id ? `/api/auen/attribute-types/${id}` : '/api/auen/attribute-types', {
      method: id ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(dto),
    });
    if (res.ok) {
      showToast(id ? 'Attribute type aggiornato' : 'Attribute type creato');
      closeModal('attribute-type-modal');
      await fetchAttributeTypes();
    } else {
      showToast(await apiErrorMessage(res, 'Errore durante il salvataggio'), true);
    }
  } catch {
    showToast('Errore di rete', true);
  }
}

async function deleteAttributeType(id) {
  if (!await khConfirm('Eliminare questo attribute type?', { title: 'Elimina attribute type', okLabel: 'Elimina', cancelLabel: 'Annulla', danger: true })) return;
  try {
    const res = await fetch(`/api/auen/attribute-types/${id}`, { method: 'DELETE' });
    showToast(res.ok ? 'Attribute type eliminato' : await apiErrorMessage(res, 'Errore eliminazione'), !res.ok);
    if (res.ok) fetchAttributeTypes();
  } catch {
    showToast('Errore di rete', true);
  }
}
