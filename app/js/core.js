'use strict';
// Socle : espace de noms R, petits utilitaires, icônes, accès au disque via l'hôte.

const R = window.R = { zoom: 1, cmds: [], errors: [] };
const $ = (sel, root) => (root || document).querySelector(sel);
const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

window.addEventListener('error', e => { R.errors.push(String(e.message) + ' @' + (e.filename || '').split('/').pop() + ':' + e.lineno); });
window.addEventListener('unhandledrejection', e => { R.errors.push('rejet: ' + (e.reason && e.reason.message || e.reason)); });

R.el = function (tag, attrs, ...kids) {
  const e = document.createElement(tag);
  if (attrs) {
    for (const k in attrs) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'html') e.innerHTML = v;
      else if (k === 'text') e.textContent = v;
      else if (k === 'data') Object.assign(e.dataset, v);
      else if (k === 'style') Object.assign(e.style, v);
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) e.append(kid);
  return e;
};

R.debounce = function (fn, ms) {
  let t = 0;
  const d = (...a) => { clearTimeout(t); t = setTimeout(() => { t = 0; fn(...a); }, ms); };
  d.flush = (...a) => { if (t) { clearTimeout(t); t = 0; fn(...a); } };
  d.cancel = () => { clearTimeout(t); t = 0; };
  d.pending = () => !!t;
  return d;
};

R.esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
R.uid = () => Math.random().toString(36).slice(2, 8);
R.clamp = (v, a, b) => Math.max(a, Math.min(b, v));
R.norm = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
R.elOf = n => n && (n.nodeType === 1 ? n : n.parentElement);
R.store = {
  get(k, def) { try { const v = localStorage.getItem('rpl.' + k); return v == null ? def : JSON.parse(v); } catch (e) { return def; } },
  set(k, v) { try { localStorage.setItem('rpl.' + k, JSON.stringify(v)); } catch (e) { /* stockage indisponible */ } }
};

const loaded = {};
R.loadScript = src => loaded[src] || (loaded[src] = new Promise((ok, ko) => {
  const s = document.createElement('script');
  s.src = src; s.onload = ok; s.onerror = () => ko(new Error('Chargement impossible : ' + src));
  document.head.append(s);
}));
R.loadCss = href => loaded[href] || (loaded[href] = new Promise((ok, ko) => {
  const l = document.createElement('link');
  l.rel = 'stylesheet'; l.href = href; l.onload = ok; l.onerror = () => ko(new Error('Chargement impossible : ' + href));
  document.head.append(l);
}));

// ---------- Accès disque ----------
R.api = async function (name, params, body) {
  const qs = params
    ? '?' + Object.entries(params).filter(([, v]) => v != null).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&')
    : '';
  const res = await fetch('/api/' + name + qs, { method: 'POST', body: body == null ? undefined : body });
  if (!res.ok) {
    let msg = 'Erreur ' + res.status;
    try { msg = (await res.json()).error || msg; } catch (e) { /* réponse sans détail */ }
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return res;
};
R.apiJson = async (name, params, body) => (await R.api(name, params, body)).json();

// Noms de dossiers : Windows interdit : ? " / \ * < > | — on les remplace par des caractères
// jumeaux à l'enregistrement et on fait l'inverse à l'affichage.
const NAME_MAP = { ':': '\uA789', '?': '\uFF1F', '"': '\u201D', '/': '\u2215', '\\': '\u29F5', '*': '\u2217', '<': '\u2039', '>': '\u203A', '|': '\u01C0' };
const NAME_REV = {};
for (const k in NAME_MAP) NAME_REV[NAME_MAP[k]] = k;
R.encName = function (title) {
  let s = String(title).replace(/[\u0000-\u001f]/g, '').replace(/[:?"\/\\*<>|]/g, c => NAME_MAP[c]);
  s = s.replace(/\s+/g, ' ').trim().slice(0, 90).replace(/[. ]+$/, '');
  s = s.replace(/\.fiche$/i, '');
  if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(s)) s = '_' + s;
  return s;
};
R.decName = name => String(name).replace(/[\uA789\uFF1F\u201D\u2215\u29F5\u2217\u2039\u203A\u01C0]/g, c => NAME_REV[c]);
R.urlPath = p => p.split('/').map(encodeURIComponent).join('/');
R.parentOf = p => p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '';
R.baseOf = p => p.slice(p.lastIndexOf('/') + 1);

// ---------- Icônes (traits simples, 24×24) ----------
const IC = {
  chevron: '<path d="M9 6l6 6-6 6"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  folderPlus: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M12 10.5v5M9.5 13h5"/>',
  file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
  filePlus: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M12 11v6M9 14h6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
  sidebar: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  undo: '<path d="M8 6L4 10l4 4"/><path d="M4 10h10.5a4.5 4.5 0 0 1 0 9H11"/>',
  redo: '<path d="M16 6l4 4-4 4"/><path d="M20 10H9.5a4.5 4.5 0 0 0 0 9H13"/>',
  listUl: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>',
  listOl: '<path d="M10 6h10M10 12h10M10 18h10M4 4.5l1.5-.8V9M3.8 14.6c.4-1 2.7-1 2.4.5-.2.9-1.6 1.7-2.5 3.1h2.8"/>',
  alignL: '<path d="M4 6h16M4 10h10M4 14h16M4 18h10"/>',
  alignC: '<path d="M4 6h16M7 10h10M4 14h16M7 18h10"/>',
  alignR: '<path d="M4 6h16M10 10h10M4 14h16M10 18h10"/>',
  mark: '<path d="M9 14l6-9 4 3-6 9z"/><path d="M9 14l-2 4h5l1-1M4 21h16"/>',
  box: '<rect x="3" y="6" width="18" height="12" rx="1"/><path d="M7 10h10M7 14h6"/>',
  math: '<path d="M17 5H7l6 7-6 7h10"/>',
  table: '<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M3 10h18M3 14.5h18M9 5v14M15 5v14"/>',
  textbox: '<rect x="3" y="5" width="18" height="14" rx="1.5" stroke-dasharray="3 2.5"/><path d="M9 9h6M12 9v6"/>',
  image: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.5"/><path d="M21 16l-5-5-8 8"/>',
  clip: '<path d="M20 11.5l-8 8a5 5 0 0 1-7-7l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7L9.7 17.2a1.7 1.7 0 0 1-2.4-2.4L15 7"/>',
  chart: '<path d="M4 4v16h16"/><path d="M7 15c3-9 5 3 8-4 1.2-2.8 2.5-4 4-4.5"/>',
  pen: '<path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z"/><path d="M14.5 6.5l3 3"/>',
  pagePlus: '<path d="M6 3h12v18H6z"/><path d="M12 9v6M9 12h6"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
  export: '<path d="M12 15V4M7.5 8.5L12 4l4.5 4.5M5 19h14"/>',
  archive: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10h14V9M10 13h4"/>',
  move: '<path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>',
  inline: '<path d="M4 5h16M4 19h16"/><rect x="7" y="8.5" width="10" height="7" rx="1"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  downArrow: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  line: '<path d="M5 19L19 5"/>',
  arrow: '<path d="M5 19L19 5M10 5h9v9"/>',
  rect: '<rect x="4" y="6" width="16" height="12"/>',
  ellipse: '<ellipse cx="12" cy="12" rx="8.5" ry="6"/>',
  eraser: '<path d="M8 19l-4-4L14 5l6 6-8 8zM8 19h12M10 9l6 6"/>',
  contrast: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/>',
  command: '<path d="M9 9h6v6H9zM9 9V6.5A2.5 2.5 0 1 0 6.5 9zM15 9h2.5A2.5 2.5 0 1 0 15 6.5zM15 15v2.5a2.5 2.5 0 1 0 2.5-2.5zM9 15H6.5A2.5 2.5 0 1 0 9 17.5z"/>',
  printer: '<path d="M7 8V4h10v4M7 17H5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="7" y="14" width="10" height="6"/>',
  open: '<path d="M14 4h6v6M20 4l-9 9M18 13v6H5V6h6"/>',
  paper: '<rect x="5" y="3" width="14" height="18" rx="1"/><path d="M9 3v18M5 8h14M5 12h14M5 16h14"/>',
  frame: '<rect x="4" y="5" width="16" height="14"/>',
  dash: '<path d="M4 12h3M10.5 12h3M17 12h3"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c3 3 3 14 0 17M12 3.5c-3 3-3 14 0 17"/>'
};
R.icon = (name, size) => '<svg class="ic" width="' + (size || 16) + '" height="' + (size || 16)
  + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'
  + (IC[name] || '') + '</svg>';
