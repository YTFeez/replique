'use strict';
// Composants d'interface : notifications, menus, fenêtres, palette de commandes.
(function () {
  const U = R.ui = {};
  const overlay = $('#overlay');

  // ---------- Notifications ----------
  let toastTimer = 0;
  U.toast = function (msg, ms) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), ms || 2600);
  };

  // ---------- Menus ----------
  let menuEl = null;
  function onDocDown(e) { if (menuEl && !menuEl.contains(e.target)) U.closeMenu(); }
  function onDocKey(e) { if (e.key === 'Escape') { e.stopPropagation(); U.closeMenu(); } }
  U.closeMenu = function () {
    if (!menuEl) return;
    menuEl.remove();
    menuEl = null;
    document.removeEventListener('pointerdown', onDocDown, true);
    document.removeEventListener('keydown', onDocKey, true);
  };
  // items : { label, icon, hint, checked, danger, disabled, action } | { sep: true } | { head: 'Titre' }
  U.menu = function (items, at) {
    U.closeMenu();
    const m = R.el('div', { class: 'menu', onmousedown: e => e.preventDefault(), oncontextmenu: e => e.preventDefault() });
    for (const it of items) {
      if (!it) continue;
      if (it.sep) { m.append(R.el('div', { class: 'menu-sep' })); continue; }
      if (it.head) { m.append(R.el('div', { class: 'menu-head', text: it.head })); continue; }
      m.append(R.el('button', {
        class: 'menu-item' + (it.danger ? ' danger' : ''), disabled: !!it.disabled,
        onclick: () => { U.closeMenu(); if (it.action) it.action(); }
      },
        R.el('span', { class: 'mi-ic', html: it.checked ? R.icon('check', 14) : it.icon ? R.icon(it.icon, 14) : '' }),
        R.el('span', { class: 'mi-label', text: it.label }),
        it.hint ? R.el('span', { class: 'mi-hint', text: it.hint }) : null));
    }
    overlay.append(m);
    let x, y;
    if (at instanceof Element) { const r = at.getBoundingClientRect(); x = r.left; y = r.bottom + 4; } else { x = at.x; y = at.y; }
    m.style.left = Math.max(4, Math.min(x, innerWidth - m.offsetWidth - 4)) + 'px';
    m.style.top = Math.max(4, Math.min(y, innerHeight - m.offsetHeight - 4)) + 'px';
    menuEl = m;
    document.addEventListener('pointerdown', onDocDown, true);
    document.addEventListener('keydown', onDocKey, true);
  };

  // ---------- Fenêtres ----------
  U.modal = function (opts) {
    const back = R.el('div', { class: 'modal-back' });
    const body = R.el('div', { class: 'modal-body' });
    const foot = R.el('div', { class: 'modal-foot' });
    const box = R.el('div', { class: 'modal', style: opts.width ? { width: opts.width + 'px' } : null },
      opts.title ? R.el('div', { class: 'modal-title', text: opts.title }) : null, body, foot);
    if (opts.content) body.append(opts.content);
    let closed = false;
    const api = {
      el: box, body, foot,
      close(result) {
        if (closed) return;
        closed = true;
        back.remove();
        document.removeEventListener('keydown', onKey, true);
        if (opts.onClose) opts.onClose(result);
      }
    };
    function onKey(e) {
      if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); api.close(null); }
      else if (e.key === 'Enter' && opts.onEnter && !(e.target.tagName === 'TEXTAREA' && !e.ctrlKey)) { e.preventDefault(); opts.onEnter(api); }
    }
    for (const b of opts.buttons || []) {
      foot.append(R.el('button', { class: 'btn' + (b.kind ? ' ' + b.kind : ''), text: b.label, onclick: () => b.action ? b.action(api) : api.close(b.value) }));
    }
    back.addEventListener('pointerdown', e => { if (e.target === back) api.close(null); });
    document.addEventListener('keydown', onKey, true);
    back.append(box);
    overlay.append(back);
    return api;
  };

  U.prompt = function (title, value, placeholder, okLabel) {
    return new Promise(resolve => {
      const input = R.el('input', { class: 'field', type: 'text', value: value || '', placeholder: placeholder || '', spellcheck: 'false' });
      const done = m => m.close(input.value.trim() || null);
      U.modal({
        title, content: input, onClose: resolve, onEnter: done,
        buttons: [{ label: 'Annuler', value: null }, { label: okLabel || 'OK', kind: 'primary', action: done }]
      });
      input.focus();
      input.select();
    });
  };

  U.confirm = function (title, message, okLabel, danger) {
    return new Promise(resolve => {
      const m = U.modal({
        title, content: R.el('div', { text: message || '' }), onClose: v => resolve(!!v), onEnter: mm => mm.close(true),
        buttons: [{ label: 'Annuler', value: false }, { label: okLabel || 'OK', kind: danger ? 'danger' : 'primary', value: true }]
      });
      m.foot.lastChild.focus();
    });
  };

  // ---------- Palette (Ctrl+K) : fiches et commandes ----------
  U.palette = function (initial) {
    if ($('.pal-back')) return;
    U.closeMenu();
    const input = R.el('input', { type: 'text', placeholder: 'Ouvrir une fiche…  (tapez > pour les commandes)', spellcheck: 'false', value: initial || '' });
    const list = R.el('div', { class: 'pal-list' });
    const back = R.el('div', { class: 'pal-back' }, R.el('div', { class: 'palette' }, input, list));
    overlay.append(back);

    const fiches = R.lib.flat().sort((a, b) => b.m - a.m);
    let items = [], idx = 0, results = null;

    function close() { back.remove(); }
    function run(it) {
      if (!it) return;
      if (it.keep) { it.run(); return; }
      close();
      it.run();
    }
    function draw() {
      list.textContent = '';
      if (!items.length) { list.append(R.el('div', { class: 'pal-empty', text: 'Aucun résultat' })); return; }
      items.forEach((it, i) => {
        list.append(R.el('button', {
          class: 'pal-item' + (i === idx ? ' cur' : ''),
          onclick: () => run(it),
          onmousemove: () => { if (idx !== i) { idx = i; mark(); } }
        },
          R.el('span', { class: 'mi-ic', html: R.icon(it.icon, 14) }),
          R.el('span', { class: 'pl', text: it.label }),
          R.el('span', { class: 'ps', text: it.sub || '' }),
          it.hint ? R.el('span', { class: 'pk', text: it.hint }) : null));
      });
    }
    function mark() {
      Array.from(list.children).forEach((c, i) => c.classList.toggle('cur', i === idx));
      const cur = list.children[idx];
      if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'nearest' });
    }
    function compute() {
      let q = input.value.trim();
      const cmdOnly = q.startsWith('>');
      if (cmdOnly) q = q.slice(1).trim();
      const words = R.norm(q).split(/\s+/).filter(Boolean);
      const ok = s => words.every(w => s.includes(w));
      items = [];
      if (results) {
        for (const f of results) items.push({ icon: 'file', label: f.n, sub: f.crumbs.join(' › '), run: () => R.doc.open(f.p) });
      } else {
        if (!cmdOnly) {
          for (const f of fiches) {
            if (ok(R.norm(f.n + ' ' + f.crumbs.join(' ')))) items.push({ icon: 'file', label: f.n, sub: f.crumbs.join(' › '), run: () => R.doc.open(f.p) });
          }
        }
        for (const c of R.cmds) {
          if (c.when && !c.when()) continue;
          if (!cmdOnly && !words.length) continue;
          if (ok(R.norm(c.label))) items.push({ icon: c.icon || 'command', label: c.label, hint: c.key, run: c.run });
        }
        if (!cmdOnly && q.length >= 2) {
          items.push({ icon: 'search', label: 'Chercher « ' + q + ' » dans le contenu des fiches', keep: true, run: () => searchContent(q) });
        }
      }
      items = items.slice(0, 80);
      idx = 0;
      draw();
    }
    async function searchContent(q) {
      try {
        const res = await R.apiJson('search', { q });
        const set = new Set(res.results);
        results = fiches.filter(f => set.has(f.p));
        input.placeholder = results.length + ' fiche(s) contenant « ' + q + ' »';
        input.value = '';
        compute();
      } catch (e) { U.toast('Recherche impossible : ' + e.message); }
    }

    input.addEventListener('input', () => { results = null; compute(); });
    input.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown') { e.preventDefault(); idx = Math.min(items.length - 1, idx + 1); mark(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); idx = Math.max(0, idx - 1); mark(); }
      else if (e.key === 'Enter') { e.preventDefault(); run(items[idx]); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    });
    back.addEventListener('pointerdown', e => { if (e.target === back) close(); });
    compute();
    input.focus();
  };
})();
