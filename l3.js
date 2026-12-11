
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { TessellateModifier } from 'three/addons/modifiers/TessellateModifier.js';
import { LINES } from './l3-lines.js';

const MODE = document.body.dataset.mode || 'three';   // 'three' = home, 'sheet' = join page
const SHEET = MODE === 'sheet';
const stage = document.getElementById('l3-stage');
const links = [...document.querySelectorAll('#l3-links a, #l3-join')];
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.9;
const WARP = document.body.classList.contains('warp');
renderer.setClearColor(WARP ? 0xff5a1f : 0x0b0b0b, 1);            // opaque, so the halo's glow adds onto the dark cleanly
stage.prepend(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
camera.position.set(0, 0, 9);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;   // until the photo-studio light loads
// A photographed studio (Poly Haven, CC0): real softboxes and room light in the reflections
new RGBELoader().load('./vendor/hdr/studio.hdr', hdr => {
  scene.environment = pmrem.fromEquirectangular(hdr).texture; hdr.dispose();
});
scene.environmentRotation = new THREE.Euler(0, 0.6, 0);
const key = new THREE.DirectionalLight(0xffffff, 0.5); key.position.set(3, 4, 5); scene.add(key);
const rim = new THREE.DirectionalLight(0xffffff, 0.35); rim.position.set(-4, 2, -3); scene.add(rim);

// Groups: pivot = tilt/lift (the spinning top), bounce = grab/pull reactions, spinner = spin
const pivot = new THREE.Group(); scene.add(pivot);
const bounce = new THREE.Group(); pivot.add(bounce);
const spinner = new THREE.Group(); bounce.add(spinner);

// ---- crinkled tin foil: a tiling normal map of flat facets and creases (two scales of crumple) ----
function foilMaps(size = 1024) {
  const nx = new Float32Array(size * size), ny = new Float32Array(size * size), ro = new Float32Array(size * size).fill(0.5);
  function layer(grid, tilt, crease, gloss = 0) {
    const cell = size / grid, seeds = [];
    for (let gy = 0; gy < grid; gy++) for (let gx = 0; gx < grid; gx++) {
      const a = Math.random() * Math.PI * 2, r = tilt * (0.3 + Math.random() * 0.7);
      seeds.push({ x: (gx + Math.random()) * cell, y: (gy + Math.random()) * cell, tx: Math.cos(a) * r, ty: Math.sin(a) * r, g: Math.random() });
    }
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const gx = Math.floor(x / cell), gy = Math.floor(y / cell);
      let d1 = 1e9, d2 = 1e9, best = null, second = null;
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        const cx = (gx + ox + grid) % grid, cy = (gy + oy + grid) % grid, s = seeds[cy * grid + cx];
        const sx = s.x + (gx + ox - cx) * cell, sy = s.y + (gy + oy - cy) * cell;     // wrap so it tiles
        const d = (x - sx) ** 2 + (y - sy) ** 2;
        if (d < d1) { d2 = d1; second = best; d1 = d; best = s; } else if (d < d2) { d2 = d; second = s; }
      }
      const edge = Math.sqrt(d2) - Math.sqrt(d1);                 // distance to the fold between facets
      const k = Math.exp(-edge / (cell * 0.05)) * crease;           // sharp crease where facets meet
      const i = y * size + x;
      nx[i] += best.tx + (second.tx - best.tx) * k * 0.5 + (Math.random() - 0.5) * 0.02;
      ny[i] += best.ty + (second.ty - best.ty) * k * 0.5 + (Math.random() - 0.5) * 0.02;
      if (gloss) ro[i] += (best.g - 0.5) * gloss + k * 0.25;      // each facet its own sheen, creases duller
    }
  }
  layer(60, 0.035, 0.5, 0.25);   // fine grain only: the folds are real geometry now
  layer(150, 0.02, 0.3);
  // a handful of serrated knife cuts: jagged, uneven, each one different
  { const hc = document.createElement('canvas'); hc.width = hc.height = size; const hg = hc.getContext('2d');
    hg.fillStyle = '#000'; hg.fillRect(0, 0, size, size); hg.lineCap = 'round'; hg.lineJoin = 'miter';
    for (let k = 0; k < 11; k++) {
      let x = Math.random() * size, y = Math.random() * size, ang = Math.random() * Math.PI * 2;
      const len = 60 + Math.random() * 300, steps = Math.max(6, (len / 7) | 0), w = 0.8 + Math.random() * 1.8;
      const pts = [[x, y]];
      for (let j = 1; j <= steps; j++) {
        ang += (Math.random() - 0.5) * 0.12;
        x += Math.cos(ang) * len / steps; y += Math.sin(ang) * len / steps;
        const tooth = (j % 2 ? 1 : -1) * (1 + Math.random() * 2.5);                 // the serration
        pts.push([x + Math.cos(ang + 1.57) * tooth, y + Math.sin(ang + 1.57) * tooth]);
      }
      for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
        hg.beginPath(); pts.forEach(([px, py], j) => j ? hg.lineTo(px + ox, py + oy) : hg.moveTo(px + ox, py + oy));
        hg.lineWidth = w; hg.strokeStyle = `rgba(255,255,255,${0.55 + Math.random() * 0.4})`; hg.stroke();
      }
    }
    const H = hg.getImageData(0, 0, size, size).data, h = (x, y) => H[(((y + size) % size) * size + ((x + size) % size)) * 4] / 255;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = y * size + x, d = h(x, y);
      if (!d && !h(x + 1, y) && !h(x - 1, y) && !h(x, y + 1) && !h(x, y - 1)) continue;
      nx[i] += (h(x + 1, y) - h(x - 1, y)) * 0.9; ny[i] -= (h(x, y + 1) - h(x, y - 1)) * 0.9;   // groove walls catch light
      ro[i] += d * 0.5;                                                                         // the cut is duller
    } }
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), img = g.createImageData(size, size), d = img.data;
  for (let i = 0; i < size * size; i++) {
    let x = nx[i], y = ny[i], z = 1; const l = Math.hypot(x, y, z); x /= l; y /= l; z /= l;
    d[i*4] = (x * 0.5 + 0.5) * 255; d[i*4+1] = (y * 0.5 + 0.5) * 255; d[i*4+2] = (z * 0.5 + 0.5) * 255; d[i*4+3] = 255;
  }
  g.putImageData(img, 0, 0);
  const c2 = document.createElement('canvas'); c2.width = c2.height = size;
  const g2 = c2.getContext('2d'), img2 = g2.createImageData(size, size), d2 = img2.data;
  for (let i = 0; i < size * size; i++) {
    const v = Math.max(0, Math.min(255, (0.35 + ro[i] * 0.9 + (Math.random() - 0.5) * 0.08) * 255));
    d2[i*4] = d2[i*4+1] = d2[i*4+2] = v; d2[i*4+3] = 255;
  }
  g2.putImageData(img2, 0, 0);
  const tex = cv => { const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(0.45, 0.45); t.anisotropy = 8; return t; };
  return { normal: tex(c), rough: tex(c2) };
}
const foil = foilMaps();
const mat = new THREE.MeshPhysicalMaterial({
  color: 0xd8d5ce, metalness: 1, roughness: 0.22, roughnessMap: foil.rough,
  normalMap: foil.normal, normalScale: new THREE.Vector2(0.35, 0.35),
  side: THREE.DoubleSide
});

// The 3: traced from the band's reference (three bars, straight spine, rounded outer corners).
function make3Shape() {
  const L = 138, R = 597, T = 128, B = 478, SPINE = 445;
  const bars = [[128, 215], [262, 345], [393, 478]];
  const rOut = 58, rEnd = 12;
  const s = 2.4 / (B - T), cx = (L + R) / 2, cy = (T + B) / 2;
  const X = x => (x - cx) * s, Y = y => -(y - cy) * s;
  const sh = new THREE.Shape();
  const mv = (x, y) => sh.moveTo(X(x), Y(y)), ln = (x, y) => sh.lineTo(X(x), Y(y));
  const cr = (qx, qy, x, y) => sh.quadraticCurveTo(X(qx), Y(qy), X(x), Y(y));
  mv(L + rEnd, T);
  ln(R - rOut, T); cr(R, T, R, T + rOut);
  ln(R, B - rOut); cr(R, B, R - rOut, B);
  ln(L + rEnd, B); cr(L, B, L, B - rEnd);
  ln(L, bars[2][0] + rEnd); cr(L, bars[2][0], L + rEnd, bars[2][0]);
  ln(SPINE, bars[2][0]); ln(SPINE, bars[1][1]);
  ln(L + rEnd, bars[1][1]); cr(L, bars[1][1], L, bars[1][1] - rEnd);
  ln(L, bars[1][0] + rEnd); cr(L, bars[1][0], L + rEnd, bars[1][0]);
  ln(SPINE, bars[1][0]); ln(SPINE, bars[0][1]);
  ln(L + rEnd, bars[0][1]); cr(L, bars[0][1], L, bars[0][1] - rEnd);
  ln(L, T + rEnd); cr(L, T, L + rEnd, T);
  return sh;
}
// The join page's sheet: a hand-torn rectangle of the same foil
function makeSheetShape(w = 2.7, h = 3.15, r = 0.12) {
  const sh = new THREE.Shape(), x = -w / 2, y = -h / 2;
  sh.moveTo(x + r, y); sh.lineTo(x + w - r, y); sh.quadraticCurveTo(x + w, y, x + w, y + r);
  sh.lineTo(x + w, y + h - r); sh.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  sh.lineTo(x + r, y + h); sh.quadraticCurveTo(x, y + h, x, y + h - r);
  sh.lineTo(x, y + r); sh.quadraticCurveTo(x, y, x + r, y);
  return sh;
}
// Ratty, scissor-cut edge: walk the outline and nudge it in and out with noise
function hash1(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x) { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash1(i) * (1 - u) + hash1(i + 1) * u; }
function rattyShape(shape, n = 900) {
  const pts = shape.getSpacedPoints(n); pts.pop();
  let arc = 0; const out = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], a = pts[(i - 1 + pts.length) % pts.length], b = pts[(i + 1) % pts.length];
    if (i) arc += p.distanceTo(pts[i - 1]);
    let tx = b.x - a.x, ty = b.y - a.y; const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
    const off = (vnoise(arc * 7) - 0.5) * 0.02 + (vnoise(arc * 19 + 17) - 0.5) * 0.006;   // gentle: the 3D crush does the rest
    out.push(new THREE.Vector2(p.x + ty * off, p.y - tx * off));
  }
  return new THREE.Shape(out);
}
// Chunky: a thick block, foil all over, ratty cut edge
let geo = new THREE.ExtrudeGeometry(rattyShape(SHEET ? makeSheetShape() : make3Shape()), { depth: SHEET ? 0.16 : 0.7, steps: SHEET ? 4 : 14, bevelEnabled: false });
geo.center();
// Crush the walls in 3D (not just along the outline), so the cut edge doesn't run back as straight lines
function vnoise3(x, y, z) {
  const h = (i, j, k) => { const s = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s); };
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf), L = THREE.MathUtils.lerp;
  return L(L(L(h(xi,yi,zi), h(xi+1,yi,zi), u), L(h(xi,yi+1,zi), h(xi+1,yi+1,zi), u), v),
           L(L(h(xi,yi,zi+1), h(xi+1,yi,zi+1), u), L(h(xi,yi+1,zi+1), h(xi+1,yi+1,zi+1), u), v), w) - 0.5;
}
{ const P = geo.attributes.position;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    const dx = vnoise3(x * 7.3 + y * 5.6, y * 7.3 - x * 5.6, z * 9 + x * 3.1) * 0.045 + vnoise3(x * 23 + 4 + z * 9, y * 23 - z * 11, z * 23 + y * 7) * 0.012;
    const dy = vnoise3(x * 6.1 - y * 6.6 + 31, y * 6.1 + x * 6.6, z * 9 + 7 - y * 2.7) * 0.045 + vnoise3(x * 23 - z * 8, y * 23 + 9 + z * 13, z * 23 - x * 5) * 0.012;
    P.setXY(i, x + dx, y + dy);
  } }
geo = new TessellateModifier(0.032, 12).modify(geo);           // fine mesh so the faces can actually crumple
{ const P = geo.attributes.position;
  // each layer turned to its own odd angle, so the creases never line up into a grid
  const R = [0.61, 1.37, 2.29].map(a => [Math.cos(a), Math.sin(a)]);
  const ridge = (x, y, z, k) => { const [c, s] = R[k]; const u = c * x - s * y, v = s * x + c * y;
    return Math.abs(vnoise3(u + 0.31 * z, v - 0.27 * z, z + 0.19 * u)); };
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), zl = z * 2.5;
    const dz = (ridge(x * 2.6, y * 2.6, zl, 0) - 0.25) * 0.07
             + (ridge(x * 6.1 + 3, y * 6.1, zl, 1) - 0.25) * 0.032
             + (ridge(x * 13 + 7, y * 13, zl, 2) - 0.25) * 0.012;
    P.setZ(i, z + dz);
  } }
geo.deleteAttribute('normal');
geo = toCreasedNormals(geo, 0.42);                               // folds stay sharp, facets stay flat-ish
// Wrap the foil evenly onto every side (box projection per triangle) so nothing gets smeared into stripes
{ const P = geo.attributes.position.array, uv = new Float32Array(P.length / 3 * 2);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < P.length; i += 9) {
    a.fromArray(P, i); b.fromArray(P, i + 3); c.fromArray(P, i + 6);
    n.subVectors(b, a).cross(c.clone().sub(a)); const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    for (let k = 0; k < 3; k++) {
      const x = P[i + k*3], y = P[i + k*3 + 1], z = P[i + k*3 + 2], j = (i / 3 + k) * 2;
      if (az >= ax && az >= ay) { uv[j] = x; uv[j+1] = y; }
      else if (ax >= ay) { uv[j] = z + 5.3; uv[j+1] = y; }
      else { uv[j] = x; uv[j+1] = z + 7.9; }
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); }
if (SHEET) { mat.roughness = 0.42; mat.color.set(0xe4e1da); scene.environmentRotation.set(0.42, 0.6, 0); }   // satin; the room turned so it faces the light flat-on

// ---- pressed into the tablet: the page's words are stamped into the metal (a height + ink map read by the foil shader) ----
const DW = 2.7, DH = 3.15, CW = 1024, CH = Math.round(1024 * DH / DW);
const decalCanvas = document.createElement('canvas'); decalCanvas.width = CW; decalCanvas.height = CH;
const decalTex = new THREE.CanvasTexture(decalCanvas); decalTex.anisotropy = 8;
if (SHEET) mat.onBeforeCompile = sh => {
  sh.uniforms.tDecal = { value: decalTex }; sh.uniforms.uPress = { value: 1.15 };
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec2 vDecalUv; varying float vDecalZ;')
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      vDecalUv = vec2((position.x + ${DW / 2}) / ${DW}, (position.y + ${DH / 2}) / ${DH}); vDecalZ = position.z;`);
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', `#include <common>
      varying vec2 vDecalUv; varying float vDecalZ; uniform sampler2D tDecal; uniform float uPress;
      vec3 pressNormal(vec3 p, vec3 n, float fd) {
        vec2 sx = dFdx(vDecalUv), sy = dFdy(vDecalUv);
        float h = texture2D(tDecal, vDecalUv).r;
        vec2 d = uPress * vec2(texture2D(tDecal, vDecalUv + sx).r - h, texture2D(tDecal, vDecalUv + sy).r - h);
        vec3 X = normalize(dFdx(p)), Y = normalize(dFdy(p)), R1 = cross(Y, n), R2 = cross(n, X);
        float det = dot(X, R1) * fd;
        return normalize(abs(det) * n - sign(det) * (d.x * R1 + d.y * R2));
      }`)
    .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 dcl = vDecalZ > 0.0 ? texture2D(tDecal, vDecalUv).rgb : vec3(1.0, 0.0, 0.0);
      float ink = dcl.g, calm = dcl.b;
      diffuseColor.rgb *= 1.0 - ink * 0.9;`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.85, ink);')
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = normalize(mix(normal, nonPerturbedNormal, calm * 0.7));\n if (vDecalZ > 0.0) normal = pressNormal(-vViewPosition, normal, faceDirection);')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3(0.11, 0.105, 0.1) * calm * (1.0 - ink);');
};
const mesh = new THREE.Mesh(geo, mat);
spinner.add(mesh);

// ---- halo: JOIN TH3 3LIJAHV3RS3 written round the 3; it comes in when it spins fast, like the light halo did ----
const H_IN = 2.15, H_OUT = 2.75;
function ringText(text, size = 1024) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d');
  const R = size / 2 * ((H_IN + H_OUT) / 2) / (H_OUT * 1.08), fs = size * 0.046;
  g.translate(size / 2, size / 2); g.font = `800 ${fs}px "Helvetica Neue", Helvetica, Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  const chars = [...text], w = chars.map(ch => g.measureText(ch).width + fs * 0.32), total = w.reduce((a, b) => a + b, 0);
  const sc = (2 * Math.PI * R) / total;                                  // spread the repeats to close the circle exactly
  const draw = (col, blur) => { g.save(); g.filter = blur ? `blur(${blur}px)` : 'none'; g.fillStyle = col; let a = -Math.PI / 2;
    chars.forEach((ch, k) => { const da = w[k] * sc / R; g.save(); g.rotate(a + da / 2); g.translate(0, -R); g.fillText(ch, 0, 0); g.restore(); a += da; }); g.restore(); };
  draw('rgba(255,244,228,.55)', 7); draw('#f4f2ee', 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const haloMat = new THREE.MeshBasicMaterial({ map: ringText('JOIN TH3 3LIJAHV3RS3 \u00b7 '.repeat(3)), transparent: true, depthWrite: false, opacity: 0 });
haloMat.uniforms = { uAmt: { value: 0 }, uSpin: { value: 0 } };          // kept so the loop below can stay as it was
const halo = new THREE.Mesh(new THREE.PlaneGeometry(H_OUT * 2.16, H_OUT * 2.16), haloMat);
halo.visible = false;
scene.add(halo);                                 // faces you: an O drawn round the 3, never through it

// ---- JOIN TH3 3LIJAHV3RS3: a little foil plate floating under the 3; the real link sits invisibly on top of it ----
let plate = null;
const joinA = document.getElementById('l3-join');
if (joinA && !SHEET) {
  const PW = 3.2, PH = 0.66, r = 0.12;
  const sh = new THREE.Shape(), x0 = -PW / 2, y0 = -PH / 2;
  sh.moveTo(x0 + r, y0); sh.lineTo(-x0 - r, y0); sh.quadraticCurveTo(-x0, y0, -x0, y0 + r); sh.lineTo(-x0, -y0 - r);
  sh.quadraticCurveTo(-x0, -y0, -x0 - r, -y0); sh.lineTo(x0 + r, -y0); sh.quadraticCurveTo(x0, -y0, x0, -y0 - r);
  sh.lineTo(x0, y0 + r); sh.quadraticCurveTo(x0, y0, x0 + r, y0);
  let pg = new THREE.ExtrudeGeometry(sh, { depth: 0.07, steps: 1, bevelEnabled: false, curveSegments: 6 }); pg.center();
  pg = new TessellateModifier(0.05, 10).modify(pg);
  { const P = pg.attributes.position;                        // crumpled like the 3, just gentler
    for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
      P.setZ(i, z + Math.abs(vnoise3(x * 3.1, y * 3.1, 0.4)) * 0.05 + Math.abs(vnoise3(x * 8 + 5, y * 8, 1.3)) * 0.018); } }
  pg.deleteAttribute('normal'); pg = toCreasedNormals(pg, 0.5);
  // the words pressed into it: a height map (dark = pushed in) and an ink map
  const CW2 = 1024, CH2 = Math.round(CW2 * PH / PW), cb = document.createElement('canvas'), ci = document.createElement('canvas');
  cb.width = ci.width = CW2; cb.height = ci.height = CH2;
  const b = cb.getContext('2d'), k = ci.getContext('2d');
  const word = 'JOIN TH3 3LIJAHV3RS3'; let fs = CH2 * 0.34;
  let font = `800 ${fs}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
  { const m = cb.getContext('2d'); m.font = `800 ${fs}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
    const tw = m.measureText(word).width + fs * 0.14 * (word.length - 1); fs *= Math.min(1, CW2 * 0.86 / tw); }
  const write = (g, col, blur) => { g.save(); g.filter = blur ? `blur(${blur}px)` : 'none'; g.font = `800 ${fs}px "Helvetica Neue", Helvetica, Arial, sans-serif`; g.fillStyle = col;
    g.textAlign = 'center'; g.textBaseline = 'middle'; if ('letterSpacing' in g) g.letterSpacing = `${fs * 0.14}px`;
    g.fillText(word, CW2 / 2 + fs * 0.07, CH2 / 2 + fs * 0.04); g.restore(); };
  b.fillStyle = '#bbb'; b.fillRect(0, 0, CW2, CH2);
  b.strokeStyle = '#999'; b.lineWidth = 6; b.filter = 'blur(3px)'; b.strokeRect(22, 22, CW2 - 44, CH2 - 44); b.filter = 'none';   // a stamped rim
  write(b, '#333', 3.5);
  k.fillStyle = '#fff'; k.fillRect(0, 0, CW2, CH2); write(k, '#0a0a0a', 0.4);
  const tx = (c, cs) => { const t = new THREE.CanvasTexture(c); if (cs) t.colorSpace = THREE.SRGBColorSpace;
    t.repeat.set(1 / PW, 1 / PH); t.offset.set(0.5, 0.5); t.anisotropy = 8; return t; };
  const inkT = tx(ci, true);
  const pm = new THREE.MeshPhysicalMaterial({ color: 0xece8e0, metalness: 1, roughness: 0.34, map: inkT, bumpMap: tx(cb), bumpScale: 2.2,
    roughnessMap: foil.rough, emissive: 0xfff0e0, emissiveMap: inkT, emissiveIntensity: 0.2 });   // glow only off the metal, never the letters
  plate = new THREE.Mesh(pg, pm); scene.add(plate);
  plate.userData = { y: 0, s: 1, hover: 0, press: 0, pv: 0 };
  joinA.addEventListener('pointerenter', () => plate.userData.hover = 1);
  joinA.addEventListener('pointerleave', () => plate.userData.hover = 0);
  joinA.addEventListener('pointerdown', () => plate.userData.pv -= 6);
}
function placePlate() {                                     // in the 3's own space, so it shrinks and moves with it
  if (!plate) return;
  const h = stage.clientHeight, half = camera.position.z * Math.tan(THREE.MathUtils.degToRad(16)), kpx = 2 * half / h;
  const nav = document.getElementById('l3-links').getBoundingClientRect(), st = stage.getBoundingClientRect();
  const linksTop = (h / 2 - (nav.top - st.top)) * kpx;      // world y of the top of the links
  const haloBottom = 0.62 - H_OUT, threeBottom = 0.62 - 1.35;   // world y under the halo / under the 3 itself
  // under the halo when there's room; on short screens tuck it up under the 3 instead
  const top = THREE.MathUtils.lerp(threeBottom, haloBottom, THREE.MathUtils.smoothstep(haloBottom - linksTop, 0.6, 1.4));
  const gap = top - linksTop;
  const s = Math.max(0.3, Math.min(1.15, gap * 0.6 / 0.66)); // as big as the gap allows, scaling with the 3
  plate.userData.s = s; plate.userData.y = (top + linksTop) / 2;
  const pw = 3.2 * s / kpx, ph = 0.66 * s / kpx;           // the invisible link sits exactly over it
  joinA.style.width = pw + 'px'; joinA.style.height = ph + 'px';
  joinA.style.top = (h / 2 - plate.userData.y / kpx - ph / 2) + 'px';
  if (hint) {                                               // the dare sits just above the halo, shrinking with the 3
    const hb = h / 2 - (0.62 + H_OUT + 0.15) / kpx;          // px from top to the halo's top edge
    hint.style.setProperty('--hs', Math.max(0.7, Math.min(1.15, (H_OUT * 0.5) / kpx / 120)).toFixed(3));
    hint.style.top = Math.max(14, hb - hint.offsetHeight) + 'px'; }
}
// ---- the dare: tells you the 3 can be played with, and eggs you on as it gets faster ----
const hint = document.getElementById('l3-hint'), hintWord = hint && hint.querySelector('b');
let hintIdle = 0, hintSay = '';

// ---- physics ----
const IDLE = SHEET ? 0 : 0.6, FRICTION = 0.6, MAX = 26;
const SCROLL_GAIN = 0.0055, DRAG_GAIN = 0.7;
let omega = IDLE, angle = 0, lift = 0, liftVel = 0, wobble = 0, precess = 0;
let rock = 0, rockVel = 0, tilt = 0, tiltVel = 0, squash = 0, squashVel = 0;
const pull = new THREE.Vector2(), pullVel = new THREE.Vector2(), pullTarget = new THREE.Vector2();
let haloAmt = 0;

function kick(amount) {
  omega = THREE.MathUtils.clamp(omega + amount, -MAX, MAX);
  liftVel += Math.min(Math.abs(amount), 8) * 0.06;
}
addEventListener('wheel', e => { if (SHEET) return; e.preventDefault(); kick(-(e.deltaY + e.deltaX) * SCROLL_GAIN); }, { passive: false });

// Grab and pull: the 3 is dragged toward your hand, leans into the pull, stretches,
// and springs back with a wobble when you let go. A quick tap brakes it.
const gl = renderer.domElement;
let dragging = false, downX = 0, downY = 0, lastX = 0, lastY = 0, lastT = 0, moved = 0;
// grab from anywh3r3 on th3 stag3 (th3 form sits ov3r th3 tabl3t), but l3t typing, ticking, links and polaroids b3
stage.addEventListener('pointerdown', e => {
  if (e.target.closest('input, button, a, label, .l3-pol, #l3-links')) return;
  dragging = true; moved = 0; downX = lastX = e.clientX; downY = lastY = e.clientY; lastT = performance.now();
  gl.setPointerCapture(e.pointerId); gl.classList.add('grabbing');
  squashVel -= 2.5;                                             // it gives a little under your hand
});
addEventListener('pointermove', e => {
  if (!dragging) return;
  const now = performance.now(), dt = Math.max(16, now - lastT);
  const dx = e.clientX - lastX, dy = e.clientY - lastY;
  const vx = dx / dt, vy = dy / dt;                             // px per ms
  moved += Math.abs(dx) + Math.abs(dy);
  kick(vx * DRAG_GAIN);                                         // sideways flicks spin it
  rockVel += -vx * 2.2;                                         // leans into the pull
  tiltVel += vy * 1.6;                                          // pitches with up/down drags
  squashVel += Math.min(Math.hypot(vx, vy), 3) * 0.5;           // stretches when yanked fast
  const unit = 2.4 / stage.clientHeight * 1.6;                  // screen px -> scene units (roughly)
  pullTarget.set(THREE.MathUtils.clamp((e.clientX - downX) * unit * 0.35, -0.9, 0.9),
                 THREE.MathUtils.clamp(-(e.clientY - downY) * unit * 0.35, -0.7, 0.7));
  lastX = e.clientX; lastY = e.clientY; lastT = now;
});
function release() {
  if (!dragging) return;
  if (moved < 8 && !SHEET) {                                              // a tap = a hand on the top: brake
    const sp = Math.abs(omega);
    omega = Math.sign(omega || 1) * Math.max(IDLE, sp * 0.3);
    rockVel += (Math.random() < .5 ? -1 : 1) * (4 + Math.min(sp, 20) * 0.3);
    squashVel -= 3;
  }
  pullTarget.set(0, 0);
  dragging = false; gl.classList.remove('grabbing');
}
addEventListener('pointerup', release); addEventListener('pointercancel', release);
addEventListener('keydown', e => { if (['ArrowDown','ArrowRight',' '].includes(e.key)) kick(3); if (['ArrowUp','ArrowLeft'].includes(e.key)) kick(-3); });

// ---- halation: render, pull the brightest highlights, blur them wide, add back warm ----
const rtOpts = { type: THREE.HalfFloatType };
const rtScene = new THREE.WebGLRenderTarget(1, 1, { ...rtOpts, samples: 4 });
const rtA = new THREE.WebGLRenderTarget(1, 1, rtOpts), rtB = new THREE.WebGLRenderTarget(1, 1, rtOpts);
const postScene = new THREE.Scene(), postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); postScene.add(quad);
const V = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const brightMat = new THREE.ShaderMaterial({ vertexShader: V, toneMapped: false,
  uniforms: { tDiffuse: { value: null }, uThresh: { value: 3.0 } },
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uThresh; varying vec2 vUv;
    void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb; float l = max(c.r, max(c.g, c.b));
      gl_FragColor = vec4(c * smoothstep(uThresh, uThresh + 3.0, l), 1.0); }` });
const blurMat = new THREE.ShaderMaterial({ vertexShader: V, toneMapped: false,
  uniforms: { tDiffuse: { value: null }, uDir: { value: new THREE.Vector2() } },
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uDir; varying vec2 vUv;
    void main(){ vec3 s = texture2D(tDiffuse, vUv).rgb * 0.2270;
      s += (texture2D(tDiffuse, vUv + uDir * 1.385).rgb + texture2D(tDiffuse, vUv - uDir * 1.385).rgb) * 0.3162;
      s += (texture2D(tDiffuse, vUv + uDir * 3.231).rgb + texture2D(tDiffuse, vUv - uDir * 3.231).rgb) * 0.0703;
      gl_FragColor = vec4(s, 1.0); }` });
const finalMat = new THREE.ShaderMaterial({ vertexShader: V,
  uniforms: { tScene: { value: rtScene.texture }, tGlow: { value: rtA.texture }, uAmt: { value: 0.07 } },
  fragmentShader: `uniform sampler2D tScene; uniform sampler2D tGlow; uniform float uAmt; varying vec2 vUv;
    void main(){ vec3 glow = texture2D(tGlow, vUv).rgb; float gl = max(glow.r, max(glow.g, glow.b));
      vec3 c = texture2D(tScene, vUv).rgb + vec3(1.0, 0.62, 0.45) * gl * uAmt + glow * 0.025;
      gl_FragColor = vec4(c, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` });
function pass(mat, target) { quad.material = mat; renderer.setRenderTarget(target); renderer.render(postScene, postCam); }
function renderPost() {
  renderer.setRenderTarget(rtScene); renderer.render(scene, camera);
  brightMat.uniforms.tDiffuse.value = rtScene.texture; pass(brightMat, rtA);
  for (const r of [1, 2, 4]) {
    blurMat.uniforms.tDiffuse.value = rtA.texture; blurMat.uniforms.uDir.value.set(r / rtA.width, 0); pass(blurMat, rtB);
    blurMat.uniforms.tDiffuse.value = rtB.texture; blurMat.uniforms.uDir.value.set(0, r / rtA.height); pass(blurMat, rtA);
  }
  pass(finalMat, null);
}

function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h;
  const a = w / h, tanH = Math.tan(THREE.MathUtils.degToRad(16));
  camera.position.z = SHEET
    ? Math.max(9.2, 2.7 / 0.84 / a / (2 * tanH))                          // sheet: ~84% of a phone's width
    : Math.max(9 * 1.45, 5.9 / 0.92 / a / (2 * tanH));                    // 3 + its halo always fit across
  camera.updateProjectionMatrix();
  const pr = renderer.getPixelRatio();
  rtScene.setSize(w * pr, h * pr);
  rtA.setSize(Math.ceil(w * pr / 4), Math.ceil(h * pr / 4)); rtB.setSize(Math.ceil(w * pr / 4), Math.ceil(h * pr / 4));
}
addEventListener('resize', () => { resize(); placePlate(); }); resize(); placePlate();

// film grain: one noise tile, jumped about every frame
const grainEl = document.getElementById('l3-grain');
{ const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), im = g.createImageData(256, 256);
  for (let i = 0; i < im.data.length; i += 4) { const v = Math.random() * 255; im.data[i] = im.data[i+1] = im.data[i+2] = v; im.data[i+3] = 255; }
  g.putImageData(im, 0, 0); grainEl.style.backgroundImage = `url(${c.toDataURL()})`; }

const form = document.getElementById('l3-form');
const layout = () => { const W = form.offsetWidth, H = form.offsetHeight, uw = Math.min(2.2, 2.8 * W / H); return { W, H, uw, uh: H * uw / W, cy: 0.02 }; };
function drawStamp() {
  if (!form) return;
  const { W, uw, uh, cy } = layout(), k = uw / W;
  const keep = form.style.transform; form.style.transform = 'none';
  const F = form.getBoundingClientRect();
  const X = fx => ((-uw / 2 + fx * k) + DW / 2) / DW * CW, Y = fy => (DH / 2 - (cy + uh / 2 - fy * k)) / DH * CH, S = CW / DW * k;
  const h = document.createElement('canvas'), n = document.createElement('canvas'); h.width = n.width = CW; h.height = n.height = CH;
  const H2 = h.getContext('2d'), N2 = n.getContext('2d');
  H2.fillStyle = '#fff'; H2.fillRect(0, 0, CW, CH);
  const both = f => { f(H2, '#000', 1); f(N2, '#fff', 1); };
  const visible = el => el && el.getClientRects().length > 0;
  // words
  const tw = document.createTreeWalker(form, NodeFilter.SHOW_TEXT), r = document.createRange();
  for (let node; (node = tw.nextNode());) {
    const el = node.parentElement; if (!visible(el) || el.closest('.l3-hp')) continue;
    const cs = getComputedStyle(el), up = cs.textTransform === 'uppercase', fade = el.closest('button:disabled') ? 0.8 : 1;
    const font = `${cs.fontWeight} ${parseFloat(cs.fontSize) * S}px ${cs.fontFamily}`;
    for (let i = 0; i < node.length; i++) {
      const ch = node.data[i]; if (!ch.trim()) continue;
      r.setStart(node, i); r.setEnd(node, i + 1); const b = r.getBoundingClientRect(); if (!b.width) continue;
      const x = X(b.left - F.left), y = Y(b.top - F.top + b.height / 2), c = up ? ch.toUpperCase() : ch;
      for (const [g, col] of [[H2, '#000'], [N2, `rgba(255,255,255,${fade})`]]) { g.font = font; g.textBaseline = 'middle'; g.fillStyle = col; g.fillText(c, x, y); }
    }
    if (el.tagName === 'A') { const b = el.getBoundingClientRect();
      both((g, col) => { g.fillStyle = col; g.fillRect(X(b.left - F.left), Y(b.bottom - F.top - 1), (b.width) * S, 1.6 * S); }); }
  }
  // the live bits: a pressed line, a pressed box, a pressed pill
  form.querySelectorAll('input[type=email]').forEach(el => { if (!visible(el)) return; const b = el.getBoundingClientRect();
    both((g, col) => { g.fillStyle = col; g.fillRect(X(b.left - F.left), Y(b.bottom - F.top - 2), b.width * S, 2 * S); });
    if (!el.value) { const cs = getComputedStyle(el);
      for (const [g, col] of [[H2, 'rgba(0,0,0,.5)'], [N2, 'rgba(255,255,255,.75)']]) { g.font = `${cs.fontWeight} ${parseFloat(cs.fontSize) * S}px ${cs.fontFamily}`;
        g.textBaseline = 'middle'; g.fillStyle = col; g.fillText(el.placeholder, X(b.left - F.left + 2), Y(b.top - F.top + b.height / 2)); } } });
  form.querySelectorAll('input[type=checkbox]').forEach(el => { if (!visible(el)) return; const b = el.getBoundingClientRect();
    both((g, col) => { g.strokeStyle = col; g.lineWidth = 1.8 * S; g.strokeRect(X(b.left - F.left), Y(b.top - F.top), b.width * S, b.height * S);
      if (el.checked) { g.beginPath(); g.moveTo(X(b.left - F.left + 3), Y(b.top - F.top + b.height * .55)); g.lineTo(X(b.left - F.left + b.width * .42), Y(b.bottom - F.top - 3));
        g.lineTo(X(b.right - F.left - 2), Y(b.top - F.top + 2)); g.lineWidth = 2.6 * S; g.stroke(); } }); });
  form.querySelectorAll('button').forEach(el => { if (!visible(el)) return; const b = el.getBoundingClientRect();
    both((g, col) => { g.strokeStyle = col; g.lineWidth = 2 * S; g.beginPath();
      g.roundRect(X(b.left - F.left), Y(b.top - F.top), b.width * S, b.height * S, b.height * S / 2); g.stroke(); }); });
  form.style.transform = keep;
  // soften the height so every stroke gets a bevelled wall, then pack: R = height, G = ink
  const soft = document.createElement('canvas'); soft.width = CW; soft.height = CH; const sg = soft.getContext('2d');
  sg.filter = 'blur(2.4px)'; sg.drawImage(h, 0, 0);
  const hd = sg.getImageData(0, 0, CW, CH).data, nd = N2.getImageData(0, 0, CW, CH).data, out = decalCanvas.getContext('2d'), od = out.createImageData(CW, CH);
  // B = where the words sit, spread wide: the foil is pressed smoother there so the crumple never fights the type
  const calm = document.createElement('canvas'); calm.width = CW; calm.height = CH; const cg = calm.getContext('2d');
  cg.filter = 'blur(14px)'; cg.drawImage(n, 0, 0); cg.drawImage(n, 0, 0); cg.drawImage(n, 0, 0);
  const cd = cg.getImageData(0, 0, CW, CH).data;
  for (let i = 0; i < od.data.length; i += 4) { od.data[i] = hd[i]; od.data[i + 1] = nd[i + 3]; od.data[i + 2] = Math.min(255, cd[i + 3] * 2.6); od.data[i + 3] = 255; }
  out.putImageData(od, 0, 0); decalTex.needsUpdate = true;
}
if (form) { const redo = () => requestAnimationFrame(drawStamp);
  ['input', 'change'].forEach(e => form.addEventListener(e, redo));
  new MutationObserver(redo).observe(form, { attributes: true, subtree: true, childList: true, characterData: true, attributeFilter: ['class', 'disabled'] });
  document.fonts.ready.then(redo); addEventListener('resize', redo); redo(); }
// ---- th3 3lijahv3rs3: onc3 you'r3 in, th3 room go3s orang3 and 3v3ry lin3 w3 3v3r said spirals into on3 point b3hind th3 tablet ----
let vortex = null;
if (form) {
  const S = 1024, vc = document.createElement('canvas'); vc.width = vc.height = S; const vg = vc.getContext('2d');
  const vt = new THREE.CanvasTexture(vc); vt.colorSpace = THREE.SRGBColorSpace;
  const vm = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: vt, toneMapped: false, transparent: true, opacity: 0, depthWrite: false }));
  vm.position.z = -4; vm.visible = false; scene.add(vm);
  const R = S * 0.72, bits = [];
  const fresh = (r = R * (0.75 + Math.random() * 0.25)) => ({ line: LINES[(Math.random() * LINES.length) | 0], a: Math.random() * Math.PI * 2, r });
  for (let i = 0; i < 46; i++) bits.push(fresh(20 + Math.random() * R));
  vortex = { mesh: vm, on: false, fade: 0, draw(dt) {
    vg.fillStyle = '#ff5a1f'; vg.fillRect(0, 0, S, S);
    vg.textAlign = 'center'; vg.textBaseline = 'middle';
    for (const b of bits) {
      b.r -= (b.r * 0.22 + 14) * dt;                                     // falling in, faster as it gets close
      b.a += (0.5 + 70 / (b.r + 40)) * dt;                                // and whipping round
      if (b.r < 8) Object.assign(b, fresh());
      const fs = 5 + b.r * 0.05;
      vg.save(); vg.translate(S / 2 + Math.cos(b.a) * b.r, S / 2 + Math.sin(b.a) * b.r); vg.rotate(b.a + Math.PI / 2);
      vg.globalAlpha = Math.min(1, b.r / 90) * Math.min(1, (R * 1.05 - b.r) / 80) * (1 - 0.45 * Math.max(0, Math.sin(b.a)) * Math.min(1, b.r / R) ** 2);   // quiet3r ov3r th3 links
      vg.font = `800 ${fs}px "Helvetica Neue", Helvetica, Arial, sans-serif`; vg.fillStyle = '#240a00'; vg.fillText(b.line, 0, 0); vg.restore();
    }
    const g = vg.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, 150);  // th3 point it all go3s into
    g.addColorStop(0, 'rgba(20,5,0,.95)'); g.addColorStop(0.35, 'rgba(60,14,0,.45)'); g.addColorStop(1, 'rgba(255,90,31,0)');
    vg.fillStyle = g; vg.fillRect(0, 0, S, S);
    vt.needsUpdate = true; } };
  new MutationObserver(() => { if (form.classList.contains('done') && !vortex.on) {
    vortex.on = true; vm.visible = true; document.body.classList.add('warp', 'in'); renderer.setClearColor(0xff5a1f, 1); } })
    .observe(form, { attributes: true, attributeFilter: ['class'] });
}
const P = new THREE.Vector3();
function printOnSheet() {
  if (!form) return;
  const { W, H, uw, uh, cy } = layout(), zf = 0.11;
  scene.updateMatrixWorld();
  const sw = stage.clientWidth, shh = stage.clientHeight;
  const q = [[-uw/2, cy + uh/2], [uw/2, cy + uh/2], [-uw/2, cy - uh/2], [uw/2, cy - uh/2]].map(([x, y]) => {
    P.set(x, y, zf).applyMatrix4(mesh.matrixWorld).project(camera);
    return [(P.x + 1) / 2 * sw, (1 - P.y) / 2 * shh]; });
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x3, dx2 = x2 - x3, dy1 = y1 - y3, dy2 = y2 - y3, sx = x0 - x1 + x3 - x2, sy = y0 - y1 + y3 - y2;
  const det = dx1 * dy2 - dx2 * dy1, g = (sx * dy2 - dx2 * sy) / det, h = (dx1 * sy - sx * dy1) / det;
  const a = x1 - x0 + g * x1, b = x2 - x0 + h * x2, d = y1 - y0 + g * y1, e = y2 - y0 + h * y2;
  form.style.transform = `matrix3d(${a / W},${d / W},0,${g / W},${b / H},${e / H},0,${h / H},0,0,1,0,${x0},${y0},0,1)`;
  form.style.visibility = 'visible';
}
// spin it hard enough for long enough and you fall into the 3lijahv3rs3
let warpT = 0, warping = false;
const flash = document.getElementById('l3-flash'), joinLink = document.getElementById('l3-join');
const JOIN_OPEN = joinLink && !joinLink.hidden;   // the spin-in only works once sign-ups are live

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;

  if (SHEET) { omega += (-Math.sin(angle) * 9 - omega * 2.2) * dt; }
  else { const target = Math.sign(omega || 1) * IDLE; omega += (target - omega) * (1 - Math.exp(-FRICTION * dt)); }
  angle += omega * dt;
  spinner.rotation.y = angle;
  const speed = Math.abs(omega);

  // halo fades in as it gets going, keeps turning with it
  const haloTarget = THREE.MathUtils.smoothstep(speed, 5, 16);
  haloAmt += (haloTarget - haloAmt) * (1 - Math.exp(-(haloTarget > haloAmt ? 4 : 2) * dt));
  halo.visible = haloAmt > 0.005;
  haloMat.uniforms.uAmt.value = haloAmt * 0.9;
  haloMat.uniforms.uSpin.value = angle;
  haloMat.opacity = Math.min(1, haloAmt * 1.1);
  halo.rotation.z = -angle * 0.12;                                  // the words turn with the spin, slow enough to read
  halo.scale.setScalar(0.94 + haloAmt * 0.06 + Math.sin(t * 3) * 0.008 * haloAmt);
  halo.position.set(pivot.position.x + pull.x, pivot.position.y + pull.y, -0.2);

  // weight: speed lifts it and makes it lean/precess like a top
  const extra = SHEET ? 0 : Math.min(speed - IDLE, 16) / 16;
  wobble += (extra * 0.18 - wobble) * (1 - Math.exp(-3 * dt));
  precess += dt * (1.5 + speed * 0.15);
  const driftZ = Math.sin(t * 0.23) * 0.05 + Math.sin(t * 0.41 + 1.3) * 0.03;
  const driftX = Math.sin(t * 0.19 + 2.1) * 0.06 + Math.sin(t * 0.37) * 0.025;
  pivot.rotation.z = Math.sin(precess) * wobble + driftZ * (SHEET ? 0.25 : 1);
  pivot.rotation.x = Math.cos(precess) * wobble * 0.6 + driftX * (SHEET ? 0.25 : 1);
  pivot.position.x = Math.sin(t * 0.17) * 0.07 + Math.sin(t * 0.29 + 0.7) * 0.04;
  liftVel += (-lift * 14 - liftVel * 4.2) * dt; lift += liftVel * dt;
  pivot.position.y = (SHEET ? 0.12 : 0.62) + Math.sin(t * 0.53) * 0.07 + Math.sin(t * 0.31 + 1.7) * 0.04 + lift;

  // grab/pull springs: follow the hand while held, bounce home when released
  const pk = dragging ? 60 : 90, pc = dragging ? 12 : 7;
  pullVel.x += ((pullTarget.x - pull.x) * pk - pullVel.x * pc) * dt;
  pullVel.y += ((pullTarget.y - pull.y) * pk - pullVel.y * pc) * dt;
  pull.addScaledVector(pullVel, dt);
  rockVel += (-rock * 160 - rockVel * 5) * dt; rock += rockVel * dt;
  tiltVel += (-tilt * 140 - tiltVel * 5) * dt; tilt += tiltVel * dt;
  squashVel += (-squash * 220 - squashVel * 9) * dt; squash += squashVel * dt;
  bounce.position.set(pull.x, pull.y, 0);
  bounce.rotation.z = THREE.MathUtils.clamp(rock * 0.25 - pull.x * 0.25, -0.7, 0.7);
  bounce.rotation.x = THREE.MathUtils.clamp(tilt * 0.2 - pull.y * 0.3, -0.7, 0.7);
  bounce.scale.set(1 - squash * 0.05, 1 + squash * 0.08, 1 - squash * 0.05);

  if (plate) { const u = plate.userData;                    // floats on its own breath; leans as the 3 spins; dips when pressed
    u.pv += (-u.press * 90 - u.pv * 9) * dt; u.press += u.pv * dt;
    plate.position.set(Math.sin(t * 0.21 + 1) * 0.03 * u.s, u.y + (Math.sin(t * 0.7) * 0.035 + Math.sin(t * 0.43 + 2) * 0.02) * u.s, u.press * 0.08);
    plate.rotation.x = Math.sin(t * 0.37) * 0.09 + u.press * 0.05 + u.hover * 0.12 * Math.sin(t * 2.1);
    plate.rotation.y = Math.sin(t * 0.29 + 1.1) * 0.16 + THREE.MathUtils.clamp(omega * 0.012, -0.35, 0.35);
    plate.rotation.z = Math.sin(t * 0.33 + 0.4) * 0.02;
    plate.scale.setScalar(u.s * (1 + u.hover * 0.04));
    plate.material.emissiveIntensity = 0.2 + haloAmt * 0.22 + u.hover * 0.06; }
  // links: sheen follows the 3's turn, glow follows the halo
  const sheen = 50 + 55 * Math.sin(angle);
  links.forEach((a, k) => { a.style.setProperty('--p', (sheen + k * 18).toFixed(1)); a.style.setProperty('--g', (haloAmt * 0.7).toFixed(3)); });

  if (hint) {
    const say = warpT > 0.25 ? 'H3R3 IT COM3S' : speed > 14 ? "DON'T STOP" : speed > 4.5 ? 'FAST3R' : 'SPIN M3';
    if (say !== hintSay) { hintSay = say; hintWord.textContent = say; hint.classList.toggle('going', say !== 'SPIN M3'); }
    hint.style.setProperty('--p', (sheen + 30).toFixed(1));
    hint.style.setProperty('--sp', Math.min(1, speed / 19).toFixed(3));
  }
  if (!SHEET && flash && JOIN_OPEN && !warping) {
    warpT = speed > 19 ? warpT + dt : Math.max(0, warpT - dt * 2);
    if (warpT > 1.1) { warping = true; flash.style.opacity = 1; setTimeout(() => location.href = 'join.html?in', 750); }
  }
  if (vortex && vortex.on) {                                         // fill th3 vi3w, b3hind 3v3rything
    vortex.fade = Math.min(1, vortex.fade + dt * 0.8); vortex.mesh.material.opacity = vortex.fade;
    pivot.scale.setScalar(1 - vortex.fade * 0.2);                     // th3 tablet st3ps back so you s3 th3 hol3
    const vh = 2 * (camera.position.z + 4) * Math.tan(THREE.MathUtils.degToRad(16)), side = Math.max(vh, vh * camera.aspect) * 1.15;
    vortex.mesh.scale.set(side, side, 1); vortex.draw(Math.min(dt, 0.05)); }
  printOnSheet();
  grainEl.style.backgroundPosition = `${(Math.random() * 256) | 0}px ${(Math.random() * 256) | 0}px`;
  renderPost();
});
