// Aujourd'hui : reprendre l'atelier en cours, vérifications à faire, accès rapides.
import { dbAll, getProfile, getStreak } from '../store.js';
import { getAI, readyProviders } from '../ai.js';
import { esc, icon, domainTag, paintIcons } from '../ui.js';
import { DOMAINS } from '../domains.js';
import { statusOf } from './verif.js';
import { summary, ringsSVG, RINGS, RING_COLORS } from '../progress.js';
import { context, planFor, getDone, dstr, daysBetween } from '../plan.js';
import { partageSheet, scanSheet } from '../partage.js';

export async function homeView(v) {
  const [prof, ats, s, st, fiches, repairs] = await Promise.all([getProfile(), dbAll('ateliers'), getAI(), getStreak(), dbAll('carnet'), dbAll('repairs')]);
  const openRepairs = repairs.filter(r => !['repare', 'pas_repare'].includes(r.resultat)).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const ready = readyProviders(s);
  const [sum, ctx] = await Promise.all([summary(), context()]);
  const day = dstr(Date.now());
  const plan = planFor(day, ctx);
  const doneT = new Set(await getDone(day));
  const todo = plan.tasks.filter(t => !doneT.has(t.id));
  const nextExam = ctx.exams.find(e => e.date >= day);
  ats.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const actifs = ats.filter(a => !a.archived);
  const inProgress = actifs.filter(a => (a.steps || []).some(x => !x.done));
  const toCheck = actifs.filter(a => { const x = statusOf(a); return x.label === 'À vérifier' || x.label === 'À retravailler' || x.label === 'Moyenne atteinte'; });
  const cur = inProgress[0];
  const h = new Date().getHours();
  const hello = h < 18 ? 'Bonjour' : 'Bonsoir';
  const partage = `<div class="row"><button class="btn grow" data-scanner>${icon('camera')}Rejoindre un atelier</button><button class="btn grow" data-partager>${icon('share')}Partager sudo</button></div>`;
  const brancher = () => {
    v.querySelector('[data-scanner]').onclick = scanSheet;
    v.querySelector('[data-partager]').onclick = partageSheet;
    paintIcons(v);
  };
  // Débutant (rien encore) : seulement l'essentiel.
  if (!ats.length && !repairs.length && !fiches.length && !location.hash.includes('tout')) {
    v.innerHTML = `<div class="stack" style="max-width:520px;margin:0 auto">
      <h1 style="margin:0">${hello}${prof.prenom ? ' ' + esc(prof.prenom) : ''}</h1>
      ${!ready.length ? `<div class="card stack" style="border:1px solid var(--brand)"><p style="margin:0">Il te manque une clé d'IA gratuite (2 minutes).</p><a class="btn primary" href="#/bienvenue">${icon('key')}Suivre le guide</a></div>` : ''}
      <a class="btn primary big block" href="#/atelier/nouveau">${icon('plus')}Nouvel atelier</a>
      <p class="small muted" style="margin:0;text-align:center">Prends la consigne du formateur en photo, dicte-la ou tape-la.</p>
      ${partage}
      <a class="btn ghost block" href="#/photo">${icon('camera')}Analyser une photo</a>
      <button class="link" data-tout>Voir tout l'accueil</button>
    </div>`;
    v.querySelector('[data-tout]').onclick = () => { history.replaceState(null, '', '#/?tout'); window.dispatchEvent(new HashChangeEvent('hashchange')); };
    brancher();
    return;
  }
  v.innerHTML = `
    <div class="small muted" style="text-transform:uppercase;letter-spacing:.4px">${new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</div>
    <div class="row" style="margin-bottom:18px"><h1 style="margin:0">${hello}${prof.prenom ? ' ' + esc(prof.prenom) : ''}</h1><span class="grow"></span>
      ${st.streak ? `<span class="tag ok" title="Jours d'activité d'affilée">${st.streak} jour${st.streak > 1 ? 's' : ''} d'affilée</span>` : ''}</div>
    <div class="home-grid"><div class="stack">
      ${!ready.length ? `<div class="card stack" style="border:1px solid var(--brand)">
        <h2 style="margin:0">Connecte une IA gratuite</h2>
        <p class="muted" style="margin:0">Il faut une clé Gemini (gratuite, 2 minutes) pour que sudo lise tes consignes et tes photos.</p>
        <a class="btn primary" href="#/bienvenue">${icon('key')}Suivre le guide</a></div>` : ''}
      ${cur ? (() => {
        const done = cur.steps.filter(x => x.done).length;
        const next = cur.steps.find(x => !x.done);
        return `<div class="card stack">
          <div class="label" style="margin:0">Reprendre</div>
          <div class="row"><strong style="font-size:18px">${esc(cur.title)}</strong>${domainTag(cur.domain)}</div>
          <div class="progress" style="grid-template-columns:repeat(${cur.steps.length},1fr)">${cur.steps.map(x => `<span class="${x.done ? 'd' : x === next ? 'c' : ''}"></span>`).join('')}</div>
          <div class="small muted">Étape ${done + 1} sur ${cur.steps.length} : ${esc(next?.titre || '')}</div>
          <div class="row"><a class="btn primary" href="#/atelier/${cur.id}">Continuer</a><a class="btn ghost" href="#/atelier/${cur.id}?vue=focus" data-focus="${cur.id}">${icon('focus')}Mode Focus</a></div>
        </div>`;
      })() : ''}
      <div class="card stack">
        <div class="row" style="flex-wrap:nowrap;gap:16px"><a href="#/progression" aria-label="Progression">${ringsSVG(sum.daily, sum.goals, 76)}</a>
          <div class="grow" style="min-width:0"><div class="label" style="margin:0 0 4px">À réviser aujourd'hui</div>
            <div class="small muted">${RINGS.map((r, i) => `<span style="white-space:nowrap;margin-right:10px"><span class="dotc" style="--c:${RING_COLORS[i]}"></span> ${r.label} <b class="mono" style="color:var(--text)">${sum.daily[r.id] || 0}/${sum.goals[r.id]}</b></span>`).join('')}</div>
            ${nextExam ? `<div class="small" style="margin-top:4px">${esc(nextExam.name)} dans <b class="mono">${daysBetween(day, nextExam.date)}</b> j</div>` : ''}</div></div>
        ${todo.length ? `<div class="list" style="background:var(--raised)">${todo.slice(0, 4).map(t => `<a class="item" href="${t.href}"><span class="grow" style="min-width:0"><span class="small muted">${esc(t.kind)}</span><span class="t" style="display:block">${esc(t.title)}</span></span><span class="small muted mono">${t.mins} min</span></a>`).join('')}</div>`
          : `<p class="small muted" style="margin:0">${plan.tasks.length ? 'Révisions du jour terminées.' : 'Rien de prévu : fais un quiz ou ajoute une date d’examen.'}</p>`}
        <div class="row"><a class="btn sm" href="#/planning">Planning</a><a class="btn sm ghost" href="#/reviser">Tout réviser</a>${fiches.length ? `<a class="btn sm ghost" href="#/carnet">Carnet (${fiches.length})</a>` : ''}</div>
      </div>
      ${(() => {
        const rows = DOMAINS.map(d => { const L = ats.filter(a => a.domain === d.id && (a.steps || []).length); const t = L.reduce((n, a) => n + a.steps.length, 0); const f = L.reduce((n, a) => n + a.steps.filter(x => x.done).length, 0); return { d, n: L.length, t, f }; }).filter(r => r.n);
        return rows.length ? `<div><div class="label">Parcours par thème</div><a class="card stack" href="#/ateliers" style="color:var(--text);gap:10px">${rows.map(r => `<div><div class="row small" style="flex-wrap:nowrap"><span class="dotc" style="--c:${r.d.color}"></span><span class="grow">${esc(r.d.name)} <span class="muted">· ${r.n} atelier${r.n > 1 ? 's' : ''}</span></span><span class="mono muted">${r.f}/${r.t}</span></div><div style="height:6px;border-radius:3px;background:var(--raised);margin-top:4px;overflow:hidden"><div style="height:100%;width:${Math.round(r.f / r.t * 100)}%;background:${r.d.color}"></div></div></div>`).join('')}</a></div>` : '';
      })()}
      ${toCheck.length ? `<div><div class="label">Vérifications</div><div class="list">${toCheck.slice(0, 6).map(a => { const x = statusOf(a); return `<a class="item" href="#/verif/${a.id}"><span class="grow"><span class="t">${esc(a.title)}</span></span><span class="tag ${x.cls}">${x.label}${a.best != null ? ' · ' + a.best + '/20' : ''}</span></a>`; }).join('')}</div></div>` : ''}
    </div><div class="stack">
      ${partage}
      <div class="quick">
        <a class="card row" style="flex-wrap:nowrap;color:var(--text)" href="#/atelier/nouveau">${icon('plus')}<div class="grow"><strong>Nouvel atelier</strong><div class="small muted">Consigne en photo, dictée ou texte</div></div></a>
        <a class="card row" style="flex-wrap:nowrap;color:var(--text)" href="#/photo">${icon('camera')}<div class="grow"><strong>Analyser une photo</strong><div class="small muted">Composant, câble, port, écran</div></div></a>
        <a class="card row" style="flex-wrap:nowrap;color:var(--text)" href="#/assistant">${icon('chat')}<div class="grow"><strong>Assistant</strong><div class="small muted">Question, panne simulée, oral blanc</div></div></a>
        <a class="card row" style="flex-wrap:nowrap;color:var(--text)" href="#/assistant?mode=compare">${icon('columns')}<div class="grow"><strong>Côte à côte</strong><div class="small muted">Comparer les réponses de 2 ou 3 IA</div></div></a>
        <a class="card row" style="flex-wrap:nowrap;color:var(--text)" href="#/reparer/nouveau">${icon('wrench')}<div class="grow"><strong>Réparer un appareil</strong><div class="small muted">Sécurité, diagnostic, résumé</div></div></a>
      </div>
      ${actifs.length ? `<div><div class="label">Derniers ateliers</div><div class="list">${actifs.slice(0, 4).map(a => `<a class="item" href="#/atelier/${a.id}"><span class="grow" style="min-width:0"><span class="t">${esc(a.title)}</span></span>${domainTag(a.domain)}</a>`).join('')}</div></div>` : ''}
      ${openRepairs.length ? `<div><div class="label">Réparations en cours</div><div class="list">${openRepairs.slice(0, 3).map(r => `<a class="item" href="#/reparation/${r.id}"><span class="grow t">${esc([r.marque, r.modele].filter(Boolean).join(' ') || 'Appareil')}</span><span class="small muted">${esc(r.proprio || '')}</span></a>`).join('')}</div></div>` : ''}
    </div></div>`;
  v.querySelector('[data-focus]')?.addEventListener('click', async e => {
    e.preventDefault();
    const { get, put } = await import('../store.js');
    const at = await get('ateliers', e.currentTarget.dataset.focus);
    at.view = 'focus';
    await put('ateliers', at);
    location.hash = '#/atelier/' + at.id;
  });
  brancher();
}
