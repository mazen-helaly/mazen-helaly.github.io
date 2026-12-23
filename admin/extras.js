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

// Add photos: one button, pick as many as you like, done. Each photo becomes its own entry, dated from when it was taken.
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
.addd{width:min(560px,calc(100vw - 24px));max-height:calc(100dvh - 40px);padding:22px;border:0;border-radius:18px;background:#fff;color:#1c1614;font:16px/1.45 system-ui,sans-serif;overflow:auto}
.addd::backdrop{background:#0009}.addd h2{margin:0 0 4px;font-size:20px}.addd p{margin:0 0 14px;color:#5a504a}.addd .bar{height:8px;border-radius:4px;background:#eee;overflow:hidden;margin-bottom:14px}.addd .bar i{display:block;height:100%;width:0;background:#8b1d2a;transition:width .3s}
.addd .g{display:grid;grid-template-columns:repeat(auto-fill,minmax(76px,1fr));gap:6px;margin-bottom:16px}.addd .g img{width:100%;aspect-ratio:1;object-fit:cover;border-radius:8px;opacity:.4;transition:opacity .3s;background:#eee}.addd .g img.ok{opacity:1}.addd .g img.bad{outline:3px solid #c0392b;outline-offset:-3px}
.addd button{position:sticky;bottom:0;box-shadow:0 0 0 8px #fff;width:100%;height:48px;border:0;border-radius:12px;background:#8b1d2a;color:#fff;font:600 16px system-ui,sans-serif;cursor:pointer}.addd button.quiet{background:#eee;color:#1c1614}
/* Tag a batch: this bar appears once some photos are ticked. The name of each photo's file rides along in the list, out of sight. */
[role=row] code,[role=option] code,[role=gridcell] code{display:none}
.tagp{position:fixed;z-index:51;left:50%;bottom:calc(20px + env(safe-area-inset-bottom));transform:translateX(-50%);display:none;align-items:center;gap:8px;max-width:calc(100vw - 20px);padding:8px 8px 8px 18px;border-radius:18px;background:#1c1614;color:#fff;font:500 15px/1.2 system-ui,sans-serif;box-shadow:0 10px 30px -8px #0008;white-space:nowrap}.tagp.on{display:flex}.tagp button{height:44px;padding:0 16px;border:0;border-radius:12px;background:#fff;color:#1c1614;font:600 15px system-ui,sans-serif;cursor:pointer}.tagp[data-busy] button{opacity:.5;pointer-events:none}.tagp.on~.addp{display:none}
/* Insert > Photos or files does the same job with fewer boxes to fill in. */
[role=toolbar] button[aria-label=Image]{display:none!important}
/* Lines in a poem sit as close together here as they do on the site. */
body:has(button[value=Poem][aria-checked=true]) .lexical-root :is(p,blockquote){margin-block:0!important}`; document.head.append(css);

const add = Object.assign(document.createElement('button'), { className: 'addp', type: 'button', innerHTML: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Add photos' });
const pick = Object.assign(document.createElement('input'), { type: 'file', multiple: true, hidden: true });
// iPhones turn their own photo format into JPEG if you only ask for JPEG. Everything else gets the full list.
pick.accept = /iP(hone|ad|od)/.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1 ? 'image/jpeg,image/png,image/webp' : 'image/*,.heic,.heif';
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
      const old = await r.text(), line = `kind = "${kind}"`; return { path, mode: '100644', type: 'blob', content: /^kind\s*=.*$/m.test(old) ? old.replace(/^kind\s*=.*$/m, line) : `${old.replace(/\s*$/, '')}\n${line}\n` };
    }));
    await commit(tree, `Tag ${names.length} photo${names.length === 1 ? '' : 's'} as ${kind.toLowerCase()}`); label.textContent = 'Done. On your site in about 3 minutes.'; setTimeout(() => location.reload(), 1600);
  } catch (err) { label.textContent = `Nothing changed. ${err.message}`; setTimeout(() => { delete tag.dataset.busy; }, 5000); }
};
// Shown once you're signed in, and hidden while you're writing or a box is open.
setInterval(() => add.classList.toggle('on', !!token() && !/\/(new|entries)\b/.test(location.hash) && !document.querySelector('dialog[open]')), 400);

pick.onchange = async () => {
  const files = [...pick.files]; pick.value = ''; if (!files.length) return;
  const n = files.length, many = k => `${k} photo${k === 1 ? '' : 's'}`, d = document.createElement('dialog'); d.className = 'addd';
  d.innerHTML = `<h2></h2><p>Keep this page open.</p><div class="bar"><i></i></div><div class="g"></div><button type="button" class="quiet">Cancel</button>`; document.body.append(d);
  const [h, p, bar, grid, btn] = ['h2', 'p', '.bar i', '.g', 'button'].map(q => d.querySelector(q)); let stop = false, busy = true, lock; h.textContent = `Adding ${many(n)}`; btn.onclick = () => { stop = true; d.close(); d.remove(); }; d.addEventListener('cancel', e => busy && e.preventDefault()); d.showModal();
  const warn = e => busy && e.preventDefault(); addEventListener('beforeunload', warn); try { lock = await navigator.wakeLock?.request('screen'); } catch { /* fine without it */ }
  const pics = files.map(() => grid.appendChild(new Image())), made = Array(n), lost = []; let done = 0, ok = false;
  const one = async i => {
    const f = files[i]; try {
      const bytes = new Uint8Array(await f.arrayBuffer()), when = taken(bytes, f), id = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].slice(0, 3).map(x => x.toString(16).padStart(2, '0')).join(''), small = await shrink(f, bytes);
      pics[i].src = URL.createObjectURL(small); if (stop) return;
      const name = `${when.slice(0, 3).join('-')}-${when.slice(3).join('')}-${id}`, img = `media/photos/${name}.${small.type === 'image/webp' ? 'webp' : 'jpg'}`, { sha } = await api('blobs', { content: await b64(small), encoding: 'base64' });
      made[i] = [{ path: img, mode: '100644', type: 'blob', sha }, { path: `content/photos/${name}.toml`, mode: '100644', type: 'blob', content: `image = ["/${img}"]\ntitle = ""\ndate = ${when.slice(0, 3).join('-')}\nhidden = false\nkind = "Photograph"\nadded = "${new Date().toISOString().slice(0, 19)}"\n` }]; pics[i].className = 'ok';
    } catch (e) { if (e.status || /connection/.test(e.message)) throw e; lost.push(f.name); pics[i].className = 'bad'; console.warn(f.name, e); }
    bar.style.width = `${++done / n * 95}%`; if (!stop) h.textContent = `Adding ${many(n)}: ${done} done`;
  };
  try {
    let at = 0; await Promise.all([0, 1, 2].map(async () => { while (at < n && !stop) await one(at++); })); if (stop) return;
    const tree = [...new Map(made.filter(Boolean).flat().map(t => [t.path, t])).values()], k = tree.length / 2; if (!k) throw Error('None of those files could be opened as photos.');
    btn.hidden = true; await commit(tree, `Add ${many(k)}`); ok = true; bar.style.width = '100%'; h.textContent = `${many(k)} added`; p.textContent = `On your site in about 3 minutes.${lost.length ? ` These couldn't be opened: ${lost.join(', ')}.` : ''}`; btn.textContent = 'Done';
  } catch (e) { h.textContent = 'Nothing was added'; p.textContent = `${e.message} Your photos are safe on your device.`; btn.textContent = 'Close'; }
  finally { busy = false; removeEventListener('beforeunload', warn); lock?.release?.(); btn.hidden = false; btn.className = ''; btn.onclick = () => ok ? location.reload() : d.remove(); }
};
})();
