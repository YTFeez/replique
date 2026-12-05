'use strict';
// Édition du texte : barre d'outils, mise en forme, raccourcis de saisie, collage, tableaux.
(function () {
  const pagesEl = $('#pages');
  const D = R.doc;
  const E = R.ed = { lastRange: null };
  const elOf = R.elOf;

  const inEditable = n => { const el = elOf(n); return !!(el && pagesEl.contains(el) && el.closest('.body, .tb')); };
  const isEmptyP = n => n && n.tagName === 'P' && !n.textContent.trim() && !n.querySelector('img, .math, .obj');

  document.addEventListener('selectionchange', () => {
    const s = getSelection();
    if (s.rangeCount && inEditable(s.anchorNode)) {
      E.lastRange = s.getRangeAt(0).cloneRange();
      E.stateLater();
    }
  });

  // Où se trouve le curseur : { range, host (.body ou .tb), page, block (bloc de premier niveau), inBody }
  E.ctx = function () {
    let r = null;
    const s = getSelection();
    if (s.rangeCount && inEditable(s.anchorNode)) r = s.getRangeAt(0);
    else if (E.lastRange && E.lastRange.startContainer.isConnected) r = E.lastRange;
    if (!r) return null;
    const host = elOf(r.startContainer).closest('.body, .tb');
    if (!host) return null;
    let block = r.startContainer;
    if (block === host) block = host.childNodes[r.startOffset] || host.lastChild;
    else while (block && block.parentNode !== host) block = block.parentNode;
    if (block && block.nodeType !== 1) block = null;
    return { range: r, host, page: host.closest('.page'), block, inBody: host.classList.contains('body') };
  };

  // Remet le curseur là où il était (après un clic sur un menu, une fenêtre…).
  E.restore = function () {
    const s = getSelection();
    if (s.rangeCount && inEditable(s.anchorNode) && elOf(s.anchorNode).isContentEditable) return true;
    const r = E.lastRange;
    if (!r || !r.startContainer.isConnected) return false;
    const host = elOf(r.startContainer).closest('.body, .tb');
    if (!host || !host.isContentEditable) return false;
    host.focus({ preventScroll: true });
    s.removeAllRanges();
    s.addRange(r);
    return true;
  };

  function keepSel(fn) {
    const s = getSelection();
    const saved = s.rangeCount ? [s.anchorNode, s.anchorOffset, s.focusNode, s.focusOffset] : null;
    fn();
    if (saved && saved[0].isConnected && saved[2].isConnected) {
      try {
        const host = elOf(saved[0]).closest('.body, .tb');
        if (host) host.focus({ preventScroll: true });
        s.setBaseAndExtent(saved[0], saved[1], saved[2], saved[3]);
      } catch (e) { /* sélection non restaurable */ }
    }
  }

  // ---------- Mise en forme ----------
  E.exec = function (cmd, val) {
    if (!E.restore()) return;
    document.execCommand(cmd, false, val == null ? null : val);
  };
  E.setBlock = tag => E.exec('formatBlock', tag);

  E.hilite = function () {
    if (!E.restore()) return;
    document.execCommand('styleWithCSS', false, true);
    const on = /217,\s*217,\s*217/.test(document.queryCommandValue('backColor') || '');
    document.execCommand('hiliteColor', false, on ? 'transparent' : '#d9d9d9');
    document.execCommand('styleWithCSS', false, false);
  };

  // Encadré : label = texte de l'étiquette ('' pour aucun), null pour retirer l'encadré.
  E.box = function (label) {
    if (!E.restore()) return;
    const c = E.ctx();
    if (!c || !c.inBody || !c.block) return;
    const blk = c.block;
    keepSel(() => {
      if (blk.classList.contains('box')) {
        if (label == null) { while (blk.firstChild) blk.before(blk.firstChild); blk.remove(); }
        else blk.dataset.label = label;
      } else if (label != null) {
        let end = c.range.endContainer;
        if (end === c.host) end = c.host.childNodes[Math.max(0, c.range.endOffset - 1)];
        else while (end && end.parentNode !== c.host) end = end.parentNode;
        const box = R.el('div', { class: 'box', data: { label } });
        blk.before(box);
        let n = blk;
        while (n) {
          const nx = n.nextSibling;
          box.append(n);
          if (n === end || !end) break;
          n = nx;
        }
      }
    });
    D.reflow(c.page);
    R.hist.commit();
  };

  // Insère un bloc après le bloc courant ; renvoie { page, body, after } (after = paragraphe qui suit).
  E.insertBlock = function (node) {
    const c = E.ctx();
    let body, ref;
    if (c && c.inBody) { body = c.host; ref = c.block || body.lastElementChild; }
    else { body = D.bodyOf(c ? c.page : D.currentPage()); ref = body.lastElementChild; }
    if (ref && isEmptyP(ref)) ref.before(node);
    else if (ref) ref.after(node);
    else body.append(node);
    let after = node.nextElementSibling;
    if (!after) { after = R.el('p', null, R.el('br')); node.after(after); }
    return { page: body.parentNode, body, after };
  };

  // ---------- Tableaux ----------
  const curCell = () => {
    const s = getSelection();
    const el = s.rangeCount ? elOf(s.anchorNode) : (E.lastRange && elOf(E.lastRange.startContainer));
    const td = el && el.closest('td');
    return td && pagesEl.contains(td) ? td : null;
  };
  const newCell = () => R.el('td', null, R.el('br'));

  E.insertTable = function (rows, cols) {
    const tb = R.el('tbody');
    for (let r = 0; r < rows; r++) {
      const tr = R.el('tr');
      for (let c = 0; c < cols; c++) tr.append(newCell());
      tb.append(tr);
    }
    const t = R.el('table', { class: 'tbl' }, tb);
    const info = E.insertBlock(t);
    D.caretTo(t.querySelector('td'), false);
    D.reflow(info.page);
    R.hist.commit();
  };

  E.askTable = async function () {
    const v = await R.ui.prompt('Insérer un tableau', '3 x 3', 'lignes x colonnes', 'Insérer');
    const m = v && /(\d+)\D+(\d+)/.exec(v);
    if (!m) return;
    E.insertTable(R.clamp(+m[1], 1, 40), R.clamp(+m[2], 1, 12));
  };

  E.tableOp = function (op) {
    E.restore();
    const td = curCell();
    if (!td) return;
    const tr = td.parentNode, table = td.closest('table'), page = table.closest('.page');
    const idx = Array.prototype.indexOf.call(tr.children, td);
    const rows = Array.from(table.rows);
    if (op === 'row') {
      const nr = R.el('tr');
      for (let i = 0; i < tr.children.length; i++) nr.append(newCell());
      tr.after(nr);
      D.caretTo(nr.children[Math.min(idx, nr.children.length - 1)], false);
    } else if (op === 'col') {
      for (const r of rows) (r.children[idx] || r.lastElementChild).after(newCell());
    } else if (op === 'delrow') {
      if (rows.length === 1) table.remove();
      else {
        const go = tr.nextElementSibling || tr.previousElementSibling;
        tr.remove();
        D.caretTo(go.children[Math.min(idx, go.children.length - 1)], false);
      }
    } else if (op === 'delcol') {
      if (tr.children.length === 1) table.remove();
      else {
        for (const r of rows) if (r.children[idx]) r.children[idx].remove();
        D.caretTo(tr.children[Math.min(idx, tr.children.length - 1)], false);
      }
    } else if (op === 'del') {
      table.remove();
    }
    D.reflow(page);
    R.hist.commit();
  };

  function tabCell(td, back) {
    const cells = Array.from(td.closest('table').querySelectorAll('td'));
    const i = cells.indexOf(td);
    let go = cells[i + (back ? -1 : 1)];
    if (!go && !back) { E.tableOp('row'); return; }
    if (go) D.caretTo(go, false);
  }

  // ---------- Saisie ----------
  let laterPage = null;
  const later = R.debounce(() => {
    const p = laterPage;
    laterPage = null;
    if (!p || !p.isConnected) return;
    D.snap(p);
    D.paginate(p);
    D.pullUp(p);
    p._ser = null;
    R.sel.update();
  }, 260);
  function reflowLater(page) {
    if (laterPage && laterPage !== page) later.flush();
    laterPage = page;
    later();
  }

  function normalize(body) {
    if (!body.firstChild || (body.childNodes.length === 1 && body.firstChild.nodeName === 'BR')) {
      body.innerHTML = '<p><br></p>';
      D.caretTo(body.firstChild, false);
      return;
    }
    // Texte tapé directement dans la zone, hors de tout paragraphe : on l'emballe.
    const s = getSelection();
    const n = s.anchorNode;
    if (n && n.nodeType === 3 && n.parentNode === body) {
      const off = s.anchorOffset;
      const p = document.createElement('p');
      n.replaceWith(p);
      p.append(n);
      s.collapse(n, Math.min(off, n.data.length));
    }
  }

  // Change la balise d'un bloc en gardant son contenu.
  function retag(blk, tag) {
    const n = document.createElement(tag);
    while (blk.firstChild) n.append(blk.firstChild);
    if (!n.firstChild) n.append(document.createElement('br'));
    blk.replaceWith(n);
    return n;
  }

  // Raccourcis à la frappe : « # » titres, « - » liste, « -> » flèche, « $…$ » formule.
  function inputRules(e, host) {
    const s = getSelection();
    const n = s.anchorNode;
    if (!n || n.nodeType !== 3 || !s.isCollapsed) return;
    const off = s.anchorOffset;
    const before = n.data.slice(0, off);
    const blk = n.parentNode;

    if (e.data === ' ' && blk.tagName === 'P' && blk.firstChild === n && blk.parentNode === host && host.classList.contains('body')) {
      const m = /^(#{1,3}|-|\*|1\.)[ \u00a0]$/.exec(before);
      if (m) {
        n.deleteData(0, off);
        if (!blk.textContent) blk.textContent = '';
        const k = m[1];
        if (k[0] === '#') {
          D.caretTo(retag(blk, 'h' + k.length), false);
        } else {
          const li = retag(blk, 'li');
          const list = document.createElement(k === '1.' ? 'ol' : 'ul');
          li.replaceWith(list);
          list.append(li);
          D.caretTo(li, false);
        }
        return;
      }
    }
    if (e.data === '>' && /(-|=)>$/.test(before)) {
      n.replaceData(off - 2, 2, before[off - 2] === '-' ? '\u2192' : '\u21D2');
      s.collapse(n, off - 1);
      return;
    }
    if (e.data === '$') {
      let m = /\$\$([^$]+)\$\$$/.exec(before);
      const display = !!m;
      if (!m) m = /(?:^|[^$])\$([^$\s](?:[^$]*[^$\s])?)\$$/.exec(before);
      if (!m) return;
      const tex = m[1].trim();
      const len = display ? m[0].length : m[1].length + 2;
      const r = document.createRange();
      r.setStart(n, off - len);
      r.setEnd(n, off);
      r.deleteContents();
      if (display && !blk.textContent && !blk.querySelector('.math')) blk.innerHTML = '<br>';
      R.math.insert(tex, display, display ? null : r);
    }
  }

  function afterEnter(host) {
    const s = getSelection();
    const el = elOf(s.anchorNode);
    // Après un titre, on repart en paragraphe normal.
    const h = el && el.closest('h1, h2, h3');
    if (h && host.contains(h) && !h.textContent) D.caretTo(retag(h, 'p'), false);
  }

  pagesEl.addEventListener('input', e => {
    const host = e.target.closest ? e.target.closest('.body, .tb') : null;
    if (!host) return;
    const page = host.closest('.page');
    if (host.classList.contains('body')) {
      normalize(host);
      if (e.inputType === 'insertText' && e.data) inputRules(e, host);
      else if (e.inputType === 'insertParagraph') afterEnter(host);
      D.paginate(page);
      reflowLater(page);
    }
    D.touch(page);
    R.sel.update();
  });

  pagesEl.addEventListener('beforeinput', e => {
    if (e.inputType === 'historyUndo') { e.preventDefault(); R.hist.undo(); }
    else if (e.inputType === 'historyRedo') { e.preventDefault(); R.hist.redo(); }
  });

  // ---------- Clavier ----------
  function caretRect() {
    const s = getSelection();
    if (!s.rangeCount) return null;
    const r = s.getRangeAt(0);
    const rc = r.getClientRects()[0];
    if (rc) return rc;
    let n = r.startContainer;
    if (n.nodeType === 1 && n.childNodes[r.startOffset] && n.childNodes[r.startOffset].nodeType === 1) n = n.childNodes[r.startOffset];
    return elOf(n).getBoundingClientRect();
  }
  // Le curseur est-il tout au début / tout à la fin de la zone ?
  function atEdge(host, start) {
    const s = getSelection();
    if (!s.rangeCount || !s.isCollapsed) return false;
    const r = s.getRangeAt(0);
    const t = document.createRange();
    t.selectNodeContents(host);
    if (start) t.setEnd(r.startContainer, r.startOffset); else t.setStart(r.endContainer, r.endOffset);
    return !t.toString() && !t.cloneContents().querySelector('.math, .obj, img, table');
  }
  function caretAtBlock(block, atEnd) {
    if (!block) return;
    if (block.classList.contains('obj')) {
      const r = document.createRange();
      if (atEnd) r.setStartAfter(block); else r.setStartBefore(block);
      r.collapse(true);
      block.parentNode.focus({ preventScroll: true });
      const s = getSelection();
      s.removeAllRanges();
      s.addRange(r);
    } else {
      let target = block;
      if (block.tagName === 'UL' || block.tagName === 'OL' || block.classList.contains('box') || block.tagName === 'TABLE') {
        const kids = block.querySelectorAll('li, td, p');
        target = (atEnd ? kids[kids.length - 1] : kids[0]) || block;
      }
      D.caretTo(target, atEnd);
    }
    block.scrollIntoView({ block: 'nearest' });
  }

  pagesEl.addEventListener('keydown', e => {
    const host = e.target.closest ? e.target.closest('.body, .tb') : null;
    if (!host) return;
    const s = getSelection();
    const el = s.rangeCount ? elOf(s.anchorNode) : null;

    if (e.key === 'Escape' && host.classList.contains('tb')) { e.preventDefault(); R.obj.finishText(); return; }
    if (e.key === 'Tab') {
      e.preventDefault();
      const td = el && el.closest('td');
      if (td && host.contains(td)) { tabCell(td, e.shiftKey); return; }
      if (el && el.closest('li')) { document.execCommand(e.shiftKey ? 'outdent' : 'indent'); return; }
      if (!e.shiftKey) document.execCommand('insertText', false, '\u2003');
      return;
    }
    if (!host.classList.contains('body')) return;
    const page = host.parentNode;
    const lh = D.lineHeight() * R.zoom;

    if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); D.pageBreak(); return; }
    if (e.key === 'Enter' && !e.shiftKey && el && s.isCollapsed) {
      // Entrée sur une ligne vide à la fin d'un encadré : on en sort.
      const p = el.closest('p');
      const box = p && p.parentNode.classList.contains('box') ? p.parentNode : null;
      if (box && isEmptyP(p) && p === box.lastElementChild && box.children.length > 1) {
        e.preventDefault();
        box.after(p);
        D.caretTo(p, false);
        D.reflow(page);
        return;
      }
    }
    if (e.key === 'Backspace' && atEdge(host, true)) {
      const prev = page.previousElementSibling;
      if (!prev) return;
      e.preventDefault();
      const first = host.firstElementChild;
      if (isEmptyP(first)) {
        first.remove();
        if (!host.firstChild) {
          if (page.classList.contains('auto') && !D.layerOf(page).children.length) page.remove();
          else host.innerHTML = '<p><br></p>';
        }
      }
      caretAtBlock(D.bodyOf(prev).lastElementChild, true);
      D.touch(prev);
      if (page.isConnected) D.touch(page);
      D.pullUp(prev);
      return;
    }
    if (e.shiftKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      const next = page.nextElementSibling;
      const last = host.lastElementChild;
      if (!next || !last) return;
      const rc = caretRect();
      const cross = e.key === 'ArrowRight' ? atEdge(host, false)
        : rc && last.getBoundingClientRect().bottom - (parseFloat(last.style.marginBottom) || 0) * R.zoom - rc.bottom < lh * 0.6 && last.contains(s.anchorNode);
      if (cross) { e.preventDefault(); caretAtBlock(D.bodyOf(next).firstElementChild, false); }
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      const prev = page.previousElementSibling;
      const first = host.firstElementChild;
      if (!prev || !first) return;
      const rc = caretRect();
      const cross = e.key === 'ArrowLeft' ? atEdge(host, true)
        : rc && rc.top - first.getBoundingClientRect().top < lh * 0.6 && first.contains(s.anchorNode);
      if (cross) { e.preventDefault(); caretAtBlock(D.bodyOf(prev).lastElementChild, true); }
    }
  });

  // ---------- Collage / dépôt ----------
  const INLINE = { B: 'b', STRONG: 'b', I: 'i', EM: 'i', U: 'u', SUB: 'sub', SUP: 'sup', S: 's', STRIKE: 's', DEL: 's', MARK: 'mark', BR: 'br' };
  const BLOCK = { P: 'p', DIV: 'p', H1: 'h1', H2: 'h2', H3: 'h3', H4: 'h3', H5: 'h3', H6: 'h3', LI: 'li', UL: 'ul', OL: 'ol', TABLE: 'table', TBODY: 'tbody', THEAD: 'tbody', TFOOT: 'tbody', TR: 'tr', TD: 'td', TH: 'td', BLOCKQUOTE: 'p', PRE: 'p' };
  const SKIP = /^(SCRIPT|STYLE|META|LINK|HEAD|TITLE|IFRAME|OBJECT|EMBED|SVG|IMG|BUTTON|INPUT|SELECT|TEXTAREA|NOSCRIPT|VIDEO|AUDIO|CANVAS)$/i;
  function cleanPaste(html) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const out = document.createElement('div');
    (function walk(src, dst) {
      for (const n of src.childNodes) {
        if (n.nodeType === 3) {
          const t = n.data.replace(/\s+/g, ' ');
          if (t.trim() || (t && dst !== out && dst.lastChild)) dst.append(t);
          continue;
        }
        if (n.nodeType !== 1 || SKIP.test(n.tagName)) continue;
        if (n.classList.contains('math') && n.dataset.tex) {
          dst.append(R.el('span', { class: 'math', contenteditable: 'false', data: { tex: n.dataset.tex }, text: n.dataset.tex }));
          continue;
        }
        if (n.classList.contains('obj') || n.classList.contains('katex')) continue;
        const tag = INLINE[n.tagName] || BLOCK[n.tagName];
        if (!tag) { walk(n, dst); continue; }
        const e = document.createElement(tag);
        if (tag === 'table') e.className = 'tbl';
        dst.append(e);
        if (tag !== 'br') walk(n, e);
        if ((tag === 'p' || tag === 'li' || tag === 'td') && !e.firstChild) { if (tag === 'td') e.append(R.el('br')); else e.remove(); }
      }
    })(doc.body, out);
    return out;
  }

  pagesEl.addEventListener('paste', e => {
    const cd = e.clipboardData;
    if (!cd) return;
    const host = e.target.closest ? e.target.closest('.body, .tb') : null;
    const images = Array.from(cd.files || []).filter(f => f.type.startsWith('image/'));
    const html = cd.getData('text/html');
    const text = cd.getData('text/plain');
    const clean = html ? cleanPaste(html) : null;
    const hasText = clean ? !!(clean.textContent.trim() || clean.querySelector('.math')) : !!text;
    if (images.length && !hasText) { e.preventDefault(); R.files.import(images); return; }
    if (!host) return;
    e.preventDefault();
    if (clean && hasText) {
      document.execCommand('insertHTML', false, clean.innerHTML);
      R.math.renderAll(host.closest('.page').parentNode, true);
    } else if (text) {
      document.execCommand('insertText', false, text);
    }
  });

  const hasFiles = e => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
  document.addEventListener('dragover', e => { if (hasFiles(e)) { e.preventDefault(); e.dataTransfer.dropEffect = D.path ? 'copy' : 'none'; } });
  document.addEventListener('drop', e => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    if (!D.path) return;
    const page = e.target.closest ? e.target.closest('.page') : null;
    let at = null;
    if (page) {
      const pr = page.getBoundingClientRect();
      at = { page, x: (e.clientX - pr.left) / R.zoom, y: (e.clientY - pr.top) / R.zoom };
    }
    R.files.import(Array.from(e.dataTransfer.files), at);
  });

  pagesEl.addEventListener('click', e => {
    const b = e.target.closest('.page-ui button');
    if (b) {
      const page = b.closest('.page');
      if (b.dataset.act === 'addpage') D.addPageAfter(page); else D.deletePage(page);
      return;
    }
    const m = e.target.closest('.math');
    // Formule dans le texte : un clic l'ouvre (dans une zone de texte, seulement si elle est en cours d'édition).
    if (m && !m.closest('.obj[data-type="math"]')) {
      const tb = m.closest('.tb');
      if (tb && !tb.isContentEditable) return;
      R.math.edit(m);
    }
  });

  // ---------- Barre d'outils ----------
  const states = [];
  function button(o) {
    const b = R.el('button', {
      class: 'tb-btn', title: o.t, id: o.id,
      html: (o.ic ? R.icon(o.ic) : '') + (o.html || '') + (o.label ? '<span class="lbl">' + o.label + '</span>' : '')
        + (o.menu ? R.icon('down', 11).replace('class="ic"', 'class="ic caret"') : '')
    });
    b.addEventListener('click', () => { if (o.menu) R.ui.menu(o.menu(), b); else o.a(); });
    if (o.state) states.push([o.state, b]);
    return b;
  }

  const BOXES = ['Définition', 'Propriété', 'Théorème', 'Méthode', 'Exemple', 'Remarque', 'À retenir'];
  E.styleMenu = () => [
    { label: 'Paragraphe', hint: 'Ctrl+0', action: () => E.setBlock('p') },
    { label: 'Titre', hint: 'Ctrl+1', action: () => E.setBlock('h1') },
    { label: 'Sous-titre', hint: 'Ctrl+2', action: () => E.setBlock('h2') },
    { label: 'Sous-partie', hint: 'Ctrl+3', action: () => E.setBlock('h3') }
  ];
  function boxMenu() {
    const c = E.ctx();
    const inBox = c && c.block && c.block.classList.contains('box');
    return [
      { label: 'Encadré simple', action: () => E.box('') },
      { sep: true },
      ...BOXES.map(l => ({ label: l, action: () => E.box(l) })),
      inBox ? { sep: true } : null,
      inBox ? { label: 'Retirer l\'encadré', icon: 'x', action: () => E.box(null) } : null
    ];
  }
  function tableMenu() {
    const td = curCell();
    return [
      { label: 'Insérer un tableau…', icon: 'table', action: E.askTable },
      td ? { sep: true } : null,
      td ? { label: 'Ajouter une ligne', action: () => E.tableOp('row') } : null,
      td ? { label: 'Ajouter une colonne', action: () => E.tableOp('col') } : null,
      td ? { label: 'Supprimer la ligne', action: () => E.tableOp('delrow') } : null,
      td ? { label: 'Supprimer la colonne', action: () => E.tableOp('delcol') } : null,
      td ? { label: 'Supprimer le tableau', danger: true, action: () => E.tableOp('del') } : null
    ];
  }

  E.buildToolbar = function () {
    const bar = $('#toolbar');
    const sep = () => R.el('span', { class: 'tb-sep' });
    bar.addEventListener('mousedown', e => e.preventDefault());
    bar.append(
      button({ ic: 'undo', t: 'Annuler (Ctrl+Z)', a: () => R.hist.undo() }),
      button({ ic: 'redo', t: 'Rétablir (Ctrl+Y)', a: () => R.hist.redo() }),
      sep(),
      button({ id: 'style-btn', label: 'Paragraphe', t: 'Style du paragraphe', menu: E.styleMenu }),
      button({ ic: 'box', t: 'Encadré (définition, propriété…)', menu: boxMenu }),
      sep(),
      button({ html: '<b>G</b>', t: 'Gras (Ctrl+B)', a: () => E.exec('bold'), state: 'bold' }),
      button({ html: '<i>I</i>', t: 'Italique (Ctrl+I)', a: () => E.exec('italic'), state: 'italic' }),
      button({ html: '<u>S</u>', t: 'Souligné (Ctrl+U)', a: () => E.exec('underline'), state: 'underline' }),
      button({ html: '<s>ab</s>', t: 'Barré', a: () => E.exec('strikeThrough'), state: 'strikeThrough' }),
      button({ ic: 'mark', t: 'Surligner', a: E.hilite }),
      sep(),
      button({ ic: 'listUl', t: 'Liste à puces', a: () => E.exec('insertUnorderedList') }),
      button({ ic: 'listOl', t: 'Liste numérotée', a: () => E.exec('insertOrderedList') }),
      button({ ic: 'alignL', t: 'Aligner à gauche', a: () => E.exec('justifyLeft') }),
      button({ ic: 'alignC', t: 'Centrer', a: () => E.exec('justifyCenter') }),
      button({ ic: 'alignR', t: 'Aligner à droite', a: () => E.exec('justifyRight') }),
      sep(),
      button({ ic: 'math', label: 'Formule', t: 'Formule de maths (Ctrl+M) — ou tapez $…$ dans le texte', a: () => R.math.edit(null) }),
      button({ ic: 'table', t: 'Tableau', menu: tableMenu }),
      button({ ic: 'textbox', t: 'Zone de texte libre : cliquez ensuite où vous voulez sur la page', a: () => R.obj.place('text') }),
      button({ ic: 'image', t: 'Image ou photo', a: () => R.files.pick('image/*') }),
      button({ ic: 'clip', t: 'Document (PDF, Word…)', a: () => R.files.pick('') }),
      button({ ic: 'chart', t: 'Graphique, courbe, frise', a: () => R.graph.edit(null) }),
      button({
        ic: 'pen', t: 'Dessin', menu: () => [
          { label: 'Dessin dans le texte', icon: 'inline', action: () => R.draw.create(false) },
          { label: 'Dessin libre par-dessus la page', icon: 'move', action: () => R.draw.create(true) }
        ]
      }),
      sep(),
      button({ ic: 'pagePlus', t: 'Nouvelle page (Ctrl+Entrée : saut de page)', a: () => D.addPageAfter() })
    );
  };

  const STYLE_NAMES = { H1: 'Titre', H2: 'Sous-titre', H3: 'Sous-partie', LI: 'Liste' };
  E.stateLater = R.debounce(() => {
    const c = E.ctx();
    if (!c) return;
    const b = elOf(c.range.startContainer).closest('h1, h2, h3, li, p');
    const lbl = $('#style-btn .lbl');
    if (lbl) lbl.textContent = (b && STYLE_NAMES[b.tagName]) || 'Paragraphe';
    for (const [cmd, el] of states) {
      let on = false;
      try { on = document.queryCommandState(cmd); } catch (e) { /* hors zone éditable */ }
      el.classList.toggle('on', on);
    }
  }, 120);
})();
