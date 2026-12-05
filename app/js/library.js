'use strict';
// Bibliothèque : l'arborescence Matière › Chapitre › … › Fiche (ce sont de vrais dossiers sur le disque).
(function () {
  const L = R.lib = { items: [], open: new Set(R.store.get('open', [])), filter: '' };
  const tree = $('#tree');
  let dragP = null;

  const saveOpen = () => R.store.set('open', Array.from(L.open));
  const levelName = depth => depth === 0 ? 'matière' : depth === 1 ? 'chapitre' : 'dossier';
  const depthOf = p => p ? p.split('/').length : 0;

  function sortItems(a) {
    a.sort((x, y) => (x.t === y.t ? 0 : x.t === 'd' ? -1 : 1) || x.n.localeCompare(y.n, 'fr', { numeric: true, sensitivity: 'base' }));
    for (const n of a) if (n.c) sortItems(n.c);
    return a;
  }

  L.refresh = async function () {
    try { L.items = sortItems((await R.apiJson('tree')).items); }
    catch (e) { R.ui.toast('Lecture de la bibliothèque impossible : ' + e.message, 5000); }
    L.render();
  };

  // Liste à plat des fiches : { n: nom, p: chemin, crumbs: [dossiers], m: date }
  L.flat = function () {
    const out = [];
    (function walk(a, crumbs) {
      for (const n of a) {
        if (n.t === 'f') out.push({ n: R.decName(n.n), p: n.p, crumbs, m: n.m });
        else walk(n.c, crumbs.concat(R.decName(n.n)));
      }
    })(L.items, []);
    return out;
  };

  function row(n, depth, open) {
    const isDir = n.t === 'd';
    const name = R.decName(n.n);
    return R.el('div', {
      class: 'row ' + (isDir ? 'dir' : 'fiche') + (n.p === R.doc.path ? ' active' : ''),
      style: { paddingLeft: (8 + depth * 14) + 'px' },
      data: { p: n.p, t: n.t, d: depth }, draggable: 'true', title: name
    },
      R.el('span', { class: 'tw' + (open ? ' open' : ''), html: isDir ? R.icon('chevron', 12) : '' }),
      R.el('span', { class: 'ti', html: R.icon(isDir ? 'folder' : 'file', 15) }),
      R.el('span', { class: 'tl', text: name }),
      isDir ? R.el('button', { class: 'row-add', title: 'Nouvelle fiche dans ce dossier', html: R.icon('plus', 13) }) : null);
  }

  L.render = function () {
    const f = R.norm(L.filter.trim());
    const hit = n => R.norm(R.decName(n.n)).includes(f);
    const deep = n => hit(n) || (n.c && n.c.some(deep));
    const frag = document.createDocumentFragment();
    (function walk(a, depth, force) {
      for (const n of a) {
        if (f && !force && !deep(n)) continue;
        const open = f ? true : L.open.has(n.p);
        frag.append(row(n, depth, open));
        if (n.t === 'd' && open) walk(n.c, depth + 1, force || (f && hit(n)));
      }
    })(L.items, 0, false);
    tree.replaceChildren(frag);
    if (!L.items.length) {
      tree.append(R.el('div', { class: 'tree-empty', text: 'Aucune matière pour l\'instant. Créez-en une avec le bouton dossier ci-dessus, puis ajoutez-y des chapitres et des fiches.' }));
    } else if (!tree.firstChild) {
      tree.append(R.el('div', { class: 'tree-empty', text: 'Aucun résultat.' }));
    }
  };

  // ---------- Actions ----------
  function nameError(e) {
    R.ui.toast(e.status === 409 ? 'Un élément porte déjà ce nom à cet endroit.' : 'Opération impossible : ' + e.message, 4000);
  }

  L.newFolder = async function (parent) {
    parent = parent || '';
    const kind = levelName(depthOf(parent));
    const title = await R.ui.prompt(kind === 'matière' ? 'Nouvelle matière' : 'Nouveau ' + kind, '',
      kind === 'matière' ? 'Histoire, Maths, Français…' : kind === 'chapitre' ? 'Chapitre 1 : …' : 'Nom du dossier', 'Créer');
    const name = title && R.encName(title);
    if (!name) return;
    const path = parent ? parent + '/' + name : name;
    try { await R.api('mkdir', { path }); } catch (e) { return nameError(e); }
    if (parent) L.open.add(parent);
    L.open.add(path);
    saveOpen();
    await L.refresh();
  };

  L.newFiche = async function (parent) {
    if (parent == null) parent = R.doc.path ? R.parentOf(R.doc.path) : '';
    const title = await R.ui.prompt('Nouvelle fiche', '', 'Partie 1 : …', 'Créer');
    const name = title && R.encName(title);
    if (!name) return;
    const path = (parent ? parent + '/' : '') + name + '.fiche';
    if (L.flat().some(f => f.p.toLowerCase() === path.toLowerCase())) return nameError({ status: 409 });
    try { await R.api('write', { path: path + '/fiche.json' }, R.doc.newFicheJson(title.trim())); } catch (e) { return nameError(e); }
    if (parent) { L.open.add(parent); saveOpen(); }
    await L.refresh();
    await R.doc.open(path);
    L.render();
    // Curseur sur la première ligne sous le titre.
    const body = $('#pages .body');
    if (body && body.lastElementChild) R.doc.caretTo(body.lastElementChild, false);
  };

  // Déplace ou renomme ; rouvre la fiche courante si elle est concernée.
  L.move = async function (from, to) {
    if (from === to) return true;
    const cur = R.doc.path;
    const affected = cur && (cur === from || cur.startsWith(from + '/'));
    if (affected) await R.doc.close();
    try { await R.api('move', { from, to }); }
    catch (e) {
      nameError(e);
      if (affected) await R.doc.open(cur);
      return false;
    }
    for (const p of Array.from(L.open)) {
      if (p === from || p.startsWith(from + '/')) { L.open.delete(p); L.open.add(to + p.slice(from.length)); }
    }
    saveOpen();
    await L.refresh();
    if (affected) { await R.doc.open(to + cur.slice(from.length)); L.render(); }
    return true;
  };

  L.rename = async function (path, isFiche) {
    const old = R.decName(R.baseOf(path)).replace(/\.fiche$/i, '');
    const title = await R.ui.prompt('Renommer', old, '', 'Renommer');
    const name = title && R.encName(title);
    if (!name || name === R.encName(old)) return;
    const parent = R.parentOf(path);
    await L.move(path, (parent ? parent + '/' : '') + name + (isFiche ? '.fiche' : ''));
  };

  L.remove = async function (path, isFiche) {
    const name = R.decName(R.baseOf(path)).replace(/\.fiche$/i, '');
    const msg = isFiche ? 'La fiche sera déplacée dans la corbeille de Réplique.' : 'Le dossier et tout son contenu seront déplacés dans la corbeille de Réplique.';
    if (!(await R.ui.confirm('Supprimer « ' + name + ' » ?', msg, 'Supprimer', true))) return;
    const cur = R.doc.path;
    if (cur && (cur === path || cur.startsWith(path + '/'))) await R.doc.close();
    try { await R.api('trash', { path }); } catch (e) { return nameError(e); }
    await L.refresh();
  };

  L.duplicate = async function (path) {
    if (path === R.doc.path) await R.doc.flush();
    const base = path.replace(/\.fiche$/i, '');
    let to = base + ' (copie).fiche', i = 2;
    const all = new Set(L.flat().map(f => f.p.toLowerCase()));
    while (all.has(to.toLowerCase())) to = base + ' (copie ' + (i++) + ').fiche';
    try { await R.api('copy', { from: path, to }); } catch (e) { return nameError(e); }
    await L.refresh();
  };

  // ---------- Événements ----------
  tree.addEventListener('click', e => {
    const r = e.target.closest('.row');
    if (!r) return;
    const p = r.dataset.p;
    if (e.target.closest('.row-add')) { L.newFiche(p); return; }
    if (r.dataset.t === 'd') {
      if (L.open.has(p)) L.open.delete(p); else L.open.add(p);
      saveOpen();
      L.render();
    } else {
      R.doc.open(p).then(L.render);
    }
  });

  tree.addEventListener('contextmenu', e => {
    e.preventDefault();
    const r = e.target.closest('.row');
    const at = { x: e.clientX, y: e.clientY };
    if (!r) {
      R.ui.menu([
        { label: 'Nouvelle matière', icon: 'folderPlus', action: () => L.newFolder('') },
        { label: 'Nouvelle fiche ici', icon: 'filePlus', action: () => L.newFiche('') }
      ], at);
      return;
    }
    const p = r.dataset.p, depth = +r.dataset.d;
    if (r.dataset.t === 'd') {
      R.ui.menu([
        { label: 'Nouvelle fiche', icon: 'filePlus', action: () => L.newFiche(p) },
        { label: depth === 0 ? 'Nouveau chapitre' : 'Nouveau sous-dossier', icon: 'folderPlus', action: () => L.newFolder(p) },
        { sep: true },
        { label: 'Renommer', icon: 'pen', action: () => L.rename(p, false) },
        { label: 'Ouvrir dans l\'Explorateur', icon: 'open', action: () => R.api('reveal', { what: 'lib', path: p }) },
        { sep: true },
        { label: 'Supprimer', icon: 'trash', danger: true, action: () => L.remove(p, false) }
      ], at);
    } else {
      R.ui.menu([
        { label: 'Ouvrir', icon: 'file', action: () => R.doc.open(p).then(L.render) },
        { label: 'Renommer', icon: 'pen', action: () => L.rename(p, true) },
        { label: 'Dupliquer', icon: 'copy', action: () => L.duplicate(p) },
        { sep: true },
        { label: 'Supprimer', icon: 'trash', danger: true, action: () => L.remove(p, true) }
      ], at);
    }
  });

  // Glisser-déposer pour ranger fiches et dossiers.
  const canDrop = dest => dragP != null && dest !== dragP && dest !== R.parentOf(dragP) && !dest.startsWith(dragP + '/');
  function clearDrop() {
    for (const n of $$('.row.drop', tree)) n.classList.remove('drop');
    tree.classList.remove('drop-root');
  }
  tree.addEventListener('dragstart', e => {
    const r = e.target.closest('.row');
    if (!r) return;
    dragP = r.dataset.p;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', R.decName(R.baseOf(dragP)));
  });
  tree.addEventListener('dragover', e => {
    if (dragP == null) return;
    const r = e.target.closest('.row.dir');
    const dest = r ? r.dataset.p : '';
    clearDrop();
    if (!canDrop(dest)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (r) r.classList.add('drop'); else tree.classList.add('drop-root');
  });
  tree.addEventListener('dragleave', e => { if (e.target === tree) clearDrop(); });
  tree.addEventListener('drop', e => {
    if (dragP == null) return;
    e.preventDefault();
    const r = e.target.closest('.row.dir');
    const dest = r ? r.dataset.p : '';
    const from = dragP;
    dragP = null;
    clearDrop();
    if (dest === from || dest === R.parentOf(from) || dest.startsWith(from + '/')) return;
    if (dest) { L.open.add(dest); saveOpen(); }
    L.move(from, (dest ? dest + '/' : '') + R.baseOf(from));
  });
  tree.addEventListener('dragend', () => { dragP = null; clearDrop(); });

  $('#filter').addEventListener('input', e => { L.filter = e.target.value; L.render(); });
  $('#filter').addEventListener('keydown', e => { if (e.key === 'Escape') { e.target.value = ''; L.filter = ''; L.render(); } });
})();
