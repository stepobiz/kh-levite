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

// The choice modal (#kh-np-modal in index.html) is shared: it serves one picker at a time.
let _khNpActive = null;
let _khNpModalBound = false;

function _khNpModalEls() {
  const modal = document.getElementById('kh-np-modal');
  return {
    modal,
    title: document.getElementById('kh-np-modal-title'),
    search: modal.querySelector('.kh-np-search'),
    list: modal.querySelector('.kh-np-list'),
    okBtn: modal.querySelector('[data-np-action="ok"]'),
  };
}

function _khNpBindModal() {
  if (_khNpModalBound) return;
  _khNpModalBound = true;
  const { modal, search, list } = _khNpModalEls();
  modal.addEventListener('click', e => {
    const action = e.target.closest('[data-np-action]')?.dataset.npAction;
    if (action === 'ok') _khNpActive?.ok();
    else if (action === 'cancel') _khNpActive?.close();
  });
  list.addEventListener('mousedown', e => e.preventDefault());
  list.addEventListener('click', e => _khNpActive?.listClick(e));
  list.addEventListener('dblclick', e => _khNpActive?.listDblClick(e));
  search.addEventListener('input', () => _khNpActive?.searchInput());
  modal.addEventListener('keydown', e => {
    if (!_khNpActive) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      _khNpActive.close();
    } else if (e.key === 'Enter' && e.target === search) {
      e.preventDefault();
      _khNpActive.ok();
    }
  });
}

// opts: value, preselect (used when value is empty), onChange(value), inputEl (kept in sync with the value),
// excludeIds (not selectable), expandedIds (branches open at start), allowNone, noneLabel, placeholder,
// title (of the choice modal), disabled, compact. Returns { getValue, setValue, setDisabled }.
function khNodePicker(container, opts = {}) {
  const {
    value = null, preselect = null, onChange = null, inputEl = null,
    excludeIds = [], expandedIds = [], allowNone = false,
    noneLabel = '— nessuno (radice) —', placeholder = '— nessun nodo scelto —',
    title = 'Scegli nodo', disabled = false, compact = false,
  } = opts;
  const { byId, children, ordered } = _khNodeIndex();
  const excluded = new Set([...excludeIds].map(Number));
  const expanded = new Set([...expandedIds].map(Number));
  let selected = _khNpToId(value);
  if (selected == null) {
    const pre = _khNpToId(preselect);
    if (pre != null && byId.has(pre) && !excluded.has(pre)) selected = pre;
  }

  container.innerHTML = `
    <div class="kh-np${compact ? ' kh-np-compact' : ''}">
      <button type="button" class="kh-np-trigger" title="Scegli nodo"></button>
      <button type="button" class="btn-secondary kh-np-btn kh-np-choose">Scegli…</button>
      ${allowNone ? `<button type="button" class="btn-ghost kh-np-btn kh-np-clear" title="${esc(noneLabel)}">&#x2716;</button>` : ''}
    </div>`;
  const root = container.querySelector('.kh-np');
  const trigger = root.querySelector('.kh-np-trigger');
  const chooseBtn = root.querySelector('.kh-np-choose');
  const clearBtn = root.querySelector('.kh-np-clear');

  // State of the choice modal while it is open for this picker. highlighted: node id, null for "none", undefined if nothing.
  let m = null;
  let query = '';
  let firstMatchId;
  let highlighted;
  let highlightTouched = false;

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
      + (highlighted !== undefined && id === highlighted ? ' selected' : '')
      + (id != null && excluded.has(id) ? ' disabled' : '');
  }

  function renderField() {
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
    if (clearBtn) clearBtn.classList.toggle('hidden', selected == null);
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
    firstMatchId = undefined;
    m.list.innerHTML = rows.join('') || '<div class="kh-np-empty">Nessun nodo</div>';
  }

  function matches(n, q) {
    const idQ = q.startsWith('#') ? q.slice(1) : q;
    return String(n.id) === idQ
      || (n.code ?? '').toLowerCase().includes(q)
      || (n.description ?? '').toLowerCase().includes(q);
  }

  function renderResults() {
    const q = query.trim().toLowerCase();
    const found = ordered.filter(n => matches(n, q));
    const shown = found.slice(0, KH_NODE_PICKER_MAX_RESULTS);
    firstMatchId = shown.find(n => !excluded.has(n.id))?.id;
    if (shown.length === 0) {
      m.list.innerHTML = '<div class="kh-np-empty">Nessun nodo trovato</div>';
      return;
    }
    m.list.innerHTML = shown.map(n => {
      const path = pathText(n.id);
      return `<div class="${rowClass(n.id, ' kh-np-result')}${n.id === firstMatchId ? ' kh-np-first' : ''}" data-id="${n.id}">
        <span class="kh-np-result-main">${nodeHtml(n)}</span>
        <span class="kh-np-path">${path ? esc(path) : 'radice'}</span>
      </div>`;
    }).join('') + (found.length > shown.length
      ? `<div class="kh-np-empty">Altri ${found.length - shown.length} risultati: affina la ricerca</div>`
      : '');
  }

  // What Seleziona / Enter would pick: the row clicked, else the first search result, else the current value.
  function pendingChoice() {
    if (highlightTouched) return highlighted;
    if (query.trim()) return firstMatchId;
    return highlighted;
  }

  function syncOkBtn() {
    m.okBtn.disabled = pendingChoice() === undefined;
  }

  function renderList() {
    if (query.trim()) renderResults();
    else renderTree();
    syncOkBtn();
  }

  function scrollToSelected() {
    m.list.querySelector('.kh-np-row.selected')?.scrollIntoView({ block: 'nearest' });
  }

  function rowId(e) {
    if (e.target.closest('[data-toggle]')) return undefined;
    const row = e.target.closest('.kh-np-row');
    if (!row || row.classList.contains('disabled')) return undefined;
    return _khNpToId(row.dataset.id);
  }

  const ctl = {
    close() { close(true); },
    ok() {
      const id = pendingChoice();
      if (id !== undefined) choose(id);
    },
    listClick(e) {
      const toggle = e.target.closest('[data-toggle]');
      if (toggle) {
        const id = Number(toggle.dataset.toggle);
        if (expanded.has(id)) expanded.delete(id);
        else expanded.add(id);
        renderTree();
        return;
      }
      const id = rowId(e);
      if (id === undefined) return;
      highlighted = id;
      highlightTouched = true;
      m.list.querySelectorAll('.kh-np-row.selected').forEach(r => r.classList.remove('selected'));
      e.target.closest('.kh-np-row').classList.add('selected');
      syncOkBtn();
    },
    listDblClick(e) {
      const id = rowId(e);
      if (id !== undefined) choose(id);
    },
    searchInput() {
      query = m.search.value;
      highlightTouched = false;
      renderList();
      if (!query.trim()) scrollToSelected();
    },
  };

  function open() {
    if (trigger.disabled) return;
    _khNpBindModal();
    if (_khNpActive && _khNpActive !== ctl) _khNpActive.close();
    m = _khNpModalEls();
    _khNpActive = ctl;
    query = '';
    highlightTouched = false;
    highlighted = selected != null ? selected : (allowNone ? null : undefined);
    reveal(selected);
    m.title.textContent = title;
    m.search.value = '';
    renderList();
    m.modal.classList.add('show');
    scrollToSelected();
    m.search.focus();
  }

  function close(restoreFocus) {
    if (_khNpActive !== ctl) return;
    _khNpActive = null;
    m.modal.classList.remove('show');
    if (restoreFocus && !chooseBtn.disabled) chooseBtn.focus();
  }

  function syncInput() {
    if (inputEl) inputEl.value = selected == null ? '' : String(selected);
  }

  function choose(id) {
    if (id != null && excluded.has(id)) return;
    if (id == null && !allowNone) return;
    const changed = id !== selected;
    selected = id;
    syncInput();
    renderField();
    close(true);
    if (changed && onChange) onChange(api.getValue());
  }

  trigger.addEventListener('click', open);
  chooseBtn.addEventListener('click', open);
  if (clearBtn) clearBtn.addEventListener('click', () => { choose(null); chooseBtn.focus(); });

  const api = {
    getValue: () => (selected == null ? '' : String(selected)),
    setValue(v) {
      selected = _khNpToId(v);
      reveal(selected);
      syncInput();
      renderField();
      if (_khNpActive === ctl) {
        highlighted = selected != null ? selected : (allowNone ? null : undefined);
        highlightTouched = false;
        renderList();
      }
    },
    setDisabled(d) {
      trigger.disabled = !!d;
      chooseBtn.disabled = !!d;
      if (clearBtn) clearBtn.disabled = !!d;
      if (d) close(false);
    },
  };

  reveal(selected);
  syncInput();
  renderField();
  api.setDisabled(disabled);
  container._khNodePicker = api;
  if (inputEl) inputEl._khNodePicker = api;
  return api;
}
