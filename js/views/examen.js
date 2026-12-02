// Examen blanc : un atelier chronométré, sans indices ni solutions, noté à la fin.
import { get, put } from '../store.js';
import { $, $$, esc, icon, paintIcons, fmtDate } from '../ui.js';

const mmss = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

export async function examenView(v, id) {
  const at = await get('ateliers', id);
  if (!at || !(at.steps || []).length) { v.innerHTML = '<div class="empty">Atelier introuvable.</div>'; return; }
  const back = `<a class="icon-btn" href="#/atelier/${at.id}" aria-label="Retour à l'atelier">${icon('back')}</a>`;

  function intro() {
    const past = (at.exams || []).slice().reverse();
    v.innerHTML = `<div class="row" style="margin-bottom:6px">${back}<h1 style="margin:0">Examen blanc</h1></div>
      <p class="sub">${esc(at.title)} · ${at.steps.length} étapes</p>
      <div class="card stack" style="max-width:560px">
        <p style="margin:0">Comme le jour J : un chronomètre, pas d'indices, pas de commandes, pas d'explications. Tu coches les étapes que tu as réussies et tu notes tes relevés. Une note sur 20 est calculée à la fin.</p>
        <label class="field">Durée<select class="input" data-dur>${[20, 30, 45, 60, 90, 120].map(m => `<option value="${m}" ${m === 60 ? 'selected' : ''}>${m} minutes</option>`).join('')}</select></label>
        <button class="btn primary big" data-start>Commencer</button>
      </div>
      ${past.length ? `<div class="label" style="margin-top:18px">Tes essais</div><div class="list" style="max-width:560px">${past.map(x => `<div class="item"><span class="grow"><span class="t">${x.note}/20</span><span class="s" style="display:block">${fmtDate(x.date)} · ${x.done}/${x.total} étapes · ${Math.round(x.used / 60)} min sur ${x.limit}</span></span></div>`).join('')}</div>` : ''}`;
    $('[data-start]', v).onclick = () => run(+$('[data-dur]', v).value);
    paintIcons(v);
  }

  function run(minutes) {
    const limit = minutes * 60;
    const t0 = Date.now();
    let over = false;
    v.innerHTML = `<div class="row" style="position:sticky;top:0;background:var(--bg);padding:8px 0;z-index:5"><h1 style="margin:0;font-size:18px" class="grow">${esc(at.title)}</h1><span class="tag mono" data-clock style="font-size:16px">${mmss(limit)}</span></div>
      <div class="stack" style="max-width:640px;margin-top:10px">
        ${at.steps.map((s, i) => `<div class="card stack"><label class="check"><input type="checkbox" data-ok="${i}"><span><strong>${i + 1}. ${esc(s.titre)}</strong>${s.but ? `<span class="small muted" style="display:block">${esc(s.but)}</span>` : ''}</span></label>
          ${(s.releves || []).length ? `<div class="grid2">${s.releves.map(r => `<label class="field">${esc(r.champ)}<input class="input mono" autocomplete="off" spellcheck="false"></label>`).join('')}</div>` : ''}</div>`).join('')}
        <button class="btn primary big block" data-end>Terminer l'examen</button>
      </div>`;
    const clock = $('[data-clock]', v);
    const tick = setInterval(() => {
      if (!v.isConnected) { clearInterval(tick); return; }
      const left = limit - Math.round((Date.now() - t0) / 1000);
      clock.textContent = mmss(Math.max(0, left));
      clock.style.color = left < 300 ? 'var(--err)' : '';
      if (left <= 0 && !over) { over = true; finish(); }
    }, 1000);
    const finish = async () => {
      clearInterval(tick);
      const used = Math.min(limit, Math.round((Date.now() - t0) / 1000));
      const done = $$('[data-ok]', v).filter(c => c.checked).length;
      const total = at.steps.length;
      const note = Math.round((done / total) * 20);
      (at.exams ||= []).push({ date: Date.now(), limit: minutes, used, done, total, note });
      at.updatedAt = Date.now();
      await put('ateliers', at);
      v.innerHTML = `<div class="row" style="margin-bottom:6px">${back}<h1 style="margin:0">Résultat</h1></div>
        <div class="card stack" style="max-width:560px"><div style="font-size:40px;font-weight:700" class="mono">${note}/20</div>
        <div class="muted">${done} étapes réussies sur ${total} en ${Math.round(used / 60)} min (sur ${minutes}).${over ? ' Temps écoulé.' : ''}</div>
        <p class="small muted" style="margin:0">${note >= 14 ? 'Très bien : tu maîtrises cet atelier.' : note >= 10 ? 'Correct. Refais les étapes manquées avec la fiche de l\'atelier.' : 'Reprends l\'atelier avec la fiche complète puis réessaie.'}</p>
        <div class="row"><a class="btn primary" href="#/atelier/${at.id}">Retour à l'atelier</a><button class="btn ghost" data-again>Refaire un examen</button></div></div>`;
      $('[data-again]', v).onclick = intro;
    };
    $('[data-end]', v).onclick = () => { if (confirm('Terminer l\'examen maintenant ?')) { over = true; finish(); } };
  }

  intro();
}
