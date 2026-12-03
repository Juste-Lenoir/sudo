// Guides pour obtenir chaque clé d'IA gratuite, avec collage et test sur place.
import { P, getAI, saveAI, testProvider } from './ai.js';
import { $, esc, toast, icon } from './ui.js';

export const GUIDES = {
  gemini: { pourquoi: 'La principale : elle lit les consignes et les photos. Elle suffit pour commencer.', etapes: ['Ouvre la page avec le bouton ci-dessous et connecte-toi avec un compte Google.', 'Accepte les conditions si Google le demande.', 'Touche « Create API key » (créer une clé API).', 'Copie la clé.'], note: 'Google réserve en général AI Studio aux 18 ans et plus.' },
  groq: { pourquoi: 'Très rapide, parfaite en secours. Ne lit pas les photos.', etapes: ['Ouvre la page et crée un compte (ou connecte-toi).', 'Dans « API Keys », touche « Create API Key » et donne un nom (ex. sudo).', 'Copie la clé tout de suite : elle ne sera plus montrée ensuite.'] },
  openrouter: { pourquoi: 'Plusieurs modèles gratuits (petit quota). Lit les photos.', etapes: ['Ouvre la page et crée un compte (ou connecte-toi).', 'Touche « Create Key » (ou « New Key ») et donne un nom.', 'Copie la clé tout de suite.'] },
  cohere: { pourquoi: 'Un secours de plus, environ 1 000 demandes par mois. Ne lit pas les photos.', etapes: ['Ouvre la page et crée un compte (ou connecte-toi).', 'Dans « API keys », prends une clé d\'essai (« Trial key », gratuite).', 'Copie la clé.'] },
};

const etapes = id => `<ol class="small" style="margin:0;padding-left:20px">${GUIDES[id].etapes.map(e => `<li style="margin-bottom:4px">${esc(e)}</li>`).join('')}</ol>${GUIDES[id].note ? `<p class="small muted" style="margin:0">${esc(GUIDES[id].note)}</p>` : ''}`;

// Petit guide repliable pour la page Réglages.
export const guideRepliable = id => (GUIDES[id] ? `<details class="small"><summary style="cursor:pointer;color:var(--brand)">Comment avoir ma clé ?</summary><div class="stack" style="margin-top:8px">${etapes(id)}</div></details>` : '');

export const carteCle = id => `<div class="stack" data-cle="${id}">
  <p class="small muted" style="margin:0">${esc(GUIDES[id].pourquoi)}</p>
  ${etapes(id)}
  <a class="btn" href="${P(id).keyUrl}" target="_blank" rel="noopener">${icon('key')}Ouvrir la page ${esc(P(id).name)}</a>
  <label class="field">Colle ta clé ici<input class="input mono" type="password" data-val autocomplete="off" autocapitalize="off" spellcheck="false"></label>
  <button class="btn primary" data-ok>Enregistrer et tester</button>
  <p class="small" data-res role="status" style="margin:0"></p>
</div>`;

export function brancherCle(el, onOk) {
  const id = el.dataset.cle;
  const res = $('[data-res]', el), btn = $('[data-ok]', el);
  btn.onclick = async () => {
    const key = $('[data-val]', el).value.trim();
    if (!key) { toast('Colle d\'abord ta clé'); return; }
    btn.disabled = true;
    res.textContent = 'Test en cours…';
    try {
      const s = await getAI();
      Object.assign(s.providers[id], { key, enabled: true });
      await saveAI(s);
      await testProvider(id);
      res.innerHTML = '<span style="color:var(--brand)">Ça marche ✓ Ta clé est enregistrée sur cet appareil.</span>';
      onOk?.(id);
    } catch (e) {
      res.innerHTML = `<span style="color:var(--err)">La clé est enregistrée mais le test a échoué : ${esc(e.message)}. Vérifie que tu l'as copiée en entier.</span>`;
    }
    btn.disabled = false;
  };
}
