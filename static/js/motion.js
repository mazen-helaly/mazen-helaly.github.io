// Small shared movements. Each one does nothing if the visitor has asked for less motion.
export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, mouse = matchMedia('(hover: hover) and (pointer: fine)').matches;
// A small tap under the thumb. Android does it when asked. iPhones only tick when a switch flips, so a hidden one gets flipped, on the versions that allow it.
let tick;
export const buzz = (ms = 8) => {
  try {
    if (navigator.vibrate) { navigator.vibrate(ms); return; }
    if (!matchMedia('(pointer: coarse)').matches) return;
    if (!tick) { tick = document.createElement('label'); tick.setAttribute('aria-hidden', 'true'); tick.style.display = 'none'; const i = document.createElement('input'); i.type = 'checkbox'; i.setAttribute('switch', ''); tick.append(i); document.head.append(tick); }
    tick.click();
  } catch { /* not a phone */ }
};

// Change some words: the old ones slide out behind a mask while the new ones slide in.
export const say = (el, text) => {
  if (el.dataset.say === text) return; const bare = s => (s || '').replace(/\d+/g, '#'); if (bare(el.dataset.say) === bare(text)) { el.dataset.say = text; const t = el.querySelector('.in') || el; t.textContent = text; return; } // only a number changed
  const first = el.dataset.say === undefined, was = el.dataset.say; el.dataset.say = text; if (first || calm || !el.offsetWidth) { el.textContent = text; return; }
  const a = document.createElement('span'), b = document.createElement('span'); a.className = 'out'; a.setAttribute('aria-hidden', 'true'); a.textContent = was; b.className = 'in'; b.textContent = text; el.classList.add('roll'); el.replaceChildren(b, a);
  clearTimeout(el.sayT); el.sayT = setTimeout(() => { el.classList.remove('roll'); el.textContent = el.dataset.say; }, 380);
};

// A single ring that spreads and fades: "that worked".
export const pulse = (el, colour = '#2a6b3c') => { buzz(); if (!calm) el.animate([{ boxShadow: `0 0 0 0 ${colour}66` }, { boxShadow: `0 0 0 16px ${colour}00` }], { duration: 620, easing: 'cubic-bezier(.2,.8,.2,1)' }); };

const S = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
export const ICON = { play: S('<path d="M8 5.5v13l11-6.5z"/>'), pause: S('<path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/>') };
