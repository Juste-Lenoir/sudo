// Aide pendant le TP : marche à suivre, vérification, dépannage (« Ça bug »),
// préparation de tout l'atelier à l'avance et « Mon labo » (mes vraies valeurs).
import { chat, askJSON, getAI, readyProviders, PROVIDERS } from './ai.js';
import { getKV, setKV, uid } from './store.js';
import { guideSystem, marche, verifierEtape, depanner, relever, base, consignePropre } from './prompts.js';
import { md } from './md.js';
import { $, $$, esc, toast, icon, copy, paintIcons, sheet, pickImages, compressImage, loading } from './ui.js';

const head = titre => `<div class="row" style="margin-bottom:8px"><strong class="grow">${esc(titre)}</strong><button class="icon-btn" data-close aria-label="Fermer">${icon('x')}</button></div>`;
export const sig = at => JSON.stringify((at.labo || []).filter(x => x.valeur));
const secret = nom => /mot de passe|password|passwd|\bmdp\b|\bpin\b|\bclé\b|secret/i.test(nom || '');

// ---------- Journal de l'atelier ----------
// Garde les problèmes rencontrés et leur résolution pour le compte rendu de fin d'atelier.
export function noterJournal(at, e) {
  at.journal ||= [];
  const x = { id: uid(), ts: Date.now(), resolu: false, ...e };
  at.journal.push(x);
  if (at.journal.length > 60) at.journal = at.journal.slice(-60);
  return x;
}
// Une étape vérifiée « ok » : ses problèmes précédents sont considérés comme résolus.
function resoudreEtape(at, i, comment) {
  for (const x of at.journal || []) if (x.etape === i + 1 && !x.resolu) { x.resolu = true; x.resolution ||= comment; }
}

// ---------- Marche à suivre ----------
// Écrit la procédure d'une étape et la garde dans l'atelier (relisible sans réseau).
// Une seule écriture à la fois par étape : les autres demandes attendent la même.
const encours = new Map();
export function ecrireMarche(ctx, i, opts) {
  const cle = ctx.at.id + ':' + i;
  let p = encours.get(cle);
  if (!p) { p = rediger(ctx, i, opts).finally(() => encours.delete(cle)); encours.set(cle, p); }
  return p;
}
async function rediger({ at, prof, save }, i, { onDelta, signal } = {}) {
  const titre = at.steps[i].titre, labo = sig(at);
  const r = await chat({ system: guideSystem(prof, at), task: 'best', onInfo: toast, signal, onDelta, messages: [{ role: 'user', text: marche(at, i) }] });
  if (r.aborted || r.text.includes('_Réponse interrompue')) throw new Error('Réponse coupée, réessaie.');
  const s = at.steps[i]; // relu : l'atelier a pu changer pendant l'attente
  if (!s || s.titre !== titre) throw new Error('L\'étape a changé entre-temps, réessaie.');
  s.marche = r.text.replace(/```sudo[\s\S]*?(```|$)/g, '').trim();
  s.marcheLabo = labo;
  delete s.sousFait; // nouvelle marche : les actions cochées ne correspondent plus
  await save();
}

export function marcheSheet(ctx, i) {
  const { at, save } = ctx;
  if (!at.steps[i]) return;
  let ac = null;
  const sh = sheet(`${head(`Marche à suivre · étape ${i + 1}`)}<div class="small muted" style="margin-bottom:8px">${esc(at.steps[i].titre)}</div>
    <div data-note></div><div class="md" data-out></div>
    <div class="row" style="margin-top:14px"><button class="btn sm ghost" data-redo hidden>Refaire</button></div>`, { onClose: () => { ac?.abort(); ctx.refresh(); } });
  const out = $('[data-out]', sh.el), redo = $('[data-redo]', sh.el), note = $('[data-note]', sh.el);

  const show = async () => {
    const s = at.steps[i];
    out.innerHTML = md(s.marche);
    note.innerHTML = s.marcheLabo !== sig(at) ? '<p class="small" style="color:var(--hint)">« Mon labo » a changé depuis : touche « Refaire » pour avoir les bonnes valeurs.</p>' : '';
    redo.hidden = false;
    // Lire la solution compte comme une aide (récapitulatif et flashcards).
    if (!s.showCmd) { s.showCmd = true; await save(); }
  };
  const gen = async () => {
    redo.hidden = true; note.innerHTML = '';
    loading(out, 'Écriture de la marche à suivre');
    ac = new AbortController();
    let acc = '';
    try {
      await ecrireMarche(ctx, i, { signal: ac.signal, onDelta: d => { acc += d; out.innerHTML = md(acc, { streaming: true }); } });
      await show();
    } catch (e) {
      if (e.name === 'AbortError') return;
      out.innerHTML = `<p class="muted">${esc(e.message)}</p>`;
      redo.hidden = false;
    }
  };
  redo.onclick = gen;
  at.steps[i].marche ? show() : gen();
}

// ---------- Consigne au propre ----------
function mettreAuPropre(ctx, signal) {
  const cle = ctx.at.id + ':consigne';
  let p = encours.get(cle);
  if (p) return p;
  p = (async () => {
    const { at, prof, save } = ctx;
    const images = at.consigne.images || [];
    let exclude = [];
    if (images.length) {
      const s = await getAI();
      if (!readyProviders(s).some(x => x.vision)) throw new Error('Aucune de tes IA actives ne lit les photos. Active Gemini dans Réglages.');
      exclude = PROVIDERS.filter(x => !x.vision).map(x => x.id);
    }
    const r = await chat({ system: base(prof), task: 'best', onInfo: toast, signal, exclude, messages: [{ role: 'user', text: consignePropre(at), images }] });
    if (r.aborted || r.text.includes('_Réponse interrompue')) throw new Error('Réponse coupée, réessaie.');
    at.propre = r.text.trim();
    await save();
  })().finally(() => encours.delete(cle));
  encours.set(cle, p);
  return p;
}

const original = at => `${(at.consigne.images || []).map(u => `<img src="${esc(u)}" alt="photo de la consigne" style="width:100%;border-radius:12px">`).join('')}${at.consigne.text ? `<pre class="mono small" style="white-space:pre-wrap;margin:0">${esc(at.consigne.text)}</pre>` : ''}`;

// Contenu de l'onglet (et de la fenêtre) « Consigne ».
export function consigneBloc(el, ctx) {
  const { at } = ctx;
  const illisibles = (at.propre?.match(/\[illisible/gi) || []).length;
  el.innerHTML = `<div class="stack">
    ${illisibles ? `<div class="alerte">⚠ ${illisibles} passage${illisibles > 1 ? 's' : ''} illisible${illisibles > 1 ? 's' : ''} : vérifie sur l'original ou demande au formateur.</div>` : ''}
    ${at.propre ? `<div class="md consigne">${md(at.propre)}</div>
      <p class="small muted" style="margin:0"><span class="illisible">rouge</span> à vérifier · <span class="corrige">jaune</span> corrigé par sudo</p>
      <div class="row"><button class="btn sm" data-cc>${icon('copy')}Copier</button><button class="btn sm ghost" data-cg>Refaire</button></div>`
      : `<button class="btn primary" data-cg>Mettre la consigne au propre</button>`}
    <details ${at.propre ? '' : 'open'}><summary class="small" style="cursor:pointer;font-weight:600">Voir l'original</summary><div class="stack" style="margin-top:8px">${original(at)}</div></details>
  </div>`;
  paintIcons(el);
  $('[data-cc]', el)?.addEventListener('click', () => copy(at.propre));
  $('[data-cg]', el).onclick = async e => {
    e.currentTarget.disabled = true;
    e.currentTarget.textContent = 'Mise au propre…';
    try { await mettreAuPropre(ctx); } catch (x) { toast(x.message, 5000); }
    if (el.isConnected) consigneBloc(el, ctx);
  };
}

export function consigneSheet(ctx) {
  const sh = sheet(`${head('Consigne')}<div data-consigne></div>`);
  consigneBloc($('[data-consigne]', sh.el), ctx);
}

// Les valeurs trouvées par l'IA complètent « Mon labo » sans écraser ce qui est saisi.
function completerLabo(list, valeurs) {
  let n = 0;
  for (const x of valeurs || []) {
    if (!x?.nom || !x.valeur || secret(x.nom)) continue;
    const f = list.find(y => y.nom.toLowerCase() === String(x.nom).toLowerCase());
    if (!f) { list.push({ nom: String(x.nom), valeur: String(x.valeur) }); n++; } else if (!f.valeur) { f.valeur = String(x.valeur); n++; }
  }
  return n;
}
const chercherLabo = ({ at, prof }, signal) => askJSON({
  system: guideSystem(prof, at), prompt: relever(at), task: 'best', onInfo: toast, signal,
  images: [...(at.consigne.images || []), ...(at.photos || []).map(p => p.src)].slice(-4),
});

// À la création de l'atelier : « Mon labo » puis toutes les marches à suivre, en arrière-plan.
// S'arrête si on quitte l'atelier, et reprend à la prochaine ouverture.
export async function autoPreparer(ctx, signal, onProgress) {
  const { at, save } = ctx;
  try {
    onProgress(0);
    if (!at.propre) {
      try { await mettreAuPropre(ctx, signal); if (!signal.aborted) ctx.refresh(); }
      catch (e) { if (signal.aborted) return; /* le bouton « Mettre au propre » reste disponible */ }
      if (signal.aborted) return;
    }
    if (!at.labo?.length) {
      try {
        const r = await chercherLabo(ctx, signal);
        if (signal.aborted) return;
        const list = at.labo?.length ? at.labo : [];
        if (completerLabo(list, r.valeurs)) { at.labo = list; await save(); }
      } catch (e) { if (signal.aborted) return; /* pas de valeurs : les marches se font quand même */ }
    }
    for (let i = 0; i < at.steps.length; i++) {
      if (signal.aborted) return;
      if (at.steps[i].marche) continue;
      onProgress(i);
      try { await ecrireMarche(ctx, i, { signal }); }
      catch (e) {
        if (signal.aborted) return;
        if (e.name !== 'AbortError') throw e;
        await ecrireMarche(ctx, i, { signal }); // fenêtre fermée pendant qu'elle écrivait : on la reprend
      }
    }
    toast('Atelier prêt : toutes les marches à suivre sont enregistrées');
  } catch (e) {
    if (signal.aborted) return;
    toast('Préparation interrompue. Touche « Préparer l\'atelier » pour finir. ' + e.message, 6000);
  }
  delete at.autoPrep;
  await save();
}

// Prépare d'un coup toutes les marches à suivre (la veille, chez soi).
export function preparer(ctx) {
  const { at } = ctx;
  const todo = at.steps.map((s, i) => i).filter(i => !at.steps[i].marche || at.steps[i].marcheLabo !== sig(at));
  if (!todo.length) { toast('Tout est déjà prêt : les marches à suivre sont enregistrées'); return; }
  const ac = new AbortController();
  const sh = sheet(`${head('Préparer l\'atelier')}
    <p class="small muted">J'écris ${todo.length} marche${todo.length > 1 ? 's' : ''} à suivre. Elles restent enregistrées : en classe, elles s'ouvrent sans IA ni réseau. Garde cette fenêtre ouverte.</p>
    <p data-state class="mono"></p>`, { onClose: () => { ac.abort(); ctx.refresh(); } });
  const state = $('[data-state]', sh.el);
  (async () => {
    let n = 0;
    try {
      for (const i of todo) {
        state.textContent = `${n + 1}/${todo.length} · ${at.steps[i].titre}…`;
        await ecrireMarche(ctx, i, { signal: ac.signal });
        if (ac.signal.aborted) return;
        n++;
      }
      state.textContent = `C'est prêt : ${n}/${todo.length}.`;
    } catch (e) {
      if (e.name === 'AbortError') return;
      state.innerHTML = `Arrêté à ${n}/${todo.length}. Ce qui est fait est gardé ; relance plus tard pour le reste.<br><span class="small muted">${esc(e.message)}</span>`;
    }
  })();
}

// ---------- Saisie commune : texte collé et/ou photos ----------
const saisie = (placeholder, bouton) => `<textarea class="input mono" rows="5" data-txt placeholder="${esc(placeholder)}" autocomplete="off" autocapitalize="off" spellcheck="false" style="width:100%"></textarea>
  <div class="chat-thumbs" data-thumbs></div>
  <div class="row" style="margin-top:8px"><button class="btn" data-photo>${icon('camera')}Photo</button><span class="grow"></span><button class="btn primary" data-go>${bouton}</button></div>
  <div data-out style="margin-top:12px"></div>`;

function lireSaisie(el, onGo) {
  let imgs = [];
  const ta = $('[data-txt]', el), thumbs = $('[data-thumbs]', el), go = $('[data-go]', el), out = $('[data-out]', el);
  const draw = () => { thumbs.innerHTML = imgs.map((u, k) => `<div class="thumb"><img src="${esc(u)}" alt=""><button type="button" data-rm="${k}" aria-label="Retirer">✕</button></div>`).join(''); };
  thumbs.onclick = e => { const b = e.target.closest('[data-rm]'); if (b) { imgs.splice(+b.dataset.rm, 1); draw(); } };
  $('[data-photo]', el).onclick = async () => { imgs.push(...await pickImages()); draw(); };
  ta.addEventListener('paste', async e => { // capture d'écran collée (ordinateur)
    const files = [...(e.clipboardData?.files || [])].filter(f => f.type.startsWith('image/'));
    if (!files.length) return;
    e.preventDefault();
    for (const f of files) imgs.push(await compressImage(f));
    draw();
  });
  go.onclick = async () => {
    const text = ta.value.trim();
    if (!text && !imgs.length) { toast('Colle ton résultat ou ajoute une photo'); return; }
    go.disabled = true;
    loading(out, 'Je regarde');
    try {
      // Avec une photo, seules les IA qui lisent les images sont utilisées.
      let exclude = [];
      if (imgs.length) {
        const s = await getAI();
        if (!readyProviders(s).some(p => p.vision)) throw new Error('Aucune de tes IA actives ne lit les photos. Active Gemini ou Ollama dans Réglages, ou colle le texte.');
        exclude = PROVIDERS.filter(p => !p.vision).map(p => p.id);
      }
      await onGo({ text, images: imgs, exclude, out });
    } catch (e) { out.innerHTML = `<p class="muted">${esc(e.message)}</p>`; }
    go.disabled = false;
  };
}

// ---------- Vérifier ----------
const VERDICTS = { ok: ['C\'est bon', 'var(--brand)'], presque: ['Presque', 'var(--hint)'], non: ['Pas bon', 'var(--err)'] };

export function verifierSheet(ctx, i) {
  const { at, prof, save } = ctx;
  if (!at.steps[i]) return;
  const sh = sheet(`${head(`Vérifier · étape ${i + 1}`)}<div class="small muted" style="margin-bottom:8px">${esc(at.steps[i].titre)}${at.steps[i].validation ? `<br>Pour valider : ${esc(at.steps[i].validation)}` : ''}</div>
    ${saisie('Colle ici la sortie de ta commande…', 'Vérifier')}`, { onClose: () => ctx.refresh() });
  lireSaisie(sh.el, async ({ text, images, exclude, out }) => {
    const r = await askJSON({ system: guideSystem(prof, at), prompt: verifierEtape(at, i, text), images, exclude, task: 'best', onInfo: toast });
    const [label, color] = VERDICTS[r.verdict] || ['Pas sûr', 'var(--hint)'];
    if (r.verdict === 'ok') resoudreEtape(at, i, 'Vérifié : ' + String(r.resume || 'l\'étape fonctionne'));
    else noterJournal(at, { type: 'verif', etape: i + 1, titre: (r.problemes || [])[0] || String(r.resume || 'Vérification non concluante'), detail: (r.problemes || []).join(' ; '), cause: String(r.resume || ''), solution: String(r.corriger || '') });
    await save();
    const releves = (r.releves || []).filter(x => x?.champ && x.valeur);
    out.innerHTML = `<div class="card stack"><strong style="color:${color};font-size:18px">${label}</strong>
      <div class="md">${md(String(r.resume || ''))}</div>
      ${(r.problemes || []).length ? `<ul class="k-bad" style="margin:0;padding-left:18px">${r.problemes.map(p => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
      ${r.corriger ? `<div class="md">${md(String(r.corriger))}</div>` : ''}
      ${releves.length ? `<div class="small">Relevés lus : ${releves.map(x => `${esc(x.champ)} = <span class="mono">${esc(x.valeur)}</span>`).join(' · ')}</div>` : ''}
      <div class="row">${releves.length ? '<button class="btn" data-fill>Noter les relevés</button>' : ''}${r.verdict === 'ok' && !at.steps[i].done ? '<button class="btn primary" data-valider>Cocher l\'étape</button>' : ''}</div></div>`;
    const noter = async () => {
      const s = at.steps[i];
      for (const x of releves) {
        let f = s.releves.find(y => y.champ.toLowerCase() === String(x.champ).toLowerCase());
        if (!f) s.releves.push(f = { champ: String(x.champ), valeur: '' });
        f.valeur = String(x.valeur);
      }
      await save();
    };
    $('[data-fill]', out)?.addEventListener('click', async e => { e.target.disabled = true; await noter(); toast('Relevés notés'); });
    $('[data-valider]', out)?.addEventListener('click', async () => { await noter(); sh.close(); await ctx.markDone(i); });
  });
}

// ---------- Ça bug ----------
export function bugSheet(ctx, i) {
  const { at, prof, save } = ctx;
  if (!at.steps[i]) return;
  const sh = sheet(`${head(`Ça bug · étape ${i + 1}`)}<div class="small muted" style="margin-bottom:8px">${esc(at.steps[i].titre)}</div>
    ${saisie('Colle le message d\'erreur, ou décris ce qui ne marche pas…', 'Dépanner')}
    <button class="link" data-talk style="margin-top:10px">En parler avec l'assistant</button>`, { onClose: () => ctx.refresh() });
  $('[data-talk]', sh.el).onclick = () => { sh.close(); ctx.discuter(`Je bloque sur l'étape ${i + 1} (« ${at.steps[i].titre} ») : `); };
  lireSaisie(sh.el, async ({ text, images, exclude, out }) => {
    const r = await askJSON({ system: guideSystem(prof, at), prompt: depanner(at, i, text), images, exclude, task: 'best', onInfo: toast });
    const entree = noterJournal(at, { type: 'bug', etape: i + 1, titre: String(r.titre || text.slice(0, 80) || 'Problème'), detail: text.slice(0, 600) + (images.length ? ' [photo]' : ''), cause: String(r.cause || ''), solution: String(r.reparer || '') });
    await save();
    const bloc = (t, v, ton = 'k-quoi') => (v ? `<div><strong class="${ton}">${t}</strong><div class="md">${md(String(v))}</div></div>` : '');
    out.innerHTML = `<div class="card stack"><strong>${esc(r.titre || 'Diagnostic')}</strong>
      ${bloc('Ce que ça veut dire', r.explication)}${bloc('Cause probable', r.cause, 'k-bad')}${bloc('Pour tester', r.tests)}${bloc('Pour réparer', r.reparer, 'k-valider')}
      <div class="row" style="flex-wrap:wrap"><button class="btn primary" data-ok>${icon('check')}Ça a marché</button><button class="btn ghost" data-ko>Toujours bloqué</button></div>
      <button class="btn" data-journal>${icon('plus')}Ajouter au journal d'incidents</button></div>`;
    paintIcons(out);
    $('[data-ok]', out).onclick = async () => {
      const comment = prompt('Comment tu as réglé le problème ? (une phrase, pour ton compte rendu)', 'J\'ai appliqué la solution proposée');
      entree.resolu = true;
      entree.resolution = (comment || 'Solution proposée appliquée').trim();
      await save();
      toast('Noté pour ton compte rendu');
      sh.close();
    };
    $('[data-ko]', out).onclick = () => { sh.close(); ctx.discuter(`Je bloque toujours sur l'étape ${i + 1} (« ${at.steps[i].titre} ») après avoir essayé : ${entree.titre}. `); };
    $('[data-journal]', out).onclick = async e => {
      const btn = e.currentTarget;
      btn.disabled = true;
      const list = await getKV('incidents', []);
      list.push({ id: uid(), createdAt: Date.now(), atelier: at.title, domaine: at.domain, titre: String(r.titre || text.slice(0, 80) || 'Incident'), cause: String(r.cause || ''), solution: String(r.reparer || '') });
      await setKV('incidents', list);
      toast('Ajouté au journal d\'incidents');
    };
  });
}

// ---------- Mon labo ----------
const MODELE = ['Nom de la VM', 'IPv4 Address', 'Default Gateway', 'Nom du domaine', 'Utilisateur', 'Interface réseau'];

export function laboSheet(ctx) {
  const { at, prof, save } = ctx;
  const rows = () => (at.labo?.length ? at.labo : MODELE.map(nom => ({ nom, valeur: '' })));
  const line = x => `<div class="row" data-row style="margin-bottom:6px;flex-wrap:nowrap"><input class="input" data-nom value="${esc(x.nom)}" placeholder="Quoi" style="flex:1;min-width:0"><input class="input mono" data-val value="${esc(x.valeur)}" placeholder="ta valeur" autocomplete="off" autocapitalize="off" spellcheck="false" style="flex:1;min-width:0"></div>`;
  const sh = sheet(`${head('Mon labo')}
    <p class="small muted">Tes vraies valeurs : les marches à suivre et les vérifications les utilisent. Pas de mot de passe ici, ces infos sont envoyées à l'IA.</p>
    <div data-rows>${rows().map(line).join('')}</div>
    <div class="row" style="margin-top:8px"><button class="btn sm" data-add>${icon('plus')}Ligne</button><button class="btn sm" data-auto>Remplir avec l'IA</button><span class="grow"></span><button class="btn sm primary" data-ok>Enregistrer</button></div>`);
  const box = $('[data-rows]', sh.el);
  const lire = () => $$('[data-row]', box).map(r => ({ nom: $('[data-nom]', r).value.trim(), valeur: $('[data-val]', r).value.trim() })).filter(x => x.nom);
  $('[data-add]', sh.el).onclick = () => box.insertAdjacentHTML('beforeend', line({ nom: '', valeur: '' }));
  $('[data-ok]', sh.el).onclick = async () => {
    at.labo = lire().filter(x => !secret(x.nom));
    await save();
    sh.close();
    toast('Mon labo enregistré');
    ctx.refresh();
  };
  $('[data-auto]', sh.el).onclick = async e => {
    const btn = e.currentTarget;
    btn.disabled = true;
    toast('Je cherche tes valeurs dans la consigne, les relevés et les photos…');
    try {
      const r = await chercherLabo(ctx);
      const list = lire();
      const n = completerLabo(list, r.valeurs);
      box.innerHTML = list.map(line).join('');
      toast(n ? `${n} valeur${n > 1 ? 's' : ''} trouvée${n > 1 ? 's' : ''} : vérifie puis enregistre` : 'Rien de nouveau trouvé');
    } catch (err) { toast(err.message, 5000); }
    btn.disabled = false;
  };
}
