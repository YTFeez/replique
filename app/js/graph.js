'use strict';
// Graphiques SVG (fond transparent) : courbes de fonctions, barres, lignes, secteurs, frises.
// En noir et blanc, ou dans la couleur choisie pour la fiche.
(function () {
  const G = R.graph = {};
  const D = R.doc;

  // ---------- Petit analyseur d'expressions : « 2x^2 - 3 », « sin(x)/x », « racine(x) »… ----------
  const FN = {
    sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
    arcsin: Math.asin, arccos: Math.acos, arctan: Math.atan,
    sqrt: Math.sqrt, racine: Math.sqrt, abs: Math.abs, exp: Math.exp, ln: Math.log, log: Math.log10, ent: Math.floor
  };
  const FNAMES = Object.keys(FN).sort((a, b) => b.length - a.length);

  G.compile = function (src) {
    let s = String(src).toLowerCase().replace(/\s+/g, '')
      .replace(/,/g, '.').replace(/π/g, 'pi').replace(/²/g, '^2').replace(/³/g, '^3')
      .replace(/×/g, '*').replace(/[÷:]/g, '/').replace(/√/g, 'sqrt').replace(/−/g, '-');
    s = s.replace(/^[a-z]\(x\)=/, '').replace(/^y=/, '');
    if (!s) throw new Error('expression vide');
    let i = 0;

    function expr() {
      let a = term();
      while (s[i] === '+' || s[i] === '-') {
        const op = s[i++], b = term(), l = a;
        a = op === '+' ? x => l(x) + b(x) : x => l(x) - b(x);
      }
      return a;
    }
    function term() {
      let a = unary();
      for (;;) {
        const c = s[i];
        if (c === '*' || c === '/') {
          i++;
          const b = unary(), l = a;
          a = c === '*' ? x => l(x) * b(x) : x => l(x) / b(x);
        } else if (c !== undefined && /[a-z0-9.(]/.test(c)) {   // multiplication implicite : 2x, 3(x+1)
          const b = power(), l = a;
          a = x => l(x) * b(x);
        } else return a;
      }
    }
    function unary() {
      if (s[i] === '-') { i++; const a = unary(); return x => -a(x); }
      if (s[i] === '+') { i++; return unary(); }
      return power();
    }
    function power() {
      const b = atom();
      if (s[i] === '^') { i++; const e = unary(); return x => Math.pow(b(x), e(x)); }
      return b;
    }
    function atom() {
      const c = s[i];
      if (c === '(') {
        i++;
        const a = expr();
        if (s[i] !== ')') throw new Error('parenthèse non fermée');
        i++;
        return a;
      }
      const rest = s.slice(i);
      const num = /^(\d+\.?\d*|\.\d+)/.exec(rest);
      if (num) { i += num[0].length; const v = parseFloat(num[0]); return () => v; }
      for (const name of FNAMES) {
        if (rest.startsWith(name)) {
          i += name.length;
          const f = FN[name];
          const arg = s[i] === '(' ? atom() : unary();
          return x => f(arg(x));
        }
      }
      if (rest.startsWith('pi')) { i += 2; return () => Math.PI; }
      if (c === 'x') { i++; return x => x; }
      if (c === 'e') { i++; return () => Math.E; }
      throw new Error(c === undefined ? 'expression incomplète' : 'symbole inconnu « ' + c + ' »');
    }

    const f = expr();
    if (i < s.length) throw new Error('caractère inattendu « ' + s[i] + ' »');
    return f;
  };

  // ---------- Outils SVG ----------
  const fmt = v => {
    const r = +(+v).toPrecision(6);
    return String(Math.abs(r) < 1e-12 ? 0 : r).replace('.', ',');
  };
  const num = (v, def) => { const n = typeof v === 'number' ? v : parseFloat(String(v == null ? '' : v).replace(',', '.')); return isFinite(n) ? n : def; };
  const px = v => (Math.round(v * 10) / 10);
  const line = (x1, y1, x2, y2, stroke, w, dash) => '<line x1="' + px(x1) + '" y1="' + px(y1) + '" x2="' + px(x2) + '" y2="' + px(y2)
    + '" stroke="' + stroke + '" stroke-width="' + (w || 1) + '"' + (dash ? ' stroke-dasharray="' + dash + '"' : '') + '/>';
  const text = (x, y, str, anchor, extra) => '<text x="' + px(x) + '" y="' + px(y) + '" text-anchor="' + (anchor || 'middle') + '"' + (extra || '') + '>' + R.esc(str) + '</text>';
  function niceStep(raw) {
    if (!(raw > 0) || !isFinite(raw)) return 1;
    const p = Math.pow(10, Math.floor(Math.log10(raw)));
    const n = raw / p;
    return (n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10) * p;
  }
  const DASH = ['', '7 4', '2 3', '9 3 2 3'];
  const GREYS = ['#2b2b2b', '#5c5c5c', '#8a8a8a', '#3f3f3f', '#707070', '#a3a3a3', '#4a4a4a', '#969696'];
  const SHIFTS = [0, 160, 40, 210, 280, 85, 320];

  function hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }
  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    let h = 0;
    const l = (max + min) / 2;
    if (d) {
      switch (max) {
        case r: h = (g - b) / d + (g < b ? 6 : 0); break;
        case g: h = (b - r) / d + 2; break;
        default: h = (r - g) / d + 4;
      }
      h *= 60;
    }
    const s = d ? (l > 0.5 ? d / (2 - max - min) : d / (max + min)) : 0;
    return { h, s: s * 100, l: l * 100 };
  }
  function hslToHex(h, s, l) {
    s /= 100; l /= 100;
    const a = s * Math.min(l, 1 - l);
    const f = n => {
      const k = (n + h / 30) % 12;
      const c = l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
      return Math.round(255 * c).toString(16).padStart(2, '0');
    };
    return '#' + f(0) + f(8) + f(4);
  }
  // Couleurs du graphique selon le réglage de la fiche. Le fond reste toujours transparent.
  function theme() {
    const meta = (R.doc && R.doc.meta) || {};
    const color = meta.tone === 'couleur';
    const accent = /^#[0-9a-f]{6}$/i.test(meta.accent || '') ? meta.accent : '#1d4ed8';
    const base = color ? rgbToHsl(hexToRgb(accent).r, hexToRgb(accent).g, hexToRgb(accent).b) : null;
    return {
      color,
      ink: color ? accent : '#111111',
      grid: '#6e6e6e',
      series(i) {
        if (!color) return '#111111';
        if (i === 0 || base.s < 12) return accent;
        return hslToHex((base.h + SHIFTS[i % SHIFTS.length]) % 360, Math.max(base.s, 58), Math.min(Math.max(base.l, 30), 42));
      }
    };
  }

  // ---------- Courbes ----------
  function plotFn(spec, W, H, top, errs) {
    const fns = [];
    for (const raw of spec.fns || []) {
      const t = raw.trim();
      if (!t) continue;
      try { fns.push({ label: t, f: G.compile(t) }); } catch (e) { errs.push(t + ' : ' + e.message); }
    }
    let xmin = num(spec.xmin, -5), xmax = num(spec.xmax, 5);
    if (!(xmax > xmin)) { xmin = -5; xmax = 5; }
    const pl = 12, pr = 12, pt = top + 8, pb = 12;
    const pw = W - pl - pr, ph = H - pt - pb;
    const N = Math.max(120, Math.round(pw * 1.5));
    const samples = fns.map(fn => {
      const ys = new Float64Array(N + 1);
      for (let k = 0; k <= N; k++) {
        let y;
        try { y = fn.f(xmin + (xmax - xmin) * k / N); } catch (e) { y = NaN; }
        ys[k] = y;
      }
      return ys;
    });

    let ymin = num(spec.ymin, NaN), ymax = num(spec.ymax, NaN);
    if (!(ymax > ymin)) {
      const all = [];
      for (const ys of samples) for (const y of ys) if (isFinite(y)) all.push(y);
      all.sort((a, b) => a - b);
      if (all.length) {
        let lo = all[Math.floor(all.length * 0.03)], hi = all[Math.max(0, Math.ceil(all.length * 0.97) - 1)];
        if (hi - lo < 1e-9) { lo -= 1; hi += 1; }
        const pad = (hi - lo) * 0.12;
        ymin = lo - pad;
        ymax = hi + pad;
        if (ymin > 0 && ymin < (ymax - ymin) * 0.7) ymin = -(ymax - ymin) * 0.06;
        if (ymax < 0 && -ymax < (ymax - ymin) * 0.7) ymax = (ymax - ymin) * 0.06;
      } else { ymin = -5; ymax = 5; }
    }
    const sx = x => pl + (x - xmin) / (xmax - xmin) * pw;
    const sy = y => pt + (ymax - y) / (ymax - ymin) * ph;
    const xs = niceStep((xmax - xmin) / Math.max(3, pw / 52)), ys = niceStep((ymax - ymin) / Math.max(3, ph / 40));
    const c = theme();
    const axisY = ymin <= 0 && ymax >= 0 ? sy(0) : pt + ph;       // position de l'axe des abscisses
    const axisX = xmin <= 0 && xmax >= 0 ? sx(0) : pl;            // position de l'axe des ordonnées
    const lblBelow = axisY + 14 <= H - 1, lblLeft = axisX - 22 >= 0;
    let s = '';

    for (let v = Math.ceil(xmin / xs - 1e-9) * xs; v <= xmax + xs * 1e-6; v += xs) {
      const X = sx(v);
      s += line(X, pt, X, pt + ph, c.grid);
      if (Math.abs(v) > xs * 1e-6) s += line(X, axisY - 3, X, axisY + 3, c.ink) + text(X, lblBelow ? axisY + 14 : axisY - 6, fmt(v));
    }
    for (let v = Math.ceil(ymin / ys - 1e-9) * ys; v <= ymax + ys * 1e-6; v += ys) {
      const Y = sy(v);
      s += line(pl, Y, pl + pw, Y, c.grid);
      if (Math.abs(v) > ys * 1e-6) s += line(axisX - 3, Y, axisX + 3, Y, c.ink) + text(lblLeft ? axisX - 6 : axisX + 6, Y + 4, fmt(v), lblLeft ? 'end' : 'start');
    }
    // Axes fléchés
    s += line(pl, axisY, pl + pw, axisY, c.ink, 1.3) + '<path d="M' + px(pl + pw - 6) + ' ' + px(axisY - 3.5) + 'L' + px(pl + pw) + ' ' + px(axisY) + 'L' + px(pl + pw - 6) + ' ' + px(axisY + 3.5) + '" fill="none" stroke="' + c.ink + '" stroke-width="1.3"/>';
    s += line(axisX, pt + ph, axisX, pt, c.ink, 1.3) + '<path d="M' + px(axisX - 3.5) + ' ' + px(pt + 6) + 'L' + px(axisX) + ' ' + px(pt) + 'L' + px(axisX + 3.5) + ' ' + px(pt + 6) + '" fill="none" stroke="' + c.ink + '" stroke-width="1.3"/>';
    if (lblBelow && lblLeft && xmin < 0 && ymin < 0) s += text(axisX - 6, axisY + 14, '0', 'end');

    const clip = 'c' + R.uid();
    s += '<clipPath id="' + clip + '"><rect x="' + pl + '" y="' + pt + '" width="' + px(pw) + '" height="' + px(ph) + '"/></clipPath><g clip-path="url(#' + clip + ')">';
    const range = ymax - ymin;
    samples.forEach((ysamp, fi) => {
      let d = '', pen = false, prev = NaN;
      for (let k = 0; k <= N; k++) {
        const y = ysamp[k];
        const okY = isFinite(y) && y > ymin - 3 * range && y < ymax + 3 * range;
        if (!okY || (pen && Math.abs(y - prev) > range * 1.5)) { pen = false; if (!okY) continue; }
        d += (pen ? 'L' : 'M') + px(pl + pw * k / N) + ' ' + px(sy(y));
        pen = true;
        prev = y;
      }
      if (d) s += '<path d="' + d + '" fill="none" stroke="' + c.series(fi) + '" stroke-width="1.8" stroke-linejoin="round"' + (DASH[fi % 4] ? ' stroke-dasharray="' + DASH[fi % 4] + '"' : '') + '/>';
    });
    s += '</g>';

    // Légende
    if (fns.length && spec.legend !== false) {
      const lw = Math.min(pw - 10, 34 + Math.max(...fns.map(f => f.label.length)) * 6.2);
      const lx = pl + pw - lw - 4, ly = pt + 4;
      fns.forEach((f, k) => {
        const y = ly + 12 + k * 15;
        s += line(lx + 5, y - 3, lx + 25, y - 3, c.series(k), 1.8, DASH[k % 4]) + text(lx + 30, y, f.label, 'start');
      });
    }
    return s;
  }

  // ---------- Barres et ligne ----------
  function plotBars(spec, W, H, top, asLine) {
    const data = (spec.data || []).filter(d => isFinite(d[1]));
    if (!data.length) return text(W / 2, H / 2, 'Saisissez des données : « Nom ; valeur »');
    const pl = 44, pr = 12, pt = top + 14, pb = 24;
    const pw = W - pl - pr, ph = H - pt - pb;
    const c = theme();
    const vals = data.map(d => d[1]);
    const st = niceStep((Math.max(...vals, 0) - Math.min(...vals, 0) || 1) / Math.max(2, ph / 36));
    const hi = Math.max(st, Math.ceil(Math.max(...vals, 0) / st - 1e-9) * st);
    const lo = Math.floor(Math.min(...vals, 0) / st + 1e-9) * st;
    const sy = v => pt + (hi - v) / (hi - lo) * ph;
    let s = '';
    for (let v = lo; v <= hi + st * 1e-6; v += st) {
      const Y = sy(v);
      s += line(pl, Y, pl + pw, Y, Math.abs(v) < st * 1e-6 ? c.ink : c.grid) + text(pl - 6, Y + 4, fmt(v), 'end');
    }
    s += line(pl, pt, pl, pt + ph, c.ink, 1.2);
    const band = pw / data.length;
    const maxChars = Math.max(2, Math.floor(band / 6.3));
    let poly = '';
    data.forEach((d, k) => {
      const cx = pl + band * (k + 0.5), Y = sy(d[1]), Y0 = sy(0);
      const lbl = d[0].length > maxChars ? d[0].slice(0, maxChars - 1) + '…' : d[0];
      s += text(cx, pt + ph + 15, lbl);
      if (asLine) {
        poly += (k ? 'L' : 'M') + px(cx) + ' ' + px(Y);
        s += '<circle cx="' + px(cx) + '" cy="' + px(Y) + '" r="3" fill="' + c.ink + '"/>';
      } else {
        const bw = Math.min(64, band * 0.62);
        const fill = c.color ? c.series(k) : GREYS[k % GREYS.length];
        s += '<rect x="' + px(cx - bw / 2) + '" y="' + px(Math.min(Y, Y0)) + '" width="' + px(bw) + '" height="' + px(Math.abs(Y0 - Y)) + '" fill="' + fill + '" stroke="' + c.ink + '"/>';
      }
      s += text(cx, (d[1] >= 0 ? Y - 5 : Y + 13), fmt(d[1]));
    });
    if (asLine) s = s.replace(/<circle/, '<path d="' + poly + '" fill="none" stroke="' + c.ink + '" stroke-width="1.8"/><circle');
    return s;
  }

  // ---------- Secteurs ----------
  function plotPie(spec, W, H, top) {
    const data = (spec.data || []).filter(d => d[1] > 0);
    const total = data.reduce((a, d) => a + d[1], 0);
    if (!total) return text(W / 2, H / 2, 'Saisissez des données : « Nom ; valeur »');
    const c = theme();
    const cx = W / 2, cy = top + (H - top) / 2, r = Math.max(20, Math.min(W / 2 - 96, (H - top) / 2 - 22));
    let a = -Math.PI / 2, s = '';
    data.forEach((d, k) => {
      const da = d[1] / total * Math.PI * 2, b = a + da, mid = a + da / 2;
      const fill = c.color ? c.series(k) : GREYS[k % GREYS.length];
      if (data.length === 1) s += '<circle cx="' + px(cx) + '" cy="' + px(cy) + '" r="' + px(r) + '" fill="' + fill + '" stroke="#fff" stroke-width="1.5"/>';
      else {
        s += '<path d="M' + px(cx) + ' ' + px(cy) + 'L' + px(cx + r * Math.cos(a)) + ' ' + px(cy + r * Math.sin(a))
          + 'A' + px(r) + ' ' + px(r) + ' 0 ' + (da > Math.PI ? 1 : 0) + ' 1 ' + px(cx + r * Math.cos(b)) + ' ' + px(cy + r * Math.sin(b))
          + 'Z" fill="' + fill + '" stroke="#fff" stroke-width="1.5"/>';
      }
      const ex = cx + (r + 5) * Math.cos(mid), ey = cy + (r + 5) * Math.sin(mid);
      const tx = cx + (r + 13) * Math.cos(mid), ty = cy + (r + 13) * Math.sin(mid);
      s += line(cx + r * Math.cos(mid), cy + r * Math.sin(mid), ex, ey, c.ink);
      s += text(tx, ty + 4, d[0] + ' (' + fmt(Math.round(d[1] / total * 1000) / 10) + ' %)', Math.cos(mid) >= 0 ? 'start' : 'end');
      a = b;
    });
    return s;
  }

  // ---------- Frise chronologique ----------
  function dateValue(str) {
    const dmy = /^(\d{1,2})\/(\d{1,2})\/(-?\d{1,4})$/.exec(str.trim());
    if (dmy) return +dmy[3] + (+dmy[2] - 1) / 12 + (+dmy[1] - 1) / 365;
    const m = /-?\d+(?:[.,]\d+)?/.exec(str.replace(/\s/g, ''));
    return m ? parseFloat(m[0].replace(',', '.')) : NaN;
  }
  function plotFrise(spec, W, H, top) {
    const ev = (spec.data || []).map(d => ({ date: d[0], label: String(d[1] || ''), v: dateValue(String(d[0])) })).filter(e => isFinite(e.v)).sort((a, b) => a.v - b.v);
    if (!ev.length) return text(W / 2, H / 2, 'Saisissez des événements : « date ; événement »');
    const c = theme();
    const pl = 26, pr = 30, pw = W - pl - pr;
    const y = top + (H - top) / 2;
    let lo = ev[0].v, hi = ev[ev.length - 1].v;
    if (hi === lo) { lo -= 1; hi += 1; }
    const pad = (hi - lo) * 0.06;
    lo -= pad; hi += pad;
    const sx = v => pl + (v - lo) / (hi - lo) * pw;
    let s = line(pl - 14, y, W - 10, y, c.ink, 2) + '<path d="M' + px(W - 18) + ' ' + px(y - 5) + 'L' + px(W - 10) + ' ' + px(y) + 'L' + px(W - 18) + ' ' + px(y + 5) + '" fill="none" stroke="' + c.ink + '" stroke-width="2"/>';
    const room = Math.max(18, (H - top) / 2 - 30);
    ev.forEach((e, k) => {
      const X = sx(e.v), up = k % 2 === 0, far = (k >> 1) % 2 === 1;
      const len = Math.min(room, far ? 46 : 20);
      const ty = up ? y - len : y + len;
      s += line(X, y, X, ty, c.ink) + '<circle cx="' + px(X) + '" cy="' + px(y) + '" r="3.2" fill="' + c.ink + '"/>';
      const anchor = X < 70 ? 'start' : X > W - 70 ? 'end' : 'middle';
      const tx = anchor === 'start' ? X - 4 : anchor === 'end' ? X + 4 : X;
      s += text(tx, up ? ty - 16 : ty + 12, String(e.date), anchor, ' font-weight="700"');
      s += text(tx, up ? ty - 4 : ty + 24, e.label, anchor);
    });
    return s;
  }

  // ---------- Rendu ----------
  G.svg = function (spec, W, H) {
    W = Math.max(120, Math.round(W));
    H = Math.max(80, Math.round(H));
    const errs = [];
    const top = spec.title ? 22 : 0;
    let inner;
    try {
      inner = spec.kind === 'fn' ? plotFn(spec, W, H, top, errs)
        : spec.kind === 'pie' ? plotPie(spec, W, H, top)
          : spec.kind === 'frise' ? plotFrise(spec, W, H, top)
            : plotBars(spec, W, H, top, spec.kind === 'line');
    } catch (e) {
      inner = '';
      errs.push(e.message);
    }
    const c = theme();
    const title = spec.title ? text(W / 2, 16, spec.title, 'middle', ' font-size="13" font-weight="700"') : '';
    return {
      svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="' + c.ink + '" style="background:none">'
        + title + inner + '</svg>',
      errs
    };
  };

  G.refreshAll = function () {
    let changed = false;
    for (const o of document.querySelectorAll('#pages .obj[data-type="graph"]')) {
      const before = o.innerHTML;
      G.render(o);
      if (o.innerHTML !== before) changed = true;
    }
    return changed;
  };

  G.render = function (o) {
    let spec;
    try { spec = JSON.parse(o.dataset.spec); } catch (e) { return; }
    o.innerHTML = G.svg(spec, o.clientWidth || 440, o.clientHeight || 290).svg;
  };

  // ---------- Fenêtre de création / modification ----------
  const KINDS = [['fn', 'Courbes de fonctions'], ['bar', 'Diagramme en barres'], ['line', 'Courbe de données'], ['pie', 'Diagramme circulaire'], ['frise', 'Frise chronologique']];
  const SAMPLE = {
    fn: 'x^2 - 2\nsin(x)',
    bar: 'Europe ; 745\nAsie ; 4700\nAfrique ; 1400\nAmériques ; 1030',
    line: '1950 ; 2,5\n1975 ; 4,1\n2000 ; 6,1\n2025 ; 8,2',
    pie: 'Agriculture ; 3\nIndustrie ; 20\nServices ; 77',
    frise: '1789 ; Révolution française\n1804 ; Sacre de Napoléon\n1815 ; Waterloo\n1848 ; IIe République'
  };
  const HINT = {
    fn: 'Une fonction par ligne. Exemples : 2x+1, x^2, 1/x, sin(x), racine(x), exp(x), ln(x), abs(x).',
    bar: 'Une ligne par barre : « Nom ; valeur ».',
    line: 'Une ligne par point : « Nom ; valeur ».',
    pie: 'Une ligne par part : « Nom ; valeur ».',
    frise: 'Une ligne par événement : « date ; événement ». La date peut être une année ou jj/mm/aaaa.'
  };

  function specToText(spec) {
    if (spec.kind === 'fn') return (spec.fns || []).join('\n');
    return (spec.data || []).map(d => d[0] + ' ; ' + (typeof d[1] === 'number' ? fmt(d[1]) : d[1])).join('\n');
  }

  G.edit = function (o) {
    if (!D.path) return;
    const init = o ? JSON.parse(o.dataset.spec) : { kind: 'fn', title: '', fns: SAMPLE.fn.split('\n'), xmin: -5, xmax: 5 };
    const field = (attrs) => R.el('input', Object.assign({ class: 'field', type: 'text', spellcheck: 'false' }, attrs));
    const kind = R.el('select', { class: 'field' }, KINDS.map(k => R.el('option', { value: k[0], text: k[1] })));
    kind.value = init.kind;
    const title = field({ value: init.title || '', placeholder: 'Titre (facultatif)' });
    const ta = R.el('textarea', { class: 'field', spellcheck: 'false' });
    ta.value = specToText(init);
    const xmin = field({ value: init.xmin != null ? fmt(init.xmin) : '-5' }), xmax = field({ value: init.xmax != null ? fmt(init.xmax) : '5' });
    const ymin = field({ value: init.ymin != null ? fmt(init.ymin) : '', placeholder: 'auto' }), ymax = field({ value: init.ymax != null ? fmt(init.ymax) : '', placeholder: 'auto' });
    const ranges = R.el('div', null,
      R.el('div', { class: 'form-row' }, R.el('label', { text: 'x de' }), xmin, R.el('label', { text: 'à' }), xmax),
      R.el('div', { class: 'form-row' }, R.el('label', { text: 'y de' }), ymin, R.el('label', { text: 'à' }), ymax));
    const hint = R.el('div', { class: 'hint' });
    const err = R.el('div', { class: 'graph-err' });
    const prev = R.el('div', { class: 'graph-prev' });
    let lastKind = init.kind;

    function read() {
      const k = kind.value;
      const spec = { kind: k, title: title.value.trim() };
      const lines = ta.value.split('\n').map(l => l.trim()).filter(Boolean);
      if (k === 'fn') {
        spec.fns = lines;
        spec.xmin = num(xmin.value, -5);
        spec.xmax = num(xmax.value, 5);
        if (ymin.value.trim() && ymax.value.trim()) { spec.ymin = num(ymin.value, null); spec.ymax = num(ymax.value, null); }
      } else {
        spec.data = lines.map(l => {
          const i = l.indexOf(';');
          if (i < 0) return null;
          const a = l.slice(0, i).trim(), b = l.slice(i + 1).trim();
          return k === 'frise' ? [a, b] : [a, num(b.replace(/\s/g, ''), NaN)];
        }).filter(Boolean);
      }
      return spec;
    }
    function update() {
      const k = kind.value;
      if (k !== lastKind) {
        if (!ta.value.trim() || ta.value.trim() === SAMPLE[lastKind]) ta.value = SAMPLE[k];
        lastKind = k;
      }
      ranges.hidden = k !== 'fn';
      hint.textContent = HINT[k];
      const res = G.svg(read(), 440, 290);
      prev.innerHTML = res.svg;
      err.textContent = res.errs.join(' · ');
    }
    const updateLater = R.debounce(update, 180);

    const form = R.el('div', null,
      R.el('div', { class: 'form-row' }, kind),
      R.el('div', { class: 'form-row' }, title),
      ta, hint, err, ranges);
    const content = R.el('div', { class: 'graph-dlg' }, form, prev);
    content.addEventListener('input', updateLater);
    kind.addEventListener('change', update);

    R.ui.modal({
      title: o ? 'Modifier le graphique' : 'Nouveau graphique', width: 800, content,
      buttons: [
        { label: 'Annuler', value: null },
        {
          label: o ? 'Modifier' : 'Insérer', kind: 'primary', action: m => {
            const spec = read();
            m.close(true);
            if (o) {
              if (!o.isConnected) return;
              o.dataset.spec = JSON.stringify(spec);
              G.render(o);
              D.touch(o.closest('.page'));
              R.hist.commit();
            } else {
              const g = R.obj.make('graph');
              g.dataset.spec = JSON.stringify(spec);
              g.dataset.align = 'center';
              g.style.width = '440px';
              g.style.height = '290px';
              g.innerHTML = G.svg(spec, 440, 290).svg;
              R.obj.insertFlow(g);
              R.sel.set(g);
            }
          }
        }
      ]
    });
    update();
    ta.focus();
  };
})();
