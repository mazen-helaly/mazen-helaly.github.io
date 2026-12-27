/* Small additions to the editor. They only run on /admin. */
(() => {
const REPO = 'mazen-helaly/mazen-helaly.github.io', BRANCH = 'main', HEIC = 'https://unpkg.com/@discourse/heic@1.0.0/index.js';

// Browsers drop spaces at the start of a line and squash doubles. Lock them in on every save, so a poem's layout survives being opened again.
CMS.registerEventListener({ name: 'preSave', handler: ({ entry }) => {
  let data = entry.get('data'); const body = data.get('body');
  if (entry.get('collection') === 'writing' && entry.get('newRecord')) data = data.set('order', -Math.floor(Date.now() / 1000)); // a new piece starts at the top of the Writing page, not the bottom
  if (typeof body !== 'string' || !body.trimStart().startsWith('<')) return data;
  let start = true;
  return data.set('body', body.split(/(<[^>]*>)/).map(bit => {
    if (bit.startsWith('<')) { if (!/^<\/?(strong|em|b|i|u|s|a|del|code|span)\b/.test(bit)) start = true; return bit; }
    if (!bit) return bit;
    const kept = bit.replace(/ +/g, (gap, at) => at === 0 && start ? '&nbsp;'.repeat(gap.length) : gap.length > 1 ? '&nbsp;'.repeat(gap.length - 1) + ' ' : gap);
    start = false; return kept;
  }).join(''));
} });

// Photos, PDFs and documents in the middle of some writing. One block holds as many as you like.
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const fileHTML = ({ files, name }) => `<aside class="file">${[files ?? []].flat().filter(Boolean).map(f => `<a href="${esc(f)}"></a>`).join('')}${name ? `<p>${esc(name)}</p>` : ''}</aside>`;
const fromHTML = el => ({ files: [...el.querySelectorAll('a')].map(a => a.getAttribute('href')).filter(Boolean), name: el.querySelector('p')?.textContent.trim() ?? '' });
CMS.registerEditorComponent({
  id: 'media', label: 'Photos or files', icon: 'attach_file',
  fields: [
    { name: 'files', label: 'Photos or files', widget: 'file', multiple: true, accept: 'image/*,.heic,.heif,.pdf,.doc,.docx,.odt,.rtf,.txt', hint: 'Pick as many as you like. Photos and the pages of a PDF show right here in your writing. Other files show as a link.' },
    { name: 'name', label: 'Caption', widget: 'string', required: false },
  ],
  pattern: /^<aside class="file">.*?<\/aside>$/m,
  fromBlock: m => fromHTML(new DOMParser().parseFromString(m[0], 'text/html').querySelector('aside')), toBlock: fileHTML, toBlockHTML: fileHTML,
  htmlSelector: 'aside.file', fromBlockHTML: fromHTML, toPreview: fileHTML,
});

// Add photos or videos: one button, pick as many as you like, done. Each one becomes its own entry, dated from when it was taken.
const token = () => { try { return JSON.parse(localStorage.getItem('sveltia-cms.user'))?.token; } catch { return ''; } };
const api = async (path, body, method = body ? 'POST' : 'GET') => {
  for (let go = 0; ; go++) {
    let r; try { r = await fetch(`https://api.github.com/repos/${REPO}/git/${path}`, { method, cache: 'no-store', headers: { Authorization: `Bearer ${token()}`, Accept: 'application/vnd.github+json' }, body: body && JSON.stringify(body) }); } catch (e) { if (go < 3) { await new Promise(f => setTimeout(f, 1500 * (go + 1))); continue; } throw Error('The connection dropped.'); }
    if (r.ok) return r.json();
    if (r.status >= 500 && go < 3) { await new Promise(f => setTimeout(f, 1500 * (go + 1))); continue; }
    throw Object.assign(Error(r.status === 401 ? 'Your sign-in has run out. Sign out of the editor, then sign in again with a new token.' : r.status === 403 || r.status === 429 ? 'GitHub says no for now. Wait a few minutes and try again.' : `GitHub said ${r.status}.`), { status: r.status });
  }
};
const b64 = async blob => { const u = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
const two = n => String(n).padStart(2, '0');

const taken = (bytes, file) => {
  // Cameras write the date as plain text, like 2026:06:14 18:32:05. Take the earliest one that makes sense.
  const text = new TextDecoder('latin1').decode(bytes), now = new Date(), hits = [...text.matchAll(/((?:19|20)\d\d):([01]\d):([0-3]\d) ([0-2]\d):([0-5]\d):([0-5]\d)/g)].map(m => m.slice(1)).filter(m => +m[0] > 1990 && +m[0] <= now.getFullYear() + 1 && +m[1] && +m[1] < 13 && +m[2] && +m[2] < 32).sort();
  if (hits.length) return hits[0];
  const d = new Date(file.lastModified || now); return [d.getFullYear(), two(d.getMonth() + 1), two(d.getDate()), two(d.getHours()), two(d.getMinutes()), two(d.getSeconds())].map(String);
};
const shrink = async (file, bytes) => {
  let pic; try { pic = await createImageBitmap(file); } catch {
    const { decode } = await import(HEIC), d = await decode(bytes.buffer.slice(0)); pic = await createImageBitmap(new ImageData(new Uint8ClampedArray(d.data), d.width, d.height));
  }
  const k = Math.min(1, 2000 / Math.max(pic.width, pic.height)), c = document.createElement('canvas'); c.width = Math.round(pic.width * k); c.height = Math.round(pic.height * k);
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(pic, 0, 0, c.width, c.height); pic.close?.();
  const make = (type, q) => new Promise(f => c.toBlob(f, type, q)); let out = await make('image/webp', .82); if (out?.type !== 'image/webp') out = await make('image/jpeg', .85); c.width = 0; return out;
};
// Videos of any size: they're shrunk to 1080p right here before anything is sent, and lose their hidden data on the way. A second, much lighter copy is made for visitors on bad connections. A cover is picked from whichever of eight moments has the most in it.
const BUNNY = 'https://unpkg.com/mediabunny@1.66.8/dist/bundles/mediabunny.min.mjs', BIG = 35, LONG = 240, isFilm = f => /^video\//.test(f.type) || /\.(mp4|mov|m4v)$/i.test(f.name);
const fault = why => Object.assign(Error(why), { why });
// Safari's shrunk videos come out with a wrapper that says "full range" and "sRGB" when the picture inside is ordinary video, so black shows as grey. If the picture's own header doesn't claim full range, the wrapper is corrected. The picture isn't touched.
const relabel = u => {
  const find = (n, from = 0) => { const k = [...n].map(x => x.charCodeAt(0)); for (let i = u.indexOf(k[0], from); i >= 0; i = u.indexOf(k[0], i + 1)) if (u[i + 1] === k[1] && u[i + 2] === k[2] && u[i + 3] === k[3]) return i; return -1; };
  const box = find('avcC'), c = find('colr'); if (box < 0 || c < 0 || u[c + 4] !== 110 || !(u[c + 14] & 128)) return false;
  let at = box + 12, z = 0, bit = 0; const one = () => { if (bit === 0 && z >= 2 && u[at] === 3) { at++; z = 0; } const v = u[at] >> (7 - bit) & 1; if (++bit === 8) { z = u[at] ? 0 : z + 1; at++; bit = 0; } return v; }, n = k => { let v = 0; while (k--) v = v * 2 + one(); return v; }, ue = () => { let k = 0; while (!one()) if (++k > 31) throw Error('odd header'); return 2 ** k - 1 + n(k); };
  const full = () => { // reads the header as far as the part that says full range or not
    n(8); const profile = n(8); n(16); ue(); if ([100, 110, 122, 244, 44, 83, 86, 118, 128].includes(profile)) { if (ue() === 3) one(); ue(); ue(); one(); if (one()) return true; }
    ue(); const order = ue(); if (order === 0) ue(); else if (order === 1) { one(); ue(); ue(); for (let k = ue(); k--;) ue(); } ue(); one(); ue(); ue(); if (!one()) one(); one(); if (one()) for (let k = 4; k--;) ue();
    if (!one()) return false; if (one() && n(8) === 255) n(32); if (one()) one(); if (!one()) return false; n(3); return !!one();
  };
  try { if (full()) return false; } catch { return false; } u[c + 14] &= 127; if (u[c + 11] === 13) u[c + 11] = 1; return true;
};
const squash = async (file, long, rate, tell, stopped) => {
  const { Input, Output, Conversion, BlobSource, BufferTarget, Mp4OutputFormat, ALL_FORMATS } = await import(BUNNY), input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack(), w = await track.getDisplayWidth(), h = await track.getDisplayHeight(), k = Math.min(1, long / Math.max(w, h)), even = n => Math.round(n * k / 2) * 2, target = new BufferTarget();
  const job = await Conversion.init({ input, tracks: 'primary', tags: {}, showWarnings: false, output: new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target }), video: { codec: 'avc', width: even(w), height: even(h), fit: 'fill', bitrate: rate, keyFrameInterval: 2, forceTranscode: true, allowTransformationMetadata: false }, audio: { codec: 'aac' } });
  if (!job.isValid || job.discardedTracks.some(t => ['no_encodable_target_codec', 'undecodable_source_codec', 'unknown_source_codec'].includes(t.reason))) throw Error('This browser can\'t convert it.');
  job.onProgress = p => { if (stopped()) job.cancel(); else tell(p); }; await job.execute(); const out = new Uint8Array(target.buffer); relabel(out); const made = new Blob([out], { type: 'video/mp4' }), was = await input.computeDuration(), now = await new Input({ source: new BlobSource(made), formats: ALL_FORMATS }).getPrimaryVideoTrack().then(t => t?.computeDuration());
  if (!now || now < was - 1.5) throw Error('Part of the picture went missing.'); return made; // never put up half a video
};
const measure = async file => { const { Input, BlobSource, ALL_FORMATS } = await import(BUNNY), i = new Input({ source: new BlobSource(file), formats: ALL_FORMATS }), t = await i.getPrimaryVideoTrack(), a = await i.getPrimaryAudioTrack(); return { secs: await i.computeDuration(), long: Math.max(await t.getDisplayWidth(), await t.getDisplayHeight()), codec: await t.getCodec(), sound: a ? await a.getCodec() : 'aac' }; };
const filmed = (text, bytes, file) => {
  const own = /(20\d\d)-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)/.exec(text); if (own) return own.slice(1); // iPhones write the local time
  const at = text.indexOf('mvhd'), v = new DataView(bytes.buffer), secs = at < 0 ? 0 : bytes[at + 4] ? Number(v.getBigUint64(at + 8)) : v.getUint32(at + 8), d = new Date((secs - 2082844800) * 1000), ok = d.getFullYear() > 1990 && d <= new Date(Date.now() + 864e5) ? d : new Date(file.lastModified || Date.now());
  return [ok.getFullYear(), ...[ok.getMonth() + 1, ok.getDate(), ok.getHours(), ok.getMinutes(), ok.getSeconds()].map(two)].map(String);
};
const snap = async v => {
  const k = Math.min(1, 1800 / Math.max(v.videoWidth, v.videoHeight)), c = document.createElement('canvas'); c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k); c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
  const make = (type, q) => new Promise(f => c.toBlob(f, type, q)), a = await make('image/webp', .88); return a?.type === 'image/webp' ? a : make('image/jpeg', .9); // Safari can't make webp
};
// Slide to the moment you want on the cover. Gives back that frame, or nothing if you skip it or the video won't open.
const choose = (src, at, no = 'Cancel', note = '') => new Promise(done => {
  const d = document.createElement('dialog'); d.className = 'addd pickd'; d.innerHTML = `<h2>Pick the thumbnail</h2><p></p><video muted playsinline preload="auto"></video><input type="range" min="0" max="1000" step="1" aria-label="Moment in the video" disabled><div class="two"><button type="button" class="quiet"></button><button type="button" disabled>Use this one</button></div>`; document.body.append(d);
  const [p, v, bar, skip, use] = ['p', 'video', 'input', '.quiet', 'button:not(.quiet)'].map(q => d.querySelector(q)); p.textContent = 'Opening the video...'; skip.textContent = no; v.muted = true; let busy = false, want = null, over = false, last = null, tries = 0;
  const end = b => { if (over) return; over = true; clearTimeout(slow); v.removeAttribute('src'); v.load(); d.close(); d.remove(); done(b); }, slow = setTimeout(() => end(null), 60000);
  const go = t => { want = last = t; if (busy) return; busy = true; v.currentTime = want; want = null; }; v.addEventListener('seeked', () => { busy = false; if (want !== null) go(want); }); // one jump at a time, always ending on the last one asked for
  v.addEventListener('loadeddata', async () => { if (!bar.disabled) { busy = false; go(last); return; } clearTimeout(slow); await Promise.race([v.play().catch(() => {}), new Promise(f => setTimeout(f, 1500))]); v.pause(); const secs = v.duration, t = Math.min(at ?? secs * .3, secs - .05); bar.disabled = use.disabled = false; bar.value = t / secs * 1000; p.textContent = `Slide to the moment you want.${note}`; go(t); });
  v.addEventListener('error', () => { if (over || !v.getAttribute('src')) return; if (++tries > 3) end(null); else { v.src = src; v.load(); } }); // one hiccup shouldn't close it bar.addEventListener('input', () => go(Math.min(bar.value / 1000 * v.duration, v.duration - .05)));
  skip.onclick = () => end(null); d.addEventListener('cancel', e => { e.preventDefault(); end(null); });
  use.onclick = async () => { use.disabled = bar.disabled = true; for (let i = 0; (busy || v.seeking) && i < 60; i++) await new Promise(f => setTimeout(f, 50)); end(await snap(v)); };
  d.showModal(); requestAnimationFrame(() => { v.src = src; v.load(); }); // Safari only loads a video that's on screen
  setTimeout(() => { if (!over && bar.disabled) { v.load(); v.play().catch(() => {}); } }, 5000);
});
const cover = async file => {
  const v = document.createElement('video'), url = URL.createObjectURL(file), c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }), on = (e, ms = 8000) => new Promise((f, no) => { const t = setTimeout(() => no(Error('slow')), ms); v.addEventListener(e, () => { clearTimeout(t); f(); }, { once: true }); v.addEventListener('error', () => { clearTimeout(t); no(Error('unreadable')); }, { once: true }); });
  try {
    v.muted = v.playsInline = true; v.preload = 'auto'; v.style.cssText = 'position:fixed;right:0;bottom:0;width:2px;height:2px;opacity:.01;pointer-events:none'; (document.querySelector('dialog[open]') || document.body).append(v); const ready = on('loadeddata', 15000); // Safari hands over black frames unless it's on the page
    v.src = url; v.load(); await ready; if (!v.videoWidth) return null;
    const k = Math.min(1, 1800 / Math.max(v.videoWidth, v.videoHeight)); c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k); let best = -1, still = null, when = 0;
    for (let i = 0; i < 8; i++) {
      const there = on('seeked'); v.currentTime = v.duration * (i + .6) / 8; await there; x.drawImage(v, 0, 0, c.width, c.height); const d = x.getImageData(0, 0, c.width, c.height).data; let n = 0, s = 0, q = 0;
      for (let p = 0; p < d.length; p += 388) { const l = d[p] * .3 + d[p + 1] * .59 + d[p + 2] * .11; n++; s += l; q += l * l; } const spread = q / n - (s / n) ** 2; if (spread > best) { best = spread; when = v.currentTime; still = await snap(v); }
    }
    return best > 40 ? { still, when } : null; // some browsers hand over blank frames
  } catch { return null; } finally { v.removeAttribute('src'); v.load(); v.remove(); URL.revokeObjectURL(url); }
};
const tail = async b => `-${[...new Uint8Array(await crypto.subtle.digest('SHA-256', await b.arrayBuffer()))].slice(0, 2).map(x => x.toString(16).padStart(2, '0')).join('')}.${b.type === 'image/webp' ? 'webp' : 'jpg'}`; // a new name each time, so no browser shows an old cover
let line = Promise.resolve(); // one video at a time, so a phone doesn't run out of memory
const clip = (...a) => { const go = line.then(() => film1(...a)); line = go.catch(() => {}); return go; };
const film1 = async (file, pic, stopped, tell) => {
  if (stopped()) return;
  // The date it was filmed sits near the start or the end, so there's no need to read all of a huge file.
  const ends = new Uint8Array(await new Blob([file.slice(0, 4e6), file.size > 4e6 ? file.slice(Math.max(4e6, file.size - 8e6)) : '']).arrayBuffer()), when = filmed(new TextDecoder('latin1').decode(ends), ends, file);
  let main, light, is;
  try { is = await measure(file); } catch { is = null; } if (is && is.secs > LONG) throw fault(`over ${LONG / 60} minutes, so put it on YouTube and add the link under Gallery page`);
  const fine = is && /\.(mp4|m4v)$/i.test(file.name) && is.codec === 'avc' && is.sound === 'aac' && is.long <= 1920 && file.size < BIG * 1e6 && file.size * 8 / is.secs < 7e6;
  try {
    // About 6 Mbps, or less for a longer one, so it always comes out under the size GitHub takes.
    const rate = is ? Math.round(Math.min(6e6, 30e6 * 8 / is.secs - 2e5)) : 0; main = fine ? file : await squash(file, rate < 2.5e6 ? 1280 : 1920, rate, p => tell(p * .7), stopped); if (stopped()) return;
    light = await squash(main, 854, 7e5, p => tell((fine ? 0 : .7) + p * (fine ? 1 : .3)), stopped);
  } catch (e) { if (stopped()) return; console.warn(file.name, e); if (!main) { if (file.size > BIG * 1e6) throw fault(`this browser couldn't shrink it. Try Safari or Chrome on a newer device, or export it under ${BIG} MB`); main = file; } }
  if (main.size > BIG * 1.1e6) throw fault(`still too big after shrinking, so export it under ${BIG} MB`);
  const bytes = new Uint8Array(await main.arrayBuffer());
  for (const m of new TextDecoder('latin1').decode(bytes).matchAll(/[+-]\d\d\.\d{2,}[+-]\d{3}\.\d{2,}([+-]\d+(\.\d+)?)?\//g)) for (let i = 0; i < m[0].length; i++) if (/\d/.test(m[0][i])) bytes[m.index + i] = 48; // where it was filmed
  const id = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].slice(0, 3).map(x => x.toString(16).padStart(2, '0')).join(''), name = `${when.slice(0, 3).join('-')}-${when.slice(3).join('')}-${id}`, auto = await cover(main), url = URL.createObjectURL(main); if (stopped()) return;
  const still = await choose(url, auto?.when, 'Pick for me') || auto?.still; URL.revokeObjectURL(url); if (still) pic.src = URL.createObjectURL(still); if (stopped()) return;
  // Without a cover here, or if it couldn't be converted here, the site does that part itself when it builds.
  const at = `media/videos/${name}`, face = still && `${at}-cover${await tail(still)}`, out = [], put = async (path, b) => { try { out.push({ path, mode: '100644', type: 'blob', sha: (await api('blobs', { content: await b64(b), encoding: 'base64' })).sha }); } catch (e) { throw e.status === 413 || e.status === 422 ? fault(`too big for GitHub, so export it under ${BIG} MB`) : e; } };
  const film = `${at}.${main === file && !fine ? file.name.split('.').pop().toLowerCase() : 'mp4'}`; await put(film, new Blob([bytes])); if (light) await put(`media/videos/light/${name}.mp4`, light); if (still) await put(face, still); if (stopped()) return;
  return [...out, { path: `content/photos/${name}.toml`, mode: '100644', type: 'blob', content: `video = "/${film}"\n${still ? `image = ["/${face}"]\n` : ''}title = ""\ndate = ${when.slice(0, 3).join('-')}\nhidden = false\nkind = "Video"\nadded = "${new Date().toISOString().slice(0, 19)}"\n` }];
};
const commit = async (tree, message) => {
  for (let go = 0; ; go++) {
    const head = (await api(`ref/heads/${BRANCH}`)).object.sha, base = (await api(`commits/${head}`)).tree.sha, t = await api('trees', { base_tree: base, tree }), c = await api('commits', { message, tree: t.sha, parents: [head] });
    try { await api(`refs/heads/${BRANCH}`, { sha: c.sha }, 'PATCH'); return; } catch (e) { if (e.status !== 422 || go > 3) throw e; } // Something else was saved in the meantime. Try again on top of it.
  }
};

const css = document.createElement('style'); css.textContent = `
.addp{position:fixed;z-index:50;left:16px;bottom:calc(76px + env(safe-area-inset-bottom));display:none;align-items:center;gap:8px;height:52px;padding:0 22px;border:0;border-radius:26px;background:#8b1d2a;color:#fff;font:600 16px/1 system-ui,sans-serif;box-shadow:0 4px 14px #0004;cursor:pointer}
.addp.on{display:flex}.addp svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round}
@media (min-width:768px){.addp{left:auto;right:28px;bottom:28px}}
.addd{box-sizing:border-box;width:min(560px,calc(100vw - 24px));max-height:calc(100dvh - 40px);padding:22px;border:0;border-radius:18px;background:#fff;color:#1c1614;font:16px/1.45 system-ui,sans-serif;overflow:auto}
.addd::backdrop{background:#0009}.addd h2{margin:0 0 4px;font-size:20px}.addd p{margin:0 0 14px;color:#5a504a}.addd .bar{height:8px;border-radius:4px;background:#eee;overflow:hidden;margin-bottom:14px}.addd .bar i{display:block;height:100%;width:0;background:#8b1d2a;transition:width .3s}
.addd .g{display:grid;grid-template-columns:repeat(auto-fill,minmax(76px,1fr));gap:6px;margin-bottom:16px}.addd .g img{width:100%;aspect-ratio:1;object-fit:cover;border-radius:8px;opacity:.4;transition:opacity .3s;background:#eee}.addd .g img.ok{opacity:1}.addd .g img.bad{outline:3px solid #c0392b;outline-offset:-3px}
.addd button{position:sticky;bottom:0;box-shadow:0 0 0 8px #fff;width:100%;height:48px;border:0;border-radius:12px;background:#8b1d2a;color:#fff;font:600 16px system-ui,sans-serif;cursor:pointer}.addd button.quiet{background:#eee;color:#1c1614}
/* Pick a thumbnail */
.pickd{width:min(720px,calc(100vw - 24px))}.pickd video{display:block;width:100%;max-height:56dvh;border-radius:10px;background:#111;object-fit:contain}.pickd input{display:block;width:100%;height:44px;margin:8px 0 10px;accent-color:#8b1d2a}.pickd .two{display:grid;grid-template-columns:1fr 1.6fr;gap:10px}.pickd button{box-shadow:none}.pickd button:disabled{opacity:.45}.facep svg{stroke-linejoin:round}
/* Tag a batch: this bar appears once some photos are ticked. The name of each photo's file rides along in the list, out of sight. */
[role=row] code,[role=option] code,[role=gridcell] code{display:none}
.tagp{position:fixed;z-index:51;left:50%;bottom:calc(20px + env(safe-area-inset-bottom));transform:translateX(-50%);display:none;align-items:center;gap:8px;max-width:calc(100vw - 20px);padding:8px 8px 8px 18px;border-radius:18px;background:#1c1614;color:#fff;font:500 15px/1.2 system-ui,sans-serif;box-shadow:0 10px 30px -8px #0008;white-space:nowrap}.tagp.on{display:flex}.tagp button{height:44px;padding:0 16px;border:0;border-radius:12px;background:#fff;color:#1c1614;font:600 15px system-ui,sans-serif;cursor:pointer}.tagp[data-busy] button{opacity:.5;pointer-events:none}.tagp.on~.addp{display:none}
/* Insert > Photos or files does the same job with fewer boxes to fill in. */
[role=toolbar] button[aria-label=Image]{display:none!important}
/* Lines in a poem sit as close together here as they do on the site. */
body:has(button[value=Poem][aria-checked=true]) .lexical-root :is(p,blockquote){margin-block:0!important}`; document.head.append(css);

const add = Object.assign(document.createElement('button'), { className: 'addp', type: 'button', innerHTML: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Add photos or videos' });
const pick = Object.assign(document.createElement('input'), { type: 'file', multiple: true, hidden: true });
// iPhones turn their own photo format into JPEG if you only ask for JPEG. Everything else gets the full list.
pick.accept = /iP(hone|ad|od)/.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1 ? 'image/jpeg,image/png,image/webp,video/mp4,video/quicktime' : 'image/*,.heic,.heif,video/mp4,video/quicktime,.mp4,.mov,.m4v';
const tag = Object.assign(document.createElement('div'), { className: 'tagp', innerHTML: '<span></span><button type="button" data-kind="Photograph">Photographs</button><button type="button" data-kind="Sketch">Sketches</button>' });
document.body.append(tag, add, pick); add.onclick = () => pick.click();

// Tag a batch: tick photos in the list, then say what they all are. It goes up as one change.
const ticked = () => /^#\/collections\/photos(\?|$)/.test(location.hash) ? [...document.querySelectorAll('[role=checkbox][aria-checked=true]')].map(c => c.closest('[role=row],[role=option]')?.querySelector('code')?.textContent.trim()).filter(Boolean) : [];
const wanted = () => +(document.body.innerText.match(/(\d+) of \d+ selected/)?.[1] || 0);
const label = tag.querySelector('span');
setInterval(() => { if (tag.dataset.busy) return; const n = wanted() || ticked().length, on = !!token() && ticked().length > 0; tag.classList.toggle('on', on); if (on) label.textContent = `Tag ${n} as`; }, 300);
tag.onclick = async e => {
  const kind = e.target.closest('button')?.dataset.kind; if (!kind || tag.dataset.busy) return; tag.dataset.busy = 1;
  try {
    // A long list only loads as you scroll, so after Select all, scroll it down until everything ticked is there.
    for (let go = 0; ticked().length < wanted() && go < 60; go++) { [...document.querySelectorAll('[role=row],[role=option]')].at(-1)?.scrollIntoView(); await new Promise(f => setTimeout(f, 150)); }
    const names = [...new Set(ticked())]; label.textContent = `Tagging ${names.length}...`;
    const tree = await Promise.all(names.map(async n => {
      const path = `content/photos/${n}.toml`, r = await fetch(`https://api.github.com/repos/${REPO}/contents/${path}?ref=${BRANCH}`, { cache: 'no-store', headers: { Authorization: `Bearer ${token()}`, Accept: 'application/vnd.github.raw+json' } }); if (!r.ok) throw Error(`GitHub said ${r.status}.`);
      const old = await r.text(), line = `kind = "${/^video\s*=/m.test(old) ? 'Video' : kind}"`; return { path, mode: '100644', type: 'blob', content: /^kind\s*=.*$/m.test(old) ? old.replace(/^kind\s*=.*$/m, line) : `${old.replace(/\s*$/, '')}\n${line}\n` };
    }));
    await commit(tree, `Tag ${names.length} photo${names.length === 1 ? '' : 's'} as ${kind.toLowerCase()}`); label.textContent = 'Done. On your site in about 3 minutes.'; setTimeout(() => location.reload(), 1600);
  } catch (err) { label.textContent = `Nothing changed. ${err.message}`; setTimeout(() => { delete tag.dataset.busy; }, 5000); }
};
// On a video's own page: a button to pick its thumbnail.
const face = Object.assign(document.createElement('button'), { className: 'addp facep', type: 'button', innerHTML: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4"/></svg>Choose thumbnail' }); document.body.append(face);
const known = {}, raw = async (path, blob) => { const r = await fetch(`https://api.github.com/repos/${REPO}/contents/${path}?ref=${BRANCH}`, { cache: 'no-store', headers: { Authorization: `Bearer ${token()}`, Accept: 'application/vnd.github.raw+json' } }); if (!r.ok) throw Error(`GitHub said ${r.status}.`); return blob ? r.blob() : r.text(); };
const here = () => location.hash.match(/^#\/collections\/photos\/entries\/([^/?]+)/)?.[1];
setInterval(() => { const n = here(); if (n && token() && known[n] === undefined) { known[n] = ''; raw(`content/photos/${n}.toml`).then(t => { known[n] = /^video\s*=\s*"([^"]+)"/m.exec(t)?.[1] || ''; }).catch(() => { setTimeout(() => delete known[n], 5000); }); } face.classList.toggle('on', !!n && !!known[n] && !document.querySelector('dialog[open]')); }, 400);
face.onclick = async () => {
  const n = here(), film = known[n], stem = film.split('/').pop().replace(/\.\w+$/, ''), label = face.lastChild, was = label.textContent, note = ' Save any other changes on this page first.'; if (face.dataset.busy) return; face.dataset.busy = 1; label.textContent = 'Opening...';
  try {
    // The copy on the site opens straight away. If the site doesn't have it yet, it comes from GitHub.
    const live = `../photos/clips/${stem.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.mp4`, up = await fetch(live, { method: 'HEAD' }).then(r => r.ok, () => false), src = up ? live : URL.createObjectURL(await raw(film.replace(/^\//, ''), true)), b = await choose(src, undefined, 'Cancel', note); if (!b) return; label.textContent = 'Saving...';
    const path = `media/videos/${stem}-cover${await tail(b)}`, toml = `content/photos/${n}.toml`, old = await raw(toml), line = `image = ["/${path}"]`, block = /^image\s*=\s*(\[[^\]]*\]|"[^"]*").*$/m, before = [...(block.exec(old)?.[1] || '').matchAll(/"\/(media\/videos\/[^"]+)"/g)].map(m => m[1]).filter(x => x.startsWith(`media/videos/${stem}`) && x !== path);
    const { sha } = await api('blobs', { content: await b64(b), encoding: 'base64' });
    await commit([{ path, mode: '100644', type: 'blob', sha }, ...before.map(x => ({ path: x, mode: '100644', type: 'blob', sha: null })), { path: toml, mode: '100644', type: 'blob', content: block.test(old) ? old.replace(block, line) : `${line}\n${old}` }], 'Pick a thumbnail');
    label.textContent = 'Done. On your site in about 3 minutes.'; await new Promise(f => setTimeout(f, 1800)); location.reload();
  } catch (e) { label.textContent = `Nothing changed. ${e.message}`; await new Promise(f => setTimeout(f, 5000)); } finally { delete face.dataset.busy; label.textContent = was; }
};
// Shown once you're signed in, and hidden while you're writing or a box is open.
setInterval(() => add.classList.toggle('on', !!token() && !/\/(new|entries)\b/.test(location.hash) && !document.querySelector('dialog[open]')), 400);

pick.onchange = async () => {
  const files = [...pick.files]; pick.value = ''; if (!files.length) return;
  const n = files.length, film = files.map(isFilm), what = film.every(Boolean) ? 'video' : film.some(Boolean) ? 'file' : 'photo', many = k => `${k} ${what}${k === 1 ? '' : 's'}`, d = document.createElement('dialog'); d.className = 'addd';
  d.innerHTML = `<h2></h2><p>Keep this page open.</p><div class="bar"><i></i></div><div class="g"></div><button type="button" class="quiet">Cancel</button>`; document.body.append(d);
  const [h, p, bar, grid, btn] = ['h2', 'p', '.bar i', '.g', 'button'].map(q => d.querySelector(q)); let stop = false, busy = true, lock; h.textContent = `Adding ${many(n)}`; btn.onclick = () => { stop = true; d.close(); d.remove(); }; d.addEventListener('cancel', e => busy && e.preventDefault()); d.showModal();
  const warn = e => busy && e.preventDefault(); addEventListener('beforeunload', warn); try { lock = await navigator.wakeLock?.request('screen'); } catch { /* fine without it */ }
  const pics = files.map(() => grid.appendChild(new Image())), made = Array(n), lost = []; let done = 0, ok = false;
  const one = async i => {
    const f = files[i]; try {
      if (film[i]) { made[i] = await clip(f, pics[i], () => stop, k => { if (!stop) p.textContent = `Shrinking ${f.name}: ${Math.round(k * 100)}%. Keep this page open.`; }); if (made[i]) pics[i].className = 'ok'; bar.style.width = `${++done / n * 95}%`; if (!stop) h.textContent = `Adding ${many(n)}: ${done} done`; return; }
      const bytes = new Uint8Array(await f.arrayBuffer()), when = taken(bytes, f), id = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].slice(0, 3).map(x => x.toString(16).padStart(2, '0')).join(''), small = await shrink(f, bytes);
      pics[i].src = URL.createObjectURL(small); if (stop) return;
      const name = `${when.slice(0, 3).join('-')}-${when.slice(3).join('')}-${id}`, img = `media/photos/${name}.${small.type === 'image/webp' ? 'webp' : 'jpg'}`, { sha } = await api('blobs', { content: await b64(small), encoding: 'base64' });
      made[i] = [{ path: img, mode: '100644', type: 'blob', sha }, { path: `content/photos/${name}.toml`, mode: '100644', type: 'blob', content: `image = ["/${img}"]\ntitle = ""\ndate = ${when.slice(0, 3).join('-')}\nhidden = false\nkind = "Photograph"\nadded = "${new Date().toISOString().slice(0, 19)}"\n` }]; pics[i].className = 'ok';
    } catch (e) { if (e.status || /connection/.test(e.message)) throw e; lost.push(e.why ? `${f.name} (${e.why})` : f.name); pics[i].className = 'bad'; console.warn(f.name, e); }
    bar.style.width = `${++done / n * 95}%`; if (!stop) h.textContent = `Adding ${many(n)}: ${done} done`;
  };
  try {
    let at = 0; await Promise.all([0, 1, 2].map(async () => { while (at < n && !stop) await one(at++); })); if (stop) return;
    const tree = [...new Map(made.filter(Boolean).flat().map(t => [t.path, t])).values()], k = tree.filter(t => t.path.endsWith('.toml')).length; if (!k) throw Error(lost.length ? `These couldn't be added: ${lost.join(', ')}.` : 'None of those files could be opened.');
    btn.hidden = true; await commit(tree, `Add ${many(k)}`); ok = true; bar.style.width = '100%'; h.textContent = `${many(k)} added`; p.textContent = `On your site in about 3 minutes.${lost.length ? ` These couldn't be added: ${lost.join(', ')}.` : ''}`; btn.textContent = 'Done';
  } catch (e) { h.textContent = 'Nothing was added'; p.textContent = `${e.message} Your files are safe on your device.`; btn.textContent = 'Close'; }
  finally { busy = false; removeEventListener('beforeunload', warn); lock?.release?.(); btn.hidden = false; btn.className = ''; btn.onclick = () => ok ? location.reload() : d.remove(); }
};
})();
