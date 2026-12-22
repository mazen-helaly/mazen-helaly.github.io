// Plays a PICO-8 cartridge (.p8, plain text) in the page.
// It runs the cart's own Lua, so the file you edit in PICO-8 is the file that runs here.
// Covers the part of PICO-8 this cart uses. A finished game should use PICO-8's own web export instead (see README).
import { FONT } from './cart-font.js';
const PAL = ['#000000', '#1D2B53', '#7E2553', '#008751', '#AB5236', '#5F574F', '#C2C3C7', '#FFF1E8', '#FF004D', '#FFA300', '#FFEC27', '#00E436', '#29ADFF', '#83769C', '#FF77A8', '#FFCCAA'].map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)));
const PRELUDE = `
local J=js.global.__cart
local function n(v) if v==nil then return nil end return v//1|0 end
flr=function(x) return x//1|0 end
ceil=function(x) return -((-x)//1)|0 end
abs=math.abs
function min(a,b) b=b or 0 if a<b then return a end return b end
function max(a,b) b=b or 0 if a>b then return a end return b end
function mid(a,b,c) return max(min(a,b),min(max(a,b),c)) end
sqrt=math.sqrt
function sin(t) return -math.sin(t*2*math.pi) end
function cos(t) return math.cos(t*2*math.pi) end
function atan2(x,y) return (-math.atan(y,x)/(2*math.pi))%1 end
function sgn(x) if x<0 then return -1 end return 1 end
function rnd(x) if type(x)=="table" then return x[math.random(#x)] end return math.random()*(x or 1) end
function add(t,v) t[#t+1]=v return v end
function del(t,v) for i=1,#t do if t[i]==v then table.remove(t,i) return v end end end
function all(t) local c={} for i=1,#t do c[i]=t[i] end local i=0 return function() i=i+1 return c[i] end end
function foreach(t,f) for v in all(t) do f(v) end end
function sub(s,a,b) return string.sub(s,a,b) end
function tostr(v) return tostring(v) end
function t() return J:time() end
time=t
function cls(c) J:cls(n(c) or 0) end
function color(c) J:color(n(c)) end
function camera(x,y) J:camera(n(x or 0),n(y or 0)) end
function pset(x,y,c) J:pset(n(x),n(y),n(c)) end
function line(a,b,c,d,e) J:line(n(a),n(b),n(c),n(d),n(e)) end
function rect(a,b,c,d,e) J:rect(n(a),n(b),n(c),n(d),n(e)) end
function rectfill(a,b,c,d,e) J:rectfill(n(a),n(b),n(c),n(d),n(e)) end
function circ(x,y,r,c) J:circ(n(x),n(y),n(r or 4),n(c)) end
function circfill(x,y,r,c) J:circfill(n(x),n(y),n(r or 4),n(c)) end
function print(s,x,y,c) J:print(tostring(s),n(x or 0),n(y or 0),n(c)) end
function btn(b) return J:btn(b) end
function btnp(b) return J:btnp(b) end
function sfx(i) J:sfx(i) end
function spr(i,x,y,w,h,fx,fy) J:spr(n(i),n(x or 0),n(y or 0),w or 1,h or 1,fx and true or false,fy and true or false) end
function music() end
`;
// PICO-8 adds a few shorthands to Lua. This turns the ones a cart is likely to use back into plain Lua.
const plain = code => code.replace(/⬅️?|➡️?|⬆️?|⬇️?|🅾️?|❎/gu, g => ({ '⬅': 0, '➡': 1, '⬆': 2, '⬇': 3, '🅾': 4, '❎': 5 })[g.replace('\ufe0f', '')])
  .replace(/!=/g, '~=').replace(/^([ \t]*)([\w.[\]]+)[ \t]*(\.\.|[-+*\/%])=[ \t]*(.+?)[ \t]*(--.*)?$/gm, '$1$2 = $2 $3 ($4) $5');
// The attract mode, used on the 3D model's screen: weave and shoot, or slip every punch and jab on the beat.
const DEMO = `
function _demo()
  local J=js.global.__cart_demo J:free()
  if shipx then
    local k=J:time() local x=60+44*sin(k/5) local y=88+10*sin(k/3.3)
    if x<shipx-1 then J:hold(0) elseif x>shipx+1 then J:hold(1) end
    if y<shipy-1 then J:hold(2) elseif y>shipy+1 then J:hold(3) end
    if flr(k*30)%10<2 then J:hold(5) end return
  end
  if mode~="fight" then if mode~="bell" and tick>50 then J:hold(5) end return end
  if opp.st=="open" and not opp.done and opp.t==mark()-1 then J:hold(5) end
  if opp.st=="tell" and opp.t>=opp.len-2 and me.t==0 then J:hold(opp.side<0 and 1 or 0) end
end`;
let vm;
const lua = root => vm ||= new Promise((ok, no) => { if (window.fengari) return ok(window.fengari); const s = document.createElement('script'); s.src = new URL('fengari-web.js', import.meta.url); s.onload = () => ok(window.fengari); s.onerror = no; document.head.append(s); });

export async function play(url, canvas, { onfail = () => {}, demo = false } = {}) {
  const [f, text] = await Promise.all([lua(), typeof url === 'string' && url.startsWith('pico-8') ? url : fetch(url).then(r => { if (!r.ok) throw Error(r.status); return r.text(); })]);
  const part = k => { const m = text.split(new RegExp(`^__${k}__\\s*$`, 'm'))[1]; return m ? m.split(/^__\w+__\s*$/m)[0] : ''; };
  const fast = /function\s+_update60\b/.test(text), fps = fast ? 60 : 30, gfx = part('gfx').trim().split('\n');
  const px = new Uint8Array(128 * 128), ctx = canvas.getContext('2d'), img = ctx.createImageData(128, 128); canvas.width = canvas.height = 128;
  let cx = 0, cy = 0, pen = 6, frame = 0, held = 0, tapped = 0, ages = new Uint16Array(6), ac, gain, muted = false;
  const set = (x, y) => { x -= cx; y -= cy; if (x >= 0 && y >= 0 && x < 128 && y < 128) px[y * 128 + x] = pen; };
  const row = (x0, x1, y) => { y -= cy; if (y < 0 || y > 127) return; x0 = Math.max(0, x0 - cx); x1 = Math.min(127, x1 - cx); if (x1 >= x0) px.fill(pen, y * 128 + x0, y * 128 + x1 + 1); };
  const ink = c => { if (c != null) pen = c & 15; };
  const ring = (x, y, r, plot) => { let a = r, b = 0, e = 1 - r; while (a >= b) { plot(a, b); b++; if (e < 0) e += 2 * b + 1; else { a--; e += 2 * (b - a) + 1; } } };
  const api = {
    time: () => frame / fps, color: ink, camera: (x, y) => { cx = x; cy = y; }, cls: c => { px.fill(c & 15); },
    pset: (x, y, c) => { ink(c); set(x, y); },
    line: (x0, y0, x1, y1, c) => { ink(c); if (y0 === y1) return row(Math.min(x0, x1), Math.max(x0, x1), y0); const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1; let e = dx + dy; for (;;) { set(x0, y0); if (x0 === x1 && y0 === y1) break; const q = 2 * e; if (q >= dy) { e += dy; x0 += sx; } if (q <= dx) { e += dx; y0 += sy; } } },
    rect: (a, b, c, d, e) => { ink(e); if (a > c) [a, c] = [c, a]; if (b > d) [b, d] = [d, b]; row(a, c, b); row(a, c, d); for (let y = b; y <= d; y++) { set(a, y); set(c, y); } },
    rectfill: (a, b, c, d, e) => { ink(e); if (a > c) [a, c] = [c, a]; if (b > d) [b, d] = [d, b]; for (let y = b; y <= d; y++) row(a, c, y); },
    circ: (x, y, r, c) => { ink(c); if (r < 0) return; ring(x, y, r, (a, b) => { for (const [p, q] of [[a, b], [b, a]]) { set(x + p, y + q); set(x - p, y + q); set(x + p, y - q); set(x - p, y - q); } }); },
    circfill: (x, y, r, c) => { ink(c); if (r < 0) return; ring(x, y, r, (a, b) => { row(x - a, x + a, y + b); row(x - a, x + a, y - b); row(x - b, x + b, y + a); row(x - b, x + b, y - a); }); },
    print: (s, x, y, c) => { ink(c); let u = x; for (const ch of String(s).toLowerCase()) { if (ch === '\n') { u = x; y += 6; continue; } const g = FONT[ch]; if (g) for (let i = 0; i < 15; i++) if (g[i] === '#') set(u + i % 3, y + (i / 3 | 0)); u += 4; } },
    btn: b => !!(now >> b & 1), btnp: b => { const k = fps / 30, a = ages[b]; return a === 1 || a > 15 * k && (a - 15 * k - 1) % (4 * k) === 0; },
    spr: (i, x, y, w, h, fx, fy) => { const W = Math.round(w * 8), H = Math.round(h * 8), sx = i % 16 * 8, sy = (i >> 4) * 8; for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) { const c = parseInt(gfx[sy + (fy ? H - 1 - v : v)]?.[sx + (fx ? W - 1 - u : u)] || '0', 16); if (c) { const X = x + u - cx, Y = y + v - cy; if (X >= 0 && Y >= 0 && X < 128 && Y < 128) px[Y * 128 + X] = c; } } },
    hold: b => { held |= 1 << b; }, free: () => { held = 0; },
    sfx: i => { if (ac && !muted) sound(tunes[i]); },
  };
  const calls = {}; for (const k in api) calls[k] = function (...a) { return api[k](...a); };
  const tunes = part('sfx').trim().split('\n').map(l => ({ speed: parseInt(l.slice(2, 4), 16) || 1, notes: Array.from({ length: 32 }, (_, i) => l.slice(8 + i * 5, 13 + i * 5)).map(n => [parseInt(n.slice(0, 2), 16), parseInt(n[2], 16), parseInt(n[3], 16)]) }));
  let noise;
  const sound = t => {
    if (!t) return; const step = t.speed / 128, last = t.notes.reduce((m, n, i) => n[2] ? i : m, -1), now = ac.currentTime;
    const osc = ac.createOscillator(), og = ac.createGain(), nz = ac.createBufferSource(), nf = ac.createBiquadFilter(), ng = ac.createGain();
    noise ||= (() => { const b = ac.createBuffer(1, ac.sampleRate, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; })();
    osc.type = 'triangle'; nz.buffer = noise; nz.loop = true; nf.type = 'lowpass'; og.gain.value = ng.gain.value = 0;
    for (let i = 0; i <= last; i++) { const [p, w, v] = t.notes[i], at = now + i * step, hz = 65.41 * 2 ** (p / 12), lv = v / 7; osc.frequency.setValueAtTime(hz, at); nf.frequency.setValueAtTime(hz * 6 + 200, at); og.gain.setTargetAtTime(w === 6 ? 0 : lv * .5, at, .004); ng.gain.setTargetAtTime(w === 6 ? lv : 0, at, .004); }
    const end = now + (last + 1) * step; og.gain.setTargetAtTime(0, end, .01); ng.gain.setTargetAtTime(0, end, .01);
    osc.connect(og).connect(gain); nz.connect(nf).connect(ng).connect(gain); osc.start(now); nz.start(now); osc.stop(end + .1); nz.stop(end + .1);
  };
  const { lua: L, lauxlib: X, lualib: B, to_luastring: S } = f, st = X.luaL_newstate(); B.luaL_openlibs(st);
  X.luaL_requiref(st, S('js'), f.interop.luaopen_js, 1); L.lua_settop(st, 0);
  const run = (code, name) => { if (X.luaL_loadbuffer(st, S(code), null, S(name)) || L.lua_pcall(st, 0, 0, 0)) { const m = L.lua_tojsstring(st, -1); L.lua_settop(st, 0); throw Error(m); } };
  const call = name => { if (L.lua_getglobal(st, S(name)) !== L.LUA_TFUNCTION) return L.lua_settop(st, 0); if (L.lua_pcall(st, 0, 0, 0)) { const m = L.lua_tojsstring(st, -1); L.lua_settop(st, 0); throw Error(m); } };
  const bridge = '__cart' + (window.__carts = (window.__carts || 0) + 1); window[bridge] = calls; run(PRELUDE.replace('js.global.__cart', 'js.global.' + bridge), '=prelude'); run(plain(part('lua')), '=cart'); if (demo) run(DEMO.replace('__cart_demo', bridge), '=demo'); call('_init');
  const show = () => { for (let i = 0; i < px.length; i++) { const c = PAL[px[i]], j = i * 4; img.data[j] = c[0]; img.data[j + 1] = c[1]; img.data[j + 2] = c[2]; img.data[j + 3] = 255; } ctx.putImageData(img, 0, 0); };
  // A plugged-in controller works too, including USB arcade boards.
  const pad = () => { let h = 0; try { for (const p of navigator.getGamepads()) { if (!p) continue; const on = i => p.buttons[i]?.pressed, [x = 0, y = 0] = p.axes; if (x < -.5 || on(14)) h |= 1; if (x > .5 || on(15)) h |= 2; if (y < -.5 || on(12)) h |= 4; if (y > .5 || on(13)) h |= 8; if (on(1) || on(3)) h |= 16; if (on(0) || on(2)) h |= 32; } } catch { } return h; };
  let now = 0;
  const step = () => { if (demo) call('_demo'); now = (demo ? held : held | pad()) | tapped; tapped = 0; for (let b = 0; b < 6; b++) ages[b] = now >> b & 1 ? ages[b] + 1 : 0; call(fast ? '_update60' : '_update'); call('_draw'); frame++; };
  let on = false, last = 0, raf;
  const loop = now => { if (!on) return; raf = requestAnimationFrame(loop); if (!last) last = now; const tick = 1000 / fps; let n = Math.min(fps / 10, Math.floor((now - last) / tick + .05)); if (n) { last += n * tick; if (now - last > 200) last = now; try { while (n--) step(); show(); } catch (e) { on = false; onfail(e); } } };
  step(); show();
  return {
    start() { if (on) return; if (!demo) { ac ||= new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); if (!gain) { gain = ac.createGain(); gain.gain.value = .22; gain.connect(ac.destination); } } on = true; last = 0; raf = requestAnimationFrame(loop); },
    stop() { on = false; held = tapped = 0; cancelAnimationFrame(raf); }, quit() { on = false; cancelAnimationFrame(raf); if (ac) ac.close(); delete window[bridge]; }, press(b, d) { if (d) { held |= 1 << b; tapped |= 1 << b; } else held &= ~(1 << b); }, mute(v) { muted = v; }, get running() { return on; }, step() { step(); show(); }, run, call,
  };
}
