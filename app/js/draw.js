'use strict';
// Dessin vectoriel (SVG) : crayon, ligne, flèche, rectangle, ellipse, gomme. Souris, pavé tactile ou stylet.
(function () {
  const W = R.draw = { active: null };
  const D = R.doc;
  const NS = 'http://www.w3.org/2000/svg';
  const barEl = $('#drawbar');
  const st = { tool: 'pen', width: 2, dash: false, grey: false };
  let svg = null, cur = null, pts = null, start = null;

  const TOOLS = [['pen', 'pen', 'Crayon'], ['line', 'line', 'Ligne'], ['arrow', 'arrow', 'Flèche'], ['rect', 'rect', 'Rectangle'], ['ellipse', 'ellipse', 'Ellipse'], ['eraser', 'eraser', 'Gomme : cliquez sur un trait']];

  function buildBar() {
    barEl.textContent = '';
    const b = (icon, title, on, fn, label) => barEl.append(R.el('button', {
      class: 'tb-btn' + (on ? ' on' : ''), title, html: (icon ? R.icon(icon) : '') + (label ? '<span class="lbl">' + label + '</span>' : ''),
      onclick: () => { fn(); buildBar(); }
    }));
    for (const [id, icon, title] of TOOLS) b(icon, title, st.tool === id, () => { st.tool = id; });
    barEl.append(R.el('span', { class: 'tb-sep' }));
    for (const [w, label] of [[1.2, 'Fin'], [2, 'Moyen'], [4, 'Épais']]) b(null, 'Épaisseur du trait', st.width === w, () => { st.width = w; }, label);
    barEl.append(R.el('span', { class: 'tb-sep' }));
    b('dash', 'Pointillés', st.dash, () => { st.dash = !st.dash; });
    b('contrast', 'Trait gris', st.grey, () => { st.grey = !st.grey; });
    barEl.append(R.el('span', { class: 'tb-sep' }));
    b('undo', 'Effacer le dernier trait', false, () => { if (svg && svg.lastChild) { svg.lastChild.remove(); touch(); } });
    barEl.append(R.el('button', { class: 'btn primary', text: 'Terminer', style: { height: '28px', marginLeft: '4px' }, onclick: () => W.stop() }));
  }
  barEl.addEventListener('mousedown', e => e.preventDefault());

  function touch() {
    const page = W.active && W.active.closest('.page');
    if (page) { D.touch(page); R.hist.commit(); }
  }
  function point(e) {
    const r = svg.getBoundingClientRect();
    return { x: Math.round((e.clientX - r.left) / R.zoom * 10) / 10, y: Math.round((e.clientY - r.top) / R.zoom * 10) / 10 };
  }
  function shape(tag) {
    const n = document.createElementNS(NS, tag);
    n.setAttribute('fill', 'none');
    n.setAttribute('stroke', st.grey ? '#8a8a8a' : 'currentColor');
    n.setAttribute('stroke-width', st.width);
    n.setAttribute('stroke-linecap', 'round');
    n.setAttribute('stroke-linejoin', 'round');
    if (st.dash) n.setAttribute('stroke-dasharray', (st.width * 3) + ' ' + (st.width * 2.5));
    svg.append(n);
    return n;
  }
  // Trait à main levée lissé (courbes passant par les milieux des segments).
  function smooth(p) {
    if (p.length < 3) return 'M' + p.map(q => q.x + ' ' + q.y).join('L');
    let d = 'M' + p[0].x + ' ' + p[0].y;
    for (let i = 1; i < p.length - 1; i++) {
      const mx = Math.round((p[i].x + p[i + 1].x) * 5) / 10, my = Math.round((p[i].y + p[i + 1].y) * 5) / 10;
      d += 'Q' + p[i].x + ' ' + p[i].y + ' ' + mx + ' ' + my;
    }
    const l = p[p.length - 1];
    return d + 'L' + l.x + ' ' + l.y;
  }
  function arrowPath(a, b) {
    const ang = Math.atan2(b.y - a.y, b.x - a.x), len = 7 + st.width * 2.5;
    const h = k => (Math.round((b.x - len * Math.cos(ang + k)) * 10) / 10) + ' ' + (Math.round((b.y - len * Math.sin(ang + k)) * 10) / 10);
    return 'M' + a.x + ' ' + a.y + 'L' + b.x + ' ' + b.y + 'M' + h(0.42) + 'L' + b.x + ' ' + b.y + 'L' + h(-0.42);
  }

  function down(e) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    if (st.tool === 'eraser') {
      if (e.target !== svg && svg.contains(e.target)) { e.target.remove(); touch(); }
      return;
    }
    svg.setPointerCapture(e.pointerId);
    start = point(e);
    if (st.tool === 'pen') { pts = [start]; cur = shape('path'); cur.setAttribute('d', 'M' + start.x + ' ' + start.y); }
    else if (st.tool === 'line') { cur = shape('line'); }
    else if (st.tool === 'arrow') { cur = shape('path'); }
    else if (st.tool === 'rect') { cur = shape('rect'); }
    else { cur = shape('ellipse'); }
    update(start);
  }
  function update(p) {
    if (!cur) return;
    const a = start;
    if (st.tool === 'pen') {
      const l = pts[pts.length - 1];
      if (Math.abs(p.x - l.x) + Math.abs(p.y - l.y) < 2) return;
      pts.push(p);
      cur.setAttribute('d', 'M' + pts.map(q => q.x + ' ' + q.y).join('L'));
    } else if (st.tool === 'line') {
      cur.setAttribute('x1', a.x); cur.setAttribute('y1', a.y); cur.setAttribute('x2', p.x); cur.setAttribute('y2', p.y);
    } else if (st.tool === 'arrow') {
      cur.setAttribute('d', arrowPath(a, p));
    } else if (st.tool === 'rect') {
      cur.setAttribute('x', Math.min(a.x, p.x)); cur.setAttribute('y', Math.min(a.y, p.y));
      cur.setAttribute('width', Math.abs(p.x - a.x)); cur.setAttribute('height', Math.abs(p.y - a.y));
    } else {
      cur.setAttribute('cx', (a.x + p.x) / 2); cur.setAttribute('cy', (a.y + p.y) / 2);
      cur.setAttribute('rx', Math.abs(p.x - a.x) / 2); cur.setAttribute('ry', Math.abs(p.y - a.y) / 2);
    }
  }
  function move(e) { if (cur) update(point(e)); }
  function up(e) {
    if (!cur) return;
    const p = point(e);
    const tiny = Math.abs(p.x - start.x) + Math.abs(p.y - start.y) < 3;
    if (st.tool === 'pen') {
      if (pts.length < 2) cur.setAttribute('d', 'M' + start.x + ' ' + start.y + 'l0.1 0');   // simple point
      else cur.setAttribute('d', smooth(pts));
    } else if (tiny) cur.remove();
    cur = null;
    pts = null;
    touch();
  }

  // Passe un objet « dessin » en mode dessin.
  W.start = function (o) {
    if (W.active === o) return;
    W.stop();
    R.sel.clear();
    W.active = o;
    svg = o.querySelector('svg');
    if (!svg) { svg = document.createElementNS(NS, 'svg'); o.append(svg); }
    o.classList.add('editing');
    svg.addEventListener('pointerdown', down);
    svg.addEventListener('pointermove', move);
    svg.addEventListener('pointerup', up);
    svg.addEventListener('pointercancel', up);
    buildBar();
    barEl.hidden = false;
  };

  W.stop = function () {
    const o = W.active;
    if (!o) return;
    svg.removeEventListener('pointerdown', down);
    svg.removeEventListener('pointermove', move);
    svg.removeEventListener('pointerup', up);
    svg.removeEventListener('pointercancel', up);
    o.classList.remove('editing');
    barEl.hidden = true;
    W.active = null;
    cur = null;
    const empty = !svg.firstChild;
    svg = null;
    const page = o.closest('.page');
    if (!page) return;
    if (empty) {
      o.remove();
      if (o.classList.contains('free')) D.touch(page); else D.reflow(page);
      R.hist.commit();
    } else {
      R.sel.set(o);
    }
  };

  // Nouveau dessin : dans le texte (pleine largeur) ou libre sur la page.
  W.create = function (free) {
    if (!D.path) return;
    const o = R.obj.make('draw', document.createElementNS(NS, 'svg'));
    if (free) {
      o.style.width = '360px';
      o.style.height = '240px';
      R.obj.insertFree(o);
    } else {
      const lh = D.lineHeight();
      o.style.width = D.bodyOf(D.currentPage()).clientWidth + 'px';
      o.style.height = (lh * 8) + 'px';
      R.obj.insertFlow(o);
    }
    W.start(o);
  };

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && W.active && !$('.modal-back, .pal-back')) W.stop();
  });
})();
