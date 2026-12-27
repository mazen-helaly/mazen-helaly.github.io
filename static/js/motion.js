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

// Two movements that work on a picture of the page. The top bar is never in the picture, because Safari can't frost a picture and the bar would flicker. So the bar stays real, and so do its buttons.
const h = document.documentElement, topBar = () => document.querySelector('.top'); let turns = 0;
const barEnd = () => { const t = topBar(); return !t || t.matches('.away:not(.held)') ? 0 : t.offsetHeight + 1; };
// Where the picture may show: below the bar, and not over the phone menu if that's open.
export const cut = () => {
  const y = barEnd(), t = topBar(), n = t?.classList.contains('open') && t.querySelector('nav'); let d = `M-99 ${y}H9999V9999H-99Z`;
  if (n) { const o = n.offsetParent.getBoundingClientRect(), l = o.left + n.offsetLeft, u = o.top + n.offsetTop, r = l + n.offsetWidth, b = u + n.offsetHeight, c = parseFloat(getComputedStyle(n).borderTopLeftRadius) || 1, k = c - Math.sqrt(Math.max(0, c * c - Math.max(0, c - (y - u)) ** 2)), a = `A${c} ${c} 0 0 1 `; d += `M${l + k} ${y}H${r - k}${a}${r} ${u + c}V${b - c}${a}${r - c} ${b}H${l + c}${a}${l} ${b - c}V${u + c}${a}${l + k} ${y}Z`; }
  h.style.setProperty('--cut', `path(evenodd,"${d}")`);
};
export const canMorph = () => !!document.startViewTransition && !calm;
// Change the page behind a picture of how it looked, then take the picture away. play() does the taking away, using draw() for every movement: those get cleared at the end, because one left behind would carry over to the next picture and hide it.
export const peel = async (change, play) => {
  if (!canMorph()) { change(); return; } const me = ++turns, bar = topBar(); if (!bar?.classList.contains('away')) bar?.classList.add('held'); cut(); h.style.setProperty('--lid', barEnd() + 'px'); h.style.setProperty('--was', getComputedStyle(document.body).backgroundColor); h.classList.remove('flipped'); h.classList.add('flip');
  const drawn = [], draw = (pseudoElement, frames, how) => { const a = h.animate(frames, { ...how, pseudoElement }); drawn.push(a); return a; };
  const t = document.startViewTransition(() => { change(); h.classList.add('flipped'); }); try { await t.ready; await play('::view-transition-image-pair(root)', '::view-transition-old(root)', draw); } catch { /* something else took over */ }
  t.skipTransition(); await t.finished.catch(() => {}); drawn.forEach(a => a.cancel()); if (me === turns) { h.classList.remove('flip', 'flipped'); bar?.classList.remove('held'); }
};
// A picture grows out of the small one you pressed, or shrinks back into it, while the dark behind it fades. If the small one is partly under the top bar, it slides out from under it. Its place on the page stays empty until it comes back.
export const lift = (was, now) => { if (was === now) return; const f = { duration: calm ? 1 : 300, easing: 'ease' }; if (was?.classList.contains('lifted')) { was.classList.remove('lifted'); was.animate({ opacity: [0, 1] }, f); } if (now && canMorph()) { now.classList.add('lifted'); now.animate({ opacity: [1, 0] }, f); } };
export const grow = async (d, small, big, on, ready = () => {}) => {
  if (!canMorph()) { if (on) d.showModal(); else d.close(); ready(); return; }
  const way = f => on ? f : f.reverse(), fade = () => { const f = way([{ opacity: 0 }, { opacity: 1 }]), k = { duration: 260, easing: 'ease', fill: 'both' }; return [d.animate(f, k), d.animate(f, { ...k, pseudoElement: '::backdrop' })]; }, ends = a => Promise.all(a.map(x => x.finished.catch(() => {}))); let f = [];
  if (!small) { if (on) { d.showModal(); ready(); } f = fade(); await ends(f); } else {
    const [a, b] = way([small, big]), r = small.getBoundingClientRect(), y = barEnd(), lid = r.top < y ? y : 0; let slip; h.classList.add('grow'); a.style.viewTransitionName = 'photo';
    const t = document.startViewTransition(() => { a.style.viewTransitionName = ''; b.style.viewTransitionName = 'photo'; if (on) { d.showModal(); ready(); } else { d.classList.add('going'); big.style.visibility = 'hidden'; } small.classList.toggle('lifted', on); f = fade(); });
    t.ready.then(() => { if (lid) slip = h.animate({ clipPath: way([`inset(${lid}px 0 0)`, 'inset(0px 0 0)']) }, { duration: 380, easing: 'cubic-bezier(.3,.9,.3,1)', fill: 'both', pseudoElement: '::view-transition' }); }).catch(() => {});
    await t.finished.catch(() => {}); slip?.cancel(); await ends(f); b.style.viewTransitionName = ''; h.classList.remove('grow');
  }
  if (!on) { d.close(); d.classList.remove('going'); big.style.visibility = ''; document.querySelectorAll('.lifted').forEach(x => x.classList.remove('lifted')); } f.forEach(x => x.cancel());
};
