// Partager sudo (lien + QR code), inviter dans un atelier, et scanner une invitation.
// Les bibliothèques QR sont dans vendor/ et chargées seulement quand on en a besoin.
import { $, esc, icon, toast, copy, sheet } from './ui.js';

const head = titre => `<div class="row" style="margin-bottom:8px"><strong class="grow" style="font-size:18px">${esc(titre)}</strong><button class="icon-btn" data-close aria-label="Fermer">${icon('x')}</button></div>`;
export const adresseApp = () => location.origin + location.pathname;

const charges = {};
function script(src) {
  return charges[src] ||= new Promise((ok, ko) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = ok;
    s.onerror = () => { delete charges[src]; s.remove(); ko(new Error('Fichier introuvable : ' + src)); };
    document.head.appendChild(s);
  });
}

export async function dessinerQR(el, texte) {
  try {
    await script('vendor/qrcode.js');
    const q = window.qrcode(0, 'M');
    q.addData(texte);
    q.make();
    el.innerHTML = q.createSvgTag({ cellSize: 4, margin: 12, scalable: true });
  } catch (e) { el.innerHTML = `<p class="small" style="color:#000">${esc(e.message)}</p>`; }
}

export async function envoyer(titre, text, url) {
  if (!navigator.share) return copy(url);
  try { await navigator.share({ title: titre, text, url }); } catch { /* annulé */ }
}

// ---------- Partager l'application (vide) ----------
export function partageSheet() {
  const url = adresseApp();
  const sh = sheet(`${head('Partager sudo')}
    <p class="small muted">Donne <strong>l'application seule</strong>, vide : ni tes ateliers, ni tes clés. Pour travailler ensemble, utilise « Inviter » depuis un atelier.</p>
    <div class="qr" data-qr></div>
    <p class="small muted mono" style="text-align:center;word-break:break-all">${esc(url)}</p>
    <div class="row"><button class="btn primary grow" data-send>${icon('share')}Envoyer le lien</button><button class="btn grow" data-cp>${icon('copy')}Copier</button></div>
    <div class="small" style="margin-top:14px"><strong>Pour l'installer</strong>
      <p style="margin:6px 0 0"><strong>iPhone</strong> : ouvrir le lien dans Safari → bouton Partager → « Sur l'écran d'accueil ».</p>
      <p style="margin:6px 0 0"><strong>Android</strong> : ouvrir dans Chrome → menu ⋮ → « Installer l'application ».</p></div>`);
  dessinerQR($('[data-qr]', sh.el), url);
  $('[data-send]', sh.el).onclick = () => envoyer('sudo', 'Essaie sudo, mon app pour les ateliers d\'informatique :', url);
  $('[data-cp]', sh.el).onclick = () => copy(url);
}

// ---------- Lire une invitation ----------
export function lireInvitation(texte) {
  try {
    const h = new URL(texte).hash;
    if (!h.startsWith('#/rejoindre')) return null;
    const p = new URLSearchParams(h.split('?')[1] || '');
    const c = (p.get('c') || '').toUpperCase(), s = p.get('s') || '';
    return /^[A-Z0-9]{6}$/.test(c) ? `#/rejoindre?c=${c}${s ? '&s=' + encodeURIComponent(s) : ''}` : null;
  } catch { return null; }
}

// ---------- Adresse d'Ollama par QR code (Mac → iPhone) ----------
export function lireAdresse(texte) {
  try {
    const u = new URL(texte.trim());
    if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.search || u.hash) return null;
    return u.origin + u.pathname.replace(/\/+$/, '').replace(/\/v1$/, '') + '/v1';
  } catch { return null; }
}
const locale = a => ['localhost', '127.0.0.1', '[::1]'].includes(new URL(a).hostname);

export function adresseQRSheet(depart, memoriser) {
  const sh = sheet(`${head("QR code pour l'iPhone")}
    <label class="field">Adresse Tailscale de ton Mac<input class="input mono" data-adr value="${esc(depart)}" placeholder="https://….ts.net" inputmode="url" autocapitalize="off" autocomplete="off" spellcheck="false"></label>
    <div class="qr" data-qr hidden></div>
    <p class="small muted" data-msg role="status"></p>`);
  const champ = $('[data-adr]', sh.el), qr = $('[data-qr]', sh.el), msg = $('[data-msg]', sh.el);
  const maj = () => {
    let t = champ.value.trim();
    if (t && !/^https?:\/\//i.test(t)) t = 'https://' + t;
    const a = t && lireAdresse(t);
    const bonne = a && !locale(a);
    qr.hidden = !bonne;
    msg.textContent = bonne ? "Sur l'iPhone : Réglages → Ollama → « Scanner le QR »." : "Colle l'adresse https://….ts.net de ton Mac (pas localhost).";
    if (bonne) { dessinerQR(qr, a); memoriser(a); }
  };
  champ.onchange = maj;
  maj();
}

export function scanAdresseSheet(appliquer) {
  scanSheet({
    titre: 'Scanner l\'adresse d\'Ollama',
    texte: 'Vise le QR code affiché par sudo sur ton Mac (Réglages → Ollama).',
    refus: 'Ce QR code ne contient pas une adresse d\'Ollama.',
    echec: 'La caméra ne s\'ouvre pas (autorisation refusée ?). Prends une photo du QR.',
    code: false,
    lire: lireAdresse,
    // L'adresse reçoit tes questions : on la montre avant de l'enregistrer.
    trouve: a => { if (confirm('Utiliser cette adresse pour Ollama ?\n' + a)) appliquer(a); },
  });
}

// ---------- Scanner (caméra dans l'app) ----------
const INVITATION = {
  titre: 'Rejoindre un atelier',
  texte: 'Vise le QR code d\'invitation affiché sur le téléphone ou l\'ordinateur de ton camarade.',
  refus: 'Ce QR code n\'est pas une invitation à un atelier.',
  echec: 'La caméra ne s\'ouvre pas (autorisation refusée ?). Prends une photo du QR, ou tape le code.',
  code: true,
  lire: lireInvitation,
  trouve: cible => { location.hash = cible; },
};

export function scanSheet(options = {}) {
  const o = { ...INVITATION, ...options };
  let flux = null, fini = false, timer = null;
  const stop = () => { fini = true; clearTimeout(timer); flux?.getTracks().forEach(t => t.stop()); flux = null; };
  const sh = sheet(`${head(o.titre)}
    <p class="small muted">${esc(o.texte)}</p>
    <div class="scan"><video playsinline muted autoplay></video></div>
    <p class="small" data-msg role="status"></p>
    <div class="row"><label class="btn">${icon('image')}Photo du QR<input type="file" accept="image/*" data-file hidden></label>${o.code ? '<a class="btn ghost" href="#/rejoindre" data-code>Taper le code</a>' : ''}</div>`, { onClose: stop });
  const video = $('video', sh.el), msg = $('[data-msg]', sh.el);
  const canvas = document.createElement('canvas');

  // Cherche un QR dans une image ou une trame vidéo ; true si le QR attendu est trouvé.
  const chercher = (source, w, h) => {
    const k = Math.min(1, 900 / Math.max(w, h));
    canvas.width = Math.round(w * k); canvas.height = Math.round(h * k);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    const d = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const r = window.jsQR(d.data, d.width, d.height);
    if (!r?.data) return false;
    const cible = o.lire(r.data);
    if (!cible) { msg.textContent = o.refus; return false; }
    stop(); sh.close();
    o.trouve(cible);
    return true;
  };
  const boucle = () => {
    if (fini) return;
    if (!sh.el.isConnected) return stop(); // page changée
    if (video.videoWidth) { if (chercher(video, video.videoWidth, video.videoHeight)) return; }
    timer = setTimeout(boucle, 200);
  };

  if (o.code) $('[data-code]', sh.el).onclick = () => { stop(); sh.close(); };
  $('[data-file]', sh.el).onchange = async e => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      await script('vendor/jsQR.js');
      const img = new Image();
      img.src = URL.createObjectURL(f);
      await img.decode();
      msg.textContent = '';
      if (!chercher(img, img.naturalWidth, img.naturalHeight) && !msg.textContent) msg.textContent = 'Aucun QR code lisible sur cette photo.';
      URL.revokeObjectURL(img.src);
    } catch (x) { toast(x.message); }
  };

  (async () => {
    try {
      await script('vendor/jsQR.js');
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      if (fini || !sh.el.isConnected) { s.getTracks().forEach(t => t.stop()); return; }
      flux = s;
      video.srcObject = s;
      await video.play();
      boucle();
    } catch {
      $('.scan', sh.el).hidden = true;
      msg.textContent = o.echec;
    }
  })();
}
