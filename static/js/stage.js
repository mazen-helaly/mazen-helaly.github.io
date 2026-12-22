// The 3D stage. One renderer draws the same model twice: as a CAD line drawing on the
// left of the split, and as lit, solid parts on the right.
import * as THREE from '../vendor/three.module.min.js';
import { RoomEnvironment } from '../vendor/RoomEnvironment.js';
import { OrbitControls } from '../vendor/OrbitControls.js';

const CAD = 2, REAL = 1;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

async function unpack(b64) {
  const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  const buf = await new Response(stream).arrayBuffer();
  const n = new Uint32Array(buf, 0, 1)[0];
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  return { head, buf, base: 4 + n };
}

const MODELS = {
  arcade: {
    load: () => import('../models/arcade.js'),
    zUp: true, target: [2, -48, 56], size: 292, spread: .62,
    view: [0.50, -0.80, 0.40],
    floor: 0,
    live: { on: 'display', w: 72.53, h: 72.53, at: [0.0, 19.7, 85.78], tilt: 1.2043 },
    explode: { tub: [0.0, 0.0, -36.0], hood: [0.0, 0.0, 76.0], bezel: [0.0, -52.3, 20.1], back: [0.0, 120.0, 0.0], bar_top: [0.0, 4.5, -1.7], bar_low: [0.0, 4.5, -1.7], guide: [0.0, 64.0, 0.0], cartridge: [60.0, 0.0, 0.0], pad_shell: [0.0, -79.7, 47.8], pad_base: [0.0, -75.0, 0.0], display: [0.0, -29.9, 11.5], computer: [0.0, -13.4, 5.2], battery: [0.0, 0.0, 0.0], speaker: [0.0, 60.0, 0.0], reader: [0.0, 84.0, 0.0], fan: [0.0, 92.0, 0.0], hub: [0.0, 76.0, 0.0], power_switch: [0.0, 89.6, 0.0], encoder: [0.0, -76.9, 19.1], stick_base: [0.0, -77.2, 22.3], stick: [0.0, -86.7, 119.4], stick_shaft: [0.0, -86.7, 119.4], punch_body: [0.0, -82.1, 73.3], punch_cap: [0.0, -83.9, 91.6], block_body: [0.0, -82.1, 73.3], block_cap: [0.0, -83.9, 91.6], start_body: [0.0, -82.1, 73.3], start_cap: [0.0, -83.9, 91.6], box_feet: [0.0, 0.0, -60.0], pad_feet: [0.0, -75.0, -22.4], hood_screws: [0.0, 0.0, -76.0], bar_top_screws: [0.0, 14.9, -5.7], bar_low_screws: [0.0, 14.9, -5.7], guide_screws: [0.0, 49.6, 0.0], back_screws: [0.0, 148.0, 0.0], pad_screws: [0.0, -75.0, -36.0], stick_bolts: [0.0, -82.4, 75.6] },
    mats: { c2f64a0: { color: 0x2f64a0, roughness: 0.5 }, cefe5cf: { color: 0xefe5cf, roughness: 0.5 }, cd8452e: { color: 0xd8452e, roughness: 0.5 }, c24282f: { color: 0x24282f, roughness: 0.5 }, c3f8f56: { color: 0x3f8f56, roughness: 0.5 }, c6b7079: { color: 0x6b7079, roughness: 0.5 }, c565b64: { color: 0x565b64, roughness: 0.5 }, c5d626b: { color: 0x5d626b, roughness: 0.5 }, c575c65: { color: 0x575c65, roughness: 0.5 }, c2f8f5a: { color: 0x2f8f5a, roughness: 0.5 }, c8d939d: { color: 0x8d939d, roughness: 0.5 }, cb9bec6: { color: 0xb9bec6, roughness: 0.5 }, c2f6fd0: { color: 0x2f6fd0, roughness: 0.5 }, c4c8bea: { color: 0x4c8bea, roughness: 0.5 }, c2f9e5f: { color: 0x2f9e5f, roughness: 0.5 }, c46bd7a: { color: 0x46bd7a, roughness: 0.5 }, c767c87: { color: 0x767c87, roughness: 0.5 }, cc4c8ce: { color: 0xc4c8ce, roughness: 0.32, metalness: 0.8 } },
  },
  sumobot: {
    load: () => import('../models/sumobot.js'),
    zUp: true, target: [0, 34, 30], size: 250,
    view: [-0.62, 0.72, 0.40],
    floor: 0,
    explode: { deck: [0, 0, 52], hanger: [0, 8, 34], top: [0, 0, 96], optB: [0, 0, 80], wheelR: [82, 0, 6], wheelL: [-82, 0, 6], drive: [0, 0, 26], elec: [0, 0, 10], low: [0, 0, -34], door: [0, -58, 0] },
    mats: {
      tub: { color: 0x1c1d1f, roughness: .58 }, tub2: { color: 0x1c1d1f, roughness: .58 }, deck: { color: 0x232527, roughness: .56 }, deck2: { color: 0x232527, roughness: .56 },
      wheel: { color: 0x3f6fae, roughness: .5 }, tyre: { color: 0x101112, roughness: .92 }, metal: { color: 0xb8bcc0, metalness: .85, roughness: .34 },
      black: { color: 0x2b2d30, roughness: .6 }, red: { color: 0xc23b2a, roughness: .5 }, lipo: { color: 0x2b3f7a, roughness: .45 }, bank: { color: 0xeceae4, roughness: .3 },
      pcb: { color: 0x1f6b45, roughness: .5 }, purple: { color: 0x5b3b9a, roughness: .5 }, qtr: { color: 0xb5332a, roughness: .5 },
    },
  },
  inkframe: {
    load: () => import('../models/inkframe.js'),
    zUp: false, target: [0, 0, -14], size: 400,
    view: [0.52, 0.16, 0.84],
    floor: null, screen: true,
    explode: { Rails: [0, 0, 74], Panel: [0, 0, 24], Backer: [0, 0, -34], Hanger: [0, 0, -78], Stand: [0, 0, -78], Pod: [0, 0, -92], Electronics: [0, 0, -132], 'Pod cover': [0, 0, -190] },
    mats: { walnut: { color: 0x6b452b, roughness: .68 }, petgcf: { color: 0x2b2e31, roughness: .74 }, petghf: { color: 0x59646c, roughness: .55 }, clear: { color: 0xb9ccc6, roughness: .3, transparent: true, opacity: .62 } },
  },
};

export class Stage {
  constructor(host, name, opts = {}) {
    this.host = host; this.cfg = MODELS[name];
    this.o = Object.assign({ split: 0, orbit: false, centre: [.5, .5], fill: .8, sway: true, cadFill: 0x24407c, cadLine: 0xc6d6ff, dpr: 1.75 }, opts);
    this.split = this.o.split; this.ex = 0; this.exTo = 0; this.t0 = performance.now(); this.yaw = 0;
  }

  async start() {
    const mod = await this.cfg.load();
    const { head, buf, base } = await unpack(mod.default);
    const r = this.r = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    r.setClearColor(0, 0); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.06;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.autoClear = false;
    r.domElement.setAttribute('aria-hidden', 'true');
    const sc = this.scene = new THREE.Scene(), S = this.cfg.size;
    const pm = new THREE.PMREMGenerator(r); sc.environment = pm.fromScene(new RoomEnvironment(), .04).texture; sc.environmentIntensity = .42; pm.dispose();
    const root = this.root = new THREE.Group(); if (this.cfg.zUp) root.rotation.x = -Math.PI / 2; sc.add(root);
    const s = head.s, cad = new THREE.MeshBasicMaterial({ toneMapped: false, color: this.o.cadFill, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2, transparent: true, opacity: .9, side: THREE.DoubleSide });
    const line = new THREE.LineBasicMaterial({ toneMapped: false, color: this.o.cadLine, transparent: true, opacity: .9 });
    const mats = {}, groups = this.groups = {};
    const mat = k => mats[k] || (mats[k] = new THREE.MeshStandardMaterial(Object.assign({ roughness: .6, metalness: 0, side: THREE.DoubleSide }, this.cfg.mats[k] || { color: new THREE.Color(k) })));
    for (const p of head.parts) {
      const g = groups[p.g] || (groups[p.g] = new THREE.Group()); if (!g.parent) root.add(g);
      const q = new Int16Array(buf, base + p.p[0], p.p[1]), pos = new Float32Array(q.length); for (let i = 0; i < q.length; i++) pos[i] = q[i] * s;
      const T = p.b ? Uint32Array : Uint16Array, geo = new THREE.BufferGeometry(), pa = new THREE.BufferAttribute(pos, 3);
      geo.setAttribute('position', pa);
      geo.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new Int8Array(buf, base + p.n[0], p.n[1]), 4), 3, 0, true));
      geo.setIndex(new THREE.BufferAttribute(new T(buf, base + p.i[0], p.i[1]), 1));
      const m = new THREE.Mesh(geo, mat(p.m)); m.castShadow = m.receiveShadow = true; m.layers.set(REAL); g.add(m);
      const c = new THREE.Mesh(geo, cad); c.layers.set(CAD); g.add(c);
      const lg = new THREE.BufferGeometry(); lg.setAttribute('position', pa); lg.setIndex(new THREE.BufferAttribute(new T(buf, base + p.e[0], p.e[1]), 1));
      const l = new THREE.LineSegments(lg, line); l.layers.set(CAD); g.add(l);
    }
    if (this.cfg.screen && this.o.screen) {
      const tx = await new THREE.TextureLoader().loadAsync(this.o.screen); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8;
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(268.3, 203.1), new THREE.MeshStandardMaterial({ map: tx, roughness: .95 })); pl.position.set(3.75, -1.05, -1.6); pl.layers.set(REAL); pl.receiveShadow = true;
      groups.Panel.add(pl);
    }
    if (this.cfg.live && this.o.live) {
      const L = this.cfg.live, tx = this.live = new THREE.CanvasTexture(this.o.live); tx.colorSpace = THREE.SRGBColorSpace; tx.magFilter = THREE.NearestFilter; tx.minFilter = THREE.LinearFilter; tx.generateMipmaps = false;
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(L.w, L.h), new THREE.MeshBasicMaterial({ map: tx, toneMapped: false })); pl.position.set(...L.at); pl.rotation.x = L.tilt; pl.layers.set(REAL); (groups[L.on] || root).add(pl);
    }
    const key = new THREE.DirectionalLight(0xfff1dc, 2.7); key.position.set(-S * .9, S * 1.5, S * .75); key.castShadow = true; key.shadow.mapSize.set(1536, 1536); key.shadow.radius = 5; key.shadow.normalBias = .6;
    const c = key.shadow.camera; c.left = c.bottom = -S; c.right = c.top = S; c.near = 1; c.far = S * 5; key.layers.enableAll(); sc.add(key);
    const rim = new THREE.DirectionalLight(0xbfd4ff, 1.5); rim.position.set(S, S * .5, -S * 1.2); rim.layers.enableAll(); sc.add(rim);
    if (this.cfg.floor !== null) { const f = new THREE.Mesh(new THREE.PlaneGeometry(S * 8, S * 8), new THREE.ShadowMaterial({ opacity: .42 })); f.rotation.x = -Math.PI / 2; f.position.y = this.cfg.floor - .3; f.receiveShadow = true; f.layers.set(REAL); sc.add(f); this.floor = f; }
    this.cam = new THREE.PerspectiveCamera(24, 1, 10, 6000);
    const t = this.cfg.target; this.target = this.cfg.zUp ? new THREE.Vector3(t[0], t[2], -t[1]) : new THREE.Vector3(...t);
    const v = this.cfg.view; this.dir = (this.cfg.zUp ? new THREE.Vector3(v[0], v[2], -v[1]) : new THREE.Vector3(...v)).normalize();
    this.host.append(r.domElement);
    this.resize();
    if (this.o.orbit) {
      const k = this.ctl = new OrbitControls(this.cam, r.domElement); k.target.copy(this.target); k.enablePan = false; k.enableZoom = false; k.enableDamping = true; k.dampingFactor = .08; k.maxPolarAngle = this.cfg.floor !== null ? 1.5 : 3; k.update();
      r.domElement.style.touchAction = 'pan-y'; k.addEventListener('change', () => this.kick()); k.addEventListener('start', () => { this.touched = true; });
    }
    this.ro = new ResizeObserver(() => { this.resize(); this.kick(); }); this.ro.observe(this.host);
    this.io = new IntersectionObserver(e => { this.vis = e[0].isIntersecting; if (this.vis) this.kick(); }); this.io.observe(this.host); this.vis = true;
    this.frame(performance.now()); this.host.classList.add('live');
    return this;
  }

  place(yaw) {
    const S = this.cfg.size, w = this.w, h = this.h, tan = Math.tan(this.cam.fov * Math.PI / 360);
    const need = S * (1 + (this.cfg.spread || .55) * this.ex) / this.o.fill, dist = Math.max(need / 2 / tan * (this.o.hfit || .78), need / 2 / tan / (w / h) * (this.o.wfit || 1));
    this.dist = dist;
    if (this.ctl && this.touched) { const d = this.cam.position.clone().sub(this.target).setLength(dist); this.cam.position.copy(this.target).add(d); return; }
    const d = this.dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    this.cam.position.copy(this.target).addScaledVector(d, dist); this.cam.lookAt(this.target);
  }

  resize() {
    this.w = Math.max(1, this.host.clientWidth); this.h = Math.max(1, this.host.clientHeight);
    this.r.setPixelRatio(Math.min(this.o.dpr, devicePixelRatio || 1)); this.r.setSize(this.w, this.h, false);
    const c = typeof this.o.centre === 'function' ? this.o.centre(this.w, this.h) : this.o.centre;
    if (this.o.fillFn) this.o.fill = this.o.fillFn(this.w, this.h);
    this.cam.aspect = this.w / this.h; this.cam.setViewOffset(this.w, this.h, (.5 - c[0]) * this.w, (.5 - c[1]) * this.h, this.w, this.h); this.cam.updateProjectionMatrix();
  }

  setSplit(v) { this.split = v; this.kick(); }
  setExplode(v) { this.exTo = v; this.kick(); }
  kick() { if (!this.raf && this.vis) this.raf = requestAnimationFrame(t => { this.raf = 0; this.frame(t); }); }

  frame(t) {
    let more = false;
    if (Math.abs(this.ex - this.exTo) > .001) { this.ex += (this.exTo - this.ex) * (reduced.matches ? 1 : .14); more = true; } else this.ex = this.exTo;
    for (const k in this.groups) { const e = this.cfg.explode[k]; if (e) this.groups[k].position.set(e[0], e[1], e[2]).multiplyScalar(this.ex); }
    if (this.floor) this.floor.position.y = this.cfg.floor - .3 - 36 * this.ex;
    const sway = this.o.sway && !reduced.matches && !this.touched;
    if (sway) { this.yaw = Math.sin((t - this.t0) / 5200) * .34; more = true; }
    if (this.live && !reduced.matches) more = true;
    this.place(this.yaw);
    if (this.ctl) { if (!this.touched) this.ctl.target.copy(this.target); if (this.ctl.update()) more = true; }
    this.draw(); if (more) this.kick();
  }

  draw() {
    const { r, w, h, cam } = this, x = Math.round(w * this.split); if (this.live) this.live.needsUpdate = true;
    r.setScissorTest(false); r.clear(); r.setScissorTest(true);
    if (x > 0) { r.setScissor(0, 0, x, h); r.shadowMap.autoUpdate = false; cam.layers.set(CAD); r.render(this.scene, cam); }
    if (x < w) { r.setScissor(x, 0, w - x, h); r.shadowMap.autoUpdate = true; cam.layers.set(REAL); r.render(this.scene, cam); }
  }
}
