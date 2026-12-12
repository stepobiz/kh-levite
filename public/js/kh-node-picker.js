// Reusable tree picker for AutoEngine nodes: parent field and auen_node attribute values.
const KH_NODE_PICKER_MAX_RESULTS = 100;

function _khNpToId(v) {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function _khNodeIndex() {
  const byId = new Map(auenNodes.map(n => [n.id, n]));
  const children = new Map();
  auenNodes.forEach(n => {
    const pid = n.parentId != null && byId.has(n.parentId) ? n.parentId : null;
    if (!children.has(pid)) children.set(pid, []);
    children.get(pid).push(n);
  });
  children.forEach(list => list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.id - b.id));
  const ordered = [];
  const seen = new Set();
  (function walk(pid) {
    (children.get(pid) || []).forEach(n => {
      if (seen.has(n.id)) return;
      seen.add(n.id);
      ordered.push(n);
      walk(n.id);
    });
  })(null);
  return { byId, children, ordered };
}

// Ancestors of nodeId from the root down to its direct parent.
function khNodeAncestorIds(nodeId, byId = new Map(auenNodes.map(n => [n.id, n]))) {
  const path = [];
  const seen = new Set([nodeId]);
  let pid = byId.get(nodeId)?.parentId ?? null;
  while (pid != null && byId.has(pid) && !seen.has(pid)) {
    seen.add(pid);
    path.unshift(pid);
    pid = byId.get(pid).parentId ?? null;
  }
  return path;
}

// nodeId plus all its descendants.
function khNodeDescendantIds(nodeId) {
  const result = new Set([nodeId]);
  const stack = [nodeId];
  while (stack.length) {
    const id = stack.pop();
    auenNodes.forEach(n => {
      if (n.parentId === id && !result.has(n.id)) { result.add(n.id); stack.push(n.id); }
    });
  }
  return result;
}

function khNodeLabel(n) {
  return n?.code ?? `#${n?.id}`;
}

// opts: value, preselect (used when value is empty), onChange(value), inputEl (kept in sync with the value),
// excludeIds (not selectable), expandedIds (branches open at start), allowNone, noneLabel, placeholder,
// disabled, compact. Returns { getValue, setValue, setDisabled }.
function khNodePicker(container, opts = {}) {
  const {
    value = null, preselect = null, onChange = null, inputEl = null,
    excludeIds = [], expandedIds = [], allowNone = false,
    noneLabel = '— nessuno (radice) —', placeholder = '— seleziona nodo —',
    disabled = false, compact = false,
  } = opts;
  const { byId, children, ordered } = _khNodeIndex();
  const excluded = new Set([...excludeIds].map(Number));
  const expanded = new Set([...expandedIds].map(Number));
  let selected = _khNpToId(value);
  if (selected == null) {
    const pre = _khNpToId(preselect);
    if (pre != null && byId.has(pre) && !excluded.has(pre)) selected = pre;
  }
  let query = '';
  let firstMatchId;

  container.innerHTML = `
    <div class="kh-np${compact ? ' kh-np-compact' : ''}">
      <button type="button" class="kh-np-trigger"></button>
      <div class="kh-np-panel hidden">
        <input type="search" class="kh-np-search" placeholder="Cerca per code, descrizione o id…" autocomplete="off" />
        <div class="kh-np-list"></div>
      </div>
    </div>`;
  const root = container.querySelector('.kh-np');
  const trigger = root.querySelector('.kh-np-trigger');
  const panel = root.querySelector('.kh-np-panel');
  const search = root.querySelector('.kh-np-search');
  const list = root.querySelector('.kh-np-list');

  function reveal(id) {
    if (id == null || !byId.has(id)) return;
    khNodeAncestorIds(id, byId).forEach(a => expanded.add(a));
    if (children.has(id)) expanded.add(id);
  }

  function pathText(id) {
    return khNodeAncestorIds(id, byId).map(a => khNodeLabel(byId.get(a))).join(' › ');
  }

  function nodeHtml(n) {
    return `<span class="kh-np-code">${esc(khNodeLabel(n))}</span>`
      + (n.code != null ? `<span class="kh-np-id">#${esc(n.id)}</span>` : '')
      + (n.description ? `<span class="kh-np-desc">${esc(n.description)}</span>` : '');
  }

  function rowClass(id, extra = '') {
    return 'kh-np-row' + extra
      + (id === selected ? ' selected' : '')
      + (id != null && excluded.has(id) ? ' disabled' : '');
  }

  function renderTrigger() {
    let html;
    if (selected == null) {
      html = `<span class="kh-np-placeholder">${esc(allowNone ? noneLabel : placeholder)}</span>`;
    } else if (!byId.has(selected)) {
      html = `<span class="kh-np-code">#${esc(selected)}</span><span class="kh-np-desc">(nodo non trovato)</span>`;
    } else {
      const path = pathText(selected);
      html = nodeHtml(byId.get(selected)) + (path ? `<span class="kh-np-path-inline">in ${esc(path)}</span>` : '');
    }
    trigger.innerHTML = `<span class="kh-np-trigger-text">${html}</span>`;
  }

  function renderTree() {
    const rows = [];
    if (allowNone) {
      rows.push(`<div class="${rowClass(null)}" data-id=""><span class="kh-np-toggle"></span><span class="kh-np-placeholder">${esc(noneLabel)}</span></div>`);
    }
    const seen = new Set();
    (function walk(pid, depth) {
      (children.get(pid) || []).forEach(n => {
        if (seen.has(n.id)) return;
        seen.add(n.id);
        const hasKids = children.has(n.id);
        const open = expanded.has(n.id);
        const toggle = hasKids
          ? `<span class="kh-np-toggle" data-toggle="${n.id}" title="${open ? 'Comprimi' : 'Espandi'}">${open ? '&#x25BE;' : '&#x25B8;'}</span>`
          : '<span class="kh-np-toggle"></span>';
        rows.push(`<div class="${rowClass(n.id)}" data-id="${n.id}" style="padding-left:${8 + depth * 16}px">${toggle}${nodeHtml(n)}</div>`);
        if (hasKids && open) walk(n.id, depth + 1);
      });
    })(null, 0);
    list.innerHTML = rows.join('') || '<div class="kh-np-empty">Nessun nodo</div>';
  }

  function matches(n, q) {
    const idQ = q.startsWith('#') ? q.slice(1) : q;
    return String(n.id) === idQ
      || (n.code ?? '').toLowerCase().includes(q)
      || (n.description ?? '').toLowerCase().includes(q);
  }

  function renderResults() {
    const q = query.toLowerCase();
    const found = ordered.filter(n => matches(n, q));
    const shown = found.slice(0, KH_NODE_PICKER_MAX_RESULTS);
    firstMatchId = shown.find(n => !excluded.has(n.id))?.id;
    if (shown.length === 0) {
      list.innerHTML = '<div class="kh-np-empty">Nessun nodo trovato</div>';
      return;
    }
    list.innerHTML = shown.map(n => {
      const path = pathText(n.id);
      return `<div class="${rowClass(n.id, ' kh-np-result')}${n.id === firstMatchId ? ' kh-np-first' : ''}" data-id="${n.id}">
        <span class="kh-np-result-main">${nodeHtml(n)}</span>
        <span class="kh-np-path">${path ? esc(path) : 'radice'}</span>
      </div>`;
    }).join('') + (found.length > shown.length
      ? `<div class="kh-np-empty">Altri ${found.length - shown.length} risultati: affina la ricerca</div>`
      : '');
  }

  function renderList() {
    if (query.trim()) renderResults();
    else renderTree();
  }

  function scrollToSelected() {
    list.querySelector('.kh-np-row.selected')?.scrollIntoView({ block: 'nearest' });
  }

  function open() {
    if (trigger.disabled) return;
    panel.classList.remove('hidden');
    search.value = '';
    query = '';
    renderList();
    scrollToSelected();
    search.focus();
  }

  function close() {
    panel.classList.add('hidden');
  }

  function syncInput() {
    if (inputEl) inputEl.value = selected == null ? '' : String(selected);
  }

  function choose(id) {
    if (id != null && excluded.has(id)) return;
    selected = id;
    syncInput();
    renderTrigger();
    close();
    trigger.focus();
    if (onChange) onChange(api.getValue());
  }

  trigger.addEventListener('click', () => {
    if (panel.classList.contains('hidden')) open();
    else close();
  });

  list.addEventListener('mousedown', e => e.preventDefault());
  list.addEventListener('click', e => {
    const toggle = e.target.closest('[data-toggle]');
    if (toggle) {
      const id = Number(toggle.dataset.toggle);
      if (expanded.has(id)) expanded.delete(id);
      else expanded.add(id);
      renderTree();
      return;
    }
    const row = e.target.closest('.kh-np-row');
    if (!row || row.classList.contains('disabled')) return;
    choose(_khNpToId(row.dataset.id));
  });

  search.addEventListener('input', () => {
    query = search.value;
    renderList();
    if (!query.trim()) scrollToSelected();
  });

  search.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (query.trim() && firstMatchId != null) choose(firstMatchId);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (search.value) { search.value = ''; query = ''; renderList(); scrollToSelected(); }
      else { close(); trigger.focus(); }
    }
  });

  root.addEventListener('focusout', e => {
    if (!root.contains(e.relatedTarget)) close();
  });

  const api = {
    getValue: () => (selected == null ? '' : String(selected)),
    setValue(v) {
      selected = _khNpToId(v);
      reveal(selected);
      syncInput();
      renderTrigger();
      if (!panel.classList.contains('hidden')) renderList();
    },
    setDisabled(d) {
      trigger.disabled = !!d;
      if (d) close();
    },
  };

  reveal(selected);
  syncInput();
  renderTrigger();
  api.setDisabled(disabled);
  container._khNodePicker = api;
  if (inputEl) inputEl._khNodePicker = api;
  return api;
}
