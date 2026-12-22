// Engineering drawings: press one to open it, then scroll, pinch or click to zoom in and drag to move around.
import { calm } from './motion.js';
const $ = (r, s) => r.querySelector(s), $$ = (r, s) => [...r.querySelectorAll(s)], MAX = 9;
const morph = fn => document.startViewTransition && !calm ? document.startViewTransition(fn) : (fn(), null);
let k = 1, x = 0, y = 0, from, busy, drag, pinch; const fingers = new Map(), dlg = () => $(document, '#plan'), desk = () => $(dlg(), '.desk'), pic = () => $(desk(), 'img');

const place = (smooth = false) => {
  const d = desk(), im = pic(), W = im.offsetWidth * k, H = im.offsetHeight * k, keep = (v, size, room) => size <= room ? 0 : Math.max((room - size) / 2, Math.min((size - room) / 2, v)); x = keep(x, W, d.clientWidth); y = keep(y, H, d.clientHeight);
  im.style.transition = smooth && !calm ? 'transform .34s cubic-bezier(.2,.8,.2,1)' : 'none'; im.style.transform = `translate(${x}px,${y}px) scale(${k})`; d.dataset.in = k > 1.01;
};
// Zoom so the point under the finger or mouse stays put.
const zoom = (to, cx, cy, smooth) => { const r = desk().getBoundingClientRect(), px = (cx ?? r.left + r.width / 2) - r.left - r.width / 2, py = (cy ?? r.top + r.height / 2) - r.top - r.height / 2; to = Math.max(1, Math.min(MAX, to)); x = px - (px - x) * to / k; y = py - (py - y) * to / k; k = to; place(smooth); };

const open = async a => {
  if (busy) return; busy = true; from = a; const d = dlg(), im = pic(), th = $(a, 'img'), full = new Image(); k = 1; x = y = 0; im.src = th.currentSrc || th.src; im.alt = th.alt; im.width = th.naturalWidth || 1200; im.height = im.width / (th.width / th.height || 1.414); im.style.transform = '';
  const link = $(d, '.tools a'); link.hidden = !a.dataset.pdf; if (a.dataset.pdf) link.href = a.dataset.pdf; await im.decode().catch(() => {});
  th.style.viewTransitionName = 'photo'; const t = morph(() => { th.style.viewTransitionName = ''; im.style.viewTransitionName = 'photo'; d.showModal(); place(); }); await t?.finished.catch(() => {}); im.style.viewTransitionName = ''; busy = false;
  full.src = a.href; full.decode().then(() => { if (d.open && from === a) im.src = a.href; }).catch(() => {});
};
const shut = async () => { const d = dlg(), im = pic(), th = from && $(from, 'img'); if (busy || !d.open) return; busy = true; k = 1; x = y = 0; place(); if (th) im.style.viewTransitionName = 'photo'; const t = morph(() => { im.style.viewTransitionName = ''; if (th) th.style.viewTransitionName = 'photo'; d.close(); }); await t?.finished.catch(() => {}); if (th) th.style.viewTransitionName = ''; busy = false; from?.focus({ preventScroll: true }); };

const gap = () => { const [a, b] = [...fingers.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
const wire = d => {
  const s = $(d, '.desk');
  s.addEventListener('wheel', e => { e.preventDefault(); zoom(k * Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0018)), e.clientX, e.clientY); }, { passive: false });
  s.addEventListener('pointerdown', e => { s.setPointerCapture(e.pointerId); fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (fingers.size === 2) { pinch = { ...gap(), k }; drag = null; } else drag = { x: e.clientX, y: e.clientY, moved: false }; });
  s.addEventListener('pointermove', e => {
    if (!fingers.has(e.pointerId)) return; const was = fingers.get(e.pointerId); fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size === 2 && pinch) { const g = gap(); x += g.x - pinch.x; y += g.y - pinch.y; zoom(pinch.k * g.d / pinch.d, g.x, g.y); pinch.x = g.x; pinch.y = g.y; } else if (drag) { if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 6) drag.moved = true; if (drag.moved && k > 1) { x += e.clientX - was.x; y += e.clientY - was.y; place(); } }
  });
  const up = e => { fingers.delete(e.pointerId); if (e.type === 'pointerup' && drag && !drag.moved && !pinch) { const r = pic().getBoundingClientRect(), on = e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom; if (!on) shut(); else zoom(k > 1.05 ? 1 : 3.2, e.clientX, e.clientY, true); } if (!fingers.size) drag = pinch = null; };
  s.addEventListener('pointerup', up); s.addEventListener('pointercancel', up); addEventListener('resize', () => d.open && place());
  d.addEventListener('cancel', e => { e.preventDefault(); shut(); }); d.addEventListener('click', e => { const z = e.target.closest('[data-z]'); if (e.target.closest('[data-close]')) shut(); else if (z) zoom(+z.dataset.z ? k * (z.dataset.z > 0 ? 1.7 : 1 / 1.7) : 1, null, null, true); });
  d.addEventListener('keydown', e => { const m = { ArrowLeft: [90, 0], ArrowRight: [-90, 0], ArrowUp: [0, 90], ArrowDown: [0, -90] }[e.key]; if (m) { x += m[0]; y += m[1]; place(true); } else if (e.key === '+' || e.key === '=') zoom(k * 1.7, null, null, true); else if (e.key === '-') zoom(k / 1.7, null, null, true); else if (e.key === '0') zoom(1, null, null, true); else return; e.preventDefault(); });
};
document.addEventListener('click', e => { const a = e.target.closest?.('a[data-sheet]'); if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); open(a); });

// Two or more drawings share one spot, with a switch above them.
export const initSheets = (r = document) => {
  const d = $(r, '#plan'); if (d && !d.dataset.ui) { d.dataset.ui = 1; wire(d); }
  $$(r, '.sheets').forEach(g => { const bs = $$(g, '.seg button'), ps = $$(g, '.sheet'); if (g.dataset.ui) return; g.dataset.ui = 1; bs.forEach((b, i) => b.onclick = () => { if (!ps[i].hidden) return; bs.forEach((o, j) => o.setAttribute('aria-pressed', i === j)); ps.forEach((s, j) => { s.hidden = i !== j; }); if (!calm) ps[i].animate([{ opacity: 0, filter: 'blur(8px)' }, { opacity: 1, filter: 'none' }], { duration: 300, easing: 'ease-out' }); }); });
};
