// « Mon programme » : le référentiel de l'année, avec ce qui est acquis, travaillé en atelier, ou à faire.
import { PROGRAMME, SAVOIR_FAIRE, etatProgramme, getAcquis, setAcquis, sf } from '../programme.js';
import { dbAll, put } from '../store.js';
import { askJSON } from '../ai.js';
import { base, rattacher } from '../prompts.js';
import { getProfile } from '../store.js';
import { $, esc, icon, paintIcons, toast } from '../ui.js';

const FILTRES = [['tout', 'Tout'], ['afaire', 'À faire'], ['encours', 'Travaillé'], ['acquis', 'Acquis']];
let filtre = 'tout';

export async function programmeView(v) {
  const [etat, ateliers] = await Promise.all([etatProgramme(), dbAll('ateliers')]);
  const sansLien = ateliers.filter(a => (a.steps || []).length && !Array.isArray(a.programme));
  const statut = id => (etat[id].acquis ? 'acquis' : etat[id].ateliers.length ? 'encours' : 'afaire');
  const total = SAVOIR_FAIRE.length;
  const nAcquis = SAVOIR_FAIRE.filter(x => etat[x.id].acquis).length;
  const nTravail = SAVOIR_FAIRE.filter(x => !etat[x.id].acquis && etat[x.id].ateliers.length).length;
  const pct = n => Math.round((n / Math.max(1, total)) * 100);

  const ligne = ([id, t, projet]) => {
    const e = etat[id], st = statut(id);
    if (filtre !== 'tout' && filtre !== st) return '';
    const pastille = e.acquis ? '<span class="tag ok">acquis</span>' : e.termine ? '<span class="tag" style="color:var(--brand)">atelier terminé</span>' : e.ateliers.length ? '<span class="tag" style="color:var(--hint)">en cours</span>' : '';
    return `<div class="prog-sf" style="padding:10px 0;border-top:1px solid var(--line)">
      <label class="check" style="padding:0;align-items:flex-start"><input type="checkbox" data-acquis="${id}" ${e.acquis ? 'checked' : ''} aria-label="Acquis">
        <span class="grow"><span>${esc(t)}</span>${projet ? ' <span class="tag">projet</span>' : ''} ${pastille}
        ${e.ateliers.length ? `<span class="small" style="display:block;margin-top:4px">${e.ateliers.map(a => `<a href="#/atelier/${esc(a.id)}">${esc(a.title)}</a>${a.fini ? ' ✓' : ''}`).join(' · ')}</span>` : ''}
        ${e.termine && !e.acquis ? '<span class="small muted" style="display:block;margin-top:4px">Atelier terminé : coche quand tu sais le refaire seul.</span>' : ''}</span>
      </label></div>`;
  };

  const compet = (c, a) => {
    const rows = c.faire.map(ligne).join('');
    if (!rows) return '';
    const ok = c.faire.filter(f => etat[f[0]].acquis).length;
    return `<div style="margin-top:14px"><div class="row" style="flex-wrap:wrap;gap:8px"><strong class="grow">${esc(c.titre)}</strong><span class="small muted mono">${ok}/${c.faire.length}</span></div>
      ${rows}
      <details class="small" style="margin-top:8px"><summary style="cursor:pointer;color:var(--muted)">Savoirs à maîtriser (${c.savoirs.length})</summary><ul style="margin:6px 0 0;padding-left:18px">${c.savoirs.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
        <div class="row" style="margin-top:8px;flex-wrap:wrap"><a class="btn sm" href="#/quiz?d=${a.domaine}&sujet=${encodeURIComponent(c.titre + ' : ' + c.savoirs.slice(0, 4).join(', ')).slice(0, 300)}">${icon('play')}Quiz sur cette compétence</a><button class="btn sm ghost" data-expl="${a.id}:${c.id}">${icon('chat')}Me l'expliquer</button></div></details></div>`;
  };

  v.innerHTML = `
    <div class="row" style="margin-bottom:14px"><a class="icon-btn" href="#/reviser" aria-label="Retour">${icon('back')}</a><h1 style="margin:0">Mon programme</h1></div>
    <div class="stack" style="max-width:900px">
      <div class="card stack">
        <div class="row" style="flex-wrap:wrap"><div class="grow"><div class="score" style="font-size:34px">${nAcquis}<span class="muted" style="font-size:18px">/${total}</span></div><div class="small muted">savoir-faire acquis · ${nTravail} travaillé${nTravail > 1 ? 's' : ''} en atelier · ${total - nAcquis - nTravail} pas encore vu${total - nAcquis - nTravail > 1 ? 's' : ''}</div></div></div>
        <div class="meter"><i style="width:${pct(nAcquis)}%"></i></div>
        <p class="small muted" style="margin:0">Les ateliers se rattachent tout seuls au programme. Coche un savoir-faire quand tu sais le refaire seul : c'est toi qui décides qu'il est acquis.</p>
        ${sansLien.length ? `<div class="row" style="flex-wrap:wrap"><span class="small grow">${sansLien.length} atelier${sansLien.length > 1 ? 's' : ''} créé${sansLien.length > 1 ? 's' : ''} avant le programme.</span><button class="btn sm primary" data-rattacher>${icon('list')}Les rattacher au programme</button></div>` : ''}
      </div>
      <div class="seg" role="group" aria-label="Filtre">${FILTRES.map(([k, l]) => `<button data-f="${k}" class="${filtre === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div data-noi18n class="stack">${PROGRAMME.map(a => {
        const ids = a.competences.flatMap(c => c.faire.map(f => f[0]));
        const ok = ids.filter(id => etat[id].acquis).length;
        const body = a.competences.map(c => compet(c, a)).join('');
        if (!body) return '';
        return `<div class="card"><div class="row" style="flex-wrap:nowrap"><strong class="grow" style="font-size:17px">${esc(a.titre)}</strong><span class="small mono muted">${ok}/${ids.length}</span></div>
          <div class="meter ${ok / ids.length < 0.5 ? 'low' : ok / ids.length < 0.7 ? 'mid' : ''}" style="margin-top:8px"><i style="width:${Math.round((ok / ids.length) * 100)}%"></i></div>${body}</div>`;
      }).join('') || '<p class="muted">Rien dans ce filtre.</p>'}</div>
    </div>`;
  paintIcons(v);

  v.onclick = async e => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.f) { filtre = t.dataset.f; return programmeView(v); }
    if (t.dataset.expl) {
      const [aid, cid] = t.dataset.expl.split(':');
      const a = PROGRAMME.find(x => x.id === aid), c = a.competences.find(x => x.id === cid);
      sessionStorage.setItem('sudo-ask', `Explique-moi simplement la compétence « ${c.titre} » de mon programme (${a.titre}). Ce que je dois savoir faire : ${c.faire.map(f => f[1]).join(' ; ')}. Ce que je dois comprendre : ${c.savoirs.join(' ; ')}. Fais-moi un plan de révision court, avec les notions et les commandes essentielles.`);
      location.hash = '#/assistant';
    }
    if (t.dataset.rattacher !== undefined) {
      t.disabled = true;
      t.textContent = 'Je rattache tes ateliers…';
      try {
        const r = await askJSON({ system: base(await getProfile()), prompt: rattacher(sansLien), task: 'fast', onInfo: toast });
        let n = 0;
        for (const at of sansLien) {
          const hit = (r.ateliers || []).find(x => x?.id === at.id);
          at.programme = (hit?.programme || []).filter(id => sf(id)).slice(0, 6);
          if (at.programme.length) n++;
          await put('ateliers', at);
        }
        toast(`${n} atelier${n > 1 ? 's' : ''} rattaché${n > 1 ? 's' : ''} · corrige dans le menu de l'atelier si besoin`, 5000);
      } catch (err) { toast(err.message, 5000); }
      programmeView(v);
    }
  };
  v.onchange = async e => {
    const id = e.target.dataset.acquis;
    if (!id) return;
    const acquis = await getAcquis();
    if (e.target.checked) acquis[id] = Date.now(); else delete acquis[id];
    await setAcquis(acquis);
    const y = window.scrollY;
    await programmeView(v);
    window.scrollTo(0, y);
  };
}
