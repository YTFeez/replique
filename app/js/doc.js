'use strict';
// La fiche ouverte : pages, enregistrement automatique, historique (annuler/rétablir), pagination.
//
// Une fiche est un dossier « Nom.fiche » contenant fiche.json et un sous-dossier assets (images, PDF…).
// Chaque page a deux zones : .body (texte qui s'enchaîne) et .layer (objets posés librement).
(function () {
  const pagesEl = $('#pages');
  const D = R.doc = { path: null, meta: { paper: 'lignes', font: 'sans', tone: 'nb', ink: '#111111', accent: '#1d4ed8' }, dirty: false, assetBase: '' };
  const H = R.hist = { stack: [], idx: -1 };
  let firstSave = true;
  let saveChain = Promise.resolve();

  D.pages = () => Array.from(pagesEl.children).filter(n => n.classList.contains('page'));
  D.bodyOf = page => page.children[1];
  D.layerOf = page => page.children[2];
  D.lineHeight = () => parseFloat(getComputedStyle(pagesEl).getPropertyValue('--lh')) || 30;

  // ---------- Construction / sérialisation d'une page ----------
  function hydrate(target, html) {
    const t = document.createElement('template');
    t.innerHTML = html || '';
    for (const n of t.content.querySelectorAll('script,iframe,object,embed,link,meta,style,form')) n.remove();
    for (const n of t.content.querySelectorAll('*')) {
      for (const a of Array.from(n.attributes)) if (a.name.startsWith('on')) n.removeAttribute(a.name);
      const src = n.getAttribute('src');
      if (src && src.startsWith('@/')) n.setAttribute('src', D.assetBase + src.slice(2));
    }
    target.replaceChildren(t.content);
  }

  D.buildPage = function (pg) {
    const page = R.el('section', { class: 'page' + (pg.a ? ' auto' : '') },
      R.el('div', { class: 'rules' }),
      R.el('div', { class: 'body', contenteditable: 'true' }),
      R.el('div', { class: 'layer' }),
      R.el('div', { class: 'page-ui' },
        R.el('button', { title: 'Ajouter une page après', data: { act: 'addpage' }, html: R.icon('plus', 14) }),
        R.el('button', { title: 'Supprimer cette page', data: { act: 'delpage' }, html: R.icon('trash', 14) })));
    hydrate(page.children[1], pg.b);
    hydrate(page.children[2], pg.l);
    return page;
  };

  function cleanHTML(root) {
    const c = root.cloneNode(true);
    for (const m of c.querySelectorAll('.math')) m.textContent = '';   // re-rendu à l'ouverture
    for (const n of c.querySelectorAll('[src]')) {
      const s = n.getAttribute('src');
      if (s.startsWith(D.assetBase)) n.setAttribute('src', '@/' + s.slice(D.assetBase.length));
    }
    for (const n of c.querySelectorAll('.editing')) n.classList.remove('editing');
    for (const n of c.querySelectorAll('.tb[contenteditable]')) n.removeAttribute('contenteditable');
    return c.innerHTML;
  }

  function serPage(page) {
    if (page._ser) return page._ser;
    const o = { b: cleanHTML(page.children[1]), l: cleanHTML(page.children[2]) };
    if (page.classList.contains('auto')) o.a = 1;
    return page._ser = JSON.stringify(o);
  }

  // À appeler après toute modification du contenu d'une page.
  D.touch = function (page) {
    if (page) page._ser = null;
    if (!D.path) return;
    D.dirty = true;
    setStatus('dirty');
    saveLater();
    H.later();
  };

  // ---------- Enregistrement ----------
  function setStatus(s) {
    const el = $('#status');
    el.classList.toggle('err', s === 'error');
    el.textContent = s === 'dirty' ? 'Modifié' : s === 'saved' ? 'Enregistré' : s === 'error' ? 'Enregistrement impossible' : '';
  }

  function doSave() {
    if (!D.path || !D.dirty) return Promise.resolve();
    const path = D.path;
    D.dirty = false;
    const json = '{"v":1,"paper":' + JSON.stringify(D.meta.paper) + ',"font":' + JSON.stringify(D.meta.font)
      + ',"tone":' + JSON.stringify(D.meta.tone || 'nb')
      + ',"ink":' + JSON.stringify(D.meta.ink || '#111111')
      + ',"accent":' + JSON.stringify(D.meta.accent || '#1d4ed8')
      + ',"pages":[' + D.pages().map(serPage).join(',') + ']}';
    return R.api('write', { path: path + '/fiche.json', bak: firstSave ? 1 : null }, json).then(() => {
      firstSave = false;
      if (!D.dirty && D.path === path) setStatus('saved');
    }, e => {
      if (D.path === path) { D.dirty = true; setStatus('error'); }
      R.ui.toast('Enregistrement impossible : ' + e.message, 5000);
    });
  }
  const saveLater = R.debounce(() => { saveChain = saveChain.then(doSave); }, 1500);
  D.flush = function () {
    saveLater.cancel();
    saveChain = saveChain.then(doSave);
    return saveChain;
  };

  // ---------- Ouverture / fermeture ----------
  function resetView() {
    if (R.sel) R.sel.clear();
    if (R.draw) R.draw.stop();
    if (R.math && R.math.close) R.math.close();
    if (R.ed) R.ed.lastRange = null;
  }

  D.open = async function (path) {
    if (path === D.path) return;
    await D.flush();
    let data;
    try { data = await R.apiJson('read', { path: path + '/fiche.json' }); }
    catch (e) { R.ui.toast('Impossible d\'ouvrir cette fiche : ' + e.message, 4000); return; }
    resetView();
    D.path = path;
    D.dirty = false;
    firstSave = true;
    D.assetBase = '/lib/' + R.urlPath(path) + '/assets/';
    D.meta = readMeta(data);
    const pages = Array.isArray(data.pages) && data.pages.length ? data.pages : [{ b: '<p><br></p>', l: '' }];
    pagesEl.replaceChildren(...pages.map(D.buildPage));
    document.body.classList.remove('nodoc');
    pagesEl.getBoundingClientRect();
    const restyle = applyMeta();
    $('#scroll').scrollTop = 0;
    R.math.renderAll(pagesEl);
    H.reset();
    setStatus('');
    if (restyle) {
      D.dirty = true;
      setStatus('dirty');
      saveLater();
    }
    R.store.set('last', path);
    D.onChange();
  };

  D.close = async function () {
    if (!D.path) return;
    await D.flush();
    resetView();
    D.path = null;
    pagesEl.replaceChildren();
    document.body.classList.add('nodoc');
    setStatus('');
    R.store.set('last', null);
    D.onChange();
  };

  D.onChange = function () { /* défini dans main.js : fil d'Ariane, titre, arbre */ };

  function normHex(v) {
    if (typeof v !== 'string') return '';
    const s = v.trim().toLowerCase();
    if (/^#[0-9a-f]{6}$/.test(s)) return s;
    if (/^#[0-9a-f]{3}$/.test(s)) return '#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
    return '';
  }
  function readMeta(data) {
    data = data || {};
    return {
      paper: data.paper || 'lignes',
      font: data.font || 'sans',
      tone: data.tone === 'couleur' ? 'couleur' : 'nb',
      ink: normHex(data.ink) || '#111111',
      accent: normHex(data.accent) || '#1d4ed8'
    };
  }
  // Les traits noirs suivent la couleur des graphiques. Le gris choisi au dessin reste gris.
  function migrateDraw() {
    let n = 0;
    for (const el of pagesEl.querySelectorAll('.obj[data-type="draw"] [stroke]')) {
      const s = (el.getAttribute('stroke') || '').replace(/\s/g, '').toLowerCase();
      if (s === '#111' || s === '#111111' || s === '#000' || s === '#000000' || s === 'black') {
        el.setAttribute('stroke', 'currentColor');
        n++;
      }
    }
    return n;
  }
  function applyMeta() {
    const m = D.meta;
    const tone = m.tone === 'couleur' ? 'couleur' : 'nb';
    pagesEl.className = 'paper-' + (m.paper || 'lignes') + ' font-' + (m.font || 'sans') + ' tone-' + tone;
    pagesEl.style.setProperty('--ink', tone === 'couleur' ? (m.ink || '#111111') : '#111111');
    pagesEl.style.setProperty('--accent', tone === 'couleur' ? (m.accent || '#1d4ed8') : '#111111');
    const draws = migrateDraw();
    const graphs = R.graph && R.graph.refreshAll ? R.graph.refreshAll() : false;
    return !!(draws || graphs);
  }
  D.setMeta = function (key, value) {
    if (!D.path || D.meta[key] === value) return;
    D.meta[key] = value;
    applyMeta();
    R.store.set('def.' + key, value);
    if (key === 'paper' || key === 'font') D.reflowAll();
    for (const p of D.pages()) p._ser = null;
    D.touch(null);
    H.commit();
    if (R.sel) R.sel.update();
  };
  // Aperçu immédiat, sans enregistrer (fenêtre des couleurs).
  D.previewLook = function (patch) {
    if (!D.path) return;
    if (patch.ink) patch = Object.assign({}, patch, { ink: normHex(patch.ink) || D.meta.ink });
    if (patch.accent) patch = Object.assign({}, patch, { accent: normHex(patch.accent) || D.meta.accent });
    Object.assign(D.meta, patch);
    applyMeta();
  };
  D.setLook = function (patch) {
    if (!D.path) return;
    const next = Object.assign({}, patch);
    if (next.ink) next.ink = normHex(next.ink) || D.meta.ink;
    if (next.accent) next.accent = normHex(next.accent) || D.meta.accent;
    const keys = Object.keys(next).filter(k => D.meta[k] !== next[k]);
    if (!keys.length) return;
    for (const k of keys) { D.meta[k] = next[k]; R.store.set('def.' + k, next[k]); }
    applyMeta();
    for (const p of D.pages()) p._ser = null;
    D.touch(null);
    H.commit();
    if (R.sel) R.sel.update();
  };

  // Recalcule toute la mise en page (changement de papier ou d'écriture).
  D.reflowAll = function () {
    let p = D.pages()[0];
    while (p) {
      D.snap(p);
      D.paginate(p);
      D.pullUp(p);
      p._ser = null;
      p = p.nextElementSibling;
    }
  };

  D.newFicheJson = function (title) {
    return JSON.stringify({
      v: 1, paper: R.store.get('def.paper', 'lignes'), font: R.store.get('def.font', 'sans'),
      tone: R.store.get('def.tone', 'nb'), ink: R.store.get('def.ink', '#111111'), accent: R.store.get('def.accent', '#1d4ed8'),
      pages: [{ b: '<h1>' + R.esc(title) + '</h1><p><br></p>', l: '' }]
    });
  };

  // ---------- Curseur ----------
  function getCaret() {
    const sel = getSelection();
    if (!sel.rangeCount) return null;
    const n = sel.focusNode;
    const host = R.elOf(n);
    const body = host && host.closest('.body');
    if (!body || !pagesEl.contains(body)) return null;
    const path = [];
    let c = n;
    while (c !== body) {
      path.unshift(Array.prototype.indexOf.call(c.parentNode.childNodes, c));
      c = c.parentNode;
    }
    return { pi: D.pages().indexOf(body.parentNode), path, off: sel.focusOffset };
  }

  function setCaret(c) {
    if (!c) return;
    const page = D.pages()[c.pi];
    if (!page) return;
    const body = D.bodyOf(page);
    let n = body, off = c.off;
    for (const i of c.path) {
      if (!n.childNodes[i]) { off = n.childNodes.length; break; }
      n = n.childNodes[i];
    }
    try {
      const max = n.nodeType === 3 ? n.data.length : n.childNodes.length;
      const r = document.createRange();
      r.setStart(n, Math.min(off, max));
      r.collapse(true);
      body.focus({ preventScroll: true });
      const sel = getSelection();
      sel.removeAllRanges();
      sel.addRange(r);
      const el = R.elOf(n);
      if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
    } catch (e) { /* position devenue invalide */ }
  }

  D.caretTo = function (node, atEnd) {
    const host = R.elOf(node).closest('.body, .tb');
    const r = document.createRange();
    r.selectNodeContents(node);
    r.collapse(!atEnd);
    if (host) host.focus({ preventScroll: true });
    const sel = getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
  };

  // ---------- Historique ----------
  function snapshot() { return { pages: D.pages().map(serPage), caret: getCaret() }; }
  function samePages(a, b) { return a.length === b.length && a.every((s, i) => s === b[i]); }

  H.record = function () {
    if (!D.path) return;
    const s = snapshot();
    const cur = H.stack[H.idx];
    if (cur && samePages(cur.pages, s.pages)) { if (s.caret) cur.caret = s.caret; return; }
    H.stack.length = H.idx + 1;
    H.stack.push(s);
    if (H.stack.length > 100) H.stack.shift();
    H.idx = H.stack.length - 1;
  };
  H.later = R.debounce(H.record, 450);
  H.commit = function () { H.later.cancel(); H.record(); };
  H.reset = function () { H.later.cancel(); H.stack = []; H.idx = -1; H.record(); };

  function restore(s) {
    resetView();
    const cur = D.pages();
    for (let i = 0; i < s.pages.length; i++) {
      const old = cur[i];
      if (old && serPage(old) === s.pages[i]) continue;
      const np = D.buildPage(JSON.parse(s.pages[i]));
      np._ser = s.pages[i];
      if (old) old.replaceWith(np); else pagesEl.append(np);
      R.math.renderAll(np);
    }
    for (let i = s.pages.length; i < cur.length; i++) cur[i].remove();
    setCaret(s.caret);
    D.dirty = true;
    setStatus('dirty');
    saveLater();
  }
  H.undo = function () {
    if (!D.path) return;
    H.commit();
    if (H.idx <= 0) return;
    H.idx--;
    restore(H.stack[H.idx]);
  };
  H.redo = function () {
    if (!D.path) return;
    H.commit();
    if (H.idx >= H.stack.length - 1) return;
    H.idx++;
    restore(H.stack[H.idx]);
  };

  // ---------- Pagination ----------
  // Déplace un bloc en conservant le curseur s'il s'y trouve.
  function moveNode(node, target, before) {
    const sel = getSelection();
    let saved = null;
    if (sel.rangeCount && node.contains(sel.anchorNode)) saved = [sel.anchorNode, sel.anchorOffset, sel.focusNode, sel.focusOffset];
    target.insertBefore(node, before || null);
    if (saved) {
      try {
        target.focus({ preventScroll: true });
        sel.setBaseAndExtent(saved[0], saved[1], saved[2], saved[3]);
        const el = R.elOf(saved[0]);
        if (el) el.scrollIntoView({ block: 'nearest' });
      } catch (e) { /* sélection non restaurable */ }
    }
  }

  // Coupe un bloc plus haut qu'une page ; renvoie la partie à reporter, ou null.
  function splitBlock(el, body) {
    const limit = body.getBoundingClientRect().bottom;
    const tag = el.tagName;
    if (tag === 'UL' || tag === 'OL' || el.classList.contains('box') || tag === 'TABLE') {
      const holder = tag === 'TABLE' ? el.tBodies[0] : el;
      if (!holder) return null;
      const kids = Array.from(holder.children);
      const i = kids.findIndex(k => k.getBoundingClientRect().bottom > limit + 0.5);
      if (i <= 0) return null;
      const rest = el.cloneNode(false);
      rest.removeAttribute('id');
      let into = rest;
      if (tag === 'TABLE') { into = document.createElement('tbody'); rest.append(into); }
      if (tag === 'OL') rest.setAttribute('start', (parseInt(el.getAttribute('start') || '1', 10)) + i);
      if (el.classList.contains('box')) rest.dataset.label = '';
      for (const k of kids.slice(i)) into.append(k);
      return rest;
    }
    if (el.classList.contains('obj')) return null;
    // Bloc de texte : recherche du premier caractère qui dépasse.
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const r = document.createRange();
    let node;
    while ((node = walker.nextNode())) {
      if (R.elOf(node).closest('.math')) continue;
      const len = node.data.length;
      if (!len) continue;
      r.setStart(node, len - 1); r.setEnd(node, len);
      if (r.getBoundingClientRect().bottom <= limit + 0.5) continue;
      let lo = 0, hi = len - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        r.setStart(node, mid); r.setEnd(node, mid + 1);
        if (r.getBoundingClientRect().bottom > limit + 0.5) hi = mid; else lo = mid + 1;
      }
      // Rien ne tient avant ce caractère : impossible de couper.
      r.setStart(el, 0); r.setEnd(node, lo);
      if (!r.toString().trim() && !r.cloneContents().querySelector('.math')) return null;
      r.setStart(node, lo);
      r.setEndAfter(el.lastChild);
      const rest = el.cloneNode(false);
      rest.append(r.extractContents());
      return rest;
    }
    return null;
  }

  // Reporte sur la page suivante ce qui dépasse en bas de `page` (et ainsi de suite).
  D.paginate = function (page) {
    let guard = 0, moved = false;
    while (page && guard++ < 400) {
      const body = D.bodyOf(page);
      if (body.scrollHeight <= body.clientHeight + 1) break;
      let next = page.nextElementSibling, created = false;
      if (!next || !next.classList.contains('auto')) {
        next = D.buildPage({ b: '', l: '', a: 1 });
        page.after(next);
        created = true;
      }
      const nb = D.bodyOf(next);
      let inner = 0;
      while (body.scrollHeight > body.clientHeight + 1 && inner++ < 300) {
        const last = body.lastElementChild;
        if (!last) break;
        if (body.children.length === 1) {
          const rest = splitBlock(last, body);
          if (!rest) break;
          nb.insertBefore(rest, nb.firstChild);
          break;
        }
        moveNode(last, nb, nb.firstChild);
      }
      page._ser = null;
      next._ser = null;
      moved = true;
      if (!nb.firstChild) { if (created) next.remove(); break; }
      page = next;
    }
    return moved;
  };

  // Remonte sur `page` les blocs de la page suivante (si elle a été créée automatiquement) qui y tiennent.
  D.pullUp = function (page) {
    let guard = 0, changed = false;
    while (page && page.isConnected && guard++ < 400) {
      const next = page.nextElementSibling;
      if (!next || !next.classList.contains('page') || !next.classList.contains('auto')) break;
      const body = D.bodyOf(page), nb = D.bodyOf(next);
      const first = nb.firstElementChild;
      if (!first) {
        if (D.layerOf(next).children.length) break;
        next.remove();
        changed = true;
        continue;
      }
      const last = body.lastElementChild;
      const mb = e => parseFloat(e.style.marginBottom) || 0;
      const used = last ? last.offsetTop + last.offsetHeight + mb(last) : 0;
      if (used + first.offsetHeight + mb(first) > body.clientHeight + 0.5) { page = next; continue; }
      moveNode(first, body, null);
      if (body.scrollHeight > body.clientHeight + 1) {   // estimation trop optimiste : on annule
        moveNode(first, nb, nb.firstChild);
        page = next;
        continue;
      }
      page._ser = null;
      next._ser = null;
      changed = true;
    }
    return changed;
  };

  // Cale sur la grille des lignes les blocs dont la hauteur n'est pas un multiple de la ligne
  // (formules, images, graphiques…), pour que le texte suivant retombe sur les lignes.
  D.snap = function (page) {
    const body = D.bodyOf(page);
    const els = body.querySelectorAll(':scope > .obj, :scope > :has(.math), :scope > [data-snap]');
    if (!els.length) return;
    const lh = D.lineHeight();
    for (const e of els) e.style.marginBottom = '';
    const hs = Array.from(els, e => e.getBoundingClientRect().height / R.zoom);
    els.forEach((e, i) => {
      const rem = hs[i] % lh;
      if (rem > 0.6 && lh - rem > 0.6) { e.style.marginBottom = (lh - rem).toFixed(2) + 'px'; e.dataset.snap = '1'; }
      else {
        delete e.dataset.snap;
        if (!e.getAttribute('style')) e.removeAttribute('style');
      }
    });
  };

  // Enchaînement complet après une modification de structure.
  D.reflow = function (page) {
    if (!page || !page.isConnected) return;
    D.snap(page);
    D.paginate(page);
    D.pullUp(page);
    D.touch(page);
    if (R.sel) R.sel.update();
  };

  // ---------- Pages ----------
  D.currentPage = function () {
    const r = R.ed && R.ed.lastRange;
    if (r && r.startContainer.isConnected) {
      const p = R.elOf(r.startContainer).closest('.page');
      if (p) return p;
    }
    const sc = $('#scroll').getBoundingClientRect();
    const mid = sc.top + sc.height / 2;
    const pages = D.pages();
    for (const p of pages) {
      const pr = p.getBoundingClientRect();
      if (pr.top <= mid && pr.bottom >= mid) return p;
    }
    return pages[pages.length - 1];
  };

  D.addPageAfter = function (page) {
    if (!D.path) return;
    page = page || D.currentPage();
    while (page.nextElementSibling && page.nextElementSibling.classList.contains('auto')) page = page.nextElementSibling;
    const np = D.buildPage({ b: '<p><br></p>', l: '' });
    page.after(np);
    D.touch(np);
    H.commit();
    np.scrollIntoView({ block: 'start' });
    D.caretTo(D.bodyOf(np).firstChild, false);
  };

  D.deletePage = async function (page) {
    const pages = D.pages();
    const empty = !D.bodyOf(page).textContent.trim() && !page.querySelector('.obj, img, table');
    if (!empty && !(await R.ui.confirm('Supprimer cette page ?', 'Son contenu sera supprimé. Vous pourrez annuler avec Ctrl+Z.', 'Supprimer', true))) return;
    R.sel.clear();
    if (pages.length === 1) {
      D.bodyOf(page).innerHTML = '<p><br></p>';
      D.layerOf(page).textContent = '';
      D.touch(page);
    } else {
      const next = page.nextElementSibling;
      if (!page.classList.contains('auto') && next && next.classList.contains('auto')) { next.classList.remove('auto'); next._ser = null; }
      page.remove();
      D.touch(null);
    }
    H.commit();
  };

  // Saut de page à l'endroit du curseur.
  D.pageBreak = function () {
    const c = R.ed.ctx();
    if (!c || !c.inBody || !c.block) return D.addPageAfter();
    const np = D.buildPage({ b: '', l: '' });
    const nb = D.bodyOf(np);
    let n = c.block.nextSibling;
    while (n) { const nx = n.nextSibling; nb.append(n); n = nx; }
    if (!nb.firstChild) nb.innerHTML = '<p><br></p>';
    c.page.after(np);
    D.touch(c.page);
    D.touch(np);
    H.commit();
    D.caretTo(nb.firstChild, false);
    np.scrollIntoView({ block: 'start' });
  };

  // ---------- Zoom ----------
  R.setZoom = function (z) {
    z = R.clamp(Math.round(z * 100) / 100, 0.4, 2.5);
    R.zoom = z;
    pagesEl.style.zoom = z;
    $('#btn-zoom').textContent = Math.round(z * 100) + ' %';
    R.store.set('zoom', z);
    if (R.sel) R.sel.update();
  };
  R.fitZoom = function () {
    const w = $('#scroll').clientWidth - 70;
    R.setZoom(Math.min(1.5, Math.max(0.4, w / 794)));
  };
})();
