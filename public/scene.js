// 1인칭 복도 렌더러(three.js r188, v/LICENSE-three.txt). 실제 3D 공간에 횃불 조명·그림자·질감을 주고,
// 걷기·몸 돌리기·문 열림·상황 소품을 움직인다. 단위: 미터. 복도 반폭 HW, 높이 HT, 한 칸 CL. S.camZ·S.end는 칸 수.
import * as T from './v/three.module.min.js';
import { GLTFLoader } from './v/GLTFLoader.js';
import { clone as skClone } from './v/SkeletonUtils.js';

const HW = 2, HT = 3.2, CL = 2.6, EYE = 1.55, PD = 3.3, LEN = 16, FOG = 0x07080c, GOLD = 0xe2c275, GREEN = 0x46d39a;
const THEMES = [[58, 96, 100], [98, 64, 100], [126, 94, 56], [64, 80, 128], [78, 108, 66]]; // 복도마다 돌 빛깔
const ease = { io: t => t < .5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t), in: t => t * t, out: t => 1 - (1 - t) * (1 - t), back: t => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2) };
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), R = Math.random, seg = (u, a, b) => clamp((u - a) / (b - a)); // seg: u가 a~b를 지나는 동안 0→1
const tone = (c, th, k) => c.setRGB(...th.map(v => Math.min(1, v * k / 255)), T.SRGBColorSpace);

// ── 질감(캔버스로 그려 만든다) ─────────────────────────────
function tex(w, h, draw) { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d'), w, h); const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; return t; }
const rep = (t, x, y) => { const c = t.clone(); c.repeat.set(x, y); c.needsUpdate = true; return c; };
const speck = (c, w, h, n, a) => { for (let i = 0; i < n; i++) { c.fillStyle = `rgba(${R() < .5 ? '0,0,0' : '255,255,255'},${R() * a})`; c.fillRect(R() * w, R() * h, 1 + R() * 2, 1 + R() * 2); } };
const stones = (rows, cols, gap) => (c, w, h) => { // 돌·벽돌: 줄마다 어긋나고 낱낱이 밝기가 다르다
  c.fillStyle = '#3c3c3c'; c.fillRect(0, 0, w, h); const bw = w / cols, bh = h / rows;
  for (let r = 0; r < rows; r++) for (let k = -1; k < cols; k++) {
    const x = (k + (r % 2) * .5) * bw + gap, y = r * bh + gap, v = 150 + R() * 50 - 25;
    c.fillStyle = `rgb(${v},${v},${v})`; c.fillRect(x, y, bw - gap * 2, bh - gap * 2);
    c.fillStyle = 'rgba(255,255,255,.14)'; c.fillRect(x, y, bw - gap * 2, 3); c.fillStyle = 'rgba(0,0,0,.2)'; c.fillRect(x, y + bh - gap * 2 - 4, bw - gap * 2, 4);
  }
  speck(c, w, h, 26000, .1);
};
const TX = {
  brick: tex(512, 512, stones(8, 4, 3)), flag: tex(512, 512, stones(2, 2, 5)),
  wood: tex(256, 512, (c, w, h) => { for (let i = 0; i < 5; i++) { const v = 120 + R() * 40; c.fillStyle = `rgb(${v},${v * .72},${v * .44})`; c.fillRect(i * w / 5, 0, w / 5, h); c.fillStyle = 'rgba(0,0,0,.5)'; c.fillRect(i * w / 5, 0, 3, h); } for (let i = 0; i < 260; i++) { c.fillStyle = `rgba(0,0,0,${R() * .18})`; c.fillRect(R() * w, R() * h, 1, 30 + R() * 120); } }),
  glow: tex(128, 128, (c, w) => { const g = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); g.addColorStop(0, '#fff'); g.addColorStop(.25, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, w, w); }),
};
// 하늘 그림 여섯 장: -1 밤하늘, 0 구름과 무지개, 1 핏빛 달과 까마귀, 2 빌딩과 네온, 3 떠 있는 성과 용, 4 그냥 하늘
const signTex = i => tex(256, 128, (c, w, h) => { c.fillStyle = ['#12406e', '#7a4a0c', '#0f5a3c'][i] ?? '#0f5a3c'; c.fillRect(0, 0, w, h); c.strokeStyle = c.fillStyle = '#f4fff8'; c.lineWidth = 12; c.lineCap = c.lineJoin = 'round';
  const arrow = (x0, x1, y) => { c.beginPath(); c.moveTo(x0, y); c.lineTo(x1, y); c.moveTo(x1 - 22, y - 22); c.lineTo(x1, y); c.lineTo(x1 - 22, y + 22); c.stroke(); };
  if (i === 0) { arrow(30, 130, 64); c.lineWidth = 8; c.beginPath(); c.moveTo(170, 108); c.lineTo(170, 22); c.stroke(); for (let y = 0; y < 3; y++) for (let x = 0; x < 4; x++) if ((x + y) % 2 === 0) c.fillRect(174 + x * 15, 22 + y * 15, 15, 15); c.lineWidth = 3; c.strokeRect(174, 22, 60, 45); } // 화살표 → 깃발
  else if (i === 1) { for (const k of [0, 1]) { c.beginPath(); c.arc(128, 64, 38, k * Math.PI + .5, k * Math.PI + 2.9); c.stroke(); const a = k * Math.PI + 2.9, x = 128 + 38 * Math.cos(a), y = 64 + 38 * Math.sin(a); c.beginPath(); c.moveTo(x + 16 * Math.cos(a - 2.4), y + 16 * Math.sin(a - 2.4)); c.lineTo(x, y); c.lineTo(x + 16 * Math.cos(a - .6), y + 16 * Math.sin(a - .6)); c.stroke(); } } // 빙글 도는 화살표
  else { c.lineWidth = 9; c.strokeRect(150, 18, 62, 96); c.beginPath(); c.arc(198, 68, 5, 0, 7); c.fill(); c.lineWidth = 12; arrow(28, 136, 64); } // 화살표 → 문
});
const skyTex = i => tex(1024, 512, (c, w, h) => {
  const G = (...cs) => { const g = c.createLinearGradient(0, 0, 0, h); cs.forEach((x, k) => g.addColorStop(k / (cs.length - 1), x)); c.fillStyle = g; c.fillRect(0, 0, w, h); }, blob = (x, y, r, col) => { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }, glow = (x, y, r, col) => { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(x - r, y - r, 2 * r, 2 * r); }, P = (col, ...pts) => { c.fillStyle = col; c.beginPath(); pts.forEach(([x, y], k) => k ? c.lineTo(x, y) : c.moveTo(x, y)); c.fill(); }, cloud = (x, y, k, col) => [[0, 0, 34], [36, 8, 28], [-38, 10, 26], [14, -20, 26], [-16, -14, 22]].forEach(([a, b, r]) => blob(x + a * k, y + b * k, r * k, col));
  const rnd = (n => () => (n = (n * 16807) % 2147483647) / 2147483647)(7 + i * 31 + 99);
  if (i < 0) { G('#050818', '#101c4a', '#2a3a78'); for (let k = 0; k < 260; k++) blob(rnd() * w, rnd() * h, .6 + rnd() * 1.6, `rgba(255,255,255,${.3 + rnd() * .7})`); glow(700, 170, 190, 'rgba(190,210,255,.5)'); blob(700, 170, 46, '#eef2ff'); blob(716, 158, 40, '#101c4a'); }
  // 고른 하늘의 바탕: 빛깔과 별만 그린다. 구름·달·건물 같은 것은 입체 소품(SKY3D)이 맡는다
  const star = n => { for (let k = 0; k < n; k++) blob(rnd() * w, rnd() * 300, .5 + rnd() * 1.2, `rgba(255,255,255,${.4 + rnd() * .6})`); };
  if (i === 0) { G('#2f93ee', '#7fc8ff', '#c8ecff', '#ffe6c4', '#ffc6dc'); }
  if (i === 1) { G('#040102', '#16030a', '#3c0810', '#7a1612', '#b03a18'); glow(512, 200, 400, 'rgba(255,60,30,.45)'); }
  if (i === 2) { G('#02021a', '#100c48', '#40188a', '#c0389a', '#ff8a5a'); star(200); glow(512, 460, 440, 'rgba(255,80,170,.4)'); }
  if (i === 3) { G('#100838', '#34248a', '#7450c0', '#5cc8c4', '#ffdca8'); star(220); }
  if (i === 4) { G('#1f6fd0', '#4f9ff0', '#9fd0f8', '#e4f2fc'); }
});
const plate = n => tex(96, 96, (c, w) => { c.fillStyle = '#12100c'; c.beginPath(); c.arc(w / 2, w / 2, 44, 0, 7); c.fill(); c.strokeStyle = '#e2c275'; c.lineWidth = 5; c.stroke(); c.fillStyle = '#f3dfa6'; c.font = '700 58px Georgia,serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(n, w / 2, w / 2 + 4); });

// ── 만들기 도우미 ─────────────────────────────────────────
// 화풍: d 만화풍 외곽선(기본). a 낮은 해상도·c 로우폴리는 비교용으로 남겨 둠
const LOOK = new URLSearchParams(globalThis.location?.search || '').get('look') || 'd'; // 기본은 d(만화풍 외곽선, 사용자 확정 12/30). look=0이면 뒤처리 없는 원래 3D
const GM = new T.DataTexture(new Uint8Array([70, 150, 255]), 3, 1, T.RedFormat); GM.minFilter = GM.magFilter = T.NearestFilter; GM.needsUpdate = true;
const M = (color, o = {}) => {
  if (LOOK === 'd') { const q = { ...o }; delete q.roughness; delete q.metalness; delete q.flatShading; return new T.MeshToonMaterial({ color, gradientMap: GM, ...q }); }
  const m = new T.MeshStandardMaterial({ color, roughness: .82, ...o });
  if (LOOK === 'c') { if (o.map && color === 0xffffff) m.color.set(o.map.source === TX.wood.source ? 0xb07a44 : 0xb4b8c0); m.map = m.bumpMap = null; m.flatShading = true; m.roughness = 1; m.metalness = 0; }
  return m;
};
const lit = (color, k = 1.6) => M(0x111111, { emissive: color, emissiveIntensity: k, roughness: .4 }); // 스스로 빛나는 면
const put = (g, geo, mat, x = 0, y = 0, z = 0) => { const m = new T.Mesh(geo, typeof mat === 'number' ? M(mat) : mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
const box = (g, w, h, d, mat, x, y, z) => put(g, new T.BoxGeometry(w, h, d), mat, x, y, z);
const cyl = (g, rt, rb, h, mat, x, y, z, seg = 20) => put(g, new T.CylinderGeometry(rt, rb, h, seg), mat, x, y, z);
const sph = (g, r, mat, x, y, z) => put(g, new T.SphereGeometry(r, 28, 18), mat, x, y, z);
const disc = (g, rx, rz, mat, x, z, y = .012) => { const m = put(g, new T.CircleGeometry(1, 40), mat, x, y, z); m.rotation.x = -Math.PI / 2; m.scale.set(rx, rz, 1); m.castShadow = false; return m; };
const halo = (g, color, s, x, y, z, o = 1) => { const sp = new T.Sprite(new T.SpriteMaterial({ map: TX.glow, color, opacity: o, blending: T.AdditiveBlending, depthWrite: false })); sp.scale.set(s, s, 1); sp.position.set(x, y, z); g.add(sp); return sp; };
const slab = (g, pts, d, mat, x, y, z) => put(g, new T.ExtrudeGeometry(new T.Shape(pts.map(p => new T.Vector2(...p))), { depth: d, bevelEnabled: false }), mat, x, y, z - d / 2);
const arch = (cx, hw, h) => { const p = new T.Shape(); p.moveTo(cx - hw, 0); p.lineTo(cx - hw, h - hw); p.absarc(cx, h - hw, hw, Math.PI, 0, true); p.lineTo(cx + hw, 0); p.closePath(); return p; };
const rbox = (g, w, h, d, mat, x, y, z, b = Math.min(w, h, d) * .2) => { const a = w / 2 - b, c = h / 2 - b, geo = new T.ExtrudeGeometry(new T.Shape([[-a, -c], [a, -c], [a, c], [-a, c]].map(p => new T.Vector2(...p))), { depth: d - 2 * b, bevelThickness: b, bevelSize: b, bevelSegments: 3 }); geo.translate(0, 0, b - d / 2); return put(g, geo, mat, x, y, z); }; // 모서리를 굴린 상자
const rock = (g, r, mat, x, z, k = 1) => { const m = put(g, new T.DodecahedronGeometry(r, 0), mat, x, r * .45, z); m.rotation.set(x * 7, z * 5, k); m.scale.y = .7; return m; };
const scr = k => new T.MeshBasicMaterial({ map: tex(128, 80, (c, w, h) => { const g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, k ? '#1f5a70' : '#23498a'); g.addColorStop(1, k ? '#6fc0b4' : '#7fb8dc'); c.fillStyle = g; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(255,255,255,.8)'; c.fillRect(10, 10, 52, 34); c.fillStyle = 'rgba(10,20,40,.6)'; c.fillRect(10, 10, 52, 6); c.fillStyle = 'rgba(255,255,255,.45)'; c.fillRect(70, 22, 46, 30); c.fillStyle = 'rgba(10,20,40,.75)'; c.fillRect(0, h - 9, w, 9); }) }); // 켜진 화면
const lathe = (g, pts, mat, x = 0, y = 0, z = 0, seg = 28) => put(g, new T.LatheGeometry(pts.map(p => new T.Vector2(...p)), seg), mat, x, y, z); // 옷자락·몸통처럼 돌려 만든 꼴
const facet = m => { m.geometry = m.geometry.toNonIndexed(); m.geometry.computeVertexNormals(); return m; }; // 면마다 각지게
const INK = () => new T.MeshBasicMaterial({ color: 0x1a1420 });
const eyes = (g, x, y, z, gap, r, color, k = 2.5) => [-1, 1].map(s => sph(g, r, lit(color, k), x + s * gap, y, z));

// 길동무(목도리 두른 작은 여우) 그림. 크게 그리면 2D, 작게 그려 색 수를 줄이고 테두리를 찍으면 도트
const PAL = { g: '#46d39a', gd: '#2a9a78', l: '#d6f7e6', ld: '#a8dcc4', r: '#e0604a', rd: '#a83c34', p: '#ff9aa8', k: '#0d2b22', w: '#ffffff' };
function critter(c, S, px) {
  const line = () => { if (!px) c.stroke(); }, P = (pts, fill, ln = 1) => { c.beginPath(); pts.forEach(([x, y], i) => i ? c.lineTo(x * S, y * S) : c.moveTo(x * S, y * S)); c.closePath(); c.fillStyle = fill; c.fill(); if (ln) line(); },
    E = (x, y, rx, ry, fill, ln = 0) => { c.beginPath(); c.ellipse(x * S, y * S, rx * S, ry * S, 0, 0, 7); c.fillStyle = fill; c.fill(); if (ln) line(); },
    B = (m, cs, fill, ln = 1) => { c.beginPath(); c.moveTo(m[0] * S, m[1] * S); cs.forEach(q => c.bezierCurveTo(...q.map(v => v * S))); c.closePath(); c.fillStyle = fill; c.fill(); if (ln) line(); };
  c.lineWidth = S * .03; c.strokeStyle = PAL.k; c.lineJoin = c.lineCap = 'round';
  B([.6, 1.02], [[1.02, 1.08, 1.04, .6, .82, .5], [.9, .72, .78, .86, .6, .86]], PAL.g); B([.82, .5], [[.93, .56, .97, .68, .93, .78], [.9, .68, .86, .6, .82, .5]], PAL.l, 0); // 꼬리와 밝은 끝
  E(.4, 1.1, .09, .05, PAL.g, 1); E(.6, 1.1, .09, .05, PAL.g, 1); P([[.37, .7], [.63, .7], [.7, 1.07], [.3, 1.07]], PAL.g); E(.5, .95, .11, .12, PAL.l); // 발·몸·배
  P([[.4, .84], [.26, 1.0], [.34, 1.04], [.46, .86]], PAL.rd); P([[.3, .68], [.7, .68], [.67, .8], [.33, .8]], PAL.r); // 목도리
  for (const e of [-1, 1]) { P([[.5 + e * .28, .38], [.5 + e * .31, .03], [.5 + e * .06, .25]], PAL.g); P([[.5 + e * .25, .3], [.5 + e * .27, .12], [.5 + e * .13, .25]], PAL.p, 0); } // 귀
  B([.5, .2], [[.7, .2, .8, .34, .9, .54], [.76, .56, .66, .74, .5, .74], [.34, .74, .24, .56, .1, .54], [.2, .34, .3, .2, .5, .2]], PAL.g); // 머리(볼 털)
  B([.24, .56], [[.34, .5, .44, .5, .5, .56], [.56, .5, .66, .5, .76, .56], [.68, .68, .6, .72, .5, .72], [.4, .72, .32, .68, .24, .56]], PAL.l, 0); // 주둥이
  if (px) { const R = (x, y, w, h, f) => { c.fillStyle = f; c.fillRect(Math.round(x * S), Math.round(y * S), w, h); }; for (const x of [.33, .6]) { R(x, .42, 2, 3, PAL.k); R(x, .42, 1, 1, PAL.w); } R(.47, .57, 2, 1, PAL.k); }
  else { for (const e of [-1, 1]) { E(.5 + e * .135, .46, .045, .062, PAL.k); E(.5 + e * .135 + .014, .44, .016, .02, PAL.w); E(.5 + e * .25, .58, .04, .022, PAL.p); } E(.5, .575, .028, .02, PAL.k); c.beginPath(); c.moveTo(.45 * S, .63 * S); c.quadraticCurveTo(.5 * S, .67 * S, .55 * S, .63 * S); c.stroke(); }
  c.globalCompositeOperation = 'source-atop'; c.fillStyle = 'rgba(6,40,48,.28)'; c.beginPath(); c.moveTo(.62 * S, 0); c.bezierCurveTo(.5 * S, .4 * S, .7 * S, .8 * S, .5 * S, 1.2 * S); c.lineTo(1.1 * S, 1.2 * S); c.lineTo(1.1 * S, 0); c.closePath(); c.fill(); c.globalCompositeOperation = 'source-over'; // 오른쪽 그늘
}
function critterTex(px) {
  const S = px ? 30 : 256, cv = document.createElement('canvas'), w = cv.width = Math.round(S * 1.1) + 2, h = cv.height = Math.round(S * 1.2) + 2, c = cv.getContext('2d'); c.translate(1, 1); critter(c, S, px);
  if (px) { const im = c.getImageData(0, 0, w, h), d = im.data, pal = Object.values(PAL).map(v => [1, 3, 5].map(i => parseInt(v.slice(i, i + 2), 16))), on = Array.from({ length: w * h }, (_, i) => d[i * 4 + 3] > 127);
    for (let i = 0; i < w * h; i++) { const o = i * 4, x = i % w; let q = [13, 43, 34]; if (on[i]) { let bd = 1e9; for (const v of pal) { const e = (v[0] - d[o]) ** 2 + (v[1] - d[o + 1]) ** 2 + (v[2] - d[o + 2]) ** 2; if (e < bd) { bd = e; q = v; } } }
      d[o] = q[0]; d[o + 1] = q[1]; d[o + 2] = q[2]; d[o + 3] = on[i] || (x > 0 && on[i - 1]) || (x < w - 1 && on[i + 1]) || on[i - w] || on[i + w] ? 255 : 0; }
    c.putImageData(im, 0, 0); }
  const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; if (px) { t.magFilter = t.minFilter = T.NearestFilter; t.generateMipmaps = false; } return t;
}

// 공개 캐릭터 모델(KayKit, CC0 — m/LICENSE-*.txt)을 불러와 만화 음영을 입혀 세운다. show에 없는 손 장비는 숨긴다
const GL = new GLTFLoader(), MODELS = {}, model = f => MODELS[f] ||= GL.loadAsync('./m/' + f);
const SKIN = /^(Head|neck_01|hand_|index_|middle_|pinky_|ring_|thumb_)/; // 기본 몸에서 남길 곳(머리·손)
function actor(g, file, o = {}) { // o.anim: 동작만 든 파일(뼈 이름이 같은 묶음), o.head: 머리·손을 빌려 올 기본 몸, o.parts: 머리카락 같은 덧붙임, o.tint: 옷 색을 눌러 칠할 색
  const root = new T.Group(), mixers = [], cur = []; let clips = [], lt, want = [o.clip || 'Idle']; root.position.set(o.x || 0, 0, o.z || 0); root.rotation.y = o.ry || 0; g.add(root);
  const apply = () => mixers.forEach((mx, k) => { const c = clips.find(a => a.name === want[0]) || (o.anim ? null : clips[0]); if (!c) return; const a = mx.clipAction(c); a.reset().setLoop(want[1] ? T.LoopOnce : T.LoopRepeat, Infinity); a.clampWhenFinished = true; a.play(); if (cur[k] && cur[k] !== a) cur[k].crossFadeTo(a, .25); cur[k] = a; });
  root.play = (n, once) => { want = [n, once]; apply(); }; // 동작을 바꾼다(once: 한 번 하고 멈춘다)
  root.mix = { setTime: t => { const d = lt == null ? .01 : Math.max(0, t - lt); lt = t; mixers.forEach(m => m.update(d * (root.rate || 1))); } };
  Promise.all([model(file), o.anim ? model(o.anim) : 0, o.head ? model(o.head) : 0, ...(o.parts || []).map(model)]).then(([gl, an, hd, ...extra]) => {
    clips = (an || gl).animations;
    [gl, hd, ...extra].forEach((src, part) => { if (!src) return; const m = skClone(src.scene); m.scale.setScalar(o.s || .72);
      m.traverse(c => { if (!c.isMesh) return; c.castShadow = true; c.frustumCulled = false; c.material = c.material.name === 'Glow' ? new T.MeshBasicMaterial({ color: 0xffb02a }) : M(part > 1 ? o.hair || 0x6a5a4a : part ? 0xb09a90 : o.tint || 0xa8a8a8, { map: c.material.map });
        if ((/^handslot/.test(c.parent.name) && !(o.show || []).includes(c.name)) || (o.hide || []).some(h => c.name.includes(h))) c.visible = false;
        if ((part === 1 || o.keep) && c.isSkinnedMesh) { const ge = c.geometry = c.geometry.clone(), si = ge.attributes.skinIndex, sw = ge.attributes.skinWeight, ix = ge.index, keep = [], ok = v => { let k = 0; for (let n = 1; n < 4; n++) if (sw.getComponent(v, n) > sw.getComponent(v, k)) k = n; return (part === 1 ? o.skin || SKIN : o.keep).test(c.skeleton.bones[si.getComponent(v, k)].name); };
          for (let i = 0; i < ix.count; i += 3) if (ok(ix.getX(i)) && ok(ix.getX(i + 1)) && ok(ix.getX(i + 2))) keep.push(ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)); ge.setIndex(keep); } });
      root.add(m); if (!part) root.body = m; mixers.push(new T.AnimationMixer(m)); }); apply(); o.ready?.(root); });
  return root;
}

// 공개 환경·소품 모델(Quaternius Medieval Village · Fantasy Props MegaKit, CC0 — m/k/LICENSE-*.txt)에 만화 음영을 입혀 놓는다. mat을 주면 그 재질에 질감만 옮겨 쓴다(문틀 빛내기)
const KM = {}, KTL = new T.TextureLoader(), KT = (f, x, y) => { const t = KTL.load('./m/k/' + f); t.wrapS = t.wrapT = T.RepeatWrapping; t.colorSpace = T.SRGBColorSpace; t.repeat.set(x, y); return t; };
function kit(g, name, x = 0, y = 0, z = 0, s = 1, ry = 0, mat) {
  const h = new T.Group(); h.position.set(x, y, z); h.rotation.y = ry; typeof s === 'number' ? h.scale.setScalar(s) : h.scale.set(...s); g.add(h);
  model('k/' + name + '.gltf').then(gl => { const m = skClone(gl.scene); m.traverse(c => { if (!c.isMesh) return; c.castShadow = true; const src = c.material;
    if (typeof mat === 'number') c.material = M(mat, { map: src.map, side: src.side }); else if (mat) { mat.map = src.map; mat.needsUpdate = true; c.material = mat; } else c.material = KM[src.uuid] ||= M(/Trim_Metal/.test(src.name) ? 0x8a8c96 : 0xffffff, { map: src.map, vertexColors: !!c.geometry.attributes.color, side: src.side }); }); h.add(m); });
  return h;
}

// 칼(날 끝이 원점, 손잡이가 +y): 끝이 뾰족한 날과 가운데 골, 가드, 가죽 감은 손잡이, 둥근 머리
function blade(sw) {
  const steel = M(0xe4e8f0, { metalness: .9, roughness: .2 }), gold = M(0xc8a860, { metalness: .8, roughness: .3 });
  put(sw, new T.ExtrudeGeometry(new T.Shape([[0, 0], [.04, .14], [.046, .9], [-.046, .9], [-.04, .14]].map(p => new T.Vector2(...p))), { depth: .006, bevelThickness: .009, bevelSize: .012, bevelSegments: 1 }), steel, 0, 0, -.003);
  box(sw, .012, .68, .03, M(0x9aa2b0, { metalness: .9, roughness: .35 }), 0, .56, 0); rbox(sw, .32, .045, .06, gold, 0, .92, 0, .015); for (const e of [-1, 1]) sph(sw, .03, gold, e * .17, .915, 0);
  cyl(sw, .022, .026, .2, M(0x3a2618), 0, 1.04, 0, 10); for (let i = 0; i < 4; i++) put(sw, new T.TorusGeometry(.026, .005, 6, 12), M(0x1a100a), 0, .97 + i * .045, 0).rotation.x = Math.PI / 2; sph(sw, .036, gold, 0, 1.165, 0);
}
// ── 상황 소품: 바닥(y=0)에 서고 +z가 보는 사람 쪽. g.tick(t)로 움직인다 ──

// 고른 하늘을 채우는 입체 소품: 복도와 같은 만화 음영에 외곽선이 그어진다(안개는 받지 않는다). 돌려주는 함수가 매 프레임 움직임(t: 고른 뒤 흐른 초)
const SM = (color, o = {}) => M(color, { fog: false, ...o }), glowM = (color, k = .4) => SM(color, { emissive: color, emissiveIntensity: k });
const far = (g, ...a) => { const h = halo(g, ...a); h.material.fog = false; return h; };
const still = o => { o.traverse(c => c.castShadow = c.receiveShadow = false); return o; };
const cloud3 = (g, x, y, z, s, col = 0xffffff, em = .45) => { const c = new T.Group(), m = glowM(col, em); c.position.set(x, y, z); c.x0 = x; g.add(c); [[0, 0, 0, 1.5], [1.6, -.2, .2, 1.1], [-1.7, -.25, -.1, 1.15], [.7, .7, -.2, 1], [-.8, .6, .3, .9], [2.8, -.45, 0, .7], [-2.9, -.5, .1, .7]].forEach(([a, b, d, r]) => sph(c, r * s, m, a * s, b * s, d * s).scale.y = .78); return still(c); };
const bird3 = (g, col, s = 1) => { const b = new T.Group(), m = SM(col); g.add(b); sph(b, .22 * s, m, 0, 0, 0).scale.set(.7, .6, 1.9); put(b, new T.ConeGeometry(.07 * s, .3 * s, 6), m, 0, 0, -.5 * s).rotation.x = -Math.PI / 2; put(b, new T.ConeGeometry(.12 * s, .4 * s, 4), m, 0, 0, .5 * s).rotation.x = Math.PI / 2;
  b.wings = [-1, 1].map(e => { const w = new T.Group(); b.add(w); const p = put(w, new T.ConeGeometry(.28 * s, 1.1 * s, 3), m, e * .55 * s, 0, 0); p.rotation.z = -e * Math.PI / 2; p.scale.z = .12; w.e = e; return w; }); b.flap = t => b.wings.forEach(w => w.rotation.z = w.e * Math.sin(t * 9) * .7); return still(b); };
const drift = (cs, t, v = .5) => cs.forEach((c, k) => c.position.x = c.x0 + t * v * (.6 + (k % 3) * .3));
const isle3 = (g, x, y, z, r) => { const i = new T.Group(); i.position.set(x, y, z); g.add(i); put(i, new T.ConeGeometry(r, r * 1.15, 9), SM(0x4a3a78), 0, -r * .6, 0).rotation.x = Math.PI; put(i, new T.ConeGeometry(r * .45, r * .9, 7), SM(0x3a2c60), r * .3, -r * 1.05, r * .1).rotation.x = Math.PI; cyl(i, r * 1.04, r, r * .12, glowM(0x58b86a, .25), 0, 0, 0, 9); return i; };
const pine3 = (g, x, y, z, s) => { cyl(g, .12 * s, .16 * s, .7 * s, SM(0x4a321e), x, y + .35 * s, z, 6); for (let k = 0; k < 3; k++) put(g, new T.ConeGeometry((.75 - k * .18) * s, 1.1 * s, 8), glowM(k ? 0x4fae62 : 0x3f9a58, .2), x, y + (1.1 + k * .6) * s, z); };
const SKY3D = [
  g => { // 무지개와 뭉게구름
    [0xff5d6c, 0xff9f43, 0xffe45c, 0x5fd67a, 0x49a8ff, 0xa98bff].forEach((col, k) => put(g, new T.TorusGeometry(17 - k * .62, .31, 8, 56, Math.PI), glowM(col, .6), 0, 9, -34));
    sph(g, 2.4, glowM(0xfff2b8, 1.4), 15, 30, -46); far(g, 0xfff0c0, 20, 15, 30, -45, .7);
    const cs = [[-17, 9.6, -34, 2.2], [17, 9.6, -34, 2.2], [-8, 17, -22, 1.3], [7, 21, -27, 1.6], [-2, 27, -38, 1.9], [11, 13, -17, 1], [-13, 24, -31, 1.4], [3, 14, -13, .8], [-6, 11, -11, .65], [9, 30, -42, 1.7]].map(a => cloud3(g, ...a)); still(g);
    return t => drift(cs.slice(2), t); },
  g => { // 붉은 달, 까마귀, 마른 나무
    sph(g, 7.5, glowM(0xff4a30, 1.25), 0, 29, -44); [[-2.6, 31.5, -37.6, 1.7], [2.4, 26.5, -37.4, 1.3], [.4, 33.6, -38.2, .9], [3.6, 31, -38.4, .8], [-3.4, 26.2, -38.6, 1]].forEach(([x, y, z, r]) => sph(g, r, glowM(0xc8201c, .9), x, y, z).scale.z = .35); far(g, 0xff3a20, 40, 0, 29, -45, .55);
    const cs = [[-12, 20, -30, 1.8], [11, 34, -40, 2], [14, 17, -24, 1.3], [-6, 37, -42, 1.6], [3, 14, -18, 1]].map(a => cloud3(g, ...a, 0x7a1a1e, .55));
    const dark = SM(0x12060a), grow = (p, len, r, d) => { cyl(p, r * .65, r, len, dark, 0, len / 2, 0, 6); if (d) for (const e of [-1, 1]) { const j = new T.Group(); j.position.y = len * .96; j.rotation.set((R() - .5) * .8, R() * 6, e * (.4 + R() * .4)); p.add(j); grow(j, len * .72, r * .62, d - 1); } };
    for (const [x, z, h, lean] of [[-5.4, -7, 3.6, .12], [5.6, -9, 4, -.1], [-7.5, -17, 4.6, .05], [8, -20, 5, -.08]]) { const root = new T.Group(); root.position.set(x, 0, z); root.rotation.z = -lean; g.add(root); grow(root, h, h * .075, 5); }
    const crows = Array.from({ length: 9 }, (_, k) => { const b = bird3(g, 0x0a0508, 1.5 + (k % 3) * .4); b.k = k; return b; }); still(g);
    return t => { drift(cs, t, .35); crows.forEach(b => { const a = t * (.5 + b.k % 3 * .12) + b.k * .7, r = 5 + b.k * 1.1; b.position.set(Math.cos(a) * r, 19 + (b.k % 4) * 2.4 + Math.sin(a * 2) * .6, -24 + Math.sin(a) * r * .7); b.rotation.y = -a; b.flap(t + b.k); }); }; },
  g => { // 네온 도시와 나는 차
    const wins = [0, 1, 2].map(() => tex(64, 128, (c, w, h) => { c.fillStyle = '#000'; c.fillRect(0, 0, w, h); for (let y = 0; y < 16; y++) for (let x = 0; x < 8; x++) if (R() < .42) { c.fillStyle = ['#6ff', '#ff6ad8', '#ffe46b', '#fff'][R() * 4 | 0]; c.fillRect(x * 8 + 2, y * 8 + 2, 4, 5); } }));
    for (const [z, lo, hi, gap] of [[-14, 9, 15, 4.5], [-24, 13, 24, 4.5], [-36, 18, 32, 4.5], [-62, 34, 56, 0]]) for (let x = -44; x < 44;) { const w = 3.2 + R() * 3, h = lo + R() * (hi - lo); if (Math.abs(x + w / 2) > gap + w / 2) { box(g, w, h, w, SM(0x0c0a26, { emissive: 0xffffff, emissiveMap: rep(wins[R() * 3 | 0], 1, Math.max(1, Math.round(h / 11))), emissiveIntensity: 1.2 }), x + w / 2, h / 2 - 3, z);
        if (R() < .45) { cyl(g, .06, .1, 3, SM(0x1a1840), x + w / 2, h - 1.5, z, 6); far(g, 0xff4040, 1.6, x + w / 2, h + .1, z, .95); } } x += w + .5 + R() * 1.4; }
    sph(g, 5, glowM(0xb890f0, .7), 13, 40, -70); const ring = put(g, new T.TorusGeometry(8, .35, 6, 48), glowM(0xbdf0ff, .9), 13, 40, -70); ring.rotation.set(1.25, .3, 0);
    for (const [x, y, z, w, col] of [[-8, 15, -14.2, 4, 0x66ffff], [9, 18, -24.2, 5, 0xff6ad8], [-10, 23, -36.2, 5, 0xffe46b]]) { const m = glowM(col, 1.6); for (const e of [-1, 1]) { box(g, w, .16, .16, m, x, y + e * .7, z + 2.6); box(g, .16, 1.4, .16, m, x + e * w / 2, y, z + 2.6); } box(g, w * .7, .12, .12, m, x, y, z + 2.6); far(g, col, w * 2.2, x, y, z + 2.7, .35); }
    const cars = [[18, -16, 7, 0x66ffff], [24, -26, -9, 0xff6ad8], [14, -12, 11, 0xffe46b], [29, -34, -6, 0x66ffff], [21, -20, 8, 0xff6ad8], [33, -42, -10, 0xffe46b]].map(([y, z, v, col], k) => { const c = new T.Group(), d = Math.sign(v); c.position.set(0, y, z); c.v = v; c.k = k; g.add(c); rbox(c, 2.2, .42, .9, glowM(0xe6ecff, .5), 0, 0, 0, .14); rbox(c, 1, .34, .7, SM(0x1c2248), -d * .15, .32, 0, .1); box(c, 7, .1, .1, glowM(col, 1.8), -d * 4.6, 0, 0); far(c, 0xffffe0, 1.6, d * 1.2, 0, 0, .95); return c; }); still(g);
    return t => cars.forEach(c => c.position.x = ((t * c.v + c.k * 17) % 70 + 70) % 70 - 35); },
  g => { // 떠 있는 섬의 성과 그 둘레를 나는 용
    const isl = isle3(g, 0, 15, -30, 8.5); isl.rotation.x = .38; const wall = glowM(0xeee6fa, .3), dk = SM(0x3a2a5a), winM = glowM(0xffe9a0, 1.6), roofs = [glowM(0xc0457a, .25), glowM(0x7a55c8, .25)];
    box(isl, 6.4, 2.8, 3.4, wall, 0, 1.9, 0); for (let x = -3; x <= 3; x += .75) box(isl, .42, .42, 3.5, wall, x, 3.5, 0); rbox(isl, 1.2, 1.9, .2, dk, 0, 1.45, 1.72, .08); for (const x of [-2, 2]) box(isl, .34, .6, .1, winM, x, 2.2, 1.73);
    for (const [x, z, h, k] of [[-3.6, 1.7, 5.4, 0], [3.6, 1.7, 5.4, 0], [-2, -1.6, 7, 1], [2.2, -1.6, 7.6, 0], [.1, -.2, 9.8, 1]]) { cyl(isl, .95, 1.05, h, wall, x, h / 2 + .5, z, 12); cyl(isl, 1.12, 1.12, .3, wall, x, h + .45, z, 12); put(isl, new T.ConeGeometry(1.25, 2.3, 12), roofs[k], x, h + 1.7, z); cyl(isl, .03, .03, 1.1, dk, x, h + 3.3, z, 5); box(isl, .6, .34, .04, roofs[1 - k], x + .33, h + 3.6, z);
      for (let y = 2; y < h; y += 1.7) box(isl, .3, .55, .1, winM, x, y, z + 1.02); }
    box(isl, .9, 10, .25, SM(0xdff4ff, { emissive: 0xdff4ff, emissiveIntensity: .9, transparent: true, opacity: .85 }), 5.4, -4.7, 6.2); for (const [x, z, s2] of [[-6.4, -1, 1.1], [6.3, -2.2, 1.3], [-5.2, -4, .9], [5.6, 3.6, .8], [-1.5, 5.6, .7]]) pine3(isl, x, .5, z, s2);
    const dr = bird3(g, 0x6a2a8a, 3.4), belly = glowM(0xd8a040, .3), dm = SM(0x6a2a8a); // 성 둘레를 도는 용: 긴 목과 꼬리, 뿔, 넓은 날개
    cyl(dr, .3, .5, 2.6, dm, 0, .5, -2.4, 8).rotation.x = -1.15; sph(dr, .55, dm, 0, 1.1, -3.6).scale.set(.8, .7, 1.3); put(dr, new T.ConeGeometry(.3, 1, 6), dm, 0, 1, -4.5).rotation.x = -Math.PI / 2; for (const e of [-1, 1]) { put(dr, new T.ConeGeometry(.1, .7, 5), belly, e * .25, 1.6, -3.3).rotation.x = .5; far(dr, 0xffb040, .5, e * .28, 1.2, -3.95, 1); }
    put(dr, new T.ConeGeometry(.5, 5, 7), dm, 0, 0, 3.6).rotation.x = Math.PI / 2; sph(dr, .5, belly, 0, -.35, 0).scale.set(1, .5, 2.6); dr.wings.forEach(w => w.scale.set(1.5, 1, 2.6)); still(dr);
    const small = [isle3(g, -17, 12, -38, 3.2), isle3(g, 16, 21, -44, 3.8)]; pine3(small[0], 0, .2, 0, 1.3); pine3(small[1], -1, .2, .5, 1.4); pine3(small[1], 1.3, .2, -.4, 1);
    sph(g, 4.2, glowM(0xf4f0ff, 1.1), -17, 36, -60); far(g, 0xe6dcff, 26, -17, 36, -59, .5);
    const cs = [[-1, 5.5, -22, 2.2], [-12, 10, -19, 1.2], [11, 8, -21, 1.3], [5, 29, -44, 1.7], [-9, 26, -40, 1.4]].map(a2 => cloud3(g, ...a2, 0xefe4ff, .4)); still(g);
    return t => { const an = t * .55 + 1; dr.position.set(Math.cos(an) * 12, 22 + Math.sin(an * 2) * 1.2, -29 + Math.sin(an) * 8); dr.rotation.y = -an; dr.wings.forEach(w => w.rotation.z = w.e * Math.sin(t * 4) * .55); isl.position.y = 15 + Math.sin(t * .9) * .35; small.forEach((m, k) => m.position.y += Math.sin(t * .7 + k * 2) * .004); drift(cs, t, .3); }; },
  g => { // 맑은 낮 하늘
    sph(g, 2.6, glowM(0xfff6d0, 1.5), 16, 31, -48); far(g, 0xfffbe0, 24, 16, 31, -47, .75);
    const cs = [[-9, 15, -20, 1.5], [8, 19, -26, 1.8], [-2, 25, -36, 2.1], [13, 12, -16, 1.1], [-15, 22, -32, 1.6], [3, 12, -12, .8], [-7, 9.5, -10, .7], [7, 31, -44, 1.9], [-18, 13, -26, 1.4], [18, 24, -38, 1.7]].map(a => cloud3(g, ...a));
    const birds = [0, 1, 2, 3, 4].map(k => { const b = bird3(g, 0x2a3a52, .9); b.k = k; b.rotation.y = -Math.PI / 2; return b; }); still(g);
    return t => { drift(cs, t); birds.forEach(b => { b.position.set(-9 + t * 1.6 - Math.abs(b.k - 2) * 1.3, 20 + Math.sin(t + b.k) * .2, -21 + (b.k - 2) * 1.1); b.flap(t + b.k * .4); }); }; },
];
const PROPS = {
  bag(g) { // 탁자 위 기기: 왼쪽부터 선택지 순서(컴퓨터·노트북·게임 패드·휴대폰·고글)
    const wood = M(0xffffff, { map: rep(TX.wood, 2, .3), roughness: .6 }), leg = M(0x5a4028), dark = M(0x1b1e26, { roughness: .45 }), metal = M(0x8a909c, { roughness: .4, metalness: .6 }), top = .86, dv = [-1.02, -.42, .12, .58, 1.04].map(x => { const d = new T.Group(); d.cx = x; g.add(d); return d; });
    kit(g, 'Table_Large', 0, 0, 0, [.96, .86 / .81, .95]);
    box(dv[0], .3, .02, .2, dark, -1.02, top + .01, -.12); box(dv[0], .06, .16, .05, dark, -1.02, top + .1, -.14); rbox(dv[0], .6, .4, .04, dark, -1.02, top + .37, -.12, .012); put(dv[0], new T.PlaneGeometry(.54, .33), scr(0), -1.02, top + .375, -.098); // 컴퓨터: 화면
    rbox(dv[0], .44, .024, .15, dark, -1.02, top + .012, .2, .008); box(dv[0], .4, .004, .11, M(0x3a3f4c, { roughness: .5 }), -1.02, top + .026, .2); sph(dv[0], .034, dark, -.72, top + .02, .22).scale.set(1, .6, 1.5); // 자판과 마우스
    rbox(dv[1], .4, .022, .28, metal, -.42, top + .011, .04, .008); box(dv[1], .34, .003, .15, M(0x2a2e38, { roughness: .5 }), -.42, top + .024, .01); rbox(dv[1], .4, .27, .016, metal, -.42, top + .15, -.125, .006).rotation.x = -.22; put(dv[1], new T.PlaneGeometry(.36, .23), scr(1), -.42, top + .15, -.113).rotation.x = -.22; // 노트북
    const pad = M(0xc9ccd4, { roughness: .5 }); rbox(dv[2], .22, .06, .14, pad, .12, top + .04, .1, .02); for (const s of [-1, 1]) { sph(dv[2], .075, pad, .12 + s * .13, top + .045, .11).scale.set(1, .7, 1.25); cyl(dv[2], .02, .024, .03, dark, .12 + s * .055, top + .08, .13 - s * .02, 12); } sph(dv[2], .018, M(0xd04a4a), .2, top + .075, .08); sph(dv[2], .018, M(0x4a6ad0), .17, top + .075, .06); // 패드
    rbox(dv[3], .11, .21, .014, dark, .58, top + .11, 0, .005).rotation.x = -.28; put(dv[3], new T.PlaneGeometry(.095, .185), scr(1), .58, top + .112, .009).rotation.x = -.28; box(dv[3], .08, .03, .06, dark, .58, top + .015, -.05); // 휴대폰(받침)
    rbox(dv[4], .3, .13, .14, M(0x6a5590, { roughness: .5 }), 1.04, top + .07, .05, .03); for (const s of [-1, 1]) cyl(dv[4], .042, .042, .012, M(0x10131c, { roughness: .1, metalness: .7 }), 1.04 + s * .07, top + .07, .122, 24).rotation.x = Math.PI / 2; put(dv[4], new T.TorusGeometry(.15, .018, 8, 24, Math.PI), M(0x2a2a34), 1.04, top + .07, 0).rotation.set(Math.PI / 2, 0, Math.PI); // 고글
    cyl(g, .035, .04, .14, M(0xe8dcc0, { roughness: .6 }), 0, top + .07, -.34, 12); halo(g, 0xffc070, .3, 0, top + .2, -.34, .9); // 초
    let pk; g.act = i => { pk = dv[i < 5 ? i : R() * 5 | 0]; return { ms: 950 }; }; // 고른 기기가 떠올라 손으로 들어온다
    g.tick = (t, u) => { if (!pk) return; const k = ease.io(seg(u, 0, .8)); pk.position.set(-pk.cx * k * .9, k * .4 + Math.sin(k * Math.PI) * .25, k * 2.1); pk.rotation.y = Math.sin(k * Math.PI) * .5; pk.scale.setScalar(Math.max(.001, 1 - seg(u, .8, 1))); };
  },
  who(g) { // 저 앞에 선 나그네(두건 쓴 떠돌이). 뒤로 발자국
    const a = actor(g, 'q/Male_Ranger.gltf', { anim: 'q/UAL1_Standard.glb', head: 'q/Superhero_Male_FullBody.gltf', parts: ['q/Eyebrows_Regular.gltf'], clip: 'Idle_Loop', s: 1, ry: 2.5, tint: 0x8a94c8 }); // 등을 반쯤 돌리고 서 있다
    for (let i = 0; i < 4; i++) disc(g, .07, .12, M(0x0a0c12, { transparent: true, opacity: .55 }), -1.5 + i * .32, .5 + (i % 2) * .22);
    let pk = -1, dx = 0, w = 0; g.act = (i, x) => { pk = i; dx = x; if (!i) a.play('Idle_Talking_Loop'); return i ? { ms: 300, duck: .55, side: -1 } : { ms: 1100, side: x < 0 ? 1 : -1 }; }; // 부르면 돌아보고 문으로 앞장선다. 아니면 몸을 낮춰 등 뒤로 지나간다
    g.tick = (t, u) => { a.mix.setTime(t); if (pk) return void (a.rotation.y = 2.5 + Math.sin(t * .7) * .08);
      if (u < 1) return void (a.rotation.y = 2.5 * (1 - ease.io(seg(u, 0, .45)))); if (!w) { w = t; a.play('Walk_Loop'); }
      const k = t - w; a.rotation.y = Math.PI * clamp(k * 3); a.position.set(dx * clamp(k / 1.6), 0, -k * 2.4); };
  },
  first(g) { // 갈림길 표지판: 위는 난간 있는 길(왼쪽), 아래는 험한 길(오른쪽)
    const wood = M(0xffffff, { map: rep(TX.wood, 1, .2) }); cyl(g, .05, .06, 1.9, M(0x6b5236), 0, .95, 0, 8); cyl(g, .16, .2, .1, M(0x555a60), 0, .05, 0);
    for (const z of [.9, .25, -.4]) cyl(g, .035, .04, .6, M(0x6b5236), -1.75, .3, z, 6); box(g, .05, .05, 1.45, M(0x7a6040), -1.75, .52, .25); for (const [x, z, r] of [[.8, .45, .16], [1.15, .6, .22], [1.5, .4, .13], [1.05, .25, .1], [1.4, -.2, .2], [.75, -.3, .12], [1.1, -.6, .15]]) rock(g, r, M(0x5a5d66, { flatShading: true }), x, z); // 왼쪽: 길을 따라 선 난간, 오른쪽: 표지 하나 없는 돌밭
    const b0 = slab(g, [[.1, -.15], [-.45, -.15], [-.65, 0], [-.45, .15], [.1, .15]], .05, wood, 0, 1.55, .06); for (let i = 0; i < 3; i++) box(g, .1, .025, .01, M(0x4a3a22), -.4 + i * .17, 1.55, .09); // 팻말은 왼쪽 길로 걸을 때 얼굴에 닿지 않게 짧게
    let pk; g.act = i => { pk = i ? null : b0; return i ? { ms: 450, lane: 1.15, shake: .5, duck: -.25 } : { ms: 450, lane: -1.3 }; }; g.tick = (t, u) => { if (pk) pk.rotation.z = Math.sin(u * 14) * .16 * (1 - u); }; // 완만한 길: 팻말이 흔들리고 난간 옆으로 간다. 험한 길: 팻말 없는 돌밭을 흔들리며 넘는다
  },
  want(g, at = []) { // 길 끝의 네 곳: 펼친 이야기책 · 이름이 잔뜩 붙은 문 · 사람들이 몰린 자리 · 작은 가게. 고른 곳 앞으로 가서 선다
    const it = [[-.05, .5], [-.5, 0], [0, 0], [.1, .5]].map(([x, z]) => item(g, x, 0, z)), PI = Math.PI;
    kit(it[0], 'BookStand', -1.4, 0, 0, .82); const bk = item(it[0], -1.4, 1.02, .1), gl = halo(it[0], 0xffe9a8, .9, -1.4, 1.15, .2, .3); bk.rotation.x = .6; for (const e of [-1, 1]) { kit(bk, 'Book_7', e * .17, 0, 0, 1.4).rotation.z = e * .22; note(bk, .28, .42, 0xf4ead0, e * .17, .06, 0).rotation.set(-PI / 2, -e * .22, 0); }
    kit(it[1], 'DoorFrame_Round_Brick', -.6, 0, -1.1, .72); const hg = item(it[1], -1.003, 0, -1.08); kit(hg, 'Door_2_Round', 0, 0, 0, .72); board(it[1], '이름난 문', -.6, 2.05, -1.02, .8);
    [[-.5, .6], [-.47, 1.05], [-.52, 1.45], [.5, .55], [.53, 1.0], [.48, 1.4], [-.25, 1.79], [.2, 1.8], [-.05, 1.2], [.15, .8], [-.15, .45]].forEach(([x, y], i) => note(i > 7 ? hg : it[1], .14, .18, [0xf4ead0, 0xf0c8a0, 0xcfe0b8][i % 3], i > 7 ? x + .4 : -.6 + x, y, i > 7 ? .1 : -.96).rotation.z = (i % 5 - 2) * .12);
    const ppl = [PEASANT({ clip: 'Idle_Talking_Loop', x: .15, z: -1.0, ry: PI / 2, tint: 0xc86a5a, hair: 0x8a6a3a }), PEASANT({ clip: 'Idle_Talking_Loop', x: .85, z: -1.0, ry: -PI / 2, tint: 0x5a9ac8 }), PEASANT({ clip: 'Idle_Loop', x: .5, z: -1.5, tint: 0x7aa07a, hair: 0x2a2420 })].map(a => actor(it[2], ...a)), RY = [PI / 2, -PI / 2, 0], LOOK = [.04, -.36, -.12];
    kit(it[3], 'Stall_Empty', 1.3, 0, -1.0, .62); kit(it[3], 'FarmCrate_Apple', 1.1, .6, -.9, .4); const pot = item(it[3], 1.55, .6, -.88); kit(pot, 'Potion_2', 0, 0, 0, 1.3);
    only(at, it);
    const GO = [{ x: -1.3, z: 1.4, yaw: -.1, tilt: -.2 }, { x: -1.1, z: .1 }, { x: .3, z: .2, yaw: .1 }, { x: 1.35, z: .35, duck: .5, tilt: -.35 }], LANE = [-.3, -1.1, -.3, -.3];
    let pk = -1; g.act = i => { pk = i; if (i > 3) return { ms: 400, lane: -.3 }; it[i].visible = true; if (i === 2) ppl[0].play('Idle_Loop'); return { ms: 1000, lane: LANE[i], go: GO[i] }; };
    g.tick = (t, u) => { ppl.forEach(a => a.mix.setTime(t)); gl.material.opacity = .3 + Math.sin(t * 2) * .08 + (pk ? 0 : Math.sin(u * PI) * .5);
      if (pk === 1) hg.rotation.y = ease.io(seg(u, .1, .8)) * 1.75;
      if (pk === 2) ppl.forEach((a, i) => a.rotation.y = RY[i] + (LOOK[i] - RY[i]) * ease.io(seg(u, .05, .5)));
      if (pk === 3) hop(pot, u, .12); };
  },
  toll(g) { // 문지기(칼과 방패를 든 기사). 앞에 떠 있는 동전, 옆에 통행료 궤
    const goldM = M(0xf0c24a), a = actor(g, 'q/Male_Peasant.gltf', { anim: 'q/UAL1_Standard.glb', head: 'q/Superhero_Male_FullBody.gltf', parts: ['q/Hair_Buzzed.gltf', 'q/Hair_Beard.gltf', 'q/Eyebrows_Regular.gltf'], hair: 0x4a3a30, clip: 'Idle_Talking_Loop', s: 1, skin: /^(Head|neck_01|lowerarm_|hand_|index_|middle_|pinky_|ring_|thumb_)/ }), coin = cyl(g, .07, .07, .016, goldM, 0, 1.2, .55, 18); coin.rotation.x = Math.PI / 2;
    const wood = M(0xffffff, { map: rep(TX.wood, .5, .15) }); kit(g, 'Crate_Wooden', -1.1, .02, .3, [.46, .26, .3]); for (let i = 0; i < 7; i++) cyl(g, .05, .05, .014, goldM, -1.1 + (i % 3 - 1) * .1, .31 + (i / 3 | 0) * .014, .3 + (i % 2) * .08, 14);
    let pk = -1, st = 0; g.act = i => { pk = i; a.play(i ? 'Interact' : 'Idle_Loop', i); return i ? { ms: 1500, through: 1 } : BACK(); }; // 내면 동전이 궤로 날아가고 문지기가 비켜선다
    g.tick = (t, u) => { a.mix.setTime(t); coin.rotation.z = t * 2; if (pk < 1) return void (coin.position.y = 1.2 + Math.sin(t * 3) * .03);
      const k = seg(u, 0, .4), m = seg(u, .45, 1); coin.position.set(-1.1 * k, 1.2 * (1 - k) + .34 * k + Math.sin(k * Math.PI) * .5, .55 - .25 * k); coin.rotation.x = Math.PI / 2 * (1 - k);
      if (m > 0 && st < 1) { st = 1; a.play('Walk_Loop'); } if (m >= 1 && st < 2) { st = 2; a.play('Idle_Loop'); } a.position.x = 1.25 * m; a.rotation.y = st === 1 ? Math.PI / 2 : st ? -1.1 : 0; };
  },
  body(g) { // 길을 가로지른 낭떠러지와, 건너편으로 걸린 줄다리(가는 방향으로 놓인다)
    const pit = put(g, new T.PlaneGeometry(4.4, 2.3), new T.MeshBasicMaterial({ map: pitTex(0) }), 0, .012, -.1); pit.rotation.x = -Math.PI / 2; pit.castShadow = false;
    const B = new T.Group(), wood = M(0x7a6040), rope = M(0xc9b48a), sag = x => .34 - .3 * (1 - (x / 1.6) ** 2), planks = []; B.rotation.y = Math.PI / 2; B.position.z = -.1; B.scale.setScalar(.85); const BG = new T.Group(); g.add(BG); BG.add(B);
    for (const x of [-1.6, 1.6]) for (const z of [-.42, .42]) cyl(B, .05, .06, 1.4, M(0x6b5236), x, .7, z, 8);
    for (let i = -6; i <= 6; i++) planks.push(box(B, .2, .035, .86, wood, i * .245, sag(i * .245), 0));
    for (const z of [-.42, .42]) for (const y of [1.0, .5, 0]) put(B, new T.TubeGeometry(new T.CatmullRomCurve3([-1.6, -.8, 0, .8, 1.6].map(x => new T.Vector3(x, sag(x) + y, z))), 20, .018, 6), rope);
    const st = M(0x5a5d66, { flatShading: true }); for (let i = 0; i < 12; i++) { const x = -1.85 + (i >> 1) * .74 + (i % 2) * .2; if (Math.abs(x) > .55) rock(g, .09 + i % 3 * .04, st, x, i % 2 ? 1.1 : -1.3, i); } // 낭떠러지 가장자리
    const tile = M(0xffffff, { map: rep(TX.flag, .3, .3) }); for (let i = 0; i < 10; i++) for (const e of [-1, 1]) { const x = -1.8 + i * .4; if (e > 0 && Math.abs(x) < .5) continue; box(g, .42, .07, .34, tile, x, -(i % 3) * .03, e > 0 ? 1.02 : -1.22).rotation.set(-e * (.25 + i % 2 * .2), (i % 3 - 1) * .15, 0); } // 낭떠러지 쪽으로 기운 가장자리 돌
    let on = 0; g.act = i => i ? BACK() : (on = 1, { ms: 900, through: 1, shake: .35, go: { x: 0, z: .6, tilt: -.4, ms: 1300 } }); // 줄을 붙잡고 다리 한가운데까지 천천히 나아가 버틴다: 다리가 좌우로 기울며 크게 출렁인다
    g.tick = (t, u) => { planks.forEach((p, i) => p.rotation.x = Math.sin(t * (2 + on * 5) + i * .5) * (.05 + on * .2)); BG.rotation.z = on * Math.sin(t * 4.2) * .09; BG.position.x = on * Math.sin(t * 3.1) * .07; if (on) g.kick = .22; };
  },
  art(g, at) { // 문 앞마다 그 문의 길동무: 목도리 두른 같은 작은 여우를 세 가지 그림체로(도트 · 종이에 그린 2D · 매끈한 3D)
    const BY = .42; box(g, 2.6, BY, .8, M(0x8a8e98, { map: rep(TX.brick, .5, .15), roughness: .95 }), 0, BY / 2, -.3); // 눈높이에 가깝게 돌단 위에 세운다
    const bodies = at.map(([x, style]) => {
      const b = new T.Group(); b.position.set(x * .75, BY, -.3); b.st = style; g.add(b);
      if (style < 2) { // 도트·2D: 같은 그림을 작게 찍거나 크게 그려 세운 판
        const map = critterTex(!style), h = .8, m = put(b, new T.PlaneGeometry(h * map.image.width / map.image.height, h), new T.MeshBasicMaterial({ map, alphaTest: .5, side: T.DoubleSide, color: 0xd8d8d8 }), .04, h / 2 + (style ? .02 : 0), 0);
        if (style) { m.rotation.x = -.06; box(b, .34, .02, .18, M(0xe8dcc0), 0, .01, -.03); box(b, .02, .34, .14, M(0xe8dcc0), 0, .17, -.09); } // 종이 인형 받침
      } else { // 3D: 매끈하게 빚은 몸
        const S = (c, o) => new T.MeshStandardMaterial({ color: c, roughness: .42, ...o }), fur = S(GREEN), lt = S(0xd6f7e6), red = S(0xe0604a), pk = S(0xff9aa8), k = S(0x10201c, { roughness: .2 }), ball = (r, m, x, y, z, sx = 1, sy = 1, sz = 1) => { const o = sph(b, r, m, x, y, z); o.scale.set(sx, sy, sz); return o; };
        lathe(b, [[0, .08], [.16, .08], [.2, .2], [.16, .4], [.09, .5], [0, .5]], fur); ball(.13, lt, 0, .27, .1, 1, 1.2, .6);
        for (const e of [-1, 1]) { ball(.075, fur, e * .1, .05, .08, 1, .6, 1.5); ball(.055, fur, e * .2, .32, .05, .8, 1.5, .8); // 발, 팔
          const ear = cyl(b, 0, .1, .28, fur, e * .17, .98, -.02, 16); ear.rotation.z = -e * .28; ear.scale.z = .55; const ie = cyl(b, 0, .06, .18, pk, e * .165, .95, .02, 12); ie.rotation.z = -e * .28; ie.scale.z = .4;
          const ch = cyl(b, 0, .09, .2, fur, e * .27, .62, .02, 12); ch.rotation.z = -e * 1.75; ch.scale.z = .5; // 볼 털
          ball(.036, k, e * .105, .72, .21, 1, 1.35, .6); ball(.012, S(0xffffff), e * .095, .735, .235); ball(.035, pk, e * .19, .63, .19, 1, .6, .4); }
        ball(.25, fur, 0, .7, 0, 1.15, .92, .98); ball(.12, lt, 0, .63, .15, 1.25, .7, .85); ball(.026, k, 0, .66, .255, 1.2, .8, 1);
        put(b, new T.TorusGeometry(.14, .05, 10, 24), red, 0, .49, 0).rotation.x = Math.PI / 2; ball(.05, red, -.13, .38, .1, .8, 2, .5); // 목도리
        [[.1, .16, -.16, .09], [.26, .2, -.24, .11], [.36, .36, -.26, .115], [.36, .54, -.22, .09]].forEach(([x, y, z, r]) => ball(r, fur, x, y, z)); ball(.06, lt, .33, .66, -.2); // 꼬리
      }
      return b;
    });
    let pk, dx = 0, w = 0; g.act = (i, x) => { pk = bodies.find(b => b.st === i); dx = x; return { ms: 800 }; }; // 고른 길동무가 폴짝 뛰고 문으로 앞장선다
    g.tick = (t, u) => bodies.forEach((b, i) => { const me = b === pk, h = pk ? me ? .45 : .03 : .16, f = pk && me ? 7 : 3; b.position.y = BY + Math.abs(Math.sin(t * f + i * 1.3)) * h; b.rotation.z = Math.sin(t * 3 + i * 1.3) * .06;
      if (me && u >= 1) { w ||= t; const k = t - w; b.position.z = -.3 - k * 4.5; b.position.x += (dx - b.position.x) * .08; b.position.y -= BY * clamp(k * 3); } });
  },
  mood(g, at = []) { // 천장이 열리고, 문마다 그 문의 하늘이 부채꼴로 나뉘어 보인다. 고르면 본 하늘이 그대로 펼쳐진다
    const beam = put(g, new T.CylinderGeometry(1.2, 2.1, HT, 32, 1, true), new T.MeshBasicMaterial({ color: 0xa8c4ff, transparent: true, opacity: .1, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false }), 0, HT / 2, -.4); beam.castShadow = beam.receiveShadow = false;
    const sky = (i, z) => { const m = put(g, new T.PlaneGeometry(440, 220), new T.MeshBasicMaterial({ map: skyTex(i), fog: false, transparent: true, opacity: i < 0 ? 1 : 0, depthWrite: false }), 0, 44, z); m.castShadow = m.receiveShadow = false; m.renderOrder = -1; return m; }; sky(-1, -88);
    // 고르기 전: 열린 천장(소실점에서 벽 위 끝으로 퍼지는 부채꼴)을 문 수만큼 나눠, 문 위쪽마다 그 선택지의 하늘 빛깔과 작은 입체 소품을 둔다
    const n = at.length || 5, FAN = 1.76, mini = Array.from({ length: n }, (_, k) => { const oi = SKY3D[at[k]?.[1] ?? k] ? at[k]?.[1] ?? k : 4, a0 = (-.5 + k / n) * FAN, a1 = a0 + FAN / n, am = (a0 + a1) / 2, ge = new T.ShapeGeometry(new T.Shape([[0, 0], [Math.sin(a0) * 260, Math.cos(a0) * 260], [Math.sin(a1) * 260, Math.cos(a1) * 260]].map(p => new T.Vector2(...p)))), uv = ge.attributes.uv, ps = ge.attributes.position;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, clamp(.5 + ps.getX(i) / 440), clamp((ps.getY(i) + EYE + 66) / 220));
      const m = put(g, ge, new T.MeshBasicMaterial({ map: skyTex(oi), fog: false, transparent: true, depthWrite: false }), 0, EYE, -87.5), S3 = [.5, .5, .17, .5, .5][oi], s3 = new T.Group(); m.castShadow = m.receiveShadow = false; m.renderOrder = -.5; s3.scale.setScalar(S3); s3.position.set(Math.sin(am) * 52, EYE + Math.cos(am) * 52 - 22 * S3, -80 + 30 * S3); g.add(s3); return [s3, SKY3D[oi](s3), m]; }); g.day = 1;
    let c, top, run, t0, sk; g.act = i => { const pk = SKY3D[i] ? i : 4; c = new T.Color([0xffa8d8, 0xff2a2a, 0x38f0ff, 0xb070ff, 0xa8c4ff][pk]); top = sky(pk, -87); mini.forEach(m => m[0].visible = m[2].visible = false); sk = new T.Group(); g.add(sk); run = SKY3D[pk](sk); g.day = 1; g.bg = ['#2f93ee', '#040102', '#02021a', '#100838', '#1f6fd0'][pk]; return { ms: 2600, through: 1, tilt: .68 }; }; // 고개를 들면 고른 하늘이 입체로 펼쳐진다
    g.tick = (t, u) => { mini.forEach(([m, r]) => m.visible && r(t)); if (c) beam.material.color.lerp(c, .08); beam.material.opacity = (.09 + Math.sin(t) * .025) * (c ? 1 - seg(u, 0, .4) : 1); if (!top) return; t0 ??= t;
      const e = ease.out(seg(u, 0, .45)); top.material.opacity = ease.io(seg(u, 0, .4)); sk.scale.setScalar(.55 + .45 * e); sk.position.y = 3 - (1 - e) * 10; run(t - t0); }; // 소품은 아래에서 솟으며 제 크기로 자란다
  },
  fight(g, at = []) { // 길을 막은 용(Cethiel's Dragon, CC0). 왼쪽에 칼, 오른쪽 궤 위에 총
    const a = actor(g, 'cdragon.glb', { s: 2.55, z: -1.5, ry: .5, tint: 0xd0d0d0, clip: 'Idle' }); a.position.y = .76; // 모델 원점이 몸 가운데라 바닥 위로 올린다
    const steel = M(0xe4e8f0, { metalness: .9, roughness: .2 }), dk = M(0x8a92a0, { metalness: .7, roughness: .35 }), gold = M(0xc8a860, { metalness: .8, roughness: .3 }), grip = M(0x3a2618), sw = new T.Group(), hd = new T.Group(), gn = new T.Group(); g.add(hd, gn); hd.add(sw); sw.rotation.z = Math.PI; sw.position.y = 1.04; hd.position.set(-1.38, 1.24, .45); hd.rotation.z = Math.PI + .08; gn.position.set(1.28, .58, .45); gn.scale.setScalar(1.6); // hd: 손(손잡이가 원점, 날이 +y)
    // 칼(날 끝이 원점): 끝이 뾰족한 날과 가운데 골, 가드, 가죽 감은 손잡이, 둥근 머리
    put(sw, new T.ExtrudeGeometry(new T.Shape([[0, 0], [.04, .14], [.046, .9], [-.046, .9], [-.04, .14]].map(p => new T.Vector2(...p))), { depth: .006, bevelThickness: .009, bevelSize: .012, bevelSegments: 1 }), steel, 0, 0, -.003);
    box(sw, .012, .68, .03, M(0x9aa2b0, { metalness: .9, roughness: .35 }), 0, .56, 0); rbox(sw, .32, .045, .06, gold, 0, .92, 0, .015); for (const e of [-1, 1]) sph(sw, .03, gold, e * .17, .915, 0);
    cyl(sw, .022, .026, .2, grip, 0, 1.04, 0, 10); for (let i = 0; i < 4; i++) put(sw, new T.TorusGeometry(.026, .005, 6, 12), M(0x1a100a), 0, .97 + i * .045, 0).rotation.x = Math.PI / 2; sph(sw, .036, gold, 0, 1.165, 0);
    // 총(총구가 -x): 몸통, 총열, 비스듬한 손잡이, 방아쇠울
    const crate = kit(g, 'Crate_Wooden', 1.3, .02, .45, [.46, .34, .34]), has = i => !at.length || at.some(a => a[1] === i); hd.visible = has(1); gn.visible = crate.visible = has(0); kit(g, 'WeaponStand', -1.36, 0, .36, .62).visible = has(1); // 고를 수 없는 무기는 놓지 않는다
    rbox(gn, .3, .065, .05, dk, 0, .01, 0, .012); cyl(gn, .016, .016, .16, M(0x5a606c, { metalness: .8 }), -.22, .015, 0, 10).rotation.z = Math.PI / 2; box(gn, .05, .012, .052, M(0x3a3f4c), .02, .048, 0);
    rbox(gn, .065, .15, .045, M(0x9a6a3c), .09, -.085, 0, .012).rotation.z = -.22; put(gn, new T.TorusGeometry(.03, .006, 6, 14), dk, .02, -.045, 0);
    // 효과: 칼이 지나간 빛 자국, 맞은 자리의 번쩍임, 총구 불꽃과 탄 자국, 번쩍이는 빛. 외곽선 없이 맨 위에 그린다
    const fxM = c => new T.MeshBasicMaterial({ color: c, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false }), top = o => { o.layers.set(1); o.castShadow = o.receiveShadow = false; return o; };
    // 벨 때의 손 자세(a: 뒤로 젖힘, c: 내리긋기). 칼끝이 지나는 길을 미리 따라가 빛 띠를 만든다
    const pose = (a, c) => { hd.position.set(.3 + a * .02 - c * .42, 1.1 + a * .3 - c * .4, 2.3 + a * .1 - c * .3); hd.rotation.set(-.5 + a * .8 - c * 1.35, 0, .35 - a * .95 + c * 2.95); };
    const NS = 30, tp = [], tu = [], ti = [], tipV = new T.Vector3(); for (let i = 0; i <= NS; i++) { const c = i / NS, w = .15 + .85 * Math.sin(c * Math.PI) ** .6; pose(1, c); hd.scale.setScalar(.7); hd.updateMatrix(); for (const v of [1, 0]) { tipV.set(0, 1.08 - (1 - v) * .62 * w, 0).applyMatrix4(hd.matrix); tp.push(tipV.x, tipV.y, tipV.z); tu.push(c, v); } if (i) { const k = i * 2; ti.push(k - 2, k - 1, k, k, k - 1, k + 1); } }
    const tg = new T.BufferGeometry(); tg.setAttribute('position', new T.Float32BufferAttribute(tp, 3)); tg.setAttribute('uv', new T.Float32BufferAttribute(tu, 2)); tg.setIndex(ti);
    const tt = tex(256, 64, (c, w, h) => { let gr = c.createLinearGradient(0, 0, 0, h); [[0, 'rgba(255,255,255,0)'], [.1, 'rgba(255,255,255,1)'], [.3, 'rgba(255,238,196,.8)'], [1, 'rgba(255,190,110,0)']].forEach(a => gr.addColorStop(...a)); c.fillStyle = gr; c.fillRect(0, 0, w, h); c.globalCompositeOperation = 'destination-in'; gr = c.createLinearGradient(0, 0, w, 0); [[0, 'rgba(0,0,0,0)'], [.3, 'rgba(0,0,0,.6)'], [.9, '#000'], [.985, 'rgba(0,0,0,0)']].forEach(a => gr.addColorStop(...a)); c.fillStyle = gr; c.fillRect(0, 0, w, h); }); tt.wrapS = T.ClampToEdgeWrapping;
    const TL = .8, trails = [T.NormalBlending, T.AdditiveBlending].map(blending => { const m = top(put(g, tg, new T.MeshBasicMaterial({ map: tt, transparent: true, blending, depthWrite: false, depthTest: false, side: T.DoubleSide, fog: false }))); m.frustumCulled = false; m.visible = false; return m; }); tt.repeat.x = 1 / TL; // 흰 속살 위에 빛 번짐을 한 겹 더
    hd.scale.setScalar(1); hd.position.set(-1.38, 1.24, .45); hd.rotation.set(0, 0, Math.PI + .08);
    // 벤 자리: 비스듬한 칼자국 두 겹과 튀는 불티
    const scar = [[0xffffff, 3.6, .1], [0xffb050, 3, .32]].map(([c, w, h]) => { const sp = top(halo(g, c, 1, .1, 1.3, -.6, 0)); sp.material.rotation = .8; sp.userData = [w, h]; return sp; }), sparks = Array.from({ length: 12 }, (_, i) => { const sp = top(halo(g, i % 3 ? 0xffc860 : 0xffffff, .1, 0, 0, 0, 0)), an = i * 2.4; sp.userData = [Math.cos(an) * (1.5 + i % 4), Math.sin(an) * (1.5 + i % 3) + 1.5]; return sp; });
    const imp = top(halo(g, 0xffd890, .01, .1, 1.35, -.7, 1)), mz = [top(halo(g, 0xfff4c0, .01, 0, 0, 0, 1)), top(halo(g, 0xffb040, .01, 0, 0, 0, 1))], tr = top(put(g, new T.CylinderGeometry(.012, .012, 1, 6), fxM(0xfff0a0))), fl = new T.PointLight(0xffc870, 0, 9, 1.6); g.add(fl);
    const MZ = new T.Vector3(.22, 1.3, 1.62), HIT = new T.Vector3(.1, 1.35, -.7), REST = new T.Vector3(-1.38, 1.24, .45); tr.position.copy(MZ).lerp(HIT, .5); tr.scale.y = MZ.distanceTo(HIT); tr.lookAt(HIT); tr.rotateX(Math.PI / 2); mz.forEach(m => m.position.copy(MZ)); fl.position.copy(MZ);
    let pk = -1, dead = 0, shots = 0, cut = 0, it = -9; g.act = i => { pk = i; a.play('Attack', 1); return i === 2 ? { ms: 900, shake: .6, back: 1 } : { ms: 2800 }; }; // 총: 세 발 쏜다. 칼: 크게 한 번 벤다. 맨손: 용이 덤벼드는 사이 옆으로 돌아간다
    g.tick = (t, u) => { a.mix.setTime(t); const ip = Math.max(0, 1 - (t - it) * 5); imp.scale.setScalar(.01 + ip * 2.2); imp.material.opacity = ip; if (pk < 0 || pk === 2) return;
      const k = ease.io(seg(u, 0, .2)), w = gn, x0 = 1.28, y0 = .58; let die = 0;
      if (pk) { const a2 = ease.io(seg(u, .2, .3)), c = ease.in(seg(u, .3, .355)) * .97 + seg(u, .355, .6) * .03, tl = seg(u, .3, .45) * (1 + TL), out = ease.in(seg(u, .8, 1)), ag = t - it; // 손에 쥔다 → 오른쪽 위로 젖힌다 → 왼쪽 아래로 긋는다 → 내린다
        pose(a2, c); hd.position.lerpVectors(REST, hd.position, k); hd.position.y -= out * 1.2; hd.rotation.x *= k; hd.rotation.z = (Math.PI + .08) * (1 - k) + hd.rotation.z * k; hd.scale.setScalar(1 - .3 * k);
        tt.offset.x = 1 - tl / TL; trails.forEach((m, i) => { m.visible = tl > 0 && tl < 1 + TL; m.material.opacity = (1 - seg(tl, 1, 1 + TL)) * (i ? 1 : .7); });
        if (c >= .5 && !cut) { cut = 1; it = t; g.kick = 1; fl.position.copy(HIT); } die = cut;
        if (cut) { const f = Math.max(0, 1 - ag * 2.4); fl.intensity = f * f * 26; scar.forEach((sp, i) => { sp.scale.set(sp.userData[0] * Math.min(1, .3 + ag * 14), sp.userData[1] * (1 - ag * .8), 1); sp.material.opacity = Math.max(0, 1 - ag * (i ? 3 : 1.6)); });
          sparks.forEach((sp, i) => { const v = sp.userData, q = Math.max(0, 1 - ag * 1.8); sp.position.set(HIT.x + v[0] * ag, HIT.y + v[1] * ag - 4 * ag * ag, HIT.z + .3); sp.scale.setScalar(.03 + q * .12); sp.material.opacity = q; });
          const e = Math.max(0, 1 - ag * 5) * .8; a.traverse(o => o.material?.emissive?.setScalar(e)); a.position.z = -1.5 - Math.min(1, ag * 4) * .35; } }
      else { const win = [.26, .36, .46].map(s0 => seg(u, s0, s0 + .08)), n = win.filter(v => v > 0).length, kick = Math.max(...win.map(v => Math.sin(v * Math.PI))), f = Math.max(...win.map(v => v > 0 && v < .8 ? 1 - v / .8 : 0)); // 쏠 때마다 총이 튀고 불꽃·탄 자국·번쩍임
        w.position.set(x0 + (.42 - x0) * k, y0 + (1.22 - y0) * k + kick * .07, .45 + 1.45 * k + kick * .08); w.rotation.set(0, -Math.PI / 2 * k * .82, -kick * .4); w.scale.setScalar(1.6 + k * .3);
        mz[0].scale.set(.01 + f * 2.6, .01 + f * .8, 1); mz[1].scale.set(.01 + f * 1, .01 + f * 2.2, 1); mz.forEach(m => m.material.opacity = f); tr.material.opacity = f * .9; fl.intensity = f * 60;
        if (n > shots) { shots = n; it = t; g.kick = .5; } die = shots > 2; }
      if (die && !dead) { dead = 1; a.rate = 1.7; a.play('Die', 1); } if (!pk && u > .9) w.scale.multiplyScalar(Math.max(.001, 1 - seg(u, .9, 1))); };
  },
  dark(g) { const e = [[-.9, 1.6, 0, 0], [.7, 2.2, -.4, 1.7], [.15, 1, .2, 3.1]].map(([x, y, z, p]) => [[...eyes(g, x, y, z, .07, .028, 0xfff2a8, 5), halo(g, 0xfff2a8, .45, x, y, z + .05, .5)], p]); let pk = -1; g.act = i => { pk = i; return i ? { ms: 700, back: 1, dark: 0 } : { ms: 600, through: 1, shake: .25 }; }; g.tick = (t, u) => e.forEach(([m, p]) => m.forEach((o, n) => { o.visible = pk > 0 ? u < .3 : !pk || Math.sin(t * 1.4 + p) > -.7; if (!pk && n < 2) o.scale.setScalar(1 + u * 1.6); })); }, // 다가가면 눈들이 커지고, 돌아 나오면 불이 켜진다
  camp(g) { // 나무 한 그루와 물웅덩이
    const lt = tex(128, 128, (c, w) => { c.fillStyle = '#3f8a52'; c.fillRect(0, 0, w, w); for (let i = 0; i < 90; i++) { c.fillStyle = ['#2f6f44', '#58a862', '#7cc070'][i % 3]; c.beginPath(); c.ellipse(R() * w, R() * w, 5 + R() * 7, 3 + R() * 3, R() * 3, 0, 7); c.fill(); } }), leaf = M(0xffffff, { map: lt }), bark = M(0xffffff, { map: rep(TX.wood, .5, .5) }), TX0 = -1.3, TZ = -.75;
    cyl(g, .09, .15, 1.1, bark, TX0, .55, TZ, 9); for (const a of [.7, -.8]) cyl(g, .035, .05, .5, bark, TX0 + Math.sin(a) * .2, 1.15, TZ, 6).rotation.z = -a; // 줄기와 가지(나무결), 잎 뭉치(잎 무늬)
    [[0, 1.55, 0, .5], [-.32, 1.3, .1, .36], [.34, 1.35, .05, .36], [.05, 1.8, -.05, .3], [.1, 1.25, .28, .3]].forEach(([x, y, z, r], i) => { const m = put(g, new T.IcosahedronGeometry(r, 1), leaf, TX0 + x, y, TZ + z); m.rotation.set(i, i * 2, 0); m.scale.y = .8; });
    cyl(g, 1.8, 1.9, .06, M(0xffffff, { map: rep(lt, 4, 2) }), 0, .03, .15, 28).scale.z = .5; for (let i = 0; i < 26; i++) cyl(g, 0, .025, .1 + i % 4 * .03, M(0x4f8a4a, { roughness: 1 }), -1.7 + (i * 37 % 34) / 10, .11, -.5 + (i * 53 % 13) / 10, 4); for (const [x, z, r] of [[.2, -.5, .22], [-1.4, .35, .16], [1.6, -.4, .18]]) put(g, new T.IcosahedronGeometry(r, 1), leaf, x, r * .7, z).scale.y = .75; // 두께 있는 풀밭과 덤불
    const wt = tex(128, 128, (c, w) => { c.fillStyle = '#2f7aa8'; c.fillRect(0, 0, w, w); c.strokeStyle = 'rgba(210,240,255,.75)'; c.lineWidth = 2.5; for (const r of [12, 28, 44, 58]) { c.beginPath(); c.arc(w / 2, w / 2, r, r * .3, r * .3 + 4.4); c.stroke(); } }), st = M(0x8a8e92, { flatShading: true });
    disc(g, .8, .42, M(0xffffff, { map: wt }), .75, .35, .065); for (let i = 0; i < 13; i++) { const a = i / 13 * Math.PI * 2; rock(g, .07 + i % 3 * .025, st, .75 + Math.cos(a) * .84, .35 + Math.sin(a) * .46, i).position.y += .05; } // 돌을 두른 물웅덩이(물결 무늬)
    const hut = new T.Group(); hut.position.set(-.1, 0, -.55); hut.visible = false; g.add(hut); box(hut, .9, .55, .7, M(0xffffff, { map: rep(TX.wood, .6, .4) }), 0, .275, 0); cyl(hut, 0, .78, .5, M(0x8a4a3a, { flatShading: true }), 0, .8, 0, 4).rotation.y = Math.PI / 4; box(hut, .2, .34, .02, M(0x3a2a1a), .12, .17, .36); const fire = halo(hut, 0xffa040, .5, .75, .2, .5, .9);
    let pk = -1; g.act = i => { pk = i; return i ? { ms: 700, lane: 1.6, go: { x: .75, z: 1.3, duck: .9, tilt: -.6, ms: 600 } } : { ms: 1000, side: 1 }; }; // 눌러앉으면 집이 선다. 아니면 물가로 몸을 숙였다 간다
    g.tick = (t, u) => { if (pk) return; hut.visible = true; const k = ease.back(seg(u, 0, .7)); hut.scale.set(1, Math.max(.001, k), 1); fire.material.opacity = seg(u, .6, 1) * (.8 + Math.sin(t * 9) * .15); };
  },
  riddle(g) { // 무늬가 빛나는 돌판
    const stone = M(0x9a9ea8, { map: rep(TX.brick, .25, .25), roughness: .95 }), glyph = lit(0x8fe3ff, 2.2), sl = new T.Group(); g.add(sl); box(sl, 1.2, 1.3, .26, stone, 0, .65, 0); cyl(sl, .6, .6, .26, stone, 0, 1.3, 0, 32).rotation.x = Math.PI / 2; box(g, 1.5, .14, .5, M(0x6a6e78), 0, .07, 0);
    put(sl, new T.TorusGeometry(.12, .02, 8, 28), glyph, 0, 1.45, .14); put(sl, new T.TorusGeometry(.15, .02, 6, 3), glyph, -.25, .92, .14).rotation.z = Math.PI / 2; put(sl, new T.TorusGeometry(.15, .02, 6, 4), glyph, .25, .95, .14).rotation.z = Math.PI / 4; box(sl, .6, .035, .02, glyph, 0, .45, .14);
    for (const x of [-.85, .85]) { cyl(g, .04, .05, .18, M(0xe8dcc0, { roughness: .6 }), x, .09, .3, 10); halo(g, 0xffc070, .32, x, .26, .3, .9); } // 초 두 자루
    const h = halo(g, 0x8fe3ff, 1.6, 0, 1, .4, .25), ok = new T.Color(0x7dffb0); let pk = -1; g.act = i => { pk = i; return i ? { ms: 400, lane: 1.62, yaw: .3 } : { ms: 1500, through: 1, go: { z: 1.7, duck: 1, tilt: .12, ms: 700 } }; }; // 0: 앞에 앉아 풀면 무늬가 초록으로 밝아지고 돌판이 바닥으로 내려간다. 1: 돌판은 그대로 두고 옆 샛길로 비켜 간다
    g.tick = (t, u) => { glyph.emissiveIntensity = 1.6 + Math.sin(t * 2.2) + (pk ? 0 : u * 3); h.material.opacity = (.2 + Math.sin(t * 2.2) * .1 + (pk ? 0 : u * .4)) * (pk ? 1 : 1 - seg(u, .7, .8)); if (!pk) { glyph.emissive.lerp(ok, .06); h.material.color.lerp(ok, .06); sl.position.y = -ease.in(seg(u, .68, 1)) * 2.05; } };
  },
  fall(g) { // 꺼진 바닥
    disc(g, 1.6, .75, new T.MeshBasicMaterial({ map: pitTex(1) }), 0, 0); const rock = M(0x5a5d66, { flatShading: true });
    g.act = i => i ? { ms: 1300, lane: -1.7, go: { x: 0, z: 1.15, duck: .7, tilt: -.8, ms: 700 } } : { ms: 350, lane: 1.7 }; // 잃은 것이 아까우면 구덩이 가장자리에 쪼그려 한참 내려다본다. 아니면 옆으로 돌아 바로 간다
    const tile = M(0xffffff, { map: rep(TX.flag, .3, .3), roughness: .7 }); for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2 + .3, m = box(g, .5, .06, .4, tile, Math.cos(a) * 1.45, .02 - (i % 3) * .05, Math.sin(a) * .66); m.rotation.set(Math.sin(a) * .5, a, -Math.cos(a) * .45); } // 안쪽으로 기운 바닥 돌
    for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2, s = .1 + (i * 7 % 5) * .03; put(g, new T.DodecahedronGeometry(s, 0), rock, Math.cos(a) * 1.68, s * .4, Math.sin(a) * .8).rotation.set(i, i * 2, i * 3); }
  },
  play(g, at = []) { // 쉼터 탁자: 왼쪽부터 선택지 순서(주사위 한 쌍 · 두꺼운 책 · 씨앗 주머니와 화분)
    const wood = M(0xffffff, { map: rep(TX.wood, 1.4, .3), roughness: .6 }), leg = M(0x5a4028), top = .86, it = [-.62, 0, .62].map(x => { const d = new T.Group(); d.cx = x; g.add(d); return d; });
    const inn = it.map((d, k) => { const n = new T.Group(); n.scale.setScalar(1.7); n.position.set(d.cx * -.7 - (k === 2 ? .06 : 0), top * -.7, 0); d.add(n); return n; }); // 멀리서도 읽히게 물건을 실제보다 크게
    kit(g, 'Table_Large', 0, 0, 0, [.75, .86 / .81, .85]);
    const ivory = M(0xf2ead8, { roughness: .4 }), pip = M(0x1a1410), die = (x, z, ry) => { const d = new T.Group(); d.position.set(x, top + .05, z); d.rotation.y = ry; inn[0].add(d); rbox(d, .1, .1, .1, ivory, 0, 0, 0, .016);
      for (const [px, pz] of [[0, 0], [-.027, -.027], [.027, .027]]) sph(d, .011, pip, px, .05, pz).scale.y = .4; for (const e of [-1, 1]) sph(d, .011, pip, e * .025, e * .025, .05).scale.z = .4; return d; };
    const dice = [die(-.7, .1, .4), die(-.52, .2, -.7)];
    const cover = M(0x7a2c2c, { roughness: .6 }), bk = inn[1]; rbox(bk, .3, .09, .4, cover, 0, top + .045, .04, .012); box(bk, .27, .066, .37, M(0xeadfc4, { roughness: .9 }), .012, top + .045, .04); box(bk, .302, .092, .03, M(0xc8a860, { metalness: .7, roughness: .35 }), 0, top + .045, -.06); box(bk, .014, .005, .2, M(0xd04a4a), .06, top + .091, .2); // 책갈피 끈
    const clay = M(0xb0623a, { roughness: .8 }), sd = inn[2]; cyl(sd, .085, .06, .12, clay, .74, top + .06, .02, 14); cyl(sd, .092, .092, .02, clay, .74, top + .125, .02, 14); cyl(sd, .078, .078, .01, M(0x3a2a1c, { roughness: 1 }), .74, top + .132, .02, 14);
    const sprout = new T.Group(); sprout.position.set(.74, top + .135, .02); sd.add(sprout); cyl(sprout, .006, .008, .09, M(0x5fae5a), 0, .045, 0, 6); for (const e of [-1, 1]) { const l = sph(sprout, .034, M(0x6fc468, { roughness: .7 }), e * .03, .095, 0); l.scale.set(1, .25, .6); l.rotation.z = e * .5; } sprout.scale.setScalar(.001);
    sph(sd, .07, M(0x8a6a42, { roughness: .9 }), .5, top + .05, .12).scale.set(1, .75, 1); put(sd, new T.TorusGeometry(.032, .008, 6, 12), M(0x3a2618), .5, top + .1, .12).rotation.x = Math.PI / 2; for (const [x, z] of [[.58, .24], [.62, .2], [.56, .3]]) sph(sd, .012, M(0x2a1c10), x, top + .008, z).scale.y = .6; // 주머니와 흘린 씨앗
    cyl(g, .035, .04, .14, M(0xe8dcc0, { roughness: .6 }), -.2, top + .07, -.3, 12); halo(g, 0xffc070, .3, -.2, top + .2, -.3, .9); // 초
    if (at.length) it.forEach((d, k) => d.visible = at.some(a => a[1] === k)); // 고를 수 없는 물건은 놓지 않는다
    let pk = -1; g.act = i => { pk = i; return { ms: 1300 }; }; // 주사위는 구르고, 책은 넘어가고, 씨앗은 싹이 튼 뒤 손으로 들어온다
    g.tick = (t, u) => { if (pk < 0) return; const o = it[pk], k = ease.io(seg(u, .35, .9));
      if (pk === 0) dice.forEach((d, j) => { const r = seg(u, 0, .4); d.position.y = top + .05 + Math.sin(r * Math.PI) * .22; d.rotation.x = r * Math.PI * (4 + j * 2); d.rotation.z = r * Math.PI * (2 + j); });
      if (pk === 1) o.rotation.z = Math.sin(seg(u, 0, .35) * Math.PI) * .12;
      if (pk === 2) sprout.scale.setScalar(Math.max(.001, ease.out(seg(u, 0, .35)) * 1.2));
      o.position.set(-o.cx * k * .9, k * .4 + Math.sin(k * Math.PI) * .2, k * 2.1); o.scale.setScalar(Math.max(.001, 1 - seg(u, .9, 1))); };
  },
  end(g, at) { // 문마다 천장에서 내려온 표지: 0 끝까지 가는 길(깃발), 1 더 돌아다니는 길(도는 화살표), 2 나가는 문
    g.wall = 1; const bw = Math.min(.9, at.length > 1 ? Math.abs(at[1][0] - at[0][0]) * .8 : .9), bh = bw * .5, hs = [];
    for (const [x, i] of at) { const col = [0x2a6fb0, 0xc8862a, 0x1c8a5c][i] ?? 0x1c8a5c;
      for (const e of [-1, 1]) cyl(g, .01, .01, HT - 2.05 - bh / 2, M(0x8a909c, { metalness: .8, roughness: .3 }), x + e * bw * .36, (HT + 2.05 + bh / 2) / 2, 0, 6);
      box(g, bw, bh, .08, M(col, { roughness: .4 }), x, 2.05, 0); const f = put(g, new T.PlaneGeometry(bw * .92, bh * .84), new T.MeshBasicMaterial({ map: signTex(i), fog: false }), x, 2.05, .045); f.castShadow = false; hs.push(halo(g, col, 1.7, x, 2.05, .25, .4)); }
    g.tick = t => hs.forEach((h, k) => h.material.opacity = .32 + Math.sin(t * 4 + k) * .1);
  },
};
PROPS.out = PROPS.end; // 마지막 문 위에도 같은 표지
PROPS.sign = (g, at) => PROPS.end(g, at.map(([x, i]) => [x, [2, 1][i]])); // 출구 표지 갈림길: 나가는 문 / 더 돌아다니는 길(도는 화살표)

// ── 같은 것을 캐묻는 다른 장면들(이름 끝 2·3): 항목마다 소품과 상황이 전혀 다르다. 소품은 Quaternius 공개 모델(m/k) ──
const TGT = new T.Vector3(0, 1.26, 2.1); // 손(눈앞)
const item = (g, x, y, z, s = 1) => { const o = new T.Group(); o.position.set(x, y, z); o.scale.setScalar(s); o.home = o.position.clone(); o.s0 = s; g.add(o); return o; };
// 물건이 떠올라 손으로 들어온다(u가 a~b를 지나는 동안)
const fly = (o, u, a = .3, b = .9) => { const k = ease.io(seg(u, a, b)); o.position.lerpVectors(o.home, TGT, k); o.position.y += Math.sin(k * Math.PI) * .22; o.rotation.y = Math.sin(k * Math.PI) * .5; o.scale.setScalar(Math.max(.001, o.s0 * (1 - seg(u, b, 1)))); };
const hop = (o, u, h = .14) => { o.position.y = o.home.y + Math.abs(Math.sin(u * Math.PI * 3)) * h * (1 - u); };
const flame = (g, x, y, z, s = 1, c = 0xff8a30) => [halo(g, 0xffd890, .4 * s, x, y, z, .95), halo(g, c, 1.3 * s, x, y, z, .3)];
const flick = (fs, t, k = 1) => fs.forEach((f, i) => f.material.opacity = (i ? .3 : .95) * k * (.85 + Math.sin(t * 11 + i * 2) * .15));
const only = (at, objs) => objs.forEach((o, i) => o.visible = !at.length || at.some(a => a[1] === i)); // 고를 수 없는 것은 놓지 않는다
const anyOf = (at, n) => { const a = at.length ? at.map(a => a[1]).filter(i => i < n) : [...Array(n).keys()]; return a[R() * a.length | 0] ?? 0; };
const RANGER = o => ['q/Male_Ranger.gltf', { anim: 'q/UAL1_Standard.glb', head: 'q/Superhero_Male_FullBody.gltf', parts: ['q/Eyebrows_Regular.gltf'], s: 1, tint: 0x8a94c8, ...o }];
const PEASANT = o => ['q/Male_Peasant.gltf', { anim: 'q/UAL1_Standard.glb', head: 'q/Superhero_Male_FullBody.gltf', parts: ['q/Hair_Buzzed.gltf', 'q/Hair_Beard.gltf', 'q/Eyebrows_Regular.gltf'], hair: 0x4a3a30, s: 1, skin: /^(Head|neck_01|lowerarm_|hand_|index_|middle_|pinky_|ring_|thumb_)/, ...o }];
// 튀는 불티: at(x, y, z, t)로 터뜨리고 tick(t)로 흩는다
function sparks(g, n = 10, c = 0xffc860) {
  const sp = Array.from({ length: n }, (_, i) => { const h = halo(g, i % 3 ? c : 0xffffff, .1, 0, 0, 0, 0), an = i * 2.4; h.layers.set(1); h.v = [Math.cos(an) * (1.2 + i % 4 * .5), Math.sin(an) * (1.2 + i % 3 * .5) + 1.4, (i % 3 - 1) * .6]; return h; });
  let t0 = -9, p = [0, 0, 0];
  return { at(x, y, z, t) { p = [x, y, z]; t0 = t; }, tick(t) { const ag = t - t0, q = Math.max(0, 1 - ag * 1.8); sp.forEach(h => { h.position.set(p[0] + h.v[0] * ag, p[1] + h.v[1] * ag - 4 * ag * ag, p[2] + h.v[2] * ag + .2); h.scale.setScalar(.03 + q * .12); h.material.opacity = q; }); } };
}
// 빛깔이 눈앞을 덮는다(k: 0→1)
function wash(g, c) {
  const h = new T.Sprite(new T.SpriteMaterial({ map: TX.glow, color: c, opacity: 0, transparent: true, depthWrite: false, depthTest: false, fog: false })), L = new T.PointLight(c, 0, 14, 1.2); h.position.set(0, 1.5, -2); h.layers.set(1); L.position.set(0, 1.6, 1); g.add(h, L); // 더하지 않고 덮어서 제 빛깔이 남는다
  return k => { h.scale.setScalar(.01 + k * 16); h.material.opacity = k * .8; L.intensity = k * 12; };
}
// 왼쪽 걸이에 검, 오른쪽 궤 위에 석궁(KayKit 공개 모델). HIT: 맞는 자리. shoot·slash는 맞은 순간 true를 돌려준다
function arms(g, at, HIT) {
  const has = i => !at.length || at.some(a => a[1] === i), sw = item(g, -1.32, .62, .3), gn = item(g, 1.28, .38, .45), st = kit(g, 'WeaponStand', -1.3, 0, .2, .62), cr = kit(g, 'Crate_Wooden', 1.3, .02, .45, [.46, .34, .34]);
  kit(sw, 'Sword_Bronze', 0, 0, 0, 1.05); kit(gn, 'crossbow_2handed', .22, 0, 0, .5, -Math.PI / 2, 0xb89878); sw.visible = st.visible = has(1); gn.visible = cr.visible = has(0); sw.rotation.z = .25; // 석궁은 앞이 -x
  const top = o => { o.layers.set(1); return o; }, bolt = item(g, 0, 0, 0), MZ = new T.Vector3(.2, 1.16, 1.0), H = new T.Vector3(...HIT); kit(bolt, 'arrow', 0, 0, 0, 1.3, 0, 0xc9b79c).rotation.x = Math.PI / 2; halo(bolt, 0xffe9a8, .4, 0, 0, .3, .6); bolt.visible = false; // 살촉이 -z
  const cutS = [[0xffffff, 3.2, .1], [0xffb050, 2.6, .3]].map(([c, w, h]) => { const s = top(halo(g, c, 1, HIT[0], HIT[1], HIT[2] + .15, 0)); s.material.rotation = .8; s.w = [w, h]; return s; });
  const fl = new T.PointLight(0xffc870, 0, 9, 1.6), sp = sparks(g); g.add(fl);
  let shots = 0, cut = 0, it = -9;
  return {
    shoot(t, u, s = .45, d = .07) { // 들어 겨누고, 살이 날아가 박힌다
      const k = ease.io(seg(u, 0, .25)), f = seg(u, s, s + d), kick = Math.sin(seg(u, s, s + .12) * Math.PI);
      gn.position.set(1.28 + (.34 - 1.28) * k, .38 + (1.12 - .38) * k + kick * .04, .45 + 1.15 * k + kick * .06); gn.rotation.set(0, -Math.PI / 2 * k * .88, -kick * .12); gn.scale.setScalar((1 + k * .45) * Math.max(.001, 1 - seg(u, .9, 1)));
      bolt.visible = f > 0 && f < 1; bolt.position.lerpVectors(MZ, H, f); sp.tick(t);
      if (f >= 1 && !shots) { shots = 1; g.kick = .3; sp.at(HIT[0], HIT[1], HIT[2], t); return true; }
    },
    slash(t, u) {
      const k = ease.io(seg(u, 0, .22)), a = ease.io(seg(u, .22, .4)), c = ease.in(seg(u, .44, .54)), out = ease.in(seg(u, .82, 1)), ag = t - it;
      sw.position.set(-1.32 + (1.87 - c * 1.1) * k, .62 + (.3 + a * .35 - c * .5) * k - out * 1.3, .3 + 1.95 * k); sw.rotation.set((-.4 + c * .9) * k, 0, .25 + (-.95 * a + c * 2.6 - .25) * k); sp.tick(t);
      const f = Math.max(0, 1 - ag * 2.4); fl.intensity = f * f * 24;
      cutS.forEach((s, i) => { s.scale.set(s.w[0] * Math.min(1, .3 + ag * 14), s.w[1] * Math.max(.01, 1 - ag * .8), 1); s.material.opacity = cut ? Math.max(0, 1 - ag * (i ? 3 : 1.6)) : 0; });
      if (c >= .5 && !cut) { cut = 1; it = t; g.kick = 1; fl.position.set(HIT[0], HIT[1], HIT[2] + .4); sp.at(HIT[0], HIT[1], HIT[2], t); return true; }
    },
  };
}
Object.assign(PROPS, {
  bag2(g, at = []) { // 쉴 자리 다섯: 책상과 의자 · 걸상 · 긴 의자 · 서서 기대는 통 · 침대
    const it = [[-1.3, -.2], [-.55, .3], [-.25, -1.0], [.5, .1], [1.25, -.2]].map(([x, z]) => item(g, x, 0, z));
    kit(it[0], 'Workbench', 0, 0, -.4, .48); kit(it[0], 'Chair_1', 0, 0, .15, .72, Math.PI);
    kit(it[1], 'Stool', 0, 0, 0, .78);
    kit(it[2], 'Bench', 0, 0, 0, [.5, .85, .8], .12);
    kit(it[3], 'Barrel', 0, 0, 0, [.5, .95, .5]);
    kit(it[4], 'Bed_Twin1', 0, 0, -.45, .48);
    only(at, it);
    const hand = item(g, .5, .86, .45); kit(hand, 'Book_7', 0, 0, 0, .8, .3).rotation.x = .9; hand.visible = false;
    const lid = put(g, new T.SphereGeometry(.4, 12, 8), new T.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0, side: T.BackSide, depthTest: false, fog: false }), 1.25, .5, -.5); lid.castShadow = lid.receiveShadow = false; lid.renderOrder = 99; lid.visible = false;
    const GO = [{ x: -1.3, z: -.02, duck: 1, tilt: -.15 }, { x: -.55, z: .32, duck: 1 }, { x: -.25, z: -.98, duck: 1, tilt: .18 }, { x: .5, z: 1.0, tilt: -.2 }, { x: 1.25, z: -.5, duck: 1.9, tilt: 1.2, ms: 1000 }], LANE = [-.6, -.55, -.25, 0, .6];
    let pk = -1; g.act = i => { pk = i < 5 ? i : anyOf(at, 5); it[pk].visible = true; return { ms: [900, 900, 900, 1300, 1500][pk], lane: LANE[pk], go: GO[pk] }; };
    g.tick = (t, u) => { if (pk === 3) { hand.visible = u > 0 && u < 1; hand.position.y = .86 + (ease.io(seg(u, 0, .35)) - ease.io(seg(u, .8, 1))) * .5; } if (pk === 4) { lid.visible = u > 0 && u < 1; lid.material.opacity = (seg(u, .15, .45) - seg(u, .75, 1)) * .88; } };
  },
  who2(g) { // 모닥불가에 둘러앉은 두 사람과 빈 걸상
    const st = M(0x34363c, { flatShading: true }), fs = flame(g, -.5, .32, -.3, 1.3), L = new T.PointLight(0xffa050, 16, 7, 1.6); L.position.set(-.5, 1.1, -.3); g.add(L);
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; rock(g, .1, st, -.5 + Math.cos(a) * .36, -.3 + Math.sin(a) * .36, i); }
    for (let i = 0; i < 3; i++) cyl(g, .045, .05, .55, M(0x4a321e), -.5, .12, -.3, 7).rotation.set(1.2, i * 2.1, 0);
    kit(g, 'Stool', -1.45, 0, -.35, .78); kit(g, 'Stool', -.5, 0, -1.25, .78); kit(g, 'Stool', .45, 0, -.2, .78);
    const a = actor(g, ...RANGER({ clip: 'Sitting_Idle_Loop', x: -1.45, z: -.35, ry: Math.PI / 2 })), b = actor(g, ...PEASANT({ clip: 'Sitting_Talking_Loop', x: -.5, z: -1.25 }));
    const ft = tex(64, 96, (c, w, h) => { const gr = c.createRadialGradient(w / 2, h * .72, 2, w / 2, h * .6, h * .56); gr.addColorStop(0, '#fff6c0'); gr.addColorStop(.35, '#ffc030'); gr.addColorStop(.75, '#ff6a10'); gr.addColorStop(1, 'rgba(255,60,0,0)'); c.fillStyle = gr; c.beginPath(); c.moveTo(w / 2, 0); c.bezierCurveTo(w * .95, h * .45, w * .95, h * .95, w / 2, h); c.bezierCurveTo(w * .05, h * .95, w * .05, h * .45, w / 2, 0); c.fill(); });
    const fl = [[-.5, 0, 1], [-.64, .06, .7], [-.37, -.05, .75]].map(([x, dz, s]) => { const sp = new T.Sprite(new T.SpriteMaterial({ map: ft, transparent: true, depthWrite: false, fog: false })); sp.center.set(.5, 0); sp.position.set(x, .1, -.3 + dz); sp.s0 = s; g.add(sp); return sp; });
    let pk = -1; g.act = i => { pk = i; if (!i) a.play('Sitting_Talking_Loop'); return i ? { ms: 300, duck: .45, lane: 1.5 } : { ms: 1300, lane: 1.1, go: { x: .45, z: -.15, duck: 1, yaw: -1.2, ms: 900 } }; };
    g.tick = (t, u) => { a.mix.setTime(t); b.mix.setTime(t); flick(fs, t, 1); L.intensity = 16 + Math.sin(t * 9) * 3 + (pk ? 0 : u * 14); fs[1].scale.setScalar(1.7 + (pk ? 0 : u * 1.2)); fl.forEach((sp, i) => sp.scale.set(.46 * sp.s0 * (1 + Math.sin(t * 13 + i * 2) * .1), .86 * sp.s0 * (1 + Math.sin(t * 9 + i * 3) * .16), 1)); if (!pk) b.rotation.y = .74 * ease.io(seg(u, .05, .5)); };
  },
  who3(g) { // 길을 비스듬히 막은 짐수레와, 뒤판을 혼자 미는 사람
    const W = new T.Group(), S = .75, TH = -2.214, BACK = -1.99; g.add(W); kit(W, 'Prop_Wagon', 0, 0, .9, S); // 끌채가 +z, 높은 뒤판이 -z 끝
    const a = actor(g, ...PEASANT({ clip: 'Push_Loop', tint: 0xb8a078 }));
    let pk = -1; g.act = i => { pk = i; return i ? { ms: 300, duck: .5, lane: -1.7 } : { ms: 2200, lane: 1.3, go: { x: .55, z: 1.3, yaw: -.25, ms: 600 } }; }; // 같이 밀 때는 미는 사람 옆에 붙어 선다
    g.tick = (t, u) => { a.mix.setTime(t); const k = pk ? 0 : ease.io(u), th = TH + (-2.7 - TH) * k, rock = pk < 0 ? Math.sin(t * 2.6) * .03 : 0; // 같이 밀면 벽 쪽으로 굴러가 길이 난다
      W.rotation.y = th; W.position.set(-.54 - .7 * k + Math.sin(th) * rock, 0, -.79 - .65 * k + Math.cos(th) * rock); a.position.set(W.position.x + Math.sin(th) * BACK, 0, W.position.z + Math.cos(th) * BACK); a.rotation.y = th; };
  },
  first2(g) { // 받침대에 펼친 안내서
    const bk = item(g, -.25, 1.0, .1), bm = kit(bk, 'Book_7', 0, 0, 0, 1.7), ob = openBk(bk, 1.5); kit(g, 'BookStand', -.25, 0, 0, .82); bm.rotation.x = ob.rotation.x = .6; ob.visible = false; const gl = halo(bk, 0xffe9a8, .9, 0, .1, .1, .35);
    kit(g, 'Barrel', .95, 0, -.3, .8); kit(g, 'CandleStick_Triple', .95, .72, -.3, 1.1); const fs = flame(g, .95, 1.3, -.3, .7); kit(g, 'BookGroup_Medium_1', -1.2, 0, -.2, 1, .4);
    let pk = -1; g.act = i => { pk = i; return i ? { ms: 400, lane: 1.6 } : { ms: 1900, lane: .7, go: { x: -.25, z: 1.2, tilt: -.42, ms: 600 } }; }; // 읽을 때는 받침대 앞에 서서 내려다본다
    g.tick = (t, u) => { flick(fs, t); gl.material.opacity = .3 + Math.sin(t * 2.5) * .12 + (pk ? 0 : u * .5); if (!pk) { bm.visible = false; ob.visible = true; ob.open(ease.io(seg(u, 0, .15))); ob.turn(u < .2 ? 0 : (u * 4) % 1); } if (pk > 0) bk.rotation.x = -Math.sin(seg(u, 0, .6) * Math.PI) * .3; };
  },
  first3(g) { // 길목의 길잡이: 통 위에 지도 두루마리
    const a = actor(g, ...PEASANT({ clip: 'Idle_Talking_Loop', x: -.45, z: -.4, ry: .25, tint: 0x7aa07a })), sc = item(g, .8, .74, -.2);
    kit(g, 'Barrel', .8, 0, -.25, .8); kit(sc, 'Scroll_1', 0, 0, 0, 2.6, .5); kit(g, 'Candle_2', 1.0, .72, -.42, 1.4); const fs = flame(g, 1.0, 1.12, -.42, .6);
    let pk = -1; g.act = i => { pk = i; a.play(i ? 'Idle_Loop' : 'Interact', !i); return { ms: i ? 350 : 1200, lane: 1.62 }; };
    g.tick = (t, u) => { a.mix.setTime(t); flick(fs, t); if (!pk) stow(sc, u); };
  },
  want3(g) { // 소원을 비는 샘: 던진 동전에 물빛이 답한다
    const stone = M(0xa8acb6, { map: rep(TX.brick, 3, .5), roughness: .95 }), wood = M(0x6b4a2e), Z = -.4;
    lathe(g, [[.5, 0], [.68, 0], [.68, .6], [.6, .66], [.5, .66], [.5, 0]], stone, 0, 0, Z, 24); disc(g, .52, .52, M(0x1a4a70, { emissive: 0x2a7ab0, emissiveIntensity: .6, roughness: .1 }), 0, Z, .45);
    for (const e of [-1, 1]) cyl(g, .05, .06, 1.7, wood, e * .62, 1.49, Z, 8);
    box(g, 1.5, .09, .09, wood, 0, 2.34, Z); cyl(g, .008, .008, .98, M(0xc9b48a), .12, 1.83, Z, 5); kit(g, 'Bucket_Wooden_1', .12, 1.1, Z, .8); kit(g, 'Rope_2', 1.15, 0, .05, .8); kit(g, 'Coin_Pile', -.3, .66, Z + .58, 1.6); // 들보는 문 번호판 위로, 두레박 줄은 번호판 사이로 지나게
    const coin = item(g, 0, 1.26, 2.1); kit(coin, 'Coin', 0, 0, 0, 3); coin.visible = false;
    const gl = halo(g, 0x8fd8ff, 1.2, 0, .6, Z, .25), ring = halo(g, 0xffffff, .01, 0, .9, Z, 0); let c;
    g.act = i => { c = [0xffb070, 0xffe07a, 0xff7a50, 0x8fe3ff, 0xffffff][i] ?? 0xffffff; ring.material.color.set(c); return { ms: 1300 }; };
    g.tick = (t, u) => { if (c == null) return void (gl.material.opacity = .22 + Math.sin(t * 2) * .08);
      const k = seg(u, 0, .45); coin.position.set(0, 1.26 + (.5 - 1.26) * k + Math.sin(k * Math.PI) * .7, 2.1 + (Z - 2.1) * k); coin.rotation.x = t * 14; coin.visible = k < 1;
      const r = seg(u, .45, 1); ring.scale.setScalar(.01 + r * 4); ring.material.opacity = r > 0 ? (1 - r) * .9 : 0; gl.material.color.lerp(ring.material.color, .08); gl.material.opacity = .25 + Math.sin(r * Math.PI) * .6; };
  },
  toll2(g) { // 열린 상자와, 열쇠를 사야 열리는 잠긴 상자
    const Lc = kit(g, 'Chest_Wood', -.95, 0, -.3, .85, .3), Rc = kit(g, 'Chest_Wood', .95, 0, -.3, .85, -.3), lid = h => h.getObjectByName('Chest_Top');
    const pouch = item(g, -.95, .5, -.25); kit(pouch, 'Pouch_Large', 0, 0, 0, 1.8); kit(g, 'Coin_Pile', -.35, 0, .25, 1.6);
    const chain = kit(g, 'Chain_Coil', .95, .56, -.3, .7); kit(g, 'Barrel', 0, 0, -.8, .7); const key = item(g, 0, .68, -.8); kit(key, 'Key_Gold', 0, 0, 0, 4, .6); kit(g, 'Coin_Pile', .18, .64, -.75, 1.4);
    const gold = halo(g, 0xffd870, .01, .95, .7, -.2, 0), gl = halo(g, GOLD, .5, 0, .8, -.8, .4); let pk = -1;
    g.act = i => { pk = i; return { ms: i ? 1600 : 1000, through: 1 }; };
    g.tick = (t, u) => { const l = lid(Lc); if (l) l.rotation.x = -1.1; gl.material.opacity = .3 + Math.sin(t * 3) * .1; key.rotation.y = t;
      if (!pk) stow(pouch, u);
      if (pk > 0) { const k = ease.io(seg(u, 0, .4)); key.position.set(.95 * k, .68 + Math.sin(k * Math.PI) * .5, -.8 + .55 * k); key.scale.setScalar(Math.max(.001, 1 - seg(u, .4, .5))); gl.visible = false;
        const d = seg(u, .4, .6); chain.position.y = .56 - d * .5; chain.scale.setScalar(.7 * Math.max(.001, 1 - d));
        const o = ease.out(seg(u, .55, .85)), r = lid(Rc); if (r) r.rotation.x = -1.2 * o; gold.scale.setScalar(.01 + o * 2.4); gold.material.opacity = o * (.7 + Math.sin(t * 8) * .1); } };
  },
  toll3(g) { // 장수의 수레 좌판: 공짜 맛보기 당근과 값을 치르는 한 상
    const CT = .7; kit(g, 'Stall_Cart_Empty', .35, 0, -.55, .62); const a = actor(g, ...PEASANT({ clip: 'Idle_Talking_Loop', x: .1, z: -1.25, tint: 0xc89a5a }));
    kit(g, 'Barrel', -1.4, 0, .15, .75); kit(g, 'FarmCrate_Carrot', -1.4, .68, .15, .62); const car = item(g, -1.4, 1.0, .15); kit(car, 'Carrot', -.2, 0, 0, 1.3).rotation.z = -1.25;
    const meal = item(g, .1, CT, -.4); kit(meal, 'Table_Plate', 0, 0, 0, 1.5); kit(meal, 'Mug', .36, 0, 0, 1.6); kit(meal, 'Table_Fork', -.33, 0, .05, 1.5); sph(meal, .1, M(0xc8904a, { roughness: .8 }), 0, .06, 0).scale.set(1.3, .6, 1);
    const coin = item(g, 0, 1.26, 2.1); kit(coin, 'Coin', 0, 0, 0, 3); coin.visible = false;
    let pk = -1; g.act = i => { pk = i; a.play('Interact', 1); return { ms: i ? 1500 : 1000, lane: 1.6 }; };
    g.tick = (t, u) => { a.mix.setTime(t); if (pk < 0) return; if (!pk) return stow(car, u);
      const k = seg(u, 0, .35); coin.visible = k > 0 && k < 1; coin.position.set(.1 * k, 1.26 - .15 * k + Math.sin(k * Math.PI) * .4, 2.1 - 3.2 * k); coin.rotation.x = t * 14; stow(meal, u, .4, .88); };
  },
  body2(g) { // 가파른 돌계단과 줄에 매달린 승강 궤짝
    kit(g, 'Stairs_Exterior_Straight', -.85, 0, -.5, [.95, 1.25, .9]); kit(g, 'Stairs_Exterior_Straight', -.85, 1.25, -2.3, [.95, 1.25, .9]);
    const lift = item(g, 1.05, .06, -.4), rope = M(0xc9b48a), wood = M(0x6b4a2e, { map: rep(TX.wood || null, 1, 1) }), dk = new T.MeshBasicMaterial({ color: 0x0c0a08 }); box(lift, .95, .07, .95, wood, 0, 0, 0); box(lift, .95, .22, .04, wood, 0, .14, -.45); for (const e of [-1, 1]) box(lift, .04, .22, .95, wood, e * .455, .14, 0);
    for (const e of [-1, 1]) for (const f of [-1, 1]) cyl(lift, .012, .012, 3.4, rope, e * .42, 1.75, f * .42, 5);
    for (const [x, z, w, d] of [[-.85, -2.6, 1.8, 2.6], [1.05, -.4, 1.15, 1.15]]) { const h = put(g, new T.PlaneGeometry(w, d), dk, x, HT - .03, z); h.rotation.x = Math.PI / 2; h.castShadow = false; } box(g, 1.2, .1, .14, wood, 1.05, HT - .3, -.4); cyl(g, .09, .09, .1, M(0x5a5d66), 1.05, HT - .42, -.4, 14).rotation.x = Math.PI / 2; // 위층으로 뚫린 구멍, 들보와 도르래
    let pk = -1; g.act = i => { pk = i; return i ? { ms: 2600, rise: 1.75, go: { x: 1.05, z: -.25, duck: 1, ms: 900 } } : { ms: 50, up: { x: -.85, z: .4, n: 6.5, ms: 230, tilt: .12 } }; }; // 뛰어 올라가 위층 구멍으로 · 궤짝에 앉은 채 함께 올라간다
    g.tick = (t, u) => { lift.position.y = .06 + (pk > 0 ? ease.io(u) * 1.75 : Math.sin(t * 1.5) * .02); };
  },
  body3(g) { // 길을 막은 돌무더기와 꽂혀 있는 곡괭이
    const st = M(0x8a8e98, { map: rep(TX.brick, .3, .3), roughness: 1, flatShading: true });
    const rs = [[-1.45, -.3, .5], [-.8, -.45, .62], [-.15, -.3, .55], [.5, -.4, .5], [-1.1, .15, .36], [-.45, .2, .4], [.2, .2, .34], [-.75, -.4, .4, 1], [0, -.35, .36, 1]].map(([x, z, r, up], i) => { const m = put(g, new T.DodecahedronGeometry(r, 0), st, x, up ? r * 2.7 : r * .7, z); m.rotation.set(i, i * 2, i * 3); m.h = m.position.clone(); m.v = [(x < -.3 ? -1 : 1) * (1.5 + i % 3 * .5), 2 + i % 3, -1.5 - i % 2]; return m; });
    const px = item(g, .1, 1.15, .5); kit(px, 'Pickaxe_Bronze', 0, 0, 0, 1.1); px.rotation.z = -.5; const sp = sparks(g, 12, 0xffd090);
    let pk = -1, hits = 0, t1 = 0; g.act = i => { pk = i; return i ? { ms: 300, lane: 1.62, duck: .3 } : { ms: 1600, through: 1 }; };
    g.tick = (t, u) => { sp.tick(t); if (pk) return;
      const w = [.1, .32, .54].map(s => seg(u, s, s + .18)), n = w.filter(v => v >= 1).length, cur = w.find(v => v > 0 && v < 1) || 0, up = cur < .65 ? cur / .65 : 1 - (cur - .65) / .35;
      px.position.set(.1 - up * .1, 1.15 + up * .5, .5 + up * .6); px.rotation.set(up * 1.1, 0, -.5 + up * .5);
      if (n > hits) { hits = n; g.kick = .7; sp.at(-.2, .9, .2, t); if (n === 3) t1 = t; }
      if (t1) { const ag = t - t1; rs.forEach(m => { m.position.set(m.h.x + m.v[0] * ag, Math.max(.12, m.h.y + m.v[1] * ag - 5 * ag * ag), m.h.z + m.v[2] * ag); m.rotation.x += .1; m.scale.setScalar(Math.max(.35, 1 - ag * .5)); }); px.scale.setScalar(Math.max(.001, 1 - ag * 2)); } };
  },
  mood3(g, at = []) { // 책 다섯 권: 펴면 책 속 빛깔이 쏟아진다
    const C = [0xffa8d0, 0x4a3038, 0x48b0ff, 0xa070e0, 0xd8c8a8], G2 = [0xffa8d0, 0xc01828, 0x48d0ff, 0xb070ff, 0xfff0d0], top = .81; kit(g, 'Table_Large', 0, 0, -.1, [.98, 1, .8]);
    const it = C.map((c, i) => { const o = item(g, -1.2 + i * .6, top, 0); kit(o, 'Book_7', 0, .36, 0, 2, 0, c).rotation.x = Math.PI / 2 - .12; return o; }); only(at, it);
    let pk, w, sp, done = 0; g.act = i => { const k = it[i] ? i : 4; pk = it[k]; w = wash(g, G2[k]); sp = sparks(g, 12, G2[k]); return { ms: 1700 }; };
    g.tick = (t, u) => { it.forEach((o, i) => { if (o !== pk) o.rotation.z = Math.sin(t * 1.7 + i * 1.3) * .04; }); if (!pk) return; fly(pk, u, .05, .6); if (u > .55 && !done) { done = 1; sp.at(0, 1.3, 1.6, t); } sp.tick(t); w(ease.io(seg(u, .5, 1)) * .7); };
  },
  fight2(g, at = []) { // 훈련장의 허수아비 과녁
    const HIT = [0, 1.25, -1], d = kit(g, 'Dummy', 0, 0, -1.15, 1.05), A = arms(g, at, HIT), stuck = kit(d, 'arrow', 0, 1.2, .3, .8, 0, 0xc9b79c); stuck.rotation.x = Math.PI / 2; stuck.visible = false;
    const AX = new T.Vector3(); let pk = -1, hit = 0, tf = 0; g.act = i => { pk = i; return { ms: i === 2 ? 300 : 1900, lane: .72 }; };
    g.tick = (t, u) => { if (pk < 0 || pk === 2) return void (d.rotation.z = Math.sin(t * 1.3) * .02);
      if (pk ? A.slash(t, u) : A.shoot(t, u, .38, .2)) { hit++; stuck.visible = !pk; }
      if (hit) { tf ||= t; const f = ease.in(clamp((t - tf) * 1.7)); d.quaternion.setFromAxisAngle(AX.set(pk ? -.6 : -.8, 0, pk ? .8 : .6), f * 1.45); } }; // 맞은 과녁은 발을 제자리에 둔 채 왼쪽 뒤로 비스듬히 넘어간다
  },
  fight3(g, at = []) { // 장터 놀이판: 통 위의 사과
    const HIT = [0, 1.02, -.9], A = arms(g, at, HIT), red = M(0xd8342c, { roughness: .4 }); kit(g, 'Barrel', 0, 0, -.9, 1); kit(g, 'Barrel_Apples', -.78, 0, -1.25, .85);
    const ap = item(g, ...HIT), whole = sph(ap, .12, red, 0, 0, 0), hs = [-1, 1].map(e => { const h = sph(ap, .12, red, e * .03, 0, 0); h.scale.x = .5; h.visible = false; return h; }); cyl(ap, .008, .008, .07, M(0x4a321e), 0, .14, 0, 5); whole.scale.y = .9; sph(whole, .04, M(0x5fae5a), .05, .17, 0).scale.set(1.6, .3, .8); sph(whole, .05, M(0xf08a6a), -.045, .04, .075).scale.z = .5; // 잎과 밝은 볼(둥근 사과로 읽히게)
    let pk = -1, th = 0; g.act = i => { pk = i; return { ms: i === 2 ? 1000 : 1600, lane: .75 }; };
    g.tick = (t, u) => { if (pk < 0) return; if (pk === 2) return stow(ap, u, .2, .8);
      if (pk ? A.slash(t, u) : A.shoot(t, u)) th = t; if (!th) return; const ag = t - th;
      if (pk) { whole.visible = false; hs.forEach((h, k) => { const e = k ? 1 : -1; h.visible = true; h.position.set(e * (.03 + ag * 1.1), ag * 1.6 - 4 * ag * ag, ag * .3); h.rotation.z = -e * ag * 6; }); }
      else { ap.position.set(HIT[0] + ag * .5, HIT[1] + ag * 3 - 4.5 * ag * ag, HIT[2] - ag * 5); ap.rotation.x = -ag * 12; } };
  },
  dark2(g) { // 어둠 속에서 덜컹거리는 사슬 감긴 궤짝
    const B = new T.Group(); B.position.set(0, 0, -.4); g.add(B); const ch = kit(B, 'Chest_Wood', 0, 0, 0, 1.05), chain = kit(B, 'Chain_Coil', 0, .7, 0, .95), red = halo(g, 0xff3020, .01, 0, .8, -.3, 0), e = eyes(g, 0, .78, -.2, .1, .035, 0xff5030, 6), L = new T.PointLight(0xff3020, 0, 7, 1.5); L.position.set(0, 1, 0); g.add(L); e.forEach(o => o.visible = false);
    kit(g, 'Candle_2', -1.2, 0, .2, 1.6); const fs = flame(g, -1.2, .45, .2, .5), CL2 = new T.PointLight(0xffb060, 3.5, 3.5, 1.6); CL2.position.set(-.9, .7, .4); g.add(CL2);
    let pk = -1; g.act = i => { pk = i; return i ? { ms: 700, dark: 0 } : { ms: 1500, shake: .5 }; };
    g.tick = (t, u) => { flick(fs, t, .7); const kn = Math.max(0, Math.sin(t * 2.2)) ** 8; B.rotation.z = Math.sin(t * 40) * .05 * kn * (pk < 0 ? 1 : pk ? 1 - u : 0); B.position.y = pk < 0 ? kn * .03 : 0;
      if (pk) return; const d = seg(u, 0, .3); chain.position.set(d * .9, .7 - d * d * .65, d * .5); chain.rotation.z = -d * 1.2; const o = ease.back(seg(u, .35, .6)), l = ch.getObjectByName('Chest_Top'); if (l) l.rotation.x = -1.25 * o;
      const r = seg(u, .4, 1); red.scale.setScalar(.01 + r * 3.2); red.material.opacity = r * .8; L.intensity = r * 30; e.forEach(x => { x.visible = r > .1; x.scale.setScalar(1 + r * 2.5); x.position.z = -.2 + r * 1.2; x.position.y = .78 + r * .5; }); };
  },
  dark3(g) { // 혼자 끓는 솥과 김 속의 얼굴
    const gr = 0x6aff8a; kit(g, 'Cauldron', 0, 0, -.4, 1.1); halo(g, gr, 1.6, 0, .95, -.4, .5); flame(g, 0, .12, -.4, .8, 0x40ff70); const L = new T.PointLight(gr, 4, 3.8, 1.5); L.position.set(0, 1.2, -.2); g.add(L);
    const st = Array.from({ length: 7 }, () => halo(g, 0xb8ffc8, .5, 0, 1, -.4, .2)), e = eyes(g, 0, 1.75, -.4, .13, .045, 0xeaffea, 5);
    kit(g, 'Barrel', 1.2, 0, -.1, .7); kit(g, 'CandleStick_Triple', 1.2, .63, -.1, 1.1);
    let pk = -1; g.act = i => { pk = i; return i ? { ms: 700, back: 1, dark: 0 } : { ms: 1300, through: 1, shake: .3 }; };
    g.tick = (t, u) => { st.forEach((s, i) => { const p = (t * .35 + i / 7) % 1; s.position.set(Math.sin(t + i * 2) * .25 * p, 1 + p * 1.3, -.4); s.scale.setScalar(.3 + p * .9); s.material.opacity = (1 - p) * .28; }); L.intensity = 4 + Math.sin(t * 5);
      const a = pk > 0 ? 1 - u : .55 + Math.sin(t * .9) * .45, k = pk ? 0 : ease.in(u); e.forEach(o => { o.visible = a > .25; o.scale.setScalar(1 + k * .5); o.position.y = 1.75 - k * .2; o.position.z = -.4 + k * 1.3; }); };
  },
  camp2(g) { // 불 꺼진 대장간: 모루 · 숫돌 · 작업대 · 화덕
    const br = M(0xa09890, { map: rep(TX.brick, .6, .4), roughness: .95 }); kit(g, 'Anvil', -.1, 0, .05, 1, .3); kit(g, 'Whetstone', -1.3, 0, -.5, .75, .4); kit(g, 'Workbench', 1.2, 0, -.7, .6, -.3);
    box(g, 1.1, .7, .7, br, -.1, .35, -1.2); box(g, .8, .1, .5, M(0x15120f), -.1, .73, -1.15);
    const fs = flame(g, -.1, .98, -1.1, 1.5), L = new T.PointLight(0xff8a30, 0, 8, 1.5); L.position.set(-.1, 1.2, -.8); g.add(L); flick(fs, 0, 0);
    const sw = item(g, -.35, .6, .05); kit(sw, 'Sword_Bronze', 0, 0, 0, .9); sw.rotation.z = -Math.PI / 2; sw.visible = false; const gl = halo(sw, 0xffa040, 1.1, 0, .4, 0, 0);
    const hm = item(g, .55, .65, .2), steel = M(0x8a909c, { metalness: .7, roughness: .35 }); cyl(hm, .018, .018, .46, M(0x5a4028), -.23, 0, 0, 8).rotation.z = Math.PI / 2; box(hm, .1, .17, .1, steel, -.47, 0, 0);
    const sp = sparks(g, 10, 0xffb040); let pk = -1, hits = 0;
    g.act = i => { pk = i; return i ? { ms: 300 } : { ms: 1800, lane: 1.0 }; };
    g.tick = (t, u) => { sp.tick(t); if (pk) return; const f = seg(u, 0, .22); flick(fs, t, f); L.intensity = f * (22 + Math.sin(t * 9) * 4); sw.visible = u > .22;
      const w = [.28, .46, .64].map(s => seg(u, s, s + .15)), n = w.filter(v => v >= 1).length, cur = w.find(v => v > 0 && v < 1) || 0, up = cur < .7 ? cur / .7 : 1 - (cur - .7) / .3; hm.rotation.z = -up * 1.2;
      if (n > hits) { hits = n; g.kick = .35; sp.at(-.1, .68, .1, t); }
      const r = seg(u, .8, 1); gl.material.opacity = (hits / 3) * .5 + r * .3; sw.position.y = .6 + ease.io(r) * .45; };
  },
  camp3(g) { // 주인 없는 밭과 빈 좌판
    const CT = .7; ridge(g, -.9, -.1, 4, .24); // 밭: 두둑을 돋운 이랑 네 줄
    const cs = Array.from({ length: 6 }, (_, i) => { const o = item(g, -1.5 + (i % 3) * .6, -.12, .05 + (i / 3 | 0) * .42); kit(o, 'Carrot', 0, 0, 0, 1.2); return o; });
    kit(g, 'Bucket_Wooden_1', -.2, 0, .6, .9); kit(g, 'Stall_Empty', 1.05, 0, -.7, .72);
    const full = [kit(g, 'FarmCrate_Carrot', .78, CT, -.6, .55), kit(g, 'FarmCrate_Apple', 1.33, CT, -.6, .55)], emp = kit(g, 'FarmCrate_Empty', 1.05, CT, -.6, .6); full.forEach(f => f.visible = false);
    const coin = kit(g, 'Coin_Pile', 1.05, CT, -.32, 2); coin.visible = false; const gl = halo(g, GOLD, .01, 1.05, 1, -.4, 0);
    let pk = -1; g.act = i => { pk = i; return { ms: i ? 900 : 1600, lane: .15 }; };
    g.tick = (t, u) => { if (pk < 0) return; if (pk) return stow(cs[4], u, .1, .85);
      cs.forEach((o, i) => { const k = ease.io(seg(u, i * .07, i * .07 + .4)); o.position.set(o.home.x + (1.05 - o.home.x) * k, -.12 + k * (CT + .25) + Math.sin(k * Math.PI) * .6, o.home.z + (-.6 - o.home.z) * k); o.scale.setScalar(k >= 1 ? .001 : 1); });
      const f = u > .6; emp.visible = !f; full.forEach(x => x.visible = f); coin.visible = u > .8; const r = seg(u, .8, 1); gl.scale.setScalar(.01 + Math.sin(r * Math.PI) * 2); gl.material.opacity = Math.sin(r * Math.PI) * .6; };
  },
  riddle2(g) { // 두다 만 판: 한 수면 끝난다
    kit(g, 'Table_Large', 0, 0, -.1, [.55, 1, 1.25]); kit(g, 'Stool', -1.05, 0, -.1, .75); kit(g, 'Stool', 1.05, 0, -.1, .75);
    const B = item(g, 0, .82, 0, 1.25), bt = tex(256, 256, (c, w) => { for (let i = 0; i < 64; i++) { c.fillStyle = (i + (i >> 3)) % 2 ? '#8a6238' : '#d8bc88'; c.fillRect(i % 8 * 32, (i >> 3) * 32, 32, 32); } c.strokeStyle = '#3a2412'; c.lineWidth = 10; c.strokeRect(0, 0, w, w); });
    box(B, .84, .03, .84, M(0xffffff, { map: bt }), 0, .015, 0);
    const P = [[1, 1, 0], [2, 2, 1], [5, 2, 0], [6, 5, 1], [3, 6, 1], [4, 4, 1], [1, 5, 0], [6, 1, 0]].map(([cx, cz, d]) => { const o = item(B, -.3675 + cx * .105, .045, -.3675 + cz * .105); kit(o, 'Coin', 0, 0, 0, 1.5, 0, d ? 0x3a3a4a : 0xfff0c0).rotation.x = Math.PI / 2; cyl(o, .036, .04, .03, M(d ? 0x2a2a38 : 0xf2e2b0), 0, -.014, 0, 16); return o; });
    const gl = halo(g, 0x7dffb0, .01, 0, 1.05, 0, 0); let pk = -1;
    g.act = i => { pk = i; return i > 1 ? { ms: 300, lane: 1.72 } : i ? { ms: 700, shake: .6 } : { ms: 1400, go: { z: 1.75, duck: .45, tilt: -.12, ms: 700 } }; }; // 0: 앉아서 한 수를 둔다. 1: 판을 엎는다. 2: 판은 그대로 두고 옆으로 지나간다
    g.tick = (t, u) => { if (pk < 0 || pk > 1) return;
      if (!pk) { const k = ease.io(seg(u, .25, .55)), o = P[0]; o.position.set(o.home.x + .21 * k, .045 + Math.sin(k * Math.PI) * .18, o.home.z + .21 * k); P[1].scale.setScalar(Math.max(.001, 1 - seg(u, .5, .65))); const r = seg(u, .55, 1); gl.scale.setScalar(.01 + r * 2.4); gl.material.opacity = Math.sin(r * Math.PI) * .7; }
      else { const k = ease.out(u); B.rotation.z = k * 2.4; B.position.set(k * .9, .82 + Math.sin(k * Math.PI) * .7, 0); P.forEach((o, i) => { o.position.y = .045 + k * (.3 + i * .12); o.position.x = o.home.x + k * (i - 3) * .12; }); } };
  },
  riddle3(g) { // 길을 막은 책장: 책등의 숫자 순서대로 뽑으면 갈라진다
    const hs = [-1, 1].map(e => { const h = item(g, e * .72 - .14, 0, -.5); kit(h, 'Bookcase_2', 0, 0, 0, [1, .95, 1]); h.e = e; for (const y of [.78, 1.22, 1.66]) for (const x of [-.33, .33]) kit(h, 'BookGroup_Medium_1', x, y, .02, .6, (x + y) * 9 % 1 > .5 ? Math.PI : 0); return h; }), S2 = [[0, -.2, 1.22], [1, .25, 1.66], [1, -.15, .78]];
    const bs = S2.map(([s, x, y], i) => { const o = item(hs[s], x, y, .02); kit(o, 'Book_7', 0, .2, .1, 1.5, 0, [0x8fe3ff, 0xffd070, 0xff9a8a][i]).rotation.set(Math.PI / 2, 0, Math.PI / 2); o.gl = halo(o, [0x8fe3ff, 0xffd070, 0xff9a8a][i], .7, 0, .2, .22, .6); return o; });
    let pk = -1; g.act = i => { pk = i; return i > 1 ? { ms: 500, lane: 1.72, yaw: -.5, duck: .25 } : i ? { ms: 800, through: 1, shake: .8 } : { ms: 1700, through: 1 }; }; // 2: 아무것도 건드리지 않고 오른쪽 벽과 책장 사이 틈으로 몸을 틀어 지나간다
    g.tick = (t, u) => { bs.forEach((o, i) => { o.gl.material.opacity = .35 + Math.sin(t * 3 + i * 2) * .15; if (!pk) { const k = ease.io(seg(u, i * .18, i * .18 + .2)); o.position.z = .02 + k * .3; o.gl.material.opacity = .4 + k * .5; } });
      if (!pk) { const k = ease.io(seg(u, .62, 1)); hs.forEach(h => h.position.x = h.e * (.72 + k * 1.25) - .14); }
      if (pk === 1) hs.forEach(h => h.rotation.x = -ease.in(u) * 1.5); };
  },
  fall2(g) { // 눈앞에서 깨진 항아리
    g.jolt = 1; kit(g, 'Workbench', -.9, 0, -.6, .65, .15); kit(g, 'Bucket_Wooden_1', -1.5, 0, .15, .9);
    const rub = [kit(g, 'Vase_Rubble_Medium', .35, 0, .1, 1.3), kit(g, 'Vase_Rubble_Medium', .8, 0, -.35, 1, 2)], whole = item(g, .45, 0, -.1); kit(whole, 'Vase_2', 0, 0, 0, 1.3);
    kit(g, 'Vase_4', 1.35, 0, -.6, 1.1); kit(g, 'Vase_2', 1.25, 0, .15, .8); kit(g, 'Vase_4', -.45, .58, -.6, .8); const fresh = item(g, -1.05, .58, -.6); kit(fresh, 'Vase_4', 0, 0, 0, 1.7); fresh.scale.setScalar(.001); const gl = halo(g, 0xffe9a8, .01, 0, .5, 0, 0);
    let pk = -1, t0; g.act = i => { pk = i; return i ? { ms: 1400 } : { ms: 1800, lane: .3, go: { x: -.75, z: .75, tilt: -.25, ms: 600 } }; }; // 새로 빚을 때는 깨진 조각을 바닥에 둔 채 작업대 앞으로 가서, 다른 모양의 새 항아리가 돌며 올라오는 것을 본다
    g.tick = (t, u) => { t0 ??= t; const f = pk < 0 ? clamp((t - t0 - 1.5) * 3) : 1; // 다가서는 사이 넘어져 깨진다
      whole.rotation.z = pk > 0 ? 0 : -ease.in(f) * 1.5; whole.visible = pk > 0 ? u > .6 : f < 1; rub.forEach(r => r.visible = pk > 0 ? u < .6 : f >= 1);
      const r = Math.sin(seg(u, .4, .95) * Math.PI);
      if (!pk) { fresh.scale.setScalar(Math.max(.001, ease.back(seg(u, .2, .8)))); fresh.rotation.y = u * 8; gl.position.set(-1.05, 1, -.5); gl.scale.setScalar(.01 + r * 2.4); gl.material.opacity = r * .7; }
      if (pk > 0) { const k = seg(u, 0, .6); rub.forEach(x => { x.position.y = k * .5; x.rotation.y += .2; x.position.x += (.45 - x.position.x) * .1; x.position.z += (-.1 - x.position.z) * .1; }); whole.position.y = .5 * (1 - ease.out(seg(u, .6, 1))); gl.position.set(.45, .6, .1); gl.scale.setScalar(.01 + r * 3); gl.material.opacity = r * .8; } };
  },
  fall3(g) { // 눈을 뜨니 침대 위: 발치 너머로 방이 보인다
    kit(g, 'Bed_Twin1', 0, 0, 1.6, .9); kit(g, 'Nightstand_Shelf', -1.35, 0, .9, .8, .3); kit(g, 'Candle_2', -1.35, .98, .9, 1.6); const fs = flame(g, -1.35, 1.42, .9, .6);
    kit(g, 'Stool', 1.3, 0, .4, .8); kit(g, 'Mug', 1.3, .47, .4, 1.8); cyl(g, .9, .9, .035, M(0xffffff, { map: tex(128, 128, (c, w) => { [['#6a3a44', 64], ['#c8a860', 56], ['#7a2c3a', 50], ['#d8c8a0', 30], ['#6a3a44', 24]].forEach(([col, r]) => { c.fillStyle = col; c.beginPath(); c.arc(w / 2, w / 2, r, 0, 7); c.fill(); }); }) }), 0, .018, -.3, 32).scale.z = .55; // 두께와 무늬가 있는 둥근 깔개
    let pk = -1; g.act = i => { pk = i; return i ? { ms: 1300, duck: 1, dark: .85, through: 1 } : { ms: 500, through: 1 }; };
    g.tick = t => flick(fs, t);
  },
  play2(g, at = []) { // 주막 상: 한 잔 · 차례로 나오는 한 상 · 줄지 않는 솥
    const top = .81; kit(g, 'Table_Large', 0, 0, 0, [.8, 1, .9]); const it = [item(g, -.78, top, .05), item(g, 0, top, .08), item(g, .78, top, 0)];
    kit(it[0], 'Mug', 0, 0, 0, 2.4, .5);
    kit(it[1], 'Table_Plate', 0, 0, 0, 1.5); kit(it[1], 'Table_Fork', -.33, 0, .05, 1.5); kit(it[1], 'Table_Knife', .33, 0, .05, 1.5); sph(it[1], .1, M(0xc8904a, { roughness: .8 }), 0, .07, 0).scale.set(1.3, .6, 1); kit(it[1], 'Chalice', .2, 0, -.26, 1.5);
    kit(it[2], 'Pot_1', 0, 0, 0, 1.25); const st = Array.from({ length: 4 }, () => halo(it[2], 0xffffff, .3, 0, .3, 0, .2));
    kit(g, 'Candle_2', -.3, top, -.3, 1.5); const fs = flame(g, -.3, top + .44, -.3, .6); only(at, it);
    let pk; g.act = i => { pk = it[i]; return i === 2 ? { ms: 1500, lane: 1.75, go: { x: .78, z: 1.05, duck: .75, tilt: -.3, ms: 700 } } : { ms: 1200 }; }; // 솥은 들지 않는다: 그 앞에 눌러앉는다
    g.tick = (t, u) => { flick(fs, t); st.forEach((s, i) => { const p = (t * .4 + i / 4) % 1; s.position.set(Math.sin(t + i * 2) * .08, .28 + p * .6, 0); s.scale.setScalar(.2 + p * .4); s.material.opacity = (1 - p) * .25; }); if (pk && pk !== it[2]) stow(pk, u); };
  },
});
// ── 벌 4·5와, 묻는 방식이 다른 벌(하나를 받아들일지 · 하나를 버릴지 · 둘로만 가르기) ──
const BACK = (ms = 350) => ({ ms, back: 1 }); // 가던 길을 버리고 뒤돌아 나간다
const post = (g, x, z, h = 1.2) => cyl(g, .04, .05, h, M(0x6b5236), x, h / 2, z, 8);
const note = (g, w, h, c, x, y, z) => { const m = put(g, new T.PlaneGeometry(w, h), M(c, { roughness: 1, side: T.DoubleSide }), x, y, z); m.castShadow = false; return m; };
// 손에서 날아가는 동전: (t, u, x, y, z, a, b) u가 a~b를 지나는 동안 그 자리로 간다
const coinTo = g => { const c = item(g, 0, 1.26, 2.1); kit(c, 'Coin', 0, 0, 0, 3); c.visible = false; return (t, u, x, y, z, a = 0, b = .35) => { const k = seg(u, a, b); c.visible = k > 0 && k < 1; c.position.set(x * k, 1.26 + (y - 1.26) * k + Math.sin(k * Math.PI) * .4, 2.1 + (z - 2.1) * k); c.rotation.x = t * 14; }; };
// 글이 적힌 나무 팻말
const board = (g, text, x, y, z, w = .9) => { const h = w * .36, t = tex(256, 92, (c, cw, ch) => { c.fillStyle = '#7a5a36'; c.fillRect(0, 0, cw, ch); c.strokeStyle = '#3a2412'; c.lineWidth = 8; c.strokeRect(0, 0, cw, ch); c.fillStyle = '#f6e8c4'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `bold ${text.length > 5 ? 24 : 46}px sans-serif`; c.fillText(text, cw / 2, ch / 2 + 2); });
  box(g, w, h, .04, M(0x6b4a2e), x, y, z); const p = put(g, new T.PlaneGeometry(w * .96, h * .9), new T.MeshBasicMaterial({ map: t, color: 0xd0d0d0 }), x, y, z + .025); p.castShadow = false; return p; };
// 길을 막은 벽과 둥근 문틀. 문짝을 주면 그 경첩을 돌려준다
function gate(g, z = -.7, door = 'Door_2_Round') {
  const wall = new T.Shape([[-HW, 0], [HW, 0], [HW, HT], [-HW, HT]].map(p => new T.Vector2(...p))); wall.holes.push(arch(0, .56, 2.32));
  put(g, new T.ShapeGeometry(wall, 24), M(0x9a9ea8, { map: rep(TX.brick, .4, .4), roughness: .95 }), 0, 0, z).castShadow = false; kit(g, 'DoorFrame_Round_Brick', 0, 0, z + .02, 1);
  const h = new T.Group(); h.position.set(-.56, 0, z + .03); g.add(h); if (door) kit(h, door, 0, 0, 0, 1); return h;
}
// 같은 바깥 풍경(언덕 · 집 · 나무 · 해). k: 0 낮, 1 저녁, 2 밤
const scape = (c, w, h, sky = '#8fd0f0', k = 0) => { c.fillStyle = sky; c.fillRect(0, 0, w, h); c.fillStyle = k > 1 ? '#f4f4e0' : '#fff2a8'; c.beginPath(); c.arc(w * (.8 - k * .28), h * (.22 + (k === 1) * .2), h * .1, 0, 7); c.fill();
  c.fillStyle = k > 1 ? '#2f6a4a' : '#5fae5a'; c.beginPath(); c.ellipse(w * .35, h * 1.05, w * .6, h * .5, 0, 0, 7); c.fill(); c.fillStyle = k > 1 ? '#1f4a3a' : '#3d8a50'; c.beginPath(); c.ellipse(w * .9, h * 1.1, w * .5, h * .4, 0, 0, 7); c.fill();
  c.fillStyle = '#e8d8b8'; c.fillRect(w * .3, h * .5, w * .22, h * .2); c.fillStyle = '#c8503c'; c.beginPath(); c.moveTo(w * .27, h * .5); c.lineTo(w * .41, h * .34); c.lineTo(w * .55, h * .5); c.fill(); c.fillStyle = k > 1 ? '#ffd870' : '#6a4a2e'; c.fillRect(w * .38, h * .58, w * .06, h * .12);
  c.fillStyle = '#6a4a2e'; c.fillRect(w * .68, h * .5, w * .03, h * .16); c.fillStyle = '#2f7a44'; c.beginPath(); c.arc(w * .695, h * .45, h * .1, 0, 7); c.fill(); };
const scapeTex = (px, w = 320, h = 256) => { const t = tex(px ? Math.round(w / 16) : w, px ? Math.round(h / 16) : h, scape); if (px) { t.magFilter = t.minFilter = T.NearestFilter; t.generateMipmaps = false; } return t; }; // px: 네모난 점으로
const die = (g, x, y, z, s = .12) => { const d = item(g, x, y, z), pip = M(0x1a1410); rbox(d, s, s, s, M(0xf2ead8, { roughness: .4 }), 0, 0, 0, s * .16); for (const [px, pz] of [[0, 0], [-.27, -.27], [.27, .27]]) sph(d, s * .1, pip, px * s, s / 2, pz * s).scale.y = .4; for (const e of [-1, 1]) sph(d, s * .1, pip, e * s * .25, e * s * .25, s / 2).scale.z = .4; return d; };
const sprout = (g, x, y, z, s = 1) => { const o = item(g, x, y, z, s); cyl(o, .012, .016, .18, M(0x5fae5a), 0, .09, 0, 6); for (const e of [-1, 1]) { const l = sph(o, .07, M(0x6fc468, { roughness: .7 }), e * .06, .19, 0); l.scale.set(1, .25, .6); l.rotation.z = e * .5; } return o; };
const boardTex = () => tex(256, 256, (c, w) => { for (let i = 0; i < 64; i++) { c.fillStyle = (i + (i >> 3)) % 2 ? '#8a6238' : '#d8bc88'; c.fillRect(i % 8 * 32, (i >> 3) * 32, 32, 32); } c.strokeStyle = '#3a2412'; c.lineWidth = 10; c.strokeRect(0, 0, w, w); });
const token = (g, x, y, z, dark) => { const o = item(g, x, y, z); cyl(o, .036, .04, .03, M(dark ? 0x2a2a38 : 0xf2e2b0), 0, 0, 0, 16); return o; };
// 손에 든 물건은 줄어들어 사라지지 않고, 든 손을 내리듯 화면 아래로 빠진다(fly와 같은 길로 와서 b 뒤에 내려간다)
const stow = (o, u, a = .3, b = .85) => { const k = ease.io(seg(u, a, b)), d = ease.in(seg(u, b, 1)); o.position.lerpVectors(o.home, TGT, k); o.position.y += Math.sin(k * Math.PI) * .22 - d * 1.15; o.position.x += d * .45; o.rotation.y = Math.sin(k * Math.PI) * .5; };
// 구덩이 속: 건너편 돌벽이 깊어질수록 어두워진다(그림 위쪽이 먼 쪽). round면 둥근 구멍
const pitTex = round => tex(512, 512, (c, w, h) => { c.fillStyle = '#020203'; c.fillRect(0, 0, w, h); c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,.8)';
  for (let r = 0; r < 8; r++) for (let i = 0; i < 14; i++) { const k = r / 8, k1 = (r + 1) / 8, v = (1 - k) ** 1.5 * (70 + R() * 40), q = (i + (r % 2) * .5) / 14; c.fillStyle = `rgb(${v * 1.9 | 0},${v * 1.75 | 0},${v * 1.65 | 0})`; c.beginPath();
    if (round) { const a0 = q * Math.PI * 2, a1 = a0 + Math.PI / 7; c.arc(w / 2, h / 2 + k * h * .17, w / 2 * (1 - k * .6), a0, a1); c.arc(w / 2, h / 2 + k1 * h * .17, w / 2 * (1 - k1 * .6), a1, a0, true); } else c.rect((q - .04) * w, k * h * .62, w / 14, h * .62 / 8 + 1);
    c.closePath(); c.fill(); c.stroke(); }
  if (round) { c.fillStyle = '#020203'; c.beginPath(); c.arc(w / 2, h * .67, w * .2, 0, 7); c.fill(); } });
// 밭 이랑: 흙 알갱이 무늬의 두둑(반쯤 묻힌 둥근 둑) n줄. 줄 사이로 바닥이 보인다
const ridge = (g, x, z0, n = 4, dz = .22) => { const m = M(0xffffff, { map: tex(64, 64, (c, w) => { c.fillStyle = '#5e452f'; c.fillRect(0, 0, w, w); for (let i = 0; i < 120; i++) { c.fillStyle = ['#4a3524', '#7a5c3e', '#3a281a'][i % 3]; c.fillRect(R() * w, R() * w, 3, 3); } }) }); for (let i = 0; i < n; i++) cyl(g, .085, .085, 1.8, m, x, .01, z0 + i * dz, 10).rotation.z = Math.PI / 2; };
// 펼쳐지는 책(두께 있는 표지·속지·글줄). open(0) 덮임 → open(1) 펼침
const openBk = (g, s = 1) => { const o = new T.Group(), pg = M(0xf0e6c8), cv = M(0x7a2c2c), ink = M(0x4a3a2a); o.scale.setScalar(s); g.add(o);
  o.h = [-1, 1].map(e => { const h = new T.Group(); o.add(h); box(h, .2, .012, .28, cv, e * .1, 0, 0); box(h, .19, .03, .265, pg, e * .1, .02, 0); for (let i = 0; i < 6; i++) box(h, .14, .003, .012, ink, e * .1, .036, -.1 + i * .04); return h; });
  const tp = new T.Group(); o.add(tp); box(tp, .185, .003, .26, pg, .095, .04, 0); o.turn = k => { tp.rotation.z = Math.PI * k; }; // 넘어가는 낱장
  o.open = k => { o.h[1].rotation.z = Math.PI * (1 - k); tp.visible = k >= 1; }; o.open(0); return o; };

Object.assign(PROPS, {
  bag3(g) { // 쉼터까지 먼 길: 통 위의 주머니(들고 걷는다)와 저 앞 걸상(앉아서 한다)
    kit(g, 'Stall_Empty', 1.05, 0, -1.7, .75); kit(g, 'Bench', 1.0, 0, -1.0, [.5, .85, .85]); kit(g, 'Barrel', 1.75, 0, -.5, .7); kit(g, 'Candle_2', 1.75, .63, -.5, 1.5); const fs = flame(g, 1.75, 1.07, -.5, .5); // 저 앞 쉼터: 차양 아래 긴 의자와 촛불
    kit(g, 'Barrel', -1.1, 0, -.2, .75); const po = item(g, -1.1, .68, -.2); kit(po, 'Pouch_Large', 0, 0, 0, 2.4); const ds = [die(po, -.06, .34, .04, .09), die(po, .07, .36, -.02, .09)]; ds[1].rotation.y = .7; // 주머니와, 그 속에서 비죽 나온 놀잇감(주사위)
    let pk = -1; g.act = i => { pk = i; return i ? { ms: 1200, lane: -.7, go: { x: .75, z: .1, duck: .85, yaw: .12, tilt: -.25, ms: 900 } } : { ms: 1100, lane: 0 }; }; // 0: 주사위가 튀어나와 주머니째 손에 들린다. 1: 쉼터 의자 앞에 앉은 뒤에야 주머니가 의자에 놓이고 주사위가 나온다
    g.tick = (t, u) => { flick(fs, t); if (pk < 0) return; if (!pk) { ds.forEach((d, j) => d.position.y = d.home.y + Math.sin(seg(u, 0, .35) * Math.PI) * (.18 + j * .06)); return stow(po, u, .35, .85); }
      const k = ease.io(seg(u, 0, .5)), r = ease.out(seg(u, .5, .9)); po.position.set(-1.1 + 2.0 * k, .68 - .22 * k + Math.sin(k * Math.PI) * .5, -.2 - .8 * k); ds.forEach((d, j) => d.position.set(d.home.x + (j ? .26 : -.24) * r, d.home.y + Math.sin(r * Math.PI) * .2 - .3 * r, d.home.z + .1 * r)); };
  },
  bag4(g) { // 장비 장수의 좌판: 값을 치르면 새 장비 궤가 열린다
    const CT = .82; kit(g, 'Stall_Empty', 0, 0, -.5, [.68, .85, .85]); const a = actor(g, ...RANGER({ clip: 'Idle_Talking_Loop', z: -1.25, tint: 0x6a8ab0 }));
    const ch = kit(g, 'Chest_Wood', -.3, CT, -.4, .5, .2), gl = halo(g, 0xffe9a8, .01, -.3, CT + .35, -.3, 0), coin = coinTo(g); kit(g, 'Shield_Wooden', .4, CT + .3, -.42, .75, -.2);
    let pk = -1; g.act = i => { pk = i; a.play(i ? 'Idle_Loop' : 'Interact', !i); return { ms: i ? 400 : 1500, lane: 1.72 }; };
    g.tick = (t, u) => { a.mix.setTime(t); if (pk) return; coin(t, u, -.62, CT + .05, -.35); const o = ease.back(seg(u, .4, .7)), l = ch.getObjectByName('Chest_Top'); if (l) l.rotation.x = -1.2 * o; gl.scale.setScalar(.01 + o * 1.6); gl.material.opacity = o * .7; };
  },
  bag5(g) { // 통 위에 놓인, 눈을 다 가리는 투구
    const stone = M(0x9a9ea8, { map: rep(TX.brick, .5, .3), roughness: .95 }); cyl(g, .26, .3, .78, stone, 0, .39, -.4, 16); cyl(g, .34, .34, .08, stone, 0, .82, -.4, 16); cyl(g, .36, .38, .1, stone, 0, .05, -.4, 16); const hm = item(g, 0, .9, -.4, 2); kit(hm, 'Knight_Helmet', 0, 0, 0, .2); // 돌 받침대 위의 투구(KayKit 기사 모델에서 투구만)
    const gl = halo(g, 0xb090ff, 1.1, 0, 1.1, -.3, .3); kit(g, 'Candle_2', -.9, 0, .1, 1.5); const fs = flame(g, -.9, .44, .1, .5); let pk = -1, w;
    g.act = i => { pk = i; if (!i) w = wash(g, 0x9a7cff); return i ? { ms: 300, lane: 1.5 } : { ms: 1500, through: 1 }; };
    g.tick = (t, u) => { flick(fs, t); gl.material.opacity = .25 + Math.sin(t * 2.5) * .1; if (pk) return void (hm.rotation.y = Math.sin(t * .8) * .2); const k = ease.io(seg(u, 0, .55)); hm.position.set(0, .9 + .4 * k, -.4 + 2.2 * k); hm.rotation.y = 0; hm.scale.setScalar(2 + k * 1.2); hm.visible = u < .6; w(ease.io(seg(u, .5, 1))); };
  },
  who4(g) { // 쪽지가 빼곡한 쉼터 벽판: 빈자리에 내 쪽지를 붙인다
    const wd = M(0xffffff, { map: rep(TX.wood, 1.2, .3), roughness: .8 }), B = item(g, -.2, 0, -.7), C = [0xf2e6c4, 0xe8d8a8, 0xf6efd8, 0xdcc890]; box(B, 2.1, 1.3, .08, wd, 0, 1.35, 0); for (const e of [-1, 1]) cyl(B, .05, .06, 2.1, M(0x6b5236), e * .95, 1.05, -.06, 8);
    for (let i = 0; i < 11; i++) { const n = note(B, .26, .2, C[i % 4], -.78 + (i % 4) * .52 + (i * 37 % 10 - 5) * .012, 1.75 - (i / 4 | 0) * .34, .05); n.rotation.z = (i * 53 % 9 - 4) * .04; sph(B, .014, M(0xb03a30), n.position.x, n.position.y + .08, .06); }
    const mine = item(g, 0, 1.26, 2.1); note(mine, .26, .2, 0xfff6d8, 0, 0, 0); for (let i = 0; i < 3; i++) box(mine, .17 - i * .03, .012, .004, M(0x4a3a2a), -i * .015, .05 - i * .045, .003); mine.visible = false; const gl = halo(g, GOLD, .01, .58, 1.07, -.6, 0);
    kit(g, 'Barrel', 1.45, 0, -.2, .7); kit(g, 'Candle_2', 1.45, .63, -.2, 1.5); const fs = flame(g, 1.45, 1.07, -.2, .5);
    let pk = -1; g.act = i => { pk = i; return { ms: i ? 300 : 1300, lane: 1.6 }; };
    g.tick = (t, u) => { flick(fs, t); if (pk) return; const k = ease.io(seg(u, .1, .6)), r = Math.sin(seg(u, .6, 1) * Math.PI); mine.visible = true; mine.position.set(.58 * k, 1.26 - .19 * k + Math.sin(k * Math.PI) * .2, 2.1 - 2.74 * k); gl.scale.setScalar(.01 + r * 1.6); gl.material.opacity = r * .7; };
  },
  who5(g) { // 놀이판을 펴 놓고 맞상대를 기다리는 사람
    kit(g, 'Table_Large', -.3, 0, -.5, [.5, 1, .9]); kit(g, 'Stool', -.3, 0, -1.35, .78); kit(g, 'Stool', -.3, 0, .35, .78);
    const a = actor(g, ...RANGER({ clip: 'Sitting_Idle_Loop', x: -.3, z: -1.35, tint: 0xa06a8a })), B = item(g, -.3, .82, -.5); box(B, .7, .03, .7, M(0xffffff, { map: boardTex() }), 0, .015, 0);
    const P = [[1, 1, 0], [5, 1, 0], [3, 2, 0], [2, 6, 1], [4, 5, 1], [6, 6, 1]].map(([cx, cz, d]) => token(B, -.306 + cx * .0875, .045, -.306 + cz * .0875, d));
    let pk = -1; g.act = i => { pk = i; if (!i) a.play('Sitting_Talking_Loop'); return i ? { ms: 300, lane: 1.2 } : { ms: 1800, lane: 1.2, go: { x: -.3, z: .42, duck: 1, tilt: -.32, ms: 800 } }; };
    g.tick = (t, u) => { a.mix.setTime(t); if (pk) return; [[P[4], -1, .1], [P[2], 1, .55]].forEach(([o, d, s]) => { const k = ease.io(seg(u, s, s + .3)); o.position.set(o.home.x, .045 + Math.sin(k * Math.PI) * .1, o.home.z + d * .0875 * k); }); };
  },
  first4(g) { // 길 떠날 채비: 왼쪽 걸이에 연습용 나무칼, 오른쪽 걸이에 날 선 진짜 칼, 그 사이에 허수아비
    const d = kit(g, 'Dummy', 0, 0, -1.15, 1.05), ws = item(g, -1.3, .62, .3), rs = item(g, 1.3, .62, .3), b = new T.Group(), sp = sparks(g, 8, 0xffe6b0), HAND = new T.Vector3(.34, .85, -.05), HIP = new T.Vector3(.35, 1.0, 2.15);
    kit(g, 'WeaponStand', -1.3, 0, .2, .62); kit(g, 'WeaponStand', 1.3, 0, .2, .62); kit(ws, 'Sword_Bronze', 0, 0, 0, 1.05, 0, 0xd2a060); rs.add(b); blade(b); b.rotation.z = Math.PI; b.position.y = 1.0; ws.rotation.z = .25; rs.rotation.z = -.25;
    let pk = -1, t0, hits = 0, th = -9; g.act = i => { pk = i; return i ? { ms: 1100, lane: 1.15 } : { ms: 1500, lane: 1.15, go: { x: 0, z: 1.0, ms: 900 } }; }; // 0: 나무칼을 쥐고 허수아비 앞으로 가 두 번 친다. 1: 진짜 칼을 허리에 차고 허수아비 옆으로 나선다
    g.tick = (t, u) => { sp.tick(t); const ag = t - th; d.rotation.z = Math.sin(ag * 15) * .2 * Math.max(0, 1 - ag * 1.1); if (pk < 0) return; t0 ??= t;
      if (pk) { const k = ease.io(seg(u, 0, .5)), out = ease.in(seg(u, .6, 1)); rs.position.lerpVectors(rs.home, HIP, k); rs.position.y += Math.sin(k * Math.PI) * .2 - out * 1.1; rs.position.x -= out * .5; rs.rotation.set(-.5 * k, 0, -.25 * (1 - k) + out * 1.6); return; }
      const k = u > 0 ? 1 : ease.io(clamp((t - t0) / .9)), w = [.1, .5].map(s => seg(u, s, s + .34)), cur = w.find(v => v > 0 && v < 1) || 0, sw = (seg(cur, 0, .55) - ease.in(seg(cur, .55, .72)) * 2.3) * (1 - seg(cur, .72, 1)), out = ease.in(seg(u, .9, 1)), n = w.filter(v => v >= .72).length; // 걸어가는 동안 손에 들어오고, 젖혔다가 내리친다
      ws.position.lerpVectors(ws.home, HAND, k); ws.position.y += Math.sin(k * Math.PI) * .25 + sw * .12 - out * 1.3; ws.position.x += sw * .14; ws.rotation.set((-.55 + sw * .25) * k, 0, .25 * (1 - k) - (.35 + sw * .85) * k); // 오른쪽 위로 젖혔다가 허수아비를 가로질러 왼쪽 아래로 긋는다
      if (n > hits) { hits = n; th = t; g.kick = .35; sp.at(0, 1.25, -.8, t); } };
  },
  first5(g) { // 층층이 쌓은 궤짝: 넘는 법을 익히는 낮은 담
    for (const [x, y, r] of [[-1.5, 0, .1], [-.8, 0, -.15], [-.1, 0, .05], [-1.15, .7, .2], [-.45, .7, -.1]]) kit(g, 'Crate_Wooden', x, y, -.5, .7, r);
    post(g, 1.2, -.9, 1.5); board(g, '익히고 가시오', 1.2, 1.5, -.86, .9);
    g.act = i => i ? { ms: 300, lane: .6 } : { ms: 500, lane: -.8, duck: -1.6, shake: .3 };
  },
  toll4(g) { // 쉼터: 그냥 눕는 짚더미와 은화 한 닢짜리 침대
    const ht = tex(128, 128, (c, w, h) => { c.fillStyle = '#c99a3a'; c.fillRect(0, 0, w, h); for (let i = 0; i < 500; i++) { c.strokeStyle = ['#f0d070', '#e2b84c', '#a87a28', '#8a6420'][i % 4]; c.lineWidth = 1 + R() * 1.5; const x = R() * w, y = R() * h, a = R() * 6.3, l = 8 + R() * 16; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke(); } }), hayM = M(0xffffff, { map: ht, roughness: 1 }), stM = [0xf0d070, 0xd8b04a, 0xb08a30].map(c => M(c, { roughness: 1 }));
    const band = M(0x6b4a26, { roughness: 1 }), bale = (x, y, z, ry) => { const b = item(g, x, y, z); b.rotation.y = ry; rbox(b, .95, .42, .5, hayM, 0, .21, 0, .05); for (const e of [-.26, .26]) box(b, .03, .44, .52, band, e, .21, 0); return b; }; // 끈으로 묶은 짚단
    bale(-1.3, 0, -.25, .12); bale(-1.15, 0, -.85, -.1); bale(-1.2, .42, -.6, .5); for (let i = 0; i < 7; i++) rbox(g, .34 + R() * .2, .05, .08, stM[i % 3], -1.25 + (R() - .5) * 1.3, .03, .1 + R() * .35, .02).rotation.y = R() * 3; // 바닥에 흩어진 짚
    kit(g, 'Bed_Twin1', 1.2, 0, -.9, .6); kit(g, 'Crate_Wooden', 1.6, 0, .5, [.4, .45, .4]); kit(g, 'Coin_Pile', 1.6, .45, .5, 1.5); kit(g, 'Candle_2', .35, 0, -1.3, 1.5); const fs = flame(g, .35, .44, -1.3, .5);
    const coin = item(g, 0, 1.26, 2.1), silver = M(0xe6eaf2, { emissive: 0x9aa2b0, emissiveIntensity: .6, roughness: .3 }); kit(coin, 'Coin', 0, 0, 0, 5); coin.visible = false;
    const lid = put(g, new T.SphereGeometry(.4, 12, 8), new T.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0, side: T.BackSide, depthTest: false, fog: false }), 0, .5, 0); lid.castShadow = lid.receiveShadow = false; lid.renderOrder = 99;
    let pk = -1, t0 = 0; g.act = i => { pk = i; lid.position.set(i ? 1.2 : -1.2, .5, i ? -.7 : -.4); return i ? { ms: 1500, lane: .45, go: { x: 1.2, z: -.7, duck: 1.9, tilt: 1.2, ms: 1600 } } : { ms: 1500, lane: -.4, go: { x: -1.2, z: -.4, duck: 1.9, tilt: 1.2, ms: 1000 } }; };
    g.tick = (t, u) => { flick(fs, t); lid.material.opacity = pk < 0 ? 0 : (seg(u, .15, .45) - seg(u, .75, 1)) * .88;
      if (pk > 0) { t0 ||= t; const k = clamp((t - t0) / .6); coin.visible = k < 1; coin.traverse(c => { if (c.isMesh && c.material !== silver) c.material = silver; }); coin.position.set(1.6 * k, 1.26 - .66 * k + Math.sin(k * Math.PI) * .35, 2.1 - 1.6 * k); coin.rotation.x = t * 14; } };
  },
  toll5(g) { // 어두운 앞길: 바닥에 버려진 몽당 횃불, 좌판에서 파는 새 등
    const tc = item(g, -.95, .28, .1); kit(tc, 'Torch_Metal', 0, 0, 0, 1.15).rotation.z = .9; const tf = flame(tc, -.42, .34, .15, .5), TL = new T.PointLight(0xff9a40, 2.5, 2.5, 1.5); TL.position.set(-.3, .5, .4); tc.add(TL); rock(g, .15, M(0x5a5d66, { flatShading: true }), -1.42, .05); // 돌에 걸쳐 버려진 횃불: 꺼져 가는 불씨가 어둠 속에서 자리를 알린다
    kit(g, 'Stall_Cart_Empty', 1.0, 0, -.7, .6); const lan = item(g, .75, 1.05, -.1); kit(lan, 'Lantern_Wall', 0, -.23, -.55, .5); const lf = flame(lan, 0, 0, 0, .8, 0xffc060), L = new T.PointLight(0xffc060, 3.5, 3.2, 1.5); L.position.set(.75, 1.2, .3); g.add(L); kit(g, 'Coin_Pile', 1.25, .68, -.5, 1.4); const coin = coinTo(g);
    let pk = -1; g.act = i => { pk = i; return i ? { ms: 1400, lane: -.1, dark: 0 } : { ms: 1000, lane: -.1, dark: .3 }; };
    g.tick = (t, u) => { flick(tf, t, pk ? .6 : .6 + u); flick(lf, t); if (pk < 0) return; if (!pk) return stow(tc, u, .1, .85); coin(t, u, 1.25, .8, -.5); stow(lan, u, .4, .88); };
  },
  body4(g) { // 길을 막은 쇠창살과, 감아 올리는 손잡이
    const ir = M(0x4a4e58, { metalness: .7, roughness: .4 }), wd = M(0x6b4a2e), G = item(g, 0, 0, -.6), W = item(g, 1.45, 1.0, .35); for (let i = 0; i < 13; i++) cyl(G, .035, .035, HT, ir, -1.86 + i * .31, HT / 2, 0, 8); for (const y of [.5, 1.6, 2.7]) box(G, 3.9, .07, .05, ir, 0, y, 0);
    box(g, .14, 1.1, .14, wd, 1.6, .55, .35); put(W, new T.TorusGeometry(.26, .035, 8, 20), ir).rotation.y = Math.PI / 2; for (let k = 0; k < 4; k++) cyl(W, .02, .02, .5, ir, 0, 0, 0, 6).rotation.x = k * Math.PI / 4; cyl(W, .03, .03, .2, wd, -.1, .26, 0, 8).rotation.z = Math.PI / 2;
    let pk = -1; g.act = i => { pk = i; return i ? BACK() : { ms: 1600, through: 1, shake: .25 }; };
    g.tick = (t, u) => { if (pk) return; const k = ease.io(u); W.rotation.x = -k * 14; G.position.y = k * 2.9; };
  },
  body5(g) { // 박자에 맞춰 춤추는 두 사람
    const a = actor(g, ...RANGER({ clip: 'Dance_Loop', x: -.75, z: -.7, ry: .3, tint: 0xc86a5a })), b = actor(g, ...PEASANT({ clip: 'Dance_Loop', x: .45, z: -1.15, ry: -.3, tint: 0x5a9ac8 }));
    kit(g, 'Barrel', -1.65, 0, -.2, .7); kit(g, 'Mug', -1.65, .63, -.2, 1.8); const L = new T.PointLight(0xffc070, 10, 7, 1.5); L.position.set(0, 2.2, 0); g.add(L);
    let pk = -1; g.act = i => { pk = i; return i ? { ms: 500, lane: 1.6 } : { ms: 1500, lane: 1.3, shake: .2 }; };
    g.tick = (t, u) => { a.mix.setTime(t); b.mix.setTime(t); L.intensity = 10 + Math.max(0, Math.sin(t * 6)) * (pk ? 3 : 3 + u * 10); };
  },
  art2(g) { // 네모난 색 돌로 찍은 문: 그 너머는 온통 네모난 점
    const C = [0x4fb86a, 0x3a8a50, 0x8fd0f0, 0xe8d8b8, 0xc8503c, 0x6a4a2e, 0xfff2a8], MS = C.map(c => M(c, { roughness: .8 })), S = .22, Z = -.3, DX = -1.16, In = new T.Group(), sky = new T.MeshBasicMaterial({ color: 0x8fd0f0, fog: false }), cubes = []; g.add(In);
    for (let r = 0; r < 15; r++) for (let c = 0; c < 7; c++) if (r > 8 || c < 2 || c > 5) cubes.push(box(g, S, S, S * 2, MS[(r < 9 ? c === 1 || c === 6 : r === 9 && c > 0) ? 5 : [0, 1, 2, 3, 4, 6, 0, 3][(r * 3 + c * 5 + r * c % 4) % 8]], -1.93 + c * S, S / 2 + r * S, Z)); // 왼쪽 벽에서 길 가운데까지 두껍게 쌓은 색 돌 벽. 가운데 네 칸이 문
    const wall = (w, x, z, ry) => { const m = put(In, new T.PlaneGeometry(w, HT), sky, x, HT / 2, z); m.rotation.y = ry; m.castShadow = false; }, blk = (i, x, y, z, s = .44) => box(In, s, s, s, MS[i], x, y, z);
    put(In, new T.PlaneGeometry(1.42, HT), new T.MeshBasicMaterial({ map: scapeTex(1, 144, 320), fog: false }), -1.29, HT / 2, -2.9).castShadow = false; wall(2.4, -1.99, -1.7, Math.PI / 2); wall(2.4, -.6, -1.7, -Math.PI / 2); box(In, .1, HT, 2.4, M(0x9a9ea8, { map: rep(TX.brick, .6, .8), roughness: .95 }), -.54, HT / 2, -1.72); // 문 너머: 점으로 찍은 먼 풍경과 하늘, 길 쪽은 돌벽으로 막힌다
    for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) box(In, .46, .06, .46, MS[(r + c) % 2], -1.76 + c * .46, .03, -.76 - r * .46); for (const [i, x, y, z] of [[5, -1.76, .28, -2.6], [1, -1.76, .72, -2.6], [0, -1.76, 1.16, -2.6], [1, -.86, .28, -2.5], [6, -.95, 2.5, -2.4], [3, -1.5, 2.6, -1.9], [3, -1.06, 2.6, -1.9]]) blk(i, x, y, z); // 네모난 풀밭, 나무, 해, 구름
    const pix = new T.Sprite(new T.SpriteMaterial({ map: scapeTex(1, 320, 256), opacity: 0, transparent: true, depthTest: false, depthWrite: false, fog: false })); pix.position.set(DX, 1.3, -2.4); pix.layers.set(1); g.add(pix); const gl = halo(g, 0x8fd0f0, 1.6, DX, 1.1, Z + .3, .2); // 눈앞을 덮는 네모 점
    kit(g, 'Barrel', 1.3, 0, -.4, .7); kit(g, 'Candle_2', 1.3, .63, -.4, 1.5); const fs = flame(g, 1.3, 1.07, -.4, .5);
    let pk = -1; g.act = i => { pk = i; return i ? { ms: 300, lane: .55 } : { ms: 1700, into: { x: DX, z: -1.5 }, go: { x: DX, z: -.8, ms: 1000 } }; }; // 0: 점 문으로 걸어 들어가면 온통 네모 점으로 보이고, 그 안으로 사라진다. 1: 벽 옆으로 지나친다
    g.tick = (t, u) => { flick(fs, t); cubes.forEach((c, i) => c.scale.setScalar(1 + Math.sin(t * 3 + i * .9) * .03)); gl.material.opacity = pk ? .18 + Math.sin(t * 2) * .06 : 0; if (pk) return;
      const k = seg(u, 0, .18), s = 1 + u * .5; pix.scale.set(5.4 * s, 4.3 * s, 1); pix.position.y = 1.3 + Math.sin(u * 22) * .04; pix.material.opacity = k; In.visible = u < .3; };
  },
  art3(g, at = []) { // 같은 바깥이 창마다 다르게 보인다: 0 네모난 점 · 1 납작한 그림 · 2 입체. 고른 창의 덧문이 닫힌다
    const Z = -.8, wd = M(0x6b4a2e, { roughness: .8 }); box(g, 2.9, 2.3, .3, M(0x8a8e98, { map: rep(TX.brick, .7, .55), roughness: .95 }), 0, 1.15, Z - .16);
    const ws = at.map(([x, st]) => { const w = item(g, x * .75, 1.45, Z); w.st = st; for (const e of [-1, 1]) { box(w, .06, .78, .12, wd, e * .38, 0, .06); box(w, .82, .06, .12, wd, 0, e * .36, .06); }
      put(w, new T.PlaneGeometry(.7, .66), new T.MeshBasicMaterial(st < 2 ? { map: scapeTex(!st, 320, 304), color: 0xe0e0e0 } : { color: 0x8fd0f0 }), 0, 0, .01).castShadow = false;
      if (st > 1) { const gr = M(0x5fae5a, { roughness: .9 }); sph(w, .28, gr, -.08, -.36, .06).scale.set(1.15, .5, .3); sph(w, .2, M(0x3d8a50, { roughness: .9 }), .24, -.36, .05).scale.set(1, .45, .3); box(w, .16, .13, .1, M(0xe8d8b8), -.07, -.17, .1); const rf = cyl(w, 0, .13, .1, M(0xc8503c), -.07, -.055, .1, 4); rf.rotation.y = Math.PI / 4; rf.scale.z = .7;
        cyl(w, .012, .012, .1, M(0x6a4a2e), .19, -.2, .1, 6); sph(w, .07, M(0x2f7a44), .19, -.11, .1); sph(w, .05, new T.MeshBasicMaterial({ color: 0xfff2a8 }), .21, .19, .05); }
      w.sh = box(w, .74, .9, .04, wd, 0, .37, .2); w.sh.scale.y = .1; return w; }); // 덧문은 창 위에 걷혀 있다가 내려와, 튀어나온 것까지 앞에서 덮는다
    let pk; g.act = i => { pk = ws.find(w => w.st === i); return { ms: 900, lane: 1.74 }; };
    g.tick = (t, u) => { if (!pk) return; const k = ease.in(seg(u, .1, .5)), s = pk.sh; s.scale.y = Math.max(.1, k); s.position.y = .37 - .47 * k; if (k >= 1 && !s.hit) { s.hit = 1; g.kick = .4; } };
  },
  art4(g) { // 왼쪽 긴 벽에 이어지는 붓 그림(낮 · 저녁 · 밤). 그림 속 길이 벽을 타고 내려와 이쪽 바닥까지 칠해져 있다
    const X = -(HW - .012), Z0 = -.35, ink = '#3a2a1c', road = '#ecd096', wd = M(0x6b4a2e), strokes = (c, w, h, n) => { for (let i = 0; i < n; i++) { const x = R() * w, y = R() * h; c.strokeStyle = `rgba(${R() < .5 ? '255,248,230' : '70,45,25'},${.04 + R() * .09})`; c.lineWidth = 2 + R() * 6; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 30 + R() * 80, y + (R() - .5) * 12); c.stroke(); } }; // 붓 자국
    const mt = tex(1536, 384, (c, w, h) => { ['#8fd0f0', '#f0b070', '#2a3a6a'].forEach((sky, k) => { c.save(); c.translate(k * w / 3, 0); c.beginPath(); c.rect(0, 0, w / 3, h); c.clip(); scape(c, w / 3, h, sky, k); c.restore(); });
      c.fillStyle = road; c.strokeStyle = ink; c.lineWidth = 5; c.beginPath(); c.moveTo(w * .47 - 14, h * .7); c.quadraticCurveTo(w * .47 + 70, h * .86, w * .5 - 60, h); c.lineTo(w * .5 + 60, h); c.quadraticCurveTo(w * .47 + 150, h * .84, w * .47 + 14, h * .7); c.closePath(); c.fill(); c.stroke(); strokes(c, w, h, 700); c.lineWidth = 14; c.strokeRect(0, 0, w, h); }); // 가운데 폭 집 문에서 그림 아래 끝까지 길이 난다
    const pt = tex(256, 64, (c, w, h) => { c.fillStyle = road; c.fillRect(0, 0, w, h); strokes(c, w, h, 120); c.fillStyle = ink; c.fillRect(0, 0, w, 4); c.fillRect(0, h - 4, w, 4); }), pm = new T.MeshBasicMaterial({ map: pt, color: 0xd8d8d8, side: T.DoubleSide });
    const m = put(g, new T.PlaneGeometry(5.4, 1.42), new T.MeshBasicMaterial({ map: mt, color: 0xd8d8d8 }), X, 1.03, Z0); m.rotation.y = Math.PI / 2; m.castShadow = false; box(g, .05, .06, 5.4, wd, X + .03, 1.77, Z0); box(g, .12, .31, .62, pm, -1.95, .155, Z0);
    const cv = new T.CatmullRomCurve3([[-1.9, Z0], [-1.35, Z0 + .04], [-.75, Z0 + .5], [-.3, Z0 + 1.5], [0, Z0 + 2.9]].map(([x, z]) => new T.Vector3(x, 0, z))), N = 28, pp = [], uu = [], ii = []; // 바닥에 칠해진 길: 벽 밑에서 보는 사람 발치까지 굽어 온다
    for (let i = 0; i <= N; i++) { const p = cv.getPoint(i / N), tg = cv.getTangent(i / N), hw = .3 + i / N * .08; for (const e of [-1, 1]) { pp.push(p.x - tg.z * e * hw, .014, p.z + tg.x * e * hw); uu.push(i / N * 5, (e + 1) / 2); } if (i) { const k = i * 2; ii.push(k - 2, k, k - 1, k, k + 1, k - 1); } }
    const fg = new T.BufferGeometry(); fg.setAttribute('position', new T.Float32BufferAttribute(pp, 3)); fg.setAttribute('uv', new T.Float32BufferAttribute(uu, 2)); fg.setIndex(ii); put(g, fg, pm).castShadow = false;
    const ct = rep(mt, 1 / 3, 1); ct.offset.x = 1 / 3; const cov = new T.Sprite(new T.SpriteMaterial({ map: ct, opacity: 0, transparent: true, depthTest: false, depthWrite: false, fog: false })); cov.position.set(X + .05, 1.15, Z0); cov.layers.set(1); g.add(cov); // 눈앞을 덮는 붓 그림(가운데 폭)
    kit(g, 'Barrel', 1.4, 0, -.5, .7); kit(g, 'CandleStick_Triple', 1.4, .63, -.5, 1.1); const fs = flame(g, 1.4, 1.2, -.5, .7);
    let pk = -1; g.act = i => { pk = i; return i ? { ms: 450, lane: .3, yaw: -.4 } : { ms: 1500, into: { x: -1, z: Z0 }, go: { x: -.55, z: Z0, yaw: -1.3, tilt: -.12, ms: 1300 } }; }; // 0: 칠해진 길을 따라 벽 그림 앞까지 가면 붓 그림이 눈앞을 덮고, 그 속으로 들어간다. 1: 힐끗 보고 지나간다
    g.tick = (t, u) => { flick(fs, t); if (pk) return; const k = ease.io(seg(u, .05, .4)); cov.scale.set(1.8 + k * 4.6, 1.42 + k * 3.4, 1); cov.material.opacity = k; };
  },
  art5(g) { // 흙으로 빚은 상 둘: 한 바퀴 돌며 등까지 본다
    const ct = tex(256, 256, (c, w, h) => { c.fillStyle = '#b8683e'; c.fillRect(0, 0, w, h); for (let i = 0; i < 1100; i++) { c.fillStyle = `rgba(${R() < .55 ? '66,28,10' : '255,196,140'},${R() * .3})`; c.beginPath(); c.ellipse(R() * w, R() * h, 2 + R() * 10, 1 + R() * 4, R() * 3, 0, 7); c.fill(); } speck(c, w, h, 6000, .3); }); // 흙 얼룩과 손자국
    const clay = M(0xd9b4a2, { map: ct, bumpMap: ct, bumpScale: 2, roughness: .9 }), G = item(g, 0, 0, -.8), earth = c => { if (!c.isMesh) return; const ge = c.geometry = c.geometry.clone(), p = ge.attributes.position, uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[i * 2] = (p.getX(i) + p.getZ(i)) * 1.3; uv[i * 2 + 1] = p.getY(i) * 1.3; } ge.setAttribute('uv', new T.BufferAttribute(uv, 2)); c.material = clay; }; // 모델의 옷 질감 자리 대신 몸 위치로 흙 질감을 입힌다
    const mk = (x, z, ry, P, clip) => { const o = item(G, x, .35, z); cyl(G, .42, .48, .35, M(0xffffff, { map: rep(TX.brick, .5, .15), roughness: .95 }), x, .175, z, 16); actor(o, ...P({ clip, ready: r => { r.traverse(earth); r.mix.setTime(0); } })); o.rotation.y = ry; return o; };
    mk(-.62, .1, .4, RANGER, 'Sword_Idle'); mk(.62, -.1, -.5, PEASANT, 'Spell_Simple_Idle_Loop'); kit(g, 'Vase_4', -1.65, 0, .2, 1.1, 0, 0xb8683e);
    let pk = -1; g.act = i => { pk = i; return i ? { ms: 300, lane: 1.5 } : { ms: 2600, lane: 1.5, go: { z: 1.9, ms: 700 } }; }; // 0: 다가가 한 바퀴 돌며 본다. 흙상은 굳은 채로, 상 묶음을 반대로 돌려 옆 · 등 · 다시 앞이 차례로 보이게 한다
    g.tick = (t, u) => { if (!pk) G.rotation.y = -ease.io(u) * Math.PI * 2; };
  },
  mood2(g) { // 쉴 자리 둘: 왼쪽은 등불이 환한 자리, 오른쪽은 촛불 하나 남은 컴컴한 자리
    kit(g, 'Bench', -1.0, 0, -.8, [.5, .85, .8], .3); kit(g, 'Barrel', -1.7, 0, -.2, .7); kit(g, 'CandleStick_Triple', -1.7, .63, -.2, 1.1); kit(g, 'Barrel_Apples', -.2, 0, -1.2, .7); kit(g, 'CandleStick_Triple', -.2, .65, -1.2, 1.1);
    const fs = [flame(g, -1.7, 1.2, -.2, .9, 0xffc060), flame(g, -.2, 1.22, -1.2, .9, 0xffc060)], L1 = new T.PointLight(0xffc870, 34, 2.7, 1.2); L1.position.set(-1.25, 1.4, -.45); g.add(L1);
    kit(g, 'Stool', 1.1, 0, -.7, .78); kit(g, 'Candle_1', 1.6, 0, -1.3, 1.8); const f2 = flame(g, 1.6, .3, -1.3, .3, 0x6a8aff), es = [eyes(g, .7, 1.5, -1.5, .07, .028, 0xff5030, 5), eyes(g, 1.5, 1.05, -1.4, .06, .024, 0xff5030, 5)].flat(); kit(g, 'Chain_Coil', 1.6, 0, -1.0, .8);
    let pk = -1; g.act = i => { pk = i; return i ? { ms: 1100, lane: 1.1, dark: .88, go: { x: 1.1, z: -.65, duck: 1, yaw: .45, tilt: -.2 } } : { ms: 1100, lane: -.9, dark: .1, go: { x: -1.0, z: -.75, duck: 1, yaw: .45 } }; };
    g.tick = (t, u) => { fs.forEach(f => flick(f, t)); flick(f2, t, .6); es.forEach((o, i) => o.visible = pk < 0 && Math.sin(t * 1.3 + (i >> 1) * 2) > -.5); if (pk > 0) L1.intensity = 34 * (1 - u); };
  },
  mood4(g, at = []) { // 좌판 위 낯선 물건 둘: 불빛 단추가 달린 쇠 장치(0)와 별 무늬가 새겨진 지팡이(1)
    const CT = .82, st = M(0x5a6270, { metalness: .7, roughness: .35 }), dk = M(0x2e333d, { metalness: .7, roughness: .4 }), B = item(g, -.36, CT, -.36, .46), S = item(g, .46, CT + .56, -.36), C = [0x38f0ff, 0xff5a5a, 0xffd04a, 0x6aff8a, 0xb070ff, 0x38f0ff]; kit(g, 'Stall_Empty', 0, 0, -.5, .85); rbox(B, 1.3, 1.25, .6, st, 0, .625, 0, .05); put(B, new T.PlaneGeometry(.8, .34), scr(0), 0, .98, .305).castShadow = false;
    for (const y of [.09, 1.16]) rbox(B, 1.34, .14, .64, dk, 0, y, 0, .03); for (const e of [-1, 1]) { for (let i = 0; i < 4; i++) box(B, .03, .05, .36, dk, e * .655, .4 + i * .14, 0); for (const y of [.26, 1.0]) sph(B, .03, dk, e * .56, y, .3); } // 위아래 띠, 옆 바람구멍, 못
    const gold = lit(0xffd870, .9), star = (r, x, y, z) => slab(S, Array.from({ length: 10 }, (_, i) => { const a = i * Math.PI / 5 + Math.PI / 2, q = i % 2 ? r * .45 : r; return [Math.cos(a) * q, Math.sin(a) * q]; }), r * .5, gold, x, y, z); // 두께 있는 별
    kit(S, 'staff_2handed', 0, 0, 0, .62); S.rotation.z = -.3; star(.11, .02, .47, .08); star(.06, 0, .18, .05); star(.06, 0, -.12, .05);
    const bs = C.map((c, i) => { const b = cyl(B, .055, .055, .05, lit(c, 1.5), -.4 + (i % 3) * .4, .62 - (i / 3 | 0) * .2, .31, 16); b.rotation.x = Math.PI / 2; return b; }), ring = put(B, new T.TorusGeometry(.3, .03, 8, 28), lit(0x38f0ff, 1.8), 0, 1.75, 0), tip = sph(B, .06, lit(0xff5a5a, 2), .45, 1.95, -.1); cyl(B, .015, .015, .7, st, .45, 1.6, -.1, 6); cyl(B, .05, .05, .25, st, 0, 1.37, 0, 10);
    only(at, [B, S]); const gl = halo(g, 0x38c8ff, .01, 0, 1.3, 2.35, 0), sp = sparks(g, 14, 0xfff2a0), HB = new T.Vector3(0, 1.0, 2.15), HS = new T.Vector3(.3, 1.0, 2.1); let pk = -1, done = 0;
    g.act = i => { pk = i; return { ms: i > 1 ? 300 : 1500, lane: 1.72 }; }; // 0: 장치가 손에 들어와 단추 불빛이 켜지고 삑 하고 빛난다. 1: 지팡이를 쥐고 휘두르면 별빛이 흩어진다. 2: 둘 다 두고 지나간다
    g.tick = (t, u) => { ring.rotation.set(t * 1.3, t * .9, 0); tip.material.emissiveIntensity = 1 + Math.sin(t * 5); sp.tick(t); const on = pk ? 0 : seg(u, .5, .54), o = [B, S][pk];
      bs.forEach((b, i) => b.material.emissiveIntensity = .3 + Math.sin(t * 3 + i * 1.7) * .15 + on * (2.8 + Math.sin(t * 30 + i) * .8)); if (!o) return;
      const k = ease.io(seg(u, 0, .4)); o.position.lerpVectors(o.home, pk ? HS : HB, k); o.position.y += Math.sin(k * Math.PI) * .2; o.scale.setScalar(Math.max(.001, o.s0 * (1 - seg(u, .9, 1)) * (pk ? 1 : 1 - k * .25)));
      if (!pk) { const r = seg(u, .52, .85); gl.scale.setScalar(.01 + r * 2.8); gl.material.opacity = r > 0 ? (1 - r) * .9 : 0; }
      else { const s = seg(u, .42, .8); o.rotation.z = -.3 * (1 - k) + k * (.55 - ease.io(s) * 1.5); if (s > .5 && !done) { done = 1; sp.at(.35, 1.75, 1.95, t); } } };
  },
  mood5(g) { // 바닥에 빛나는 마법진과 둘레의 초
    const mt = tex(256, 256, (c, w) => { c.clearRect(0, 0, w, w); c.strokeStyle = c.fillStyle = '#fff'; c.lineWidth = 5; for (const r of [122, 102, 56]) { c.beginPath(); c.arc(128, 128, r, 0, 7); c.stroke(); } c.beginPath(); for (let i = 0; i <= 5; i++) { const a = i * 4 * Math.PI / 5 - Math.PI / 2; c[i ? 'lineTo' : 'moveTo'](128 + Math.cos(a) * 102, 128 + Math.sin(a) * 102); } c.stroke(); for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8; c.beginPath(); c.arc(128 + Math.cos(a) * 112, 128 + Math.sin(a) * 112, i % 2 ? 3 : 5, 0, 7); c.fill(); } });
    const C = put(g, new T.CircleGeometry(1.15, 48), new T.MeshBasicMaterial({ map: mt, color: 0xb070ff, transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false }), 0, .03, -.3); C.rotation.x = -Math.PI / 2; C.castShadow = false;
    const L = new T.PointLight(0xb070ff, 9, 6, 1.5); L.position.set(0, .8, -.3); g.add(L); const hs = Array.from({ length: 6 }, () => halo(g, 0xd0a0ff, .25, 0, 0, 0, .5)), fl = [0, 1, 2, 3].map(i => { const a = i * Math.PI / 2 + .6, x = Math.cos(a) * 1.4, z = -.3 + Math.sin(a) * 1.1; kit(g, 'Candle_1', x, 0, z, 1.8); return flame(g, x, .3, z, .4, 0xb070ff); });
    let pk = -1, w; g.act = i => { pk = i; if (!i) w = wash(g, 0xb070ff); return i ? { ms: 400, lane: 1.74 } : { ms: 1500, into: { x: 0, z: -.3 }, go: { z: -.3, ms: 900 } }; }; // 0: 마법진 한가운데로 걸어가 서면 빛이 솟는다. 1: 밟지 않고 벽 쪽으로 비켜 돌아간다
    g.tick = (t, u) => { const f = pk ? 0 : u; C.rotation.z = t * (.3 + f * 4); C.material.opacity = .75 + Math.sin(t * 2) * .2; fl.forEach(x => flick(x, t)); L.intensity = 9 + f * 30; hs.forEach((s, i) => { const p = (t * (.3 + f) + i / 6) % 1, a = i * 1.05 + t * .5; s.position.set(Math.cos(a) * .8, .1 + p * (1.6 + f), -.3 + Math.sin(a) * .8); s.material.opacity = (1 - p) * .6; }); if (!pk) w(ease.io(seg(u, .45, 1))); };
  },
  fight4(g) { // 무기고: 걸이의 검, 궤짝 위의 석궁과 화살, 벽에 기댄 방패
    kit(g, 'WeaponStand', -1.3, 0, -.5, .62); const sw = item(g, -1.3, .62, -.4); kit(sw, 'Sword_Bronze', 0, 0, 0, 1.05); sw.rotation.z = .25; kit(g, 'WeaponStand', -.75, 0, -1.2, .62); kit(g, 'Sword_Bronze', -.75, .62, -1.1, 1.05).rotation.z = -.2;
    kit(g, 'Crate_Wooden', 1.25, 0, -.5, [.7, .45, .5]); kit(g, 'crossbow_2handed', 1.45, .5, -.5, .5, -Math.PI / 2, 0xb89878); for (let i = 0; i < 3; i++) kit(g, 'arrow', .75 + i * .08, .5, -.05, .8, 0, 0xc9b79c).rotation.x = -.25; kit(g, 'Shield_Wooden', 1.7, .5, -1.2, 1.2, -.5).rotation.x = -.2; kit(g, 'Barrel', -1.75, 0, .2, .7);
    let pk = -1; g.act = i => { pk = i; return { ms: i ? 300 : 1100, lane: 0 }; };
    g.tick = (t, u) => { if (!pk) stow(sw, u, .1, .85); };
  },
  fight5(g) { // 궤짝에 기대 세워 둔 방패: 드는 자가 맨 앞에 선다
    kit(g, 'Crate_Wooden', 0, 0, -.8, [.9, .6, .5]); const sh = item(g, 0, .72, -.45); kit(sh, 'Shield_Wooden', 0, 0, 0, 1.6).rotation.x = -.2; const gl = halo(g, GOLD, 1.8, 0, .8, -.4, .2);
    for (const e of [-1, 1]) { kit(g, 'Candle_2', e * 1.1, 0, -.6, 1.6); } const fs = [-1, 1].map(e => flame(g, e * 1.1, .46, -.6, .5));
    const HOLD = new T.Vector3(-.25, 1.02, 2.05); let pk = -1; g.act = i => { pk = i; return { ms: i ? 300 : 1900, lane: 1.6 }; }; // 0: 방패가 손에 들어와 앞으로 내밀어 들고 있다가, 든 채 걸음을 떼며 아래로 내린다(사라지지 않는다)
    g.tick = (t, u) => { fs.forEach(f => flick(f, t)); gl.material.opacity = (.18 + Math.sin(t * 2.5) * .06) * (pk ? 1 : 1 - seg(u, 0, .3)); if (pk) return;
      const k = ease.io(seg(u, .03, .3)), up = Math.sin(seg(u, .3, .9) * Math.PI), out = ease.in(seg(u, .93, 1)); sh.position.lerpVectors(sh.home, HOLD, k); sh.position.y += Math.sin(k * Math.PI) * .2 + up * .12 - out * 1.1; sh.position.z -= up * .12; sh.rotation.y = Math.sin(k * Math.PI) * .5 + k * .25; sh.scale.setScalar(1 - k * .45); };
  },
  dark4(g) { // 저절로 조금 열리는 문: 틈으로 눈빛이 보였다 사라진다
    const h = gate(g, -.7), e = eyes(g, .43, 1.35, -1.0, .045, .028, 0xff5030, 6), red = halo(g, 0xff3020, .01, 0, 1.2, -.9, 0), L = new T.PointLight(0xff3020, 0, 7, 1.5); L.position.set(0, 1.3, -.2); g.add(L);
    kit(g, 'Candle_2', -1.3, 0, .2, 1.6); const fs = flame(g, -1.3, .45, .2, .5), CL2 = new T.PointLight(0xffb060, 3, 3.2, 1.6); CL2.position.set(-1.0, .7, .4); g.add(CL2);
    let pk = -1; g.act = i => { pk = i; return i ? BACK(700) : { ms: 1500, into: { x: 0, z: -1.6 }, go: { z: .9, ms: 800 }, shake: .4 }; };
    g.tick = (t, u) => { flick(fs, t, .7); const peek = Math.max(0, Math.sin(t * .9)); h.rotation.y = pk < 0 ? .22 + peek * .14 : pk ? .34 * (1 - ease.out(u)) : .34 + ease.io(seg(u, 0, .5)) * 1.3; e.forEach(o => { o.visible = pk < 0 ? peek > .55 : !pk && u < .7; if (!pk) { o.scale.setScalar(1 + u); o.position.z = -1.0 + u * .5; } });
      if (!pk) { const r = seg(u, .3, 1); red.scale.setScalar(.01 + r * 3); red.material.opacity = r * .7; L.intensity = r * 26; } };
  },
  dark5(g) { // 혼자서는 읽지 말라는 책과 흔들리는 촛불
    kit(g, 'BookStand', 0, 0, -.4, .82); const bk = item(g, 0, 1.0, -.3), bm = kit(bk, 'Book_7', 0, 0, 0, 1.7), ob = openBk(bk, 1.5); bm.rotation.x = ob.rotation.x = .6; ob.visible = false; kit(g, 'Barrel', -1.1, 0, -.3, .75); kit(g, 'CandleStick_Triple', -1.1, .68, -.3, 1.1); const fs = flame(g, -1.1, 1.25, -.3, .7), CL2 = new T.PointLight(0xffb060, 3.5, 3.2, 1.6); CL2.position.set(-.7, 1.3, .2); g.add(CL2);
    const e = eyes(g, 0, 1.75, -1.1, .12, .04, 0xff5030, 2.2), red = halo(g, 0xff3020, .01, 0, 1.2, -.3, 0); e.forEach(o => o.visible = false);
    let pk = -1; g.act = i => { pk = i; return i ? { ms: 500, lane: 1.4, dark: 0 } : { ms: 2200, lane: 1.4, shake: .35, go: { x: 0, z: .8, tilt: -.3, ms: 600 } }; };
    g.tick = (t, u) => { flick(fs, t, pk ? 1 : Math.max(.2, 1 - u * .6 + Math.sin(t * 30) * .25 * u)); if (pk < 0) return; if (pk) return void (bk.rotation.x = -ease.io(u) * .5); bm.visible = false; ob.visible = true; ob.open(ease.io(seg(u, 0, .15))); ob.turn(u < .2 ? 0 : (u * 5) % 1); // 다가서서 책을 펴고 한 장씩 넘긴다. 책 너머에서 눈이 떠오른다
      const r = seg(u, .3, 1); red.scale.setScalar(.01 + r * 2.4); red.material.opacity = r * .7; e.forEach(o => { o.visible = r > .15; o.position.y = 1.2 + r * .25; o.position.z = -1.1 + r * .6; o.scale.setScalar(1 + r * .3); }); };
  },
  camp4(g) { // 주저앉은 짐수레와 망치, 널빤지
    const W = item(g, -.5, 0, -.9), wd = M(0xffffff, { map: rep(TX.wood, .6, .3) }), steel = M(0x8a909c, { metalness: .7, roughness: .35 }); kit(W, 'Prop_Wagon', 0, 0, 0, .7, 2.3); W.rotation.z = .16; for (let i = 0; i < 3; i++) box(g, 1.1, .05, .18, wd, 1.1, .03 + i * .055, .1 + i * .06).rotation.y = .3 + i * .2;
    const hm = item(g, 1.1, .2, .2); cyl(hm, .018, .018, .46, M(0x5a4028), 0, .23, 0, 8); box(hm, .17, .1, .1, steel, 0, .47, 0); hm.rotation.z = 1.4; const sp = sparks(g, 10, 0xffd090); let pk = -1, hits = 0;
    g.act = i => { pk = i; return { ms: i ? 300 : 1700, lane: 1.6 }; };
    g.tick = (t, u) => { sp.tick(t); if (pk) return; const w = [.2, .36, .52].map(s => seg(u, s, s + .14)), n = w.filter(v => v >= 1).length, cur = w.find(v => v > 0 && v < 1) || 0, up = cur < .7 ? cur / .7 : 1 - (cur - .7) / .3, k = ease.io(seg(u, 0, .2));
      hm.position.set(1.1 - 1.0 * k, .2 + .55 * k + up * .3, .2 - .3 * k); hm.rotation.z = 1.4 - k * .9 + up * 1.1; if (n > hits) { hits = n; g.kick = .35; sp.at(-.1, .65, -.3, t); }
      W.rotation.z = .16 * (1 - hits / 3); W.position.z = -.9 - ease.io(seg(u, .74, 1)) * .6; hm.scale.setScalar(Math.max(.001, 1 - seg(u, .7, .8))); };
  },
  camp5(g) { // 주인 없는 주막: 식은 솥과 빈 상. 불을 올리면 손님이 든다
    kit(g, 'Table_Large', .6, 0, -.6, [.6, 1, .9]); kit(g, 'Stool', .6, 0, .25, .75); kit(g, 'Stool', 1.6, 0, -.6, .75); kit(g, 'Mug', .35, .81, -.5, 1.7); kit(g, 'Mug', .85, .81, -.75, 1.7); const mug = item(g, .6, .81, -.3); kit(mug, 'Mug', 0, 0, 0, 1.8);
    kit(g, 'Cauldron', -1.1, 0, -.6, .9); const fs = flame(g, -1.1, .2, -.2, 1.9), L = new T.PointLight(0xff8a30, 0, 7, 1.5); L.position.set(-1.1, .8, -.2); g.add(L); flick(fs, 0, 0); const st = Array.from({ length: 5 }, () => halo(g, 0xffffff, .4, -1.1, .9, -.6, 0)), tg = [-.16, 0, .16].map(dx => { const m = cyl(g, 0, .07, .28, lit(0xff8a30, 2.2), -1.1 + dx, .15, -.28 + Math.abs(dx) * .4, 8); m.visible = false; return m; }); // 솥 아래에서 올라오는 불꽃 혀
    const guest = actor(g, ...PEASANT({ clip: 'Sitting_Talking_Loop', x: 1.6, z: -.6, ry: -Math.PI / 2, tint: 0x8a6ab0 })), coins = kit(g, 'Coin_Pile', 1.0, .81, -.45, 1.6); guest.visible = coins.visible = false;
    let pk = -1, gs = 0; g.act = i => { pk = i; return { ms: i ? 900 : 2400, lane: -.25 }; };
    g.tick = (t, u) => { guest.mix.setTime(t); if (pk < 0) return; if (pk) return stow(mug, u); const f = seg(u, 0, .3); flick(fs, t, f); L.intensity = f * 7; tg.forEach((m, i) => { m.visible = f > .1; m.scale.y = f * (.8 + Math.sin(t * 12 + i * 2) * .3); }); const gk = seg(u, .25, .65); guest.visible = u > .25; if (gk < 1) { if (gs !== 1) { gs = 1; guest.play('Walk_Loop'); } guest.rotation.y = 0; guest.position.z = -3.4 + 2.8 * gk; } else if (gs !== 2) { gs = 2; guest.play('Sitting_Talking_Loop'); guest.rotation.y = -Math.PI / 2; guest.position.z = -.6; } coins.visible = u > .8;
      st.forEach((s, i) => { const p = (t * .4 + i / 5) % 1; s.position.set(-1.1 + Math.sin(t + i * 2) * .15, .85 + p * 1.1, -.6); s.scale.setScalar(.3 + p * .7); s.material.opacity = f * (1 - p) * .3; }); };
  },
  riddle4(g) { // 무늬가 새겨진 발판 아홉 장: 순서대로 밟으면 초록으로 켜지고, 내달리면 꺼진다
    const st = M(0x9a9ea8, { map: rep(TX.brick, .2, .2), roughness: .95 }), ok = new T.Color(0x7dffb0), SEQ = [1, 4, 5, 8], ts = [];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) { const n = r * 3 + c, o = item(g, (c - 1) * .62, .04, -r * .62), gm = lit(0x8fe3ff, 1.6), k = n % 3; box(o, .56, .08, .56, st, 0, 0, 0);
      if (k === 2) box(o, .3, .02, .04, gm, 0, .045, 0); else put(o, new T.TorusGeometry(k ? .15 : .13, .02, 6, k ? 3 : 24), gm, 0, .045, 0).rotation.x = Math.PI / 2; o.gm = gm; o.n = SEQ.indexOf(n); o.hl = halo(o, 0x7dffb0, .9, 0, .15, 0, 0); ts.push(o); }
    for (const e of [-1, 1]) kit(g, 'Candle_2', e * 1.45, 0, -.6, 1.6); const fs = [-1, 1].map(e => flame(g, e * 1.45, .46, -.6, .5));
    let pk = -1; g.act = i => { pk = i; return i ? { ms: 700, through: 1, shake: .7 } : { ms: 1600, through: 1, go: { x: 0, z: 1.3, duck: .8, tilt: -.55, ms: 600 } }; }; // 살필 때는 발판 앞에 쪼그려 내려다본다
    g.tick = (t, u) => { fs.forEach(f => flick(f, t)); ts.forEach((o, i) => { o.gm.emissiveIntensity = 1.4 + Math.sin(t * 2.2 + i) * .6; if (!pk && o.n >= 0 && u > .1 + o.n * .2) { o.gm.emissive.lerp(ok, .2); o.gm.emissiveIntensity = 3.5; o.position.y = .02; o.hl.material.opacity = .75; } if (pk > 0) { const d = clamp(u * 3 - (i / 3 | 0) * .8); o.position.y = .04 - Math.sin(d * Math.PI) * .05; o.gm.emissiveIntensity *= 1 - d; } }); }; // 내달리면 발판은 그대로 있고, 밟힌 줄부터 눌렸다 올라오며 무늬 불이 꺼진다
  },
  riddle5(g) { // 탁자 위 미로 지도와 말: 말을 옮겨 가며 길을 짠다
    kit(g, 'Table_Large', 0, 0, -.4, [.7, 1, 1]); const mp = tex(256, 192, (c, w, h) => { c.fillStyle = '#e2d2a4'; c.fillRect(0, 0, w, h); c.strokeStyle = '#5a3a1c'; c.lineWidth = 6; c.strokeRect(8, 8, w - 16, h - 16); c.beginPath(); for (const [a, b, d, e] of [[64, 8, 64, 124], [128, 68, 128, 184], [192, 8, 192, 112], [64, 124, 98, 124], [158, 68, 192, 68], [128, 150, 220, 150]]) { c.moveTo(a, b); c.lineTo(d, e); } c.stroke(); c.fillStyle = '#c8503c'; c.beginPath(); c.arc(224, 36, 9, 0, 7); c.fill(); });
    const m = put(g, new T.PlaneGeometry(1.0, .75), M(0xffffff, { map: mp, roughness: 1 }), 0, .825, -.4); m.rotation.x = -Math.PI / 2; m.castShadow = false; const X = x => (x / 256 - .5), Zc = y => -.4 + (y / 192 - .5) * .75;
    const PATH = [[32, 160], [32, 40], [96, 40], [96, 150], [160, 110], [224, 36]].map(([x, y]) => [X(x), Zc(y)]), pc = token(g, ...[PATH[0][0], .845, PATH[0][1]], 1), gl = halo(g, 0x7dffb0, .01, PATH[5][0], .95, PATH[5][1], 0); token(g, .35, .845, -.1); token(g, -.15, .845, -.62);
    kit(g, 'Candle_2', -.55, .81, -.75, 1.4); const fs = flame(g, -.55, 1.2, -.75, .5); kit(g, 'Stool', -1.25, 0, -.3, .75);
    let pk = -1; g.act = i => { pk = i; return { ms: i ? 400 : 1700, lane: 1.6 }; };
    g.tick = (t, u) => { flick(fs, t); if (pk) return; const f = clamp(u / .8) * 5, i = Math.min(4, f | 0), k = ease.io(f - i), a = PATH[i], b = PATH[i + 1]; pc.position.set(a[0] + (b[0] - a[0]) * k, .845 + Math.sin(k * Math.PI) * .08, a[1] + (b[1] - a[1]) * k); const r = seg(u, .8, 1); gl.scale.setScalar(.01 + Math.sin(r * Math.PI) * 1.5); gl.material.opacity = Math.sin(r * Math.PI) * .8; };
  },
  fall4(g) { // 들어갈 때마다 안이 달라지는 방: 문틀 너머 세간이 통째로 바뀐다
    gate(g, -.7, null); const sets = [[['Crate_Wooden', -.85, .8], ['Barrel', .9, .8]], [['Vase_4', -.85, 1.3], ['Bookcase_2', .95, .7]], [['Bed_Twin1', -.95, .5], ['Cauldron', .9, .8]]].map(a => { const s = item(g, 0, 0, -1.7); a.forEach(([n, x, sc]) => kit(s, n, x * .58, 0, 0, sc)); return s; }); // 문틀 사이로 세간이 보이게 안쪽으로 모은다
    const gl = halo(g, 0xfff0c0, .01, 0, 1.2, -1.2, 0), L = new T.PointLight(0xffe0a0, 8, 6, 1.5); L.position.set(0, 1.6, -1.6); g.add(L); kit(g, 'Candle_2', -1.4, 0, .1, 1.6); const fs = flame(g, -1.4, .45, .1, .5);
    let pk = -1, cur = -1, tf = -9; g.act = i => { pk = i; return i ? BACK(500) : { ms: 2000, through: 1, go: { x: 0, z: 1.0, tilt: -.2, ms: 500 } }; };
    g.tick = (t, u) => { flick(fs, t); const n = Math.floor(t * .55 + (pk ? 0 : u * 5)) % 3; if (n !== cur) { cur = n; tf = t; sets.forEach((s, i) => s.visible = i === n); } const f = Math.max(0, 1 - (t - tf) * 3); gl.scale.setScalar(.01 + f * 3); gl.material.opacity = f * .8; };
  },
  fall5(g) { // 지렛대 셋과 "틀리면 처음부터"
    const st = M(0x8a8e98, { map: rep(TX.brick, .5, .15), roughness: .95 }), ir = M(0x4a4e58, { metalness: .7, roughness: .4 }); box(g, 2.6, .35, .5, st, 0, .175, -.5);
    const lv = [-.8, 0, .8].map(x => { const o = item(g, x, .38, -.5); box(g, .22, .1, .3, ir, x, .4, -.5); cyl(o, .025, .025, .7, ir, 0, .35, 0, 8); sph(o, .06, M(0xc8503c, { roughness: .4 }), 0, .72, 0); o.rotation.x = -.5; return o; });
    for (const e of [-1, 1]) cyl(g, .012, .012, HT - 2.5, M(0xc9b48a), e * .5, (HT + 2.5) / 2, -.6, 5); board(g, '틀리면 처음부터', 0, 2.3, -.6, 1.3); const gl = halo(g, 0x7dffb0, .01, 0, 1, -.4, 0), sp = sparks(g, 10, 0xbfffd8); let pk = -1, done = 0;
    g.act = i => { pk = i; return i ? BACK() : { ms: 1100, lane: 1.62 }; };
    g.tick = (t, u) => { sp.tick(t); if (pk) return; const k = ease.io(seg(u, .1, .45)); lv[1].rotation.x = -.5 + k; if (k >= 1 && !done) { done = 1; g.kick = .4; sp.at(0, .9, -.4, t); } const r = Math.sin(seg(u, .45, 1) * Math.PI); gl.scale.setScalar(.01 + r * 2.2); gl.material.opacity = r * .7; };
  },
  play3(g) { // 놀이판 주인과 통 위의 주사위 한 쌍
    kit(g, 'Barrel', 0, 0, -.5, .9); const a = actor(g, ...RANGER({ clip: 'Idle_Talking_Loop', x: -.65, z: -.95, ry: .45, tint: 0xc8a03a })), ds = [die(g, -.12, .87, -.45), die(g, .13, .87, -.55)]; ds[1].rotation.y = .6; kit(g, 'Stool', -1.4, 0, .1, .75); kit(g, 'Mug', -1.4, .45, .1, 1.7);
    let pk = -1; g.act = i => { pk = i; a.play(i ? 'Idle_Loop' : 'Interact', !i); return i ? { ms: 300, lane: 1.5 } : { ms: 1500, lane: 1.5, go: { x: .1, z: .5, tilt: -.3 } }; };
    g.tick = (t, u) => { a.mix.setTime(t); if (pk) return; ds.forEach((d, j) => { const r = seg(u, .1 + j * .08, .65 + j * .08); d.position.x = d.home.x + (j ? .07 : -.06) * r; d.position.y = .87 + Math.abs(Math.sin(r * Math.PI * 2)) * .28 * (1 - r); d.rotation.x = r * Math.PI * (4 + j * 2); d.rotation.z = r * Math.PI * (2 + j); }); };
  },
  play4(g) { // 누가 심어 둔 싹과 팻말, 물통
    ridge(g, -.6, -.85, 4, .22); const sp = [[-1.2, -.5], [-.8, -.25], [-.4, -.6], [0, -.3], [-.6, -.8]].map(([x, z]) => sprout(g, x, .1, z, 1.2)); // 밭: 두둑을 돋운 이랑 네 줄
    post(g, .95, -.95, .9); board(g, '날마다 물을 주시오', .95, 1.05, -.92, .9); const bk = item(g, .8, 0, .15); kit(bk, 'Bucket_Wooden_1', 0, 0, 0, .9); const dr = Array.from({ length: 6 }, () => halo(g, 0x8fd8ff, .12, 0, 0, 0, 0));
    let pk = -1; g.act = i => { pk = i; return { ms: i ? 900 : 1700, lane: 1.72 }; };
    g.tick = (t, u) => { if (pk < 0) return; const k = ease.io(seg(u, 0, .3)) * (1 - ease.io(seg(u, .8, 1))), pour = seg(u, .3, .8), grow = pk ? .25 : 1; bk.position.set(.8 - 1.2 * k, k * .95, .15 - .5 * k); bk.rotation.z = k * 1.5;
      dr.forEach((d, i) => { const p = (t * 1.6 + i / 6) % 1; d.position.set(-.75 + (i % 3) * .12, .85 - p * .8, -.4 + (i % 2) * .1); d.material.opacity = pour > 0 && pour < 1 ? .8 * (1 - p) : 0; }); sp.forEach((s, i) => s.scale.setScalar(1.2 + ease.out(seg(u, .35 + i * .05, .9)) * 1.3 * grow)); };
  },
  play5(g) { // 꼭대기에 "끝"이라고 적힌 문이 보이는 긴 계단
    const st = M(0xa89a82, { map: rep(TX.brick, 1, 1), roughness: 1 }); for (let i = 0; i < 3; i++) { kit(g, 'Stairs_Exterior_Straight', -.3, i * 1.25, -.5 - i * 1.8, [1.1, 1.25, .9]); if (i) box(g, 1.9, i * 1.25, 1.8, st, -.3, i * .625, -.5 - i * 1.8); } box(g, 2.2, 3.75, 1.1, st, -.3, 1.875, -5.55); // 세 층을 이은 계단과 꼭대기 단
    const dr = item(g, -.3, 3.75, -5.5); kit(dr, 'DoorFrame_Round_Brick', 0, 0, 0, 1); kit(item(dr, -.56, 0, 0), 'Door_4_Round', 0, 0, 0, 1); board(g, '끝', -.3, 4.85, -5.25, 1.1); const gl = halo(g, GOLD, 3.4, -.3, 4.9, -5.7, .35); kit(g, 'Bench', 1.3, 0, -.1, [.42, .85, .85], -.5);
    g.act = i => ({ ms: 50, up: { x: -.3, z: .4, n: i ? 6 : 13.5, ms: i ? 300 : 240, tilt: .1, down: i } }); // 끝까지 오른다 · 중간까지 올랐다가 돌아서 내려온다
    g.tick = t => { gl.material.opacity = .3 + Math.sin(t * 2.5) * .1; };
  },
  want2(g) { // 이름이 빼곡히 새겨진 돌벽과, 다들 들렀다는 방
    const NAMES = ['한별', '도윤', '미르', '새봄', '가온', '이든', '하람', '나래', '시우', '보리', '다온', '루다'], nt = tex(512, 512, (c, w, h) => { c.clearRect(0, 0, w, h); c.textBaseline = 'middle'; for (let r = 0; r < 9; r++) { let x = 10 + (r % 2) * 26; for (let i = 0; x < w - 90; i++) { const s = NAMES[(r * 5 + i * 3) % 12] + (i % 3 ? '' : ' 다녀감'); c.font = `bold ${30 + (r * 7 + i * 5) % 9}px serif`; c.save(); c.translate(x, 34 + r * 54); c.rotate(((r + i) % 5 - 2) * .03); c.fillStyle = 'rgba(255,250,235,.5)'; c.fillText(s, 1.5, 2); c.fillStyle = 'rgba(30,24,22,.85)'; c.fillText(s, 0, 0); c.restore(); x += c.measureText(s).width + 22; } } });
    const wl = kit(g, 'Wall_UnevenBrick_Straight', -1.4, 0, -1.0, 1, .5 + Math.PI), np = put(wl, new T.PlaneGeometry(1.84, 2.3), M(0xffffff, { map: nt, transparent: true }), 0, 1.5, -.212); np.rotation.y = Math.PI; np.castShadow = false; // 벽돌 벽(두께 있는 모델)에 새긴 이름
    const rm = kit(g, 'Wall_UnevenBrick_Door_Round', 1.4, 0, -.9, 1, -.5); kit(rm, 'DoorFrame_Round_Brick', 0, 0, .02, 1); const hg = item(rm, -.56, 0, .03); kit(hg, 'Door_4_Round', 0, 0, 0, 1); hg.rotation.y = 1.7; // 문 뚫린 벽 너머로 방 안이 보인다
    kit(rm, 'Wall_UnevenBrick_Straight', 0, 0, -1.9, 1, Math.PI, 0x8a7a70); kit(rm, 'Bookcase_2', -.45, 0, -1.5, .8, .2); kit(rm, 'Table_Large', .1, 0, -.9, [.4, 1, .6]); kit(rm, 'CandleStick_Triple', .1, .81, -.9, 1.1); const fs = flame(rm, .1, 1.4, -.9, .8), L = new T.PointLight(0xffc070, 5, 4, 1.5); L.position.set(0, 1.5, -.6); rm.add(L); const gl = halo(rm, 0xffd98a, 1.6, 0, 1.2, -.3, .25);
    let pk = -1; g.act = i => { pk = i; return i ? { ms: 300, lane: .1 } : { ms: 1500, into: { x: 1.35, z: -.8 }, go: { x: .7, z: .4, yaw: .42, ms: 900 } }; }; // 들르면 문 앞에서 방 안을 보고 들어간다
    g.tick = (t, u) => { flick(fs, t); gl.material.opacity = .15 + Math.sin(t * 2.4) * .05; L.intensity = 5 + (pk ? 0 : u * 4); };
  },
  want4(g) { // 책을 펴고 긴 이야기를 시작한 이야기꾼과 빈 긴 의자
    const a = actor(g, ...PEASANT({ clip: 'Idle_Talking_Loop', x: -.3, z: -1.3, tint: 0x9a5a4a })); kit(g, 'BookStand', -.3, 0, -.7, .82, Math.PI); kit(g, 'Book_7', -.3, 1.0, -.8, 1.7, Math.PI).rotation.x = .6;
    kit(g, 'Bench', .95, 0, .15, [.5, .85, .85], .3); kit(g, 'Barrel', -1.45, 0, -.6, .75); kit(g, 'CandleStick_Triple', -1.45, .68, -.6, 1.1); const fs = flame(g, -1.45, 1.25, -.6, .8), L = new T.PointLight(0xffb060, 10, 6, 1.5); L.position.set(-1.0, 1.4, -.2); g.add(L);
    let pk = -1; g.act = i => { pk = i; return i ? { ms: 400, lane: 1.72 } : { ms: 1700, lane: 1.3, dark: .5, go: { x: .95, z: .2, duck: .85, yaw: -.5, ms: 800 } }; };
    g.tick = (t, u) => { a.mix.setTime(t); flick(fs, t); L.intensity = 10 + Math.sin(t * 8) * 2 + (pk ? 0 : u * 10); };
  },
  want5(g) { // 좌판 둘: 줄이 선 좌판과 아무도 없는 좌판
    kit(g, 'Stall_Empty', -1.0, 0, -1.3, .6); kit(g, 'FarmCrate_Apple', -1.0, .58, -1.15, .5); kit(g, 'Stall_Cart_Empty', 1.1, 0, -1.2, .55); kit(g, 'FarmCrate_Carrot', 1.1, .62, -1.1, .45);
    const q = [actor(g, ...RANGER({ clip: 'Idle_Loop', x: -1.0, z: -.6, ry: Math.PI })), actor(g, ...PEASANT({ clip: 'Idle_Talking_Loop', x: -.92, z: .05, ry: Math.PI, tint: 0x7a9a6a }))];
    g.act = i => i ? { ms: 500, lane: 1.0 } : { ms: 700, lane: -.35 }; g.tick = t => q.forEach(a => a.mix.setTime(t));
  },
});
const FX = { dark: { dark: .95 }, mood: { sky: 1, tilt: .32 }, dark2: { dark: .95 }, dark3: { dark: .95 }, dark4: { dark: .95 }, dark5: { dark: .92 }, toll5: { dark: .9 }, mood2: { dark: .75 },mood5: { dark: .35 },fall3: { duck: .6 }, play5: { sky: 1, tilt: .23 } };

// 끝 벽의 문으로 가지 않는 선택지에는 문을 세우지 않는다. { 장면: { 선택지: 그 길에 달 번호표 자리(소품 기준 미터), 뒤돌아 나가는 길은 null } }
export const NODOOR = {
  toll: { 0: null }, body: { 1: null }, fight: { 2: null }, dark: { 1: null }, body4: { 1: null }, dark3: { 1: null }, fall4: { 1: null }, fall5: { 1: null },
  dark4: { 0: [0, 2.55, -.5], 1: null }, body2: { 0: [-.85, 1.5, -.6], 1: [1.05, .8, -.1] }, play5: { 0: [.62, 4.9, -5.2], 1: [-.3, 1.6, -1.6] },
  art2: { 0: [-1.16, 2.25, 0] }, art4: { 0: [-1.85, 1.35, -.35] }, mood5: { 0: [0, .3, -.3] }, want2: { 0: [1.3, 2.75, -.7] },
};

export function createScene(cv, speed0 = 1) {
  const S = { act: 0, duck: 0, stop: 0, tilt: 0, camZ: 0, camX: 0, yaw: 0, end: 7, doors: 0, hot: -1, pick: -1, open: 0, flash: 1, dark: 0, sky: 0, peek: 0, shake: 0, prop: null, rise: 0, theme: 0, glowAll: 0, pics: [], lift: 0, up: 0, stair: null };
  let t = 0, speed = speed0, tweens = [], W = 1, H = 1, propBack = 0; // propBack: 좁은 화면에서 소품을 더 물려 세운 거리
  const drop = () => { const old = tweens; tweens = []; old.forEach(tw => tw.done()); }; // 버리는 움직임도 기다리던 쪽은 풀어 준다
  const rn = new T.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' });
  rn.toneMapping = T.ACESFilmicToneMapping; rn.toneMappingExposure = LOOK === 'c' ? 1.2 : 1; rn.shadowMap.enabled = true;
  // 뒤처리(a·d): 장면을 따로 그려 둔 뒤, a는 낮은 해상도·적은 색·점 섞기, d는 깊이와 색 경계에 외곽선
  const POST = LOOK === 'a' || LOOK === 'd', rt = POST && new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, minFilter: T.NearestFilter, magFilter: T.NearestFilter, depthTexture: new T.DepthTexture(4, 4) });
  const pm = POST && new T.ShaderMaterial({ toneMapped: false, depthTest: false, uniforms: { tD: { value: rt.texture }, tZ: { value: rt.depthTexture }, px: { value: new T.Vector2() }, a: { value: LOOK === 'a' ? 1 : 0 } },
    vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `varying vec2 v; uniform sampler2D tD, tZ; uniform vec2 px; uniform float a;
      vec3 tm(vec3 x){ x = clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14), 0., 1.); return pow(x, vec3(1./2.2)); }
      float z(vec2 u){ float d = texture2D(tZ, u).x; return .08*300./(300.-d*(300.-.08)); }
      float B2(vec2 p){ p = floor(p); return fract(p.x/2. + p.y*p.y*.75); }
      float lum(vec2 u){ return dot(tm(texture2D(tD, u).rgb), vec3(.3,.6,.1)); }
      void main(){ vec3 c = tm(texture2D(tD, v).rgb);
        if (a > .5) { vec2 cell = floor(v/px); float b = B2(.5*cell)*.25 + B2(cell); // 4×4 점 섞기
          float g = dot(c, vec3(.3,.6,.1)); c = mix(vec3(g), c, .85); c = pow(c, vec3(1.15)); c = floor(c*12. + b)/12.; c *= 1. - .55*dot(v-.5, v-.5)*2.; }
        else { vec2 o = px*1.4; float zc = z(v), e = abs(z(v+vec2(o.x,0.))+z(v-vec2(o.x,0.))+z(v+vec2(0.,o.y))+z(v-vec2(0.,o.y))-4.*zc)/zc;
          float l = abs(lum(v+vec2(o.x,0.))-lum(v-vec2(o.x,0.)))+abs(lum(v+vec2(0.,o.y))-lum(v-vec2(0.,o.y)));
          c = mix(c, vec3(.06,.05,.09), clamp(smoothstep(.03,.06,e)+smoothstep(.34,.55,l)*step(zc, 40.), 0., 1.)); } // 먼 하늘 그림에는 밝기 차 외곽선을 긋지 않는다
        gl_FragColor = vec4(c, 1.); }` });
  const pq = POST && new T.Mesh(new T.PlaneGeometry(2, 2), pm), pc = new T.Camera(); if (pq) pq.frustumCulled = false;
  const sc = new T.Scene(); sc.background = new T.Color(FOG); sc.fog = new T.Fog(FOG, 5, 30);
  const cam = new T.PerspectiveCamera(60, 1, .08, 300); // 멀리 놓은 하늘 겹이 잘리지 않게
    cam.rotation.order = 'YXZ';
  const flash = document.createElement('div'); flash.style.cssText = 'position:absolute;inset:0;background:#fff6dc;pointer-events:none;z-index:1'; cv.after(flash);

  // 복도 한 벌(길이 LEN칸)을 한 칸씩 끌고 다닌다: 벽·바닥·천장·기둥·들보
  const tun = new T.Group(), zc = -(LEN / 2 - 2) * CL, nx = LEN * CL / 2.6; sc.add(tun);
  const wallM = M(0xffffff, { map: KT('T_UnevenBrick_BaseColor.jpg', LEN * CL / 2.4, HT / 2.4), roughness: .9 });
  const floorM = M(0xffffff, { map: KT('T_Brick_BaseColor.jpg', 2, LEN * CL / 2), roughness: .62 });
  const ceilM = M(0xffffff, { map: KT('T_UnevenBrick_BaseColor.jpg', 2 * HW / 2.4, LEN * CL / 2.4), roughness: 1, transparent: true }), trimM = M(0xffffff, { roughness: .95 }), pillM = M(0xffffff, { map: KT('T_Brick_BaseColor.jpg', .45, 2.6), roughness: .9 }), beamM = M(0xffffff, { map: KT('T_WoodTrim_BaseColor.jpg', 2, .16), roughness: .8 }); beamM.map.offset.y = .82; beamM.transparent = true; // 기둥은 벽돌, 들보는 나무결(질감 윗단만 쓴다)
  for (const s of [-1, 1]) { const w = put(tun, new T.PlaneGeometry(LEN * CL, HT), wallM, s * HW, HT / 2, zc); w.rotation.y = -s * Math.PI / 2; w.castShadow = false; box(tun, .1, .3, LEN * CL, trimM, s * (HW - .05), .15, zc); box(tun, .14, .16, LEN * CL, trimM, s * (HW - .07), HT - .5, zc); }
  const fl = put(tun, new T.PlaneGeometry(2 * HW, LEN * CL), floorM, 0, 0, zc); fl.rotation.x = -Math.PI / 2; fl.castShadow = false;
  const ce = put(tun, new T.PlaneGeometry(2 * HW, LEN * CL), ceilM, 0, HT, zc); ce.rotation.x = Math.PI / 2; ce.castShadow = false;
  for (let k = -2; k <= LEN - 2; k++) { for (const s of [-1, 1]) box(tun, .26, HT, .36, pillM, s * (HW - .13), HT / 2, -k * CL); box(tun, 2 * HW, .24, .36, beamM, 0, HT - .12, -k * CL); }
  // 횃불: 두 칸마다 양쪽 벽. 불꽃은 빛 무리, 빛은 복도 가운데 점광원 하나
  const tor = new T.Group(), fires = []; sc.add(tor);
  for (let k = 0; k < 6; k++) { const z = -(2 * k + .5) * CL, L = new T.PointLight(0xffd0a0, 0, 10, 1.7), fs = []; L.position.set(0, 2.3, z); tor.add(L); for (const s of [-1, 1]) { const x = s * (HW - .22); kit(tor, 'Torch_Metal', s * (HW - .02), 1.9, z, 1.15, -s * Math.PI / 2); fs.push(halo(tor, 0xffb060, .55, x - s * .12, 2.36, z), halo(tor, 0xff8a30, 1.7, x - s * .12, 2.36, z, .28)); if (k % 2) kit(tor, 'Banner_1', s * (HW - .16), 2.42, z - CL - .65, .8, s * Math.PI / 2); } fires.push([L, fs, k]); }
  const hemi = new T.HemisphereLight(0xa8b8e0, 0x2a2018, .3); sc.add(hemi);
  const moon = new T.DirectionalLight(0x9fb8ff, 0); sc.add(moon, moon.target);
  const key = new T.SpotLight(0xffe2b8, 0, 14, .62, .7, 1.4); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -.0015; sc.add(key, key.target);
  const doorL = new T.PointLight(0xffe9a8, 0, 12, 1.5); sc.add(doorL);
  const stars = new T.Points(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(Array.from({ length: 300 }, () => { const a = R() * 7, e = .15 + R() * 1.4; return [Math.cos(a) * Math.cos(e) * 70, Math.sin(e) * 70, Math.sin(a) * Math.cos(e) * 70]; }).flat(), 3)), new T.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: 0 })); stars.frustumCulled = false; sc.add(stars);
  const dustN = 140, dustP = new Float32Array(dustN * 3), dustS = Array.from({ length: dustN }, () => [R() * 2 - 1, R(), R(), R() * 7]);
  const dust = new T.Points(new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(dustP, 3)), new T.PointsMaterial({ color: 0xffe2b0, size: .022, map: TX.glow, transparent: true, opacity: .55, blending: T.AdditiveBlending, depthWrite: false })); dust.frustumCulled = false; dust.layers.set(1); sc.add(dust);

  // 끝 벽과 문: 갈림길마다 문 수에 맞춰 다시 짓는다
  const endG = new T.Group(), endM = M(0xffffff, { map: KT('T_UnevenBrick_BaseColor.jpg', 1 / 2.4, 1 / 2.4), roughness: .9 }); sc.add(endG); let doors = [], prop = null;
  const DW = HW - .34, doorX = i => (-1 + (i + .5) * 2 / S.doors) * DW; // 문은 기둥 사이에 든다
  const free = g => { g.traverse(o => o.geometry?.dispose()); g.clear(); };
  const pin = (g, no, x, y, z, s) => { const p = new T.Sprite(new T.SpriteMaterial({ map: plate(no), fog: false })); p.scale.set(s, s, 1); p.position.set(x, y, z); p.layers.set(1); p.no = no; g.add(p); }; // 번호표
  let slot = []; // 선택지 차례 → 문 차례(문이 없으면 -1)
  function buildEnd(n, nos = []) { // nos: 문마다 달 번호
    free(endG); doors = [];
    const hw = Math.min(.62, 2 * DW / n * .36), dh = Math.min(2.5, 1.35 + hw * 1.75), wall = new T.Shape([[-HW, 0], [HW, 0], [HW, HT], [-HW, HT]].map(p => new T.Vector2(...p)));
    for (let i = 0; i < n; i++) wall.holes.push(arch(doorX(i), hw, dh));
    put(endG, new T.ShapeGeometry(wall, 24), endM).castShadow = false;
    box(endG, 2 * HW, .16, .14, trimM, 0, HT - .5, .07);
    for (let i = 0; i < n; i++) {
      const x = doorX(i), fr = arch(x, hw + .14, dh + .14); fr.holes.push(arch(x, hw, dh));
      const sx = hw * 2 / 1.12, sy = dh / 2.32, frameM = M(0xffffff, { roughness: .85, emissive: GOLD, emissiveIntensity: 0 }); kit(endG, 'DoorFrame_Round_Brick', x, 0, .02, [sx, sy, 1], 0, frameM); // 돌 문틀
      const hinge = new T.Group(); hinge.position.set(x - hw, 0, .03); endG.add(hinge); kit(hinge, ['Door_2_Round', 'Door_4_Round', 'Door_8_Round'][(i + n) % 3], 0, 0, 0, [sx, sy, 1]); // 쇠 장식 달린 나무 문
      const back = put(endG, new T.PlaneGeometry(hw * 2 + 1.6, dh + 1), new T.MeshBasicMaterial({ color: 0xfff2c8, fog: false }), x, dh / 2, -.7); back.visible = back.castShadow = false;
      const gap = halo(endG, 0xffd98a, 1, x, .1, .12, 0); gap.scale.set(hw * 3.2, 1.3, 1);
      if (nos.length) { const ps = Math.min(.44, 4 * DW / n * .42); pin(endG, nos[i], x, dh + .2 + ps / 2, .2, ps); }
      doors.push({ hinge, frameM, back, gap, x });
    }
  }
  function setProp(name, at) { if (prop) { free(prop); sc.remove(prop); prop = null; } if (!PROPS[name]) return; prop = new T.Group(); PROPS[name](prop, at); prop.scale.setScalar(.001); sc.add(prop); }

  function size() { const r = cv.getBoundingClientRect(); W = Math.max(1, r.width); H = Math.max(1, r.height); rn.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); rn.setSize(W, H, false); if (POST) { const k = LOOK === 'a' ? 270 / H : rn.getPixelRatio(), w = Math.round(W * k), h = Math.round(H * k); rt.setSize(w, h); pm.uniforms.px.value.set(1 / w, 1 / h); } }
  new ResizeObserver(size).observe(cv); size();
  const tween = (to, ms, e = ease.io) => new Promise(done => tweens.push({ from: Object.fromEntries(Object.keys(to).map(k => [k, S[k]])), to, ms, e, at: 0, done }));
  const wait = ms => new Promise(r => tweens.push({ from: {}, to: {}, ms, e: ease.io, at: 0, done: r }));

  function frame(dt) {
    t += dt;
    for (const tw of tweens) { tw.at += dt * 1000 * speed; const k = tw.e(clamp(tw.at / tw.ms)); for (const p in tw.to) S[p] = tw.from[p] + (tw.to[p] - tw.from[p]) * k; }
    tweens = tweens.filter(tw => tw.at < tw.ms || (tw.done(), false));
    const th = THEMES[S.theme % THEMES.length], br = 1 - S.dark * .93, cz = -S.camZ * CL, wz = -S.end * CL, far = S.end > 1e6;
    tone(wallM.color, th, 2.5); endM.color.copy(wallM.color); tone(floorM.color, th, 2.1); tone(ceilM.color, th, 1.3); tone(trimM.color, th, 1.5); tone(pillM.color, th, 2.3); tone(beamM.color, th, 2.3); ceilM.opacity = beamM.opacity = 1 - S.sky; ceilM.depthWrite = beamM.depthWrite = S.sky < .5; // 걷힌 천장·들보는 외곽선도 남기지 않는다
    // 카메라: 걸음마다 위아래로 흔들리고, 고른 문 쪽으로 몸을 돌린다. 아래를 UI가 덮는 만큼 지평선을 올린다. 세로 화면은 시야를 넓혀 문이 다 들어오게
    const l = S.lift, a = W / (H * (1 + l)), sh = S.shake * .09;
    cam.aspect = a; cam.fov = a > 1.1 ? 60 : clamp(2 * Math.atan(Math.tan(.55) / a) * 180 / Math.PI, 60, 100); cam.setViewOffset(W, H * (1 + l), 0, H * l, W, H);
    const sk = S.stair ? clamp((S.stair.z - S.stop * CL - PD - propBack - cz) / .36, 0, 15) : 0, sf = sk % 1, su = S.up + (sk - sf + ease.io(clamp(sf * 1.6))) * .25; // 계단: 한 단(깊이 .36, 높이 .25)마다 딛고 올라선다
    cam.position.set(S.camX + Math.sin(sk * Math.PI) * .05 + (R() - .5) * sh, su + EYE - S.duck * .55 + Math.sin(S.camZ * Math.PI * 2) * .045 + Math.sin(t * 1.6) * .008 + (R() - .5) * sh, cz); cam.rotation.set(S.tilt, -S.yaw * 1.15, Math.sin(S.camZ * Math.PI) * .006 + Math.sin(sk * Math.PI) * .012);
    const bk = S.back ? 10 * CL : 0; tun.position.z = -Math.floor(S.camZ) * CL + bk; tor.position.z = -Math.floor(S.camZ / 2) * 2 * CL + bk; // 뒤돌아 나갈 때는 복도를 등 뒤로 옮겨 깐다
    for (const [L, fs, k] of fires) { const f = 1 + Math.sin(t * 11 + k * 2.1) * .12 + Math.sin(t * 23 + k) * .06; L.intensity = 10 * f * br; fs.forEach((s, i) => { const b = i % 2 ? 1.7 : .55; s.scale.set(b * f, b * f * (i % 2 ? 1 : 1.35), 1); s.material.opacity = (i % 2 ? .28 : 1) * (1 - S.dark * .7); }); }
    hemi.intensity = (LOOK === 'c' ? .85 : LOOK === 'd' ? 1.15 : .3) * br + S.sky * .45; moon.intensity = S.sky * 1.6; moon.position.set(2, 8, cz - 2); moon.target.position.set(0, 0, cz - 4);
    stars.position.copy(cam.position); stars.visible = !prop?.day; stars.material.opacity = S.sky; // 고른 하늘은 그림에 별이 들어 있다
    sc.background.setRGB(.004 + S.sky * .01, .005 + S.sky * .02, .008 + S.sky * .1); if (prop?.bg) sc.background.set(prop.bg); // 고른 하늘의 맨 위 색으로 그림 바깥을 메운다
    for (let i = 0; i < dustN; i++) { const d = dustS[i], z = ((d[2] * 16 + S.camZ * CL) % 16 + 16) % 16; dustP[i * 3] = d[0] * (HW - .2) + Math.sin(t * .3 + d[3]) * .15; dustP[i * 3 + 1] = .2 + d[1] * (HT - .4) + Math.sin(t * .4 + d[3]) * .1; dustP[i * 3 + 2] = cz - z + 1; }
    dust.geometry.attributes.position.needsUpdate = true; dust.material.opacity = .55 * br;
    // 끝 벽, 문, 소품
    endG.visible = !far; endG.position.z = far ? 0 : wz;
    doors.forEach((d, i) => { const on = i === S.pick ? S.open : 0, hot = i === S.hot || S.glowAll; d.hinge.rotation.y = on * 1.75; d.back.visible = on > 0; d.frameM.emissiveIntensity = hot || on ? .55 + Math.sin(t * 6) * .12 : 0; d.gap.material.opacity = Math.max(S.peek * (.7 + Math.sin(t * 2.4 + i) * .15), S.glowAll * .9, on); });
    const pd = doors[S.pick]; doorL.intensity = pd ? S.open * (S.exit ? 9 + (S.flash > 0) * 51 : 60) : 0; // 출구 앞에 서 있는 동안은 은은하게
    if (pd) doorL.position.set(pd.x, 1.3, wz + .6);
    key.intensity = far ? 0 : 42 * br; const back = propBack = clamp(1.9 / (Math.tan(cam.fov * Math.PI / 360) * a) - PD, 0, 1.6), pz = prop && !prop.wall ? -S.stop * CL - PD - back : wz + 1.7; key.position.set(0, HT - .25, pz + 2.4); key.target.position.set(0, .7, pz - .3);
    if (prop) { const k = ease.back(clamp(S.rise)), s = Math.max(.001, clamp(S.rise * 1.6)); prop.visible = S.rise > 0 && !far; prop.position.set(0, 0, pz); prop.scale.set(s, s * (.5 + .5 * k), s); prop.tick?.(t, S.act); if (prop.kick) { S.shake = Math.max(S.shake, prop.kick); prop.kick = 0; } } S.shake *= Math.exp(-dt * 6); // 소품이 낸 충격은 화면이 잠깐 흔들리고 잦아든다
    flash.style.opacity = clamp(S.flash);
    if (POST) { cam.layers.set(0); rn.setRenderTarget(rt); rn.render(sc, cam); rn.setRenderTarget(null); rn.render(pq, pc); const bg = sc.background; sc.background = null; rn.autoClear = false; cam.layers.set(1); rn.render(sc, cam); rn.autoClear = true; sc.background = bg; } // 배경색이 있으면 다시 지워 버리므로 잠깐 뗀다
    else { cam.layers.enableAll(); rn.render(sc, cam); }
  }
  let last = performance.now();
  (function loop(now) { requestAnimationFrame(loop); const dt = Math.min(.25, (now - last) / 1000); /* 화면이 초당 4장까지 느려져도 걷는 시간은 그대로 */ last = now; frame(dt); })(last);

  return {
    S,
    tint: i => `rgb(${THEMES[i % THEMES.length].join(',')})`, // 창이 머금을 복도 색
    fast(k) { speed = speed0 * k; },
    hot(i) { S.hot = i < 0 ? -1 : slot[i] ?? i; },
    // 새 복도로 걸어 들어가 끝 벽 앞에 서고, 상황을 눈앞에 세운다
    async enter(name, n, theme, pics = []) {
      Object.assign(S, { exit: 0, pics, camX: 0, yaw: 0, pick: -1, open: 0, hot: -1, doors: n, theme, prop: name, rise: 1, act: 0, duck: 0, up: 0, stair: null, stop: S.camZ + 5.1, end: S.camZ + 9.1, glowAll: 0 }); // 문은 멀리, 상황은 선 자리 바로 앞(PD)
      setProp(name, pics.map((style, d) => [doorX(d), style]));
      const nd = NODOOR[name] || {}, nos = []; slot = pics.map((o, d) => o in nd ? -1 : nos.push(d + 1) - 1); S.doors = pics.length ? nos.length : n;
      buildEnd(S.doors, n > 1 ? nos : []); pics.forEach((o, d) => nd[o] && pin(prop, d + 1, ...nd[o], .34)); if (prop?.wall) S.end = S.stop + 2.5; // 문에 다는 표지는 가까이서 본다
      const fx = FX[name] || {};
      await Promise.all([tween({ camZ: S.camZ + 5.1 }, 1500), tween({ flash: 0 }, 500, ease.out), tween({ dark: fx.dark || 0, sky: fx.sky || 0, peek: fx.peek || 0, tilt: fx.tilt || 0, duck: fx.duck || 0 }, 1200)]);
      if (name === 'fall' || prop?.jolt) { S.shake = 1; tween({ shake: 0 }, 500, ease.out); }
    },
    // 고른 문 쪽으로 몸을 돌리고, 문이 열리고, 걸어 들어가며 빛
    // oi: 고른 선택지의 원래 번호. 상황이 그 선택대로 움직인 뒤(act), 옆으로 비켜 지나가(lane) 문으로 든다
    // up: 계단을 오른다. { x, z: 첫 단 앞, n: 오를 단 수, ms: 한 단 시간, tilt, down: 돌아서 내려오기 }. rise: 탄 것과 함께 act 동안 올라갈 높이(미터)
    async leave(i, oi) {
      const k = slot[i] ?? i, x = S.doors > 1 && k >= 0 ? doorX(k) : 0, front = prop && !prop.wall, r = front && prop.act?.(oi, x) || {}, lane = !front || r.through ? 0 : r.lane ?? (r.side || ((r.go?.x || x) < 0 ? -1 : 1)) * 1.5;
      const gone = r.rise || r.into; // 탄 것이나 들어간 곳에서 바로 사라진다
      for (const g of [endG, prop]) g?.children.forEach(o => { if (o.no) o.visible = false; }); // 고른 뒤에는 번호표를 거둔다
      if (k < 0) S.hot = -1; else S.pick = S.hot = k;
      if (r.shake) { S.shake = r.shake; tween({ shake: 0 }, (r.ms || 300) + 500, ease.out); }
      // go: 고른 것 앞으로 먼저 간다. { x, z: 소품 자리 기준으로 설 곳(미터, +z가 처음 서 있던 쪽), duck: 앉기 1 · 눕기 1.9, tilt: 올려다보기 +, yaw: 오른쪽 +, ms }. 행동(act)이 끝나면 일어나 문으로 간다
      const go = !r.back && front && r.go, turn = async () => { await tween({ yaw: Math.PI / 2.3, duck: 0, tilt: 0 }, 450, ease.in); S.back = 1; await tween({ yaw: Math.PI / 1.15 }, 450, ease.out); };
      if (go) await tween({ camX: go.x || 0, camZ: S.stop + (PD + propBack - (go.z ?? 1.2)) / CL, yaw: go.yaw || 0, duck: go.duck || 0, tilt: go.tilt || 0 }, go.ms || 700);
      await Promise.all([tween({ act: 1, yaw: go ? go.yaw || 0 : r.back ? 0 : r.yaw ?? x / HW * .12, dark: r.dark ?? S.dark }, r.ms || 250), !go && r.tilt && tween({ tilt: r.tilt }, 500), r.rise && tween({ up: r.rise }, r.ms), gone && wait(r.ms - 600).then(() => Promise.all([tween({ flash: 1 }, 500, ease.in), r.into && tween({ camX: r.into.x, camZ: S.stop + (PD + propBack - r.into.z) / CL }, 600, ease.in)]))]);
      if (go && !gone) await tween({ duck: 0, tilt: 0, yaw: 0 }, 350);
      if (r.back) { // 가던 길을 버린다: 뒤돌아서 온 길로 걸어 나간다
        await turn(); await Promise.all([tween({ camZ: S.camZ - 1.3 }, 900, ease.in), wait(480).then(() => tween({ flash: 1 }, 400, ease.in))]); S.back = 0;
      } else if (r.up) {
        const u = r.up, at = k => S.stop + (PD + propBack - u.z + k * .36) / CL, ms = u.n * u.ms, line = t => t, out = ms => wait(ms - 450).then(() => tween({ flash: 1 }, 430, ease.in));
        S.stair = u; await tween({ camX: u.x, camZ: at(0), yaw: 0, tilt: u.tilt }, 900);
        await Promise.all([tween({ camZ: at(u.n) }, ms, line), !u.down && out(ms)]);
        if (u.down) { await wait(300); await turn(); await Promise.all([tween({ camZ: at(-1), tilt: .12 }, ms, line), out(ms)]); S.back = 0; }
      } else if (!gone) {
        if (front) await tween({ camZ: S.stop + PD / CL + .3, camX: lane, yaw: -lane * .16, duck: r.duck || 0 }, 800, ease.in);
        await Promise.all([tween({ camZ: S.end - .3, camX: x, yaw: 0, duck: 0, tilt: 0 }, front ? 600 : 900, front ? t => t : ease.in), tween({ open: 1 }, 600), wait(front ? 260 : 560).then(() => tween({ flash: 1 }, 340, ease.in))]);
      }
      S.camZ = Math.ceil(S.camZ) + 1; S.dark = 0; S.sky = 0; S.peek = 0;
    },
    openExit() { S.pick = 0; S.glowAll = 1; S.exit = 1; return tween({ open: 1 }, 900, ease.out); },
    // 제목 화면: 먼 복도를 천천히 걷는다
    idle(theme) { Object.assign(S, { theme, doors: 0, prop: null, end: 1e9, flash: 0 }); setProp(null); drop(); tween({ camZ: S.camZ + 4000 }, 4000 * 2600, t => t); },
    stop() { drop(); S.camZ = Math.ceil(S.camZ); },
    flashOut: ms => tween({ flash: 0 }, ms, ease.out),
  };
}
