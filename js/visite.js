// Petite visite à la première ouverture d'un atelier (quatre écrans, qu'on peut passer).
import { $, esc, icon, paintIcons, sheet } from './ui.js';

const PAGES = [
  ['list', 'Marche à suivre', 'Sur chaque étape : où aller, quoi taper, ce que tu dois voir, et comment revenir en arrière.'],
  ['check', 'Vérifier', 'Colle le résultat de ta commande ou prends une photo de l\'écran : sudo te dit si c\'est bon.'],
  ['wrench', 'Ça bug', 'Un message d\'erreur ? Envoie-le : explication simple, cause probable et réparation.'],
  ['chat', 'Assistant', 'Pour poser n\'importe quelle question sur l\'atelier. « Indice » aide sans donner la solution.'],
];

export function visite() {
  try {
    if (localStorage.getItem('sudo-visite')) return;
    localStorage.setItem('sudo-visite', '1');
  } catch { return; }
  let i = 0;
  const sh = sheet('<div data-page></div>');
  const box = $('[data-page]', sh.el);
  const draw = () => {
    const [ic, titre, texte] = PAGES[i];
    box.innerHTML = `<div class="stack" style="text-align:center">
      <div class="small muted">${i + 1} / ${PAGES.length}</div>
      <div style="color:var(--brand)">${icon(ic)}</div>
      <h2 style="margin:0">${esc(titre)}</h2>
      <p style="margin:0">${esc(texte)}</p>
      <div class="row"><button class="btn ghost" data-close>Passer</button><span class="grow"></span><button class="btn primary" data-n>${i === PAGES.length - 1 ? 'C\'est parti' : 'Suivant'}</button></div></div>`;
    $('[data-n]', box).onclick = () => { if (++i >= PAGES.length) return sh.close(); draw(); };
    paintIcons(box);
  };
  draw();
}
