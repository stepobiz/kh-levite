// --- Collega componenti (nodi fisici <-> componenti IoT) ---
const NC_LINKABLE_CATEGORIES = ['in_sensor', 'out_logic_or', 'out_logic_and', 'proxy_mirror', 'proxy_inverter'];

let ncComponents = [];
const ncPendingSelection = {};
const ncRowErrors = {};

async function fetchNodeComponentsData() {
  const reloadBtn = document.getElementById('nc-reload-btn');
  if (reloadBtn) { reloadBtn.disabled = true; reloadBtn.textContent = '↻ …'; }
  setTableLoading('nc-table');
  try {
    const [nodesRes, compsRes] = await Promise.all([
      fetch('/api/auen/nodes'),
      fetch('/api/iot/components'),
    ]);
    if (!nodesRes.ok || !compsRes.ok) throw new Error();
    auenNodes = await nodesRes.json();
    ncComponents = await compsRes.json();
    renderAuenNodes();
  } catch {
    showToast('Errore caricamento nodi/componenti', true);
  }
  renderNodeComponents();
  if (reloadBtn) { reloadBtn.disabled = false; reloadBtn.textContent = '↻ Aggiorna'; }
}

function _ncLinkableNodes() {
  return auenNodes
    .filter(n => n.isLogical === false && NC_LINKABLE_CATEGORIES.includes(n.type?.category))
    .sort((a, b) => (a.code ?? '').localeCompare(b.code ?? '') || a.id - b.id);
}

function _ncCompLabel(comp) {
  return `${comp.device?.deviceName ?? `#${comp.deviceId}`} / ${comp.componentName ?? `#${comp.id}`}`;
}

function _ncOptionLabel(comp, nodeId) {
  const others = (comp.linkedNodes || []).filter(ln => ln.id !== nodeId);
  if (others.length === 0) return _ncCompLabel(comp);
  const codes = others.map(ln => ln.code ?? `#${ln.id}`).join(', ');
  return `${_ncCompLabel(comp)}  [collegato a: ${codes}]`;
}

function renderNodeComponents() {
  const tbody = document.querySelector('#nc-table tbody');
  if (!tbody) return;
  const hideLinked = document.getElementById('nc-hide-linked')?.checked ?? true;
  const nodes = _ncLinkableNodes().filter(n => !hideLinked || n.iotComponentId == null);

  if (nodes.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" class="empty-cell">Nessun nodo</td></tr>';
    return;
  }

  const sortedComps = [...ncComponents].sort((a, b) => _ncCompLabel(a).localeCompare(_ncCompLabel(b)));

  tbody.innerHTML = nodes.map(n => {
    const current = n.iotComponentId != null ? ncComponents.find(c => c.id === n.iotComponentId) : null;
    const currentLabel = n.iotComponentId == null
      ? '—'
      : current ? _ncCompLabel(current) : `#${n.iotComponentId}`;
    const selected = ncPendingSelection[n.id] ?? (n.iotComponentId != null ? String(n.iotComponentId) : '');
    const options = '<option value="">— nessuno —</option>' + sortedComps.map(c =>
      `<option value="${c.id}"${String(c.id) === selected ? ' selected' : ''}>${esc(_ncOptionLabel(c, n.id))}</option>`
    ).join('');
    const error = ncRowErrors[n.id]
      ? `<br><span style="color:#b91c1c;font-size:12px">${esc(ncRowErrors[n.id])}</span>`
      : '';
    return `<tr>
      <td>${esc(n.code ?? `#${n.id}`)}${n.description ? `<br><span class="muted-text">${esc(n.description)}</span>` : ''}</td>
      <td>${esc(n.type?.name ?? '—')}<br>${categoryBadge(n.type?.category)}</td>
      <td>${esc(currentLabel)}</td>
      <td>
        <select id="nc-select-${n.id}" onchange="onNodeComponentSelectChange(${n.id})"
          style="padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:13px;max-width:360px">${options}</select>
        ${error}
      </td>
      <td class="actions">
        <button class="btn-primary btn-sm" onclick="saveNodeComponent(${n.id})">Salva</button>
      </td>
    </tr>`;
  }).join('');
}

function onNodeComponentSelectChange(nodeId) {
  ncPendingSelection[nodeId] = document.getElementById(`nc-select-${nodeId}`).value;
}

function _ncErrorMessage(body) {
  const msg = body?.message;
  if (Array.isArray(msg)) return msg.join('; ');
  return msg || 'Errore durante il salvataggio';
}

async function saveNodeComponent(nodeId) {
  const value = document.getElementById(`nc-select-${nodeId}`)?.value ?? '';
  const node = auenNodes.find(n => n.id === nodeId);
  const label = node?.code ?? `#${nodeId}`;
  try {
    const res = await fetch(`/api/auen/nodes/${nodeId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ iotComponentId: value ? Number(value) : null }),
    });
    if (res.ok) {
      delete ncPendingSelection[nodeId];
      delete ncRowErrors[nodeId];
      showToast(value ? `Nodo ${label} collegato` : `Nodo ${label} scollegato`);
      await fetchNodeComponentsData();
    } else {
      const body = await res.json().catch(() => ({}));
      const msg = _ncErrorMessage(body);
      ncPendingSelection[nodeId] = value;
      ncRowErrors[nodeId] = msg;
      showToast(msg, true);
      renderNodeComponents();
    }
  } catch {
    showToast('Errore di rete', true);
  }
}
