import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import gsap from 'gsap';

const RM = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
if (RM) gsap.globalTimeline.timeScale(20);
const A = window.WASM_ASSETS || {};
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const AR = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
const SVGNS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(SVGNS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
};

/* ---------- assets ---------- */
$('#brandMark').src = A.symbol || '';
['#logoA', '#logoB'].forEach(s => { $(s).src = A.logo || ''; });

/* ---------- stage scaling ---------- */
const stage = $('#stage');
let SCALE = 1;
const resizers = [];
function fit() {
  SCALE = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
  stage.style.transform = `translate(-50%,-50%) scale(${SCALE})`;
  resizers.forEach(f => f());
}
window.addEventListener('resize', fit);

/* ---------- shared helpers ---------- */
const CATS = [
  { max: 4, name: 'لم يُرصد غمر', color: '#3CC98B' },
  { max: 10, name: 'حذر', color: '#F2D33B' },
  { max: 20, name: 'ممنوع للسيارات الصغيرة', color: '#F2A93B' },
  { max: Infinity, name: 'مغلق', color: '#EF5A5F' },
];
// 10 cm sits in two ranges in the brief; this presentation treats exactly 10 as «حذر».
const catOf = d => (d < 4 ? 0 : d <= 10 ? 1 : d <= 20 ? 2 : 3);
const VEH = {
  small: { name: 'سيارة صغيرة', limit: 10, floor: 14, sill: 32, wheel: 64, roof: 145, len: 640 },
  suv: { name: 'SUV', limit: 15, floor: 21, sill: 48, wheel: 74, roof: 178, len: 620 },
  truck: { name: 'شاحنة', limit: 20, floor: 30, sill: 95, wheel: 100, roof: 300, len: 620 },
};

function asphaltTexture(lanes = true) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 1024;
  const g = c.getContext('2d');
  g.fillStyle = '#2c3137'; g.fillRect(0, 0, 512, 1024);
  for (let i = 0; i < 26000; i++) {
    const v = 36 + Math.random() * 26;
    g.fillStyle = `rgba(${v},${v + 3},${v + 7},${0.35 + Math.random() * 0.4})`;
    g.fillRect(Math.random() * 512, Math.random() * 1024, 1.6, 1.6);
  }
  if (lanes) {
    g.fillStyle = '#E8E6DC';
    g.fillRect(20, 0, 12, 1024); g.fillRect(480, 0, 12, 1024);
    g.fillStyle = '#EDE9D8';
    for (let y = 0; y < 1024; y += 256) g.fillRect(250, y + 40, 12, 150);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

const WATER_VERT = `
uniform float t; varying vec2 vUv; varying vec3 vW;
void main(){ vUv=uv; vec3 p=position;
  vec4 w=modelMatrix*vec4(p,1.0);
  w.y += sin(w.x*1.4+t*2.2)*0.012 + sin(w.z*2.3-t*1.6)*0.008;
  vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
const WATER_FRAG = `
uniform float t; uniform vec3 deep; uniform vec3 shallow; uniform vec3 hlPos; uniform float edgeFade; uniform float baseA;
varying vec2 vUv; varying vec3 vW;
void main(){
  float edge = mix(1.0, smoothstep(0.0,0.10,vUv.y)*smoothstep(1.0,0.90,vUv.y), edgeFade);
  float flow = sin(vW.x*2.4 + t*2.6 + sin(vW.z*1.6)*1.3)*0.5+0.5;
  float streak = 0.6*smoothstep(0.88,1.0, sin(vW.x*7.0 + t*5.5 + vW.z*0.9 + sin(vW.z*3.1+t)*0.6)*0.5+0.5);
  float foam = (1.0-smoothstep(0.02,0.12,vUv.y)) + (1.0-smoothstep(0.02,0.12,1.0-vUv.y));
  foam *= edgeFade * (0.5+0.5*sin(vW.x*9.0+t*4.0));
  vec3 V = normalize(cameraPosition - vW);
  float fr = pow(1.0 - clamp(V.y,0.0,1.0), 3.0);
  float hl = exp(-pow(length(vW.xz - hlPos.xz),2.0)*0.05);
  vec3 col = mix(deep, shallow, flow*0.55) + streak*0.28 + fr*0.22 + hl*vec3(1.0,0.93,0.78)*0.55 + foam*0.35;
  float a = (baseA + fr*0.30 + streak*0.14 + hl*0.18 + foam*0.25) * edge;
  gl_FragColor = vec4(col, clamp(a,0.0,0.92));
}`;
function waterMaterial(opts = {}) {
  return new THREE.ShaderMaterial({
    vertexShader: WATER_VERT, fragmentShader: WATER_FRAG, transparent: true, depthWrite: false,
    uniforms: {
      t: { value: 0 }, deep: { value: new THREE.Color(opts.deep || 0x0f5a7a) },
      shallow: { value: new THREE.Color(opts.shallow || 0x3fd3ec) },
      hlPos: { value: new THREE.Vector3(0, 0, -999) },
      edgeFade: { value: opts.edgeFade ?? 1 }, baseA: { value: opts.baseA ?? 0.38 },
    },
  });
}

function makeRenderer(host) {
  const r = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.05;
  host.appendChild(r.domElement);
  return r;
}

/* ---------- Scene 1: road with water flowing across ---------- */
class RoadScene {
  constructor(host) {
    this.host = host;
    this.r = makeRenderer(host);
    this.r.shadowMap.enabled = true;
    this.r.shadowMap.type = THREE.PCFSoftShadowMap;
    const s = (this.scene = new THREE.Scene());
    s.background = new THREE.Color(0x0b2238);
    s.fog = new THREE.Fog(0x0b2238, 26, 120);
    this.cam = new THREE.PerspectiveCamera(36, 16 / 9, 0.1, 400);

    s.add(new THREE.HemisphereLight(0x9cc3e0, 0x1a1510, 0.75));
    const moon = new THREE.DirectionalLight(0xbfd8ff, 0.9);
    moon.position.set(-14, 22, 10); moon.castShadow = true;
    moon.shadow.mapSize.set(1024, 1024);
    Object.assign(moon.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 70 });
    s.add(moon);

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(500, 500),
      new THREE.MeshStandardMaterial({ color: 0x3a3226, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; s.add(ground);

    const tex = asphaltTexture(true); tex.repeat.set(1, 30);
    const road = new THREE.Mesh(new THREE.PlaneGeometry(10, 320),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.82 }));
    road.rotation.x = -Math.PI / 2; road.position.y = 0.012; road.receiveShadow = true; s.add(road);

    const curbM = new THREE.MeshStandardMaterial({ color: 0x8f949a, roughness: 0.8 });
    [-5.25, 5.25].forEach(x => {
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 320), curbM);
      c.position.set(x, 0.08, 0); c.receiveShadow = true; s.add(c);
    });

    // street lights
    const poleM = new THREE.MeshStandardMaterial({ color: 0x5f6870, metalness: 0.6, roughness: 0.5 });
    const lampM = new THREE.MeshStandardMaterial({ color: 0xffe3b8, emissive: 0xffc98a, emissiveIntensity: 3 });
    [16, -8, -32, -56, -80].forEach((z, i) => {
      const side = i % 2 ? -1 : 1;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 7, 10), poleM);
      pole.position.set(6.3 * side, 3.5, z); s.add(pole);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.08, 0.08), poleM);
      arm.position.set(5.4 * side, 6.95, z); s.add(arm);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.12, 0.3), lampM);
      lamp.position.set(4.5 * side, 6.88, z); s.add(lamp);
      if (i < 3) { const pl = new THREE.PointLight(0xffc690, 26, 26, 1.6); pl.position.set(4.5 * side, 6.6, z); s.add(pl); }
    });

    // distant skyline
    const bM = new THREE.MeshStandardMaterial({ color: 0x0c1c2c, roughness: 1 });
    const bGeo = new THREE.BoxGeometry(1, 1, 1);
    const sky = new THREE.InstancedMesh(bGeo, bM, 70);
    const m = new THREE.Matrix4();
    for (let i = 0; i < 70; i++) {
      const h = 4 + Math.random() * 22, w = 3 + Math.random() * 6;
      m.compose(new THREE.Vector3(-110 + i * 3.2 + Math.random() * 2, h / 2, -150 - Math.random() * 30),
        new THREE.Quaternion(), new THREE.Vector3(w, h, w));
      sky.setMatrixAt(i, m);
    }
    s.add(sky);
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 2.4, 60, 6),
      new THREE.MeshStandardMaterial({ color: 0x10273b, emissive: 0x0d3a5c, emissiveIntensity: 0.25 }));
    tower.position.set(28, 30, -170); s.add(tower);

    // water flowing across a level road: a translucent sheet, road and markings stay visible beneath
    this.water = new THREE.Mesh(new THREE.PlaneGeometry(26, 9, 96, 40), waterMaterial({ baseA: 0.2 }));
    this.water.rotation.x = -Math.PI / 2; this.water.position.set(0, 0.11, -2);
    s.add(this.water);

    this.car = makeCar(0xdde5ec);
    s.add(this.car);
    this.car.position.set(-1.75, 0, 40);

    // rain
    const N = RM ? 0 : 2200;
    this.rainN = N;
    const pos = new Float32Array(N * 6);
    this.drops = [];
    for (let i = 0; i < N; i++) this.drops.push([(Math.random() - 0.5) * 50, Math.random() * 20, (Math.random() - 0.5) * 60]);
    this.rainGeo = new THREE.BufferGeometry();
    this.rainGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rain = new THREE.LineSegments(this.rainGeo,
      new THREE.LineBasicMaterial({ color: 0xa9dcf0, transparent: true, opacity: 0.32 }));
    s.add(this.rain);

    this.look = new THREE.Vector3(0, 0.6, 20);
    this.cam.position.set(7, 2.2, 52);
    this.running = false;
    this.clock = new THREE.Clock();
    resizers.push(() => this.resize());
    this.resize();
  }
  resize() {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    this.r.setPixelRatio(Math.min(window.devicePixelRatio * SCALE, 1.6));
    this.r.setSize(w, h, false);
    this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
  }
  enter() {
    this.tl && this.tl.kill();
    const c = this.car, cam = this.cam, look = this.look;
    c.position.z = 40; cam.position.set(-7, 2.4, 54); look.set(1, 0.6, 22);
    const tl = (this.tl = gsap.timeline());
    tl.to(c.position, { z: 7.6, duration: 7, ease: 'power2.out' }, 0)
      .to(cam.position, { x: -5.4, y: 1.7, z: 17, duration: 7.5, ease: 'power2.inOut' }, 0)
      .to(look, { x: 2.4, y: 0.35, z: -2, duration: 7.5, ease: 'power2.inOut' }, 0)
      .to(cam.position, { x: -2.6, y: 2.5, z: 15.5, duration: 16, ease: 'sine.inOut', yoyo: true, repeat: -1 }, 7.5);
    this.start();
  }
  stepTo(k) {
    if (k === 1) { this.tl && this.tl.pause(); gsap.to(this.cam.position, { x: -7.4, y: 1.9, z: 5.2, duration: 2.6, ease: 'power2.inOut' }); gsap.to(this.look, { x: 2.2, y: 0, z: -4.5, duration: 2.6, ease: 'power2.inOut' }); }
    else if (k === 0 && this.tl && this.tl.paused()) this.enter();
  }
  start() { if (this.running) return; this.running = true; this.clock.getDelta(); this.loop(); }
  stop() { this.running = false; this.tl && this.tl.pause(); }
  loop() {
    if (!this.running) return;
    requestAnimationFrame(() => this.loop());
    const dt = Math.min(this.clock.getDelta(), 0.05), t = this.clock.elapsedTime;
    const u = this.water.material.uniforms;
    u.t.value = t;
    u.hlPos.value.set(this.car.position.x, 0, this.car.position.z - 6.5);
    // wheel spin from car motion
    const dz = (this.prevZ ?? this.car.position.z) - this.car.position.z;
    this.prevZ = this.car.position.z;
    this.car.userData.wheels.forEach(w => { w.rotation.x -= dz / 0.34; });
    // rain
    if (this.rainN) {
      const p = this.rainGeo.attributes.position.array, cx = this.cam.position.x, cz = this.cam.position.z - 14;
      for (let i = 0; i < this.rainN; i++) {
        const d = this.drops[i];
        d[1] -= dt * 24; if (d[1] < 0) d[1] += 20;
        const x = cx + d[0], z = cz + d[2];
        p.set([x, d[1], z, x + 0.03, d[1] + 0.55, z + 0.06], i * 6);
      }
      this.rainGeo.attributes.position.needsUpdate = true;
    }
    this.cam.lookAt(this.look);
    this.r.render(this.scene, this.cam);
  }
  renderOnce() { this.cam.position.set(-5.4, 1.7, 17); this.look.set(2.4, 0.35, -2); this.car.position.z = 7.6; this.cam.lookAt(this.look); this.r.render(this.scene, this.cam); }
}

function makeCar(color) {
  const g = new THREE.Group();
  const paint = new THREE.MeshPhysicalMaterial({ color, metalness: 0.55, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.15 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x0b1824, metalness: 0.3, roughness: 0.08 });
  const body = new THREE.Mesh(new RoundedBoxGeometry(1.84, 0.56, 4.4, 4, 0.16), paint);
  body.position.y = 0.6; body.castShadow = true; g.add(body);
  const cabin = new THREE.Mesh(new RoundedBoxGeometry(1.6, 0.52, 2.3, 4, 0.2), glass);
  cabin.position.set(0, 1.1, 0.25); cabin.castShadow = true; g.add(cabin);
  const roof = new THREE.Mesh(new RoundedBoxGeometry(1.5, 0.08, 1.8, 3, 0.04), paint);
  roof.position.set(0, 1.37, 0.35); g.add(roof);
  const tireM = new THREE.MeshStandardMaterial({ color: 0x141619, roughness: 0.9 });
  const rimM = new THREE.MeshStandardMaterial({ color: 0xc8ced4, metalness: 0.9, roughness: 0.25 });
  g.userData.wheels = [];
  [[-0.88, -1.42], [0.88, -1.42], [-0.88, 1.42], [0.88, 1.42]].forEach(([x, z]) => {
    const w = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.25, 28), tireM);
    tire.rotation.z = Math.PI / 2; tire.castShadow = true; w.add(tire);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.26, 18), rimM);
    rim.rotation.z = Math.PI / 2; w.add(rim);
    w.position.set(x, 0.34, z); g.add(w); g.userData.wheels.push(w);
  });
  const hlM = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff3d6, emissiveIntensity: 4 });
  const tlM = new THREE.MeshStandardMaterial({ color: 0x550000, emissive: 0xff2a2a, emissiveIntensity: 2.5 });
  [-0.6, 0.6].forEach(x => {
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 0.05), hlM); h.position.set(x, 0.7, -2.2); g.add(h);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 0.05), tlM); tl.position.set(x, 0.72, 2.2); g.add(tl);
  });
  const spot = new THREE.SpotLight(0xfff0d2, 60, 34, 0.42, 0.55, 1.4);
  spot.position.set(0, 0.75, -2.3); spot.target.position.set(0, 0, -14);
  g.add(spot); g.add(spot.target);
  return g;
}

/* ---------- section 2: explanatory camera frame ---------- */
function buildExplain() {
  const svg = $('#explain');
  const defs = el('defs', {}, svg);
  const sg = el('linearGradient', { id: 'sky', x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
  el('stop', { offset: 0, 'stop-color': '#13385a' }, sg); el('stop', { offset: 1, 'stop-color': '#0a2238' }, sg);
  const glow = el('filter', { id: 'glow', x: '-50%', y: '-50%', width: '200%', height: '200%' }, defs);
  el('feGaussianBlur', { stdDeviation: 4, result: 'b' }, glow);
  const mg = el('feMerge', {}, glow); el('feMergeNode', { in: 'b' }, mg); el('feMergeNode', { in: 'SourceGraphic' }, mg);
  el('rect', { width: 1000, height: 560, fill: 'url(#sky)' }, svg);
  for (let i = 0; i < 14; i++) el('rect', { x: i * 74, y: 250 - (30 + (i * 37) % 70), width: 58, height: 200, fill: '#0e2a43' }, svg);
  el('rect', { x: 0, y: 440, width: 1000, height: 120, fill: '#2b3036' }, svg);
  el('rect', { x: 0, y: 500, width: 1000, height: 6, fill: '#d9d4c4', opacity: 0.6 }, svg);
  // car (side)
  const car = el('g', { transform: 'translate(130,0)' }, svg);
  el('path', { d: 'M220,400 Q216,332 262,318 L384,300 L452,236 Q472,222 502,222 L640,222 Q666,222 690,240 L762,300 Q816,312 820,346 L820,400 Q820,413 808,413 L754,413 A64,64 0 0 0 626,413 L394,413 A64,64 0 0 0 266,413 L232,413 Q220,413 220,400 Z', fill: '#dfe7ee' }, car);
  el('path', { d: 'M402,302 L462,244 Q474,234 494,234 L560,234 L560,302 Z M574,234 L638,234 Q660,234 678,248 L738,302 L574,302 Z', fill: '#16324c' }, car);
  [330, 690].forEach(cx => {
    el('circle', { cx, cy: 376, r: 64, fill: '#16191c' }, car);
    el('circle', { cx, cy: 376, r: 38, fill: '#c9d0d6' }, car);
    el('circle', { cx, cy: 376, r: 12, fill: '#6c7680' }, car);
  });
  // water (≈ 16 cm on a 64 cm wheel ⇒ quarter of the diameter)
  const wy = 440 - 32;
  const water = el('g', {}, svg);
  el('rect', { x: 0, y: wy, width: 1000, height: 152, fill: '#3FD3EC', opacity: 0.32 }, water);
  const wave = el('path', { d: '', fill: 'none', stroke: '#9BE3F0', 'stroke-width': 3, opacity: 0.8 }, water);
  let ph = 0;
  const drawWave = () => {
    let d = `M0,${wy}`;
    for (let x = 0; x <= 1000; x += 20) d += ` L${x},${wy + Math.sin(x / 38 + ph) * 3}`;
    wave.setAttribute('d', d);
  };
  drawWave();
  if (!RM) gsap.ticker.add(() => { if (cur === 1) { ph += 0.06; drawWave(); } });
  // corner brackets + caption
  const br = el('g', { stroke: '#9BE3F0', 'stroke-width': 3, fill: 'none', opacity: 0.6 }, svg);
  ['M24,60 V24 H60', 'M940,24 H976 V60', 'M24,500 V536 H60', 'M976,500 V536 H940'].forEach(d => el('path', { d }, br));
  const cap = el('text', { x: 960, y: 52, fill: '#9BE3F0', 'font-size': 20, 'text-anchor': 'end', 'font-family': "WasmSans, 'thmanyah sans', 'Readex Pro', sans-serif" }, svg);
  cap.textContent = 'إطار كاميرا — مثال توضيحي';

  const ov = [];
  // 1 vehicle box
  const g1 = el('g', { opacity: 0, transform: 'translate(130,0)' }, svg);
  el('rect', { x: 205, y: 206, width: 632, height: 244, rx: 6, fill: 'none', stroke: '#3FD3EC', 'stroke-width': 4 }, g1);
  el('rect', { x: 697, y: 172, width: 140, height: 36, rx: 6, fill: '#3FD3EC' }, g1);
  const t1 = el('text', { x: 826, y: 198, fill: '#04223A', 'font-size': 22, 'font-weight': 600, 'text-anchor': 'end', 'font-family': "WasmSans, 'thmanyah sans', 'Readex Pro', sans-serif" }, g1); t1.textContent = 'مركبة';
  ov.push(g1);
  // 2 wheel box
  const g2 = el('g', { opacity: 0 }, svg);
  ['#3CC98B', '#F2D33B', '#F2A93B', '#EF5A5F'].forEach((c, i) => {
    const y = 440 - (i + 1) * 38;
    el('rect', { x: 150, y: y + 2, width: 22, height: 34, rx: 4, fill: c, opacity: i === 2 ? 1 : 0.35 }, g2);
    const t = el('text', { x: 138, y: y + 28, fill: c, 'font-size': 24, 'font-weight': 700, 'text-anchor': 'end', opacity: i === 2 ? 1 : 0.6, 'font-family': "WasmSans, 'thmanyah sans', 'Readex Pro', sans-serif" }, g2); t.textContent = 'L' + i;
  });
  ov.push(g2);
  // 3 level tag on the vehicle box
  const g3 = el('g', { opacity: 0, transform: 'translate(130,0)' }, svg);
  el('rect', { x: 205, y: 172, width: 190, height: 36, rx: 6, fill: '#F2A93B' }, g3);
  const t3 = el('text', { x: 385, y: 198, fill: '#3A2200', 'font-size': 21, 'font-weight': 700, 'text-anchor': 'end', 'font-family': "WasmSans, 'thmanyah sans', 'Readex Pro', sans-serif" }, g3); t3.textContent = 'المستوى L2';
  ov.push(g3);
  // 4 depth + advice
  const g4 = el('g', { opacity: 0 }, svg);
  el('rect', { x: 30, y: 80, width: 300, height: 196, rx: 18, fill: '#061A2E', opacity: 0.9, stroke: '#3FD3EC', 'stroke-opacity': 0.5 }, g4);
  const a1 = el('text', { x: 306, y: 118, fill: '#A9C3D4', 'font-size': 20, 'text-anchor': 'end', 'font-family': "WasmSans, 'thmanyah sans', 'IBM Plex Sans Arabic', sans-serif" }, g4); a1.textContent = 'عمق تقريبي';
  const a2 = el('text', { x: 306, y: 176, fill: '#EEF6FB', 'font-size': 52, 'font-weight': 600, 'text-anchor': 'end', 'font-family': "WasmSans, 'thmanyah sans', 'Readex Pro', sans-serif" }, g4); a2.textContent = '10–20 سم';
  const lines = [['سيارة صغيرة (10 سم): تجنّب', '#FF9A9D'], ['SUV (15 سم): انتبه', '#FFD27F'], ['شاحنة (20 سم): بحذر', '#FFD27F']];
  lines.forEach(([s, c], i) => { const t = el('text', { x: 306, y: 212 + i * 26, fill: c, 'font-size': 19, 'text-anchor': 'end', 'font-family': "WasmSans, 'thmanyah sans', 'IBM Plex Sans Arabic', sans-serif" }, g4); t.textContent = s; });
  ov.push(g4);
  return k => {
    ov.forEach((g, i) => gsap.to(g, { opacity: k >= i + 1 ? 1 : 0, duration: 0.6 }));
    $$('#s2 .legend div').forEach(d => d.classList.toggle('on', +d.dataset.l <= k));
  };
}

/* ---------- section 4: technology map ---------- */
function buildTech() {
  const map = $('#techmap');
  const cols = ['البيانات', 'التدريب', 'التصدير', 'التطبيق'];
  const B = { real: ['real', 'منفّذ'], wip: ['wip', 'قيد البناء'], sim: ['sim', 'محاكاة'], plan: ['plan', 'مخطّط'] };
  const nodes = [
    ['a', 0, 0, 'real', 'داتاسيت flood-1', '800 صورة، 8 فئات'],
    ['c', 1, 0, 'real', 'Ultralytics YOLO26m', 'كشف + مستوى الماء'],
    ['e', 2, 0, 'real', 'Core ML', 'best.mlpackage'],
    ['f', 3, 0, 'wip', 'تطبيق iOS', 'SwiftUI + Vision + MapKit'],
    ['b', 0, 1, 'real', 'Roboflow + Python', 'تجهيز البيانات'],
    ['d', 1, 1, 'real', 'Colab + Tesla T4', 'تدريب 1.2 ساعة'],
    ['g', 2, 1, 'sim', 'نموذج أولي للعرض', 'HTML + Leaflet، بيانات محاكاة'],
    ['h', 3, 1, 'plan', 'كاميرات حية', 'تحتاج تصريح'],
  ];
  const W = 1728, colW = 330, H = 172, rowY = [0, 280], gap = (W - colW * 4) / 3;
  const R = col => col * (colW + gap); // distance from the right edge
  cols.forEach((c, i) => { const d = document.createElement('div'); d.className = 'tcol'; d.textContent = c; d.style.right = R(i) + 'px'; d.style.top = '-44px'; map.appendChild(d); });
  nodes.forEach(([id, col, row, st, t, p]) => {
    const d = document.createElement('div'); d.className = 'tnode'; d.id = 'tn-' + id;
    d.style.right = R(col) + 'px'; d.style.top = rowY[row] + 'px'; d.style.height = H + 'px';
    d.innerHTML = `<span class="badge ${B[st][0]}">${B[st][1]}</span><h3>${t}</h3><p>${p}</p>`;
    map.appendChild(d);
  });
  const svg = $('#techsvg');
  const defs = el('defs', {}, svg);
  [['ah', '#3FD3EC'], ['ahd', '#6F8CA3']].forEach(([id, c]) => {
    const m = el('marker', { id, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, defs);
    el('path', { d: 'M0,0 L10,5 L0,10 z', fill: c }, m);
  });
  const leftX = col => W - R(col) - colW, rightX = col => W - R(col), cX = col => W - R(col) - colW / 2;
  const lines = [];
  // main pipeline (right to left)
  [[0, 1], [1, 2], [2, 3]].forEach(([c1, c2]) => lines.push([leftX(c1) - 4, H / 2, rightX(c2) + 6, H / 2, 0]));
  // supporting tools feed upwards
  lines.push([cX(0), rowY[1] - 4, cX(0), H + 6, 0]);
  lines.push([cX(1), rowY[1] - 4, cX(1), H + 6, 0]);
  lines.push([cX(3), rowY[1] - 4, cX(3), H + 6, 1]);
  const paths = lines.map(([x1, y1, x2, y2, dashed]) => {
    const p = el('line', { x1, y1, x2, y2, stroke: dashed ? '#6F8CA3' : '#3FD3EC', 'stroke-width': 3, 'marker-end': `url(#${dashed ? 'ahd' : 'ah'})` }, svg);
    if (dashed) p.setAttribute('stroke-dasharray', '8 8');
    p.dataset.dashed = dashed;
    return p;
  });
  return () => {
    gsap.fromTo('.tnode', { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.6, stagger: 0.08, ease: 'power2.out' });
    paths.forEach((p, i) => gsap.fromTo(p, { opacity: 0 }, { opacity: 1, duration: 0.6, delay: 0.5 + i * 0.12 }));
  };
}

/* ---------- section 6: bars ---------- */
const BARS = [['person_L2', 0.74], ['vehicle_L3', 0.72], ['vehicle_L2', 0.53], ['person_L3', 0.47], ['person_L1', 0.39], ['vehicle_L1', 0.29]];
$('#bars').innerHTML = BARS.map(([k, v]) => `<div class="bar"><div class="lb">${k}</div><div class="tr"><div class="fl" data-v="${v}"></div></div><div class="v">${v.toFixed(2)}</div></div>`).join('');

/* ---------- section 7: challenge ↔ future pairs ---------- */
const PAIRS = [
  ['المنظور وحجم المركبة', 'حجمها يتغير مع البعد عن الكاميرا', 'معايرة لكل كاميرا', 'وربط أدق بين المستوى والعمق بالسنتيمتر'],
  ['المطر والليل والزاوية', 'تخفي خط الماء أو تشوّهه', 'صور ليلية وممطرة أكثر', 'ومعرفة زاوية كل كاميرا'],
  ['قلّة البيانات', '800 صورة، وL0 ما انقاس (ما له أمثلة في الاختبار)', 'بيانات أكبر', 'خاصة الطرق الجافة والمستوى L0'],
  ['التحقق من العمق', 'ما قارنّاه بقياسات حقيقية بعد', 'تحقق ميداني', 'بمقاييس عمق في مواقع فعلية'],
  ['البيانات الحية', 'ما عندنا وصول لكاميرات المرور', 'كاميرات مصرّح بها', 'وإكمال Core ML داخل التطبيق'],
];
PAIRS.forEach(([c, cd, f, fd], i) => {
  $('#s7 .chal').insertAdjacentHTML('beforeend', `<div class="pi" data-p="${i}" tabindex="0" role="button"><div class="n">${AR(i + 1)}</div><div><b>${c}</b><span>${cd}</span></div></div>`);
  $('#s7 .fut').insertAdjacentHTML('beforeend', `<div class="pi" data-p="${i}" tabindex="0" role="button"><div class="n">${AR(i + 1)}</div><div><b>${f}</b><span>${fd}</span></div></div>`);
});
const hlPair = i => $$('#s7 .pi').forEach(p => p.classList.toggle('hl', +p.dataset.p === i));
$$('#s7 .pi').forEach(p => {
  p.addEventListener('click', () => hlPair(+p.dataset.p));
  p.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); hlPair(+p.dataset.p); } });
});

/* ---------- section 8: demo ---------- */
const DEST = {
  uni: { name: 'الجامعة', spot: 'نفق منخفض', route: 'المسار عبر نفق منخفض', d: [18, 22, 25, 24, 21, 17, 13, 10, 8, 6, 4, 3, 2], official: t => t <= 3,
    alt: 'البديل: عبر الطريق الشرقي (مثال)، ولم يُرصد عليه غمر.', pin: [110, 80], hot: [450, 330],
    main: [[790, 440], [450, 440], [450, 190], [140, 190], [140, 80], [110, 80]], altR: [[790, 440], [790, 190], [140, 190], [140, 80], [110, 80]] },
  work: { name: 'مقر العمل', spot: 'معبر وادٍ', route: 'المسار عبر معبر وادٍ', d: [9, 12, 14, 13, 11, 9, 7, 5, 4, 3, 2, 1, 1], official: () => false,
    alt: 'البديل: عبر الطريق الشمالي (مثال)، ولم يُرصد عليه غمر.', pin: [110, 330], hot: [300, 440],
    main: [[790, 440], [140, 440], [140, 330], [110, 330]], altR: [[790, 440], [790, 190], [140, 190], [140, 330], [110, 330]] },
  hosp: { name: 'المستشفى', spot: 'شارع رئيسي', route: 'المسار عبر شارع رئيسي مرتفع', d: [3, 5, 6, 6, 5, 4, 3, 2, 2, 1, 1, 0, 0], official: () => false,
    alt: '', pin: [760, 80], hot: [790, 300],
    main: [[790, 440], [790, 80], [760, 80]], altR: null },
};
const DS = { v: 'small', dest: 'uni', t: 0 };
const vIcon = { small: '<svg viewBox="0 0 62 32"><path d="M4 22 Q4 14 12 13 L20 12 L26 5 H42 L50 12 Q58 13 58 20 V24 H4Z" fill="#9BE3F0"/><circle cx="17" cy="25" r="5" fill="#061A2E" stroke="#3FD3EC" stroke-width="2.5"/><circle cx="47" cy="25" r="5" fill="#061A2E" stroke="#3FD3EC" stroke-width="2.5"/></svg>', suv: '<svg viewBox="0 0 62 32"><path d="M4 23 V12 Q4 9 8 9 L14 3 H46 L54 10 Q58 11 58 15 V23Z" fill="#9BE3F0"/><circle cx="16" cy="24" r="6" fill="#061A2E" stroke="#3FD3EC" stroke-width="2.5"/><circle cx="47" cy="24" r="6" fill="#061A2E" stroke="#3FD3EC" stroke-width="2.5"/></svg>', truck: '<svg viewBox="0 0 62 32"><rect x="2" y="2" width="38" height="20" rx="2" fill="#9BE3F0"/><path d="M40 8 H50 L58 15 V22 H40Z" fill="#3FD3EC"/><circle cx="13" cy="25" r="5" fill="#061A2E" stroke="#3FD3EC" stroke-width="2.5"/><circle cx="48" cy="25" r="5" fill="#061A2E" stroke="#3FD3EC" stroke-width="2.5"/></svg>' };
$('#vsel').innerHTML = Object.entries(VEH).map(([k, v]) => `<button class="ctl" data-v="${k}">${vIcon[k]}<span>${v.name}<small>حد المشروع: ${v.limit} سم</small></span></button>`).join('');
$('#dsel').innerHTML = Object.entries(DEST).map(([k, v]) => `<button class="ctl" data-d="${k}">${v.name}</button>`).join('');
$$('#vsel .ctl').forEach(b => b.onclick = () => { DS.v = b.dataset.v; updateDemo(); });
$$('#dsel .ctl').forEach(b => b.onclick = () => { DS.dest = b.dataset.d; updateDemo(); });
$('#tsel').oninput = e => { DS.t = +e.target.value; updateDemo(); };
const tLabel = i => { const m = i * 15; if (!m) return 'الآن'; const h = Math.floor(m / 60), r = m % 60; return 'بعد ' + [h ? (h === 1 ? 'ساعة' : 'ساعتين') : '', r ? r + ' دقيقة' : ''].filter(Boolean).join(' و'); };

const sv = $('#sideview');
const svDraw = { d: 0 };
function drawSide() {
  const v = VEH[DS.v], G = 500, k = ({ small: 230, suv: 260, truck: 340 })[DS.v] / v.roof, L = v.len, x0 = (760 - L) / 2 + 24;
  sv.innerHTML = '';
  const defs = el('defs', {}, sv);
  const lg = el('linearGradient', { id: 'wg', x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
  el('stop', { offset: 0, 'stop-color': '#3FD3EC', 'stop-opacity': 0.6 }, lg); el('stop', { offset: 1, 'stop-color': '#1C8BB3', 'stop-opacity': 0.45 }, lg);
  el('rect', { x: 0, y: G, width: 760, height: 40, fill: '#2b3036' }, sv);
  // ruler
  for (let cm = 0; cm <= 60; cm += 10) {
    const y = G - cm * k, major = cm % 20 === 0;
    el('line', { x1: 14, x2: major ? 32 : 24, y1: y, y2: y, stroke: '#6F8CA3', 'stroke-width': 2 }, sv);
    if (major) { const t = el('text', { x: 38, y: y + 6, fill: '#6F8CA3', 'font-size': 16, 'font-family': "WasmSans, 'thmanyah sans', 'Readex Pro', sans-serif" }, sv); t.textContent = cm; }
  }
  const fy = G - v.floor * k, sy = G - v.sill * k, ry = G - v.roof * k, wr = (v.wheel / 2) * k;
  const g = el('g', {}, sv);
  if (DS.v === 'truck') {
    el('rect', { x: x0, y: ry + 10, width: L * 0.68, height: fy - ry - 10, rx: 6, fill: '#c9d3dc' }, g);
    el('path', { d: `M${x0 + L * 0.7},${fy} V${ry + 40} Q${x0 + L * 0.7},${ry} ${x0 + L * 0.74},${ry} H${x0 + L * 0.9} L${x0 + L},${ry + (fy - ry) * 0.45} V${fy} Z`, fill: '#dfe7ee' }, g);
    el('path', { d: `M${x0 + L * 0.75},${ry + 16} H${x0 + L * 0.89} L${x0 + L * 0.97},${ry + (fy - ry) * 0.38} H${x0 + L * 0.75} Z`, fill: '#16324c' }, g);
  } else {
    const P = DS.v === 'suv'
      ? { body: [[0, 0], [0, .55], [.05, .62], [.22, .66], [.34, .97], [.9, .98], [.98, .9], [1, .6], [1, 0]], win: [[.25, .69], [.36, .91], [.88, .91], [.95, .69]] }
      : { body: [[0, 0], [0, .45], [.04, .6], [.3, .66], [.45, .97], [.7, .97], [.86, .68], [1, .64], [1, 0]], win: [[.33, .69], [.46, .92], [.68, .92], [.82, .69]] };
    const X = f => x0 + f * L, Y = (f, base) => (base ? fy : G - Math.max(v.floor, f * v.roof) * k);
    const pts = P.body.map(([fx, fh]) => `${X(fx)},${fh === 0 ? fy : Y(fh)}`).join(' L');
    el('path', { d: `M${pts} Z`, fill: '#dfe7ee', stroke: '#dfe7ee', 'stroke-width': 14, 'stroke-linejoin': 'round' }, g);
    el('path', { d: 'M' + P.win.map(([fx, fh]) => `${X(fx)},${Y(fh)}`).join(' L') + ' Z', fill: '#16324c', stroke: '#16324c', 'stroke-width': 6, 'stroke-linejoin': 'round' }, g);
    el('line', { x1: X(DS.v === 'suv' ? .6 : .575), x2: X(DS.v === 'suv' ? .6 : .575), y1: Y(.69), y2: Y(.93), stroke: '#dfe7ee', 'stroke-width': 8 }, g);
  }
  const wx = DS.v === 'truck' ? [x0 + L * 0.16, x0 + L * 0.5, x0 + L * 0.84] : [x0 + L * 0.19, x0 + L * 0.8];
  wx.forEach(cx => { el('circle', { cx, cy: G - wr, r: wr, fill: '#16191c' }, g); el('circle', { cx, cy: G - wr, r: wr * 0.6, fill: '#c9d0d6' }, g); });
  // markers
  [[fy, 'أرضية السيارة ≈ ' + v.floor + ' سم', '#F2D33B'], [sy, 'عتبة الباب ≈ ' + v.sill + ' سم', '#F2A93B']].forEach(([y, s, c]) => {
    el('line', { x1: 60, x2: 744, y1: y, y2: y, stroke: c, 'stroke-width': 2, 'stroke-dasharray': '8 6', opacity: 0.9 }, sv);
    const below = s.startsWith('أرضية');
    const t = el('text', { x: 744, y: below ? y + 24 : y - 9, fill: c, 'font-size': 18, 'text-anchor': 'end', 'font-family': "WasmSans, 'thmanyah sans', 'Readex Pro', sans-serif", stroke: '#061A2E', 'stroke-width': 5, 'paint-order': 'stroke' }, sv); t.textContent = s;
  });
  svDraw.k = k; svDraw.G = G;
  svDraw.water = el('rect', { x: 0, width: 760, fill: 'url(#wg)' }, sv);
  svDraw.wave = el('path', { fill: 'none', stroke: '#9BE3F0', 'stroke-width': 3 }, sv);
  svDraw.pill = el('g', {}, sv);
  el('rect', { x: 60, width: 250, height: 40, rx: 20, fill: '#3FD3EC' }, svDraw.pill);
  svDraw.pillT = el('text', { x: 185, 'text-anchor': 'middle', fill: '#04223A', 'font-size': 20, 'font-weight': 600, 'font-family': "WasmSans, 'thmanyah sans', 'Readex Pro', sans-serif" }, svDraw.pill);
  svDraw.note = el('text', { x: 380, y: 44, 'text-anchor': 'middle', 'font-size': 21, 'font-family': "WasmSans, 'thmanyah sans', 'Readex Pro', sans-serif" }, sv);
  renderWater();
}
let wph = 0;
function renderWater() {
  const { k, G } = svDraw, d = svDraw.d, y = G - d * k;
  svDraw.water.setAttribute('y', y); svDraw.water.setAttribute('height', Math.max(d * k, 0));
  let p = `M0,${y}`; for (let x = 0; x <= 760; x += 20) p += ` L${x},${y + (d > 0.5 ? Math.sin(x / 30 + wph) * 3 : 0)}`;
  svDraw.wave.setAttribute('d', p); svDraw.wave.style.opacity = d > 0.5 ? 1 : 0;
  const py = Math.min(y - 50, G - 50);
  svDraw.pill.setAttribute('transform', `translate(0,${py})`); svDraw.pill.querySelector('rect').setAttribute('y', 0);
  svDraw.pillT.setAttribute('y', 27); svDraw.pillT.textContent = 'L' + catOf(d) + ' — الماء ≈ ' + Math.round(d) + ' سم';
  const v = VEH[DS.v];
  const [txt, col] = d > v.sill ? ['الماء فوق عتبة الباب', '#FF9A9D'] : d > v.floor ? ['الماء فوق أرضية السيارة', '#FFD27F'] : d >= 4 ? ['الماء تحت أرضية السيارة', '#9BE3F0'] : ['لم يُرصد غمر', '#7FE5B4'];
  svDraw.note.textContent = txt; svDraw.note.setAttribute('fill', col);
}
if (!RM) gsap.ticker.add(() => { if (cur === 7 && svDraw.water) { wph += 0.07; renderWater(); } });


/* demo map: schematic, simulated locations */
const MAP = $('#map');
const T = (x, y, txt, o = {}) => { const t = el('text', Object.assign({ x, y, fill: '#EEF6FB', 'font-size': 22, 'text-anchor': 'middle', 'font-family': "WasmSans, 'thmanyah sans', 'Readex Pro', sans-serif", stroke: '#0A2036', 'stroke-width': 6, 'paint-order': 'stroke' }, o), MAP); t.textContent = txt; return t; };
const pts = a => a.map(p => p.join(',')).join(' ');
let flowOff = 0, flowLines = [];
function drawMap(dest, d, cat, adv) {
  MAP.innerHTML = '';
  // blocks
  for (let x = 20; x < 900; x += 110) for (let y = 20; y < 500; y += 95) el('rect', { x: x + 6, y: y + 6, width: 92, height: 78, rx: 10, fill: '#0E2944' }, MAP);
  // wadi
  el('path', { d: 'M230,500 C270,470 330,450 300,410 S330,330 400,320', fill: 'none', stroke: '#1C6E93', 'stroke-width': 16, 'stroke-linecap': 'round', opacity: 0.7 }, MAP);
  T(250, 488, 'وادٍ', { 'font-size': 18, fill: '#7FC8E0' });
  // roads
  [[[40, 440], [860, 440]], [[40, 190], [860, 190]], [[40, 80], [860, 80]], [[450, 30], [450, 480]], [[140, 30], [140, 480]], [[790, 30], [790, 480]]]
    .forEach(([p1, p2]) => el('line', { x1: p1[0], y1: p1[1], x2: p2[0], y2: p2[1], stroke: '#304A63', 'stroke-width': 14, 'stroke-linecap': 'round' }, MAP));
  // alternative route
  flowLines = [];
  if (adv.alt && dest.altR) {
    el('polyline', { points: pts(dest.altR), fill: 'none', stroke: '#3FD3EC', 'stroke-width': 7, 'stroke-dasharray': '4 12', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, MAP);
  }
  // main route coloured by the estimate at the flooded spot
  el('polyline', { points: pts(dest.main), fill: 'none', stroke: cat.color, 'stroke-width': 9, opacity: adv.alt ? 0.55 : 1, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, MAP);
  const fl = el('polyline', { points: pts(dest.main), fill: 'none', stroke: '#ffffff', 'stroke-width': 3, 'stroke-dasharray': '2 22', opacity: 0.8, 'stroke-linecap': 'round' }, MAP);
  flowLines.push(fl);
  // hotspot
  const [hx, hy] = dest.hot, lv = catOf(d);
  const pulse = el('circle', { cx: hx, cy: hy, r: 22, fill: cat.color, opacity: 0.25 }, MAP);
  el('circle', { cx: hx, cy: hy, r: 13, fill: cat.color, stroke: '#0A2036', 'stroke-width': 4 }, MAP);
  if (!RM) gsap.fromTo(pulse, { attr: { r: 14 }, opacity: 0.5 }, { attr: { r: 34 }, opacity: 0, duration: 1.6, repeat: -1, ease: 'power1.out' });
  const lx = hx > 600 ? hx - 30 : hx + 30, anchor = hx > 600 ? 'end' : 'start';
  el('rect', { x: anchor === 'end' ? lx - 230 : lx - 6, y: hy - 56, width: 236, height: 70, rx: 12, fill: '#061A2E', stroke: cat.color, 'stroke-width': 2, opacity: 0.95 }, MAP);
  T(anchor === 'end' ? lx - 112 : lx + 112, hy - 26, `${dest.spot}: L${lv}`, { 'font-size': 21, fill: cat.color, 'font-weight': 700 });
  T(anchor === 'end' ? lx - 112 : lx + 112, hy + 2, `عمق تقريبي ≈ ${d} سم`, { 'font-size': 19 });
  // official closure, shown apart from the estimate
  if (dest.official(DS.t)) {
    const ox = hx + (hx > 600 ? -60 : 60), oy = hy + 60;
    el('rect', { x: ox - 18, y: oy - 18, width: 36, height: 36, rx: 8, fill: '#EF5A5F' }, MAP);
    el('path', { d: `M${ox - 9},${oy - 9} L${ox + 9},${oy + 9} M${ox + 9},${oy - 9} L${ox - 9},${oy + 9}`, stroke: '#fff', 'stroke-width': 4 }, MAP);
    T(ox + (hx > 600 ? -30 : 30), oy + 8, 'إغلاق رسمي (محاكاة)', { 'font-size': 18, fill: '#FF9A9D', 'text-anchor': hx > 600 ? 'end' : 'start' });
  }
  // pins
  const pin = ([x, y], label, c) => {
    el('circle', { cx: x, cy: y, r: 15, fill: c, stroke: '#0A2036', 'stroke-width': 4 }, MAP);
    T(x, y - 26, label, { 'font-size': 22, 'font-weight': 700 });
  };
  pin([790, 440], 'موقعك', '#9BE3F0');
  pin(dest.pin, dest.name, '#ffffff');
  // legend
  el('rect', { x: 300, y: 12, width: 300, height: 40, rx: 10, fill: '#061A2E', opacity: 0.85 }, MAP);
  T(450, 39, 'خريطة توضيحية، مواقع افتراضية', { 'font-size': 18, fill: '#FFC46E', stroke: 'none' });
}
if (!RM) gsap.ticker.add(() => { if (cur === 7 && flowLines.length) { flowOff -= 0.8; flowLines.forEach(l => l.setAttribute('stroke-dashoffset', flowOff)); } });

function adviceFor(d, v, dest, t) {
  if (d < 4) return { s: 'مناسب للخروج', c: '#3CC98B', d: 'لم يُرصد غمر على المسار (تقدير تقريبي).', alt: false };
  if (d > 20) return { s: 'تجنّب المقطع', c: '#EF5A5F', d: `العمق التقريبي ≈ ${d} سم، والمقطع مصنّف «مغلق».`, alt: true };
  if (d <= v.limit) return { s: 'مقبول بحذر', c: '#F2D33B', d: `≈ ${d} سم، أقل من حد ${v.name} (${v.limit} سم). خفّف السرعة.`, alt: false };
  let wait = '';
  for (let i = t + 1; i < dest.d.length; i++) if (dest.d[i] <= v.limit) { wait = ` أو انتظر حتى ${tLabel(i).replace('بعد', 'بعد')} تقريبًا.`; break; }
  return { s: 'تجنّب المقطع', c: '#EF5A5F', d: `≈ ${d} سم، أعلى من حد ${v.name} (${v.limit} سم).${wait}`, alt: true };
}
function updateDemo(animate = true) {
  const v = VEH[DS.v], dest = DEST[DS.dest], t = DS.t;
  $$('#vsel .ctl').forEach(b => b.classList.toggle('sel', b.dataset.v === DS.v));
  $$('#dsel .ctl').forEach(b => b.classList.toggle('sel', b.dataset.d === DS.dest));
  $('#timeval').textContent = tLabel(t);
  const d = dest.d[t], f = dest.d[t + 4];
  $('#rname').textContent = `${tLabel(t)}: ${dest.route}`;
  const cn = CATS[catOf(d)], cf = CATS[catOf(f)];
  $('#nowS').textContent = cn.name; $('#nowDot').style.background = cn.color; $('#nowD').textContent = `عمق تقريبي ≈ ${d} سم (محاكاة)`;
  $('#futS').textContent = cf.name; $('#futDot').style.background = cf.color; $('#futD').textContent = `عمق تقريبي ≈ ${f} سم (توقع محاكى)`;
  const a = adviceFor(d, v, dest, t);
  $('#advS').textContent = a.s; $('#advS').style.color = a.c; $('#advice').style.borderColor = a.c; $('#advD').textContent = a.d;
  $('#altD').textContent = a.alt && dest.alt ? dest.alt : '';
  $('#offD').textContent = dest.official(t) ? 'مغلق رسميًا — إعلان افتراضي ضمن المحاكاة' : 'لا يوجد إغلاق رسمي معلن (محاكاة)';
  $('#offD').style.color = dest.official(t) ? '#FF9A9D' : '';
  if (sv.dataset.v !== DS.v) { sv.dataset.v = DS.v; drawSide(); }
  gsap.to(svDraw, { d, duration: animate ? 1.1 : 0, ease: 'power2.out', onUpdate: renderWater });
  DS.cur = { d, cat: cn, adv: a };
  drawMap(dest, d, cn, a);
}
updateDemo(false);

/* ---------- navigation ---------- */
const SECS = $$('.sec');
const NAMES = ['المشكلة', 'الحل', 'نموذج العمل التجاري', 'التقنيات المستخدمة', 'منهجية النظام', 'النتائج', 'التحديات والعمل المستقبلي', 'عرض تجريبي'];
$('#chips').innerHTML = NAMES.map((n, i) => `<button class="chip" data-i="${i}"><b>${AR(i + 1)}</b>${n}</button>`).join('');
$$('.chip').forEach(c => c.onclick = () => go(+c.dataset.i, 0));
let cur = -1, step = 0;
const steps = i => +SECS[i].dataset.steps || 1;

let road;
const explainStep = buildExplain();
const techEnter = buildTech();
const wl = $('#wlevel');
let wTouched = false;
const LV = [
  { r: 'أقل من 4 سم', c: CATS[0] }, { r: '4 – 10 سم', c: CATS[1] },
  { r: '10 – 20 سم', c: CATS[2] }, { r: 'أكثر من 20 سم', c: CATS[3] },
];
const SIM = (() => {
  const svg = $('#levelsim'), G = 500, S = 1.2, TX = -40, TY = G - 440 * S;
  const TH = [6 * S, 24 * S, 64 * S], MAXH = 150 * S; // px above ground where L1, L2, L3 start
  el('rect', { x: 0, y: G, width: 960, height: 90, fill: '#2b3036' }, svg);
  const car = el('g', { transform: `translate(${TX},${TY}) scale(${S})` }, svg);
  el('path', { d: 'M220,400 Q216,332 262,318 L384,300 L452,236 Q472,222 502,222 L640,222 Q666,222 690,240 L762,300 Q816,312 820,346 L820,400 Q820,413 808,413 L754,413 A64,64 0 0 0 626,413 L394,413 A64,64 0 0 0 266,413 L232,413 Q220,413 220,400 Z', fill: '#dfe7ee' }, car);
  el('path', { d: 'M402,302 L462,244 Q474,234 494,234 L560,234 L560,302 Z M574,234 L638,234 Q660,234 678,248 L738,302 L574,302 Z', fill: '#16324c' }, car);
  [330, 690].forEach(cx => { el('circle', { cx, cy: 376, r: 64, fill: '#16191c' }, car); el('circle', { cx, cy: 376, r: 38, fill: '#c9d0d6' }, car); });
  const lg = el('linearGradient', { id: 'simw', x1: 0, y1: 0, x2: 0, y2: 1 }, el('defs', {}, svg));
  el('stop', { offset: 0, 'stop-color': '#3FD3EC', 'stop-opacity': 0.62 }, lg); el('stop', { offset: 1, 'stop-color': '#1C8BB3', 'stop-opacity': 0.5 }, lg);
  const water = el('rect', { x: 0, width: 960, fill: 'url(#simw)' }, svg);
  const wave = el('path', { fill: 'none', stroke: '#9BE3F0', 'stroke-width': 3 }, svg);
  // level scale
  const cols = CATS.map(c => c.color), edges = [0, ...TH, MAXH];
  const segs = [];
  for (let i = 0; i < 4; i++) {
    const y = G - (i + 1) * 62;
    const r = el('rect', { x: 120, y: y + 3, width: 26, height: 56, rx: 6, fill: cols[i], opacity: 0.35 }, svg);
    const t = el('text', { x: 104, y: y + 42, fill: cols[i], 'font-size': 30, 'font-weight': 700, 'text-anchor': 'end', 'font-family': "WasmSans, 'thmanyah sans', 'Readex Pro', sans-serif", opacity: 0.5 }, svg);
    t.textContent = 'L' + i;
    if (i) el('line', { x1: 220, x2: 960, y1: G - edges[i], y2: G - edges[i], stroke: cols[i], 'stroke-width': 1.5, 'stroke-dasharray': '6 7', opacity: 0.45 }, svg);
    segs.push([r, t]);
  }
  // detection box
  const bx = TX + 205 * S, by = TY + 206 * S, bw = 632 * S, bh = 244 * S;
  const box = el('rect', { x: bx, y: by, width: bw, height: bh, rx: 8, fill: 'none', 'stroke-width': 4 }, svg);
  const tagR = el('rect', { x: bx + bw - 230, y: by - 40, width: 230, height: 38, rx: 7 }, svg);
  const tagT = el('text', { x: bx + bw - 12, y: by - 13, 'font-size': 23, 'font-weight': 700, 'text-anchor': 'end', fill: '#04223A', 'font-family': "WasmSans, 'thmanyah sans', 'Readex Pro', sans-serif" }, svg);
  const st = { p: 0 }; let ph = 0;
  function draw() {
    const h = (st.p / 100) * MAXH, y = G - h;
    const L = h < TH[0] ? 0 : h < TH[1] ? 1 : h < TH[2] ? 2 : 3;
    water.setAttribute('y', y); water.setAttribute('height', h + 90);
    let d = `M0,${y}`; for (let x = 0; x <= 960; x += 20) d += ` L${x},${y + (h > 2 ? Math.sin(x / 32 + ph) * 3 : 0)}`;
    wave.setAttribute('d', d); wave.style.opacity = h > 2 ? 1 : 0;
    segs.forEach(([r, t], i) => { r.setAttribute('opacity', i === L ? 1 : 0.3); t.setAttribute('opacity', i === L ? 1 : 0.45); });
    const c = cols[L];
    box.setAttribute('stroke', c); tagR.setAttribute('fill', c); tagT.textContent = 'vehicle_L' + L;
    $('#ckL').textContent = 'vehicle_L' + L; $('#ckL').style.color = c;
    $('#ckD').textContent = LV[L].r;
    $('#ckS').textContent = LV[L].c.name; $('#ckS').style.color = c;
    wl.value = Math.round(st.p);
    $$('#s5 .catrow').forEach(r => r.classList.toggle('on', step >= 3 && +r.dataset.c === L));
    const lo = [0, 4, 10, 20][L], hi = [4, 10, 20, 99][L];
    $$('#s5 .limits div').forEach(dv => {
      const lim = VEH[dv.dataset.v].limit, show = step >= 5;
      dv.classList.toggle('over', show && lo >= lim);
      dv.classList.toggle('maybe', show && lo < lim && hi > lim);
    });
  }
  if (!RM) gsap.ticker.add(() => { if (cur === 4) { ph += 0.06; draw(); } });
  return { st, draw };
})();
wl.oninput = () => { wTouched = true; gsap.killTweensOf(SIM.st); SIM.st.p = +wl.value; SIM.draw(); };

const HOOKS = {
  s1: {
    enter() { if (!road) road = new RoadScene($('#road')); if (RM) road.renderOnce(); else road.enter(); },
    leave() { road && road.stop(); },
    step(k) { road && !RM && road.stepTo(k); },
  },
  s2: { step: k => explainStep(k) },
  s3: { enter() { gsap.fromTo('#s3 .bmc', { opacity: 0, y: 26 }, { opacity: 1, y: 0, duration: 0.6, stagger: 0.07, ease: 'power2.out' }); } },
  s4: { enter() { techEnter(); } },
  s5: {
    enter() { wTouched = false; SIM.st.p = 0; SIM.draw(); },
    step(k) {
      $$('#flow .f').forEach(f => f.classList.toggle('on', +f.dataset.f <= k));
      if (k >= 2 && !wTouched && SIM.st.p < 1) gsap.to(SIM.st, { p: 32, duration: 2.6, ease: 'power1.inOut', onUpdate: SIM.draw });
      else SIM.draw();
    },
  },
  s6: {
    enter() { $$('#bars .fl').forEach((f, i) => gsap.fromTo(f, { width: '0%' }, { width: f.dataset.v * 100 + '%', duration: 1, delay: 0.2 + i * 0.08, ease: 'power2.out' })); },
  },
  s7: { enter() { hlPair(0); } },
  s8: {
    enter() { updateDemo(false); },
    step(k) { gsap.to('#closing', { autoAlpha: k >= 1 ? 1 : 0, duration: 0.8 }); },
  },
};

function renderChrome() {
  $$('.chip').forEach((c, i) => { c.classList.toggle('cur', i === cur); c.classList.toggle('done', i < cur); c.setAttribute('aria-current', i === cur ? 'step' : 'false'); });
  $('#count').textContent = `${AR(cur + 1)} / ${AR(8)} — ${NAMES[cur]}`;
  $('#dots').innerHTML = Array.from({ length: steps(cur) }, (_, i) => `<i class="${i === step ? 'on' : ''}"></i>`).join('');
  $('#prev').disabled = cur === 0 && step === 0; $('#prev').style.opacity = $('#prev').disabled ? 0.4 : 1;
  const last = cur === 7 && step === steps(7) - 1;
  $('#next').disabled = last; $('#next').style.opacity = last ? 0.4 : 1;
}
function setStep(k) {
  step = k;
  const sec = SECS[cur];
  $$('[data-s]', sec).forEach(e => e.classList.toggle('on', step >= +e.dataset.s));
  HOOKS[sec.id]?.step?.(k);
  renderChrome();
}
function go(i, st = 0) {
  if (i < 0 || i > 7) return;
  if (i === cur) { setStep(st); return; }
  const old = SECS[cur];
  if (old) {
    HOOKS[old.id]?.leave?.();
    gsap.to(old, { autoAlpha: 0, duration: 0.45, ease: 'power1.out' });
  }
  cur = i;
  const sec = SECS[i];
  gsap.fromTo(sec, { autoAlpha: 0, y: 14 }, { autoAlpha: 1, y: 0, duration: 0.7, ease: 'power2.out', delay: old ? 0.15 : 0 });
  sec.classList.add('active');
  HOOKS[sec.id]?.enter?.();
  setStep(Math.min(st, steps(i) - 1));
  history.replaceState(null, '', '#' + (i + 1));
}
const next = () => (step < steps(cur) - 1 ? setStep(step + 1) : go(cur + 1, 0));
const prev = () => (step > 0 ? setStep(step - 1) : go(cur - 1, steps(cur - 1) - 1));
$('#next').onclick = next; $('#prev').onclick = prev;
window.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  if (['ArrowLeft', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); next(); }
  else if (['ArrowRight', 'PageUp'].includes(e.key)) { e.preventDefault(); prev(); }
  else if (e.key === 'Home') go(0, 0);
  else if (e.key === 'End') go(7, 0);
  else if (/^[1-8]$/.test(e.key)) go(+e.key - 1, 0);
  else if (e.key === 'f' || e.key === 'F') toggleFs();
  else if (e.key === 'm' || e.key === 'M') toggleMute();
});
function toggleFs() { try { const r = !document.fullscreenElement ? document.documentElement.requestFullscreen?.() : document.exitFullscreen?.(); r && r.catch && r.catch(() => {}); } catch (e) {} }
$('#fs').onclick = toggleFs;

/* ---------- optional rain sound (generated, off by default) ---------- */
let actx, gain, soundOn = false;
const ICON_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9l4 6M21 9l-4 6"/></svg>';
const ICON_ON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 8.5a5 5 0 010 7M19 6a8.5 8.5 0 010 12"/></svg>';
function toggleMute() {
  if (!actx) {
    actx = new (window.AudioContext || window.webkitAudioContext)();
    const len = actx.sampleRate * 3, buf = actx.createBuffer(1, len, actx.sampleRate), ch = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.04 * w) / 1.04; ch[i] = w * 0.5 + last * 3; if (Math.random() < 0.0009) ch[i] += (Math.random() - 0.5) * 2.5; }
    const src = actx.createBufferSource(); src.buffer = buf; src.loop = true;
    const f = actx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2600;
    gain = actx.createGain(); gain.gain.value = 0;
    src.connect(f).connect(gain).connect(actx.destination); src.start();
  }
  soundOn = !soundOn;
  actx.resume();
  gain.gain.setTargetAtTime(soundOn ? 0.09 : 0, actx.currentTime, 0.4);
  $('#mute').innerHTML = soundOn ? ICON_ON : ICON_OFF;
  $('#mute').setAttribute('aria-label', soundOn ? 'كتم صوت المطر' : 'تشغيل صوت المطر');
}
$('#mute').innerHTML = ICON_OFF;
$('#mute').onclick = toggleMute;

/* ---------- boot ---------- */
fit();
const start = parseInt(location.hash.slice(1), 10);
go(start >= 1 && start <= 8 ? start - 1 : 0, 0);
window.__wasm = { go, next, prev, SIM, DS, updateDemo };
