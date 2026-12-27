// The small touches that sit on top of the pages. The interactive figures are in figures.js.
import { calm, mouse, buzz, say, pulse, cut, peel, grow, lift } from './motion.js';
import { initSheets } from './sheet.js';
const $ = (r, s) => r.querySelector(s), $$ = (r, s) => [...r.querySelectorAll(s)];
const once = e => e.dataset.ui ? false : (e.dataset.ui = 1);

// A switch with several choices: the white pill slides to the one you pick.
const glide = seg => {
  const pill = document.createElement('span'); pill.className = 'pill'; seg.prepend(pill); seg.classList.add('glide');
  const put = quick => { const b = $(seg, '[aria-pressed=true]'); if (!b || !b.offsetWidth) return; if (quick) pill.style.transition = 'none'; Object.assign(pill.style, { width: b.offsetWidth + 'px', height: b.offsetHeight + 'px', transform: `translate(${b.offsetLeft}px,${b.offsetTop}px)` }); if (quick) { pill.offsetWidth; pill.style.transition = ''; } };
  new MutationObserver(() => put()).observe(seg, { attributes: true, subtree: true, attributeFilter: ['aria-pressed'] }); new ResizeObserver(() => put(true)).observe(seg); put(true); seg.addEventListener('click', e => e.target.closest('button') && buzz());
};

// Icons lean towards the pointer.
const magnet = a => {
  const i = $(a, 'i');
  a.addEventListener('pointermove', e => { const r = i.getBoundingClientRect(), lim = v => Math.max(-6, Math.min(6, v * .26)); i.style.transition = 'transform .08s,color .2s,background .2s,border-color .2s'; i.style.transform = `translate(${lim(e.clientX - r.left - r.width / 2)}px,${lim(e.clientY - r.top - r.height / 2)}px)`; });
  a.addEventListener('pointerleave', () => { i.style.transition = i.style.transform = ''; });
};

const copy = b => b.addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(b.dataset.copy); } catch { const t = document.createElement('textarea'); t.value = b.dataset.copy; t.style.cssText = 'position:fixed;opacity:0'; document.body.append(t); t.select(); const ok = document.execCommand('copy'); t.remove(); if (!ok) return; }
  b.dataset.done = 1; pulse(b); clearTimeout(b.t); b.t = setTimeout(() => delete b.dataset.done, 1700);
});

// The PDF button fills with the real download, then ticks. If anything goes wrong it's an ordinary link.
const pdf = a => {
  const t = $(a, '.say'), label = t.textContent; t.dataset.say = label;
  a.addEventListener('click', async e => {
    e.preventDefault(); if (a.dataset.busy || a.dataset.done) return; a.dataset.busy = 1; a.style.setProperty('--p', 0);
    try {
      const r = await fetch(a.href); if (!r.ok) throw r.status; const all = +r.headers.get('content-length'), rd = r.body.getReader(), bits = []; let got = 0;
      for (;;) { const { done, value } = await rd.read(); if (done) break; bits.push(value); got += value.length; if (all) a.style.setProperty('--p', Math.min(1, got / all)); }
      const l = document.createElement('a'), u = URL.createObjectURL(new Blob(bits, { type: 'application/pdf' })); l.href = u; l.download = a.href.split('/').pop(); l.click(); setTimeout(() => URL.revokeObjectURL(u), 5000);
      delete a.dataset.busy; a.dataset.done = 1; say(t, 'Downloaded'); pulse(a, '#8b1d2a'); setTimeout(() => { delete a.dataset.done; a.style.setProperty('--p', 0); say(t, label); }, 2400);
    } catch { delete a.dataset.busy; location.href = a.href; }
  });
};

// The contact form. It sends through Web3Forms once there's a key. Without one, or if sending fails, it opens the visitor's own email app instead.
const form = f => {
  const b = $(f, 'button'), t = $(b, '.say'), told = $(f, '.told'), label = t.textContent; t.dataset.say = label; const val = n => f.elements[n].value.trim(), tell = s => { told.textContent = s; };
  const good = i => i.name === 'website' || i.value.trim() && i.checkValidity(), boxes = $$(f, '[required]'); boxes.forEach(i => i.addEventListener('input', () => good(i) && i.classList.remove('bad')));
  const byMail = () => { location.href = `mailto:${f.dataset.to}?subject=${encodeURIComponent('From ' + val('name') + ', through your website')}&body=${encodeURIComponent(val('message') + '\n\n' + val('name') + '\n' + val('email'))}`; };
  f.addEventListener('submit', async e => {
    e.preventDefault(); if (f.dataset.busy || b.dataset.done) return; const wrong = boxes.filter(i => !good(i)); boxes.forEach(i => i.classList.toggle('bad', wrong.includes(i)));
    if (wrong.length) { tell(wrong[0].name === 'email' && val('email') ? 'That email address doesn\'t look right.' : 'Fill in the marked ' + (wrong.length > 1 ? 'boxes.' : 'box.')); wrong[0].focus(); return; }
    if (f.elements.website.value) return; if (!f.dataset.key) { byMail(); tell(`If nothing opened, write to ${f.dataset.to}.`); return; }
    f.dataset.busy = 1; tell(''); say(t, 'Sending');
    try {
      const r = await fetch('https://api.web3forms.com/submit', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ access_key: f.dataset.key, subject: 'Website message from ' + val('name'), name: val('name'), email: val('email'), message: val('message') }) }); if (!r.ok || !(await r.json()).success) throw r.status;
      delete f.dataset.busy; b.dataset.done = 1; say(t, 'Sent'); pulse(b); tell('It\'s in my inbox. I\'ll reply to the address you gave.'); f.reset(); setTimeout(() => { delete b.dataset.done; say(t, label); }, 5000);
    } catch { delete f.dataset.busy; say(t, label); tell('That didn\'t send, so your email app should open with the message in it.'); byMail(); }
  });
};

// Likes stay in the visitor's own browser. Nothing is counted or sent.
const liked = () => { try { return JSON.parse(localStorage.getItem('liked') || '[]'); } catch { return []; } };
const heart = b => {
  const id = b.dataset.id, show = on => b.setAttribute('aria-pressed', on); show(liked().includes(id));
  b.addEventListener('click', () => { const on = b.getAttribute('aria-pressed') !== 'true'; show(on); b.classList.toggle('beat', on); buzz(on ? [10, 60, 14] : 6); try { localStorage.setItem('liked', JSON.stringify(on ? [...liked(), id] : liked().filter(x => x !== id))); } catch { /* private window */ } });
};

// The gallery page: what to show, in what order and how it's laid out. The visitor's last choice is kept in their own browser.
const gallery = bar => {
  const box = $(document, '.photos'), sort = $(bar, 'select'), kinds = $$(bar, '[data-kind]'), lays = $$(bar, '.lay button'), figs = $$(box, 'figure'); let kept = {}; try { kept = JSON.parse(localStorage.getItem('gallery') || '{}'); } catch { /* private window */ }
  const now = { lay: kept.lay || bar.dataset.lay, sort: kept.sort || bar.dataset.sort, kind: '' }; if (!lays.some(b => b.dataset.lay === now.lay)) now.lay = 'columns'; if (![...sort.options].some(o => o.value === now.sort)) now.sort = 'new';
  const by = { new: (a, b) => b.dataset.new.localeCompare(a.dataset.new), old: (a, b) => a.dataset.new.localeCompare(b.dataset.new), added: (a, b) => b.dataset.added.localeCompare(a.dataset.added) || by.new(a, b), name: (a, b) => !a.dataset.name - !b.dataset.name || a.dataset.name.localeCompare(b.dataset.name) };
  const show = () => {
    box.classList.toggle('wall', now.lay === 'wall'); box.classList.toggle('list', now.lay === 'list'); sort.value = now.sort; box.append(...figs.sort(by[now.sort])); for (const f of figs) f.hidden = !!now.kind && f.dataset.kind !== now.kind;
    lays.forEach(b => b.setAttribute('aria-pressed', b.dataset.lay === now.lay)); kinds.forEach(b => b.setAttribute('aria-pressed', b.dataset.kind === now.kind));
  };
  const pick = (k, v) => { if (now[k] === v) return; now[k] = v; if (k !== 'kind') try { localStorage.setItem('gallery', JSON.stringify({ lay: now.lay, sort: now.sort })); } catch { /* private window */ } peel(show, (hold, old, draw) => draw(hold, { opacity: [1, 0] }, { duration: 220, fill: 'forwards' }).finished); };
  lays.forEach(b => b.addEventListener('click', () => pick('lay', b.dataset.lay))); kinds.forEach(b => b.addEventListener('click', () => pick('kind', b.dataset.kind))); sort.addEventListener('change', () => { buzz(); pick('sort', sort.value); }); show();
};

// The receipt. The top of it sticks out of the printer, and pressing the printer feeds out the rest, a line at a time.
const till = b => {
  const feed = b.previousElementSibling, paper = $(feed, '.receipt'), t = $(b, '.say'), label = t.textContent; t.dataset.say = label; let run;
  b.addEventListener('click', () => {
    if (run) return; const on = b.getAttribute('aria-expanded') !== 'true', from = feed.offsetHeight; b.setAttribute('aria-expanded', on); feed.classList.toggle('out', on); const to = feed.offsetHeight; if (calm) { say(t, on ? 'Put it away' : label); return; }
    b.dataset.busy = 1; say(t, on ? 'Printing' : 'Putting it away'); buzz(on ? Array.from({ length: 24 }, (_, i) => i % 2 ? 48 : 5) : 8); const lines = Math.round(Math.abs(to - from) / 19);
    run = feed.animate([{ height: from + 'px' }, { height: to + 'px' }], { duration: on ? lines * 46 : 520, easing: on ? `steps(${lines})` : 'cubic-bezier(.4,0,.2,1)' });
    run.finished.catch(() => {}).then(() => { run = null; delete b.dataset.busy; say(t, on ? 'Put it away' : label); if (!on && b.getBoundingClientRect().top < 0) b.scrollIntoView({ block: 'center', behavior: 'smooth' }); });
  });
};

// The poem set out like a note: Aa makes the words bigger, and the share button shares the page or copies its address.
const note = bar => {
  const poem = $(document, '.poem'), z = [1, 1.14, 1.3, .9]; let n = 0;
  $(bar, '[data-size]').addEventListener('click', () => { buzz(); n = (n + 1) % z.length; poem.style.setProperty('--z', z[n]); });
  $(bar, '[data-share]').addEventListener('click', async e => { buzz(); const b = e.currentTarget; try { if (navigator.share && !mouse) await navigator.share({ title: document.title, url: location.href }); else { await navigator.clipboard.writeText(location.href); b.setAttribute('aria-label', 'Link copied'); b.animate([{ transform: 'none' }, { transform: 'translateY(-5px)' }, { transform: 'none' }], 320); } } catch { /* closed without sharing */ } });
};

// Tapping any button over and over shouldn't zoom the page on a phone, even if the button moves or goes away. Scrolling and pinching still work.
const steady = () => { const h = document.documentElement; h.classList.add('tapping'); clearTimeout(steady.t); steady.t = setTimeout(() => h.classList.remove('tapping'), 1200); };
addEventListener('pointerdown', e => { if (e.target.closest?.('button,summary,select,label') && !e.target.closest('.deck')) steady(); }, true);
// Dark or light. The button shows where the editor says (Dark mode button). Once someone presses it, that's how every page with the button looks. Until then a page keeps its own look, except that dark carries on to the next page.
const lamp = b => {
  const h = document.documentElement, meta = $(document, 'meta[name=theme-color]');
  const set = dark => { h.classList.toggle('unlit', dark); for (const l of document.querySelectorAll('.lamp')) l.setAttribute('aria-label', dark ? 'Make the page light' : 'Make the page dark'); meta.content = getComputedStyle(document.body).getPropertyValue('--paper').trim(); };
  const again = () => { let t; try { t = localStorage.getItem('tone') || sessionStorage.getItem('tone'); } catch { /* private window */ } set(t ? t === 'dark' : h.classList.contains('unlit')); try { if (!document.prerendering && h.classList.contains('unlit')) sessionStorage.setItem('tone', 'dark'); } catch { /* private window */ } }; again(); addEventListener('pageshow', again); document.addEventListener('prerenderingchange', again);
  // A piece of writing has a big one by its title. The one in the bar waits until that has scrolled away, so there are never two. The big one gives a small glow until someone has tried it.
  if (b.classList.contains('big')) { const spare = $(document, '.lamp.spare'); new IntersectionObserver(([e]) => spare.classList.toggle('needed', !e.isIntersecting), { rootMargin: '-64px 0px 0px' }).observe(b); try { if (!localStorage.getItem('tone')) b.classList.add('lure'); } catch { /* private window */ } }
  // Two quick taps would zoom the page in. While the circle spreads, a tap lands on the page itself instead of the button, so for a moment neither one zooms. Pinching always works.
  b.addEventListener('click', async () => {
    steady(); $(document, '.lure')?.classList.remove('lure'); buzz(); want = !(want ?? h.classList.contains('unlit')); from = b; try { localStorage.setItem('tone', want ? 'dark' : 'light'); } catch { /* private window */ }
    if (hurry) { hurry(); return; } while (want !== h.classList.contains('unlit')) await spread(want, set); want = null;
  });
};
// A growing circle eats away a picture of the old look, with the real page already underneath. If you scroll, the picture scrolls along and the circle keeps going. Pressing again hurries this circle, then the next one starts.
let want = null, from = null, hurry = null;
const spread = async (dark, set) => {
  const h = document.documentElement, r = from.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, far = Math.ceil(Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))), hole = n => `path(evenodd,"M-99 -99H9999V9999H-99ZM${x - n} ${y}a${n} ${n} 0 1 0 ${2 * n} 0a${n} ${n} 0 1 0 ${-2 * n} 0Z")`;
  // A press can land in the moment the picture is being taken, when the page can't feel it. This passes it on to what's under the finger.
  const inside = e => { const r = e.getBoundingClientRect(); return p => p.clientX > r.left && p.clientX < r.right && p.clientY > r.top && p.clientY < r.bottom; }, miss = e => e.target === h && (document.elementFromPoint(e.clientX, e.clientY)?.closest('a,button') || $$(document, '.top a,.top button').find(b => b.checkVisibility?.({ visibilityProperty: true }) !== false && inside(b)(e)))?.click(); addEventListener('click', miss);
  let speed = 1, circle, slide, start = scrollY; hurry = () => { speed = 4; circle?.updatePlaybackRate(4); }; const move = () => { if (slide) slide.currentTime = 9999 + scrollY - start; }; addEventListener('scroll', move, { passive: true });
  await peel(() => { set(dark); start = scrollY; }, async (hold, old, draw) => {
    slide = draw(old, { transform: ['translateY(9999px)', 'translateY(-9999px)'] }, { duration: 19998 }); slide.pause(); move();
    circle = draw(hold, { clipPath: [hole(1), hole(far)] }, { duration: 620, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' }); circle.playbackRate = speed; await circle.finished;
  });
  slide?.cancel(); hurry = null; removeEventListener('scroll', move); setTimeout(() => removeEventListener('click', miss), 400);
};

// "Updated 5 hours ago" beside the books and films, counted from when that list last came through. The dot is green for the first day, fades through yellow, and is red once it's a week old. It breathes until then.
const asof = t => {
  const h = Math.max(0, (Date.now() - Date.parse(t.dateTime)) / 36e5), d = h / 24, mix = (a, b, k) => `color-mix(in oklch,var(${b}) ${Math.round(Math.min(1, k) * 100)}%,var(${a}))`; if (isNaN(h)) return;
  const [n, w] = h < 1 ? [Math.floor(h * 60), 'minute'] : d < 1 ? [Math.floor(h), 'hour'] : d < 7 ? [Math.floor(d), 'day'] : [Math.floor(d / 7), 'week'];
  t.textContent = h < .1 ? 'Updated just now' : `Updated ${n} ${w}${n === 1 ? '' : 's'} ago`; t.style.setProperty('--dot', d <= 1 ? 'var(--good)' : d <= 3.5 ? mix('--good', '--mid', (d - 1) / 2.5) : mix('--mid', '--bad', (d - 3.5) / 3.5)); t.classList.toggle('live', d < 7);
};

// The plus opens the rest of the profiles in place.
const more = b => { const rest = b.previousElementSibling; $$(rest, '.soc').forEach((e, i) => e.style.setProperty('--n', i)); b.addEventListener('click', () => { buzz(); const on = b.getAttribute('aria-expanded') !== 'true'; b.setAttribute('aria-expanded', on); b.setAttribute('aria-label', on ? 'Show fewer profiles' : 'Show my other profiles'); rest.classList.toggle('open', on); }); };

// Pictures wipe in over a cream block, so the page never jumps.
const settle = im => { if (im.complete) return; im.classList.add('wait'); const go = () => { im.classList.remove('wait'); im.classList.add('in'); }; im.addEventListener('load', go, { once: true }); im.addEventListener('error', go, { once: true }); };

// Start fetching a page as soon as someone looks like they'll open it, for browsers that don't do it themselves.
const early = new Set();
const fetchEarly = e => { const a = e.target.closest?.('a[href]'); if (!a || HTMLScriptElement.supports?.('speculationrules') || a.origin !== location.origin || a.pathname === location.pathname || a.dataset.photo !== undefined || a.dataset.sheet !== undefined || a.hasAttribute('download') || early.has(a.href)) return; early.add(a.href); const l = document.createElement('link'); l.rel = 'prefetch'; l.href = a.href; document.head.append(l); };
addEventListener('pointerover', fetchEarly, { passive: true }); addEventListener('touchstart', fetchEarly, { passive: true });

// The top bar: away while reading down, back when scrolling up. On the front page my name joins it once the big one has gone.
let last = 0; const bar = () => {
  const t = $(document, '.top'); if (!t) return; const y = Math.max(0, scrollY), h = $(document, '.home h1'); t.classList.toggle('stuck', y > 8);
  if (Math.abs(y - last) > 6) { t.classList.toggle('away', y > last && y > 180); last = y; } if (y < 80) t.classList.remove('away'); if (h) t.classList.toggle('named', h.getBoundingClientRect().bottom < 64);
};
addEventListener('scroll', bar, { passive: true });

// On a phone the pages sit behind one button.
const menu = b => {
  const t = b.closest('.top'), set = on => { b.setAttribute('aria-expanded', on); b.setAttribute('aria-label', on ? 'Close the menu' : 'Menu'); t.classList.toggle('open', on); cut(); }, open = () => t.classList.contains('open');
  b.addEventListener('click', () => { buzz(); set(!open()); }); $$(t, 'nav a').forEach(a => a.addEventListener('click', () => set(false))); addEventListener('scroll', () => open() && Math.abs(scrollY - b.y) > 40 && set(false), { passive: true }); b.addEventListener('click', () => { b.y = scrollY; });
  document.addEventListener('pointerdown', e => open() && !t.contains(e.target) && set(false)); document.addEventListener('keydown', e => { if (e.key === 'Escape' && open()) { set(false); b.focus(); } });
};

// Outlines around links and buttons are for the keyboard. Safari also draws them after a tap opens or closes a photo, so they stay off until a key is pressed.
addEventListener('pointerdown', () => document.documentElement.classList.add('byhand'), { capture: true, passive: true }); addEventListener('keydown', () => document.documentElement.classList.remove('byhand'), true);

// Videos open in the same viewer. The still does all the growing, sliding and shrinking, and the real video fades in on top of it once it's playing.
const isFilm = a => a?.dataset.video !== undefined, reel = () => $(dlg(), '.vid'), vid = () => $(dlg(), 'video');
// Phones only allow sound straight after a tap, so the video is started and stopped at once in the tap itself, ready for when the still has finished moving.
// On a bad connection the light copy plays instead: straight away if the browser says so, otherwise as soon as the full one has kept someone waiting.
let poor = (n => !!n && (n.saveData || n.effectiveType !== '4g' || n.downlink < 4))(navigator.connection), late = 0;
const lighten = () => { const v = vid(), a = list[at], t = v.currentTime; if (!dlg()?.open || !a?.dataset.light || v.dataset.light || v.paused) return; poor = true; v.dataset.light = 1; v.src = a.dataset.light; v.addEventListener('loadedmetadata', () => { v.currentTime = t; }, { once: true }); v.play().catch(() => {}); };
const warm = a => { if (!isFilm(a)) return; const v = vid(), thin = poor && a.dataset.light; if (thin) v.dataset.light = 1; else delete v.dataset.light; v.src = thin || a.href; v.muted = false; v.play().catch(() => {}); v.pause(); };
const wait = ms => { clearTimeout(late); late = setTimeout(lighten, ms); reel().classList.add('slow'); };
const roll = async a => {
  if (!isFilm(a) || list[at] !== a || busy) return; const v = vid(), box = reel(); box.style.transform = ''; box.hidden = false; box.fit(); $(box, '[data-do=play]').focus({ preventScroll: true }); if (v.readyState < 3) wait(4000);
  try { await v.play(); } catch (e) { if (e.name !== 'NotAllowedError') return; v.muted = true; v.play().catch(() => {}); }
};
// Before it moves again: stop, and leave the frame it stopped on as the still.
const hold = async () => {
  const v = vid(), box = reel(), im = pic(); clearTimeout(late); if (box.hidden) return; v.pause();
  if (box.classList.contains('on') && v.videoWidth) try { const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); im.src = c.toDataURL('image/jpeg', .85); await im.decode(); } catch { /* the first still is fine */ }
  box.hidden = true; box.classList.remove('on', 'slow'); v.removeAttribute('src'); v.load();
};
const doing = {
  play: () => { const v = vid(); buzz(); if (v.paused) v.play().catch(() => {}); else v.pause(); }, sound: () => { buzz(); vid().muted = !vid().muted; },
  full: () => { const v = vid(); buzz(); if (v.requestFullscreen) v.requestFullscreen().catch(() => {}); else v.webkitEnterFullscreen?.(); },
};
const player = box => {
  const v = $(box, 'video'), bar = $(box, 'input'), time = $(box, '.time'), im = pic(), mm = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`; let raf = 0;
  box.fit = () => { if (!box.hidden) Object.assign(box.style, { width: im.offsetWidth + 'px', height: im.offsetHeight + 'px' }); }; new ResizeObserver(box.fit).observe(im);
  const show = () => { const d = v.duration || 0; if (!bar.matches('.held,:active')) { bar.value = d ? v.currentTime / d * 1000 : 0; bar.style.setProperty('--v', bar.value / 10 + '%'); } time.textContent = d ? `${mm(v.currentTime)} / ${mm(d)}` : '0:00'; };
  const run = () => { show(); raf = v.paused ? 0 : requestAnimationFrame(run); }, state = () => { const b = $(box, '[data-do=play]'); b.dataset.on = !v.paused; b.setAttribute('aria-label', v.paused ? 'Play' : 'Pause'); if (!raf) run(); };
  for (const e of ['play', 'pause', 'ended']) v.addEventListener(e, state); for (const e of ['loadedmetadata', 'seeked', 'emptied']) v.addEventListener(e, show);
  v.addEventListener('playing', () => { clearTimeout(late); if (!box.hidden) box.classList.add('on'); box.classList.remove('slow'); }); v.addEventListener('waiting', () => { if (box.classList.contains('on')) wait(2500); });
  v.addEventListener('volumechange', () => { const b = $(box, '[data-do=sound]'); b.dataset.on = v.muted; b.setAttribute('aria-label', v.muted ? 'Turn the sound on' : 'Mute'); });
  bar.addEventListener('input', () => { if (v.duration) v.currentTime = Math.min(bar.value / 1000 * v.duration, v.duration - .05); }); document.addEventListener('fullscreenchange', () => { v.controls = document.fullscreenElement === v; });
};

// Photos grow out of the one you pressed and shrink back into it. On a phone: swipe sideways for the next, or down to close.
let list = [], at = 0, busy = false; const dlg = () => $(document, '#photo'), pic = () => $(dlg(), 'img');
const still = a => a.dataset.still || a.href;
const load = async n => { const a = list[(n + list.length) % list.length], i = new Image(); i.src = still(a); await i.decode().catch(() => {}); return a; };
const put = a => { at = list.indexOf(a); const im = pic(); im.src = still(a); dlg().classList.toggle('film', isFilm(a)); im.alt = $(a, 'img').alt; im.style.transform = im.style.opacity = ''; const cap = $(dlg(), 'p'); cap.textContent = a.dataset.caption || ''; if (a.dataset.tag) { const t = document.createElement('em'); t.className = 'st kind'; t.dataset.k = a.dataset.tag; t.textContent = a.dataset.tag; cap.prepend(t); } for (const b of $$(dlg(), '.nx')) b.hidden = list.length < 2; if (list.length > 1) { load(at + 1); load(at - 1); } };
const open = async a => {
  if (busy) return; busy = true; warm(a); const box = a.closest('.photos,.strip,.fig') || document; list = $$(box, 'a[data-photo]').filter(x => x.offsetWidth); put(await load(list.indexOf(a))); const d = dlg(), im = pic(), th = $(a, 'img'); d.style.setProperty('--dim', 1);
  await grow(d, th, im, true); busy = false; roll(a);
};
const shut = async () => {
  const d = dlg(); if (busy || !d.open) return; busy = true; await hold(); const im = pic(), th = list[at] && $(list[at], 'img'), r = th?.getBoundingClientRect(), seen = r && r.bottom > 0 && r.top < innerHeight;
  await grow(d, seen && th, im, false); im.style.transform = ''; busy = false; list[at]?.focus({ preventScroll: true });
};
const step = async (n, from = 0) => {
  if (busy || list.length < 2) return; busy = true; await hold(); warm(list[(at + n + list.length) % list.length]); const im = pic(), w = calm ? 0 : from ? innerWidth : 46, k = { duration: calm ? 1 : from ? 210 : 150, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'forwards' }, next = load(at + n);
  im.style.transform = ''; const out = im.animate([{ transform: `translateX(${from}px)`, opacity: 1 }, { transform: `translateX(${-n * w}px)`, opacity: from ? 1 : 0, filter: from ? 'none' : 'blur(6px)' }], k); await out.finished; const was = $(list[at], 'img'); put(await next); lift(was, $(list[at], 'img')); out.cancel();
  await im.animate([{ transform: `translateX(${n * w}px)`, opacity: from ? 1 : 0, filter: from ? 'none' : 'blur(6px)' }, { transform: 'none', opacity: 1, filter: 'none' }], { ...k, duration: k.duration + 70, fill: 'none' }).finished; busy = false; roll(list[at]);
};
document.addEventListener('click', e => {
  const a = e.target.closest?.('a[data-photo]'), d = dlg(); if (a) { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); open(a); return; } if (!d?.open) return;
  const s = e.target.closest?.('[data-step]'); const t = e.target.closest?.('[data-do]'); if (t) doing[t.dataset.do](); else if (e.target.closest?.('.vid')) { if (e.target.tagName === 'VIDEO' && !drag.moved) doing.play(); } else if (s) step(+s.dataset.step); else if (e.target.closest?.('[data-close]') || (e.target.closest?.('.pic') && !drag.moved && mouse)) shut();
});
document.addEventListener('keydown', e => { if (!dlg()?.open || document.fullscreenElement || e.target.type === 'range' && e.key !== 'Escape') return; if (e.key === ' ' && isFilm(list[at]) && !e.target.closest('button')) { e.preventDefault(); doing.play(); } if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1); if (e.key === 'Escape') { e.preventDefault(); shut(); } });
const drag = {};
const swipe = d => {
  const p = $(d, '.pic'), im = $(d, 'img'), shift = t => { im.style.transform = reel().style.transform = t; };
  p.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' || busy || !e.isPrimary || e.target.closest('.ctrl')) return; Object.assign(drag, { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, axis: '', moved: false, dx: 0, dy: 0 }); });
  p.addEventListener('pointermove', e => {
    if (e.pointerId !== drag.id || visualViewport.scale > 1.05) return; drag.dx = e.clientX - drag.x; drag.dy = e.clientY - drag.y; if (!drag.axis) { if (Math.hypot(drag.dx, drag.dy) < 9) return; drag.axis = Math.abs(drag.dx) > Math.abs(drag.dy) ? 'x' : 'y'; drag.moved = true; p.setPointerCapture(e.pointerId); }
    if (drag.axis === 'x') shift(`translateX(${list.length > 1 ? drag.dx : drag.dx * .25}px)`); else { const k = Math.min(1, Math.abs(drag.dy) / 420); shift(`translateY(${drag.dy}px) scale(${1 - k * .16})`); d.style.setProperty('--dim', 1 - k * .75); }
  });
  const end = e => { if (e.pointerId !== drag.id) return; const { dx, dy, axis } = drag, v = (axis === 'x' ? dx : dy) / Math.max(1, e.timeStamp - drag.t); drag.id = null;
    if (e.type === 'pointerup' && axis === 'x' && list.length > 1 && (Math.abs(dx) > 70 || Math.abs(v) > .45)) { step(dx < 0 ? 1 : -1, dx); } else if (e.type === 'pointerup' && axis === 'y' && (Math.abs(dy) > 90 || Math.abs(v) > .5)) { shut(); } else if (axis) { for (const m of [im, reel()]) m.animate([{ transform: im.style.transform }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.3,1.5,.45,1)' }); shift(''); d.style.setProperty('--dim', 1); } };
  p.addEventListener('pointerup', end); p.addEventListener('pointercancel', end); d.addEventListener('cancel', e => { e.preventDefault(); shut(); });
};

// A long document: the contents follow you down the page and show which part you're in.
const jump = doc => {
  const toc = $(doc, '.toc'), heads = toc ? $$(toc, 'a').map(a => document.getElementById(a.hash.slice(1))) : []; if (!heads.length || heads.includes(null)) return;
  const box = document.createElement('div'), list = $(toc, 'ol').cloneNode(true), b = document.createElement('button'), at = document.createElement('span'), links = $$(list, 'a');
  box.className = 'jump'; box.setAttribute('role', 'navigation'); box.setAttribute('aria-label', 'Jump to a section'); b.type = 'button'; b.setAttribute('aria-expanded', 'false'); b.innerHTML = '<b>Contents</b>'; b.append(at); box.append(list, b); doc.closest('main').append(box);
  const open = v => { box.classList.toggle('open', v); b.setAttribute('aria-expanded', v); if (v) $(list, '[aria-current]')?.scrollIntoView({ block: 'nearest' }); };
  let now = -1;
  const look = () => {
    if (!doc.isConnected) { removeEventListener('scroll', look); removeEventListener('pointerdown', away); removeEventListener('keydown', esc); return; }
    const on = toc.getBoundingClientRect().bottom < 0 && doc.getBoundingClientRect().bottom > innerHeight; box.classList.toggle('on', on); if (!on) open(false);
    const i = Math.max(0, heads.findLastIndex(h => h.getBoundingClientRect().top < 140)); if (i === now) return;
    links[now]?.removeAttribute('aria-current'); links[now = i].setAttribute('aria-current', 'true'); at.textContent = links[i].textContent;
  };
  const away = e => { if (!box.contains(e.target)) open(false); }, esc = e => { if (e.key === 'Escape' && box.classList.contains('open')) { open(false); b.focus(); } };
  // The other references and the appendix start folded away. Going to one from the contents opens it.
  const unfold = h => { const d = h && document.getElementById(h.slice(1))?.closest('details'); if (d) d.open = true; };
  b.onclick = () => open(!box.classList.contains('open')); list.onclick = e => { const a = e.target.closest('a'); if (a) { unfold(a.hash); open(false); } }; toc.addEventListener('click', e => unfold(e.target.closest('a')?.hash)); unfold(location.hash);
  addEventListener('scroll', look, { passive: true }); addEventListener('pointerdown', away); addEventListener('keydown', esc); look();
};

export const initUI = (r = document) => {
  const each = (s, f) => $$(r, s).forEach(e => once(e) && f(e));
  each('.seg', glide); each('.copy', copy); each('.getpdf', pdf); each('.heart', heart); each('.more', more); each('.asof', asof); each('.menu', menu); each('.show', gallery); each('.noted', note); each('.lamp', lamp); each('.printer', till); each('.note-form', form); each('#photo', swipe); each('#photo .vid', player); each('.written', jump); each('.th img,.strip img,.photos img,.pics img,.duo img,.less img', settle); if (mouse && !calm) each('.soc', magnet);
  initSheets(r); last = scrollY; bar();
  // The name and photo reveal themselves once per visit, not on every return to the front page.
  if ($(r, '.intro') && !calm) try { if (!sessionStorage.getItem('seen')) { sessionStorage.setItem('seen', 1); document.body.classList.add('fresh'); setTimeout(() => document.body.classList.remove('fresh'), 1300); } } catch { /* private window */ }
};
