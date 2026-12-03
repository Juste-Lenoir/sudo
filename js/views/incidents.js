// Journal d'incidents : un problème rencontré, sa cause, sa solution. Ta base de dépannage.
import { getKV, setKV, get, uid } from '../store.js';
import { DOMAINS } from '../domains.js';
import { $, esc, icon, paintIcons, domainTag, fmtDate, params, sheet, toast } from '../ui.js';

const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export async function incidentsView(v) {
  let list = await getKV('incidents', []);
  let q = '';
  const save = () => setKV('incidents', list);

  function draw() {
    const live = list.filter(x => !x.deleted);
    const shown = live.filter(x => !q || fold([x.titre, x.cause, x.solution].join(' ')).includes(fold(q))).sort((a, b) => b.createdAt - a.createdAt);
    v.innerHTML = `<div class="row" style="margin-bottom:10px"><h1 style="margin:0">Incidents</h1><span class="grow"></span><button class="btn primary" data-new>${icon('plus')}Noter un incident</button></div>
      <p class="sub">Ce qui n'a pas marché, pourquoi, et comment tu l'as réglé : ta base de dépannage.</p>
      ${live.length ? `<input class="input" data-q placeholder="Chercher (erreur, commande, mot…)" value="${esc(q)}" style="max-width:420px;margin-bottom:12px">` : ''}
      ${shown.length ? `<div class="stack" style="max-width:760px">${shown.map(x => `<div class="card stack"><div class="row"><strong class="grow">${esc(x.titre)}</strong>${domainTag(x.domaine)}</div>
        ${x.cause ? `<div class="small"><strong>Cause :</strong> ${esc(x.cause)}</div>` : ''}
        ${x.solution ? `<div class="small"><strong>Solution :</strong> ${esc(x.solution)}</div>` : ''}
        <div class="row small muted"><span class="grow">${fmtDate(x.createdAt)}${x.atelier ? ' · ' + esc(x.atelier) : ''}</span><button class="link" data-edit="${x.id}">modifier</button><button class="link" data-del="${x.id}" style="color:var(--err)">supprimer</button></div></div>`).join('')}</div>`
        : `<div class="card empty"><p>${live.length ? 'Aucun résultat.' : 'Aucun incident pour l\'instant.'}</p>${live.length ? '' : '<p class="small">Quand quelque chose ne marche pas dans un atelier, note-le ici avec la solution trouvée.</p>'}</div>`}`;
    $('[data-new]', v).onclick = () => form();
    $('[data-q]', v)?.addEventListener('input', e => { q = e.target.value; const p = e.target.selectionStart; draw(); const i = $('[data-q]', v); i.focus(); i.setSelectionRange(p, p); });
    v.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => form(list.find(x => x.id === b.dataset.edit)));
    v.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { if (!confirm('Supprimer cet incident ?')) return; list = list.map(x => x.id === b.dataset.del ? { id: x.id, createdAt: x.createdAt, updatedAt: Date.now(), deleted: true } : x); await save(); draw(); });
    paintIcons(v);
  }

  function form(x = null, pre = {}) {
    const d = x || { titre: '', cause: '', solution: '', domaine: pre.domaine || 'autre', atelier: pre.atelier || '' };
    const sh = sheet(`<h2>${x ? 'Modifier' : 'Nouvel'} incident</h2><div class="stack">
      <label class="field">Ce qui s'est passé<input class="input" data-t value="${esc(d.titre)}" placeholder="Ex. : la VM n'a pas d'accès Internet"></label>
      <label class="field">Cause trouvée<textarea class="input" rows="2" data-c>${esc(d.cause)}</textarea></label>
      <label class="field">Solution<textarea class="input" rows="3" data-s>${esc(d.solution)}</textarea></label>
      <label class="field">Domaine<select class="input" data-d>${DOMAINS.map(o => `<option value="${o.id}" ${o.id === d.domaine ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select></label>
      <div class="row"><button class="btn ghost" data-close>Annuler</button><span class="grow"></span><button class="btn primary" data-ok>Enregistrer</button></div></div>`);
    $('[data-ok]', sh.el).onclick = async () => {
      const titre = $('[data-t]', sh.el).value.trim();
      if (!titre) { toast('Décris l\'incident en une phrase'); return; }
      const rec = Object.assign(x || { id: uid(), createdAt: Date.now(), atelier: d.atelier }, { titre, updatedAt: Date.now(), cause: $('[data-c]', sh.el).value.trim(), solution: $('[data-s]', sh.el).value.trim(), domaine: $('[data-d]', sh.el).value });
      if (!x) list.push(rec);
      await save(); sh.close(); draw();
    };
  }

  draw();
  const { atelier } = params();
  if (atelier) {
    const at = await get('ateliers', atelier);
    if (at) form(null, { domaine: at.domain, atelier: at.title });
  }
}
