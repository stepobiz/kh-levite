// --- Nodes ---
async function fetchAuenNodes() {
  const reloadBtn = document.getElementById('node-reload-btn');
  if (reloadBtn) { reloadBtn.disabled = true; reloadBtn.textContent = '↻ …'; }
  setTableLoading('auen-node-table');
  try {
    const res = await fetch('/api/auen/nodes');
    auenNodes = await res.json();
  } catch {
    showToast('Errore caricamento nodi', true);
    auenNodes = [];
  }
  renderAuenNodes();
  if (reloadBtn) { reloadBtn.disabled = false; reloadBtn.textContent = '↻ Aggiorna'; }
}

function buildNodeTree(nodes) {
  const nodeIds = new Set(nodes.map(n => n.id));
  const byParent = {};
  nodes.forEach(n => {
    const pid = (!n.parentId || !nodeIds.has(n.parentId)) ? 'root' : n.parentId;
    if (!byParent[pid]) byParent[pid] = [];
    byParent[pid].push(n);
  });
  const rows = [];
  function walk(parentId, depth) {
    (byParent[parentId] || []).sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.id - b.id).forEach(n => {
      rows.push({ node: n, depth });
      if (!collapsedNodes.has(n.id)) walk(n.id, depth + 1);
    });
  }
  walk('root', 0);
  return rows;
}

function toggleNodeCollapse(nodeId) {
  collapsedNodesTouched = true;
  if (collapsedNodes.has(nodeId)) collapsedNodes.delete(nodeId);
  else collapsedNodes.add(nodeId);
  renderAuenNodes();
}

function expandAllNodes() {
  collapsedNodesTouched = true;
  collapsedNodes.clear();
  renderAuenNodes();
}

function collapseAllNodes() {
  collapsedNodesTouched = true;
  auenNodes.forEach(n => {
    if (auenNodes.some(c => c.parentId === n.id)) collapsedNodes.add(n.id);
  });
  renderAuenNodes();
}

async function refreshSingleNode(nodeId) {
  try {
    const res = await fetch(`/api/auen/nodes/${nodeId}`);
    if (!res.ok) return;
    const updated = await res.json();
    const idx = auenNodes.findIndex(n => n.id === nodeId);
    if (idx !== -1) auenNodes[idx] = updated;
    renderAuenNodes();
  } catch {
    showToast('Errore aggiornamento nodo', true);
  }
}

function renderAuenNodes() {
  const tbody = document.querySelector('#auen-node-table tbody');
  if (!tbody) return;

  // Se c'è filtro tag: tengo solo i nodi root che matchano + tutti i loro discendenti
  let visibleIds = null;
  if (nodeFilterTagId) {
    visibleIds = new Set();
    const matchingParents = auenNodes.filter(n =>
      (n.tags || []).some(t => String(t.tagId) === nodeFilterTagId) && !n.parentId
    );
    function collectDescendants(nodeId) {
      visibleIds.add(nodeId);
      auenNodes.filter(c => c.parentId === nodeId).forEach(c => collectDescendants(c.id));
    }
    matchingParents.forEach(p => collectDescendants(p.id));
  }

  const filtered = visibleIds ? auenNodes.filter(n => visibleIds.has(n.id)) : auenNodes;

  if (filtered.length === 0) {
    tbody.innerHTML = '<tr><td colspan="8" class="empty-cell">Nessun nodo</td></tr>';
    return;
  }
  const rows = buildNodeTree(filtered);
  tbody.innerHTML = rows.map(({ node: n, depth }) => {
    const indent = depth * 20;
    const prefix = depth > 0 ? '└ ' : '';
    const inTransition = n.desiredValue !== n.actualValue;
    const trClass = inTransition ? ' class="node-transitioning"' : '';
    const vt = _getEffectiveVt(n);
    const desiredCell = `<span class="mono-val">${formatNodeValue(n.desiredValue, vt)}</span>`
      + (n.desiredValueUpdatedAt ? `<br><span class="muted-text">${fmtNodeTs(n.desiredValueUpdatedAt)}</span>` : '');
    const actualCell = `<span class="mono-val${inTransition ? ' val-pending' : ''}">${formatNodeValue(n.actualValue, vt)}</span>`
      + (n.actualValueUpdatedAt ? `<br><span class="muted-text">${fmtNodeTs(n.actualValueUpdatedAt)}</span>` : '');
    const proxyLabel = _proxySourceLabel(n);
    const codeDisplay = proxyLabel && n.code
      ? `${esc(n.code)}<br><span class="muted-text" style="font-size:11px">⤷ ${esc(proxyLabel)}</span>`
      : proxyLabel
        ? `clone of: ${esc(proxyLabel)}`
        : esc(n.code ?? `#${n.id}`);
    const tagBadges = (n.tags || []).map(t =>
      `<span class="badge" style="background:#e0f2fe;color:#0369a1;margin-left:4px">${esc(t.tag?.name ?? t.tagId)}</span>`
    ).join('');
    const hasChildren = auenNodes.some(c => c.parentId === n.id);
    const collapseBtn = hasChildren
      ? `<button class="btn-collapse-node" onclick="toggleNodeCollapse(${n.id})" title="${collapsedNodes.has(n.id) ? 'Espandi' : 'Comprimi'}">${collapsedNodes.has(n.id) ? '+' : '−'}</button>`
      : '<span style="display:inline-block;width:20px"></span>';
    return `<tr${trClass}>
      <td><span style="padding-left:${indent}px">${collapseBtn}${esc(prefix)}${codeDisplay}</span>${tagBadges}</td>
      <td>${esc(n.description ?? '—')}</td>
      <td>${esc(n.type?.name ?? '—')}</td>
      <td>${n.type ? categoryBadge(n.type.category) : ''}</td>
      <td>${desiredCell}</td>
      <td>${actualCell}</td>
      <td class="actions">
        <button title="Aggiorna" onclick="refreshSingleNode(${n.id})">&#x21BB;</button>
        <button title="Aggiungi figlio" onclick="openChildNodeModal(${n.id})">&#x2795;</button>
        <button title="Clona sottoalbero" onclick="cloneAuenNode(${n.id})">&#x2398;</button>
        <button title="Modifica" onclick="openNodeModal(${n.id})">&#x270F;&#xFE0F;</button>
        <button title="Elimina" onclick="deleteNode(${n.id})">&#x1F5D1;&#xFE0F;</button>
        ${n.type?.category === 'node_manual_target' ? `<button title="Imposta valore" onclick="openSetValueModal(${n.id})">&#x26A1;</button>` : ''}
      </td>
    </tr>`;
  }).join('');
}

// Where the user is in the UI: the root shown in Topologia, or the only root left by the tag filter in Nodi,
// plus the branches open there. Used to open the node picker on the same place.
function _nodePickerUiContext() {
  const parentIds = new Set(auenNodes.map(n => n.parentId).filter(id => id != null));
  const expandedIds = [];
  function collectOpen(rootIds, collapsed) {
    const stack = [...rootIds];
    const seen = new Set();
    while (stack.length) {
      const id = stack.pop();
      if (seen.has(id)) continue;
      seen.add(id);
      if (!parentIds.has(id) || collapsed.has(id)) continue;
      expandedIds.push(id);
      auenNodes.forEach(c => { if (c.parentId === id) stack.push(c.id); });
    }
  }
  if (document.getElementById('topology')?.classList.contains('active')) {
    const rootId = Number(document.getElementById('topology-root-select')?.value) || null;
    if (rootId && auenNodes.some(n => n.id === rootId)) collectOpen([rootId], collapsedTopoNodes);
    return { preselect: rootId, expandedIds };
  }
  if (document.getElementById('auen-nodes')?.classList.contains('active')) {
    const roots = auenNodes.filter(n => !n.parentId
      && (!nodeFilterTagId || (n.tags || []).some(t => String(t.tagId) === nodeFilterTagId)));
    if (collapsedNodesTouched) collectOpen(roots.map(n => n.id), collapsedNodes);
    return { preselect: roots.length === 1 ? roots[0].id : null, expandedIds };
  }
  return { preselect: null, expandedIds };
}

let nodeParentPicker = null;
let nodeIsLogicalTouched = false;
let attrNodePicker = null;

let nodeModalMode = 'edit';
let nodeActiveTab = 'main';
let nodeWizardStep = 1;
let nodeCreateAttrsTypeId = null;
let nodeCreateNeedsAttrs = null;
let _nodeCreateAttrsReq = 0;

async function openNodeModal(id = null) {
  const node = id != null ? auenNodes.find(n => n.id === id) : null;

  const typeSelect = document.getElementById('node-type-select');
  typeSelect.innerHTML = '<option value="">— seleziona —</option>' +
    auenNodeTypes.map(nt =>
      `<option value="${nt.id}">${esc(nt.name)} (${esc(nt.category)})</option>`
    ).join('');

  const form = document.getElementById('node-form');
  form.reset();
  form.recordId.value = node?.id ?? '';
  form.code.value = node?.code ?? '';
  form.description.value = node?.description ?? '';
  form.typeId.value = node?.typeId ?? '';

  const uiCtx = _nodePickerUiContext();
  nodeParentPicker = khNodePicker(document.getElementById('node-parent-picker'), {
    value: node?.parentId ?? null,
    preselect: node ? null : uiCtx.preselect,
    expandedIds: uiCtx.expandedIds,
    excludeIds: node ? khNodeDescendantIds(node.id) : [],
    inputEl: document.getElementById('node-parent-input'),
    allowNone: true,
    title: 'Scegli nodo padre',
  });

  const isLogicalChk = document.getElementById('node-is-logical');
  if (isLogicalChk) isLogicalChk.checked = node?.isLogical ?? false;
  nodeIsLogicalTouched = false;
  _syncIsLogicalRow();

  document.getElementById('node-type-select').disabled = id != null && !nodeTypeEditAllowed;

  document.getElementById('node-modal-title').textContent =
    node ? `Modifica — ${node.code ?? `#${node.id}`}` : 'Nuovo Nodo';

  _resetNodeCreateAttrs();

  if (node) {
    _fillNodeEditTabs(node);
    document.getElementById('attr-type-select').value = '';
    document.getElementById('attr-value-input').value = '';
    document.getElementById('attr-value-input').classList.remove('hidden');
    document.getElementById('attr-select-input').classList.add('hidden');
    document.getElementById('attr-node-picker').classList.add('hidden');
    attrNodePicker = null;
    _setNodeModalMode('edit');
  } else {
    _setNodeModalMode('create');
  }

  document.getElementById('node-modal').classList.add('show');
}

function _fillNodeEditTabs(node) {
  renderNodeAttributesList(node.id, node.attributes || []);
  populateAttrTypeSelect(node.attributes || []);
  renderNodeTagsList(node.id, node.tags || []);
  populateTagNodeSelect(node.id);
  const canLink = node.isLogical === false && NC_LINKABLE_CATEGORIES.includes(node.type?.category);
  document.getElementById('node-tab-btn-component').classList.toggle('hidden', !canLink);
}

function _setNodeModalMode(mode) {
  nodeModalMode = mode;
  const isEdit = mode === 'edit';
  document.getElementById('node-tabs').classList.toggle('hidden', !isEdit);
  document.getElementById('node-wizard-steps').classList.toggle('hidden', mode !== 'create');
  document.getElementById('node-delete-btn').classList.toggle('hidden', !isEdit);
  document.getElementById('node-cancel-btn').textContent = isEdit ? 'Chiudi' : 'Annulla';
  _syncNodeCreateInfo();
  if (isEdit) switchNodeTab('main');
  else _setNodeWizardStep(1);
}

function _showNodePanel(panel) {
  document.querySelectorAll('#node-form .kh-tab-panel').forEach(el =>
    el.classList.toggle('hidden', el.dataset.panel !== panel));
}

function switchNodeTab(tab) {
  nodeActiveTab = tab;
  document.querySelectorAll('#node-tabs .kh-tab').forEach(el =>
    el.classList.toggle('active', el.dataset.tab === tab));
  _showNodePanel(tab);
  const submitBtn = document.getElementById('node-submit-btn');
  submitBtn.textContent = 'Salva';
  submitBtn.classList.toggle('hidden', tab !== 'main');
  document.getElementById('node-wizard-back-btn').classList.add('hidden');
  document.getElementById('node-wizard-next-btn').classList.add('hidden');
  if (tab === 'component') {
    const nodeId = Number(document.getElementById('node-form').recordId.value);
    _loadNodeComponentTab(nodeId);
  }
}

function _setNodeWizardStep(step) {
  nodeWizardStep = step;
  const isClone = nodeModalMode === 'clone';
  const skipAttrs = nodeCreateNeedsAttrs === false;
  document.querySelectorAll('#node-wizard-steps .kh-step').forEach(el => {
    const n = Number(el.dataset.step);
    const skipped = n === 2 && skipAttrs;
    el.classList.toggle('skipped', skipped);
    el.classList.toggle('active', !skipped && n === step);
    el.classList.toggle('done', !skipped && n < step);
  });
  _showNodePanel(step === 1 ? 'main' : 'create-attrs');
  const lastStep = isClone || step === 2 || skipAttrs;
  const submitBtn = document.getElementById('node-submit-btn');
  submitBtn.textContent = isClone ? 'Clona' : 'Crea';
  submitBtn.classList.toggle('hidden', !lastStep);
  document.getElementById('node-wizard-back-btn').classList.toggle('hidden', isClone || step === 1);
  document.getElementById('node-wizard-next-btn').classList.toggle('hidden', lastStep);
}

function _resetNodeCreateAttrs() {
  _nodeCreateAttrsReq++;
  nodeCreateAttrsTypeId = null;
  nodeCreateNeedsAttrs = null;
  document.getElementById('node-create-attrs-list').innerHTML = '';
}

// Returns true when the required attributes of typeId are loaded and nodeCreateNeedsAttrs is up to date.
async function _ensureNodeCreateAttrs(typeId) {
  if (!typeId) { _resetNodeCreateAttrs(); return false; }
  if (typeId === nodeCreateAttrsTypeId) return true;
  const req = ++_nodeCreateAttrsReq;
  const count = await _loadNodeTypeAttrsForCreate(typeId, req);
  if (req !== _nodeCreateAttrsReq || count == null) return false;
  nodeCreateAttrsTypeId = typeId;
  nodeCreateNeedsAttrs = count > 0;
  return true;
}

// Returns 'submit' when step 2 is not needed and the node can be created straight away.
async function nodeWizardNext() {
  const panel = document.querySelector('#node-form .kh-tab-panel[data-panel="main"]');
  const invalid = [...panel.querySelectorAll('input, select')].find(el => !el.checkValidity());
  if (invalid) { invalid.reportValidity(); return null; }
  const typeId = Number(document.getElementById('node-type-select').value);
  if (!(await _ensureNodeCreateAttrs(typeId))) return null;
  if (!nodeCreateNeedsAttrs) { _setNodeWizardStep(1); return 'submit'; }
  _setNodeWizardStep(2);
  return 'step2';
}

function nodeWizardBack() {
  _setNodeWizardStep(1);
}

async function openChildNodeModal(parentId) {
  await openNodeModal(null);
  nodeParentPicker.setValue(parentId);
  nodeParentPicker.setDisabled(true);
  const parent = auenNodes.find(n => n.id === parentId);
  document.getElementById('node-modal-title').textContent =
    `Nuovo figlio di ${parent?.code ?? `#${parentId}`}`;
}

function populateAttrTypeSelect(nodeAttributes) {
  const select = document.getElementById('attr-type-select');
  const setIds = new Set(nodeAttributes.map(a => a.attributeId));
  const available = auenAttributeTypes.filter(at => at.parentId == null || setIds.has(at.parentId));
  select.innerHTML = '<option value="">— seleziona attributo —</option>' +
    orderAttrsByHierarchy(available, at => at.id, at => at.parentId ?? null)
      .map(({ item, isChild }) => attrTypeOptionHtml(item, isChild))
      .join('');
}

function onAttrTypeChange() {
  const attrTypeId = Number(document.getElementById('attr-type-select').value);
  const at = auenAttributeTypes.find(x => x.id === attrTypeId);
  const isNodeType = at?.dataType === 'auen_node';
  const isSelectType = at?.dataType === 'select';
  const input = document.getElementById('attr-value-input');
  const nodePickerEl = document.getElementById('attr-node-picker');
  const attrSelect = document.getElementById('attr-select-input');
  if (isNodeType) {
    input.classList.add('hidden');
    nodePickerEl.classList.remove('hidden');
    if (attrSelect) attrSelect.classList.add('hidden');
    populateAttrNodePicker();
  } else if (isSelectType) {
    input.classList.add('hidden');
    nodePickerEl.classList.add('hidden');
    attrNodePicker = null;
    if (attrSelect) {
      attrSelect.classList.remove('hidden');
      _populateAttrSelectOptions(attrSelect, at.options);
    }
  } else {
    nodePickerEl.classList.add('hidden');
    attrNodePicker = null;
    if (attrSelect) attrSelect.classList.add('hidden');
    input.classList.remove('hidden');
    input.value = '';
  }
}

function _populateAttrSelectOptions(sel, optionsJson) {
  try {
    const opts = JSON.parse(optionsJson ?? '[]');
    sel.innerHTML = opts.map(o => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('');
  } catch { sel.innerHTML = ''; }
}

// Picker options for an auen_node attribute value; currentNodeId (the node being edited) is not selectable.
function _attrNodePickerOpts(currentNodeId, value) {
  return {
    value,
    expandedIds: _nodePickerUiContext().expandedIds,
    excludeIds: currentNodeId ? [currentNodeId] : [],
    compact: true,
  };
}

function populateAttrNodePicker() {
  const currentNodeId = Number(document.getElementById('node-form').recordId.value);
  attrNodePicker = khNodePicker(document.getElementById('attr-node-picker'), _attrNodePickerOpts(currentNodeId, null));
}

function renderNodeAttributesList(nodeId, attributes) {
  const container = document.getElementById('node-attributes-list');
  if (!container) return;
  if (attributes.length === 0) {
    container.innerHTML = '<p class="muted-text attr-empty">Nessun attributo</p>';
    return;
  }
  const ordered = orderAttrsByHierarchy(attributes, a => a.attributeId, a => a.attribute?.parentId ?? null);
  container.innerHTML = `
    <table class="attr-table">
      <thead><tr><th>Attributo</th><th>Valore</th><th></th></tr></thead>
      <tbody>
        ${ordered.map(({ item: a, isChild }) => {
          const displayValue = a.attribute?.dataType === 'auen_node'
            ? esc(auenNodes.find(n => n.id === Number(a.value))?.code ?? a.value)
            : esc(a.value);
          return `
          <tr>
            <td${isChild ? ' class="attr-child-label"' : ''}>${esc(a.attribute?.code ?? `#${a.attributeId}`)}</td>
            <td id="aval-${a.attributeId}"
                data-raw="${esc(a.value)}"
                data-dtype="${esc(a.attribute?.dataType ?? '')}">
              <code>${displayValue}</code>
            </td>
            <td class="actions">
              <button type="button" id="aedit-${a.attributeId}" title="Modifica"
                onclick="editNodeAttr(${nodeId}, ${a.attributeId})">&#x270F;&#xFE0F;</button>
              <button type="button" id="asave-${a.attributeId}" title="Salva" class="hidden"
                onclick="saveNodeAttr(${nodeId}, ${a.attributeId})">&#x1F4BE;</button>
              <button type="button" title="Rimuovi"
                onclick="removeNodeAttribute(${nodeId}, ${a.attributeId})">&#x1F5D1;&#xFE0F;</button>
            </td>
          </tr>`;
        }).join('')}
      </tbody>
    </table>`;
}

function editNodeAttr(nodeId, attrId) {
  const valCell = document.getElementById(`aval-${attrId}`);
  const rawValue = valCell.dataset.raw;
  const dataType = valCell.dataset.dtype;

  if (dataType === 'auen_node') {
    valCell.innerHTML =
      `<input type="hidden" id="aval-input-${attrId}" /><div id="aval-picker-${attrId}"></div>`;
    khNodePicker(document.getElementById(`aval-picker-${attrId}`), {
      ..._attrNodePickerOpts(nodeId, rawValue),
      inputEl: document.getElementById(`aval-input-${attrId}`),
    });
  } else if (dataType === 'select') {
    const at = auenAttributeTypes.find(x => String(x.id) === String(attrId));
    let optsHtml = '';
    try {
      const opts = JSON.parse(at?.options ?? '[]');
      optsHtml = opts.map(o => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('');
    } catch { /* skip */ }
    valCell.innerHTML =
      `<select id="aval-input-${attrId}" class="attr-inline-input">${optsHtml}</select>`;
    document.getElementById(`aval-input-${attrId}`).value = rawValue;
  } else {
    valCell.innerHTML =
      `<input id="aval-input-${attrId}" class="attr-inline-input" value="${esc(rawValue)}" />`;
  }

  document.getElementById(`aedit-${attrId}`).classList.add('hidden');
  document.getElementById(`asave-${attrId}`).classList.remove('hidden');
}

async function saveNodeAttr(nodeId, attrId) {
  const value = document.getElementById(`aval-input-${attrId}`)?.value ?? '';
  if (!value) { showToast('Inserisci un valore', true); return; }
  try {
    const res = await fetch(`/api/auen/nodes/${nodeId}/attributes/${attrId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value }),
    });
    if (res.ok) {
      await refreshNodeAttributes(nodeId);
    } else {
      showToast(await apiErrorMessage(res, 'Errore salvataggio attributo'), true);
    }
  } catch {
    showToast('Errore di rete', true);
  }
}

async function addNodeAttribute() {
  const form = document.getElementById('node-form');
  const nodeId = form.recordId.value;
  const attributeId = document.getElementById('attr-type-select').value;
  const nodePickerEl = document.getElementById('attr-node-picker');
  const attrSelect = document.getElementById('attr-select-input');
  const isNodeType   = !nodePickerEl.classList.contains('hidden');
  const isSelectType = attrSelect && !attrSelect.classList.contains('hidden');
  const value = isNodeType   ? (attrNodePicker?.getValue() ?? '')
              : isSelectType ? attrSelect.value
              : document.getElementById('attr-value-input').value;
  if (!attributeId) { showToast('Seleziona un attributo', true); return; }
  if (!value) { showToast('Inserisci un valore', true); return; }
  try {
    const res = await fetch(`/api/auen/nodes/${nodeId}/attributes/${attributeId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value }),
    });
    if (res.ok) {
      document.getElementById('attr-type-select').value = '';
      document.getElementById('attr-value-input').value = '';
      document.getElementById('attr-value-input').classList.remove('hidden');
      nodePickerEl.classList.add('hidden');
      attrNodePicker = null;
      if (attrSelect) { attrSelect.classList.add('hidden'); attrSelect.value = ''; }
      await refreshNodeAttributes(Number(nodeId));
    } else {
      showToast(await apiErrorMessage(res, 'Errore aggiunta attributo'), true);
    }
  } catch {
    showToast('Errore di rete', true);
  }
}

async function removeNodeAttribute(nodeId, attributeId) {
  const node = auenNodes.find(n => n.id === nodeId);
  const children = (node?.attributes || []).filter(a => a.attribute?.parentId === attributeId);
  const msg = '<p>Rimuovere questo attributo?</p>' + (children.length > 0
    ? `<p>Verranno cancellati anche i valori degli attributi figli: ${esc(children.map(a => a.attribute?.code ?? `#${a.attributeId}`).join(', '))}</p>`
    : '');
  if (!await khConfirm(msg, { title: 'Rimuovi attributo', okLabel: 'Elimina', cancelLabel: 'Annulla', danger: true, html: true })) return;
  try {
    const res = await fetch(`/api/auen/nodes/${nodeId}/attributes/${attributeId}`, { method: 'DELETE' });
    if (res.ok) {
      await refreshNodeAttributes(nodeId);
    } else {
      showToast(await apiErrorMessage(res, 'Errore rimozione attributo'), true);
    }
  } catch {
    showToast('Errore di rete', true);
  }
}

async function refreshNodeAttributes(nodeId) {
  try {
    const res = await fetch(`/api/auen/nodes/${nodeId}/attributes`);
    const attributes = await res.json();
    renderNodeAttributesList(nodeId, attributes);
    const node = auenNodes.find(n => n.id === nodeId);
    if (node) node.attributes = attributes;
    const attrTypeSel = document.getElementById('attr-type-select');
    const selected = attrTypeSel.value;
    populateAttrTypeSelect(attributes);
    attrTypeSel.value = [...attrTypeSel.options].some(o => o.value === selected) ? selected : '';
    if (attrTypeSel.value !== selected) onAttrTypeChange();
  } catch {
    showToast('Errore aggiornamento attributi', true);
  }
}

async function _loadNodeComponentTab(nodeId) {
  const select = document.getElementById('node-component-select');
  const errorEl = document.getElementById('node-component-error');
  errorEl.classList.add('hidden');
  errorEl.textContent = '';
  select.innerHTML = '<option value="">Caricamento…</option>';
  select.disabled = true;
  try {
    const res = await fetch('/api/iot/components');
    if (!res.ok) throw new Error();
    ncComponents = await res.json();
  } catch {
    showToast('Errore caricamento componenti', true);
  }
  _renderNodeComponentTab(nodeId);
}

function _renderNodeComponentTab(nodeId, selectedValue) {
  const node = auenNodes.find(n => n.id === nodeId);
  const currentId = node?.iotComponentId ?? null;
  const current = currentId != null ? ncComponents.find(c => c.id === currentId) : null;
  document.getElementById('node-component-current').textContent =
    currentId == null ? '—' : current ? _ncCompLabel(current) : `#${currentId}`;
  const selected = selectedValue ?? (currentId != null ? String(currentId) : '');
  const sortedComps = [...ncComponents].sort((a, b) => _ncCompLabel(a).localeCompare(_ncCompLabel(b)));
  const select = document.getElementById('node-component-select');
  select.innerHTML = '<option value="">— nessuno —</option>' + sortedComps.map(c =>
    `<option value="${c.id}"${String(c.id) === selected ? ' selected' : ''}>${esc(_ncOptionLabel(c, nodeId))}</option>`
  ).join('');
  select.disabled = false;
}

async function saveNodeComponentFromModal() {
  const nodeId = Number(document.getElementById('node-form').recordId.value);
  if (!nodeId) return;
  const value = document.getElementById('node-component-select').value;
  const errorEl = document.getElementById('node-component-error');
  const node = auenNodes.find(n => n.id === nodeId);
  const label = node?.code ?? `#${nodeId}`;
  try {
    const res = await fetch(`/api/auen/nodes/${nodeId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ iotComponentId: value ? Number(value) : null }),
    });
    if (res.ok) {
      errorEl.classList.add('hidden');
      errorEl.textContent = '';
      showToast(value ? `Nodo ${label} collegato` : `Nodo ${label} scollegato`);
      const updated = await res.json().catch(() => null);
      const idx = auenNodes.findIndex(n => n.id === nodeId);
      if (updated && idx !== -1) auenNodes[idx] = { ...auenNodes[idx], ...updated };
      renderAuenNodes();
      await _loadNodeComponentTab(nodeId);
    } else {
      const msg = await apiErrorMessage(res, 'Errore durante il salvataggio');
      errorEl.textContent = msg;
      errorEl.classList.remove('hidden');
      showToast(msg, true);
      _renderNodeComponentTab(nodeId, value);
    }
  } catch {
    showToast('Errore di rete', true);
  }
}

function _syncIsLogicalRow() {
  const typeId = Number(document.getElementById('node-type-select').value);
  const nt = auenNodeTypes.find(t => t.id === typeId);
  const isLogicalRow = document.getElementById('node-is-logical')?.closest('.form-row');
  if (isLogicalRow) isLogicalRow.style.display = nt?.category === 'fake' ? 'none' : '';
}

function onNodeIsLogicalChange() {
  nodeIsLogicalTouched = true;
}

// In creation, mirror relays default to logical unless the user has set the checkbox by hand.
function _applyIsLogicalDefault() {
  const chk = document.getElementById('node-is-logical');
  if (!chk || nodeIsLogicalTouched) return;
  const typeId = Number(document.getElementById('node-type-select').value);
  chk.checked = auenNodeTypes.find(t => t.id === typeId)?.category === 'proxy_mirror';
}

async function onNodeTypeSelectChange() {
  _syncIsLogicalRow();
  if (nodeModalMode !== 'create') return;
  _applyIsLogicalDefault();
  _syncNodeCreateInfo();
  _resetNodeCreateAttrs();
  _setNodeWizardStep(1);
  const typeId = Number(document.getElementById('node-type-select').value);
  if (await _ensureNodeCreateAttrs(typeId)) _setNodeWizardStep(1);
}

function _syncNodeCreateInfo() {
  const infoEl = document.getElementById('node-create-info');
  const typeId = Number(document.getElementById('node-type-select').value);
  const category = auenNodeTypes.find(t => t.id === typeId)?.category;
  const show = nodeModalMode === 'create' && category === 'out_thermostat';
  infoEl.classList.toggle('hidden', !show);
  infoEl.innerHTML = show
    ? `<p class="muted-text" style="margin:0;font-size:12px">
        &#x2139;&#xFE0F; Verranno creati automaticamente 2 nodi child: <strong>Setpoint</strong>, <strong>Sensore temperatura</strong>.
      </p>`
    : '';
}

// Renders the required attribute inputs and returns how many there are (null on error or if superseded by req).
async function _loadNodeTypeAttrsForCreate(typeId, req) {
  const listEl = document.getElementById('node-create-attrs-list');
  try {
    const res = await fetch(`/api/auen/node-types/${typeId}/attributes`);
    if (!res.ok) throw new Error();
    const attrs = await res.json();
    if (req !== _nodeCreateAttrsReq) return null;

    const required = attrs.filter(a => a.isRequired);
    const requiredIds = new Set(required.map(a => a.attributeId));
    const fillable = required.filter(a => a.attribute?.parentId == null || requiredIds.has(a.attribute.parentId));

    let html = '';
    if (fillable.length === 0) {
      html += '<p class="muted-text attr-empty">Nessun attributo obbligatorio per questo tipo</p>';
    } else {
      orderAttrsByHierarchy(fillable, a => a.attributeId, a => a.attribute?.parentId ?? null)
        .forEach(({ item: a }) => { html += _attrInputRow(a, true); });
    }
    listEl.innerHTML = html;
    listEl.querySelectorAll('[data-node-picker]').forEach(el => {
      khNodePicker(document.getElementById(`${el.id}-picker`), {
        ..._attrNodePickerOpts(null, null),
        inputEl: el,
        onChange: _syncCreateChildAttrs,
      });
    });
    _syncCreateChildAttrs();
    return fillable.length;
  } catch {
    if (req !== _nodeCreateAttrsReq) return null;
    listEl.innerHTML = '';
    showToast('Errore caricamento attributi del tipo', true);
    return null;
  }
}

function _attrInputRow(a, isRequired) {
  const code = esc(a.attribute?.code ?? `#${a.attributeId}`);
  const dataType = a.attribute?.dataType ?? 'string';
  const parentId = a.attribute?.parentId ?? null;
  const reqMark = isRequired ? '<span class="required">*</span>' : '';
  const inputId = `node-create-attr-${a.attributeId}`;
  const attrs = `id="${inputId}" data-attr-id="${a.attributeId}" data-required="${isRequired}"`
    + (parentId != null ? ` data-parent-attr-id="${parentId}"` : '')
    + ' oninput="_syncCreateChildAttrs()"';
  let input;
  if (dataType === 'boolean') {
    input = `<select ${attrs}>
      <option value="">— seleziona —</option>
      <option value="1">ON (1)</option>
      <option value="0">OFF (0)</option>
    </select>`;
  } else if (dataType === 'number') {
    input = `<input ${attrs} type="number" step="any" placeholder="0" />`;
  } else if (dataType === 'auen_node') {
    input = `<input ${attrs} type="hidden" data-node-picker="1" /><div id="${inputId}-picker"></div>`;
  } else if (dataType === 'select') {
    const attrType = auenAttributeTypes.find(x => x.id === a.attributeId);
    let optsHtml = '';
    try {
      const parsed = JSON.parse(attrType?.options ?? '[]');
      optsHtml = parsed.map(o => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('');
    } catch { /* empty */ }
    input = `<select ${attrs}>
      <option value="">— seleziona —</option>${optsHtml}</select>`;
  } else {
    input = `<input ${attrs} type="text" />`;
  }
  if (parentId == null) {
    return `<div class="form-row"><label>${code} ${reqMark}</label>${input}</div>`;
  }
  const parentCode = auenAttributeTypes.find(x => x.id === parentId)?.code ?? `#${parentId}`;
  return `<div class="form-row attr-create-child"><label>└ ${code} ${reqMark}</label>${input}
    <span class="muted-text attr-child-note" style="font-size:11px">Richiede un valore per ${esc(parentCode)}</span></div>`;
}

function _syncCreateChildAttrs() {
  const list = document.getElementById('node-create-attrs-list');
  if (!list) return;
  list.querySelectorAll('[data-parent-attr-id]').forEach(el => {
    const parentEl = list.querySelector(`[data-attr-id="${el.dataset.parentAttrId}"]`);
    const enabled = !!parentEl && parentEl.value !== '';
    el.disabled = !enabled;
    if (!enabled) el.value = '';
    if (el._khNodePicker) {
      el._khNodePicker.setDisabled(!enabled);
      if (!enabled) el._khNodePicker.setValue(null);
    }
    el.closest('.form-row')?.querySelector('.attr-child-note')?.classList.toggle('hidden', enabled);
  });
}

async function handleNodeSubmit(e) {
  e.preventDefault();
  if (nodeModalMode === 'create' && nodeWizardStep === 1 && (await nodeWizardNext()) !== 'submit') return;
  if (nodeModalMode === 'edit' && nodeActiveTab !== 'main') return;
  const form = e.target;
  const id = form.recordId.value;
  const cloneFromId = nodeModalMode === 'clone' ? cloningFromNodeId : null;
  const parentIdVal = form.elements['parentId'].value;
  const isLogical = document.getElementById('node-is-logical')?.checked ?? false;
  const typeId = Number(form.elements['typeId'].value);
  const dto = {
    code: form.elements['code'].value,
    description: form.elements['description'].value || null,
    typeId,
    parentId: parentIdVal ? Number(parentIdVal) : null,
    isLogical,
  };

  if (id) {
    const existing = auenNodes.find(n => n.id === Number(id));
    const newCategory = auenNodeTypes.find(t => t.id === typeId)?.category;
    const typeChanged = existing && existing.typeId !== typeId;
    if (isLogical || (typeChanged && !NC_LINKABLE_CATEGORIES.includes(newCategory))) dto.iotComponentId = null;
  } else {
    dto.iotComponentId = null;
  }

  if (!id && !cloneFromId) {
    _syncCreateChildAttrs();
    const attrInputs = [...document.querySelectorAll('#node-create-attrs-list [data-attr-id]')].filter(el => !el.disabled);
    const attributes = [];
    for (const el of attrInputs) {
      const val = el.value;
      if (val !== '') attributes.push({ attributeId: Number(el.dataset.attrId), value: val });
    }
    const missingRequired = attrInputs.filter(el => el.dataset.required === 'true' && el.value === '');
    if (missingRequired.length > 0) {
      showToast('Compila tutti gli attributi obbligatori', true);
      return;
    }
    if (attributes.length > 0) dto.attributes = attributes;
  }
  let url, method;
  if (cloneFromId != null) {
    url = `/api/auen/nodes/${cloneFromId}/clone`;
    method = 'POST';
  } else if (id) {
    url = `/api/auen/nodes/${id}`;
    method = 'PATCH';
  } else {
    url = '/api/auen/nodes';
    method = 'POST';
  }
  try {
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(dto),
    });
    if (res.ok) {
      const saved = await res.json().catch(() => null);
      showToast(cloneFromId != null ? 'Nodo clonato' : (id ? 'Nodo aggiornato' : 'Nodo creato'));
      if (id) {
        await fetchAuenNodes();
        renderTopology();
        renderUserTopology();
        const node = auenNodes.find(n => n.id === Number(id));
        if (node) {
          document.getElementById('node-modal-title').textContent = `Modifica — ${node.code ?? `#${node.id}`}`;
          _fillNodeEditTabs(node);
        }
        return;
      }
      closeModal('node-modal');
      await fetchAuenNodes();
      renderTopology();
      renderUserTopology();
      if (cloneFromId == null && saved?.id != null
        && await khConfirm('Nodo creato. Aprire la modifica per attributi opzionali, tag e componente?',
          { title: 'Nodo creato', okLabel: 'Apri modifica', cancelLabel: 'Chiudi' })) {
        await openNodeModal(saved.id);
      }
    } else {
      showToast(await apiErrorMessage(res, 'Errore durante il salvataggio'), true);
    }
  } catch {
    showToast('Errore di rete', true);
  }
}

async function deleteNode(id) {
  const node = auenNodes.find(n => n.id === id);
  if (!await khConfirm(`Eliminare il nodo "${node?.code ?? '#' + id}" e tutti i suoi figli?`,
    { title: 'Elimina nodo', okLabel: 'Elimina', cancelLabel: 'Annulla', danger: true })) return;
  try {
    const res = await fetch(`/api/auen/nodes/${id}`, { method: 'DELETE' });
    showToast(res.ok ? 'Nodo eliminato' : 'Errore eliminazione', !res.ok);
    if (res.ok) await fetchAuenNodes();
  } catch {
    showToast('Errore di rete', true);
  }
}

async function deleteNodeFromModal() {
  const id = Number(document.getElementById('node-form').recordId.value);
  if (!id) return;
  const node = auenNodes.find(n => n.id === id);
  if (!await khConfirm(`Eliminare il nodo "${node?.code ?? '#' + id}" e tutti i suoi figli?`,
    { title: 'Elimina nodo', okLabel: 'Elimina', cancelLabel: 'Annulla', danger: true })) return;
  try {
    const res = await fetch(`/api/auen/nodes/${id}`, { method: 'DELETE' });
    showToast(res.ok ? 'Nodo eliminato' : 'Errore eliminazione', !res.ok);
    if (res.ok) {
      closeModal('node-modal');
      await fetchAuenNodes();
      renderTopology();
    }
  } catch {
    showToast('Errore di rete', true);
  }
}

async function cloneAuenNode(id) {
  const node = auenNodes.find(n => n.id === id);
  if (!node) { showToast('Nodo non trovato', true); return; }

  await openNodeModal(null);
  cloningFromNodeId = id;
  _setNodeModalMode('clone');

  const form = document.getElementById('node-form');
  form.elements['code'].value = node.code ?? '';
  form.elements['description'].value = node.description ?? '';
  form.elements['typeId'].value = String(node.typeId);
  nodeParentPicker.setValue(node.parentId);
  _syncIsLogicalRow();
  document.getElementById('node-modal-title').textContent = `Clone di ${node.code ?? `#${node.id}`}`;
}

// --- Set Value Modal (KL-39) ---
function openSetValueModal(nodeId) {
  const node = auenNodes.find(n => n.id === nodeId);
  if (!node) return;
  const form = document.getElementById('set-value-form');
  form.reset();
  form.nodeId.value = nodeId;
  document.getElementById('set-value-modal-title').textContent = `Imposta valore — ${node.code ?? '#' + nodeId}`;
  const container = document.getElementById('set-value-field-container');
  const vt = node.type?.valueType ?? 'boolean';
  if (vt === 'boolean') {
    container.innerHTML = `<label>Valore</label><select name="setValue"><option value="1">ON (1)</option><option value="0">OFF (0)</option></select>`;
  } else if (vt === 'number') {
    container.innerHTML = `<label>Valore</label><input name="setValue" type="number" step="any" required />`;
  } else {
    container.innerHTML = `<label>Valore</label><input name="setValue" type="text" required />`;
  }
  document.getElementById('set-value-modal').classList.add('show');
}

async function handleSetValueSubmit(e) {
  e.preventDefault();
  const form = e.target;
  const nodeId = form.nodeId.value;
  const value = form.elements['setValue'].value;
  try {
    const res = await fetch(`/api/auen/nodes/${nodeId}/value`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value }),
    });
    if (res.ok) {
      showToast('Valore impostato');
      closeModal('set-value-modal');
      await refreshSingleNode(Number(nodeId));
    } else {
      showToast('Errore impostazione valore', true);
    }
  } catch {
    showToast('Errore di rete', true);
  }
}
