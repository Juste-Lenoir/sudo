// Aides de l'écran d'atelier : solution d'étape, récapitulatif, fiche complète, carte de révision.
// Tout est calculé à partir des données de l'atelier, sans IA.
import { esc, toast } from './ui.js';
import { md } from './md.js';
import { addCards } from './srs.js';
import { domain } from './domains.js';

// Explication complète d'une étape terminée (notion, actions, commandes, validation).
export function solutionHTML(s) {
  const cmds = (s.commandes || []).map(c => `<li><code>${esc(c.cmd)}</code>${c.role ? ` <span class="muted">· ${esc(c.role)}</span>` : ''}${c.explication ? `<div>${esc(c.explication)}</div>` : ''}</li>`).join('');
  const body = [
    s.explication ? `<p style="margin:6px 0 0"><strong>C'est quoi ?</strong> ${esc(s.explication)}</p>` : '',
    s.but ? `<p style="margin:6px 0 0"><strong>Le but :</strong> ${esc(s.but)}</p>` : '',
    s.pourquoi ? `<p style="margin:6px 0 0"><strong>Pourquoi ?</strong> ${esc(s.pourquoi)}</p>` : '',
    (s.faire || []).length ? `<p style="margin:6px 0 0"><strong>À faire</strong></p><ul style="margin:4px 0 0;padding-left:18px">${s.faire.map(f => `<li>${esc(f.t)}</li>`).join('')}</ul>` : '',
    cmds ? `<p style="margin:6px 0 0"><strong>Commandes</strong></p><ul style="margin:4px 0 0;padding-left:18px">${cmds}</ul>` : '',
    s.validation ? `<p style="margin:6px 0 0"><strong>Pour valider :</strong> ${esc(s.validation)}</p>` : '',
  ].join('');
  if (!body) return '';
  return `<details class="small" style="margin-top:8px"><summary style="cursor:pointer;font-weight:600">Voir l'explication complète</summary>${body}</details>`;
}

const dur = ms => {
  const m = Math.max(1, Math.round(ms / 60000));
  if (m < 60) return m + ' min';
  const h = Math.floor(m / 60);
  return h < 48 ? `${h} h ${m % 60 ? String(m % 60).padStart(2, '0') : ''}`.trim() : Math.round(h / 24) + ' jours';
};

// Récapitulatif affiché quand toutes les étapes sont faites.
export function recapHTML(at) {
  const steps = at.steps || [];
  if (!steps.length || steps.some(s => !s.done)) return '';
  const last = Math.max(...steps.map(s => s.doneAt || 0), 0);
  const rel = steps.flatMap(s => (s.releves || []).filter(r => r.valeur).map(r => `${esc(r.champ)} : <span class="mono">${esc(r.valeur)}</span>`));
  const notions = (at.claire?.lexique || []).length;
  const aides = steps.filter(s => (s.hint || 0) >= 2 || s.showCmd).length;
  return `<div class="card stack"><strong>Récapitulatif</strong>
    <div class="small">${steps.length} étapes terminées${last ? ` · ${dur(last - (at.createdAt || last))} depuis le début de l'atelier` : ''}</div>
    <div class="small muted">${aides ? `${aides} étape${aides > 1 ? 's' : ''} faite${aides > 1 ? 's' : ''} avec beaucoup d'aide (ajoutée${aides > 1 ? 's' : ''} aux flashcards à revoir).` : 'Aucune étape n\'a demandé toute l\'aide : bien joué.'}</div>
    ${notions ? `<div class="small muted">${notions} notion${notions > 1 ? 's' : ''} du lexique vue${notions > 1 ? 's' : ''}.</div>` : ''}
    ${rel.length ? `<div class="small"><strong>Tes relevés</strong><ul style="margin:4px 0 0;padding-left:18px">${rel.map(r => `<li>${r}</li>`).join('')}</ul></div>` : ''}
  </div>`;
}

// Carte de révision pour une étape où l'aide a beaucoup servi.
export async function addStepCard(at, s) {
  const cmds = (s.commandes || []).map(c => `- \`${c.cmd}\`${c.role ? ' : ' + c.role : ''}`).join('\n');
  const back = [s.explication, s.but && 'But : ' + s.but, cmds && 'Commandes :\n' + cmds].filter(Boolean).join('\n\n');
  if (!back) return 0;
  const n = await addCards([{ front: `${at.title} · ${s.titre} : comment faire ?`, back, domain: at.domain, source: at.id, tags: ['atelier'] }]);
  if (n) toast('Carte ajoutée à tes flashcards');
  return n;
}

// Fiche complète pour refaire l'atelier (Markdown).
export function ficheMd(at) {
  const a = at.analysis || {};
  const steps = at.steps || [];
  const L = [];
  L.push(`# Fiche · ${at.title}`, '', `_${domain(at.domain).name}${at.env ? ' · ' + at.env : ''} · ${new Date().toLocaleDateString('fr-FR')}_`, '');
  const but = at.claire?.but || a.reformulation;
  if (but) L.push('## Objectif', '', but, '');
  if (at.propre) L.push('## Consigne', '', at.propre.replace(/^(#{1,3}) /gm, '#$1 '), '');
  if (at.claire?.histoire) L.push('## En clair', '', at.claire.histoire, '');
  if ((a.prerequis || []).length) L.push('## Matériel et prérequis', '', ...a.prerequis.map(p => `- ${p}`), '');
  if ((at.claire?.lexique || []).length) L.push('## Lexique', '', ...at.claire.lexique.map(l => `- **${l.terme}**${l.anglais ? ` (${l.anglais})` : ''} : ${l.definition}`), '');
  L.push('## Procédure', '');
  steps.forEach((s, i) => {
    L.push(`### ${i + 1}. ${s.titre}${s.groupe ? ' · ' + s.groupe : ''}`, '');
    if (s.explication) L.push(`**C'est quoi ?** ${s.explication}`, '');
    if (s.but) L.push(`**But :** ${s.but}`, '');
    if (s.pourquoi) L.push(`**Pourquoi ?** ${s.pourquoi}`, '');
    if ((s.faire || []).length) L.push(...s.faire.map(f => `- ${f.t}`), '');
    if ((s.aSavoir || []).length) L.push('**À savoir :**', ...s.aSavoir.map(x => `- ${x}`), '');
    if ((s.commandes || []).length) L.push(...s.commandes.flatMap(c => ['```', c.cmd, '```', c.role ? `_${c.role}_` : '', c.explication || '', c.detail ? `**Commande expliquée en détail**\n\n${c.detail.replace(/^#{1,4} /gm, '#### ')}` : '']).filter((x, j, arr) => !(x === '' && arr[j - 1] === '')), '');
    if ((s.releves || []).length) L.push(`**À relever :** ${s.releves.map(r => r.champ).join(', ')}`, '');
    if (s.validation) L.push(`**Pour valider :** ${s.validation}`, '');
  });
  const cmds = steps.flatMap(s => s.commandes || []);
  if (cmds.length) L.push('## Toutes les commandes', '', '| Commande | Rôle | Système |', '| --- | --- | --- |', ...cmds.map(c => `| \`${String(c.cmd).replace(/\|/g, '\\|')}\` | ${c.role || ''} | ${c.os || ''} |`), '');
  if ((a.pieges || []).length) L.push('## Pièges fréquents', '', ...a.pieges.map(p => `- ${p}`), '');
  if ((a.securite || []).length) L.push('## Précautions', '', ...a.securite.map(p => `- ${p}`), '');
  if (at.ficheExtra) L.push('## Compléments', '', at.ficheExtra, '');
  const rel = steps.flatMap(s => (s.releves || []).filter(r => r.valeur).map(r => `| ${s.groupe || s.titre} | ${r.champ} | ${r.valeur} |`));
  if (rel.length) L.push('## Mes relevés', '', '| Étape | Champ | Valeur |', '| --- | --- | --- |', ...rel, '');
  const cl = (at.clarifs || []).filter(c => c.reponse);
  if (cl.length) L.push('## Points clarifiés', '', ...cl.map(c => `- ${c.point} → ${c.reponse}`), '');
  return L.join('\n');
}

export function printMd(title, src) {
  const w = window.open('', '_blank');
  if (!w) { toast('Autorise les fenêtres pour imprimer'); return; }
  w.document.write(`<!doctype html><meta charset="utf-8"><title>${esc(title)}</title><style>body{font:14px/1.5 -apple-system,system-ui,sans-serif;max-width:760px;margin:30px auto;padding:0 20px;color:#111}h1{font-size:24px}h2{margin-top:26px;border-bottom:1px solid #ddd;padding-bottom:4px}pre,code{font-family:ui-monospace,Menlo,monospace;background:#f3f3f3;border-radius:4px}pre{padding:10px;white-space:pre-wrap}.code-head{display:none}.illisible{color:#c00;font-weight:700}.corrige{color:#8a6d00}.warn{color:#8a4b00;font-weight:600}table{border-collapse:collapse}td,th{border:1px solid #ccc;padding:4px 8px}img{max-width:100%}</style>${md(src)}`);
  w.document.close();
  setTimeout(() => w.print(), 300);
}
