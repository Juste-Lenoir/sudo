// Liste des ateliers et création d'un atelier à partir d'une consigne (texte, dictée, photo).
import { sf } from '../programme.js';
import { dbAll, get, put, del, uid, getProfile } from '../store.js';
import { ficheMd, printMd } from '../atelier-extra.js';
import { askJSON } from '../ai.js';
import { analyse, base } from '../prompts.js';
import { $, esc, toast, domainTag, fmtDate, icon, autoGrow, setupDictation, pickImages, loading, paintIcons, sheet, download, slug } from '../ui.js';
import { statusOf } from './verif.js';
import { menuHTML } from './atelier.js';

export const EXEMPLE = `Atelier VMWare :
Téléchargez VMWARE et créez trois machines virtuelles :
Première machine : Créez une première machine virtuelle avec Windows 10 :
- Attribuez lui 4 Go de RAM.
- Attribuez lui un disque dur virtuel de 40GO.
- Configurez la carte réseau afin que votre machine virtuelle ait accès à Internet et soit considérée comme une machine réelle sur le réseau (réseau pont ou bridge).
Faites un IPCONFIG de votre VM, quelle est son adresse IP et sa passerelle ?
Deuxième machine : Créez une deuxième machine virtuelle avec Windows 10 :
- Attribuez lui 4 Go de RAM.
- Attribuez lui un disque dur virtuel de 40GO.
- Configurez la carte réseau de la deuxième machine virtuelle afin de créer un sous réseau virtuel entre votre machine et le routeur perspectives (NAT).
Faites un IPCONFIG de votre VM, quelle est son adresse IP et sa passerelle ?
Troisième machine : Créez une deuxième machine virtuelle avec Manjaro Linux xfce :
- Attribuez lui 2 Go de RAM.
- Attribuez lui un disque dur virtuel de 20GO.
- Configurez la carte réseau de la troisième machine virtuelle afin de l'intégrer à un réseau local : LAN segment.
Faites un IPA de votre VM, quelle est son adresse IP et sa passerelle ?`;

const ligne = a => {
  const st = statusOf(a);
  const done = (a.steps || []).filter(s => s.done).length;
  return `<div class="item at-row"><a class="at-link" href="#/atelier/${a.id}">
      <div class="grow"><div class="t">${esc(a.title)}</div>
      <div class="s">${fmtDate(a.updatedAt || a.createdAt)} · ${done}/${(a.steps || []).length} étapes</div></div>
      <span class="at-tags">${a.group ? `<span class="tag" style="color:var(--brand)">${icon('users', 'i sm')}Groupe</span>` : ''}${domainTag(a.domain)}<span class="tag ${st.cls}">${st.label}${a.best != null ? ' · ' + a.best + '/20' : ''}</span></span></a>
    <button class="icon-btn" data-more="${a.id}" aria-label="Actions pour ${esc(a.title)}">…</button></div>`;
};

export async function ateliersList(v) {
  const all = (await dbAll('ateliers')).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const actifs = all.filter(a => !a.archived), archives = all.filter(a => a.archived);
  v.innerHTML = `
    <div class="row" style="margin-bottom:16px"><h1 style="margin:0">Ateliers</h1><span class="grow"></span>
      <a class="btn ghost" href="#/rejoindre">${icon('users')}Rejoindre</a><a class="btn primary" href="#/atelier/nouveau">${icon('plus')}Nouvel atelier</a></div>
    ${actifs.length ? `<div class="list">${actifs.map(ligne).join('')}</div>`
    : `<div class="card empty"><p>${archives.length ? 'Tous tes ateliers sont archivés.' : 'Aucun atelier pour l\'instant.'}</p><p class="small">Prends la consigne du formateur en photo, dicte-la ou tape-la : sudo en fait un plan d'étapes.</p><a class="btn primary" href="#/atelier/nouveau">${archives.length ? 'Nouvel atelier' : 'Créer mon premier atelier'}</a></div>`}
    ${archives.length ? `<details style="margin-top:18px"><summary class="label" style="cursor:pointer">Archivés · ${archives.length}</summary><div class="list" style="margin-top:8px">${archives.map(ligne).join('')}</div></details>` : ''}`;
  v.querySelectorAll('[data-more]').forEach(b => b.onclick = () => actions(b.dataset.more, () => ateliersList(v)));
  paintIcons(v);
}

// « … » d'une ligne : toutes les options de l'atelier (le même menu que dans l'atelier).
// Ce qui se fait sans ouvrir l'atelier est fait ici ; le reste ouvre l'atelier et lance l'option.
async function actions(id, redessiner) {
  const at = await get('ateliers', id);
  if (!at) return redessiner();
  const sh = sheet(menuHTML(at));
  paintIcons(sh.el);
  sh.el.addEventListener('click', async e => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (!a) return;
    if (a === 'pdf') { sh.close(); return printMd('Fiche · ' + at.title, ficheMd(at)); }
    if (a === 'md') { sh.close(); return download(slug(at.title) + '-fiche.md', ficheMd(at)); }
    if (a === 'archive') {
      at.archived = !at.archived;
      await put('ateliers', at);
      sh.close(); toast(at.archived ? 'Atelier archivé' : 'Atelier ressorti'); return redessiner();
    }
    if (a === 'rename') {
      const t = prompt('Nouveau nom', at.title);
      if (t) { at.title = t.trim(); at.updatedAt = Date.now(); await put('ateliers', at); }
      sh.close(); return redessiner();
    }
    if (a === 'delete') {
      if (!confirm(`Supprimer définitivement « ${at.title} », son plan et ses échanges ?${at.group ? ' Tes camarades gardent le leur.' : ''}`)) return;
      await del('ateliers', at.id);
      sh.close(); toast('Atelier supprimé'); return redessiner();
    }
    sh.close();
    if (a === 'verif') location.hash = '#/verif/' + at.id;
    else if (a === 'examen') location.hash = '#/examen/' + at.id;
    else if (a === 'incident') location.hash = '#/incidents?atelier=' + at.id;
    else location.hash = `#/atelier/${at.id}?a=${a}`;
  });
}

export async function atelierNew(v) {
  let images = [];
  v.innerHTML = `
    <div class="row" style="margin-bottom:6px"><a class="icon-btn" href="#/ateliers" aria-label="Retour">${icon('back')}</a><h1 style="margin:0">Nouvel atelier</h1></div>
    <p class="sub">La consigne telle que le formateur l'a donnée, même incomplète ou avec des fautes : sudo repère ce qui est flou.</p>
    <div class="stack" style="max-width:760px">
      <div class="card stack">
        <div class="row"><button class="btn primary" data-cam>${icon('camera')}Photo de la consigne</button><button class="btn ghost" data-ex>Essayer avec l'exemple VMware</button></div>
        <div class="row" data-imgs></div>
        <label class="field">Consigne en texte (ou dictée)
          <textarea class="input" rows="6" data-txt placeholder="Ex. : Créez 3 VM, une en pont, une en NAT…"></textarea></label>
        <div class="row"><button class="btn sm ghost mic" data-mic hidden>${icon('mic')}Dicter</button></div>
      </div>
      <div class="grid2">
        <label class="field">Titre (facultatif)<input class="input" data-title placeholder="trouvé automatiquement sinon"></label>
        <label class="field">Où tu travailles<input class="input" data-env placeholder="VMware Workstation, Packet Tracer, vrai matériel…"></label>
      </div>
      <button class="btn primary big block" data-go>Analyser la consigne</button>
      <div data-out></div>
    </div>`;
  const ta = $('[data-txt]', v);
  autoGrow(ta, 360);
  setupDictation($('[data-mic]', v), ta);
  const drawImgs = () => {
    $('[data-imgs]', v).innerHTML = images.map((u, i) => `<div class="thumb"><img src="${esc(u)}" alt="photo de la consigne"><button data-rm="${i}" aria-label="Retirer">✕</button></div>`).join('');
  };
  $('[data-imgs]', v).addEventListener('click', e => { const b = e.target.closest('[data-rm]'); if (b) { images.splice(+b.dataset.rm, 1); drawImgs(); } });
  $('[data-cam]', v).onclick = async () => { images.push(...await pickImages({ camera: true })); drawImgs(); };
  $('[data-ex]', v).onclick = () => { ta.value = EXEMPLE; ta.dispatchEvent(new Event('input')); $('[data-env]', v).value = 'VMware Workstation sur mon PC'; };
  $('[data-go]', v).onclick = async () => {
    const text = ta.value.trim();
    if (!text && !images.length) { toast('Ajoute une photo ou le texte de la consigne'); return; }
    const at = {
      id: uid(), createdAt: Date.now(), updatedAt: Date.now(),
      title: $('[data-title]', v).value.trim(), env: $('[data-env]', v).value.trim(),
      domain: 'autre', consigne: { text, images }, chat: [], notes: '', view: 'etabli',
    };
    const out = $('[data-out]', v);
    $('[data-go]', v).disabled = true;
    loading(out, 'Lecture de la consigne');
    try {
      const prof = await getProfile();
      const a = await askJSON({ system: base(prof), prompt: analyse(at), images, task: 'best', onInfo: toast });
      applyAnalysis(at, a);
      at.autoPrep = true; // marches à suivre et « Mon labo » préparés à l'ouverture
      await put('ateliers', at);
      location.hash = '#/atelier/' + at.id;
    } catch (e) {
      out.innerHTML = `<div class="card"><p>L'analyse n'a pas marché : ${esc(e.message)}</p><p class="small muted">Vérifie tes IA dans Réglages, ou réessaie.</p></div>`;
      $('[data-go]', v).disabled = false;
    }
  };
  paintIcons(v);
}

export function applyAnalysis(at, a) {
  at.analysis = a;
  at.title = at.title || a.titre || 'Atelier';
  at.domain = a.domaine || at.domain;
  at.physique = !!a.physique;
  at.programme = (Array.isArray(a.programme) ? a.programme : []).filter(id => sf(id)).slice(0, 6);
  if (a.en_clair?.histoire) at.claire = a.en_clair;
  at.clarifs = (a.a_clarifier || []).map(c => ({ point: c.point, proposition: c.proposition, reponse: '' }));
  at.steps = (a.etapes || []).map(s => ({
    titre: s.titre, groupe: s.groupe || '', but: s.but || '', explication: s.explication || '', pourquoi: s.pourquoi || '', aSavoir: s.a_savoir || [], validation: s.validation || '',
    faire: (s.faire || []).map(t => ({ t, done: false })),
    releves: (s.releves || []).map(champ => ({ champ, valeur: '' })),
    commandes: s.commandes || [], done: false, hint: 0, showCmd: false,
  }));
  at.cur = 0;
}
