/* scalD: the opening flight. A live 3D night scene drawn in the browser, so it stays sharp at any size.
   Moonlit cumulus built from thousands of soft puffs; under them a city whose windows each have a real
   room behind them (ceiling lights, walls, furniture, depth that shifts as you move), glass that reflects
   the sky, podiums, setbacks, rooftop plant, streets, avenues, highways, a river and moving traffic.
   The camera drops out of the clouds onto downtown and flies through one lit office window: a desk,
   a lamp, a glowing screen. createFlight(canvas, {small}) returns { render(t, now), inside(now), resize() }. */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export function createFlight(canvas, opts) {
  opts = opts || {};
  var small = !!opts.small;
  var DPR = Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2);
  var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(DPR);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;

  var scene = new THREE.Scene();
  var camera = new THREE.PerspectiveCamera(48, 1, 0.5, 16000);
  var rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: small ? 2 : 4 });
  var composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  var bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.55, 0.45, 0.8);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  var FOG = new THREE.Color('#121a2c'), MIST = new THREE.Color('#2a3145');
  var FOG_D = 0.00036;
  var U = { time: { value: 0 }, fogColor: { value: FOG.clone() }, fogDensity: { value: FOG_D }, whiteout: { value: 0 }, hole: { value: 0 } };
  var rnd = (function (s) { return function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; })(20261211);
  var gauss = function () { return (rnd() + rnd() + rnd() - 1.5) / 0.5; };
  var TAIL = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}';
  /* fog, warmed near the ground by the city's own light */
  var FOGFN = [
    'uniform vec3 fogColor; uniform float fogDensity; uniform float whiteout;',
    'vec3 fogit(vec3 c, vec3 w){',
    '  float d = length(w - cameraPosition); float f = 1.0 - exp(-fogDensity * fogDensity * d * d);',
    '  vec3 fc = mix(fogColor, vec3(0.05, 0.03, 0.016), 0.65 * exp(-max(w.y, 0.0) / 220.0) * (1.0 - whiteout));',
    '  return mix(c, fc, f);',
    '}'
  ].join('\n');
  var MOON = new THREE.Vector3(-0.36, 0.15, -0.92).normalize();

  /* ---------- the city plan, shared by the buildings and the ground shader ---------- */
  var B = 80;
  var lw = function (k) { return ((k % 4) + 4) % 4 === 0 ? 26 : 14; };
  var riverX = function (z) { return 1150 + 320 * Math.sin(z / 850); };
  var HW = [[-3400, 1400, 2800, -3600], [-3800, -900, 3900, 300]];
  var segD = function (x, z, s) { var ax = s[0], az = s[1], bx = s[2] - ax, bz = s[3] - az, px = x - ax, pz = z - az; var h = Math.max(0, Math.min(1, (px * bx + pz * bz) / (bx * bx + bz * bz))); var dx = px - bx * h, dz = pz - bz * h; return Math.sqrt(dx * dx + dz * dz); };
  var bigPark = function (x, z) { return x > -1500 && x < -850 && z > 300 && z < 1500; };
  var smallPark = function (i, j) { return ((((i * 7 + j * 13) % 31) + 31) % 31) === 0; };
  var GROUND_PLAN = [
    'float lw(float k){ return mod(k, 4.0) < 0.5 ? 26.0 : 14.0; }',
    'float riverX(float z){ return 1150.0 + 320.0 * sin(z / 850.0); }',
    'vec2 seg(vec2 p, vec4 s){ vec2 a = s.xy, ba = s.zw - s.xy, pa = p - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); vec2 n = normalize(vec2(-ba.y, ba.x)); return vec2(length(pa - ba * h), dot(pa, n)); }'
  ].join('\n');

  /* ---------- sky ---------- */
  var sky = new THREE.Mesh(new THREE.SphereGeometry(14000, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { moon: { value: MOON }, fogColor: U.fogColor, whiteout: U.whiteout },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: [
      'uniform vec3 moon; uniform vec3 fogColor; uniform float whiteout; varying vec3 vD;',
      'void main(){',
      '  float y = vD.y;',
      '  vec3 top = vec3(0.0015,0.003,0.010), mid = vec3(0.006,0.012,0.032);',
      '  vec3 c = mix(mid, top, smoothstep(0.03, 0.6, y));',
      '  c = mix(fogColor, c, smoothstep(-0.01, 0.16, y));',
      '  c += vec3(0.05,0.022,0.008) * exp(-abs(y - 0.01) * 22.0);',
      '  float m = dot(vD, moon);',
      '  c += vec3(0.95,0.97,1.0) * smoothstep(0.99962, 0.99978, m) * 2.4;',
      '  c += vec3(0.10,0.12,0.18) * pow(max(m, 0.0), 300.0) * 0.5 + vec3(0.03,0.04,0.07) * pow(max(m, 0.0), 16.0) * 0.4;',
      '  c = mix(c, fogColor, whiteout);',
      '  gl_FragColor = vec4(c, 1.0);'
    ].join('\n') + TAIL
  }));
  sky.renderOrder = -10; scene.add(sky);

  var stars = (function () {
    var n = 3200, pos = new Float32Array(n * 3), tw = new Float32Array(n);
    for (var i = 0; i < n; i++) {
      var u = rnd() * Math.PI * 2, v = 0.03 + Math.pow(rnd(), 0.8) * 0.97, r = 13000, c = Math.sqrt(1 - v * v);
      pos[i * 3] = Math.cos(u) * c * r; pos[i * 3 + 1] = v * r; pos[i * 3 + 2] = Math.sin(u) * c * r; tw[i] = rnd() * 100;
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('tw', new THREE.BufferAttribute(tw, 1));
    var pts = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { time: U.time, whiteout: U.whiteout, dpr: { value: DPR } },
      vertexShader: 'attribute float tw; uniform float time; uniform float dpr; varying float vA; void main(){ vA = 0.25 + 0.75*fract(tw*7.13); vA *= 0.7 + 0.3*sin(time*1.7 + tw*3.0); vA *= smoothstep(0.0, 0.25, normalize(position).y); gl_PointSize = (fract(tw*3.7) > 0.94 ? 2.4 : 1.3) * dpr; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: 'uniform float whiteout; varying float vA; void main(){ float a = smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5)); gl_FragColor = vec4(vec3(0.82,0.88,1.0), a * vA * (1.0 - whiteout)); }'
    }));
    pts.renderOrder = -9; scene.add(pts); return pts;
  })();

  /* ---------- facades: every window looks into a real room ---------- */
  var R = small ? 3000 : 3800;
  var HERO = { w: 52, h: 470, d: 52 };
  var FRONT = HERO.d / 2, WIN_FLOOR = 101, WIN_Y = WIN_FLOOR * 4 + 2.4;

  var FACADE = [
    'uniform float time;',
    'varying vec3 vL; varying vec3 vN; varying vec3 vW; varying float vSeed; varying vec4 vStyle; varying float vH;',
    'float hh(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }',
    FOGFN,
    'vec3 skyRefl(vec3 r){',
    '  if (r.y > 0.0) return mix(vec3(0.010, 0.016, 0.036), vec3(0.002, 0.004, 0.012), clamp(r.y * 1.6, 0.0, 1.0)) + vec3(0.04, 0.02, 0.008) * exp(-r.y * 9.0);',
    '  return vec3(0.03, 0.018, 0.009) + vec3(0.05, 0.028, 0.012) * exp(r.y * 6.0);',          // the lit city below
    '}',
    'float sgn(float x){ return x >= 0.0 ? 1.0 : -1.0; }',
    /* ray-cast a box room behind the glass. ro: entry point in room space (x across, y up, z in), S: room size */
    'vec3 room(vec3 ro, vec3 rd, vec3 S, vec3 L, float lit, float seed, float tgt){',
    '  float tx = ((rd.x >= 0.0 ? S.x : 0.0) - ro.x) / (sgn(rd.x) * max(abs(rd.x), 1e-4));',
    '  float ty = ((rd.y >= 0.0 ? S.y : 0.0) - ro.y) / (sgn(rd.y) * max(abs(rd.y), 1e-4));',
    '  float tz = (S.z - ro.z) / max(rd.z, 1e-4);',
    '  float t = min(min(tx, ty), tz);',
    '  vec3 h = ro + rd * t;',
    '  vec3 alb; float isCeil = 0.0;',
    '  if (t == tz) {',
    '    alb = vec3(0.55, 0.53, 0.5);',
    '    float furn = step(h.y, 1.1) * step(0.3, hh(vec2(floor(h.x / 1.3), seed)));',            // desks and cabinets against the back
    '    alb *= 1.0 - 0.75 * furn;',
    '    alb *= 0.8 + 0.4 * hh(vec2(floor(h.x / 3.0), seed * 3.0));',
    '  } else if (t == ty) {',
    '    if (rd.y > 0.0) { alb = vec3(0.62); isCeil = 1.0; } else alb = vec3(0.2, 0.19, 0.18);',
    '  } else alb = vec3(0.3, 0.29, 0.28);',
    '  vec3 col;',
    '  if (tgt < 0.5) {',
    '    float panel = isCeil * step(0.62, fract(h.z / 2.2 + 0.2)) * step(0.28, fract(h.x / 1.8 + seed));',
    '    float pool = 0.65 + 0.35 * smoothstep(S.y, 0.0, h.y);',
    '    col = lit * (L * alb * 0.24 * pool + L * panel * 0.9);',
    '    float tm = (S.z * 0.42 - ro.z) / max(rd.z, 1e-4); vec3 mh = ro + rd * tm;',
    '    float dk = hh(vec2(floor(mh.x / 1.6), seed * 7.0));',
    '    if (tm < t && dk > 0.3 && mh.y < 0.76 + step(0.55, fract(mh.x / 1.6)) * step(fract(mh.x / 1.6), 0.9) * 0.42 * step(0.5, dk)) {',
    '      col = lit * L * 0.012 + vec3(0.002);',
    '      if (mh.y > 0.84 && dk > 0.5) col += lit * vec3(0.25, 0.32, 0.5) * 0.25 * step(0.6, fract(mh.x / 1.6)) * step(fract(mh.x / 1.6), 0.85);',
    '    }',
    '    col += alb * vec3(0.004, 0.0048, 0.0075) * (1.5 - h.z / S.z);',                       // a little city light spills in
    '    col *= mix(1.0, 0.72, h.z / S.z);',
    '  } else {',
    /* the office we fly into: overhead lights off, a desk lamp, a screen */
    '    vec3 warm = vec3(1.0, 0.6, 0.28);',
    '    vec3 P = vec3(S.x * 0.5 + 0.7, 1.05, 2.3);',
    '    float d2 = dot(h - P, h - P);',
    '    col = alb * (warm * 1.5 / (1.0 + d2 * 0.6) + vec3(0.004, 0.005, 0.008));',
    '    vec3 bmin = vec3(S.x * 0.5 - 1.1, 0.72, 1.9), bmax = vec3(S.x * 0.5 + 1.1, 0.77, 2.75);',
    '    vec3 iv = vec3(sgn(rd.x) / max(abs(rd.x), 1e-4), sgn(rd.y) / max(abs(rd.y), 1e-4), 1.0 / max(rd.z, 1e-4));',
    '    vec3 t0 = (bmin - ro) * iv, t1 = (bmax - ro) * iv;',
    '    vec3 tn3 = min(t0, t1), tf3 = max(t0, t1);',
    '    float tn = max(max(tn3.x, tn3.y), tn3.z), tf = min(min(tf3.x, tf3.y), tf3.z);',
    '    if (tn < tf && tn > 0.0 && tn < t) {',
    '      vec3 dh = ro + rd * tn; float dd = dot(dh - P, dh - P);',
    '      col = vec3(0.16, 0.1, 0.06) * (warm * 1.5 / (1.0 + dd * 0.6)) + vec3(0.002);',
    '      t = tn;',
    '    }',
    '    float tm = (2.15 - ro.z) / max(rd.z, 1e-4);',                                         // the screen, facing us
    '    vec3 mh = ro + rd * tm;',
    '    if (tm < t && abs(mh.x - (S.x * 0.5 - 0.35)) < 0.42 && mh.y > 0.84 && mh.y < 1.26) {',
    '      vec2 sp = vec2((mh.x - (S.x * 0.5 - 0.35)) / 0.42, (mh.y - 1.05) / 0.21);',
    '      col = vec3(0.12, 0.2, 0.42) * (0.8 + 0.2 * sin(sp.y * 40.0)) + vec3(0.25, 0.3, 0.42) * step(0.6, fract(sp.y * 3.0)) * step(abs(sp.x), 0.6) * 0.35;',
    '      col *= smoothstep(1.0, 0.92, abs(sp.x)) * smoothstep(1.0, 0.88, abs(sp.y));',
    '      t = tm;',
    '    }',
    '    vec3 v = P - ro; float tp = dot(v, rd);',
    '    if (tp > 0.0 && tp < t + 0.3) { float dl = length(v - rd * tp); col += warm * (3.5 * smoothstep(0.1, 0.03, dl) + 0.25 * exp(-dl * dl / 0.2)); }',
    '  }',
    '  return col;',
    '}',
    'vec3 facade(float isHero){',
    '  float kind = vStyle.w;',
    '  float cw = vStyle.x, ch = vStyle.y;',
    '  if (vN.y > 0.5) {',
    '    vec2 rc = floor(vW.xz / 5.0);',
    '    vec3 roof = vec3(0.0022, 0.0024, 0.003) * (0.6 + 0.8 * hh(rc + vSeed));',
    '    roof += vec3(0.9, 0.06, 0.03) * step(0.996, hh(rc * 1.3 + vSeed));',
    '    return roof;',
    '  }',
    '  vec3 Nn = vN;',
    '  vec3 T = abs(Nn.x) > 0.5 ? vec3(0.0, 0.0, sgn(Nn.x)) : vec3(-sgn(Nn.z), 0.0, 0.0);',
    '  float u = abs(Nn.x) > 0.5 ? vL.z * sgn(Nn.x) : vL.x * -sgn(Nn.z);',
    '  vec3 rd = normalize(vW - cameraPosition);',
    '  vec3 rdl = vec3(dot(rd, T), rd.y, -dot(rd, Nn));',
    '  float cosT = clamp(-dot(rd, Nn), 0.0, 1.0);',
    '  float F = 0.04 + 0.96 * pow(1.0 - cosT, 5.0);',
    '  vec3 refl = skyRefl(reflect(rd, Nn));',
    '  vec3 warmUp = vec3(1.0, 0.62, 0.32) * 0.3 * exp(-vL.y / 22.0) + vec3(0.01, 0.012, 0.018);',   // street light washing up the walls
    '  if (kind > 2.5) return vec3(0.03) * warmUp;',                                            // rooftop plant
    '  vec2 g = vec2((u + isHero * cw * 0.5) / cw, vL.y / ch);',
    '  vec2 cell = floor(g), f = fract(g);',
    '  vec2 fw = fwidth(g);',
    '  float aa = clamp(max(fw.x, fw.y) * 1.4, 0.0, 1.0);',
    '  vec2 e = max(fw * 0.75, vec2(0.003));',
    '  float side = dot(Nn.xz, vec2(1.7, 3.1));',
    /* window aperture per facade type */
    '  float ap; float rw = 1.0; float depth = 4.5;',
    '  vec3 wall;',
    '  if (kind < 0.5) {',                                                                       // curtain wall
    '    ap = smoothstep(0.035 - e.x, 0.035 + e.x, f.x) * smoothstep(0.965 + e.x, 0.965 - e.x, f.x) * smoothstep(0.22 - e.y, 0.22 + e.y, f.y) * smoothstep(0.975 + e.y, 0.975 - e.y, f.y);',
    '    rw = 3.0; depth = 7.0;',
    '    wall = vec3(0.003, 0.0035, 0.005) + refl * F * 0.9;',
    '  } else if (kind < 1.5) {',                                                                // homes: punched windows in brick and stone
    '    ap = smoothstep(0.27 - e.x, 0.27 + e.x, f.x) * smoothstep(0.73 + e.x, 0.73 - e.x, f.x) * smoothstep(0.3 - e.y, 0.3 + e.y, f.y) * smoothstep(0.84 + e.y, 0.84 - e.y, f.y);',
    '    wall = mix(vec3(0.07, 0.045, 0.032), vec3(0.06, 0.058, 0.055), step(0.5, hh(vec2(vSeed, 2.0)))) * warmUp;',
    '  } else {',                                                                                // older offices: ribbon windows between concrete bands
    '    float col3 = step(0.94, fract(g.x / 3.0));',
    '    ap = (1.0 - col3) * smoothstep(0.34 - e.y, 0.34 + e.y, f.y) * smoothstep(0.86 + e.y, 0.86 - e.y, f.y);',
    '    rw = 3.0;',
    '    wall = vec3(0.065, 0.063, 0.06) * warmUp;',
    '  }',
    '  float rx = floor((g.x + isHero) / rw);',
    '  float rfx = (fract((g.x + isHero) / rw)) * rw * cw;',
    '  float zone = hh(vec2(cell.y, vSeed * 3.7 + side));',                                       // whole floors tend to be on or off
    '  float lp = vStyle.z * (kind < 0.5 ? (0.15 + 1.6 * zone * zone) : 1.0);',
    '  float lit = step(1.0 - lp, hh(vec2(rx, cell.y) + vSeed * 17.31 + side));',
    '  float k = hh(vec2(rx * 1.71, cell.y) + vSeed);',
    '  vec3 L = kind < 1.5 && kind > 0.5 ? (k < 0.88 ? vec3(1.0, 0.62, 0.3) : vec3(0.5, 0.62, 1.0) * 0.6) : (k < 0.6 ? vec3(0.85, 0.92, 1.0) : vec3(1.0, 0.82, 0.58));',
    '  L *= 0.7 + 0.8 * hh(vec2(rx * 3.3, cell.y) + vSeed * 5.0);',
    '  float tgt = isHero * step(0.5, Nn.z) * step(abs(rx), 0.5) * step(abs(cell.y - ' + WIN_FLOOR.toFixed(1) + '), 0.5);',
    '  if (tgt > 0.5) lit = 0.0;',
    '  vec3 inside = room(vec3(rfx, f.y * ch, 0.0), rdl, vec3(rw * cw, ch, depth), L, lit, hh(vec2(rx, cell.y) + vSeed), tgt);',
    '  vec3 tint = kind < 0.5 ? vec3(0.72, 0.82, 0.86) : vec3(0.9);',
    '  vec3 glass = inside * tint * (1.0 - F) + refl * F;',
    '  vec3 c = mix(wall, glass, ap);',
    /* far away, average the pattern so it never shimmers */
    '  vec3 avg = mix(wall, refl * 0.3 + L * 0.16 * lp, kind < 0.5 ? 0.75 : 0.22);',
    '  c = mix(c, avg, smoothstep(0.18, 0.55, aa) * (1.0 - tgt));',
    /* lit shopfronts and lobbies at street level */
    '  float shop = (1.0 - step(4.8, vL.y)) * (1.0 - step(0.5, abs(kind - 1.0)) * step(0.4, hh(vec2(vSeed, 9.0))));',
    '  float sh = hh(vec2(floor(u / 6.0), vSeed * 9.0));',
    '  c = mix(c, vec3(1.0, 0.74, 0.46) * (0.3 + 0.9 * sh) * smoothstep(0.3, 2.4, vL.y), shop * step(0.3, sh) * (1.0 - isHero));',
    '  return c;',
    '}'
  ].join('\n');

  /* ---------- buildings ---------- */
  (function () {
    var lots = [], nb = Math.ceil(R / B);
    var office = function () { return [1.5 + rnd() * 1.3, 3.8 + rnd() * 0.4, 0.2 + rnd() * 0.22, 0]; };
    for (var i = -nb; i <= nb; i++) for (var j = -nb; j <= nb; j++) {
      var cx = i * B, cz = j * B, dc = Math.sqrt(cx * cx + cz * cz);
      if (dc > R) continue;
      if (i === 0 && j === 0) continue;
      var x0 = cx - B / 2 + lw(i - 1) / 2 + 2, x1 = cx + B / 2 - lw(i) / 2 - 2;
      var z0 = cz - B / 2 + lw(j - 1) / 2 + 2, z1 = cz + B / 2 - lw(j) / 2 - 2;
      if (Math.abs(cx - riverX(cz)) < 120) continue;
      if (segD(cx, cz, HW[0]) < 60 || segD(cx, cz, HW[1]) < 60) continue;
      if (bigPark(cx, cz) || smallPark(i, j)) continue;
      var core = Math.exp(-Math.pow(dc / 700, 2));
      var d2 = Math.hypot(cx - 1900, cz - 1750), sec = Math.exp(-Math.pow(d2 / 560, 2));
      var mid = Math.exp(-Math.pow(dc / 2200, 2));
      var big = core + sec > 0.3 && rnd() < 0.6;
      var nx = big ? 1 : 1 + (rnd() < 0.65 ? 1 : 0) + (rnd() < 0.2 ? 1 : 0), nz = big ? 1 : 1 + (rnd() < 0.65 ? 1 : 0);
      var wx = (x1 - x0) / nx, wz = (z1 - z0) / nz;
      for (var a = 0; a < nx; a++) for (var b = 0; b < nz; b++) {
        if (rnd() < 0.04) continue;
        var sb = 1 + rnd() * 2.5, w = wx - sb * 2, d = wz - sb * 2;
        var lx = x0 + wx * (a + 0.5), lz = z0 + wz * (b + 0.5);
        var h = 7 + 16 * rnd() + mid * 26 * Math.pow(rnd(), 2) + core * Math.pow(rnd(), 1.3) * 340 + sec * Math.pow(rnd(), 1.4) * 190;
        if (rnd() < 0.04) h += 30 + 70 * rnd();
        if (Math.abs(lx) < 130 && lz > 0 && lz < 1500) h = Math.min(h, 80 + lz * 0.09);   // keep the run in to the tower open
        if (h > 110) {                                                                     // a tower: lit podium, shaft, setbacks, plant on top
          lots.push([lx, lz, w, 10 + rnd() * 12, d, rnd(), [3.2, 4.6, 0.5, 2], 0]);
          var tw = w * (0.72 + rnd() * 0.18), td = d * (0.72 + rnd() * 0.18), st = office();
          lots.push([lx, lz, tw, h, td, rnd(), st, 0]);
          var top = h;
          if (rnd() < 0.6) { var h2 = h + 15 + rnd() * 45; lots.push([lx, lz, tw * 0.74, h2, td * 0.74, rnd(), st, 0]); top = h2; if (rnd() < 0.4) { var h3 = h2 + 12 + rnd() * 30; lots.push([lx, lz, tw * 0.5, h3, td * 0.5, rnd(), st, 0]); top = h3; } }
          lots.push([lx + (rnd() - 0.5) * tw * 0.2, lz, tw * 0.3, 4 + rnd() * 4, td * 0.3, rnd(), [3, 3, 0, 3], top]);
          continue;
        }
        var kind = (h > 50 || core > 0.3) ? 0 : (rnd() < 0.6 ? 1 : 2);
        var stl = kind === 0 ? office() : kind === 1 ? [2.8 + rnd() * 0.9, 3.0, 0.22 + rnd() * 0.25, 1] : [2.2 + rnd() * 0.5, 3.6, 0.15 + rnd() * 0.2, 2];
        lots.push([lx, lz, w, h, d, rnd(), stl, 0]);
        if (h > 30 && rnd() < 0.5) lots.push([lx + (rnd() - 0.5) * w * 0.3, lz + (rnd() - 0.5) * d * 0.3, w * 0.25, 3 + rnd() * 3, d * 0.25, rnd(), [3, 3, 0, 3], h]);
      }
    }
    var geo = new THREE.BoxGeometry(1, 1, 1); geo.translate(0, 0.5, 0);
    var n = lots.length, size = new Float32Array(n * 3), seed = new Float32Array(n), style = new Float32Array(n * 4);
    var mesh = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({
      uniforms: U,
      vertexShader: [
        'attribute vec3 aSize; attribute float aSeed; attribute vec4 aStyle;',
        'varying vec3 vL; varying vec3 vN; varying vec3 vW; varying float vSeed; varying vec4 vStyle; varying float vH;',
        'void main(){ vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vW = w.xyz; vL = position * aSize; vN = normal; vSeed = aSeed; vStyle = aStyle; vH = aSize.y; gl_Position = projectionMatrix * viewMatrix * w; }'
      ].join('\n'),
      fragmentShader: FACADE + '\nvoid main(){\n  gl_FragColor = vec4(fogit(facade(0.0), vW), 1.0);' + TAIL
    }), n);
    var m4 = new THREE.Matrix4();
    for (var k = 0; k < n; k++) {
      var L = lots[k];
      m4.makeScale(L[2], L[3], L[4]); m4.setPosition(L[0], L[7], L[1]); mesh.setMatrixAt(k, m4);
      size[k * 3] = L[2]; size[k * 3 + 1] = L[3]; size[k * 3 + 2] = L[4]; seed[k] = L[5];
      style.set(L[6], k * 4);
    }
    geo.setAttribute('aSize', new THREE.InstancedBufferAttribute(size, 3));
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 1));
    geo.setAttribute('aStyle', new THREE.InstancedBufferAttribute(style, 4));
    mesh.frustumCulled = false; scene.add(mesh);
  })();

  /* ---------- the tower ---------- */
  var heroGeo = new THREE.BoxGeometry(HERO.w, HERO.h, HERO.d); heroGeo.translate(0, HERO.h / 2, 0);
  scene.add(new THREE.Mesh(heroGeo, new THREE.ShaderMaterial({
    uniforms: U,
    vertexShader: 'varying vec3 vL; varying vec3 vN; varying vec3 vW; varying float vSeed; varying vec4 vStyle; varying float vH; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; vL = position; vN = normal; vSeed = 0.4242; vStyle = vec4(3.0, 4.0, 0.7, 0.0); vH = 0.0; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: FACADE + '\nuniform float hole;\nvoid main(){\n  if (hole > 0.5 && vN.z > 0.5 && abs(vL.x) < 4.5 && vL.y > ' + (WIN_FLOOR * 4 + 0.85).toFixed(2) + ' && vL.y < ' + (WIN_FLOOR * 4 + 3.93).toFixed(2) + ') discard;\n  gl_FragColor = vec4(fogit(facade(1.0), vW), 1.0);' + TAIL
  })));
  var podium = new THREE.Mesh(new THREE.BoxGeometry(HERO.w + 16, 1, HERO.d + 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.004, 0.004, 0.005) }));
  podium.position.y = 0.5; scene.add(podium);
  var led = new THREE.MeshBasicMaterial({ color: new THREE.Color('#4c5dff').multiplyScalar(1.4) });
  [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(function (s) {
    var e = new THREE.Mesh(new THREE.BoxGeometry(0.5, HERO.h, 0.5), led); e.position.set(s[0] * (HERO.w / 2 + 0.2), HERO.h / 2, s[1] * (HERO.d / 2 + 0.2)); scene.add(e);
  });
  [HERO.h, HERO.h - 12].forEach(function (y) {
    [1, -1].forEach(function (s) {
      var a = new THREE.Mesh(new THREE.BoxGeometry(HERO.w, 0.5, 0.5), led); a.position.set(0, y, s * (HERO.d / 2 + 0.2)); scene.add(a);
      var b = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, HERO.d), led); b.position.set(s * (HERO.w / 2 + 0.2), y, 0); scene.add(b);
    });
  });
  var beacon = new THREE.Mesh(new THREE.SphereGeometry(1.2, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff2a1a').multiplyScalar(4) }));
  beacon.position.set(0, HERO.h + 12, 0); scene.add(beacon);
  var mast = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.8, 12, 8), new THREE.MeshBasicMaterial({ color: '#0b0d12' }));
  mast.position.set(0, HERO.h + 6, 0); scene.add(mast);

  /* ---------- the office we fly into, built for real: frames, glass, a lamp that casts shadows ---------- */
  var office = new THREE.Group(); scene.add(office);
  (function () {
    var Y0 = WIN_FLOOR * 4, GY = Y0 + 0.88, GT = Y0 + 3.9, ZF = FRONT, ZB = FRONT - 6.8, XW = 4.5;
    var tex = function (w, h, draw, rep) {
      var c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
      var t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
      if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); }
      return t;
    };
    var std = function (o) { return new THREE.MeshStandardMaterial(o); };
    var put = function (geo, m, x, y, z, cast) { var b = new THREE.Mesh(geo, m); b.position.set(x, y, z); b.castShadow = !!cast; b.receiveShadow = true; office.add(b); return b; };
    var box = function (w, h, d, m, x, y, z, cast) { return put(new THREE.BoxGeometry(w, h, d), m, x, y, z, cast); };
    var noiseFill = function (x, w, h, n, base, spread, a) { for (var i = 0; i < n; i++) { var v = base + Math.floor(rnd() * spread); x.fillStyle = 'rgba(' + v + ',' + v + ',' + (v + 4) + ',' + a + ')'; x.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2); } };

    /* carpet, ceiling tiles, walls */
    var carpet = tex(256, 256, function (x, w, h) { x.fillStyle = '#2b2d32'; x.fillRect(0, 0, w, h); noiseFill(x, w, h, 14000, 28, 34, 0.9); }, [5, 4]);
    var fl = put(new THREE.PlaneGeometry(2 * XW, ZF - ZB), std({ map: carpet, roughness: 1 }), 0, Y0 + 0.005, (ZF + ZB) / 2); fl.rotation.x = -Math.PI / 2;
    var tiles = tex(256, 256, function (x, w, h) { x.fillStyle = '#cfcdc7'; x.fillRect(0, 0, w, h); noiseFill(x, w, h, 3000, 150, 50, 0.25); x.strokeStyle = '#8f8d88'; x.lineWidth = 5; x.strokeRect(0, 0, w, h); }, [2 * XW / 0.6, (ZF - ZB) / 0.6]);
    var ce = put(new THREE.PlaneGeometry(2 * XW, ZF - ZB), std({ map: tiles, roughness: 0.95 }), 0, GT, (ZF + ZB) / 2); ce.rotation.x = Math.PI / 2;
    for (var lz = ZB + 1.2; lz < ZF - 1; lz += 2.4) for (var lx = -3; lx <= 3; lx += 3) box(0.6, 0.015, 1.2, std({ color: '#e9e8e4', roughness: 0.3, metalness: 0.2 }), lx, GT - 0.008, lz);   // light fittings, switched off
    var paint = std({ color: '#a39d91', roughness: 0.92 });
    put(new THREE.PlaneGeometry(2 * XW, GT - Y0), paint, 0, (Y0 + GT) / 2, ZB);
    var wl = put(new THREE.PlaneGeometry(ZF - ZB, GT - Y0), paint, -XW, (Y0 + GT) / 2, (ZF + ZB) / 2); wl.rotation.y = Math.PI / 2;
    var wr = put(new THREE.PlaneGeometry(ZF - ZB, GT - Y0), paint, XW, (Y0 + GT) / 2, (ZF + ZB) / 2); wr.rotation.y = -Math.PI / 2;
    var dark = std({ color: '#1b1b1d', roughness: 0.6 });
    box(2 * XW, 0.08, 0.015, dark, 0, Y0 + 0.04, ZB + 0.008);
    box(0.06, 2.1, 1.0, std({ color: '#6e6559', roughness: 0.7 }), XW - 0.03, Y0 + 1.05, ZB + 1.4);          // a door on the right
    box(0.03, 0.05, 0.14, std({ color: '#b9b7b2', roughness: 0.3, metalness: 0.9 }), XW - 0.08, Y0 + 1.0, ZB + 1.05);

    /* a framed print on the back wall */
    var art = tex(320, 220, function (x, w, h) {
      x.fillStyle = '#d6d0c4'; x.fillRect(0, 0, w, h);
      x.fillStyle = '#26324a'; x.fillRect(w * 0.12, h * 0.18, w * 0.42, h * 0.64);
      x.fillStyle = '#9a7b5c'; x.fillRect(w * 0.5, h * 0.42, w * 0.36, h * 0.4);
      x.strokeStyle = '#1d1d1d'; x.lineWidth = 2; x.beginPath(); x.moveTo(w * 0.08, h * 0.88); x.lineTo(w * 0.92, h * 0.88); x.stroke();
      noiseFill(x, w, h, 2500, 120, 80, 0.08);
    });
    box(1.34, 0.94, 0.03, std({ color: '#121212', roughness: 0.5 }), -1.3, Y0 + 1.7, ZB + 0.02);
    put(new THREE.PlaneGeometry(1.2, 0.8), std({ map: art, roughness: 0.8 }), -1.3, Y0 + 1.7, ZB + 0.037);

    /* a bookshelf on the left wall */
    var wood = tex(256, 64, function (x, w, h) { x.fillStyle = '#5a3f2b'; x.fillRect(0, 0, w, h); for (var i = 0; i < 60; i++) { x.strokeStyle = 'rgba(30,18,10,' + (0.15 + rnd() * 0.3) + ')'; x.lineWidth = 0.5 + rnd() * 1.5; x.beginPath(); var y = rnd() * h; x.moveTo(0, y); x.bezierCurveTo(w * 0.3, y + (rnd() - 0.5) * 8, w * 0.7, y + (rnd() - 0.5) * 8, w, y + (rnd() - 0.5) * 6); x.stroke(); } });
    var shelfM = std({ color: '#3b2a1e', roughness: 0.7 });
    var sx = -XW + 0.18, sz = ZB + 1.6;
    box(0.02, 2.0, 1.6, shelfM, -XW + 0.01, Y0 + 1.0, sz);
    box(0.34, 2.0, 0.025, shelfM, sx, Y0 + 1.0, sz - 0.8); box(0.34, 2.0, 0.025, shelfM, sx, Y0 + 1.0, sz + 0.8);
    var bookCols = ['#6b2f2a', '#2f3e57', '#c9bfa8', '#3d4a3a', '#8a6a3e', '#202022', '#7a7f86', '#4b2f45', '#b8a27a'];
    for (var sh = 0; sh < 5; sh++) {
      var by = Y0 + 0.02 + sh * 0.48;
      box(0.34, 0.025, 1.6, shelfM, sx, by, sz);
      if (sh === 4) break;
      var bz = sz - 0.76;
      while (bz < sz + 0.7) {
        if (rnd() < 0.12) { bz += 0.12 + rnd() * 0.15; continue; }
        var bw = 0.025 + rnd() * 0.03, bh = 0.2 + rnd() * 0.12, bd = 0.16 + rnd() * 0.08;
        var bk = box(bd, bh, bw, std({ color: bookCols[Math.floor(rnd() * bookCols.length)], roughness: 0.8 }), -XW + 0.04 + bd / 2, by + 0.0125 + bh / 2, bz + bw / 2, true);
        if (rnd() < 0.08) bk.rotation.x = 0.12;
        bz += bw + 0.002;
      }
    }

    /* the desk, facing the window */
    var DX = 0.35, DZ = ZF - 2.45, DY = Y0 + 0.74;
    box(1.8, 0.035, 0.8, std({ map: wood, roughness: 0.55 }), DX, DY, DZ, true);
    var leg = std({ color: '#2a2b2e', roughness: 0.35, metalness: 0.8 });
    [[-0.85, -0.35], [0.85, -0.35], [-0.85, 0.35], [0.85, 0.35]].forEach(function (p) { box(0.04, 0.72, 0.04, leg, DX + p[0], Y0 + 0.36, DZ + p[1], true); });
    box(1.7, 0.4, 0.015, std({ color: '#2f3033', roughness: 0.6 }), DX, Y0 + 0.5, DZ - 0.38);

    /* the screen: a booking calendar, filling up */
    var ui = tex(640, 380, function (x, w, h) {
      x.fillStyle = '#0d1018'; x.fillRect(0, 0, w, h);
      x.fillStyle = '#141927'; x.fillRect(0, 0, 120, h);
      for (var i = 0; i < 6; i++) { x.fillStyle = i === 1 ? '#4c5dff' : '#2a3146'; x.fillRect(18, 40 + i * 34, i === 1 ? 84 : 60 + rnd() * 20, 8); }
      x.fillStyle = '#2a3146'; x.fillRect(140, 18, 160, 12); x.fillStyle = '#4c5dff'; x.fillRect(w - 110, 14, 90, 22);
      var cx0 = 140, cy0 = 54, cw = (w - cx0 - 16) / 5, rh = 24;
      x.strokeStyle = '#1e2436'; x.lineWidth = 1;
      for (var c = 0; c <= 5; c++) { x.beginPath(); x.moveTo(cx0 + c * cw, cy0); x.lineTo(cx0 + c * cw, h - 10); x.stroke(); }
      for (var r = 0; r <= 13; r++) { x.beginPath(); x.moveTo(cx0, cy0 + r * rh); x.lineTo(w - 16, cy0 + r * rh); x.stroke(); }
      for (var d = 0; d < 5; d++) { x.fillStyle = '#39415a'; x.fillRect(cx0 + d * cw + 8, cy0 - 18, 30, 8); }
      for (var e = 0; e < 22; e++) {
        var dd = Math.floor(rnd() * 5), rr = Math.floor(rnd() * 12), len = 1 + Math.floor(rnd() * 2);
        x.fillStyle = rnd() < 0.7 ? 'rgba(76,93,255,.85)' : 'rgba(150,160,255,.55)';
        x.fillRect(cx0 + dd * cw + 4, cy0 + rr * rh + 3, cw - 8, len * rh - 6);
        x.fillStyle = 'rgba(255,255,255,.55)'; x.fillRect(cx0 + dd * cw + 9, cy0 + rr * rh + 8, (cw - 24) * (0.4 + rnd() * 0.5), 4);
      }
    });
    var MZ = DZ - 0.22, MY = DY + 0.02 + 0.38;
    box(0.66, 0.4, 0.03, std({ color: '#0c0c0d', roughness: 0.4 }), DX - 0.15, MY, MZ, true);
    put(new THREE.PlaneGeometry(0.62, 0.36), std({ color: '#000000', emissive: '#ffffff', emissiveMap: ui, emissiveIntensity: 0.75, roughness: 0.15 }), DX - 0.15, MY, MZ + 0.016);
    box(0.05, 0.2, 0.04, leg, DX - 0.15, DY + 0.11, MZ - 0.03, true);
    box(0.24, 0.012, 0.18, leg, DX - 0.15, DY + 0.024, MZ - 0.02, true);
    box(0.44, 0.018, 0.14, std({ color: '#2b2c30', roughness: 0.5 }), DX - 0.15, DY + 0.027, DZ + 0.12, true);
    box(0.06, 0.02, 0.1, std({ color: '#2b2c30', roughness: 0.4 }), DX + 0.2, DY + 0.028, DZ + 0.14, true);
    var mug = put(new THREE.CylinderGeometry(0.04, 0.036, 0.095, 24), std({ color: '#e8e4dc', roughness: 0.25 }), DX + 0.55, DY + 0.065, DZ + 0.1, true);
    var paper = std({ color: '#ecebe6', roughness: 0.9 });
    box(0.21, 0.002, 0.297, paper, DX - 0.62, DY + 0.019, DZ + 0.05, true).rotation.y = 0.15;
    box(0.21, 0.002, 0.297, paper, DX - 0.58, DY + 0.021, DZ + 0.02, true).rotation.y = -0.08;
    box(0.16, 0.014, 0.22, std({ color: '#1d2433', roughness: 0.6 }), DX + 0.45, DY + 0.025, DZ - 0.15, true).rotation.y = 0.3;

    /* a desk lamp, the only light on */
    var LX = DX + 0.72, LZ = DZ - 0.26;
    put(new THREE.CylinderGeometry(0.07, 0.08, 0.02, 32), leg, LX, DY + 0.028, LZ, true);
    var arm1 = put(new THREE.CylinderGeometry(0.008, 0.008, 0.36, 12), leg, LX - 0.02, DY + 0.2, LZ + 0.06, true); arm1.rotation.x = 0.35;
    var arm2 = put(new THREE.CylinderGeometry(0.008, 0.008, 0.3, 12), leg, LX - 0.08, DY + 0.4, LZ + 0.17, true); arm2.rotation.set(-0.5, 0, 0.6);
    var shade = put(new THREE.ConeGeometry(0.09, 0.15, 32, 1, true), std({ color: '#1f2a22', roughness: 0.45, metalness: 0.6, side: THREE.DoubleSide }), LX - 0.2, DY + 0.47, LZ + 0.24, true);
    shade.rotation.set(-0.5, 0, 0.35);
    var bulbPos = new THREE.Vector3(LX - 0.21, DY + 0.43, LZ + 0.22);
    put(new THREE.SphereGeometry(0.022, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.75, 0.45).multiplyScalar(9) }), bulbPos.x, bulbPos.y, bulbPos.z);
    var spot = new THREE.SpotLight(0xffb06a, 9, 0, 1.0, 0.8, 2);
    spot.position.copy(bulbPos);
    spot.target.position.set(DX - 0.1, DY, DZ + 0.05);
    spot.castShadow = true; spot.shadow.mapSize.set(1024, 1024); spot.shadow.bias = -0.0004; spot.shadow.radius = 4;
    spot.shadow.camera.near = 0.05; spot.shadow.camera.far = 8;
    office.add(spot); office.add(spot.target);
    var fill = new THREE.PointLight(0xffa860, 3.2, 0, 2); fill.position.copy(bulbPos).add(new THREE.Vector3(0, 0.12, 0)); office.add(fill);
    var glowS = new THREE.PointLight(0x7d93ff, 0.35, 0, 2); glowS.position.set(DX - 0.15, MY, MZ + 0.35); office.add(glowS);

    /* an office chair, pushed back from the desk */
    var fabric = std({ color: '#26272b', roughness: 0.95 });
    var chair = new THREE.Group(); chair.position.set(DX - 0.35, Y0, DZ + 0.78); chair.rotation.y = 0.45; office.add(chair);
    var ch = function (geo, m, x, y, z) { var b = new THREE.Mesh(geo, m); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; chair.add(b); return b; };
    ch(new THREE.BoxGeometry(0.5, 0.08, 0.48), fabric, 0, 0.48, 0);
    ch(new THREE.BoxGeometry(0.47, 0.58, 0.06), fabric, 0, 0.86, 0.24).rotation.x = -0.12;
    ch(new THREE.CylinderGeometry(0.025, 0.025, 0.36, 12), leg, 0, 0.27, 0);
    for (var s = 0; s < 5; s++) { var sp = ch(new THREE.BoxGeometry(0.3, 0.03, 0.04), leg, Math.cos(s * 1.2566) * 0.15, 0.06, Math.sin(s * 1.2566) * 0.15); sp.rotation.y = -s * 1.2566; }
    [-1, 1].forEach(function (k) { ch(new THREE.BoxGeometry(0.04, 0.03, 0.3), leg, k * 0.26, 0.66, 0.02); ch(new THREE.BoxGeometry(0.03, 0.18, 0.03), leg, k * 0.26, 0.57, 0.1); });

    /* a plant by the window */
    put(new THREE.CylinderGeometry(0.19, 0.15, 0.4, 32), std({ color: '#d9d4ca', roughness: 0.6 }), 3.7, Y0 + 0.2, ZF - 0.9, true);
    var leafT = tex(256, 256, function (x, w, h) {
      x.clearRect(0, 0, w, h);
      for (var i = 0; i < 26; i++) {
        var a = -Math.PI / 2 + (rnd() - 0.5) * 2.2, L = 60 + rnd() * 70, bx = w / 2 + (rnd() - 0.5) * 20, by = h - 8;
        var ex = bx + Math.cos(a) * L * 1.4, ey = by + Math.sin(a) * L * 1.6;
        x.strokeStyle = '#2c3a22'; x.lineWidth = 2; x.beginPath(); x.moveTo(bx, by); x.lineTo(ex, ey); x.stroke();
        x.save(); x.translate(ex, ey); x.rotate(a + Math.PI / 2); x.fillStyle = rnd() < 0.5 ? '#2f4a25' : '#3d5c2c';
        x.beginPath(); x.ellipse(0, 0, 9 + rnd() * 6, 22 + rnd() * 12, 0, 0, Math.PI * 2); x.fill(); x.restore();
      }
    });
    for (var pl = 0; pl < 3; pl++) { var lf = put(new THREE.PlaneGeometry(1.1, 1.1), std({ map: leafT, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.8 }), 3.7, Y0 + 0.92, ZF - 0.9, true); lf.rotation.y = pl * Math.PI / 3; }

    /* the window: aluminium frames with depth, a stone sill, a half-drawn blind, real glass */
    var alu = std({ color: '#1c1e22', roughness: 0.35, metalness: 0.85 });
    [-4.5, -1.5, 1.5, 4.5].forEach(function (xm) { box(0.07, GT - GY + 0.07, 0.18, alu, xm, (GY + GT) / 2, ZF - 0.06); });
    box(2 * XW, 0.08, 0.18, alu, 0, GT, ZF - 0.06); box(2 * XW, 0.07, 0.18, alu, 0, GY, ZF - 0.06);
    box(2 * XW, 0.035, 0.3, std({ color: '#cbc6bc', roughness: 0.45 }), 0, GY - 0.02, ZF - 0.22, true);
    box(2 * XW, GY - Y0 - 0.04, 0.12, std({ color: '#8a847a', roughness: 0.85 }), 0, (Y0 + GY - 0.04) / 2, ZF - 0.14);
    var blind = put(new THREE.PlaneGeometry(2.93, 1.2), std({ color: '#8d8981', roughness: 1, transparent: true, opacity: 0.93, side: THREE.DoubleSide }), -3.0, GT - 0.64, ZF - 0.2);
    box(2.95, 0.025, 0.03, alu, -3.0, GT - 1.25, ZF - 0.2);
    box(2.95, 0.07, 0.07, std({ color: '#d7d3cb', roughness: 0.6 }), -3.0, GT - 0.06, ZF - 0.2);

    var glass = new THREE.Mesh(new THREE.PlaneGeometry(2 * XW, GT - GY), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { time: U.time },
      vertexShader: 'varying vec3 vW; varying vec2 vUv; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; vUv = uv; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: [
        'varying vec3 vW; varying vec2 vUv;',
        'float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
        'float noise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), u.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), u.x), u.y); }',
        'void main(){',
        '  vec3 rd = normalize(vW - cameraPosition);',
        '  float c = clamp(-rd.z, 0.0, 1.0);',
        '  float F = 0.04 + 0.96 * pow(1.0 - c, 5.0);',
        '  vec3 r = reflect(rd, vec3(0.0, 0.0, 1.0));',
        /* what the glass reflects: the night sky, and the lit city behind you */
        '  vec3 col = r.y > 0.0 ? mix(vec3(0.02, 0.03, 0.06), vec3(0.004, 0.006, 0.016), clamp(r.y * 2.0, 0.0, 1.0)) : vec3(0.06, 0.035, 0.016);',
        '  col += vec3(0.12, 0.07, 0.03) * exp(-abs(r.y) * 30.0);',
        /* fingerprints, streaks and dust, only really visible at a glancing angle or close up */
        '  float smudge = smoothstep(0.55, 0.9, noise(vUv * vec2(18.0, 6.0)) * noise(vUv * vec2(5.0, 9.0) + 3.0) * 2.0);',
        '  float streak = smoothstep(0.7, 1.0, noise(vec2(vUv.x * 90.0, vUv.y * 2.0)));',
        '  float a = clamp(F * 0.8 + 0.035 + smudge * 0.04 + streak * 0.015, 0.0, 0.9);',
        '  col += vec3(0.05, 0.05, 0.055) * (smudge + streak * 0.5);',
        '  gl_FragColor = vec4(col, a);'
      ].join('\n') + TAIL
    }));
    glass.position.set(0, (GY + GT) / 2, ZF + 0.003); glass.renderOrder = 5;
    office.add(glass);
    office.add(new THREE.HemisphereLight(0x55607a, 0x3a2a1a, 0.55));
    var cityL = new THREE.DirectionalLight(0x8a90b0, 0.22); cityL.position.set(0, WIN_Y + 3, FRONT + 20); cityL.target.position.set(0, Y0, ZB); office.add(cityL); office.add(cityL.target);
  })();

  /* ---------- the ground ---------- */
  var ground = new THREE.Mesh(new THREE.PlaneGeometry(R * 2.8, R * 2.8), new THREE.ShaderMaterial({
    uniforms: Object.assign({ B: { value: B }, hwA: { value: new THREE.Vector4().fromArray(HW[0]) }, hwB: { value: new THREE.Vector4().fromArray(HW[1]) } }, U),
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: [
      'uniform float time; uniform float B; uniform vec4 hwA; uniform vec4 hwB; varying vec3 vW;',
      'float hh(float x){ return fract(sin(x * 91.7) * 43758.5453); }',
      'float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
      FOGFN, GROUND_PLAN,
      'float lane(float along, float across, float id, float dir, float spacing, float speed, float density){',
      '  float t = along / spacing + dir * time * speed + hh(id) * 10.0;',
      '  float f = fract(t), car = floor(t);',
      '  float on = step(1.0 - density, hh(car * 1.3 + id));',
      '  float L = 2.4 / spacing;',
      '  return smoothstep(L, L * 0.35, abs(f - 0.5)) * on * smoothstep(1.0, 0.2, abs(across));',
      '}',
      'void main(){',
      '  vec2 p = vW.xz;',
      '  float pw = fwidth(p.x) + fwidth(p.y);',
      '  float far = smoothstep(5.0, 22.0, pw), near = 1.0 - smoothstep(1.2, 6.0, pw);',
      '  float kx = floor((p.x - B * 0.5) / B + 0.5), dx = p.x - (kx * B + B * 0.5), wx = lw(kx);',
      '  float kz = floor((p.y - B * 0.5) / B + 0.5), dz = p.y - (kz * B + B * 0.5), wz = lw(kz);',
      '  float rx = smoothstep(wx * 0.5 + 0.6, wx * 0.5 - 0.6, abs(dx));',
      '  float rz = smoothstep(wz * 0.5 + 0.6, wz * 0.5 - 0.6, abs(dz));',
      '  float avx = step(20.0, wx), avz = step(20.0, wz);',
      '  float park = step(abs(p.x + 1175.0), 325.0) * step(abs(p.y - 900.0), 600.0);',
      '  float bi = floor((p.x + B * 0.5) / B), bj = floor((p.y + B * 0.5) / B);',
      '  float sp = 1.0 - step(0.5, mod(bi * 7.0 + bj * 13.0, 31.0));',
      '  rx *= 1.0 - park * (1.0 - avx); rz *= 1.0 - park * (1.0 - avz);',
      '  float dr = abs(p.x - riverX(p.y));',
      '  float water = smoothstep(76.0, 70.0, dr);',
      '  rx *= 1.0 - water; rz *= 1.0 - water * (1.0 - avz);',
      '  vec2 ha = seg(p, hwA), hb = seg(p, hwB);',
      '  float hwy = max(smoothstep(17.0, 15.0, ha.x), smoothstep(17.0, 15.0, hb.x));',
      '  float road = max(rx, rz);',
      '  float roadA = mix(road, 0.34, far);',
      /* pavements: a lighter strip along every block edge */
      '  float walk = max(smoothstep(wx * 0.5 + 3.6, wx * 0.5 + 3.0, abs(dx)), smoothstep(wz * 0.5 + 3.6, wz * 0.5 + 3.0, abs(dz))) * (1.0 - road) * (1.0 - far);',
      '  vec3 c = vec3(0.0018, 0.0019, 0.0024) + vec3(0.02, 0.013, 0.007) * walk;',
      '  vec3 grass = vec3(0.0011, 0.0019, 0.0013);',
      '  c = mix(c, grass, max(park, sp) * (1.0 - roadA));',
      '  c += vec3(1.0, 0.7, 0.4) * 0.6 * step(0.985, h2(floor(p / 9.0))) * max(park, sp) * near;',
      '  vec3 sodium = vec3(1.0, 0.55, 0.2), ledw = vec3(1.0, 0.78, 0.5);',
      '  float av = max(rx * avx, rz * avz);',
      '  vec3 glow = mix(sodium * 0.13, ledw * 0.11, av / max(road, 0.001));',
      '  c = mix(c, vec3(0.006, 0.005, 0.0045), roadA);',
      '  c += mix(glow * road, (sodium * 0.11 + ledw * 0.025) * 0.34, far);',
      '  float junc = step(abs(dx), wx * 0.5) * step(abs(dz), wz * 0.5);',                        // painted crossings at junctions
      '  float zebra = (step(abs(abs(dz) - wz * 0.5 + 1.8), 1.4) * step(abs(dx), wx * 0.5 - 0.5) + step(abs(abs(dx) - wx * 0.5 + 1.8), 1.4) * step(abs(dz), wz * 0.5 - 0.5)) * step(0.5, fract((abs(dx) + abs(dz)) / 1.2));',
      '  c += vec3(0.05, 0.04, 0.03) * zebra * near * (1.0 - junc);',
      '  float lxl = smoothstep(3.0, 0.0, abs(abs(dz) - wz * 0.5 + 1.0)) * smoothstep(4.0, 0.0, abs(fract(p.x / 28.0) - 0.5) * 28.0);',
      '  float lzl = smoothstep(3.0, 0.0, abs(abs(dx) - wx * 0.5 + 1.0)) * smoothstep(4.0, 0.0, abs(fract(p.y / 28.0) - 0.5) * 28.0);',
      '  c += mix(sodium, ledw, avz) * lxl * rz * 0.9 * near + mix(sodium, ledw, avx) * lzl * rx * 0.9 * near;',
      '  vec3 head = vec3(1.0, 0.95, 0.86) * 2.6, tail = vec3(1.0, 0.1, 0.05) * 2.2;',
      '  float den = 0.3 + 0.35 * avz, denx = 0.3 + 0.35 * avx;',
      '  float t1 = lane(p.x, dz - 3.5, kz, 1.0, 34.0, 0.46, den) + lane(p.x, dz - 7.5, kz + 2.0, 1.0, 30.0, 0.5, den * avz);',
      '  float t2 = lane(p.x, dz + 3.5, kz + 7.0, -1.0, 38.0, 0.4, den) + lane(p.x, dz + 7.5, kz + 5.0, -1.0, 31.0, 0.46, den * avz);',
      '  float t3 = lane(p.y, dx + 3.5, kx + 3.0, 1.0, 36.0, 0.44, denx) + lane(p.y, dx + 7.5, kx + 9.0, 1.0, 29.0, 0.5, denx * avx);',
      '  float t4 = lane(p.y, dx - 3.5, kx + 11.0, -1.0, 33.0, 0.48, denx) + lane(p.y, dx - 7.5, kx + 13.0, -1.0, 30.0, 0.44, denx * avx);',
      '  float sub = smoothstep(2.0, 6.0, pw);',
      '  float tvis = (1.0 - sub) * mix(0.35, 1.0, near);',
      '  c += (vec3(1.0, 0.9, 0.75) * 0.012 * (den + denx) * 0.5) * road * sub * (1.0 - far * 0.5);',
      '  c += ((head * t1 + tail * t2) * rz + (head * t3 + tail * t4) * rx) * tvis;',
      '  c = mix(c, vec3(0.008, 0.007, 0.006) + ledw * 0.07, hwy);',
      '  vec2 hs = ha.x < hb.x ? ha : hb; float hid = ha.x < hb.x ? 1.0 : 2.0;',
      '  vec4 hseg = ha.x < hb.x ? hwA : hwB; float along = dot(p - hseg.xy, normalize(hseg.zw - hseg.xy));',
      '  float ht = 0.0, hl = 0.0;',
      '  for (int i = 0; i < 3; i++) { float fi = float(i);',
      '    ht += lane(along, hs.y - 3.0 - fi * 3.6, hid * 10.0 + fi, 1.0, 18.0, 1.4 - fi * 0.15, 0.75);',
      '    hl += lane(along, hs.y + 3.0 + fi * 3.6, hid * 20.0 + fi, -1.0, 18.0, 1.3 - fi * 0.12, 0.75); }',
      '  float hsub = smoothstep(3.0, 9.0, pw);',
      '  c += (head * ht + tail * hl) * hwy * mix(0.5, 1.0, near) * (1.0 - hsub) + vec3(1.0, 0.6, 0.35) * 0.06 * hwy * hsub;',
      '  c += ledw * 0.25 * hwy * smoothstep(1.0, 0.0, abs(abs(hs.y) - 14.5)) * (1.0 - far);',
      '  float shv = h2(floor(vec2(p.x / 3.0, p.y / 22.0 + time * 0.25)));',
      '  float ripple = step(0.9, shv) * (0.5 + 0.5 * sin(time * 2.0 + shv * 40.0));',
      '  vec3 wat = vec3(0.0016, 0.0028, 0.006) + vec3(1.0, 0.62, 0.3) * 0.25 * ripple * mix(0.2, 1.0, near) + vec3(0.02, 0.012, 0.006) * far;',
      '  c = mix(c, wat, water * (1.0 - max(rz * avz, 0.0)));',
      '  gl_FragColor = vec4(fogit(c, vW), 1.0);'
    ].join('\n') + TAIL
  }));
  ground.rotation.x = -Math.PI / 2; scene.add(ground);

  /* ---------- clouds: low over downtown, so you come out of them almost on top of the tower ---------- */
  var CLOUD_LO = 690, CLOUD_HI = 880;
  var CC = new THREE.Vector2(-80, 1150), CR = small ? 1600 : 2000;

  var farLayers = [];
  [740, 800].forEach(function (y, i) {
    var geo = new THREE.PlaneGeometry(16000, 16000); geo.rotateX(-Math.PI / 2); geo.translate(CC.x, 0, CC.y);
    var m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: Object.assign({ seed: { value: i * 1.618 }, cc: { value: CC }, cr: { value: CR } }, U),
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: [
        'uniform float time; uniform float seed; uniform vec2 cc; uniform float cr; uniform vec3 fogColor; uniform float fogDensity; varying vec3 vW;',
        'float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
        'float noise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y); }',
        'float fbm(vec2 p){ float a = 0.5, s = 0.0; mat2 m = mat2(1.6, 1.2, -1.2, 1.6); for (int i = 0; i < 5; i++){ s += a * noise(p); p = m * p; a *= 0.5; } return s; }',
        'void main(){',
        '  float r = length(vW.xz - cc);',
        '  float edge = smoothstep(cr * 0.75, cr * 1.05, r) * smoothstep(' + (CLOUD_LO - 60) + '.0, ' + (CLOUD_LO + 30) + '.0, cameraPosition.y);',
        '  if (edge < 0.01) discard;',
        '  vec2 p = vW.xz * 0.0012 + seed + vec2(time * 0.008, time * 0.003);',
        '  float n = fbm(p) * 0.6 + fbm(p * 0.25 + 4.0) * 0.6;',
        '  float d = smoothstep(0.55, 0.72, n);',
        '  if (d < 0.01) discard;',
        '  float lit = clamp(0.5 + (n - fbm(p + vec2(-0.03, -0.08))) * 3.5, 0.0, 1.0);',
        '  vec3 c = mix(vec3(0.012, 0.015, 0.025), vec3(0.2, 0.235, 0.32), lit * 0.85);',
        '  float dc = length(vW - cameraPosition);',
        '  float fg = 1.0 - exp(-fogDensity * fogDensity * dc * dc);',
        '  gl_FragColor = vec4(mix(c, fogColor, fg), d * edge * 0.9);'
      ].join('\n') + TAIL
    }));
    m.position.y = y; m.renderOrder = 1; scene.add(m); farLayers.push(m);
  });

  var puffTex = (function () {
    var S = 256, c = document.createElement('canvas'); c.width = c.height = S * 2;
    var x = c.getContext('2d');
    for (var v = 0; v < 4; v++) {
      var ox = (v % 2) * S, oy = Math.floor(v / 2) * S;
      x.save(); x.beginPath(); x.rect(ox, oy, S, S); x.clip();
      for (var i = 0; i < 90; i++) {
        var a = rnd() * Math.PI * 2, rr = Math.pow(rnd(), 0.7) * S * 0.28;
        var px = ox + S / 2 + Math.cos(a) * rr, py = oy + S / 2 + Math.sin(a) * rr * 0.8 - S * 0.03;
        var r = S * (0.05 + rnd() * 0.16) * (1 - rr / (S * 0.45));
        var g = x.createRadialGradient(px, py, 0, px, py, r);
        var al = 0.08 + rnd() * 0.14;
        g.addColorStop(0, 'rgba(255,255,255,' + al + ')'); g.addColorStop(0.6, 'rgba(255,255,255,' + al * 0.5 + ')'); g.addColorStop(1, 'rgba(255,255,255,0)');
        x.fillStyle = g; x.beginPath(); x.arc(px, py, r, 0, Math.PI * 2); x.fill();
      }
      for (var k = 0; k < 160; k++) {
        var a2 = rnd() * Math.PI * 2, r2 = S * (0.18 + rnd() * 0.2);
        var qx = ox + S / 2 + Math.cos(a2) * r2, qy = oy + S / 2 + Math.sin(a2) * r2 * 0.8;
        var g2 = x.createRadialGradient(qx, qy, 0, qx, qy, S * 0.035);
        g2.addColorStop(0, 'rgba(255,255,255,.08)'); g2.addColorStop(1, 'rgba(255,255,255,0)');
        x.fillStyle = g2; x.beginPath(); x.arc(qx, qy, S * 0.035, 0, Math.PI * 2); x.fill();
      }
      x.restore();
    }
    var t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; return t;
  })();

  var path = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-260, 1150, 2000),
    new THREE.Vector3(-210, 1050, 1720),
    new THREE.Vector3(-140, 900, 1430),
    new THREE.Vector3(-75, 720, 1120),
    new THREE.Vector3(-25, 580, 780),
    new THREE.Vector3(0, WIN_Y + 10, 400),
    new THREE.Vector3(0, WIN_Y + 1.5, 150),
    new THREE.Vector3(0, WIN_Y, FRONT + 9),
    new THREE.Vector3(0, WIN_Y, FRONT - 2.5)
  ], false, 'centripetal', 0.5);

  var clumps = [];
  (function () {
    var nc = small ? 75 : 115;
    for (var i = 0; i < nc; i++) {
      var a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * CR * 0.95;
      clumps.push([CC.x + Math.cos(a) * r, CLOUD_LO + 10 + rnd() * 40, CC.y + Math.sin(a) * r, 150 + rnd() * 240]);
    }
    var ring = small ? 55 : 90;
    for (var q = 0; q < ring; q++) {
      var a2 = rnd() * Math.PI * 2, r2 = 700 + Math.sqrt(rnd()) * 3800, x2 = Math.cos(a2) * r2, z2 = Math.sin(a2) * r2;
      if (Math.hypot(x2 - CC.x, z2 - CC.y) < CR * 0.8) continue;
      clumps.push([x2, CLOUD_LO + rnd() * 50, z2, 300 + rnd() * 280]);
    }
    var tmp = new THREE.Vector3();
    for (var s = 0.04; s < 0.5; s += 0.03) {
      path.getPointAt(s, tmp);
      if (tmp.y < CLOUD_LO + 40 || tmp.y > CLOUD_HI + 80) continue;
      clumps.push([tmp.x + (rnd() - 0.5) * 140, CLOUD_LO + 15 + rnd() * 25, tmp.z + (rnd() - 0.5) * 110, 200 + rnd() * 140]);
    }
  })();

  var puffs = [];
  clumps.forEach(function (cl) {
    var n = Math.round((small ? 14 : 20) + cl[3] / 30);
    for (var i = 0; i < n; i++) {
      var dx = gauss() * cl[3] * 0.55, dz = gauss() * cl[3] * 0.45;
      var rr = Math.sqrt(dx * dx + dz * dz) / cl[3];
      var dy = Math.abs(gauss()) * cl[3] * 0.33 * Math.max(0.15, 1 - rr * 0.7);
      var size = cl[3] * (0.5 + rnd() * 0.45) * (1 - Math.min(0.5, rr * 0.3));
      var hgt = dy / (cl[3] * 0.6);
      var toMoon = (dx * MOON.x + dz * MOON.z) / (cl[3] * 0.6 + 1);
      var shade = Math.min(1, Math.max(0, 0.22 + hgt * 0.75 + toMoon * 0.25));
      puffs.push([cl[0] + dx, cl[1] + dy + size * 0.18, cl[2] + dz, size, rnd() * 6.28, shade, Math.floor(rnd() * 4)]);
    }
  });
  var NP = puffs.length;
  var pGeo = new THREE.InstancedBufferGeometry();
  var quad = new THREE.PlaneGeometry(1, 1);
  pGeo.index = quad.index; pGeo.setAttribute('position', quad.getAttribute('position')); pGeo.setAttribute('uv', quad.getAttribute('uv'));
  var aP = new Float32Array(NP * 3), aS = new Float32Array(NP * 4);
  var atP = new THREE.InstancedBufferAttribute(aP, 3), atS = new THREE.InstancedBufferAttribute(aS, 4);
  atP.setUsage(THREE.DynamicDrawUsage); atS.setUsage(THREE.DynamicDrawUsage);
  pGeo.setAttribute('iPos', atP); pGeo.setAttribute('iData', atS);
  pGeo.instanceCount = NP;
  var puffMesh = new THREE.Mesh(pGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: Object.assign({ map: { value: puffTex } }, U),
    vertexShader: [
      'attribute vec3 iPos; attribute vec4 iData;',
      'varying vec2 vUv; varying float vShade; varying float vA; varying vec3 vW; varying vec2 vOff; varying float vBelow;',
      'void main(){',
      '  vBelow = smoothstep(0.03, 0.35, normalize(iPos - cameraPosition).y);',
      '  vec3 R = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);',
      '  vec3 Up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);',
      '  float c = cos(iData.y), s = sin(iData.y);',
      '  vec2 q = vec2(c * position.x - s * position.y, s * position.x + c * position.y);',
      '  vec3 w = iPos + (R * q.x + Up * q.y) * iData.x;',
      '  float d = distance(iPos, cameraPosition);',
      '  vA = smoothstep(iData.x * 0.25, iData.x * 0.95, d);',
      '  vUv = uv; vShade = iData.z; vW = w;',
      '  vOff = vec2(mod(iData.w, 2.0), floor(iData.w / 2.0)) * 0.5;',
      '  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);',
      '}'
    ].join('\n'),
    fragmentShader: [
      'uniform sampler2D map; uniform vec3 fogColor; uniform float fogDensity;',
      'varying vec2 vUv; varying float vShade; varying float vA; varying vec3 vW; varying vec2 vOff; varying float vBelow;',
      'void main(){',
      '  vec4 t = texture2D(map, vOff + vUv * 0.5);',
      '  float a = t.a * vA * 1.35;',
      '  if (a < 0.004) discard;',
      '  float lum = clamp(vShade * mix(0.5, 1.2, vUv.y) * (0.75 + 0.5 * t.a), 0.0, 1.2);',
      '  vec3 c = mix(vec3(0.018, 0.022, 0.036), vec3(0.24, 0.28, 0.38), lum);',
      '  c *= mix(1.0, 0.2 + 0.14 * vUv.y, vBelow);',
      '  c += vec3(0.05, 0.028, 0.012) * (1.0 - vUv.y) * (1.0 - vShade) + vec3(0.045, 0.026, 0.012) * vBelow * (0.5 + 0.5 * (1.0 - vUv.y));',
      '  float dc = length(vW - cameraPosition);',
      '  float fg = 1.0 - exp(-fogDensity * fogDensity * dc * dc);',
      '  gl_FragColor = vec4(mix(c, fogColor, fg), clamp(a, 0.0, 1.0));'
    ].join('\n') + TAIL
  }));
  puffMesh.frustumCulled = false; puffMesh.renderOrder = 2; scene.add(puffMesh);
  var order = new Uint32Array(NP), depth = new Float32Array(NP);
  for (var oi = 0; oi < NP; oi++) order[oi] = oi;
  var fwd = new THREE.Vector3();
  function sortPuffs() {
    camera.getWorldDirection(fwd);
    var cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
    for (var i = 0; i < NP; i++) { var p = puffs[i]; depth[i] = (p[0] - cx) * fwd.x + (p[1] - cy) * fwd.y + (p[2] - cz) * fwd.z; }
    var arr = Array.prototype.slice.call(order);
    arr.sort(function (a, b) { return depth[b] - depth[a]; });
    for (var k = 0; k < NP; k++) {
      var q = puffs[arr[k]];
      aP[k * 3] = q[0]; aP[k * 3 + 1] = q[1]; aP[k * 3 + 2] = q[2];
      aS[k * 4] = q[3]; aS[k * 4 + 1] = q[4]; aS[k * 4 + 2] = q[5]; aS[k * 4 + 3] = q[6];
    }
    atP.needsUpdate = true; atS.needsUpdate = true;
  }

  /* ---------- camera ---------- */
  var pos = new THREE.Vector3(), look = new THREE.Vector3(), ahead = new THREE.Vector3(), tgt = new THREE.Vector3();
  var dir0 = new THREE.Vector3(-0.1, -0.3, -1).normalize(), WIN = new THREE.Vector3(0, WIN_Y, FRONT), THRU = new THREE.Vector3(0, WIN_Y, -2000);
  var sm = function (a, b, x) { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  var ease = function (t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
  var lerp = function (a, b, t) { return a + (b - a) * t; };

  function resize() {
    var w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    renderer.setSize(w, h, false);
    composer.setPixelRatio(DPR); composer.setSize(w, h);
    camera.aspect = w / h; camera.fov = w / h < 0.8 ? 64 : 48; camera.updateProjectionMatrix();
  }
  resize();
  camera.position.set(0, WIN_Y, FRONT + 40); camera.lookAt(WIN); camera.updateMatrixWorld();
  office.visible = true; renderer.shadowMap.needsUpdate = true;
  try { renderer.compileAsync(scene, camera).catch(function () {}); } catch (e) {}

  var lastSort = -1e9;
  function draw(now) {
    var y = camera.position.y;
    sky.position.copy(camera.position); stars.position.copy(camera.position);
    var wo = sm(CLOUD_LO + 25, CLOUD_LO + 110, y) * (1 - sm(CLOUD_HI - 140, CLOUD_HI - 40, y));
    U.whiteout.value = wo * 0.55;
    U.fogColor.value.copy(FOG).lerp(MIST, wo * 0.8);
    U.fogDensity.value = lerp(FOG_D, 0.0024, wo);
    var near = y > CLOUD_LO - 220;
    farLayers[0].visible = farLayers[1].visible = y > CLOUD_LO - 70;
    if (near || now - lastSort > 180) { sortPuffs(); lastSort = now; }
    var close = camera.position.distanceTo(WIN) < 700;
    if (close && !office.visible) renderer.shadowMap.needsUpdate = true;
    office.visible = close; U.hole.value = close ? 1 : 0;
    beacon.visible = (now % 1800) < 900;
    composer.render();
  }

  function render(t, now) {
    U.time.value = now / 1000;
    t = Math.min(1, Math.max(0, t));
    var s = 0.88 * ease(t) + 0.12 * t;
    path.getPointAt(s, pos);
    var idle = 1 - sm(0, 0.06, t);
    pos.x += Math.sin(now / 5200) * 14 * idle; pos.y += Math.sin(now / 3700) * 5 * idle;
    path.getPointAt(Math.min(1, s + 0.05), ahead);
    tgt.copy(pos).addScaledVector(dir0, 1500);
    look.copy(tgt).lerp(ahead, sm(0.05, 0.38, s)).lerp(WIN, sm(0.6, 0.86, s)).lerp(THRU, sm(0.93, 0.99, s));
    camera.position.copy(pos);
    camera.lookAt(look);
    camera.rotateZ(Math.sin(Math.min(1, s / 0.8) * Math.PI) * -0.06 + Math.sin(now / 6100) * 0.008 * idle);
    draw(now);
  }

  function inside(now) {
    U.time.value = now / 1000;
    camera.position.set(0, WIN_Y + 0.2, FRONT + 1);
    camera.lookAt(0, WIN_Y + 0.2 + Math.tan(-0.3) * 50, FRONT + 51);
    draw(now);
  }

  return { render: render, inside: inside, resize: resize };
}
