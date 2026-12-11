/* ============================================================
   THE CHEESE SWEATS — a spelunking descent
   three.js · browser game · part 00: boot & rendering core
   ============================================================ */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/* ---------- tiny helpers ---------- */
const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const smoothstep = THREE.MathUtils.smoothstep;
const rand = (a, b) => a + Math.random() * (b - a);
const TAU = Math.PI * 2;
const $ = (id) => document.getElementById(id);

function fatal(msg) {
  const el = $('fatal');
  const m = $('fatalMsg');
  if (el) el.style.display = 'flex';
  if (m) m.textContent = msg;
}

/* ---------- deterministic value noise ---------- */
function ihash(x, y, z) {
  let n = x * 1619 + y * 31337 + z * 6971 + 1013;
  n = (n << 13) ^ n;
  return 1.0 - ((n * (n * n * 15731 + 789221) + 1376312581) & 0x7fffffff) / 1073741824.0;
}
function vnoise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const n000 = ihash(xi, yi, zi), n100 = ihash(xi + 1, yi, zi);
  const n010 = ihash(xi, yi + 1, zi), n110 = ihash(xi + 1, yi + 1, zi);
  const n001 = ihash(xi, yi, zi + 1), n101 = ihash(xi + 1, yi + 1, zi + 1);
  const n011 = ihash(xi, yi + 1, zi + 1), n111 = ihash(xi + 1, yi + 1, zi + 1);
  const x00 = lerp(n000, n100, u), x10 = lerp(n010, n110, u);
  const x01 = lerp(n001, n101, u), x11 = lerp(n011, n111, u);
  return lerp(lerp(x00, x10, v), lerp(x01, x11, v), w);
}
function fbm(x, y, z) {
  return 0.55 * vnoise(x, y, z) +
         0.30 * vnoise(x * 2.13 + 11, y * 2.13 + 11, z * 2.13 + 11) +
         0.15 * vnoise(x * 4.7 + 29, y * 4.7 + 29, z * 4.7 + 29);
}

/* ---------- global game state ---------- */
let state = 'title';            // title | playing | paused | celebrating | ended
let score = 0, cheesePts = 0, sweat = 0, peakMult = 1;
let cheeseEaten = 0, combo = 0, comboTimer = 0;
let elapsed = 0, shake = 0, muted = false;
let celebT = 0, nextLyric = 0;
const keys = Object.create(null);

/* ---------- renderer / scene / camera ---------- */
let renderer, scene, camera, composer, bloomPass;

function initRenderer() {
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.25;
  $('app').appendChild(renderer.domElement);

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x07050d);
  scene.fog = new THREE.FogExp2(0x0a0714, 0.02);

  camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.1, 320);

  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.65, 0.6, 0.62);
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);
  });
}

function initLights() {
  scene.add(new THREE.AmbientLight(0x2a2438, 1.1));
  scene.add(new THREE.HemisphereLight(0x3a3450, 0x1a1208, 0.7));
  // soft fill so the spelunker's back and nearby rock never go pure black
  const camFill = new THREE.PointLight(0xffe0b0, 4, 12, 1.6);
  camera.add(camFill);
  scene.add(camera);
}