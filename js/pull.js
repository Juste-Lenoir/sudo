// Tirer vers le bas pour actualiser, dans l'app installée (iOS n'a pas ce geste).
const SEUIL = 70; // distance (px) à partir de laquelle relâcher actualise

// Zones où le geste ne doit rien faire : fenêtres, saisie, zones qui défilent, examen en cours.
function bloque(el) {
  if (document.querySelector('#view [data-end]')) return true; // examen blanc en cours
  if (el.closest('.sheet-bg, .overlay, .pal-list, input, textarea, select, [contenteditable], .chat-log, .term')) return true;
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    if (n.scrollHeight > n.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(n).overflowY)) return true;
  }
  return false;
}

// Va chercher les fichiers à jour (en ignorant le cache du navigateur), puis recharge la page.
async function actualiser() {
  if (!navigator.onLine) { location.reload(); return; }
  try {
    const urls = performance.getEntriesByType('resource').map(r => r.name).filter(u => u.startsWith(location.origin));
    const tout = Promise.allSettled([location.pathname, ...new Set(urls)].map(u => fetch(u, { cache: 'reload' })))
      .then(async () => (await navigator.serviceWorker?.getRegistration())?.update());
    await Promise.race([tout, new Promise(r => setTimeout(r, 6000))]);
  } catch { /* on recharge quand même */ }
  location.reload();
}

export function pullToRefresh() {
  const installee = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  if (!installee) return;
  document.documentElement.classList.add('installee');
  const rond = document.createElement('div');
  rond.className = 'pull';
  rond.setAttribute('role', 'status');
  rond.setAttribute('aria-label', 'Actualiser');
  rond.innerHTML = '<span></span>';
  document.body.appendChild(rond);

  let x0 = 0, y0 = null, d = 0, occupe = false;
  const poser = px => {
    rond.style.transform = `translate(-50%, ${px}px)`;
    rond.style.opacity = Math.min(1, px / SEUIL);
    rond.classList.toggle('pret', px >= SEUIL);
  };
  document.addEventListener('touchstart', e => {
    y0 = null; d = 0;
    if (occupe || e.touches.length !== 1 || window.scrollY > 0 || bloque(e.target)) return;
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY;
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (y0 == null) return;
    const dx = e.touches[0].clientX - x0, dy = e.touches[0].clientY - y0;
    if (e.touches.length !== 1 || window.scrollY > 0 || (!d && Math.abs(dx) > Math.abs(dy))) { y0 = null; d = 0; poser(0); return; }
    d = Math.max(0, Math.min(110, dy * 0.5));
    if (d && e.cancelable) e.preventDefault();
    poser(d);
  }, { passive: false });
  const fin = annule => {
    if (y0 == null) return;
    y0 = null;
    if (!annule && d >= SEUIL) { occupe = true; poser(SEUIL); rond.classList.add('tourne'); actualiser(); }
    else poser(0);
    d = 0;
  };
  document.addEventListener('touchend', () => fin(false));
  document.addEventListener('touchcancel', () => fin(true));
}
