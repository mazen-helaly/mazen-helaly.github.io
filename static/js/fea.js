// 3D views for the bed page: the whole-frame FEA and the six test beams.
// Every colour and movement comes from solved results in ../models, not from a drawing.
import * as THREE from '../vendor/three.module.min.js';
import { OrbitControls } from '../vendor/OrbitControls.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const JET = [[0, [28, 44, 190]], [.22, [24, 160, 232]], [.42, [40, 204, 150]], [.6, [150, 218, 52]], [.78, [250, 214, 30]], [.9, [244, 120, 24]], [1, [214, 32, 30]]];
export const jet = t => { t = Math.min(1, Math.max(0, t)); let i = 1; while (i < JET.length - 1 && t > JET[i][0]) i++; const [a, p] = JET[i - 1], [b, q] = JET[i], k = (t - a) / (b - a); return p.map((v, j) => Math.round(v + (q[j] - v) * k)); };
const ramp = () => { const n = 256, d = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { d.set(jet(Math.floor(i / n * 18) / 17), i * 4); d[i * 4 + 3] = 255; } const t = new THREE.DataTexture(d, n, 1); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };

async function unpack(mod) {
  const bytes = Uint8Array.from(atob((await mod).default), c => c.charCodeAt(0));
  const buf = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const n = new Uint32Array(buf, 0, 1)[0], head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), get = k => { const a = head.a[k], o = 4 + n + a.o; if (a.t) return new Uint16Array(buf.slice(o, o + a.n * 2)); const q = new Int16Array(buf.slice(o, o + a.n * 2)), f = new Float32Array(a.n); for (let i = 0; i < a.n; i++) f[i] = q[i] * a.s; return f; };
  return { head, get };
}

class View {
  constructor(host, { target, size, dir, fov = 26, hfit = 1, polar = 1.5, shadows = true }) {
    this.host = host; this.size = size; this.hfit = hfit; this.dir = new THREE.Vector3(dir[0], dir[2], -dir[1]).normalize(); this.target = new THREE.Vector3(target[0], target[2], -target[1]);
    const r = this.r = new THREE.WebGLRenderer({ antialias: true, alpha: true }); r.setClearColor(0, 0); r.shadowMap.enabled = shadows; r.shadowMap.type = THREE.PCFSoftShadowMap; r.domElement.setAttribute('aria-hidden', 'true');
    this.scene = new THREE.Scene(); this.root = new THREE.Group(); this.root.rotation.x = -Math.PI / 2; this.scene.add(this.root, new THREE.HemisphereLight(0xffffff, 0xcfc9c0, 2.5));
    const k = this.key = new THREE.DirectionalLight(0xfff4e6, 1.7), S = size; k.position.copy(this.target).add(new THREE.Vector3(S * .5, S * 1.1, S * .35)); k.target.position.copy(this.target); k.castShadow = shadows; k.shadow.mapSize.set(1536, 1536); k.shadow.radius = 9; k.shadow.intensity = .55; k.shadow.bias = -.0006; k.shadow.normalBias = S * .002; Object.assign(k.shadow.camera, { left: -S, right: S, top: S, bottom: -S, near: S * .05, far: S * 3 }); this.scene.add(k, k.target);
    this.cam = new THREE.PerspectiveCamera(fov, 1, size / 60, size * 20); host.append(r.domElement); r.domElement.style.touchAction = 'pan-y';
    const c = this.ctl = new OrbitControls(this.cam, r.domElement); c.target.copy(this.target); c.enablePan = c.enableZoom = false; c.enableDamping = true; c.dampingFactor = .09; c.maxPolarAngle = polar; c.addEventListener('change', () => this.kick()); c.addEventListener('start', () => { this.held = true; });
    new ResizeObserver(() => { this.fit(); this.kick(); }).observe(host); new IntersectionObserver(e => { this.vis = e[0].isIntersecting; this.kick(); }).observe(host); this.vis = true; this.fit(); this.t0 = performance.now(); this.kick();
  }
  fit() {
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight), t = Math.tan(this.cam.fov * Math.PI / 360), d = Math.max(this.size / 2 / t / (w / h), this.size / 2 / t * this.hfit);
    this.r.setPixelRatio(Math.min(1.75, devicePixelRatio || 1)); this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.d = d;
    const v = this.held ? this.cam.position.clone().sub(this.target).setLength(d) : this.dir.clone().multiplyScalar(d); this.cam.position.copy(this.target).add(v); this.cam.lookAt(this.target);
  }
  kick() { if (!this.raf && this.vis) this.raf = requestAnimationFrame(t => { this.raf = 0; this.frame(t); }); }
  frame(t) {
    if (!this.held && !reduced) { const a = Math.sin((t - this.t0) / 5600) * .22; this.cam.position.copy(this.target).add(this.dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), a).multiplyScalar(this.d)); this.cam.lookAt(this.target); this.kick(); }
    this.ctl.update(); this.tick?.(t); this.r.render(this.scene, this.cam);
  }
  box(x0, x1, y0, y1, z0, z1, mat) { const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat); m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); m.castShadow = m.receiveShadow = true; this.root.add(m); return m; }
}
const solid = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: .75, ...o });
const mesh = (p, t, mat) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setIndex(new THREE.BufferAttribute(t, 1)); const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; return m; };

export async function frame(host, onchange) {
  const { head, get } = await unpack(import('../models/fea-bed.js')), v = new View(host, { target: [1180, 620, 60], size: 2750, dir: [.66, .95, .66], hfit: .59, shadows: false, fov: 20 });
  const map = ramp(), mat = new THREE.MeshLambertMaterial({ map, flatShading: true, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: .32 }), pale = new THREE.MeshLambertMaterial({ color: 0xc9cccf, flatShading: true }), ghost = new THREE.LineBasicMaterial({ color: 0x9aa0a6, transparent: true, opacity: .75 });
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(1500, 620), new THREE.MeshBasicMaterial({ color: 0xe4d8c6, side: THREE.DoubleSide })); wall.rotation.set(Math.PI / 2, Math.PI / 2, 0); wall.position.set(-6, 590, 200); v.root.add(wall);
  const grid = new THREE.GridHelper(3000, 12, 0xd9ccb8, 0xe9e0d1); grid.rotation.x = Math.PI / 2; grid.position.set(1100, 600, 0); v.root.add(grid);
  const push = new THREE.Group(), red = new THREE.MeshBasicMaterial({ color: 0xc23a2b }), rod = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 1, 12), red), tip = new THREE.Mesh(new THREE.ConeGeometry(34, 90, 20), red); rod.rotation.x = Math.PI / 2; tip.rotation.x = -Math.PI / 2; push.add(rod, tip); v.root.add(push);
  const EX = 45, TOP = 80; let kg = 150;
  const p = get('p'), d = get('d'), str = get('s'), t = get('t'), q = new Float32Array(p), uv = new Float32Array(str.length * 2), m = mesh(q, t, mat), c = head; m.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); v.root.add(m);
  const g0 = new THREE.BufferGeometry(); g0.setAttribute('position', new THREE.BufferAttribute(p, 3)); g0.setIndex(new THREE.BufferAttribute(t, 1)); v.root.add(new THREE.LineSegments(new THREE.EdgesGeometry(g0, 40), ghost));
  const post = (x, y, a, b, h) => { const k = new THREE.Mesh(new THREE.BoxGeometry(a, b, h), pale); k.position.set(x, y, h / 2); v.root.add(k); }, under = 235 - c.d; for (const y of [230, 950]) { post(c.leg, y, 60, 40, under - 50); post(c.leg, y, 95, 75, 8); } post(100, 590, 50, 50, under);
  const draw = () => {
    const f = kg / 150; for (let i = 0; i < p.length; i++) q[i] = p[i] + d[i] * f * EX; for (let i = 0; i < str.length; i++) { uv[i * 2] = Math.min(.998, str[i] * f / TOP); uv[i * 2 + 1] = .5; }
    m.geometry.attributes.position.needsUpdate = m.geometry.attributes.uv.needsUpdate = true;
    const len = 60 + 260 * f, z = c.corner[2] + 30 + c.cd[2] * f * EX; push.position.set(c.corner[0], c.corner[1], z); push.visible = kg > 0; tip.position.z = 45; rod.scale.y = len; rod.position.z = 90 + len / 2; v.kick();
    onchange({ kg, dip: c.dip * f, peak: c.peak * f, foot: Math.max(...c.legs) * f, wall: c.wall * f });
  };
  return { v, set: w => { kg = w; draw(); }, top: TOP, ex: EX };
}

export async function beams(host, labels) {
  const { head, get } = await unpack(import('../models/fea-beams.js')), n = head.beams.length, gap = 40, v = new View(host, { target: [96, 6, -14], size: 345, dir: [.95, .42, .5], hfit: .66, shadows: false, polar: 2.2, fov: 20 });
  const map = ramp(), mat = new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide, flatShading: true, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: .32 }), dark = new THREE.MeshLambertMaterial({ color: 0x3a3d41 }), line = new THREE.LineBasicMaterial({ color: 0x55595e }), steel = new THREE.MeshLambertMaterial({ color: 0x777d83 }), red = new THREE.MeshLambertMaterial({ color: 0xc23a2b });
  const blk = new THREE.Mesh(new THREE.BoxGeometry(26, gap * n + 6, 44), dark); blk.position.set(-13, 0, 0); v.root.add(blk);
  const EX = 2, B = head.beams.map((b, i) => {
    const k = b.id, p = get(k + 'p'), t = get(k + 't'), q = new Float32Array(p), uv = new Float32Array(p.length / 3 * 2), m = mesh(q, t, mat), g = new THREE.Group(); m.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.position.y = (i - (n - 1) / 2) * gap; g.add(m);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 1, 10), steel), w = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 15, 24), red), str = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]), line); w.rotation.x = Math.PI / 2; g.add(rod, w, str); v.root.add(g);
    return { ...b, p, q, uv, m, rod, w, str, u0: get(k + 'u0'), u1: get(k + 'u1'), s0: get(k + 's0'), s1: get(k + 's1') };
  });
  const set = (kg, off) => {
    const P = kg * 9.81, M = P * off, TOP = 6, out = [];
    for (const b of B) {
      for (let i = 0; i < b.p.length; i++) b.q[i] = b.p[i] + (b.u0[i] * P + b.u1[i] * M) * EX;
      let mx = 0; for (let i = 0; i < b.uv.length / 2; i++) { const j = i * 6, a = [0, 1, 2, 3, 4, 5].map(c => b.s0[j + c] * P + b.s1[j + c] * M), vm = Math.sqrt(.5 * ((a[0] - a[1]) ** 2 + (a[1] - a[2]) ** 2 + (a[2] - a[0]) ** 2) + 3 * (a[3] ** 2 + a[4] ** 2 + a[5] ** 2)); b.uv[i * 2] = Math.min(.998, vm / TOP); b.uv[i * 2 + 1] = .5; if (b.p[i * 3] > 12 && b.p[i * 3] < 180) mx = Math.max(mx, vm); }
      b.m.geometry.attributes.position.needsUpdate = b.m.geometry.attributes.uv.needsUpdate = true;
      const dz = (b.tip[0][2] * P + b.tip[1][2] * M), th = b.tip[0][3] * P + b.tip[1][3] * M, y = off * Math.cos(th * EX), z = dz * EX + off * Math.sin(th * EX);
      b.rod.visible = off > 0; b.rod.scale.y = Math.max(.01, off); b.rod.position.set(188, y / 2, (dz * EX + z) / 2); b.rod.rotation.x = Math.atan2(z - dz * EX, y); b.str.position.set(188, y, z); b.str.scale.z = 26; b.w.position.set(188, y, z - 33); b.w.scale.setScalar(.55 + kg * .9);
      const dip = b.dip * kg / .5, tw = b.twist * kg / .5 * off / 30; out.push({ id: b.id, dip, twist: tw, drop: dip + off * Math.sin(tw * Math.PI / 180), peak: mx }); // read-outs use the finer mesh, as in the table
    }
    v.kick(); return out;
  };
  return { v, set };
}
