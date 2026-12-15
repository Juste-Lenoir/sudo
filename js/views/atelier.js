// Écran d'atelier : 3 vues sur les mêmes données.
// Établi (plan + outils), Focus (une seule étape), Conversation (tout passe par l'assistant).
import { get, put, del, uid, getProfile, logActivity } from '../store.js';
import { chat } from '../ai.js';
import { solutionHTML, recapHTML, addStepCard, ficheMd, printMd } from '../atelier-extra.js';
import { atelierSystem, hint, rapport, fiches, expliquer, expliquerCommande, enClair, remplirReleves } from '../prompts.js';
import { mountChat, transcript, stripData } from '../chat.js';
import { md } from '../md.js';
import { askJSON, getAI, readyProviders, PROVIDERS } from '../ai.js';
import { $, $$, esc, toast, icon, copy, download, slug, domainTag, sheet, pickImages, paintIcons, loading, params } from '../ui.js';
import { statusOf } from './verif.js';
import { analysePhoto } from './photo.js';
import { syncGroup, memberName, myName } from '../group.js';
import { marcheSheet, verifierSheet, bugSheet, laboSheet, preparer, autoPreparer, consigneBloc, consigneSheet, ecrireMarche, sig } from '../guide.js';
import { visite } from '../visite.js';
import { copier } from '../garde.js';
import { PROGRAMME, sf } from '../programme.js';
import { groupSheet, groupPane, addNote, groupRapport } from './groupe.js';

const VIEWS = [['etabli', 'Établi', 'columns'], ['focus', 'Focus', 'focus'], ['chat', 'Conversation', 'chat']];

// Menu d'un atelier : le même dans l'atelier (bouton « … ») et dans la liste des ateliers (« … » de chaque ligne).
export function menuHTML(at) {
  const item = (a, ico, t, style = '') => `<button class="item" data-a="${a}"${style}>${icon(ico)}<span class="grow">${t}</span></button>`;
  return `<h2>${esc(at.title)}</h2>
    <div class="label">Pendant le TP</div><div class="list">
      ${item('prep', 'file', 'Préparer l\'atelier (toutes les marches à suivre)')}
      ${item('labo', 'wrench', 'Mon labo (mes vraies valeurs)')}
      ${item('claire', 'bulb', at.claire ? 'Réexpliquer l\'atelier plus simplement' : 'Expliquer l\'atelier simplement')}
      ${item('explain', 'bulb', at.detaille ? 'Redétailler les étapes' : 'Détailler les étapes (explications, pourquoi, actions)')}
      ${item('consigne', 'image', 'Consigne au propre et originale')}
      ${item('programme', 'list', `Rattacher au programme${(at.programme || []).length ? ` (${at.programme.length})` : ''}`)}
      ${item('recommencer', 'rotate', `Recommencer l'atelier${at.tentatives?.length ? ` (tentative ${at.tentatives.length + 2})` : ''}`)}
      ${item('incident', 'wrench', 'Noter un incident rencontré')}
    </div>
    <div class="label">Après le TP</div><div class="list">
      ${item('verif', 'play', 'Vérification par le formateur')}
      ${item('rapport', 'file', 'Compte rendu de TP')}
      ${item('fichefull', 'file', 'Fiche complète de l\'atelier (pour le refaire)')}
      ${item('fiches', 'list', 'Créer des fiches pour le carnet')}
      ${item('examen', 'play', 'Examen blanc chronométré')}
    </div>
    <div class="label">À plusieurs</div><div class="list">
      ${item('groupe', 'chat', at.group ? 'Inviter et voir les membres' : 'Inviter un camarade (QR code)')}
    </div>
    <div class="label">Gérer</div><div class="list">
      ${item('pdf', 'share', 'Exporter la fiche complète en PDF')}
      ${item('md', 'share', 'Exporter la fiche en texte (.md)')}
      ${item('rename', 'wrench', 'Renommer')}
      ${item('archive', 'file', at.archived ? 'Ressortir des archives' : 'Archiver (gardé, mais rangé à part)')}
      ${item('delete', 'trash', 'Supprimer l\'atelier', ' style="color:var(--err)"')}
    </div>`;
}

export async function atelierView(v, id) {
  const at = await get('ateliers', id);
  if (!at) { v.innerHTML = '<div class="empty">Atelier introuvable.</div>'; return; }
  at.chat ||= []; at.steps ||= []; at.clarifs ||= []; at.photos ||= [];
  at.chat.forEach(m => { delete m.live; }); // réponse coupée par une fermeture de l'app
  const prof = await getProfile();
  let tab = 'assistant';
  let chatApi = null, feuilleApi = null; // discussion dans la page, discussion dans une feuille

  // En groupe : chaque enregistrement part aussi vers le groupe (regroupé sur 1,5 s).
  let gTimer = null, gBusy = false;
  const groupSync = async () => {
    if (!at.group || gBusy || !navigator.onLine) return;
    gBusy = true;
    try {
      const changed = await syncGroup(at);
      if (changed) nouvelles();
    } catch { /* hors ligne : on réessaiera */ }
    gBusy = false;
  };
  // Affiche ce que les autres ont changé, sans couper une réponse en cours ni effacer une saisie.
  let aRepeindre = false;
  function nouvelles() {
    if (!v.isConnected) return;
    feuilleApi?.refresh();
    const champ = document.activeElement?.closest('input, textarea, select');
    const saisie = champ && v.contains(champ);
    if (chatApi && (chatApi.isBusy() || chatApi.hasDraft() || (saisie && champ.closest('[data-chat]')))) {
      chatApi.refresh();
      if (!saisie || champ.closest('[data-chat]')) refreshSide(); else aRepeindre = true;
    } else if (saisie) { chatApi?.refresh(); aRepeindre = true; }
    else render(true);
  }
  v.addEventListener('focusout', () => { if (aRepeindre) setTimeout(() => { if (aRepeindre) { aRepeindre = false; nouvelles(); } }, 500); });
  const save = async () => {
    at.updatedAt = Date.now(); await put('ateliers', at);
    if (at.group) { clearTimeout(gTimer); gTimer = setTimeout(() => groupSync(), 1500); }
  };
  const system = async () => atelierSystem(prof, at);
  const curIdx = () => { const i = at.steps.findIndex(s => !s.done); return i < 0 ? at.steps.length - 1 : i; };
  const doneCount = () => at.steps.filter(s => s.done).length;

  // Données renvoyées par l'IA (bloc ```sudo```) : étapes validées et relevés.
  async function onData(d) {
    let changed = false;
    for (const n of d.valider || []) {
      const s = at.steps[n - 1];
      if (s && !s.done) { s.done = true; s.faire.forEach(f => { f.done = true; }); changed = true; }
    }
    for (const r of d.releves || []) {
      const s = at.steps[(r.etape || 0) - 1];
      if (!s || !r.champ || secretRel(r.champ, String(r.valeur || ''))) continue;
      let f = s.releves.find(x => x.champ.toLowerCase() === String(r.champ).toLowerCase());
      if (!f) s.releves.push(f = { champ: r.champ, valeur: '' });
      if (r.valeur) { f.valeur = String(r.valeur); changed = true; }
    }
    if (changed) { await save(); celebrate(); refreshSide(); }
  }

  function chatOpts() {
    return {
      messages: at.chat, system, save, onData,
      auteur: m => (at.group && m.par && m.par !== at.group.me ? memberName(at, m.par) || 'Groupe' : ''),
      placeholder: at.group && at.gpartage?.on ? 'Message visible par tout le groupe…' : 'Ton résultat, ta question ou une photo…',
      empty: 'Colle une sortie de commande, envoie une photo de ton écran ou pose ta question. L\'assistant valide les étapes et remplit tes relevés.',
      quick: [
        { label: 'Indice', text: () => nextHint() },
        { label: 'Marche à suivre', text: () => `Donne-moi la marche à suivre détaillée, avec les commandes, pour l'étape « ${at.steps[curIdx()]?.titre || ''} ».` },
        { label: 'Explique-moi le but', text: () => `Explique-moi simplement le but de l'étape « ${at.steps[curIdx()]?.titre || ''} », avec un schéma si ça aide.` },
        { label: 'Méthode la plus rapide ?', text: () => `Pour l'étape « ${at.steps[curIdx()]?.titre || ''} », quelle est la méthode la plus simple, avec le moins de commandes possible ? Donne-moi juste la piste, pas la solution complète.` },
      ],
    };
  }
  function nextHint(i = curIdx()) {
    const s = at.steps[i];
    if (!s) return 'Donne-moi un indice.';
    s.hint = Math.min(3, (s.hint || 0) + 1);
    save();
    return hint(s.hint, s);
  }

  // Redessine l'écran (récapitulatif, bouton du compte rendu), sauf pendant une saisie.
  function repeindre() {
    if (!v.isConnected || at.view !== 'etabli' || v.contains(document.activeElement?.closest('input, textarea, select'))) return;
    render(true);
  }

  function celebrate() {
    const el = $('.at-progress', v);
    if (el) { el.classList.remove('celebrate'); void el.offsetWidth; el.classList.add('celebrate'); }
    if (doneCount() === at.steps.length && at.steps.length) { toast('Toutes les étapes sont faites : passe à la vérification'); setTimeout(repeindre, 50); autoRapport(); }
  }

  // ---------- En-tête commun ----------
  function header() {
    const st = statusOf(at);
    return `<div class="at-head">
      <a class="icon-btn" href="#/ateliers" aria-label="Retour aux ateliers">${icon('back')}</a>
      <div style="flex:1 1 260px;min-width:0">
        <h1>${esc(at.title)}</h1>
        <div class="row small">${domainTag(at.domain)}<span class="tag ${st.cls}">${st.label}${at.best != null ? ' · meilleure note ' + at.best + '/20' : ''}</span><span class="muted at-progress">${doneCount()}/${at.steps.length} étapes</span>${(at.programme || []).length ? `<a class="tag" href="#/programme" title="${esc(at.programme.map(id => sf(id)?.t).filter(Boolean).join(' · '))}" style="color:var(--brand)">Programme · ${at.programme.length}</a>` : ''}${at.tentatives?.length ? `<span class="tag">Tentative ${at.tentatives.length + 1}</span>` : ''}${at.group ? `<button class="tag" data-grp style="cursor:pointer;color:var(--brand)">Groupe · ${(at.gmembers || []).length}</button>` : ''}</div>
      </div>
      <div class="row">
        <div class="seg" role="group" aria-label="Vue">${VIEWS.map(([k, l]) => `<button data-view="${k}" class="${at.view === k ? 'on' : ''}">${l}</button>`).join('')}</div>
        <button class="btn sm" data-menu aria-label="Plus d'actions" style="font-size:18px;letter-spacing:1px;padding:0 14px">…</button>
      </div>
    </div>`;
  }

  function claireBox() {
    const c = at.claire;
    if (!c) return '';
    const lex = (c.lexique || []).map(l => `<li><strong>${esc(l.terme)}</strong>${l.anglais ? ` <span class="muted">(${esc(l.anglais)})</span>` : ''} : ${esc(l.definition)}</li>`).join('');
    return `<details class="card stack" data-claire ${at.claireSeen ? '' : 'open'}><summary style="cursor:pointer;font-weight:600">En clair</summary>
      <p style="margin:8px 0 0">${esc(c.histoire)}</p>
      ${c.but ? `<p class="small" style="margin:8px 0 0"><strong>Le but :</strong> ${esc(c.but)}</p>` : ''}
      ${lex ? `<div class="small" style="margin-top:8px"><strong>Les mots à connaître</strong><ul style="margin:6px 0 0;padding-left:18px">${lex}</ul></div>` : ''}
      <div class="row" style="margin-top:10px"><button class="btn sm" data-simpler>Je n'ai pas compris</button></div></details>`;
  }

  function clarifyBox() {
    if (!at.clarifs.length) return '';
    return `<div class="clarify"><strong>À clarifier</strong><ul>${at.clarifs.map((c, i) => `<li>${esc(c.point)}${c.proposition ? ` <span class="muted">→ ${esc(c.reponse || c.proposition)}</span>` : ''} <button class="link" data-clar="${i}">${c.reponse ? 'modifier' : 'répondre'}</button></li>`).join('')}</ul></div>`;
  }

  function stepCard(s, i, open) {
    const res = s.releves.filter(r => r.valeur).map(r => r.valeur).join(' · ');
    return `<div class="step ${s.done ? 'done' : ''} ${i === curIdx() && !s.done ? 'cur' : ''}" data-step="${i}">
      <button class="step-row" data-toggle="${i}" aria-expanded="${open}">
        <span class="num">${s.done ? icon('check') : i + 1}</span>
        <span class="step-title">${esc(s.titre)}${s.groupe ? `<span class="small muted" style="display:block;font-weight:400">${esc(s.groupe)}</span>` : ''}${who(s)}</span>
        ${res ? `<span class="step-res">${esc(res)}</span>` : !s.done && avancement(s) ? `<span class="step-res step-av">${avancement(s)}</span>` : ''}
      </button>
      ${open ? `<div class="step-body">
        ${s.but ? `<div class="small muted">${esc(s.but)}</div>` : ''}
        ${comprendre(s)}
        ${marcheBloc(s, i)}
        ${!s.marche && s.faire.length ? `<div class="list">${s.faire.map((f, j) => `<label class="check"><input type="checkbox" data-faire="${i}:${j}" ${f.done ? 'checked' : ''}><span>${esc(f.t)}</span></label>`).join('')}</div>` : ''}
        ${s.releves.length ? `<div><div style="font-weight:600;margin-bottom:8px">Note ce que tu obtiens</div><div class="grid2">${s.releves.map((r, j) => champRel(r, i, j)).join('')}</div>${remplirBtn(i)}</div>` : ''}
        ${s.validation ? `<div class="small muted"><strong class="k-valider">Pour valider :</strong> ${esc(s.validation)}</div>` : ''}
        ${s.done && !s.marche ? solutionHTML(s) : ''}
        ${assignBox(s, i)}
        <div class="step-aide">
          <button class="btn" data-check="${i}">${icon('check')}Vérifier</button>
          <button class="btn" data-bug="${i}">${icon('wrench')}Ça bug</button>
          ${s.marche ? `<button class="btn" data-marche="${i}">${icon('file')}En grand</button>` : ''}
        </div>
        <button class="btn block ${s.done ? 'ghost' : 'primary'}" data-done="${i}">${s.done ? 'Rouvrir' : 'Étape terminée'}</button>
      </div>` : ''}
    </div>`;
  }

  // Relevés : les valeurs longues (clé SSH, empreinte…) ont une grande zone de texte et un bouton Copier.
  const LONG = /cl[ée]|key|ssh|empreinte|fingerprint|certificat|hash|uuid|chemin|path/i;
  function champRel(r, i, j) {
    const long = LONG.test(r.champ) || (r.valeur || '').length > 40;
    const attrs = `class="input mono" data-rel="${i}:${j}" placeholder="à relever" autocomplete="off" autocapitalize="off" spellcheck="false"`;
    return `<label class="field"${long ? ' style="grid-column:1/-1"' : ''}><span class="row" style="gap:6px"><span class="grow">${esc(r.champ)}</span>${r.valeur ? `<button type="button" class="link small" data-copy="${esc(r.valeur)}">Copier</button>` : ''}</span>${long ? `<textarea ${attrs} rows="3" style="width:100%;word-break:break-all">${esc(r.valeur)}</textarea>` : `<input ${attrs} value="${esc(r.valeur)}">`}</label>`;
  }
  const remplirBtn = i => `<button class="btn sm" data-remplir="${i}" style="margin-top:8px">${icon('chat')}Remplir avec l'assistant</button>`;

  // L'assistant remplit les relevés d'une étape avec ce qu'il a déjà vu (conversation, photos, labo).
  async function remplir(i, btn) {
    const s = at.steps[i];
    if (!s?.releves.length) return;
    btn.disabled = true;
    const label = btn.innerHTML;
    btn.textContent = 'Je cherche tes valeurs…';
    try {
      const images = [...(at.photos || []).map(p => p.src), ...at.chat.flatMap(m => m.images || [])].slice(-4);
      let exclude = [];
      if (images.length) {
        const cfg = await getAI();
        if (readyProviders(cfg).some(p => p.vision)) exclude = PROVIDERS.filter(p => !p.vision).map(p => p.id);
        else images.length = 0;
      }
      const r = await askJSON({ system: atelierSystem(prof, at), prompt: remplirReleves(at, i, transcript(at.chat, 20000)), images, exclude, task: 'best', onInfo: toast });
      let n = 0;
      for (const x of r.releves || []) {
        if (!x?.champ || !x.valeur || secretRel(x.champ, x.valeur)) continue;
        const f = s.releves.find(y => y.champ.toLowerCase() === String(x.champ).toLowerCase());
        if (f && f.valeur !== String(x.valeur)) { f.valeur = String(x.valeur); n++; }
      }
      await save();
      refreshSide();
      const manque = (r.manque || []).filter(x => x?.champ);
      if (n) toast(`${n} valeur${n > 1 ? 's' : ''} notée${n > 1 ? 's' : ''} : vérifie-les`);
      if (manque.length) sheet(`<h2>Il me manque</h2><p class="small muted">Je n'ai pas vu ces valeurs. Tape la commande puis colle le résultat dans l'assistant (ou réessaie « Remplir »).</p>${manque.map(x => `<div class="stack" style="margin-bottom:10px"><strong>${esc(x.champ)}</strong>${x.commande ? `<div class="cmd"><div class="grow"><code>${esc(x.commande)}</code></div><button class="round" data-copy="${esc(x.commande)}" aria-label="Copier">${icon('copy')}</button></div>` : ''}</div>`).join('')}`).el.addEventListener('click', e => { const c = e.target.closest('[data-copy]'); if (c) copy(c.dataset.copy); });
      else if (!n) toast('Rien de nouveau trouvé');
    } catch (e) { toast(e.message, 5000); }
    if (btn.isConnected) { btn.disabled = false; btn.innerHTML = label; }
  }
  // Jamais de secret dans les relevés (ils partent vers l'IA et le groupe).
  const secretRel = (champ, valeur) => /mot de passe|password|passwd|\bmdp\b|\bpin\b|secret|token|jeton|priv/i.test(champ) || /PRIVATE KEY/.test(valeur);

  // ---------- Marche à suivre affichée directement dans l'étape ----------
  // Elle est écrite une fois (à la création de l'atelier, ou à l'ouverture de l'étape) puis relue sans réseau.
  const enEcriture = new Map(), rate = new Set();
  function marcheBloc(s, i) {
    if (s.marche) return `<div class="marche-inline"><div class="label" style="margin:0 0 6px">Marche à suivre</div>${marcheCompacte(s, i)}${s.marcheLabo !== sig(at) ? '<p class="small" style="color:var(--hint)">« Mon labo » a changé depuis : touche « En grand » puis « Refaire » pour avoir tes valeurs.</p>' : ''}</div>`;
    const en = enEcriture.get(i);
    if (en != null) return `<div class="marche-inline" data-marche-zone="${i}">${en ? `<div class="md">${md(en, { streaming: true })}</div>` : '<p class="small muted"><span class="typing"></span> J\'écris la marche à suivre de cette étape…</p>'}</div>`;
    return `<div class="marche-inline" data-marche-zone="${i}"><button class="btn primary" data-ecrire="${i}">${icon('list')}${rate.has(i) ? 'Réessayer d\'écrire la marche à suivre' : 'Écrire la marche à suivre'}</button></div>`;
  }
  function ecrireInline(i) {
    const s = at.steps[i];
    if (!s || s.marche || enEcriture.has(i)) return;
    enEcriture.set(i, '');
    rate.delete(i);
    const zone = () => $(`[data-marche-zone="${i}"]`, v);
    const z = zone(); if (z) z.innerHTML = marcheBloc(s, i).replace(/^<div[^>]*>|<\/div>$/g, '');
    ecrireMarche(aide(), i, { onDelta: d => { enEcriture.set(i, (enEcriture.get(i) || '') + d); const z = zone(); if (z) z.innerHTML = `<div class="md">${md(enEcriture.get(i), { streaming: true })}</div>`; } })
      .catch(e => { rate.add(i); toast(e.message, 5000); })
      .finally(() => { enEcriture.delete(i); repeindreEtapes(); });
  }
  // L'étape affichée n'a pas encore sa marche : on l'écrit tout de suite.
  function autoEcrire() {
    if (!v.isConnected || !at.steps.length) return;
    const i = at.view === 'focus' ? curIdx() : at.view === 'etabli' ? openStep : null;
    if (i == null || i < 0 || !at.steps[i] || at.steps[i].marche || rate.has(i)) return;
    if (!navigator.onLine) return;
    ecrireInline(i);
  }
  // La marche à suivre en version courte : chaque action numérotée devient une ligne (son titre),
  // que l'on déplie pour voir le détail (pourquoi, commandes) ; les rubriques de la fin sont repliées.
  function decouper(texte) {
    const lignes = String(texte).replace(/\r/g, '').split('\n');
    const intro = [], sections = [];
    let sec = null, item = null, fence = false;
    for (const l of lignes) {
      if (/^\s*```/.test(l)) fence = !fence;
      const h = !fence && l.match(/^#{2,4}\s+(.+)/);
      if (h) { sec = { titre: h[1].trim(), items: [], texte: [] }; sections.push(sec); item = null; continue; }
      const n = !fence && l.match(/^(\d+)[.)]\s+(.*)/);
      if (n && sec) {
        let [t, ...reste] = n[2].split(/\s*(?:→|—|-)\s*(?=\*{0,2}(?:Pourquoi|Tu dois voir|Résultat|Astuce|Attention)\b)/i);
        item = { titre: t.trim(), detail: reste.length ? ['→ ' + reste.join(' ')] : [] };
        sec.items.push(item); continue;
      }
      const net = l.replace(/^ {1,4}/, '');
      if (item) item.detail.push(net);
      else if (sec) sec.texte.push(l);
      else intro.push(l);
    }
    return { intro: intro.join('\n').trim(), sections };
  }
  // Actions cochées : celles enregistrées, sinon tout si l'étape est terminée, sinon l'ancienne liste « à faire » si elle correspond.
  const nbActions = s => s.marche ? decouper(s.marche).sections.reduce((n, x) => n + x.items.length, 0) : 0;
  function faitDe(s, total = nbActions(s)) {
    if (s.sousFait) return s.sousFait;
    if (s.done) return Array(total).fill(true);
    const f = s.faire || [];
    return f.length === total && f.some(x => x.done) ? f.map(x => !!x.done) : [];
  }
  function avancement(s) {
    const total = nbActions(s);
    if (!total) return '';
    const n = faitDe(s, total).slice(0, total).filter(Boolean).length;
    return `${n}/${total}`;
  }
  function marcheCompacte(s, i) {
    const { intro, sections } = decouper(s.marche);
    if (!sections.some(x => x.items.length)) return `<details class="sous-sec"><summary>Afficher la marche à suivre</summary><div class="md">${md(s.marche)}</div></details>`;
    const total = sections.reduce((n, x) => n + x.items.length, 0);
    const fait = faitDe(s, total);
    const nFait = fait.slice(0, total).filter(Boolean).length;
    const anciens = (s.faire || []).filter(f => f.done).length;
    const ancienne = !s.sousFait && !s.done && anciens && (s.faire.length !== total)
      ? `<details class="sous-sec" open><summary>Ce que tu avais déjà coché (${anciens}/${s.faire.length})</summary><div class="list">${s.faire.map((f, j) => `<label class="check"><input type="checkbox" data-faire="${i}:${j}" ${f.done ? 'checked' : ''}><span>${esc(f.t)}</span></label>`).join('')}</div></details>` : '';
    let k = 0;
    return `<div class="sous-aide small"><b class="sous-compte">${nFait}/${total} fait${nFait > 1 ? 's' : ''}</b> · touche le rond quand une action est faite</div>${ancienne}` + (intro ? `<div class="md marche-ou">${md(intro)}</div>` : '') + sections.map(sec => {
      if (!sec.items.length) {
        const txt = sec.texte.join('\n').trim();
        return txt ? `<details class="sous-sec"><summary>${esc(sec.titre.replace(/\*/g, ''))}</summary><div class="md">${md(txt)}</div></details>` : '';
      }
      const avant = sec.texte.join('\n').trim();
      return `${sections.length > 1 && !/^étapes?$/i.test(sec.titre.trim()) ? `<div class="label" style="margin:10px 0 4px">${esc(sec.titre.replace(/\*/g, ''))}</div>` : ''}${avant ? `<div class="md small">${md(avant)}</div>` : ''}
        <div class="sous-liste">${sec.items.map(it => {
          const j = k++, ok = !!fait[j], det = it.detail.join('\n').trim();
          const titre = md(it.titre).replace(/^<p>|<\/p>\s*$/g, '');
          const tete = `<button class="sous-ok ${ok ? 'on' : ''}" data-sous="${i}:${j}" aria-label="${ok ? 'Fait' : 'Marquer comme fait'}">${ok ? icon('check') : j + 1}</button><span class="sous-t">${titre}</span>`;
          return det ? `<details class="sous ${ok ? 'fait' : ''}"><summary>${tete}<span class="sous-fl">›</span></summary><div class="md sous-d">${md(det)}</div></details>`
            : `<div class="sous ${ok ? 'fait' : ''}"><div class="sous-row">${tete}</div></div>`;
        }).join('')}</div>`;
    }).join('');
  }

  // Redessine les étapes sans gêner une saisie en cours.
  function repeindreEtapes() {
    if (!v.isConnected || v.contains(document.activeElement?.closest('input, textarea, select'))) return;
    refreshSide();
  }

  // « Pourquoi ? » et « À savoir » : le détail qui aide à apprendre, pas la solution.
  // « C'est quoi ? », « Pourquoi ? », « À savoir » : repliés pour garder l'étape courte.
  function comprendre(s) {
    const c = (s.explication ? `<div class="small"><strong class="k-quoi">C'est quoi ?</strong> ${esc(s.explication)}</div>` : '') + savoir(s);
    return c ? `<details class="sous-sec"><summary>Comprendre cette étape</summary><div class="stack" style="gap:8px;padding-top:6px">${c}</div></details>` : '';
  }
  function savoir(s) {
    const pq = s.pourquoi ? `<div class="small"><strong class="k-quoi">Pourquoi ?</strong> ${esc(s.pourquoi)}</div>` : '';
    const as = (s.aSavoir || []).length ? `<div class="small"><strong class="k-quoi">À savoir</strong><ul style="margin:4px 0 0;padding-left:18px">${s.aSavoir.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : '';
    return pq + as;
  }

  // Qui s'en charge / qui l'a fait (atelier de groupe).
  function who(s) {
    if (!at.group) return '';
    const t = s.done && s.doneBy ? `fait par ${s.doneBy}` : s.assignee ? `→ ${memberName(at, s.assignee) || '?'}` : '';
    return t ? `<span class="small" style="display:block;font-weight:400;color:var(--brand)">${esc(t)}</span>` : '';
  }
  function assignBox(s, i) {
    if (!at.group) return '';
    return `<label class="field" style="max-width:280px">Qui s’en charge ?<select class="input" data-assign="${i}"><option value="">Pas encore réparti</option>${(at.gmembers || []).map(m => `<option value="${esc(m.user_id)}" ${s.assignee === m.user_id ? 'selected' : ''}>${esc(m.name || '?')}${m.user_id === at.group.me ? ' (moi)' : ''}</option>`).join('')}</select></label>`;
  }

  // ---------- Établi ----------
  let auto = false; // préparation automatique en cours
  const prepLabel = () => { const n = at.steps.filter(s => s.marche).length; if (auto) return `<span class="typing"></span> Préparation ${n}/${at.steps.length}…`; return `${icon('file')}Préparer l'atelier${n ? ` · ${n}/${at.steps.length}` : ''}`; };
  let openStep = null;
  function etabli() {
    const c = curIdx();
    if (openStep == null) openStep = c;
    return `${header()}
    <div class="workbench">
      <div class="stack">
        ${claireBox()}
        ${at.analysis?.reformulation ? `<div class="card small">${esc(at.analysis.reformulation)}</div>` : ''}
        ${clarifyBox()}
        ${at.steps.length ? `<div class="row" style="flex-wrap:wrap"><button class="btn sm" data-consigne>${icon('file')}Consigne</button><button class="btn sm" data-prep>${prepLabel()}</button><button class="btn sm" data-labo>${icon('wrench')}Mon labo</button><button class="btn sm" data-grp>${icon('users')}Inviter</button></div>` : ''}
        ${at.steps.length && !at.detaille && !at.steps.some(s => s.pourquoi) ? `<div class="card row small" style="flex-wrap:wrap"><span class="grow">Étapes trop courtes pour bien apprendre ?</span><button class="btn sm primary" data-detail>${icon('bulb')}Détailler les étapes</button></div>` : ''}
        <div class="steps" data-steps>${at.steps.map((s, i) => stepCard(s, i, i === openStep)).join('')}</div>
        ${recapHTML(at)}
        ${doneCount() === at.steps.length && at.steps.length ? `<button class="btn block" data-voirrap>${icon('file')}${at.rapport ? 'Voir le compte rendu' : 'Écrire le compte rendu'}</button>` : ''}
        ${doneCount() === at.steps.length && at.steps.length ? `<a class="btn primary big block" href="#/verif/${at.id}">${icon('play')}Vérification par le formateur</a>` : `<a class="btn ghost block" href="#/verif/${at.id}">Vérification par le formateur</a>`}
      </div>
      <div class="tools">
        <div class="tools-tabs" role="tablist">${[['consigne', 'Consigne'], ['assistant', 'Assistant'], ...(at.group ? [['groupe', 'Groupe']] : []), ['commandes', 'Commandes'], ['schema', 'Schéma'], ['releves', 'Relevés'], ['photos', 'Photos']].map(([k, l]) => `<button role="tab" data-tab="${k}" class="${tab === k ? 'on' : ''}" aria-selected="${tab === k}">${l}</button>`).join('')}</div>
        <div class="tools-body" data-tools></div>
      </div>
    </div>
    <button class="at-fab" data-fab aria-label="Ouvrir l'assistant">${icon('chat')}Assistant</button>`;
  }

  function relevesTable() {
    const rows = at.steps.flatMap((s, i) => s.releves.map(r => ({ s, i, r })));
    if (!rows.length) return '<p class="muted small">Pas de valeur à relever dans cet atelier.</p>';
    return `<div class="table-wrap"><table class="releves"><thead><tr><th>Étape</th><th>Champ</th><th>Valeur</th></tr></thead><tbody>${rows.map(({ s, i, r }) => `<tr><td style="font-family:var(--sans)">${i + 1}. ${esc(s.groupe || s.titre)}</td><td style="font-family:var(--sans)">${esc(r.champ)}</td><td>${esc(r.valeur) || '<span class="muted">—</span>'}</td></tr>`).join('')}</tbody></table></div><p class="small muted">Repris tel quel dans ton compte rendu.</p>`;
  }

  function commandesPane() {
    const i = openStep ?? curIdx();
    const s = at.steps[i];
    if (!s) return '<p class="muted">Pas d\'étape.</p>';
    if (!s.commandes?.length) return `<p class="muted small">Pas de commande pour l'étape ${i + 1}.</p>`;
    if (!s.showCmd) return `<div class="stack"><p class="small muted">Étape ${i + 1} · ${esc(s.titre)}</p><p class="small">Les commandes de cette étape sont prêtes. Essaie d'abord de chercher : les afficher compte comme un indice.</p><button class="btn hint" data-showcmd="${i}">Afficher les commandes</button></div>`;
    return `<div class="stack"><p class="small muted">Étape ${i + 1} · ${esc(s.titre)}</p>${s.commandes.map((c, j) => `<div class="stack" style="gap:6px"><div class="cmd"><div class="grow"><code>${esc(c.cmd)}</code><div class="s">${esc(c.os || '')}${c.role ? ' · ' + esc(c.role) : ''}</div></div><button class="round" data-copy="${esc(c.cmd)}" aria-label="Copier">${icon('copy')}</button></div>${c.explication ? `<div class="small">${esc(c.explication)}</div>` : ''}<button class="btn sm ghost" data-explcmd="${i}:${j}" style="align-self:flex-start">${icon('bulb')}${c.detail ? 'Revoir l\'explication détaillée' : 'Expliquer en détail'}</button></div>`).join('')}</div>`;
  }

  function schemaPane() {
    const src = at.schema || at.analysis?.schema;
    return `<div class="stack">${src ? `<div class="diagram" data-mermaid="${esc(src)}"></div>` : '<p class="muted small">Pas encore de schéma.</p>'}
      <button class="btn ghost" data-genschema>${icon('diagram')}${src ? 'Refaire le schéma' : 'Dessiner un schéma'}</button>
      <div data-schema-out></div></div>`;
  }

  function photosPane() {
    return `<div class="stack">
      <div class="row"><button class="btn" data-addphoto>${icon('camera')}Ajouter une photo</button><span class="small muted">tableau, matériel, écran…</span></div>
      ${at.photos.length ? `<div class="grid2">${at.photos.map((p, i) => `<div class="card stack"><img src="${esc(p.src)}" alt="" style="width:100%;border-radius:10px"><div class="row"><span class="small muted grow">${esc(p.resume || 'Photo de l\'atelier')}</span><button class="btn sm" data-anaphoto="${i}">Analyser</button><button class="icon-btn" data-rmphoto="${i}" aria-label="Supprimer">${icon('trash')}</button></div></div>`).join('')}</div>` : '<p class="muted small">Tes photos servent à l\'assistant et aux questions de vérification.</p>'}
    </div>`;
  }

  function paintTools() {
    const box = $('[data-tools]', v);
    if (!box) return;
    if (tab === 'assistant') {
      box.innerHTML = '<div data-chat style="display:flex;flex-direction:column;flex:1;min-height:0"></div>';
      chatApi = mountChat($('[data-chat]', box), chatOpts());
    } else if (tab === 'consigne') {
      chatApi = null;
      box.innerHTML = '<div class="pad"></div>';
      consigneBloc(box.firstElementChild, aide());
    } else {
      chatApi = null;
      if (tab === 'groupe' && !at.group) tab = 'commandes';
      box.innerHTML = `<div class="pad">${{ commandes: commandesPane, schema: schemaPane, releves: relevesTable, photos: photosPane, groupe: () => groupPane(at) }[tab]()}</div>`;
    }
    paintIcons(box);
  }

  function refreshSide() {
    if (at.view === 'etabli') {
      const st = $('[data-steps]', v);
      if (st) st.innerHTML = at.steps.map((s, i) => stepCard(s, i, i === openStep)).join('');
      const pb = $('[data-prep]', v); if (pb) pb.innerHTML = prepLabel();
      const pr = $('.at-progress', v); if (pr) pr.textContent = `${doneCount()}/${at.steps.length} étapes`;
      if (tab !== 'assistant') paintTools();
      autoEcrire();
    } else if (at.view === 'focus') render();
  }

  // ---------- Focus ----------
  function focus() {
    const i = curIdx();
    const s = at.steps[i];
    if (!s) return `${header()}<div class="empty">Pas d'étape.</div>`;
    const all = doneCount() === at.steps.length;
    return `<div class="focus">
      <div class="row"><button class="icon-btn" data-view="etabli" aria-label="Quitter le mode Focus">${icon('x')}</button>
        <div class="grow"><div class="small muted at-progress">${esc(at.title)} · étape ${i + 1} sur ${at.steps.length}</div>
        <div class="progress" style="margin-top:6px">${at.steps.map((x, j) => `<span class="${x.done ? 'd' : j === i ? 'c' : ''}"></span>`).join('')}</div></div></div>
      ${i === 0 && !s.done ? claireBox() : ''}
      ${all ? recapHTML(at) : ''}
      ${all ? `<div class="card stack celebrate"><h2>Toutes les étapes sont faites</h2><p class="muted">Le formateur va passer : vérifie que tu as compris.</p><a class="btn primary big" href="#/verif/${at.id}">Vérification</a><button class="btn" data-voirrap>${icon('file')}${at.rapport ? 'Voir le compte rendu' : 'Écrire le compte rendu'}</button></div>` : ''}
      <div>
        ${s.groupe ? `<div class="kicker">${esc(s.groupe)}</div>` : ''}
        <h1>${esc(s.titre)}</h1>
        ${s.but ? `<p class="muted" style="margin:6px 0 0">${esc(s.but)}</p>` : ''}
        <div style="margin-top:8px">${comprendre(s)}</div>
      </div>
      ${marcheBloc(s, i)}
      ${!s.marche && s.faire.length ? `<div class="list">${s.faire.map((f, j) => `<label class="check"><input type="checkbox" data-faire="${i}:${j}" ${f.done ? 'checked' : ''}><span>${esc(f.t)}</span></label>`).join('')}</div>` : ''}
      ${s.releves.length ? `<div><div style="font-weight:600;margin-bottom:10px">Note ce que tu obtiens</div><div class="grid2">${s.releves.map((r, j) => champRel(r, i, j)).join('')}</div>${remplirBtn(i)}<div class="small muted" style="margin-top:8px">ou envoie une photo de l'écran ou colle la sortie dans l'assistant : il note les valeurs pour toi.</div></div>` : ''}
      ${s.validation ? `<div class="small muted"><strong class="k-valider">Pour valider :</strong> ${esc(s.validation)}</div>` : ''}
      ${s.done && !s.marche ? solutionHTML(s) : ''}
      ${s.marche ? `<button class="btn block ghost" data-marche="${i}">${icon('file')}Ouvrir la marche à suivre en grand</button>` : ''}
    </div>
    <div class="focus-bar"><div class="in">
      <div class="row3"><button class="btn" data-fab>${icon('chat')}Assistant</button><button class="btn" data-check="${i}">${icon('check')}Vérifier</button><button class="btn" data-bug="${i}">Ça bug</button></div>
      <button class="btn primary big block" data-done="${i}">${s.done ? 'Étape suivante' : 'Étape terminée'}</button>
    </div></div>`;
  }

  // Dans Focus et sur petit écran, l'assistant s'ouvre dans une feuille par-dessus.
  const etroit = () => matchMedia('(max-width: 999px)').matches;
  function chatSheet(then) {
    const sh = sheet(`<div class="row" style="margin-bottom:8px"><strong>Assistant</strong><span class="grow"></span><button class="icon-btn" data-close aria-label="Fermer">${icon('x')}</button></div><div data-chat style="height:62vh;display:flex;flex-direction:column;background:var(--card);border-radius:14px"></div>`, { onClose: () => {
      feuilleApi = null;
      if (!v.isConnected) return;
      if (at.view === 'focus') return render();
      if (at.view === 'etabli') { refreshSide(); if (tab === 'assistant') paintTools(); }
    } });
    const api = feuilleApi = mountChat($('[data-chat]', sh.el), chatOpts());
    then?.(api);
  }

  // ---------- Conversation ----------
  function convo() {
    return `${header()}
      <div class="row" style="margin-bottom:10px"><button class="chip" data-plan>${icon('list')} Plan ${doneCount()}/${at.steps.length}</button>${clarifs() }<span class="grow"></span><button class="chip" data-tabgo="releves">Relevés</button></div>
      <div class="card" style="padding:0;height:calc(100vh - 290px);min-height:420px;display:flex;flex-direction:column" data-chat></div>`;
  }
  const clarifs = () => (at.clarifs.length ? `<button class="chip" data-showclar style="color:var(--hint);border-color:var(--hint-line)">${at.clarifs.length} à clarifier</button>` : '');

  // ---------- Rendu ----------
  function render(keep) {
    const y = window.scrollY;
    chatApi = null;
    v.innerHTML = at.view === 'focus' ? focus() : at.view === 'chat' ? convo() : etabli();
    if (at.view === 'etabli') paintTools();
    if (at.view === 'chat') chatApi = mountChat($('[data-chat]', v), chatOpts());
    paintIcons(v);
    if (keep) window.scrollTo(0, y);
    autoEcrire();
  }

  async function markDone(i) {
    const s = at.steps[i];
    if (!s) return;
    if (at.view === 'focus' && s.done) { render(); return; }
    s.done = !s.done;
    if (s.done) s.faire.forEach(f => { f.done = true; });
    if (s.done) { s.doneAt = Date.now(); if ((s.hint || 0) >= 2 || s.showCmd) addStepCard(at, s); } else delete s.doneAt;
    if (at.group) { if (s.done) { s.doneBy = await myName(at); s.doneAt = Date.now(); } else { delete s.doneBy; delete s.doneAt; } }
    openStep = s.done ? curIdx() : i;
    await save();
    logActivity();
    if (s.done) celebrate();
    at.view === 'focus' ? render() : refreshSide();
  }

  function askHint(i) {
    const text = nextHint(i);
    if (at.view === 'focus' || (at.view === 'etabli' && etroit())) { chatSheet(api => api.send(text)); return; }
    if (at.view === 'chat') { chatApi?.send(text); return; }
    tab = 'assistant';
    $$('[data-tab]', v).forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
    paintTools();
    chatApi.send(text);
    $('.tools', v).scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // Contexte donné aux fenêtres d'aide (guide.js).
  const aide = () => ({
    at, prof, save, markDone,
    refresh: () => { if (v.isConnected) { at.view === 'etabli' ? refreshSide() : at.view === 'focus' ? render(true) : null; } },
    discuter: text => {
      if (at.view === 'focus' || (at.view === 'etabli' && etroit())) return chatSheet(api => api.setText(text));
      if (at.view === 'etabli') { tab = 'assistant'; $$('[data-tab]', v).forEach(b => b.classList.toggle('on', b.dataset.tab === tab)); paintTools(); }
      chatApi?.setText(text);
    },
  });

  // Explication détaillée d'une commande : écrite une fois, puis relisible sans réseau.
  function cmdSheet(i, j) {
    const s = at.steps[i], c = s?.commandes?.[j];
    if (!c) return;
    const sh = sheet(`<div class="row" style="margin-bottom:8px"><strong class="grow">Commande expliquée</strong><button class="icon-btn" data-close aria-label="Fermer">${icon('x')}</button></div>
      <pre class="mono small" style="white-space:pre-wrap;margin:0 0 10px">${esc(c.cmd)}</pre><div class="md" data-out></div>
      <div class="row" style="margin-top:12px"><button class="btn sm ghost" data-redo hidden>Refaire</button></div>`, { onClose: () => { if (tab === 'commandes') paintTools(); } });
    const out = $('[data-out]', sh.el), redo = $('[data-redo]', sh.el);
    const show = () => { out.innerHTML = md(c.detail); redo.hidden = false; };
    const gen = async () => {
      redo.hidden = true;
      loading(out, 'Explication de la commande');
      let acc = '';
      try {
        const r = await chat({ system: atelierSystem(prof, at), task: 'best', onInfo: toast, messages: [{ role: 'user', text: expliquerCommande(at, s, c) }], onDelta: d => { acc += d; out.innerHTML = md(acc, { streaming: true }); } });
        c.detail = stripData(r.text);
        await save();
        show();
      } catch (e) { out.innerHTML = `<p class="muted">${esc(e.message)}</p>`; redo.hidden = false; }
    };
    redo.onclick = gen;
    c.detail ? show() : gen();
  }

  async function genSchema(out) {
    loading(out, 'Dessin du schéma');
    let acc = '';
    try {
      const r = await chat({ system: atelierSystem(prof, at), task: 'best', onInfo: toast, messages: [{ role: 'user', text: 'Dessine UN schéma mermaid (flowchart) qui aide à comprendre cet atelier (par exemple un schéma par mode réseau, ou la topologie). Libellés courts, termes en anglais, adresses IP relevées si connues. Réponds uniquement avec le bloc mermaid.' }], onDelta: d => { acc += d; } });
      const m = r.text.match(/```mermaid\s*([\s\S]*?)```/);
      if (!m) throw new Error('pas de schéma dans la réponse');
      at.schema = m[1].trim();
      await save();
      paintTools();
    } catch (e) { out.innerHTML = `<p class="muted small">${esc(e.message)}</p>`; }
  }

  // Compte rendu de fin d'atelier : ce qui a été fait, comment, problèmes et solutions.
  // Écrit tout seul quand la dernière étape est cochée, relisible ensuite sans réseau.
  let rapportEnCours = null;
  function ecrireRapport(onDelta = () => {}) {
    if (rapportEnCours) return rapportEnCours;
    rapportEnCours = (async () => {
      const r = await chat({ system: atelierSystem(prof, at), task: 'best', onInfo: toast, messages: [{ role: 'user', text: rapport(at, transcript(at.chat)) }], onDelta });
      if (r.aborted || r.text.includes('_Réponse interrompue')) throw new Error('Réponse coupée, réessaie.');
      at.rapport = stripData(r.text);
      at.rapportAt = Date.now();
      await save();
    })().finally(() => { rapportEnCours = null; });
    return rapportEnCours;
  }
  async function autoRapport() {
    if (at.rapport && at.rapportAt >= Math.max(0, ...at.steps.map(s => s.doneAt || 0))) return;
    toast('Atelier terminé : j\'écris ton compte rendu…');
    try { await ecrireRapport(); toast('Ton compte rendu est prêt (menu ou récapitulatif)', 5000); repeindre(); }
    catch (e) { toast('Compte rendu pas écrit : ' + e.message + '. Réessaie depuis le menu.', 6000); }
  }

  async function genRapport(refaire = false) {
    const sh = sheet(`<div class="row"><h2 style="margin:0">Compte rendu de TP</h2><span class="grow"></span><button class="icon-btn" data-close aria-label="Fermer">${icon('x')}</button></div><div data-out class="md" style="margin-top:10px"></div>`);
    const out = $('[data-out]', sh.el);
    if (at.rapport && !refaire && !rapportEnCours) { showRapport(out); return; }
    loading(out, 'Rédaction du compte rendu');
    let acc = '';
    try {
      await ecrireRapport(d => { acc += d; if (out.isConnected) out.innerHTML = md(acc, { streaming: true }); });
      showRapport(out);
    } catch (e) { out.innerHTML = `<p class="muted">${esc(e.message)}</p>`; }
  }
  function showRapport(out) {
    const ouverts = (at.journal || []).filter(x => !x.resolu).length;
    out.innerHTML = `${at.rapportAt ? `<p class="small muted">Écrit le ${new Date(at.rapportAt).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}${ouverts ? ` · ${ouverts} problème${ouverts > 1 ? 's' : ''} pas confirmé${ouverts > 1 ? 's' : ''} comme résolu${ouverts > 1 ? 's' : ''}` : ''}</p>` : ''}` + md(at.rapport) + `<div class="row" style="margin-top:14px;flex-wrap:wrap"><button class="btn" data-cprap>${icon('copy')}Copier</button><button class="btn" data-dlrap>${icon('file')}Télécharger (.md)</button><button class="btn" data-pdfrap>PDF</button><button class="btn" data-carnetrap>${icon('list')}Au carnet</button><button class="btn ghost" data-redorap>Refaire</button></div>`;
    $('[data-cprap]', out).onclick = () => copy(at.rapport);
    $('[data-dlrap]', out).onclick = () => download(slug(at.title) + '-compte-rendu.md', at.rapport);
    $('[data-pdfrap]', out).onclick = () => printMd('Compte rendu · ' + at.title, at.rapport);
    $('[data-carnetrap]', out).onclick = async () => {
      await put('carnet', { id: 'rapport-' + at.id, createdAt: Date.now(), updatedAt: Date.now(), titre: 'Compte rendu · ' + at.title, domaine: at.domain, tags: ['atelier', 'compte rendu'], contenu: at.rapport.replace(/^# .*\n/, ''), source: at.id });
      toast('Compte rendu ajouté au carnet');
    };
    $('[data-redorap]', out).onclick = async () => {
      loading(out, 'Rédaction du compte rendu');
      let acc = '';
      try { await ecrireRapport(d => { acc += d; out.innerHTML = md(acc, { streaming: true }); }); showRapport(out); }
      catch (e) { out.innerHTML = `<p class="muted">${esc(e.message)}</p>`; }
    };
    paintIcons(out);
  }

  function ficheSheet() {
    const src = ficheMd(at);
    const missing = !at.steps.some(s => s.explication) || !at.claire;
    const sh = sheet(`<h2>Fiche de l'atelier</h2>
      ${missing ? '<p class="small muted">Astuce : « Générer les explications des étapes » et « Expliquer l\'atelier simplement » (menu) rendent la fiche plus complète.</p>' : ''}
      <div class="row" style="margin-bottom:12px"><button class="btn sm" data-f="copy">${icon('copy')}Copier</button><button class="btn sm" data-f="md">${icon('file')}.md</button><button class="btn sm" data-f="pdf">PDF</button><button class="btn sm" data-f="carnet">${icon('list')}Au carnet</button><button class="btn sm ghost" data-f="ia">Compléter avec l'IA</button></div>
      <div class="md" data-fiche>${md(src)}</div>`);
    sh.el.addEventListener('click', async e => {
      const f = e.target.closest('[data-f]')?.dataset.f;
      if (!f) return;
      if (f === 'copy') copy(ficheMd(at));
      if (f === 'md') download(slug(at.title) + '-fiche.md', ficheMd(at));
      if (f === 'pdf') printMd('Fiche · ' + at.title, ficheMd(at));
      if (f === 'carnet') {
        const id = 'fiche-' + at.id;
        await put('carnet', { id, createdAt: Date.now(), updatedAt: Date.now(), titre: 'Fiche · ' + at.title, domaine: at.domain, tags: ['atelier', 'fiche complète'], contenu: ficheMd(at).replace(/^# .*\n/, ''), source: at.id });
        toast('Fiche ajoutée au carnet');
      }
      if (f === 'ia') {
        toast('Écriture des compléments…');
        try {
          let acc = '';
          await chat({ system: atelierSystem(prof, at), onDelta: d => { acc += d; }, messages: [{ role: 'user', text: `Pour refaire cet atelier seul plus tard, écris en Markdown court : 1) les erreurs courantes et comment les corriger, 2) les alternatives (interface graphique ou ligne de commande) quand elles existent, 3) trois questions pour vérifier que je comprends. Atelier : ${at.title}. Étapes : ${at.steps.map((s, i) => `${i + 1}. ${s.titre}`).join(' ; ')}` }], task: 'fast', onInfo: toast });
          at.ficheExtra = acc.trim();
          await save();
          $('[data-fiche]', sh.el).innerHTML = md(ficheMd(at));
        } catch (err) { toast(err.message, 5000); }
      }
    });
  }

  async function genClaire(plusSimple) {
    toast('Écriture de l\'explication…');
    try {
      const r = await askJSON({ system: atelierSystem(prof, at), prompt: enClair(at, plusSimple), task: 'best', onInfo: toast });
      if (!r.histoire) throw new Error('Réponse incomplète, réessaie.');
      at.claire = r;
      at.claireSeen = false;
      await save();
      render(true);
    } catch (e) { toast(e.message, 5000); }
  }

  // Détaille les étapes d'un atelier déjà créé. La progression est gardée :
  // une étape terminée reste terminée, et une étape dont une case est cochée garde ses cases.
  async function genExplications() {
    toast('Je détaille les étapes…');
    try {
      const r = await askJSON({ system: atelierSystem(prof, at), prompt: expliquer(at), task: 'best', onInfo: toast });
      const list = r.etapes || (r.explications || []).map(explication => ({ explication }));
      list.forEach((d, i) => {
        const s = at.steps[i];
        if (!s || !d || typeof d !== 'object') return;
        if (typeof d.explication === 'string' && d.explication) s.explication = d.explication;
        if (typeof d.pourquoi === 'string' && d.pourquoi) s.pourquoi = d.pourquoi;
        if (Array.isArray(d.a_savoir)) s.aSavoir = d.a_savoir.filter(x => typeof x === 'string');
        const faire = Array.isArray(d.faire) ? d.faire.filter(x => typeof x === 'string' && x) : [];
        if (faire.length && (s.done || !s.faire.some(f => f.done))) s.faire = faire.map(t => ({ t, done: !!s.done }));
      });
      at.detaille = true;
      await save();
      render(true);
      toast('Étapes détaillées');
    } catch (e) { toast(e.message, 5000); }
  }

  async function genFiches() {
    toast('Création des fiches pour ton carnet…');
    try {
      const r = await askJSON({ system: atelierSystem(prof, at), prompt: fiches(at, transcript(at.chat)), task: 'best', onInfo: toast });
      const list = r.fiches || [];
      for (const f of list) await put('carnet', { id: uid(), createdAt: Date.now(), titre: f.titre, domaine: f.domaine || at.domain, tags: f.tags || [], contenu: f.contenu, source: at.id });
      toast(`${list.length} fiche${list.length > 1 ? 's' : ''} ajoutée${list.length > 1 ? 's' : ''} au carnet`);
    } catch (e) { toast(e.message, 5000); }
  }

  function menu() {
    const sh = sheet(menuHTML(at));
    sh.el.addEventListener('click', e => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (!a) return;
      sh.close();
      lancer(a);
    });
  }
  // Une option du menu (aussi appelée depuis le « … » de la liste des ateliers, via #/atelier/id?a=…).
  async function lancer(a) {
    if (a === 'recommencer') recommencer();
    if (a === 'programme') programmeSheet();
    if (a === 'verif') location.hash = '#/verif/' + at.id;
    if (a === 'rapport') genRapport();
    if (a === 'prep') auto ? toast('Préparation déjà en cours') : preparer(aide());
    if (a === 'labo') laboSheet(aide());
    if (a === 'groupe') groupSheet(at, () => render(true));
    if (a === 'fiches') genFiches();
    if (a === 'explain') genExplications();
    if (a === 'claire') genClaire(!!at.claire);
    if (a === 'fichefull') ficheSheet();
    if (a === 'examen') location.hash = '#/examen/' + at.id;
    if (a === 'incident') location.hash = '#/incidents?atelier=' + at.id;
    if (a === 'consigne') consigneSheet(aide());
    if (a === 'pdf') printMd('Fiche · ' + at.title, ficheMd(at));
    if (a === 'md') download(slug(at.title) + '-fiche.md', ficheMd(at));
    if (a === 'archive') { at.archived = !at.archived; await save(); toast(at.archived ? 'Atelier archivé' : 'Atelier ressorti'); }
    if (a === 'rename') { const t = prompt('Nouveau nom', at.title); if (t) { at.title = t.trim(); await save(); render(); } }
    if (a === 'delete' && confirm('Supprimer définitivement cet atelier, son plan et ses échanges ?')) { await del('ateliers', at.id); location.hash = '#/ateliers'; }
  }

  // Recommencer l'atelier : la progression repart de zéro, la tentative précédente est archivée,
  // et les marches à suivre sont réécrites en tenant compte des problèmes rencontrés.
  async function recommencer() {
    const n = (at.tentatives || []).length + 1;
    const pbs = (at.journal || []).length;
    if (!confirm(`Recommencer l'atelier ?\n\n• Les étapes, les cases cochées et les relevés repartent de zéro.\n• Cette tentative (${pbs} problème${pbs > 1 ? 's' : ''} noté${pbs > 1 ? 's' : ''}${at.rapport ? ', compte rendu' : ''}) est gardée dans l'historique de l'atelier.\n• Les marches à suivre sont réécrites pour éviter les problèmes de la fois précédente.\n• Mon labo, la conversation et tes notes de vérification sont gardés.`)) return;
    try { await copier(); } catch { /* la copie du jour existe déjà au pire */ }
    at.tentatives ||= [];
    at.tentatives.push({
      n, date: Date.now(), journal: at.journal || [], rapport: at.rapport || '',
      releves: at.steps.map(s => s.releves.filter(r => r.valeur).map(r => ({ ...r }))),
      aide: at.steps.map(s => [s.hint ? `indice ${Math.min(3, s.hint)}/3` : '', s.showCmd ? 'solution consultée' : ''].filter(Boolean).join(', ')),
    });
    for (const s of at.steps) {
      s.done = false; s.hint = 0; s.showCmd = false;
      s.faire.forEach(f => { f.done = false; });
      s.releves.forEach(r => { r.valeur = ''; });
      delete s.doneAt; delete s.doneBy; delete s.marche; delete s.marcheLabo; delete s.sousFait;
    }
    at.journal = [];
    delete at.rapport; delete at.rapportAt;
    at.chat.push({ role: 'assistant', text: `— Tentative ${n + 1} commencée le ${new Date().toLocaleDateString('fr-FR')}. Les marches à suivre tiennent compte de ce qui a coincé la fois précédente. —` });
    at.autoPrep = true;
    openStep = 0;
    await save();
    render();
    window.scrollTo(0, 0);
    toast('Atelier recommencé : je réécris les marches à suivre…', 5000);
    lancerPrep();
  }

  // Choisir les savoir-faire du programme que l'atelier travaille.
  function programmeSheet() {
    const on = new Set(at.programme || []);
    const sh = sheet(`<h2>Rattacher au programme</h2><p class="small muted">Coche les savoir-faire que cet atelier travaille : ils apparaissent dans « Mon programme ».</p>
      <div data-noi18n>${PROGRAMME.map(a => `<details ${a.competences.some(c => c.faire.some(f => on.has(f[0]))) ? 'open' : ''}><summary style="cursor:pointer;font-weight:600;margin:10px 0 6px">${esc(a.titre)}</summary>${a.competences.map(c => `<div class="small muted" style="margin:8px 0 4px">${esc(c.titre)}</div><div class="list">${c.faire.map(([id, t, projet]) => `<label class="check"><input type="checkbox" value="${id}" ${on.has(id) ? 'checked' : ''}><span>${esc(t)}${projet ? ' <span class="tag">projet</span>' : ''}</span></label>`).join('')}</div>`).join('')}</details>`).join('')}</div>
      <div class="row" style="margin-top:14px"><button class="btn ghost" data-close>Annuler</button><span class="grow"></span><button class="btn primary" data-ok>Enregistrer</button></div>`);
    $('[data-ok]', sh.el).onclick = async () => {
      at.programme = $$('input[type=checkbox]:checked', sh.el).map(x => x.value);
      await save();
      sh.close();
      render(true);
      toast('Rattaché au programme');
    };
  }

  function planSheet() {
    const sh = sheet(`<h2>Plan · ${doneCount()}/${at.steps.length}</h2><div class="steps">${at.steps.map((s, i) => stepCard(s, i, false)).join('')}</div>`);
    sh.el.addEventListener('click', async e => {
      const t = e.target.closest('[data-toggle]');
      if (t) { sh.close(); openStep = +t.dataset.toggle; at.view = 'etabli'; await save(); render(); }
    });
  }

  function clarSheet(i) {
    const c = at.clarifs[i];
    const sh = sheet(`<h2>À clarifier</h2><p>${esc(c.point)}</p>${c.proposition ? `<p class="small muted">Proposition : ${esc(c.proposition)}</p>` : ''}
      <label class="field">Ce que tu as appris (réponse du formateur, choix fait)<input class="input" data-r value="${esc(c.reponse || '')}"></label>
      <div class="row" style="margin-top:12px"><button class="btn ghost" data-close>Annuler</button><span class="grow"></span><button class="btn primary" data-ok>Enregistrer</button></div>`);
    $('[data-ok]', sh.el).onclick = async () => { c.reponse = $('[data-r]', sh.el).value.trim(); await save(); sh.close(); render(); };
  }

  // ---------- Événements ----------
  v.onclick = async e => {
    const t = e.target.closest('button, a, input');
    if (!t) return;
    const d = t.dataset;
    if (d.sous) {
      e.preventDefault();
      const [i, j] = d.sous.split(':').map(Number), st = at.steps[i];
      const zone = t.closest('.marche-inline'), total = zone.querySelectorAll('[data-sous]').length;
      st.sousFait = [...faitDe(st, total)];
      st.sousFait[j] = !st.sousFait[j];
      const ok = st.sousFait[j];
      t.classList.toggle('on', ok); t.innerHTML = ok ? icon('check') : j + 1; paintIcons(t);
      t.closest('.sous')?.classList.toggle('fait', ok);
      const n = st.sousFait.slice(0, total).filter(Boolean).length;
      const c = $('.sous-compte', zone); if (c) c.textContent = `${n}/${total} fait${n > 1 ? 's' : ''}`;
      const r = $(`[data-toggle="${i}"] .step-av`, v); if (r) r.textContent = `${n}/${total}`;
      await save();
      if (ok && n === total && !st.done) {
        const b = $(`[data-done="${i}"]`, v);
        b?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        b?.classList.add('pulse');
        toast('Toutes les actions sont faites : vérifie le résultat puis touche « Étape terminée »', 5000);
      }
      return;
    }
    if (d.view) { at.view = d.view; await save(); render(); window.scrollTo(0, 0); return; }
    if (d.menu !== undefined) return menu();
    if (d.grp !== undefined) return groupSheet(at, () => render(true));
    if (d.addnote !== undefined) { const ta = $('[data-note]', v); const t = ta.value.trim(); if (!t) return; await addNote(at, t); await save(); paintTools(); groupSync(); return; }
    if (d.delnote) { if (!confirm('Supprimer cette note pour tout le groupe ?')) return; at.gnotes = at.gnotes.filter(n => n.id !== d.delnote); await save(); paintTools(); return; }
    if (d.grap !== undefined) return groupRapport(at, save);
    if (d.toggle) { const i = +d.toggle; openStep = openStep === i ? -1 : i; refreshSide(); if (tab === 'commandes') paintTools(); return; }
    if (d.simpler !== undefined) return genClaire(true);
    if (d.voirrap !== undefined) return genRapport();
    if (d.detail !== undefined) { t.disabled = true; return genExplications(); }
    if (d.remplir) return remplir(+d.remplir, t);
    if (d.ecrire) return ecrireInline(+d.ecrire);
    if (d.explcmd) return cmdSheet(...d.explcmd.split(':').map(Number));
    if (d.done) { if (at.claire && !at.claireSeen) { at.claireSeen = true; } return markDone(+d.done); }
    if (d.hint) return askHint(+d.hint);
    if (d.fab !== undefined) return chatSheet();
    if (d.consigne !== undefined) return consigneSheet(aide());
    if (d.marche) return marcheSheet(aide(), +d.marche);
    if (d.check) return verifierSheet(aide(), +d.check);
    if (d.bug) { addStepCard(at, at.steps[+d.bug]); return bugSheet(aide(), +d.bug); }
    if (d.prep !== undefined) return auto ? toast('Préparation déjà en cours') : preparer(aide());
    if (d.labo !== undefined) return laboSheet(aide());
    if (d.tab) { tab = d.tab; $$('[data-tab]', v).forEach(b => { b.classList.toggle('on', b.dataset.tab === tab); b.setAttribute('aria-selected', b.dataset.tab === tab); }); paintTools(); return; }
    if (d.showcmd) { const s = at.steps[+d.showcmd]; s.showCmd = true; s.hint = Math.max(s.hint || 0, 2); await save(); paintTools(); return; }
    if (d.copy) return copy(d.copy);
    if (d.genschema !== undefined) return genSchema($('[data-schema-out]', v));
    if (d.clar) return clarSheet(+d.clar);
    if (d.showclar !== undefined) return clarSheet(0);
    if (d.plan !== undefined) return planSheet();
    if (d.tabgo) { tab = d.tabgo; at.view = 'etabli'; await save(); render(); return; }
    if (d.addphoto !== undefined) {
      const imgs = await pickImages({ camera: true });
      for (const src of imgs) at.photos.push({ src, ts: Date.now() });
      await save(); paintTools(); return;
    }
    if (d.rmphoto) { if (confirm('Supprimer cette photo ?')) { at.photos.splice(+d.rmphoto, 1); await save(); paintTools(); } return; }
    if (d.anaphoto) {
      const p = at.photos[+d.anaphoto];
      analysePhoto({ images: [p.src], context: `${at.title} — ${at.analysis?.reformulation || ''}`, onResult: async r => { p.resume = r.resume; p.analyse = r; await save(); } });
      return;
    }
  };
  v.onchange = async e => {
    const t = e.target;
    if (t.dataset.assign) { const s = at.steps[+t.dataset.assign]; if (t.value) s.assignee = t.value; else delete s.assignee; await save(); refreshSide(); return; }
    if (t.dataset.faire) {
      const [i, j] = t.dataset.faire.split(':').map(Number);
      at.steps[i].faire[j].done = t.checked;
      await save();
    }
  };
  v.oninput = e => {
    const t = e.target;
    if (t.dataset.rel) {
      const [i, j] = t.dataset.rel.split(':').map(Number);
      at.steps[i].releves[j].valeur = t.value.trim();
      clearTimeout(v._t);
      v._t = setTimeout(save, 400);
    }
  };

  render();

  // Option choisie dans le « … » de la liste des ateliers.
  const demande = params().a;
  if (demande) { history.replaceState(null, '', '#/atelier/' + at.id); setTimeout(() => lancer(demande), 50); }
  else if (at.steps.length && at.view === 'etabli') visite();

  // Nouvel atelier, atelier recommencé ou ancien atelier sans marches : tout se prépare tout seul pendant qu'on lit le plan.
  if (at.steps.length && (at.autoPrep || (navigator.onLine && at.steps.some(x => !x.marche)))) lancerPrep();
  function lancerPrep() {
    const ac = new AbortController();
    const quitter = () => { if (!location.hash.startsWith('#/atelier/' + at.id)) { ac.abort(); window.removeEventListener('hashchange', quitter); } };
    window.addEventListener('hashchange', quitter);
    const maj = () => { const b = $('[data-prep]', v); if (b) b.innerHTML = prepLabel(); repeindreEtapes(); };
    auto = true;
    maj();
    autoPreparer(aide(), ac.signal, maj).finally(() => { auto = false; maj(); window.removeEventListener('hashchange', quitter); });
  }

  // Groupe : nouvelles des autres toutes les 5 s (page visible). Mes appareils : rechargement si l'atelier change ailleurs.
  if (at.group) groupSync();
  const poll = setInterval(() => { if (!v.isConnected) return clearInterval(poll); if (at.group && !document.hidden) groupSync(); }, 5000);
  const onRemote = async e => {
    if (!v.isConnected) return window.removeEventListener('sudo:changed', onRemote);
    if (!e.detail.some(x => x.store === 'ateliers' && x.id === at.id)) return;
    if (v.contains(document.activeElement?.closest('input, textarea, select'))) return;
    const fresh = await get('ateliers', at.id);
    if (!fresh) return;
    for (const k of Object.keys(at)) delete at[k];
    Object.assign(at, fresh);
    at.chat ||= []; at.steps ||= []; at.clarifs ||= []; at.photos ||= [];
    render(true);
  };
  window.addEventListener('sudo:changed', onRemote);
}
