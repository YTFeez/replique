'use strict';
// Exports : PDF, page web autonome (pour la mise en ligne), impression.
(function () {
  const X = R.exp = {};
  const D = R.doc;

  const title = () => D.path ? R.decName(R.baseOf(D.path)).replace(/\.fiche$/i, '') : 'fiche';
  const fileName = () => title().replace(/[:?"\/\\*<>|]/g, ' ').replace(/\s+/g, ' ').trim() || 'fiche';

  function settle() {
    R.sel.clear();
    R.draw.stop();
    R.obj.finishText();
    R.math.close();
    return D.flush();
  }

  X.pdf = async function () {
    if (!D.path) return;
    await settle();
    try {
      const res = await R.apiJson('pdf', { name: fileName() + '.pdf' });
      if (res.path) R.ui.toast('PDF enregistré : ' + res.path, 4500);
    } catch (e) { R.ui.toast('Export PDF impossible : ' + e.message, 5000); }
  };

  X.print = async function () {
    if (!D.path) return;
    await settle();
    window.print();
  };

  const dataUrl = blob => new Promise((ok, ko) => {
    const fr = new FileReader();
    fr.onload = () => ok(fr.result);
    fr.onerror = () => ko(fr.error);
    fr.readAsDataURL(blob);
  });

  // Feuille de style KaTeX avec ses polices intégrées (le fichier exporté n'a besoin de rien d'autre).
  async function katexCss() {
    let css = await (await fetch('vendor/katex/katex.min.css')).text();
    css = css.replace(/,url\(fonts\/[^)]+\.(?:woff|ttf)\) format\("[a-z]+"\)/g, '');
    const names = Array.from(new Set(Array.from(css.matchAll(/url\(fonts\/([^)]+\.woff2)\)/g), m => m[1])));
    const map = {};
    await Promise.all(names.map(async n => { map[n] = await dataUrl(await (await fetch('vendor/katex/fonts/' + n)).blob()); }));
    return css.replace(/url\(fonts\/([^)]+\.woff2)\)/g, (m, n) => 'url(' + map[n] + ')');
  }

  // Construit le HTML autonome de la fiche courante.
  X.buildHtml = async function () {
    const src = $('#pages');
    const clone = src.cloneNode(true);
    for (const n of clone.querySelectorAll('.page-ui, #selbox')) n.remove();
    for (const n of clone.querySelectorAll('[contenteditable]')) n.removeAttribute('contenteditable');
    for (const n of clone.querySelectorAll('.editing')) n.classList.remove('editing');
    for (const n of clone.querySelectorAll('[data-spec]')) n.removeAttribute('data-spec');
    for (const n of clone.querySelectorAll('[data-file]')) n.removeAttribute('data-file');
    for (const img of clone.querySelectorAll('img')) {
      const res = await fetch(img.getAttribute('src'));
      if (res.ok) img.setAttribute('src', await dataUrl(await res.blob()));
      img.removeAttribute('draggable');
    }
    const paper = await (await fetch('css/paper.css')).text();
    const math = clone.querySelector('.math') ? await katexCss() : '';
    const css = 'html,body{margin:0;background:#e9e9e9}'
      + '#pages{width:fit-content;margin:0 auto;padding:16px 0}'
      + '.page{margin:0 auto 16px;box-shadow:0 1px 5px rgba(0,0,0,.28)}'
      + '.page .math{cursor:auto}'
      + '@page{size:A4;margin:0}'
      + '@media print{html,body{background:#fff}#pages{zoom:1!important;padding:0}.page{margin:0;box-shadow:none;break-after:page}.page:last-child{break-after:auto}}';
    const fit = 'function f(){var p=document.getElementById("pages");p.style.zoom=Math.min(1,(document.documentElement.clientWidth-12)/794)}f();addEventListener("resize",f);';
    return '<!doctype html>\n<html lang="fr">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n'
      + '<title>' + R.esc(title()) + '</title>\n<meta name="generator" content="Réplique">\n'
      + '<style>' + css + '\n' + paper + '\n' + math + '</style>\n</head>\n<body>\n'
      + '<div id="pages" class="' + src.className + '" lang="fr">' + clone.innerHTML + '</div>\n'
      + '<script>' + fit + '</' + 'script>\n</body>\n</html>\n';
  };

  X.html = async function () {
    if (!D.path) return;
    await settle();
    try {
      R.ui.toast('Préparation de la page web…', 8000);
      const html = await X.buildHtml();
      const res = await R.apiJson('save-as', { name: fileName() + '.html', filter: 'Page web (*.html)|*.html' }, html);
      R.ui.toast(res.path ? 'Page web enregistrée : ' + res.path : 'Export annulé', 4500);
    } catch (e) { R.ui.toast('Export impossible : ' + e.message, 5000); }
  };

  X.menu = () => [
    { label: 'PDF', icon: 'file', action: X.pdf },
    { label: 'Page web (pour mise en ligne)', icon: 'globe', action: X.html },
    { sep: true },
    { label: 'Imprimer…', icon: 'printer', action: X.print }
  ];
})();
