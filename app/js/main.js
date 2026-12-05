'use strict';
// Démarrage : boutons, raccourcis, commandes de la palette, écran d'accueil.
(function () {
  const D = R.doc, L = R.lib;
  const app = $('#app');

  // ---------- Barre du haut ----------
  const setIcon = (sel, icon, label) => { $(sel).innerHTML = R.icon(icon) + (label ? '<span class="lbl">' + label + '</span>' : ''); };
  setIcon('#btn-new-folder', 'folderPlus');
  setIcon('#btn-new-fiche', 'filePlus');
  setIcon('#btn-backup', 'archive');
  setIcon('#btn-folder', 'folder');
  setIcon('#btn-side', 'sidebar');
  setIcon('#btn-paper', 'paper', 'Papier');
  setIcon('#btn-zoom-out', 'minus');
  setIcon('#btn-zoom-in', 'plus');
  setIcon('#btn-export', 'export', 'Exporter');
  for (const id of ['#btn-paper', '#btn-zoom-out', '#btn-zoom', '#btn-zoom-in', '#btn-export']) $(id).classList.add('doc-only');

  function toggleSide() {
    app.classList.toggle('noside');
    R.store.set('noside', app.classList.contains('noside'));
  }

  const PAPERS = [['lignes', 'Lignes'], ['seyes', 'Grands carreaux (Seyès)'], ['carreaux', 'Petits carreaux'], ['blanc', 'Blanc']];
  const FONTS = [['sans', 'Écriture simple'], ['serif', 'Écriture livre'], ['script', 'Écriture manuscrite']];
  const TEXT_COLORS = [['#111111', 'Noir'], ['#1e3a8a', 'Bleu encre'], ['#1d4ed8', 'Bleu'], ['#0f766e', 'Vert'], ['#b45309', 'Ocre'], ['#b91c1c', 'Rouge'], ['#6d28d9', 'Violet']];
  const GRAPH_COLORS = [['#111111', 'Noir'], ['#1d4ed8', 'Bleu'], ['#b91c1c', 'Rouge'], ['#15803d', 'Vert'], ['#c2410c', 'Orange'], ['#6d28d9', 'Violet'], ['#0e7490', 'Cyan']];

  function colorsDialog() {
    const prev = { tone: D.meta.tone, ink: D.meta.ink, accent: D.meta.accent };
    let mode = prev.tone === 'couleur' ? 'couleur' : 'nb';
    let ink = prev.ink || '#111111';
    let accent = prev.accent || '#1d4ed8';
    let applied = false;
    const inkInput = R.el('input', { type: 'color', class: 'field color', value: ink });
    const accentInput = R.el('input', { type: 'color', class: 'field color', value: accent });
    const nbBtn = R.el('button', { type: 'button', class: 'btn', text: 'Noir et blanc' });
    const colorBtn = R.el('button', { type: 'button', class: 'btn', text: 'En couleur' });
    const inkRow = R.el('div', { class: 'swatches' }, inkInput);
    const accentRow = R.el('div', { class: 'swatches' }, accentInput);
    const inkBlock = R.el('div', { class: 'color-block' }, R.el('h3', { text: 'Texte, titres et formules' }), inkRow);
    const accentBlock = R.el('div', { class: 'color-block' }, R.el('h3', { text: 'Graphiques, courbes et dessins' }), accentRow);

    function addSwatches(row, colors, input, kind) {
      for (const [hex, name] of colors) {
        row.insertBefore(R.el('button', {
          type: 'button', class: 'swatch', title: name, data: { hex }, style: { background: hex },
          onclick: () => {
            mode = 'couleur';
            if (kind === 'ink') { ink = hex; inkInput.value = hex; } else { accent = hex; accentInput.value = hex; }
            sync();
          }
        }), input);
      }
    }
    addSwatches(inkRow, TEXT_COLORS, inkInput, 'ink');
    addSwatches(accentRow, GRAPH_COLORS, accentInput, 'accent');

    function sync() {
      nbBtn.classList.toggle('on', mode === 'nb');
      colorBtn.classList.toggle('on', mode === 'couleur');
      inkBlock.classList.toggle('off', mode !== 'couleur');
      accentBlock.classList.toggle('off', mode !== 'couleur');
      for (const b of inkRow.querySelectorAll('.swatch')) b.classList.toggle('on', b.dataset.hex === ink);
      for (const b of accentRow.querySelectorAll('.swatch')) b.classList.toggle('on', b.dataset.hex === accent);
      D.previewLook({ tone: mode, ink, accent });
    }
    nbBtn.onclick = () => { mode = 'nb'; sync(); };
    colorBtn.onclick = () => { mode = 'couleur'; sync(); };
    inkInput.addEventListener('input', () => { mode = 'couleur'; ink = inkInput.value.toLowerCase(); sync(); });
    accentInput.addEventListener('input', () => { mode = 'couleur'; accent = accentInput.value.toLowerCase(); sync(); });

    R.ui.modal({
      title: 'Couleurs de la fiche', width: 440,
      content: R.el('div', null,
        R.el('div', { class: 'look-modes' }, nbBtn, colorBtn),
        inkBlock, accentBlock,
        R.el('div', { class: 'hint', text: 'Le fond des graphiques reste transparent : les carreaux et les lignes de la page passent derrière. Noir et blanc force le texte, les dessins et les photos en gris.' })),
      buttons: [
        { label: 'Annuler', value: null },
        {
          label: 'Appliquer', kind: 'primary', action: m => {
            applied = true;
            const next = { tone: mode, ink, accent };
            D.previewLook(prev);
            D.setLook(next);
            m.close(true);
          }
        }
      ],
      onClose() { if (!applied) D.previewLook(prev); }
    });
    sync();
  }

  const paperMenu = () => [
    { head: 'Papier' },
    ...PAPERS.map(p => ({ label: p[1], checked: D.meta.paper === p[0], action: () => D.setMeta('paper', p[0]) })),
    { head: 'Écriture' },
    ...FONTS.map(f => ({ label: f[1], checked: D.meta.font === f[0], action: () => D.setMeta('font', f[0]) })),
    { head: 'Couleurs' },
    { label: 'Noir et blanc', checked: D.meta.tone !== 'couleur', action: () => D.setLook({ tone: 'nb' }) },
    { label: 'En couleur', checked: D.meta.tone === 'couleur', action: () => D.setLook({ tone: 'couleur' }) },
    { label: 'Choisir les couleurs…', icon: 'contrast', action: colorsDialog }
  ];

  function backupLabel(name) {
    const avant = name.indexOf('replique_avant_') === 0;
    const m = /(\d{4})-(\d{2})-(\d{2})_(\d{2})-(\d{2})-(\d{2})/.exec(name);
    const when = m ? m[3] + '/' + m[2] + '/' + m[1] + '  ' + m[4] + ':' + m[5] : name;
    return avant ? 'Avant restauration · ' + when : when;
  }
  async function backupNow() {
    await D.flush();
    try {
      const res = await R.apiJson('backup');
      if (res.file) R.ui.toast('Sauvegarde créée : ' + (res.name || 'archive') + ' · ' + res.count + ' conservée(s)', 5500);
      else if (res.reason === 'recent') R.ui.toast('Une sauvegarde récente existe déjà', 4000);
      else R.ui.toast('Rien à sauvegarder : créez une fiche et écrivez dedans, puis réessayez.', 6000);
    } catch (e) { R.ui.toast('Sauvegarde impossible : ' + e.message, 7000); }
  }
  async function restoreBackup(name) {
    const ok = await R.ui.confirm('Restaurer cette sauvegarde ?',
      'La bibliothèque actuelle sera remplacée par celle du ' + backupLabel(name) + '. Une copie de sécurité est créée juste avant.',
      'Restaurer', true);
    if (!ok) return;
    try {
      await D.close();
      await R.apiJson('restore', { name });
      await L.refresh();
      R.ui.toast('Bibliothèque restaurée', 4000);
    } catch (e) { R.ui.toast('Restauration impossible : ' + e.message, 7000); }
  }
  async function backupMenu(anchor) {
    let files = [];
    try { files = (await R.apiJson('backups')).files || []; } catch (e) { /* liste indisponible : on propose quand même de sauvegarder */ }
    R.ui.menu([
      { label: 'Sauvegarder maintenant', icon: 'archive', action: backupNow },
      { label: 'Ouvrir le dossier des sauvegardes', icon: 'folder', action: () => R.api('reveal', { what: 'backups' }) },
      { label: 'Ouvrir la corbeille', icon: 'trash', action: () => R.api('reveal', { what: 'trash' }) },
      files.length ? { head: 'Restaurer une sauvegarde' } : null,
      ...files.map(f => ({ label: backupLabel(f.name), icon: 'archive', action: () => restoreBackup(f.name) }))
    ], anchor);
  }

  $('#btn-new-folder').onclick = () => L.newFolder('');
  $('#btn-new-fiche').onclick = () => L.newFiche();
  $('#btn-backup').onclick = e => backupMenu(e.currentTarget);
  $('#btn-folder').onclick = () => R.api('reveal', { what: 'data' });
  $('#btn-palette').onclick = () => R.ui.palette();
  $('#btn-side').onclick = toggleSide;
  $('#btn-paper').onclick = e => R.ui.menu(paperMenu(), e.currentTarget);
  $('#btn-export').onclick = e => R.ui.menu(R.exp.menu(), e.currentTarget);
  $('#btn-zoom-out').onclick = () => R.setZoom(R.zoom - 0.1);
  $('#btn-zoom-in').onclick = () => R.setZoom(R.zoom + 0.1);
  $('#btn-zoom').onclick = () => R.fitZoom();
  $('#top').addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); });

  // Largeur de la bibliothèque
  (function () {
    const w = R.store.get('sideW', 250);
    app.style.setProperty('--side-w', w + 'px');
    $('#split').addEventListener('pointerdown', e => {
      e.preventDefault();
      const move = ev => app.style.setProperty('--side-w', R.clamp(ev.clientX, 170, 480) + 'px');
      const up = ev => {
        removeEventListener('pointermove', move);
        removeEventListener('pointerup', up);
        R.store.set('sideW', R.clamp(ev.clientX, 170, 480));
      };
      addEventListener('pointermove', move);
      addEventListener('pointerup', up);
    });
  })();

  // ---------- Fil d'Ariane, titre, accueil ----------
  function renderWelcome() {
    const w = $('#welcome');
    w.textContent = '';
    const recent = L.flat().filter(f => f.m).sort((a, b) => b.m - a.m).slice(0, 7);
    w.append(
      R.el('h1', { text: 'Réplique' }),
      R.el('div', { class: 'sub', text: 'Vos cours, comme dans un cahier.' }),
      R.el('div', { class: 'acts' },
        R.el('button', { class: 'btn primary', text: 'Nouvelle fiche', onclick: () => L.newFiche() }),
        R.el('button', { class: 'btn', text: 'Nouvelle matière', onclick: () => L.newFolder('') }),
        R.el('button', { class: 'btn', text: 'Ouvrir une fiche…', onclick: () => R.ui.palette() })));
    if (recent.length) {
      w.append(R.el('h2', { text: 'Fiches récentes' }));
      for (const f of recent) {
        w.append(R.el('button', { class: 'recent', onclick: () => D.open(f.p) }, f.n, R.el('span', { text: f.crumbs.join(' › ') })));
      }
    }
    w.append(R.el('div', {
      class: 'tips',
      html: '<kbd>Ctrl</kbd> <kbd>K</kbd> ouvrir une fiche ou lancer une commande &nbsp;·&nbsp; <kbd>Ctrl</kbd> <kbd>M</kbd> formule<br>'
        + 'Dans le texte : <kbd>#</kbd> titre, <kbd>-</kbd> liste, <kbd>$x^2$</kbd> formule, <kbd>-&gt;</kbd> flèche<br>'
        + 'Double-clic dans une marge : écrire à cet endroit'
    }));
  }

  D.onChange = function () {
    const crumbs = $('#crumbs');
    crumbs.textContent = '';
    if (D.path) {
      const parts = D.path.replace(/\.fiche$/i, '').split('/').map(R.decName);
      parts.forEach((p, i) => {
        if (i) crumbs.append(R.el('span', { class: 'sep', text: '›' }));
        crumbs.append(i === parts.length - 1 ? R.el('b', { text: p }) : p);
      });
      document.title = parts[parts.length - 1] + ' — Réplique';
    } else {
      document.title = 'Réplique';
      renderWelcome();
    }
    L.render();
  };

  // ---------- Commandes (palette) ----------
  const hasDoc = () => !!D.path;
  R.cmds.push(
    { label: 'Nouvelle fiche', icon: 'filePlus', run: () => L.newFiche() },
    { label: 'Nouvelle matière', icon: 'folderPlus', run: () => L.newFolder('') },
    { label: 'Insérer une formule', icon: 'math', key: 'Ctrl+M', when: hasDoc, run: () => R.math.edit(null) },
    { label: 'Insérer un tableau', icon: 'table', when: hasDoc, run: () => R.ed.askTable() },
    { label: 'Insérer une zone de texte libre', icon: 'textbox', when: hasDoc, run: () => R.obj.place('text') },
    { label: 'Insérer une image ou une photo', icon: 'image', when: hasDoc, run: () => R.files.pick('image/*') },
    { label: 'Insérer un document (PDF, Word…)', icon: 'clip', when: hasDoc, run: () => R.files.pick('') },
    { label: 'Insérer un graphique, une courbe ou une frise', icon: 'chart', when: hasDoc, run: () => R.graph.edit(null) },
    { label: 'Insérer un dessin dans le texte', icon: 'pen', when: hasDoc, run: () => R.draw.create(false) },
    { label: 'Insérer un dessin libre sur la page', icon: 'pen', when: hasDoc, run: () => R.draw.create(true) },
    { label: 'Nouvelle page', icon: 'pagePlus', when: hasDoc, run: () => D.addPageAfter() },
    { label: 'Saut de page ici', icon: 'pagePlus', key: 'Ctrl+Entrée', when: hasDoc, run: () => D.pageBreak() },
    { label: 'Exporter en PDF', icon: 'export', when: hasDoc, run: () => R.exp.pdf() },
    { label: 'Exporter en page web (mise en ligne)', icon: 'globe', when: hasDoc, run: () => R.exp.html() },
    { label: 'Imprimer', icon: 'printer', when: hasDoc, run: () => R.exp.print() },
    { label: 'Fermer la fiche', icon: 'x', when: hasDoc, run: () => D.close() },
    { label: 'Sauvegarder toute la bibliothèque maintenant', icon: 'archive', run: backupNow },
    { label: 'Ouvrir le dossier des données', icon: 'folder', run: () => R.api('reveal', { what: 'data' }) },
    { label: 'Afficher ou masquer la bibliothèque', icon: 'sidebar', key: 'Ctrl+Maj+B', run: toggleSide },
    { label: 'Zoom : ajuster à la largeur', icon: 'search', when: hasDoc, run: () => R.fitZoom() },
    ...PAPERS.map(p => ({ label: 'Papier : ' + p[1], icon: 'paper', when: hasDoc, run: () => D.setMeta('paper', p[0]) })),
    ...FONTS.map(f => ({ label: f[1], icon: 'paper', when: hasDoc, run: () => D.setMeta('font', f[0]) })),
    { label: 'Fiche en noir et blanc', icon: 'contrast', when: hasDoc, run: () => D.setLook({ tone: 'nb' }) },
    { label: 'Fiche en couleur', icon: 'contrast', when: hasDoc, run: () => D.setLook({ tone: 'couleur' }) },
    { label: 'Choisir les couleurs du texte et des graphiques', icon: 'contrast', when: hasDoc, run: colorsDialog }
  );

  // ---------- Raccourcis ----------
  document.addEventListener('keydown', e => {
    if (!e.ctrlKey || e.altKey) return;
    const k = e.key.toLowerCase();
    const inField = !!(e.target.closest && e.target.closest('input, textarea, select'));
    if (k === 'k' || k === 'p') { e.preventDefault(); R.ui.palette(e.shiftKey ? '> ' : ''); return; }
    if (k === 's') { e.preventDefault(); D.flush().then(() => { if (D.path) R.ui.toast('Enregistré'); }); return; }
    if (e.shiftKey && k === 'b') { e.preventDefault(); toggleSide(); return; }
    if (inField || !D.path || $('.modal-back, .pal-back')) return;
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); R.hist.undo(); }
    else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); R.hist.redo(); }
    else if (k === 'm') { e.preventDefault(); R.math.edit(null); }
    else if (e.code === 'Digit1' || e.code === 'Numpad1') { e.preventDefault(); R.ed.setBlock('h1'); }
    else if (e.code === 'Digit2' || e.code === 'Numpad2') { e.preventDefault(); R.ed.setBlock('h2'); }
    else if (e.code === 'Digit3' || e.code === 'Numpad3') { e.preventDefault(); R.ed.setBlock('h3'); }
    else if (e.code === 'Digit0' || e.code === 'Numpad0') { e.preventDefault(); R.ed.setBlock('p'); }
    else if (e.code === 'NumpadAdd' || k === '+') { e.preventDefault(); R.setZoom(R.zoom + 0.1); }
    else if (e.code === 'NumpadSubtract') { e.preventDefault(); R.setZoom(R.zoom - 0.1); }
  });

  $('#scroll').addEventListener('wheel', e => {
    if (!e.ctrlKey || !D.path) return;
    e.preventDefault();
    R.setZoom(R.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
  }, { passive: false });

  // ---------- Enregistrement à la sortie ----------
  addEventListener('blur', () => { D.flush(); });
  if (window.chrome && chrome.webview) {
    chrome.webview.addEventListener('message', e => {
      if (e.data !== 'closing') return;
      try { R.obj.finishText(); R.draw.stop(); } catch (err) { /* on ferme quand même */ }
      D.flush().finally(() => chrome.webview.postMessage('closed'));
    });
  }

  // ---------- Démarrage ----------
  (async function init() {
    try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch (e) { /* valeur par défaut */ }
    R.ed.buildToolbar();
    if (R.store.get('noside', false)) app.classList.add('noside');
    await L.refresh();
    const z = R.store.get('zoom', 0);
    if (z) R.setZoom(z); else R.fitZoom();
    const last = R.store.get('last', null);
    if (last && L.flat().some(f => f.p === last)) await D.open(last);
    else D.onChange();
    if (window.chrome && chrome.webview) chrome.webview.postMessage('ready');
    // Sauvegarde automatique de la bibliothèque, au plus une fois par jour.
    setTimeout(() => { R.apiJson('backup', { minHours: 20 }).catch(() => { /* réessai au prochain lancement */ }); }, 20000);
  })();
})();
