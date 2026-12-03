// Bienvenue : présentation, installation, clés gratuites. Chaque étape déjà faite est sautée.
import { getAI, readyProviders, P } from '../ai.js';
import { getProfile, saveProfile } from '../store.js';
import { carteCle, brancherCle, GUIDES } from '../cles.js';
import { scanSheet } from '../partage.js';
import { $, $$, esc, icon, paintIcons } from '../ui.js';

const lire = k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const ecrire = (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch { /* sans stockage */ } };

// Invitation reçue avant la fin de la bienvenue : gardée pour la suite.
export const garderSuite = hash => ecrire('sudo-suite', hash);
export const bienvenueVue = () => !!lire('sudo-bienvenue');

const installee = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const iPhone = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
const android = () => /Android/.test(navigator.userAgent);

let invite = null; // proposition d'installation du navigateur (Android, Chrome sur ordinateur)
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); invite = e; });

export async function bienvenueView(v) {
  const prof = await getProfile();
  const aCle = readyProviders(await getAI()).length > 0;
  const etapes = ['intro', !installee() && (iPhone() || android() || invite) ? 'installer' : null, aCle ? null : 'gemini', 'autres', 'fin'].filter(Boolean);
  let i = 0;

  const finir = cible => {
    ecrire('sudo-bienvenue', '1');
    const suite = lire('sudo-suite');
    ecrire('sudo-suite', '');
    location.hash = suite || cible || '#/';
  };
  const aller = n => { i = Math.max(0, Math.min(etapes.length - 1, n)); dessiner(); window.scrollTo(0, 0); };

  const ECRANS = {
    intro: () => `<h1>Bienvenue dans sudo</h1>
      <p>Ton assistant pour les ateliers de maintenance informatique et réseaux.</p>
      <ul style="padding-left:18px"><li>Donne la consigne du formateur : sudo en fait un plan clair.</li><li>Pour chaque étape : la marche à suivre, la vérification de ton résultat et de l'aide quand ça bug.</li><li>Ensuite : fiches, quiz et révisions.</li></ul>
      <label class="field">Ton prénom<input class="input" data-prenom value="${esc(prof.prenom)}" autocomplete="given-name"></label>
      <button class="btn primary big block" data-next>Commencer</button>`,
    installer: () => `<h1>Installe l'app</h1>
      <p class="muted">Elle aura son icône et s'ouvrira comme une vraie application.</p>
      ${iPhone() ? '<ol style="padding-left:20px"><li>Cette page doit être ouverte dans <strong>Safari</strong>.</li><li>Touche le bouton <strong>Partager</strong>.</li><li>Choisis <strong>« Sur l\'écran d\'accueil »</strong> puis <strong>Ajouter</strong>.</li><li>Ouvre sudo depuis la nouvelle icône : la suite se fait <strong>là</strong>, ta clé comprise.</li></ol><p class="small" style="color:var(--hint)">Tu avais scanné une invitation ? Dans l\'app installée, touche « Rejoindre un atelier » et scanne à nouveau.</p>'
        : '<ol style="padding-left:20px"><li>Ouvre cette page dans <strong>Chrome</strong>.</li><li>Menu <strong>⋮</strong> → <strong>« Installer l\'application »</strong> (ou « Ajouter à l\'écran d\'accueil »).</li></ol>'}
      ${invite ? '<button class="btn primary big block" data-install>Installer maintenant</button>' : ''}
      <button class="btn block" data-next>Continuer ici</button>`,
    gemini: () => `<h1>Ta clé gratuite Google</h1>
      <p class="muted">sudo a besoin d'une IA. La clé est gratuite, personnelle et reste sur ton appareil : ne la partage avec personne.</p>
      ${carteCle('gemini')}
      <div class="row"><button class="btn ghost" data-next>Plus tard</button><span class="grow"></span><button class="btn primary" data-next data-suite hidden>Continuer</button></div>`,
    autres: () => `<h1>D'autres clés gratuites ?</h1>
      <p class="muted">Pas obligatoire. Quand le quota de l'une est fini, sudo passe tout seul à la suivante : tu ne restes pas bloqué en classe.</p>
      ${Object.keys(GUIDES).filter(id => id !== 'gemini').map(id => `<details class="card"><summary style="cursor:pointer;font-weight:600">${esc(P(id).name)}</summary><div style="margin-top:10px">${carteCle(id)}</div></details>`).join('')}
      <button class="btn primary big block" data-next>Continuer</button>`,
    fin: () => `<h1>C'est prêt</h1>
      <p>${lire('sudo-suite') ? 'On passe à l\'atelier auquel tu es invité.' : 'Crée ton premier atelier avec la consigne du formateur, ou rejoins celui d\'un camarade.'}</p>
      ${lire('sudo-suite') ? '<button class="btn primary big block" data-fin="">Voir l\'invitation</button>'
        : `<button class="btn primary big block" data-fin="#/atelier/nouveau">${icon('plus')}Créer mon premier atelier</button>
           <button class="btn big block" data-scan>${icon('camera')}Rejoindre un atelier (scanner)</button>
           <button class="btn ghost block" data-fin="#/">Aller à l'accueil</button>`}`,
  };

  function dessiner() {
    v.innerHTML = `<div class="stack" style="max-width:520px;margin:0 auto">
      <div class="row">${i ? `<button class="icon-btn" data-prev aria-label="Retour">${icon('back')}</button>` : ''}<span class="grow small muted">${i + 1} / ${etapes.length}</span>${etapes[i] !== 'fin' ? '<button class="link" data-skip>Passer</button>' : ''}</div>
      ${ECRANS[etapes[i]]()}
    </div>`;
    $$('[data-next]', v).forEach(b => b.onclick = async () => {
      const p = $('[data-prenom]', v);
      if (p) { prof.prenom = p.value.trim(); await saveProfile(prof); }
      aller(i + 1);
    });
    $('[data-prev]', v)?.addEventListener('click', () => aller(i - 1));
    $('[data-skip]', v)?.addEventListener('click', () => finir('#/'));
    $$('[data-fin]', v).forEach(b => b.onclick = () => finir(b.dataset.fin));
    $('[data-scan]', v)?.addEventListener('click', () => { ecrire('sudo-bienvenue', '1'); scanSheet(); });
    $('[data-install]', v)?.addEventListener('click', async () => { await invite.prompt(); invite = null; aller(i + 1); });
    $$('[data-cle]', v).forEach(el => brancherCle(el, id => {
      if (id !== 'gemini') return;
      const s = $('[data-suite]', v);
      if (s) s.hidden = false;
    }));
    paintIcons(v);
  }
  dessiner();
}
