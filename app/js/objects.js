'use strict';
// Objets (zones de texte, images, graphiques, dessins, formules centrées, pièces jointes) :
// sélection, déplacement, redimensionnement, et import de fichiers.
//
// Un objet est soit « dans le texte » (enfant de .body, il pousse le texte), soit « libre »
// (classe .free, enfant de .layer, positionné où l'on veut sur la page).
(function () {
  const pagesEl = $('#pages');
  const D = R.doc;
  const S = R.sel = { cur: null };
  const O = R.obj = {};
  const F = R.files = {};

  const HANDLES = { img: ['se'], text: ['e'], graph: ['e', 's', 'se'], draw: ['e', 's', 'se'], math: [], file: [] };
  const bar = R.el('div', { class: 'sel-bar' });
  const box = R.el('div', { id: 'selbox' }, bar,
    R.el('div', { class: 'sel-h', data: { h: 'e' } }),
    R.el('div', { class: 'sel-h', data: { h: 's' } }),
    R.el('div', { class: 'sel-h', data: { h: 'se' } }));
  box.addEventListener('mousedown', e => e.preventDefault());

  let editingText = null;
  let placing = null;

  O.make = (type, ...kids) => R.el('div', { class: 'obj', 'data-type': type, contenteditable: 'false' }, ...kids);

  // ---------- Sélection ----------
  S.set = function (o) {
    if (S.cur !== o) {
      S.cur = o;
      buildBar(o);
      const hs = HANDLES[o.dataset.type] || [];
      for (const h of box.querySelectorAll('.sel-h')) h.hidden = !hs.includes(h.dataset.h);
    }
    const ae = document.activeElement;
    if (ae && ae !== document.body && pagesEl.contains(ae)) ae.blur();
    getSelection().removeAllRanges();
    S.update();
  };
  S.clear = function () {
    if (!S.cur) return;
    S.cur = null;
    box.remove();
  };
  S.update = function () {
    const o = S.cur;
    if (!o) return;
    if (!o.isConnected) { S.clear(); return; }
    const page = o.closest('.page');
    if (box.parentNode !== page) page.append(box);
    const pr = page.getBoundingClientRect(), r = o.getBoundingClientRect(), z = R.zoom;
    const left = (r.left - pr.left) / z, top = (r.top - pr.top) / z;
    box.style.left = left + 'px';
    box.style.top = top + 'px';
    box.style.width = r.width / z + 'px';
    box.style.height = r.height / z + 'px';
    box.classList.toggle('below', top < 48);
    box.classList.remove('alignr');
    box.classList.toggle('alignr', left + bar.offsetWidth > page.clientWidth - 6);
  };

  function buildBar(o) {
    const t = o.dataset.type, free = o.classList.contains('free');
    bar.textContent = '';
    const add = (icon, title, fn, on, cls) => bar.append(R.el('button', {
      class: 'ib' + (on ? ' on' : '') + (cls ? ' ' + cls : ''), title, html: R.icon(icon, 15),
      onclick: e => { e.stopPropagation(); fn(); }
    }));
    const again = fn => () => { fn(); if (o.isConnected) { buildBar(o); S.update(); } };
    if (t === 'text' || t === 'math' || t === 'graph' || t === 'draw') add('pen', 'Modifier (double-clic)', () => O.edit(o));
    if (t === 'file' || o.dataset.file) add('open', 'Ouvrir le fichier d\'origine', () => O.openFile(o));
    add(free ? 'inline' : 'move', free ? 'Replacer dans le texte' : 'Rendre libre : déplaçable partout sur la page', again(() => O.toggleFree(o)));
    if (!free) {
      const a = o.dataset.align || 'left';
      add('alignL', 'À gauche', again(() => O.align(o, 'left')), a === 'left');
      add('alignC', 'Au centre', again(() => O.align(o, 'center')), a === 'center');
      add('alignR', 'À droite', again(() => O.align(o, 'right')), a === 'right');
      add('up', 'Monter', again(() => O.shift(o, -1)));
      add('downArrow', 'Descendre', again(() => O.shift(o, 1)));
    }
    if (t === 'img') add('contrast', 'Noir et blanc', again(() => O.toggleAttr(o, 'bw')), o.hasAttribute('data-bw'));
    if (t === 'text') add('frame', 'Cadre', again(() => O.toggleAttr(o, 'frame')), o.hasAttribute('data-frame'));
    add('copy', 'Dupliquer (Ctrl+D)', () => O.duplicate(o));
    add('trash', 'Supprimer (Suppr)', () => O.remove(o), false, 'del');
  }

  // ---------- Actions ----------
  function changed(o) {
    const page = o.closest('.page');
    if (o.classList.contains('free')) D.touch(page); else D.reflow(page);
    R.hist.commit();
    S.update();
  }

  O.edit = function (o) {
    const t = o.dataset.type;
    if (t === 'text') O.editText(o);
    else if (t === 'math') R.math.edit(o.querySelector('.math'));
    else if (t === 'graph') R.graph.edit(o);
    else if (t === 'draw') R.draw.start(o);
    else if (t === 'file') O.openFile(o);
  };

  O.openFile = function (o) {
    if (!o.dataset.file) return;
    R.api('open', { path: D.path + '/assets/' + o.dataset.file }).catch(e => R.ui.toast(e.message, 4000));
  };

  O.remove = function (o) {
    const page = o.closest('.page');
    S.clear();
    o.remove();
    D.reflow(page);
    R.hist.commit();
  };

  O.duplicate = function (o) {
    const c = o.cloneNode(true);
    c.classList.remove('editing');
    if (o.classList.contains('free')) {
      c.style.left = (o.offsetLeft + 16) + 'px';
      c.style.top = (o.offsetTop + 16) + 'px';
    }
    o.after(c);
    changed(c);
    S.set(c);
  };

  O.align = function (o, a) {
    if (a === 'left') delete o.dataset.align; else o.dataset.align = a;
    changed(o);
  };

  O.toggleAttr = function (o, name) {
    if (o.hasAttribute('data-' + name)) o.removeAttribute('data-' + name); else o.setAttribute('data-' + name, '1');
    changed(o);
  };

  O.shift = function (o, dir) {
    const sib = dir < 0 ? o.previousElementSibling : o.nextElementSibling;
    if (!sib) return;
    if (dir < 0) sib.before(o); else sib.after(o);
    changed(o);
    o.scrollIntoView({ block: 'nearest' });
  };

  // Bascule « dans le texte » <-> « libre ».
  O.toggleFree = function (o) {
    const page = o.closest('.page'), body = D.bodyOf(page), z = R.zoom;
    if (o.classList.contains('free')) {
      const y = o.offsetTop - body.offsetTop;
      let ref = null;
      for (const c of body.children) {
        if (c.offsetTop + c.offsetHeight / 2 > y) { ref = c; break; }
      }
      o.classList.remove('free');
      o.style.left = '';
      o.style.top = '';
      body.insertBefore(o, ref);
      if (!o.nextElementSibling) o.after(R.el('p', null, R.el('br')));
    } else {
      const pr = page.getBoundingClientRect(), r = o.getBoundingClientRect();
      o.style.width = Math.round(r.width / z) + 'px';
      o.style.left = Math.round((r.left - pr.left) / z) + 'px';
      o.style.top = Math.round((r.top - pr.top) / z) + 'px';
      o.style.marginBottom = '';
      delete o.dataset.snap;
      delete o.dataset.align;
      o.classList.add('free');
      D.layerOf(page).append(o);
    }
    D.reflow(page);
    R.hist.commit();
  };

  O.insertFlow = function (o) {
    const info = R.ed.insertBlock(o);
    D.reflow(info.page);
    R.hist.commit();
    return info;
  };

  O.insertFree = function (o, page, x, y) {
    page = page || D.currentPage();
    o.classList.add('free');
    D.layerOf(page).append(o);
    if (x == null) {
      const pr = page.getBoundingClientRect(), sr = $('#scroll').getBoundingClientRect(), z = R.zoom;
      x = (page.clientWidth - o.offsetWidth) / 2;
      y = R.clamp(((sr.top + sr.height / 2) - pr.top) / z - o.offsetHeight / 2, 20, page.clientHeight - o.offsetHeight - 20);
    }
    o.style.left = Math.round(R.clamp(x, 0, page.clientWidth - 30)) + 'px';
    o.style.top = Math.round(R.clamp(y, 0, page.clientHeight - 30)) + 'px';
    D.touch(page);
    R.hist.commit();
    S.set(o);
  };

  // ---------- Zones de texte ----------
  O.editText = function (o) {
    if (editingText && editingText !== o) O.finishText();
    S.clear();
    editingText = o;
    o.classList.add('editing');
    const tb = o.firstElementChild;
    tb.contentEditable = 'true';
    D.caretTo(tb.lastElementChild || tb, true);
  };

  O.finishText = function () {
    const o = editingText;
    if (!o) return;
    editingText = null;
    o.classList.remove('editing');
    const tb = o.firstElementChild;
    if (tb) tb.removeAttribute('contenteditable');
    const page = o.closest('.page');
    if (!page) return;
    if (!tb || (!tb.textContent.trim() && !tb.querySelector('.math, img'))) o.remove();
    if (o.classList.contains('free')) D.touch(page); else D.reflow(page);
    R.hist.commit();
  };

  function pagePoint(e, page) {
    const pr = page.getBoundingClientRect();
    return { x: (e.clientX - pr.left) / R.zoom, y: (e.clientY - pr.top) / R.zoom };
  }

  // Crée une zone de texte libre, calée sur la ligne cliquée.
  function createTextAt(page, pt) {
    const lh = D.lineHeight(), body = D.bodyOf(page);
    const top = body.offsetTop;
    const inLines = pt.y >= top && pt.y <= top + body.offsetHeight;
    const y = inLines ? top + Math.floor((pt.y - top) / lh) * lh : pt.y - lh / 2;
    const o = O.make('text', R.el('div', { class: 'tb' }, R.el('p', null, R.el('br'))));
    o.classList.add('free');
    const x = R.clamp(pt.x - 4, 2, page.clientWidth - 60);
    o.style.left = Math.round(x) + 'px';
    o.style.top = Math.round(y) + 'px';
    o.style.width = Math.round(Math.max(56, Math.min(260, page.clientWidth - x - 8))) + 'px';
    D.layerOf(page).append(o);
    D.touch(page);
    O.editText(o);
  }

  // Mode « cliquez où vous voulez ».
  O.place = function (kind) {
    if (!D.path) return;
    placing = kind;
    pagesEl.classList.add('placing');
    R.ui.toast('Cliquez sur la page, à l\'endroit voulu (Échap pour annuler)', 4000);
  };
  function endPlace() {
    placing = null;
    pagesEl.classList.remove('placing');
  }

  // ---------- Souris ----------
  function startDrag(e, o) {
    const z = R.zoom, sx = e.clientX, sy = e.clientY, ox = o.offsetLeft, oy = o.offsetTop;
    const page = o.closest('.page');
    const lh = D.lineHeight(), bodyTop = D.bodyOf(page).offsetTop;
    const isText = o.dataset.type === 'text';
    let moved = false;
    function move(ev) {
      const dx = (ev.clientX - sx) / z, dy = (ev.clientY - sy) / z;
      if (!moved && Math.abs(dx) + Math.abs(dy) < 3) return;
      moved = true;
      let x = R.clamp(ox + dx, -o.offsetWidth + 24, page.clientWidth - 24);
      let y = R.clamp(oy + dy, -o.offsetHeight + 16, page.clientHeight - 16);
      if (isText && !ev.altKey) y = bodyTop + Math.round((y - bodyTop) / lh) * lh;   // sur les lignes (Alt : libre)
      o.style.left = Math.round(x) + 'px';
      o.style.top = Math.round(y) + 'px';
      S.update();
    }
    function up(ev) {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
      if (!moved) return;
      // Lâché sur une autre page : l'objet change de page.
      const under = document.elementsFromPoint(ev.clientX, ev.clientY).find(n => n.classList && n.classList.contains('page'));
      if (under && under !== page) {
        const r = o.getBoundingClientRect(), nr = under.getBoundingClientRect();
        D.layerOf(under).append(o);
        o.style.left = Math.round(R.clamp((r.left - nr.left) / z, 0, under.clientWidth - 24)) + 'px';
        o.style.top = Math.round(R.clamp((ev.clientY - nr.top) / z - 10, 0, under.clientHeight - 24)) + 'px';
        D.touch(under);
      }
      D.touch(page);
      R.hist.commit();
      S.update();
    }
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  }

  function startResize(e, h) {
    const o = S.cur;
    if (!o) return;
    e.preventDefault();
    const z = R.zoom, sx = e.clientX, sy = e.clientY, sw = o.offsetWidth, sh = o.offsetHeight;
    const type = o.dataset.type, ratio = sh / sw;
    const page = o.closest('.page');
    const maxW = o.classList.contains('free') ? page.clientWidth : D.bodyOf(page).clientWidth;
    let raf = 0;
    function move(ev) {
      const dx = (ev.clientX - sx) / z, dy = (ev.clientY - sy) / z;
      let w = sw + (h.includes('e') ? dx : 0), hh = sh + (h.includes('s') ? dy : 0);
      if (type === 'img') {
        if (Math.abs(dy * (1 / ratio)) > Math.abs(dx)) w = sw + dy / ratio;
        o.style.width = Math.round(R.clamp(w, 30, maxW)) + 'px';
      } else if (type === 'text') {
        o.style.width = Math.round(R.clamp(w, 40, maxW)) + 'px';
      } else {
        o.style.width = Math.round(R.clamp(w, 60, maxW)) + 'px';
        o.style.height = Math.round(Math.max(40, hh)) + 'px';
        if (type === 'graph' && !raf) raf = requestAnimationFrame(() => { raf = 0; R.graph.render(o); });
      }
      S.update();
    }
    function up() {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
      if (type === 'graph') R.graph.render(o);
      changed(o);
    }
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  }

  pagesEl.addEventListener('mousedown', e => {
    if (e.button !== 0) return;
    if (placing) { e.preventDefault(); return; }
    const o = e.target.closest('.obj');
    // Pas de curseur texte ni de sélection quand on manipule un objet ou qu'on dessine.
    if (o && (!o.classList.contains('editing') || o.dataset.type === 'draw')) e.preventDefault();
  });

  pagesEl.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    if (e.target.closest('#selbox')) {
      const h = e.target.closest('.sel-h');
      if (h) startResize(e, h.dataset.h);
      return;
    }
    if (e.target.closest('.page-ui')) return;
    const page = e.target.closest('.page');
    const o = e.target.closest('.obj');
    if (editingText && o !== editingText) O.finishText();
    if (R.draw.active) {
      if (o === R.draw.active) return;
      R.draw.stop();
    }
    if (placing) {
      const kind = placing;
      endPlace();
      if (page && kind === 'text') createTextAt(page, pagePoint(e, page));
      return;
    }
    if (!o || !o.isConnected) { S.clear(); return; }
    if (o.classList.contains('editing')) return;
    S.set(o);
    if (o.classList.contains('free')) startDrag(e, o);
  });

  // Clic dans le fond gris, hors des pages : on termine ce qui est en cours.
  $('#scroll').addEventListener('pointerdown', e => {
    if (e.target.closest('.page')) return;
    if (editingText) O.finishText();
    if (R.draw.active) R.draw.stop();
    if (placing) endPlace();
    S.clear();
  });

  pagesEl.addEventListener('dblclick', e => {
    const o = e.target.closest('.obj');
    if (o) {
      if (!o.classList.contains('editing')) O.edit(o);
      return;
    }
    // Double-clic dans une marge : nouvelle zone de texte à cet endroit.
    const page = e.target.closest('.page');
    if (page && !e.target.closest('.body, .page-ui, #selbox')) createTextAt(page, pagePoint(e, page));
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && placing) { endPlace(); return; }
    const o = S.cur;
    if (!o) return;
    if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
    if ($('.modal-back, .pal-back')) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); O.remove(o); }
    else if (e.key === 'Escape') S.clear();
    else if (e.key === 'Enter') { e.preventDefault(); O.edit(o); }
    else if (e.ctrlKey && e.key.toLowerCase() === 'd') { e.preventDefault(); O.duplicate(o); }
    else if (e.key.startsWith('Arrow') && o.classList.contains('free')) {
      e.preventDefault();
      const step = e.shiftKey ? 10 : 1;
      if (e.key === 'ArrowLeft') o.style.left = (o.offsetLeft - step) + 'px';
      else if (e.key === 'ArrowRight') o.style.left = (o.offsetLeft + step) + 'px';
      else if (e.key === 'ArrowUp') o.style.top = (o.offsetTop - step) + 'px';
      else o.style.top = (o.offsetTop + step) + 'px';
      D.touch(o.closest('.page'));
      S.update();
    }
  });

  // ---------- Import de fichiers ----------
  const filein = $('#filein');
  F.pick = function (accept) {
    if (!D.path) return;
    filein.accept = accept || '';
    filein.value = '';
    filein.click();
  };
  filein.addEventListener('change', () => {
    const files = Array.from(filein.files);
    if (files.length) F.import(files);
  });

  // Enregistre un fichier dans le dossier assets de la fiche ; renvoie son nom.
  F.saveAsset = async function (data, name) {
    const dot = name.lastIndexOf('.');
    const ext = dot > 0 ? name.slice(dot).toLowerCase().replace(/[^.a-z0-9]/g, '').slice(0, 8) : '';
    const stem = R.norm(dot > 0 ? name.slice(0, dot) : name).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'fichier';
    const fn = stem + '-' + R.uid() + ext;
    const buf = data instanceof Blob ? await data.arrayBuffer() : data;
    await R.api('write', { path: D.path + '/assets/' + fn }, buf);
    return fn;
  };

  // Les photos sont réduites (1600 px max) : fiches plus légères, affichage plus fluide.
  async function prepImage(file) {
    const name = file.name || 'image.png';
    if (file.type === 'image/svg+xml' || file.type === 'image/gif') return { blob: file, name, w: 400, h: 0 };
    const bmp = await createImageBitmap(file);
    let w = bmp.width, h = bmp.height, blob = file, outName = name;
    const MAX = 1600;
    if (file.size > 350000 || Math.max(w, h) > MAX) {
      const s = Math.min(1, MAX / Math.max(w, h));
      const c = new OffscreenCanvas(Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s)));
      const g = c.getContext('2d');
      const png = file.type === 'image/png';
      if (!png) { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
      g.drawImage(bmp, 0, 0, c.width, c.height);
      const out = await c.convertToBlob(png ? { type: 'image/png' } : { type: 'image/jpeg', quality: 0.85 });
      if (s < 1 || out.size < file.size) {
        blob = out;
        outName = name.replace(/\.[^.]+$/, '') + (png ? '.png' : '.jpg');
        w = c.width;
        h = c.height;
      }
    }
    bmp.close();
    return { blob, name: outName, w, h };
  }

  function imageObj(fn, w, h, displayW) {
    const img = R.el('img', { src: D.assetBase + fn, alt: '', draggable: 'false' });
    if (w && h) { img.setAttribute('width', w); img.setAttribute('height', h); }
    const o = O.make('img', img);
    o.style.width = Math.round(displayW) + 'px';
    return o;
  }

  async function addImage(file, at) {
    const p = await prepImage(file);
    const fn = await F.saveAsset(p.blob, p.name);
    const page = at ? at.page : D.currentPage();
    const bw = D.bodyOf(page).clientWidth;
    const o = imageObj(fn, p.w, p.h, Math.min(p.w || 400, bw * 0.7));
    if (at) O.insertFree(o, at.page, at.x - 20, at.y - 20);
    else { o.dataset.align = 'center'; O.insertFlow(o); S.set(o); }
  }

  function parsePages(text, n) {
    const out = [];
    for (const part of String(text).split(/[,; ]+/)) {
      const m = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(part.trim());
      if (!m) continue;
      const a = R.clamp(+m[1], 1, n), b = R.clamp(m[2] ? +m[2] : +m[1], 1, n);
      for (let i = Math.min(a, b); i <= Math.max(a, b); i++) if (!out.includes(i)) out.push(i);
    }
    return out;
  }

  async function addPdf(file) {
    R.ui.toast('Lecture du PDF…', 8000);
    await R.loadScript('vendor/pdfjs/pdf.min.js');
    const lib = window.pdfjsLib;
    lib.GlobalWorkerOptions.workerSrc = 'vendor/pdfjs/pdf.worker.min.js';
    const buf = await file.arrayBuffer();
    const orig = await F.saveAsset(buf.slice(0), file.name || 'document.pdf');
    const pdf = await lib.getDocument({ data: buf }).promise;
    try {
      const n = pdf.numPages;
      let list = [1];
      if (n > 1) {
        const ans = await R.ui.prompt('Ce PDF contient ' + n + ' pages. Lesquelles insérer ?', '1-' + Math.min(n, 10), 'ex. 1-3, 5', 'Insérer');
        if (!ans) return;
        list = parsePages(ans, n);
        if (!list.length) return;
      }
      const bw = D.bodyOf(D.currentPage()).clientWidth;
      for (const i of list) {
        R.ui.toast('Import du PDF : page ' + i + ' / ' + n, 8000);
        const pg = await pdf.getPage(i);
        const base = pg.getViewport({ scale: 1 });
        const vp = pg.getViewport({ scale: Math.min(2.2, 1300 / base.width) });
        const c = document.createElement('canvas');
        c.width = Math.round(vp.width);
        c.height = Math.round(vp.height);
        const g = c.getContext('2d');
        g.fillStyle = '#fff';
        g.fillRect(0, 0, c.width, c.height);
        await pg.render({ canvasContext: g, viewport: vp }).promise;
        const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.84));
        const fn = await F.saveAsset(blob, (file.name || 'document').replace(/\.pdf$/i, '') + '-p' + i + '.jpg');
        const o = imageObj(fn, c.width, c.height, bw);
        o.dataset.file = orig;
        o.dataset.align = 'center';
        const info = O.insertFlow(o);
        D.caretTo(info.after, false);
        c.width = c.height = 0;
      }
      R.ui.toast(list.length > 1 ? list.length + ' pages insérées' : 'PDF inséré');
    } finally {
      pdf.destroy();
    }
  }

  async function addFile(file, at) {
    const fn = await F.saveAsset(file, file.name || 'fichier');
    const o = O.make('file', R.el('span', { html: R.icon('clip', 14), style: { display: 'inline-flex' } }), R.el('span', { text: file.name }));
    o.dataset.file = fn;
    if (at) O.insertFree(o, at.page, at.x - 10, at.y - 10); else O.insertFlow(o);
  }

  F.import = async function (files, at) {
    if (!D.path) return;
    for (const f of files) {
      try {
        if (f.type.startsWith('image/')) await addImage(f, at);
        else if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) await addPdf(f);
        else await addFile(f, at);
        if (at) at = { page: at.page, x: at.x + 24, y: at.y + 24 };
      } catch (e) {
        R.ui.toast('Import impossible (' + (f.name || 'fichier') + ') : ' + e.message, 5000);
      }
    }
  };
})();
