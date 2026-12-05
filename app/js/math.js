'use strict';
// Formules de maths : rendu KaTeX (chargé seulement quand une fiche en contient) et éditeur.
(function () {
  const M = R.math = {};
  const D = R.doc;
  let ready = null;
  let pop = null;
  let palCache = null;

  M.load = () => ready || (ready = Promise.all([
    R.loadCss('vendor/katex/katex.min.css'),
    R.loadScript('vendor/katex/katex.min.js')
  ]));

  // Virgule décimale à la française : 2,5 ne doit pas être espacé comme une énumération.
  const prep = tex => tex.replace(/(\d),(\d)/g, '$1{,}$2');
  const isDisplay = el => !!(el.parentNode && el.parentNode.dataset && el.parentNode.dataset.type === 'math');

  M.render = function (el) {
    try {
      window.katex.render(prep(el.dataset.tex || ''), el, { displayMode: isDisplay(el), throwOnError: false, output: 'html', strict: false });
    } catch (e) {
      el.textContent = el.dataset.tex || '';
    }
  };

  // Rend les formules de `root` (toutes, ou seulement celles pas encore rendues).
  // Renvoie une promesse tenue une fois le rendu fait (immédiatement si KaTeX est déjà chargé).
  M.renderAll = function (root, pendingOnly) {
    const q = pendingOnly ? '.math:not(:has(.katex))' : '.math';
    if (!root.querySelector(q)) return Promise.resolve(false);
    const run = () => { for (const el of root.querySelectorAll(q)) M.render(el); return true; };
    if (window.katex) return Promise.resolve(run());
    return M.load().then(run, e => { R.ui.toast(e.message, 5000); return false; });
  };

  // Après un rendu : remise en page, puis une seconde fois quand les polices des formules sont arrivées.
  function settle(page) {
    M.renderAll(page, true).then(() => {
      if (!page.isConnected) return;
      D.reflow(page);
      return document.fonts.ready;
    }).then(() => { if (page.isConnected) D.reflow(page); });
  }

  // Insère une formule : dans le texte (au curseur ou à `range`), ou centrée sur sa propre ligne.
  // L'insertion est immédiate (le curseur ne bouge plus ensuite) ; seul le rendu peut attendre KaTeX.
  M.insert = function (tex, display, range) {
    const span = R.el('span', { class: 'math', contenteditable: 'false', data: { tex }, text: tex });
    let page;
    if (display) {
      const o = R.obj.make('math', span);
      o.dataset.align = 'center';
      const info = R.ed.insertBlock(o);
      page = info.page;
      D.caretTo(info.after, false);
    } else {
      if (!range) {
        if (!R.ed.restore()) { R.ui.toast('Placez d\'abord le curseur dans le texte.'); return; }
        range = getSelection().getRangeAt(0);
      }
      range.deleteContents();
      range.insertNode(span);
      // Une espace après la formule si rien ne suit, pour pouvoir continuer à écrire.
      let nx = span.nextSibling, added = false;
      if (!nx || nx.nodeType !== 3 || !nx.data.length) {
        nx = document.createTextNode('\u00a0');
        span.after(nx);
        added = true;
      }
      const host = span.closest('.body, .tb');
      if (host) host.focus({ preventScroll: true });
      getSelection().collapse(nx, added ? 1 : 0);
      page = span.closest('.page');
    }
    D.reflow(page);
    R.hist.commit();
    settle(page);
  };

  // ---------- Éditeur ----------
  // [aperçu LaTeX, texte inséré (§ = position du curseur), libellé en clair ?]
  const PAL = [
    ['Bases', [
      ['\\frac{a}{b}', '\\frac{§}{}'], ['x^n', '^{§}'], ['x_n', '_{§}'], ['\\sqrt{x}', '\\sqrt{§}'], ['\\sqrt[n]{x}', '\\sqrt[§]{}'],
      ['\\times'], ['\\div'], ['\\pm'], ['\\cdot'], ['\\leq'], ['\\geq'], ['\\neq'], ['\\approx'], ['\\infty'], ['\\pi'],
      ['(\\,x\\,)', '\\left(§\\right)'], ['|x|', '\\left|§\\right|'], ['x^\\circ', '^\\circ '], ['\\%', '\\,\\% ']
    ]],
    ['Ensembles et logique', [
      ['\\mathbb{R}', '\\mathbb{R}'], ['\\mathbb{N}', '\\mathbb{N}'], ['\\mathbb{Z}', '\\mathbb{Z}'], ['\\mathbb{Q}', '\\mathbb{Q}'], ['\\mathbb{C}', '\\mathbb{C}'],
      ['\\in'], ['\\notin'], ['\\subset'], ['\\cup'], ['\\cap'], ['\\emptyset'], ['\\forall'], ['\\exists'],
      ['\\Rightarrow'], ['\\Leftrightarrow'], ['\\to'], ['[a\\,;b]', '[§\\,;\\,]'], ['\\{\\,\\}', '\\{§\\}']
    ]],
    ['Analyse', [
      ['\\sum', '\\sum_{k=§}^{n} '], ['\\int', '\\int_{§}^{} \\,\\mathrm{d}x'], ['\\lim', '\\lim_{x \\to §} '], ['f\'(x)', 'f\'(x)'],
      ['\\ln', '\\ln(§)'], ['e^x', 'e^{§}'], ['\\sin', '\\sin(§)'], ['\\cos', '\\cos(§)'], ['\\tan', '\\tan(§)'],
      ['u_n', 'u_{n}'], ['u_{n+1}', 'u_{n+1}'], ['+\\infty', '+\\infty'], ['-\\infty', '-\\infty']
    ]],
    ['Géométrie et vecteurs', [
      ['\\vec{u}', '\\vec{§}'], ['\\overrightarrow{AB}', '\\overrightarrow{§}'], ['\\widehat{ABC}', '\\widehat{§}'], ['\\overline{z}', '\\overline{§}'],
      ['\\perp'], ['\\parallel'], ['\\lVert u\\rVert', '\\lVert § \\rVert'], ['\\binom{n}{k}', '\\binom{§}{}'],
      ['\\begin{pmatrix}x\\\\y\\end{pmatrix}', '\\begin{pmatrix} § \\\\  \\end{pmatrix}']
    ]],
    ['Lettres grecques', [
      ['\\alpha'], ['\\beta'], ['\\gamma'], ['\\delta'], ['\\Delta'], ['\\varepsilon'], ['\\theta'], ['\\lambda'], ['\\mu'],
      ['\\rho'], ['\\sigma'], ['\\tau'], ['\\varphi'], ['\\omega'], ['\\Omega']
    ]],
    ['Structures', [
      ['Système', '\\begin{cases} § \\\\  \\end{cases}', 1], ['Matrice 2×2', '\\begin{pmatrix} § &  \\\\  &  \\end{pmatrix}', 1],
      ['Calcul aligné', '\\begin{aligned} § &=  \\\\  &=  \\end{aligned}', 1], ['Texte', '\\text{§}', 1],
      ['Chimie', '\\mathrm{§}', 1], ['Flèche avec texte', '\\xrightarrow{§}', 1], ['Équilibre ⇌', '\\rightleftharpoons ', 1]
    ]]
  ];

  function insertSnippet(ta, snip, update) {
    const s = ta.selectionStart, e = ta.selectionEnd;
    const picked = ta.value.slice(s, e);
    const i = snip.indexOf('§');
    const text = i >= 0 ? snip.slice(0, i) + picked + snip.slice(i + 1) : snip;
    const caret = i >= 0 ? s + i + picked.length : s + text.length;
    ta.setRangeText(text, s, e, 'end');
    ta.selectionStart = ta.selectionEnd = caret;
    ta.focus();
    update();
  }

  function buildPalette(ta, update) {
    if (!palCache) {
      palCache = PAL.map(([name, keys]) => [name, keys.map(k => ({
        label: k[2] ? R.esc(k[0]) : window.katex.renderToString(k[0], { throwOnError: false, output: 'html' }),
        snip: k[1] || k[0] + ' '
      }))]);
    }
    const root = R.el('div', { class: 'math-pal' });
    for (const [name, keys] of palCache) {
      const row = R.el('div', { class: 'math-keys' });
      for (const k of keys) {
        row.append(R.el('button', { class: 'math-key', html: k.label, title: k.snip.replace('§', '').trim(), onclick: () => insertSnippet(ta, k.snip, update) }));
      }
      root.append(R.el('div', { class: 'math-grp', text: name }), row);
    }
    return root;
  }

  function outside(e) { if (pop && !pop.contains(e.target)) M.close(); }
  M.close = function () {
    if (!pop) return;
    pop.remove();
    pop = null;
    document.removeEventListener('pointerdown', outside, true);
  };

  // target : formule existante à modifier, ou null pour en insérer une au curseur.
  M.edit = async function (target) {
    if (!D.path) return;
    M.close();
    try { await M.load(); } catch (e) { R.ui.toast(e.message, 5000); return; }
    const saved = !target && R.ed.lastRange && R.ed.lastRange.startContainer.isConnected ? R.ed.lastRange.cloneRange() : null;
    const canInline = !!(saved && R.elOf(saved.startContainer).closest('.body, .tb'));

    const prev = R.el('div', { class: 'math-prev' });
    const ta = R.el('textarea', { class: 'field', spellcheck: 'false', placeholder: 'Écrivez la formule en LaTeX ou cliquez sur les boutons — ex. \\frac{1}{2}' });
    const chk = R.el('input', { type: 'checkbox' });
    if (!canInline) chk.checked = true;

    function update() {
      const tex = ta.value.trim();
      if (!tex) { prev.innerHTML = '<span class="ph">Aperçu de la formule</span>'; return; }
      try { window.katex.render(prep(tex), prev, { displayMode: true, throwOnError: true, output: 'html', strict: false }); }
      catch (e) { prev.innerHTML = '<span class="ph">Formule incomplète…</span>'; }
    }
    function ok() {
      const tex = ta.value.trim();
      const display = chk.checked || !canInline;
      M.close();
      if (target) {
        if (!target.isConnected) return;
        const page = target.closest('.page');
        if (!tex) (target.closest('.obj[data-type="math"]') || target).remove();
        else { target.dataset.tex = tex; M.render(target); }
        D.reflow(page);
        R.hist.commit();
        return;
      }
      if (!tex) return;
      if (saved) R.ed.lastRange = saved;
      M.insert(tex, display, null);
    }

    pop = R.el('div', {
      class: 'math-pop',
      onmousedown: e => { if (e.target !== ta && e.target !== chk) e.preventDefault(); }
    },
      prev, ta, buildPalette(ta, update),
      R.el('div', { class: 'math-foot' },
        target ? R.el('span', { class: 'grow' }) : R.el('label', null, chk, 'Centrée sur sa propre ligne'),
        R.el('button', { class: 'btn', text: 'Annuler', onclick: M.close }),
        R.el('button', { class: 'btn primary', text: target ? 'Modifier' : 'Insérer', onclick: ok })));
    $('#overlay').append(pop);

    if (target) ta.value = target.dataset.tex || '';
    ta.addEventListener('input', update);
    ta.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ok(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); M.close(); R.ed.restore(); }
    });
    update();

    // Placement près de la formule ou du curseur.
    let rc = null;
    if (target) rc = target.getBoundingClientRect();
    else if (saved) {
      rc = saved.getClientRects()[0] || R.elOf(saved.startContainer).getBoundingClientRect();
    }
    if (!rc) rc = { left: innerWidth / 2 - 235, bottom: 140, top: 140 };
    const w = pop.offsetWidth, h = pop.offsetHeight;
    let y = rc.bottom + 10;
    if (y + h > innerHeight - 8) y = rc.top - h - 10;
    pop.style.left = R.clamp(rc.left - 40, 8, innerWidth - w - 8) + 'px';
    pop.style.top = R.clamp(y, 8, Math.max(8, innerHeight - h - 8)) + 'px';

    document.addEventListener('pointerdown', outside, true);
    ta.focus();
    ta.select();
  };
})();
