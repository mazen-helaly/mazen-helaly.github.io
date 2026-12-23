import { say, pulse, buzz, calm, ICON } from './motion.js';
// The working figures. Each one is a small function that draws into its own element.
const F = {}, NS = 'http://www.w3.org/2000/svg';
const $ = (r, s) => r.querySelector(s), $$ = (r, s) => [...r.querySelectorAll(s)];
const el = (n, a = {}, t) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); if (t != null) e.textContent = t; return e; };
const pts = a => a.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
const rad = d => d * Math.PI / 180;
const watch = (svg, draw) => { let w = 0; new ResizeObserver(() => { if (svg.clientWidth && svg.clientWidth !== w) { w = svg.clientWidth; draw(); } }).observe(svg); };
const arrow = (x1, y1, x2, y2, c) => { const g = el('g', { class: c }), a = Math.atan2(y2 - y1, x2 - x1), h = 12; g.append(el('line', { x1, y1, x2: x2 - Math.cos(a) * h * .8, y2: y2 - Math.sin(a) * h * .8 }), el('polygon', { points: pts([[x2, y2], [x2 - h * Math.cos(a - .42), y2 - h * Math.sin(a - .42)], [x2 - h * Math.cos(a + .42), y2 - h * Math.sin(a + .42)]]) })); return g; };

// SumoBot: what each sensor height can see. Heights, tilts and the 25 degree cone are the real ones.
F.cone = root => {
  const svg = $(root, 'svg'), H = $(root, '[name=h]'), D = $(root, '[name=d]');
  const R = { g: { z: 68, lo: -13, hi: 12, off: 47.6 }, h: { z: 32, lo: -3, hi: 22, off: 57 } };
  const draw = () => {
    const w = svg.clientWidth, small = w < 620, xmax = small ? 330 : 640, L = 118, k = w / (xmax + L), top = 112, hgt = top * k + 34; D.max = xmax - 60; const h = +H.value, d = Math.min(+D.value, xmax - 60);
    svg.setAttribute('viewBox', `0 0 ${w} ${hgt}`); svg.style.height = hgt + 'px'; svg.replaceChildren();
    const X = x => (x + L) * k, Y = z => (top - z) * k + 4;
    for (const id of ['g', 'h']) {
      const c = R[id], x0 = -c.off, x1 = xmax, f = a => c.z + Math.tan(rad(a)) * (x1 - x0), poly = [[X(x0), Y(c.z)], [X(x1), Y(f(c.hi))], [X(x1), Y(f(c.lo))]];
      const cp = el('clipPath', { id: 'cc' + id }); cp.append(el('rect', { x: 0, y: 0, width: w, height: Y(0) })); svg.append(cp, el('polygon', { points: pts(poly), class: 'cone ' + id, 'clip-path': `url(#cc${id})` }));
    }
    svg.append(el('line', { x1: 0, x2: w, y1: Y(0), y2: Y(0), class: 'ink' }));
    const body = [[0, 0.5], [0, 1.4], [-6, 3.2], [-14, 8], [-22, 15.5], [-26.5, 21.7], [-45.7, 55], [-118, 55], [-118, 1.5]];
    svg.append(el('polygon', { points: pts(body.map(p => [X(p[0]), Y(p[1])])), class: 'bot' }));
    svg.append(el('circle', { cx: X(-47.6), cy: Y(68), r: 5, class: 'dot g' }), el('circle', { cx: X(-57), cy: Y(32), r: 5, class: 'dot h' }));
    const see = id => { const c = R[id], dist = d + c.off; return h > c.z + dist * Math.tan(rad(c.lo)); };
    const sg = see('g'), sh = see('h');
    svg.append(el('rect', { x: X(d), y: Y(h), width: 54 * k, height: h * k, class: 'foe' + (sh ? ' seen' : '') }));
    svg.append(el('text', { x: Math.min(X(d), w - 96), y: Y(0) + 22, class: 'lab' }, 'Other robot'));
    $(root, '[data-o=h]').textContent = h + ' mm tall'; $(root, '[data-o=d]').textContent = d ? d + ' mm away' : 'touching';
    for (const [id, s] of [['g', sg], ['h', sh]]) { const e = $(root, `[data-see=${id}]`); say(e, s ? 'Sees it' : 'Blind'); e.dataset.on = s; }
  };
  H.oninput = D.oninput = draw; watch(svg, draw);
};

// The Bomb: a schematic of the brownout. No numbers, because none were logged.
F.brownout = root => {
  const L = $(root, '[name=load]'), sw = $(root, '[name=own]'); let own = false;
  const draw = () => {
    const l = +L.value / 100, sag = own ? .04 : l * .62, v = 1 - sag, ok = v > .5;
    $(root, '.bar i').style.height = v * 100 + '%'; root.dataset.ok = ok; root.dataset.own = own;
    $(root, '.ctl output').textContent = Math.round(l * 100) + '%'; say($(root, '[data-link]'), ok ? 'Controller connected' : 'Controller dropped');
    say($(root, '[data-why]'), own ? 'The motors can pull what they like. The ESP32 has its own battery.' : ok ? 'One supply feeds everything. Fine, until the motors work hard.' : 'The motors have dragged the shared supply below what the ESP32 needs.');
    $$(root, '.wire.m').forEach(w => w.style.animationDuration = (2.4 - 1.9 * l) + 's');
  };
  sw.onchange = () => { own = sw.checked; buzz(); draw(); }; L.oninput = draw; draw();
};

// Rack and pinion: the rack moves exactly as far as the gear's pitch circle rolls.
export const gear = (cx, cy, r, n, m) => { const o = [], a = m, b = 1.25 * m; for (let i = 0; i < n; i++) { const t = i / n * 2 * Math.PI, s = 2 * Math.PI / n; for (const [f, q] of [[-.27, -b], [-.13, a], [.13, a], [.27, -b]]) { const x = t + f * s; o.push([cx + (r + q) * Math.cos(x), cy + (r + q) * Math.sin(x)]); } } return o; };
F.lift = root => {
  const svg = $(root, 'svg'), S = $(root, 'input'), r = 66, n = 22, m = 2 * r / n, pitch = Math.PI * m, cx = 210, cy = 250;
  const rackX = cx + r, teeth = []; const T = 14, H = T * pitch; for (let i = 0; i < T; i++) { const y = i * pitch; teeth.push([rackX + 1.25 * m, y], [rackX + 1.25 * m, y + pitch * .23], [rackX - m, y + pitch * .37], [rackX - m, y + pitch * .63], [rackX + 1.25 * m, y + pitch * .77]); }
  const rack = el('g'); rack.append(el('polygon', { points: pts([...teeth, [rackX + 1.25 * m, H], [rackX + 32, H], [rackX + 32, 0]]), class: 'solid' }), el('path', { d: `M${rackX + 32} 6h112v18`, class: 'arm' }), el('path', { d: `M${rackX + 144} 24a27 27 0 1 1 -.1 0z`, class: 'ring' }));
  const g = el('g'); g.append(el('polygon', { points: pts(gear(0, 0, r, n, m)), class: 'solid b' }), el('circle', { r: 20, class: 'hole' }), el('circle', { cx: 0, cy: -40, r: 8, class: 'hole' }), el('circle', { cx: 35, cy: 20, r: 8, class: 'hole' }), el('circle', { cx: -35, cy: 20, r: 8, class: 'hole' }));
  svg.append(el('rect', { x: rackX + 34, y: 150, width: 20, height: 250, class: 'guide' }), rack, g, el('line', { x1: 60, x2: 560, y1: 436, y2: 436, class: 'ink' }));
  const draw = () => { const up = +S.value / 100 * 130, y0 = 434 - H; rack.setAttribute('transform', `translate(0 ${y0 - up})`); const mesh = (cy - y0) / pitch - .5; g.setAttribute('transform', `translate(${cx} ${cy}) rotate(${(-up / r - (mesh - Math.floor(mesh)) * 2 * Math.PI / n + Math.PI / n) * 180 / Math.PI})`); $(root, 'output').textContent = Math.round(up / r * 180 / Math.PI) + ' degrees of gear'; };
  S.oninput = draw; draw();
};

// Water rocket: the same two-part Euler model as our spreadsheet, with our measured mass, gravity and nozzle.
const RK = { g: 9.19452346, Pa: 101300, rw: 998, me: .077, Lt: .165, rho: 1.204, A: Math.PI * .0707 ** 2 / 4, An: Math.PI * .011 ** 2, V0: .0006 };
export const SHOTS = [{ psi: 50, ml: 100, land: 29.2, cd: 1.59 }, { psi: 40, ml: 150, land: 24.5, cd: 1.98 }];
export const fly = (psi, ml, cd) => {
  const { g, Pa, rw, me, Lt, rho, A, An, V0 } = RK, C = .5 * cd * rho * A, Pg = psi * 6894.76, P0 = Pg + Pa, w0 = ml * 1e-6 * rw; let mw = w0, v = Math.sqrt(Pg * An * (1 - Math.exp(-2 * C * Lt / (me + mw))) / C), s = Lt, dt = 1e-4;
  while (mw > 0) { const P = P0 * (V0 / (V0 + (w0 - mw) / rw)) ** 1.4, vw = Math.sqrt(2 * (P - Pa) / rw), md = An * rw * vw, a = (md * vw - C * v * v) / (me + mw); s += v * dt + .5 * a * dt * dt; v += a * dt; mw -= md * dt; }
  let x = s * Math.SQRT1_2, y = x, vx = v * Math.SQRT1_2, vy = vx, i = 0; const o = [[0, 0], [x, y]]; dt = .005;
  while (y >= 0 && i++ < 3000) { const V = Math.hypot(vx, vy), ax = -C * V * vx / me, ay = -g - C * V * vy / me; x += vx * dt + .5 * ax * dt * dt; y += vy * dt + .5 * ay * dt * dt; vx += ax * dt; vy += ay * dt; if (i % 5 === 0 && y > 0) o.push([x, y]); }
  o.push([x, 0]); return o;
};
F.rocket = root => {
  const svg = $(root, 'svg'), S = $(root, 'input'), bs = $$(root, '[data-n]'); let n = 0;
  const draw = () => {
    const q = SHOTS[n], ref = q.ref ||= fly(q.psi, q.ml, .6347), cd = +S.value, p = fly(q.psi, q.ml, cd), r = p.at(-1)[0], w = svg.clientWidth, XM = 56, k = (w - 34) / XM, hgt = 20 * k + 64, X = x => 12 + x * k, Y = y => hgt - 40 - y * k;
    svg.setAttribute('viewBox', `0 0 ${w} ${hgt}`); svg.style.height = hgt + 'px'; svg.replaceChildren();
    for (let m = 0; m <= 50; m += 10) svg.append(el('line', { x1: X(m), x2: X(m), y1: Y(0), y2: Y(0) + 7, class: 'tick' }), el('text', { x: X(m), y: Y(0) + 25, class: 'lab dim', 'text-anchor': m ? 'middle' : 'start' }, m + ' m'));
    svg.append(el('line', { x1: 0, x2: w, y1: Y(0), y2: Y(0), class: 'ink' }), el('polyline', { points: pts(ref.map(c => [X(c[0]), Y(c[1])])), class: 'ref' }), el('polyline', { points: pts(p.map(c => [X(c[0]), Y(c[1])])), class: 'path' }));
    const fx = X(q.land); svg.append(el('line', { x1: fx, x2: fx, y1: Y(0), y2: Y(0) - 46, class: 'ink' }), el('path', { d: `M${fx} ${Y(0) - 46}l26 8-26 9z`, class: 'flag' + (Math.abs(r - q.land) < .6 ? ' hit' : '') }), el('text', w < 560 ? { x: fx - 9, y: Y(0) - 12, class: 'lab sm', 'text-anchor': 'end' } : { x: fx + 6, y: Y(0) - 54, class: 'lab' }, `Landed, ${q.land} m`), el('circle', { cx: X(r), cy: Y(0), r: 7, class: 'land' }));
    const hit = Math.abs(r - q.land) < .6, st = $(root, '.state'); $(root, 'output').textContent = cd.toFixed(2); $(root, '[data-r]').textContent = r.toFixed(1) + ' m'; $(root, '[data-less]').textContent = hit ? 'predicted. That matches where it landed.' : `predicted, ${Math.abs(r - q.land).toFixed(1)} m ${r > q.land ? 'too far' : 'too short'}`;
    if (hit && !st.classList.contains('hit')) navigator.vibrate?.(12); st.classList.toggle('hit', hit);
    bs.forEach(b => b.setAttribute('aria-pressed', +b.dataset.n === n));
  };
  bs.forEach(b => b.onclick = () => { n = +b.dataset.n; draw(); }); S.oninput = draw; watch(svg, draw);
};

// Floating bed from the side, to scale in mm. The forces are the solved ones for 150 kg on the corner.
F.side = root => {
  const svg = $(root, 'svg');
  const draw = () => {
    const w = svg.clientWidth, small = w < 560, x0 = small ? 34 : 70, pad = small ? 22 : 90, k = (w - x0 - pad) / 2150, top = small ? 26 : 30, Z = z => top + (1130 - z) * k, X = x => x0 + x * k, floor = Z(0), hgt = floor + 58;
    svg.setAttribute('viewBox', `0 0 ${w} ${hgt}`); svg.style.height = hgt + 'px'; svg.replaceChildren();
    const box = (x, z, a, b, c, r = 0) => svg.append(el('rect', { x: X(x), y: Z(z + b), width: a * k, height: b * k, class: c, rx: r }));
    svg.append(el('rect', { x: 0, y: top - 26, width: X(0), height: floor - top + 26, class: 'brick' })); for (let y = floor - 14, i = 0; y > top - 26; y -= 14, i++) { svg.append(el('line', { x1: 0, x2: X(0), y1: y, y2: y, class: 'mortar' })); const c = i % 2 ? X(0) * .33 : X(0) * .72; svg.append(el('line', { x1: c, x2: c, y1: y, y2: y + 14, class: 'mortar' })); }
    svg.append(el('line', { x1: 0, x2: w, y1: floor, y2: floor, class: 'ink' }));
    box(12, 610, 40, 500, 'slab', 3); box(55, 250, 2040, 360, 'matt', 9); box(50, 110, 2050, 125, 'cbeam'); box(0, 215, 2150, 50, 'steel'); box(1062, 0, 75, 110, 'steel'); box(75, 0, 50, 110, 'steel');
    const cx = X(2099), lx = X(1100);
    svg.append(arrow(cx, Z(610) - 64, cx, Z(610) - 3, 'force'), arrow(lx + 30, floor - 2, lx + 30, Z(110) + 3 - Math.max(0, 34 - 110 * k), 'force'), arrow(X(78), Z(560), X(78), Z(290), 'force'));
    const t = (x, y, s, c = 'lab', a = 'start') => svg.append(el('text', { x, y, class: c, 'text-anchor': a }, s));
    t(cx - 12, Z(610) - 48, '150 kg on the corner', 'lab', 'end'); t(X(78) + 12, Z(430), small ? '1.3 kN' : 'Wall holds it down, 1.3 kN'); t(lx + (small ? 40 : 44), floor - Math.max(4, 24 * k), 'Leg, 2.8 kN', small ? 'lab sm' : 'lab'); if (!small) { t(X(1250), Z(172) + 5, 'Central beam', 'lab inv'); t(X(80), Z(1040), 'Timber headboard', 'lab dim'); const rx = X(2150) + 26; svg.append(el('path', { d: `M${rx - 7} ${Z(610)}h14M${rx - 7} ${floor}h14M${rx} ${Z(610)}V${floor}`, class: 'dimn' })); const q = el('text', { x: rx + 10, y: (Z(610) + floor) / 2 + 5, class: 'lab dim' }, '610'); svg.append(q); }
    const dim = (a, b, s) => { const y = floor + 24; svg.append(el('path', { d: `M${X(a)} ${y - 7}v14M${X(b)} ${y - 7}v14M${X(a)} ${y}H${X(b)}`, class: 'dimn' })); t((X(a) + X(b)) / 2, y + 22, s, 'lab dim', 'middle'); }; dim(0, 1100, '1100 mm'); dim(1100, 2150, '1050 mm');
  };
  watch(svg, draw);
};

// Short silent clips: they play while they're on screen, and stop when you press one.
F.clips = root => {
  const quiet = matchMedia('(prefers-reduced-motion: reduce)').matches;
  $$(root, 'button').forEach(b => {
    const v = $(b, 'video'), tell = () => { const p = v.paused; b.dataset.paused = p; if (p) delete b.dataset.done; else b.dataset.done = 1; b.setAttribute('aria-label', (p ? 'Play: ' : 'Pause: ') + b.dataset.name); }; b.insertAdjacentHTML('beforeend', `<span class="pp swap">${ICON.play}${ICON.pause}</span>`); let held = quiet;
    v.muted = true; v.addEventListener('play', tell); v.addEventListener('pause', tell); tell();
    b.onclick = () => { if (v.paused) { held = false; v.play(); } else { held = true; v.pause(); } };
    new IntersectionObserver(e => { if (!e[0].isIntersecting) v.pause(); else if (!held) v.play().catch(() => {}); }, { threshold: .35 }).observe(v);
  });
};

// The games. Nothing loads until you press start, and each card swaps the cartridge.
F.cart = root => {
  const cab = $(root, '.cab'), c = $(root, 'canvas'), shot = $(root, '.crt img'), go = $(root, '.go'), mute = $(root, '[data-mute]'), stick = $(root, '.stick'), nub = $(stick, 'i'), cards = $$(root, '.cards button'); let g, quiet = false, card = cards[0]; const held = [0, 0, 0, 0];
  const KEY = { ArrowLeft: 0, ArrowRight: 1, ArrowUp: 2, ArrowDown: 3, KeyZ: 4, KeyC: 4, KeyN: 4, KeyX: 5, KeyV: 5, KeyM: 5 };
  const state = s => { cab.dataset.state = s; go.firstChild.textContent = s === 'fail' ? 'It wouldn\'t start here' : s === 'load' ? 'Loading' : g ? 'Continue' : 'Press start'; };
  const pause = () => { if (g && g.running) { g.stop(); state('paused'); } };
  go.onclick = async () => {
    if (cab.dataset.state === 'load') return;
    try { if (!g) { state('load'); go.style.setProperty('--p', .25); const { play } = await import('./cart.js'), mine = card; go.style.setProperty('--p', .7); const made = await play(card.dataset.cart, c, { onfail: e => { console.warn(e); state('fail'); } }); if (mine !== card) return; g = made; g.mute(quiet); go.style.setProperty('--p', 1); } g.start(); state('on'); c.focus({ preventScroll: true }); }
    catch (e) { console.warn('Game unavailable', e); state('fail'); }
  };
  const words = $$(root, '[data-l]'), dim = () => $$(root, '.dome').forEach(d => d.classList.toggle('spare', $(d, 'em').textContent.trim() === 'Spare')); words.forEach(w => { w.dataset.say = w.textContent; }); dim();
  cards.forEach(b => b.onclick = () => {
    if (b === card) return; if (g) g.quit(); g = null; card = b; cards.forEach(x => x.setAttribute('aria-pressed', x === b)); buzz(10);
    if (!calm) { b.animate([{ transform: 'none' }, { transform: 'translateY(-34px) scale(.94)', offset: .4 }, { transform: 'translateY(-34px) scale(.94)', offset: .6 }, { transform: 'none' }], { duration: 620, easing: 'cubic-bezier(.3,.9,.3,1)' }); $(root, '.crt').animate([{ filter: 'none' }, { filter: 'blur(9px) brightness(1.7)', offset: .45 }, { filter: 'none' }], { duration: 520, delay: 120 }); }
    setTimeout(() => { shot.src = b.dataset.poster; state('off'); }, calm ? 0 : 330); words.forEach(w => say(w, b.dataset[w.dataset.l])); $$(root, '.dome').forEach(d => d.classList.toggle('spare', b.dataset[d.dataset.b === '4' ? 'z' : 'x'] === 'Spare'));
    $(root, '.keys2').innerHTML = b.dataset.keys; $(root, '.touch').innerHTML = b.dataset.touch; const dl = $(root, '.how a'); if (dl) dl.href = b.dataset.cart;
  });
  // Clicking the panel or the cabinet mustn't take the keyboard away from the game, because that pauses it.
  root.addEventListener('mousedown', e => { if (g && g.running && !e.target.closest('a,.cards')) { e.preventDefault(); if (document.activeElement !== c) c.focus({ preventScroll: true }); } });
  const key = d => e => { const b = KEY[e.code]; if (b == null || !g || !g.running || e.metaKey || e.ctrlKey || e.altKey) return; e.preventDefault(); g.press(b, d); $(root, `[data-b="${b}"]`)?.classList.toggle('down', d); if (b < 4) { held[b] = d; nub.style.transform = `translate(${(held[1] - held[0]) * 26}%,${(held[3] - held[2]) * 26}%)`; } };
  c.addEventListener('keydown', key(true)); c.addEventListener('keyup', key(false)); c.addEventListener('blur', () => setTimeout(() => { if (!root.contains(document.activeElement)) pause(); }, 60));
  document.addEventListener('visibilitychange', () => document.hidden && pause()); new IntersectionObserver(e => { if (!e[0].isIntersecting) pause(); }, { threshold: .1 }).observe(c);
  $$(root, '.dome').forEach(b => { const n = +b.dataset.b, set = d => e => { e.preventDefault(); b.classList.toggle('down', d); if (d) buzz(6); if (d && !g) go.click(); g && g.press(n, d); }; b.addEventListener('pointerdown', e => { b.setPointerCapture(e.pointerId); set(true)(e); }); ['pointerup', 'pointercancel'].forEach(k => b.addEventListener(k, set(false))); b.addEventListener('contextmenu', e => e.preventDefault()); });
  const aim = e => { const r = stick.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5, m = Math.hypot(x, y), far = m > .13; nub.style.transform = `translate(${Math.max(-.28, Math.min(.28, x)) * r.width}px,${Math.max(-.28, Math.min(.28, y)) * r.height}px)`; const h = Math.abs(x) > Math.abs(y); if (g) { g.press(0, far && h && x < 0); g.press(1, far && h && x > 0); g.press(2, far && !h && y < 0); g.press(3, far && !h && y > 0); } };
  const free = () => { nub.style.transform = ''; if (g) for (let i = 0; i < 4; i++) g.press(i, false); };
  stick.addEventListener('pointerdown', e => { e.preventDefault(); stick.setPointerCapture(e.pointerId); aim(e); }); stick.addEventListener('pointermove', e => stick.hasPointerCapture(e.pointerId) && aim(e)); ['pointerup', 'pointercancel'].forEach(k => stick.addEventListener(k, free));
  $(mute, 'span').dataset.say = 'Sound on';
  mute.onclick = () => { quiet = !quiet; mute.setAttribute('aria-pressed', quiet); say($(mute, 'span'), quiet ? 'Sound off' : 'Sound on'); g && g.mute(quiet); if (g && g.running) c.focus({ preventScroll: true }); };
};

// His sprites, read out of the cartridge: each drawing on its grid, the set played in order, and the 16 colours.
F.sprites = async root => {
  const [big, sky] = $$(root, '.ed canvas'), cells = $(root, '.cells'), pal = $(root, '.pal'), sp = $(root, 'input'), out = $(root, 'output'), segs = $$(root, '[data-set]');
  const C = ['#000000', '#1D2B53', '#7E2553', '#008751', '#AB5236', '#5F574F', '#C2C3C7', '#FFF1E8', '#FF004D', '#FFA300', '#FFEC27', '#00E436', '#29ADFF', '#83769C', '#FF77A8', '#FFCCAA'];
  const get = u => fetch(u).then(r => r.text()).then(t => t.split('__gfx__\n')[1].split('\n')), [A, B] = await Promise.all([get(root.dataset.cart), get(root.dataset.cart2)]);
  const run = (a, n) => Array.from({ length: n }, (_, i) => a + i), SETS = { flame: { g: A, f: run(6, 12), w: 8, h: 8, dy: 6, ship: 1 }, ship: { g: A, f: [3, 4, 5, 4], w: 8, h: 8, dy: 0, flame: 1 }, boxer: { g: B, f: [22], w: 16, h: 16, dy: 0 } };
  const px = (g, n, x, y) => parseInt(g[(n >> 4) * 8 + y]?.[n % 16 * 8 + x] || '0', 16), draw = (cv, g, n, w, h, X = 0, Y = 0) => { const k = cv.getContext('2d'); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = px(g, n, x, y); if (v) { k.fillStyle = C[v]; k.fillRect(X + x, Y + y, 1, 1); } } };
  pal.replaceChildren(...C.map(c => { const i = document.createElement('i'); i.style.background = c; return i; }));
  let S, at = 0, hold = false, seen = false, last = 0, raf, tick = 0;
  const stars = run(0, 9).map(i => [i * 53 % 24, i * 31 % 24]);
  const show = () => {
    const n = S.f[at]; big.width = S.w; big.height = S.h; draw(big, S.g, n, S.w, S.h); const k = sky.getContext('2d'); k.fillStyle = C[S.g === B ? 1 : 0]; k.fillRect(0, 0, 24, 24);
    if (S.g === A) { k.fillStyle = C[7]; for (const [x, y] of stars) k.fillRect(x, y, 1, 1); draw(sky, A, S.ship ? 4 : n, 8, 8, 8, 6); draw(sky, A, S.ship ? n : 6 + tick % 12, 8, 8, 8, 12); } else draw(sky, B, n, 16, 16, 4, 5);
    $$(cells, 'button').forEach((b, i) => b.setAttribute('aria-pressed', i === at));
  };
  const loop = t => { if (!seen || hold || S.f.length < 2) { raf = 0; return; } raf = requestAnimationFrame(loop); if (t - last > 1000 / sp.value - 4) { last = t; at = (at + 1) % S.f.length; tick++; show(); } }, wake = () => { if (!raf) raf = requestAnimationFrame(loop); };
  const pick = b => {
    segs.forEach(x => x.setAttribute('aria-pressed', x === b)); S = SETS[b.dataset.set]; at = 0; hold = calm; const many = S.f.length > 1; $(root, '.tl').hidden = !many; $(root, '.px').dataset.grid = S.w;
    cells.replaceChildren(...(many ? S.f : []).map((n, i) => { const e = document.createElement('button'), cv = document.createElement('canvas'); e.type = 'button'; cv.width = cv.height = 8; draw(cv, S.g, n, 8, 8); e.append(cv); e.setAttribute('aria-label', `Drawing ${i + 1} of ${S.f.length}`); e.onclick = () => { const same = hold && at === i; at = i; hold = !same; show(); if (!hold) wake(); }; return e; }));
    const used = new Set(); for (const n of S.f) for (let y = 0; y < S.h; y++) for (let x = 0; x < S.w; x++) used.add(px(S.g, n, x, y)); $$(pal, 'i').forEach((e, i) => e.classList.toggle('on', i > 0 && used.has(i))); show(); wake();
  };
  segs.forEach(b => b.onclick = () => pick(b)); sp.addEventListener('input', () => { out.textContent = sp.value; if (hold) { hold = false; wake(); } }); pick(segs[0]);
  new IntersectionObserver(e => { seen = e[0].isIntersecting; if (seen) wake(); }).observe(root);
};

// E-ink: one page fades into the other. Point at a tile to find it. Boxes are the 12 x 8 grid the frame lays its tiles out on.
F.screens = root => {
  const paper = $(root, '.paper'), [day, wk] = $$(paper, 'img'), hl = $(root, '.hl'), bs = $$(root, '[data-page]'), chips = $(root, '.chips');
  const T = { today: [['Date', 0, 0, 7, 3], ['Weather', 7, 0, 5, 5], ['Calendar', 0, 3, 7, 3], ['To do', 7, 5, 5, 3], ['Quote', 0, 6, 7, 2]], week: [['The week', 0, 0, 12, 5], ['Photo', 0, 5, 4.17, 3], ['Daylight', 4.17, 5, 3.57, 3], ['Moon', 7.74, 5, 2, 3], ['Countdown', 9.74, 5, 2.26, 3]] };
  let page; const show = t => { hl.dataset.on = !!t; if (t) Object.assign(hl.style, { left: t[1] / .12 + '%', top: t[2] / .08 + '%', width: t[3] / .12 + '%', height: t[4] / .08 + '%' }); $$(chips, 'button').forEach(b => b.classList.toggle('lit', !!t && b.textContent === t[0])); };
  const set = p => {
    if (p === page) return; const first = !page; page = p; paper.dataset.page = p; day.ariaHidden = p !== 'today'; wk.ariaHidden = p === 'today'; bs.forEach(x => x.setAttribute('aria-pressed', x.dataset.page === p)); show();
    chips.replaceChildren(...T[p].map(t => { const c = document.createElement('button'); c.type = 'button'; c.textContent = t[0]; c.onpointerenter = c.onfocus = c.onclick = () => show(t); c.onpointerleave = c.onblur = () => show(); return c; })); if (!first && !calm) chips.animate([{ opacity: 0 }, { opacity: 1 }], 420);
  };
  const at = e => { const r = paper.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 12, y = (e.clientY - r.top) / r.height * 8; show(T[page].find(t => x >= t[1] && x < t[1] + t[3] && y >= t[2] && y < t[2] + t[4])); };
  paper.addEventListener('pointermove', at); paper.addEventListener('pointerdown', at); paper.addEventListener('pointerleave', () => show()); bs.forEach(b => b.onclick = () => set(b.dataset.page)); set('today');
};

// The alarm: four quick beeps either side of 3 kHz, a pause, repeat. Held for a full second, it stops, like the real one.
F.alarm = root => {
  const go = $(root, '.ring'), told = $(go, 'span'), hold = $(root, '.hold'), bar = $(hold, 'i'), word = $(hold, 'span'), LABEL = word.textContent; word.dataset.say = LABEL; told.dataset.say = told.textContent; let ac, gain, timer, t0, raf;
  const beep = () => { const t = ac.currentTime + .03; for (let i = 0; i < 4; i++) { const o = ac.createOscillator(), a = ac.createGain(), s = t + i * .13; o.type = 'square'; o.frequency.setValueAtTime(i % 2 ? 3250 : 2750, s); a.gain.setValueAtTime(0, s); a.gain.linearRampToValueAtTime(1, s + .006); a.gain.setValueAtTime(1, s + .07); a.gain.linearRampToValueAtTime(0, s + .08); o.connect(a).connect(gain); o.start(s); o.stop(s + .09); } };
  const stop = () => { clearInterval(timer); clearTimeout(end); timer = 0; if (gain) { gain.gain.value = 0; gain.disconnect(); gain = null; } root.dataset.on = false; go.disabled = false; hold.disabled = true; say(told, 'Hear the alarm'); }; let end;
  go.onclick = () => { ac ||= new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); gain = ac.createGain(); gain.gain.value = .035; gain.connect(ac.destination); root.dataset.on = true; go.disabled = true; go.style.width = getComputedStyle(go).width; say(told, 'Ringing'); hold.disabled = false; delete hold.dataset.done; say(word, LABEL); beep(); timer = setInterval(beep, 1000); end = setTimeout(stop, 20000); hold.focus({ preventScroll: true }); };
  const tick = () => { const k = Math.min(1, (performance.now() - t0) / 1000); bar.style.width = k * 100 + '%'; if (k >= 1) { up(); stop(); hold.dataset.done = 1; say(word, 'Stopped'); pulse(hold); setTimeout(() => { delete hold.dataset.done; say(word, LABEL); }, 1700); } else raf = requestAnimationFrame(tick); }, down = e => { if (e.repeat || t0 || !timer) return; hold.dataset.held = 1; t0 = performance.now(); raf = requestAnimationFrame(tick); }, up = () => { cancelAnimationFrame(raf); t0 = 0; delete hold.dataset.held; bar.style.width = 0; };
  hold.addEventListener('pointerdown', e => { e.preventDefault(); hold.setPointerCapture(e.pointerId); down(e); }); ['pointerup', 'pointercancel', 'blur'].forEach(n => hold.addEventListener(n, up)); hold.addEventListener('keydown', e => { if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); down(e); } }); hold.addEventListener('keyup', up); hold.addEventListener('contextmenu', e => e.preventDefault());
  document.addEventListener('visibilitychange', () => document.hidden && timer && stop()); new IntersectionObserver(e => { if (!e[0].isIntersecting && timer) stop(); }).observe(root);
};

// The frame's FEA and the six test beams. The numbers come from the solver, see fea.js.
const near = (host, root, run) => { const io = new IntersectionObserver(async e => { if (!e[0].isIntersecting) return; io.disconnect(); try { await run(await import('./fea.js')); host.classList.add('live'); } catch (err) { console.warn('3D view unavailable', err); root.classList.add('no3d'); } }, { rootMargin: '300px' }); io.observe(host); };
F.fea = root => {
  const h = $(root, '.stage'), S = $(root, 'input'); let f;
  const put = r => { $(root, 'output').textContent = r.kg + ' kg'; $(root, '[data-v=dip]').textContent = r.dip.toFixed(1) + ' mm'; $(root, '[data-v=peak]').textContent = Math.round(r.peak) + ' MPa'; $(root, '[data-v=foot]').textContent = (r.foot / 1000).toFixed(1) + ' kN'; $(root, '[data-v=wall]').textContent = (r.wall / 1000).toFixed(1) + ' kN'; };
  const draw = () => f && f.set(+S.value); S.oninput = draw; put({ kg: 150, dip: 4.81, peak: 78.1, foot: 2201, wall: 1341 }); near(h, root, async m => { f = await m.frame(h, put); draw(); });
};
const NAMES = { ibeam: 'I-beam', tallbox: 'Tall box', tube: 'Round tube', blade: 'Tall blade', squarebox: 'Square box', solid: 'Solid square' };
F.beams = root => {
  const h = $(root, '.stage'), O = $(root, '[name=off]'), ends = $(root, '.ends'); let f;
  ends.innerHTML = Object.entries(NAMES).map(([k, n]) => `<div class="end" data-b="${k}"><h3>${n}</h3><p></p></div>`).join('');
  const draw = () => {
    const off = +O.value; $(root, '[data-o=off]').textContent = off ? off + ' mm to the side' : 'dead centre'; if (!f) return;
    const r = f.set(.5, off), best = r.reduce((m, x) => x.drop < m.drop ? x : m), ib = r[0]; for (const x of r) { const c = $(root, `[data-b=${x.id}]`); c.dataset.best = x === best; $(c, 'p').textContent = `drops ${x.drop.toFixed(1)} mm`; }
    say($(root, '.verdict'), best.id === 'ibeam' ? (off ? 'A little to the side, and the I-beam still just wins.' : 'Dead centre, the I-beam moves least.') : `Off centre, the I-beam twists ${Math.round(ib.twist)} degrees and the ${NAMES[best.id].toLowerCase()} moves least.`);
  };
  O.oninput = draw; draw(); near(h, root, async m => { f = await m.beams(h); draw(); });
};

// CAD drawing against the photo.
F.compare = root => {
  const i = $(root, 'input'), set = v => { i.value = v; root.style.setProperty('--s', v + '%'); }, at = e => { const r = root.getBoundingClientRect(); set(Math.min(100, Math.max(0, (e.clientX - r.left) / r.width * 100))); }; let used = false;
  ['dragstart', 'mousedown'].forEach(n => root.addEventListener(n, e => e.preventDefault()));
  root.addEventListener('pointerdown', e => { if (e.button) return; used = true; root.setPointerCapture(e.pointerId); root.dataset.on = 1; at(e); i.focus({ preventScroll: true }); });
  root.addEventListener('pointermove', e => root.hasPointerCapture(e.pointerId) && at(e)); ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(n => root.addEventListener(n, () => delete root.dataset.on));
  i.oninput = () => { used = true; set(i.value); };
  // The first time it's seen, the handle sways once to show it moves.
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const io = new IntersectionObserver(e => { if (!e[0].isIntersecting) return; io.disconnect(); const t0 = performance.now(), go = t => { const k = (t - t0) / 1500; if (used || k > 1) return used || set(50); set(50 + Math.sin(k * Math.PI * 2) * 13 * (1 - k)); requestAnimationFrame(go); }; requestAnimationFrame(go); }, { threshold: .6 }); io.observe(root);
};

// 3D model on the case studies.
F.model = async root => {
  const host = $(root, '.stage'), ex = $(root, '[name=ex]'), sp = $(root, '[name=sp]') || { value: 0 }; let st;
  const io = new IntersectionObserver(async e => {
    if (!e[0].isIntersecting || st) return; io.disconnect(); st = 1;
    let live; if (host.dataset.cart) { live = document.createElement('canvas'); live.width = live.height = 128; try { const { play } = await import('./cart.js'); const g = await play(host.dataset.cart, live, { demo: true }); if (matchMedia('(prefers-reduced-motion: reduce)').matches) for (let i = 0; i < 160; i++) g.step(); else new IntersectionObserver(e => e[0].isIntersecting ? g.start() : g.stop()).observe(host); } catch (err) { console.warn('Screen unavailable', err); } }
    try { const { Stage } = await import('./stage.js'); st = await new Stage(host, host.dataset.model, { live, orbit: true, screen: host.dataset.screen, fill: host.dataset.model === 'inkframe' ? .86 : .84, hfit: host.dataset.model === 'inkframe' ? .86 : .9, wfit: 1.16 }).start(); st.ex = 0; st.setSplit(+sp.value / 100); st.setExplode(+ex.value / 100); }
    catch (err) { console.warn('3D view unavailable', err); root.classList.add('no3d'); }
  }, { rootMargin: '300px' }); io.observe(host);
  ex.oninput = () => st && st.setExplode && st.setExplode(+ex.value / 100); sp.oninput = () => { host.style.setProperty('--s', sp.value + '%'); st && st.setSplit && st.setSplit(+sp.value / 100); };
};

// Sliders fill with colour up to where they're set.
const fill = i => i.style.setProperty('--v', (i.value - i.min) / ((i.max || 100) - i.min) * 100 + '%');
document.addEventListener('input', e => e.target.type === 'range' && fill(e.target));

// Under a thumb, a slider waits to see which way the finger goes: sideways moves it, up or down scrolls the page. It picks up from wherever it was grabbed, and redraws at most once a frame.
const rail = i => {
  if (i.closest('.rail,.cmp')) return; const w = document.createElement('span'), R = 13; w.className = 'rail'; i.replaceWith(w); w.append(i); let d, raf = 0;
  const lo = () => +i.min || 0, hi = () => +(i.max || 100), put = x => {
    const r = w.getBoundingClientRect(), k = Math.max(0, Math.min(1, (x - r.left - R) / (r.width - 2 * R))), was = i.value; i.value = lo() + k * (hi() - lo()); if (i.value !== was) i.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const frame = () => { raf = 0; if (d) put(d.now - d.off); }, end = e => { if (!d || e.pointerId !== d.id) return; if (e.type === 'pointerup' && (d.on || Math.hypot(e.clientX - d.x, e.clientY - d.y) < 9)) put(e.clientX - d.off); d = null; cancelAnimationFrame(raf); raf = 0; i.classList.remove('held'); };
  w.addEventListener('pointerdown', e => {
    if (e.target === i || !e.isPrimary || e.button) return; const r = w.getBoundingClientRect(), at = r.left + R + (i.value - lo()) / (hi() - lo()) * (r.width - 2 * R), off = e.clientX - at;
    d = { id: e.pointerId, x: e.clientX, y: e.clientY, off: Math.abs(off) < 30 ? off : 0, on: false }; if (d.off) i.classList.add('held');
  });
  w.addEventListener('pointermove', e => { if (!d || e.pointerId !== d.id) return; if (!d.on) { if (Math.abs(e.clientX - d.x) < 4) return; d.on = true; i.classList.add('held'); w.setPointerCapture(d.id); } d.now = e.clientX; raf ||= requestAnimationFrame(frame); });
  w.addEventListener('pointerup', end); w.addEventListener('pointercancel', end); w.addEventListener('click', e => e.target !== i && e.preventDefault());
};

export const initFigures = (r = document) => $$(r, '[data-fig]').forEach(e => { if (!e.dataset.ready) { e.dataset.ready = 1; F[e.dataset.fig]?.(e); } });
initFigures.fill = (r = document) => $$(r, 'input[type=range]').forEach(i => { rail(i); fill(i); });
