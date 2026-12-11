import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// ---------------------------------------------------------------------------
// Physical / numerical constants (scene units: 1 unit ≈ 1 m · scale)
// ---------------------------------------------------------------------------
const C = 20;               // speed of sound in scene units per second
const SOUND_MS = 343;       // for the readout only
const R_MAX = 120;          // wavefronts are dropped beyond this radius
const T_MAX = R_MAX / C;    // max pulse age kept (6 s)
const DT_EMIT = 0.1;        // pulse emission interval
const MAX_EM = 64;          // >= T_MAX / DT_EMIT
const SHELL_EVERY = 3;      // draw a wavefront for every n-th pulse
const RAY_EVERY = 4;        // draw rays for every n-th pulse
const MACH_MAX = 3;
const ACCEL = 0.7;          // Mach per second the engine can change

// ---------------------------------------------------------------------------
// Renderer, scene, camera, controls
// ---------------------------------------------------------------------------
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x070b12);
scene.fog = new THREE.Fog(0x070b12, 220, 420);

const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 2000);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.screenSpacePanning = true;
controls.maxDistance = 600;
controls.minDistance = 8;

const VIEWS = {
  physical:  { pos: new THREE.Vector3(55, 60, 105), target: new THREE.Vector3(-20, 0, 0) },
  spacetime: { pos: new THREE.Vector3(30, 20, 190), target: new THREE.Vector3(-40, -45, 0) },
};
const Y_AXIS = new THREE.Vector3(0, 1, 0);
let camYaw = 0;                    // heading the camera presets are currently rotated to
function setView(name) {
  camera.position.copy(VIEWS[name].pos).applyAxisAngle(Y_AXIS, camYaw);
  controls.target.copy(VIEWS[name].target).applyAxisAngle(Y_AXIS, camYaw);
  controls.update();
}
setView('physical');
// the camera turns with the jet's heading so the view stays "behind the wing"
function followHeading(yaw) {
  const d = yaw - camYaw;
  if (Math.abs(d) < 1e-7) return;
  camera.position.applyAxisAngle(Y_AXIS, d);
  controls.target.applyAxisAngle(Y_AXIS, d);
  camYaw = yaw;
}

scene.add(new THREE.HemisphereLight(0xbfd7ff, 0x1a1410, 1.1));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(30, 60, 25);
scene.add(sun);

// ---------------------------------------------------------------------------
// Fighter jet (built from primitives, nose points to +x)
// ---------------------------------------------------------------------------
function buildJet() {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x9aa6b4, metalness: 0.55, roughness: 0.38 });
  const dark  = new THREE.MeshStandardMaterial({ color: 0x343b45, metalness: 0.7, roughness: 0.45 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x1b2b44, metalness: 0.9, roughness: 0.08, emissive: 0x0a1a33 });

  const fus = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.72, 7, 24), metal);
  fus.rotation.z = -Math.PI / 2; g.add(fus);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.55, 2.8, 24), metal);
  nose.rotation.z = -Math.PI / 2; nose.position.x = 3.5 + 1.4; g.add(nose);

  const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.55, 0.9, 24, 1, true), dark);
  nozzle.rotation.z = -Math.PI / 2; nozzle.position.x = -3.95; g.add(nozzle);

  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.5, 20, 14), glass);
  canopy.scale.set(2.0, 0.85, 0.75); canopy.position.set(2.3, 0.45, 0); g.add(canopy);

  // intakes
  for (const s of [-1, 1]) {
    const intake = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.55, 0.45), dark);
    intake.position.set(0.4, -0.15, s * 0.78); g.add(intake);
  }

  const flat = (pts, depth) => {
    const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
    const geo = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false });
    geo.translate(0, 0, -depth / 2);
    return geo;
  };
  // delta wing (shape in x/y, rotated to x/z)
  const wing = new THREE.Mesh(flat([[1.8, 0], [-2.4, 4.6], [-3.3, 4.6], [-3.0, 0], [-3.3, -4.6], [-2.4, -4.6]], 0.14), metal);
  wing.rotation.x = Math.PI / 2; wing.position.y = -0.1; g.add(wing);
  // horizontal stabiliser
  const stab = new THREE.Mesh(flat([[-2.6, 0], [-3.9, 2.1], [-4.4, 2.1], [-4.2, 0], [-4.4, -2.1], [-3.9, -2.1]], 0.1), metal);
  stab.rotation.x = Math.PI / 2; stab.position.y = 0.05; g.add(stab);
  // twin canted tail fins
  for (const s of [-1, 1]) {
    const fin = new THREE.Mesh(flat([[-1.7, 0], [-3.5, 2.5], [-4.0, 2.5], [-3.8, 0]], 0.1), metal);
    fin.position.set(0, 0.35, s * 0.55); fin.rotation.x = s * 0.25; g.add(fin);
  }
  // afterburner flame
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xff8a3a, transparent: true, opacity: 0.85,
    blending: THREE.AdditiveBlending, depthWrite: false });
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1, 20, 1, true), flameMat);
  flame.rotation.z = Math.PI / 2;  // apex points to -x
  const flameCore = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1, 16, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xbfe0ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
  flameCore.rotation.z = Math.PI / 2;
  const flameGroup = new THREE.Group();
  flameGroup.add(flame, flameCore);
  flameGroup.position.x = -4.4;
  g.add(flameGroup);
  g.userData.flame = flameGroup;
  return g;
}
const jet = buildJet();
scene.add(jet);

// ---------------------------------------------------------------------------
// Pressure field slice: superposition of retarded Green's functions
//   p(x,t) = Σ_k f(|x − x_k| − c (t − τ_k)) / (4π|x − x_k|)
// evaluated per pixel on the horizontal plane through the jet.
// ---------------------------------------------------------------------------
const emUniform = Array.from({ length: MAX_EM }, () => new THREE.Vector4());
// Shared GLSL: uEm[i] = (emission point relative to the jet, age). Used by the
// slice and by both 3-D volume bakes.
const PRESSURE_GLSL = /* glsl */`
  uniform vec4 uEm[${MAX_EM}];
  uniform int uCount;
  uniform float uC, uW;
  float pressureAt(vec3 q) {
    float p = 0.0;
    for (int i = 0; i < ${MAX_EM}; i++) {
      if (i >= uCount) break;
      vec4 e = uEm[i];
      float r = length(q - e.xyz);
      float s = (r - uC * e.w) / uW;           // distance from the characteristic surface
      if (abs(s) < 4.0) {
        float pulse = 2.33 * s * exp(-s * s);   // N-wave-like pulse (compression leads)
        p += pulse * 10.0 / (r + 10.0);         // geometric spreading ~ 1/r (regularised)
      }
    }
    return p;
  }`;
const fieldUniforms = () => ({ uEm: { value: emUniform }, uCount: { value: 0 }, uC: { value: C }, uW: { value: 0.85 } });

const fieldMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide,
  uniforms: { ...fieldUniforms(), uGain: { value: 1.4 }, uOpacity: { value: 1 }, uRmax: { value: R_MAX } },
  vertexShader: /* glsl */`
    varying vec2 vP;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vP = wp.xz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }`,
  fragmentShader: /* glsl */`
    ${PRESSURE_GLSL}
    uniform float uGain, uOpacity, uRmax;
    varying vec2 vP;
    void main() {
      float p = pressureAt(vec3(vP.x, 0.0, vP.y));
      float v = tanh(p * uGain);
      vec3 hot = vec3(1.0, 0.42, 0.24), cold = vec3(0.30, 0.55, 1.0);
      vec3 col = v > 0.0 ? hot : cold;
      float d = length(vP);
      float edge = 1.0 - smoothstep(uRmax * 0.85, uRmax * 1.05, d);
      float a = (abs(v) * 0.9 + 0.035) * edge * uOpacity;
      gl_FragColor = vec4(mix(vec3(0.12, 0.16, 0.24), col, min(abs(v) * 1.5, 1.0)), a);
    }`,
});
const field = new THREE.Mesh(new THREE.PlaneGeometry(2 * R_MAX + 20, 2 * R_MAX + 20, 1, 1), fieldMat);
field.rotation.x = -Math.PI / 2;
field.renderOrder = 1;
scene.add(field);

// ---------------------------------------------------------------------------
// 3-D pressure volume.
// Straight flight: every source lies on the flight axis, so p only depends on
// (distance along the axis, distance from it); pass 1 bakes that into a sharp
// 2-D texture. Curved flight: pass 1 bakes a coarser 3-D grid instead, stored as
// slices tiled in a 2-D atlas. Pass 2 raymarches a sphere around the jet.
// ---------------------------------------------------------------------------
const VOL_R = R_MAX * 1.05;
const VOL_X0 = -VOL_R, VOL_X1 = VOL_R;
const VN = 128, VTX = 16, VTY = 8;          // 128³ voxels in 16 × 8 tiles
const rtOpts = {
  type: THREE.HalfFloatType, format: THREE.RGBAFormat,
  minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false,
};
const bakeRT = new THREE.WebGLRenderTarget(1024, 512, rtOpts);
const atlasRT = new THREE.WebGLRenderTarget(VN * VTX, VN * VTY, rtOpts);
const flightAxis = new THREE.Vector3(1, 0, 0);
const axisPerp = new THREE.Vector3(0, 0, 1);
const bakeVS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const bakeMat = new THREE.ShaderMaterial({
  uniforms: { ...fieldUniforms(), uX: { value: new THREE.Vector2(VOL_X0, VOL_X1) }, uRho: { value: VOL_R },
    uAxis: { value: flightAxis }, uPerp: { value: axisPerp } },
  vertexShader: bakeVS,
  fragmentShader: /* glsl */`
    ${PRESSURE_GLSL}
    uniform vec2 uX; uniform float uRho; uniform vec3 uAxis, uPerp;
    varying vec2 vUv;
    void main() {
      vec3 q = mix(uX.x, uX.y, vUv.x) * uAxis + vUv.y * uRho * uPerp;
      gl_FragColor = vec4(pressureAt(q), 0.0, 0.0, 1.0);
    }`,
});
const atlasMat = new THREE.ShaderMaterial({
  uniforms: { ...fieldUniforms(), uR: { value: VOL_R } },
  vertexShader: bakeVS,
  fragmentShader: /* glsl */`
    ${PRESSURE_GLSL}
    uniform float uR;
    void main() {
      vec2 px = floor(gl_FragCoord.xy);
      vec2 tile = floor(px / ${VN}.0), cell = px - tile * ${VN}.0;
      vec3 g = vec3(cell, tile.y * ${VTX}.0 + tile.x);
      vec3 q = ((g + 0.5) / ${VN}.0 * 2.0 - 1.0) * uR;
      gl_FragColor = vec4(pressureAt(q), 0.0, 0.0, 1.0);
    }`,
});
atlasMat.uniforms.uW.value = 1.6;           // voxels are ~2 units: widen the pulse so it doesn't alias
for (const m of [bakeMat, atlasMat]) {
  m.uniforms.uEm = fieldMat.uniforms.uEm;
  m.uniforms.uCount = fieldMat.uniforms.uCount;
}
const bakeScene = new THREE.Scene();
const bakeQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bakeMat);
bakeQuad.frustumCulled = false;
bakeScene.add(bakeQuad);
const bakeCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

const volumeMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, depthTest: false, side: THREE.BackSide,
  uniforms: {
    uTex: { value: bakeRT.texture }, uAtlas: { value: atlasRT.texture }, uUseAtlas: { value: false },
    uX: { value: new THREE.Vector2(VOL_X0, VOL_X1) }, uAxis: { value: flightAxis },
    uR: { value: VOL_R }, uRmax: { value: R_MAX },
    uGain: { value: 1.4 }, uOpacity: { value: 1 }, uDensity: { value: 0.18 },
  },
  vertexShader: /* glsl */`
    varying vec3 vW;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vW = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }`,
  fragmentShader: /* glsl */`
    uniform sampler2D uTex, uAtlas;
    uniform bool uUseAtlas;
    uniform vec2 uX;
    uniform vec3 uAxis;
    uniform float uR, uRmax, uGain, uOpacity, uDensity;
    varying vec3 vW;
    const int STEPS = 220;
    const float N = ${VN}.0;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    vec2 tileUV(float k, vec2 xy) {
      vec2 tile = vec2(mod(k, ${VTX}.0), floor(k / ${VTX}.0));
      return (tile * N + xy + 0.5) / vec2(${VN * VTX}.0, ${VN * VTY}.0);
    }
    float sampleP(vec3 p) {
      if (uUseAtlas) {                          // trilinear: bilinear in a slice, lerp between slices
        vec3 g = clamp((p / uR * 0.5 + 0.5) * N - 0.5, 0.0, N - 1.0);
        float k = floor(g.z);
        float a = texture2D(uAtlas, tileUV(k, g.xy)).r;
        float b = texture2D(uAtlas, tileUV(min(k + 1.0, N - 1.0), g.xy)).r;
        return mix(a, b, g.z - k);
      }
      float s = dot(p, uAxis);
      vec2 uv = vec2((s - uX.x) / (uX.y - uX.x), length(p - s * uAxis) / uR);
      return texture2D(uTex, uv).r;
    }
    void main() {
      vec3 ro = cameraPosition;
      vec3 rd = normalize(vW - ro);
      // ray / sphere (centred on the jet at the origin)
      float b = dot(ro, rd), c = dot(ro, ro) - uR * uR, h = b * b - c;
      if (h <= 0.0) discard;
      h = sqrt(h);
      float t0 = max(-b - h, 0.0), t1 = -b + h;
      if (t1 <= t0) discard;
      float dt = (t1 - t0) / float(STEPS);
      float t = t0 + dt * hash(gl_FragCoord.xy);   // jitter hides banding
      vec3 hot = vec3(1.0, 0.42, 0.24), cold = vec3(0.30, 0.55, 1.0);
      vec4 acc = vec4(0.0);
      for (int i = 0; i < STEPS; i++) {
        vec3 p = ro + rd * t;
        t += dt;
        float d = length(p);
        float v = tanh(sampleP(p) * uGain);
        float edge = 1.0 - smoothstep(uRmax * 0.85, uRmax * 1.05, d);
        float k = smoothstep(0.1, 0.8, abs(v)) * edge;
        float a = 1.0 - exp(-k * uDensity * dt);
        vec3 col = (v > 0.0 ? hot : cold) * (0.55 + 0.9 * abs(v));
        acc.rgb += (1.0 - acc.a) * a * col;
        acc.a += (1.0 - acc.a) * a;
        if (acc.a > 0.97) break;
      }
      if (acc.a < 0.002) discard;
      gl_FragColor = vec4(acc.rgb / acc.a, acc.a * uOpacity);
    }`,
});
const volume = new THREE.Mesh(new THREE.SphereGeometry(VOL_R + 1, 48, 32), volumeMat);
volume.renderOrder = 1;
volume.frustumCulled = false;
scene.add(volume);

// ---------------------------------------------------------------------------
// Ground grid that scrolls backwards (we ride along with the jet)
// ---------------------------------------------------------------------------
const groundMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  uniforms: { uOff: { value: new THREE.Vector2() }, uOpacity: { value: 1 } },
  vertexShader: `varying vec2 vW; void main(){ vec4 wp = modelMatrix*vec4(position,1.0); vW = wp.xz; gl_Position = projectionMatrix*viewMatrix*wp; }`,
  fragmentShader: `
    varying vec2 vW; uniform vec2 uOff; uniform float uOpacity;
    void main(){
      vec2 p = (vW + uOff) / 10.0;
      vec2 g = abs(fract(p - 0.5) - 0.5) / fwidth(p);
      float l = 1.0 - min(min(g.x, g.y), 1.0);
      float fade = 1.0 - smoothstep(70.0, 170.0, length(vW));
      gl_FragColor = vec4(0.33, 0.43, 0.58, l * 0.32 * fade * uOpacity);
    }`,
});
const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), groundMat);
ground.rotation.x = -Math.PI / 2;
const GROUND_Y = -45;                 // world height of the ground; the jet starts at y = 0
ground.position.y = GROUND_Y;
scene.add(ground);

// ---------------------------------------------------------------------------
// Wavefront shells (physical view) and characteristic cones (spacetime view)
// ---------------------------------------------------------------------------
function rimMaterial(color) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: 0.5 } },
    vertexShader: `
      varying vec3 vN; varying vec3 vV;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uColor; uniform float uOpacity;
      varying vec3 vN; varying vec3 vV;
      void main(){
        float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
        float a = uOpacity * (0.06 + 0.94 * pow(f, 3.0));
        gl_FragColor = vec4(uColor, a);
      }`,
  });
}
const sphereGeo = new THREE.SphereGeometry(1, 48, 32);
const coneGeo = new THREE.ConeGeometry(1, 1, 64, 1, true);
coneGeo.rotateX(Math.PI);          // apex down
coneGeo.translate(0, -0.5, 0);     // base at y = 0, apex at y = -1
const N_SHELL = Math.ceil(MAX_EM / SHELL_EVERY) + 1;
const shells = [], cones = [];
for (let i = 0; i < N_SHELL; i++) {
  const s = new THREE.Mesh(sphereGeo, rimMaterial(0x6fd8ff)); s.visible = false; s.renderOrder = 2;
  const c = new THREE.Mesh(coneGeo, rimMaterial(0x6fd8ff));   c.visible = false; c.renderOrder = 2;
  shells.push(s); cones.push(c); scene.add(s, c);
}

// ---------------------------------------------------------------------------
// Characteristic rays: straight lines x = x_k + c (t − τ_k) n from each emission
// ---------------------------------------------------------------------------
const N_RAY_EM = Math.ceil(MAX_EM / RAY_EVERY) + 1;
const MAX_DIRS = 32 + 8;
const rayPos = new Float32Array(N_RAY_EM * MAX_DIRS * 2 * 3);
const rayCol = new Float32Array(N_RAY_EM * MAX_DIRS * 2 * 3);
const rayGeo = new THREE.BufferGeometry();
rayGeo.setAttribute('position', new THREE.BufferAttribute(rayPos, 3).setUsage(THREE.DynamicDrawUsage));
rayGeo.setAttribute('color', new THREE.BufferAttribute(rayCol, 3).setUsage(THREE.DynamicDrawUsage));
const rays = new THREE.LineSegments(rayGeo, new THREE.LineBasicMaterial({
  vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
rays.frustumCulled = false; rays.renderOrder = 3;
scene.add(rays);

const tipPos = new Float32Array(N_RAY_EM * MAX_DIRS * 3);
const tipCol = new Float32Array(N_RAY_EM * MAX_DIRS * 3);
const tipGeo = new THREE.BufferGeometry();
tipGeo.setAttribute('position', new THREE.BufferAttribute(tipPos, 3).setUsage(THREE.DynamicDrawUsage));
tipGeo.setAttribute('color', new THREE.BufferAttribute(tipCol, 3).setUsage(THREE.DynamicDrawUsage));
const tips = new THREE.Points(tipGeo, new THREE.PointsMaterial({
  size: 0.9, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
tips.frustumCulled = false; tips.renderOrder = 3;
scene.add(tips);

let dirs = [];
function buildDirs(n) {
  dirs = [];
  for (let i = 0; i < n; i++) {                      // horizontal fan (lies in the field slice)
    const a = (i / n) * Math.PI * 2;
    dirs.push({ x: Math.cos(a), y: 0, z: Math.sin(a), vertical: false });
  }
  const nv = Math.max(4, Math.round(n / 4));          // vertical fan to show the 3-D nature
  for (let i = 0; i < nv; i++) {
    const a = ((i + 0.5) / nv) * Math.PI * 2;
    if (Math.abs(Math.sin(a)) < 0.2) continue;
    dirs.push({ x: Math.cos(a), y: Math.sin(a), z: 0, vertical: true });
  }
}
buildDirs(16);

// flight path / worldline through the emission points
const pathPos = new Float32Array((MAX_EM + 1) * 3);
const pathGeo = new THREE.BufferGeometry();
pathGeo.setAttribute('position', new THREE.BufferAttribute(pathPos, 3).setUsage(THREE.DynamicDrawUsage));
const path = new THREE.Line(pathGeo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 }));
path.frustumCulled = false;
const pathDots = new THREE.Points(pathGeo, new THREE.PointsMaterial({ color: 0xffe2a8, size: 0.7, transparent: true, opacity: 0.8 }));
pathDots.frustumCulled = false;
scene.add(path, pathDots);

// ---------------------------------------------------------------------------
// Theoretical (steady-state) Mach cone, half-angle μ = asin(1/M)
// ---------------------------------------------------------------------------
const machGeo = new THREE.ConeGeometry(1, 1, 96, 1, true);
machGeo.translate(0, -0.5, 0);     // apex at origin, opening towards −y
machGeo.rotateZ(-Math.PI / 2);     // −y → −x : opens behind the jet
const machMat = rimMaterial(0xff7a4a);
const machCone = new THREE.Mesh(machGeo, machMat);
machCone.renderOrder = 2;
scene.add(machCone);
const machEdgeGeo = new THREE.BufferGeometry().setFromPoints([
  new THREE.Vector3(0, 0, 0), new THREE.Vector3(-1, 1, 0), new THREE.Vector3(0, 0, 0), new THREE.Vector3(-1, -1, 0),
  new THREE.Vector3(0, 0, 0), new THREE.Vector3(-1, 0, 1), new THREE.Vector3(0, 0, 0), new THREE.Vector3(-1, 0, -1),
]);
const machEdges = new THREE.LineSegments(machEdgeGeo, new THREE.LineDashedMaterial({
  color: 0xff8a63, dashSize: 2, gapSize: 1.5, transparent: true, opacity: 0.9 }));
machEdges.computeLineDistances();
scene.add(machEdges);

// ---------------------------------------------------------------------------
// Spacetime labels (time axis runs downward into the past)
// ---------------------------------------------------------------------------
function makeLabel(text, color = '#cfe3ff', h = 3) {
  const cv = document.createElement('canvas');
  const ctx = cv.getContext('2d');
  const fs = 56, font = `600 ${fs}px ui-sans-serif, system-ui, sans-serif`;
  ctx.font = font;
  cv.width = Math.ceil(ctx.measureText(text).width + 24); cv.height = Math.ceil(fs * 1.35);
  ctx.font = font; ctx.fillStyle = color; ctx.textBaseline = 'middle';
  ctx.fillText(text, 12, cv.height / 2);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false }));
  spr.scale.set(h * cv.width / cv.height, h, 1);
  spr.center.set(0, 0.5);
  spr.renderOrder = 10;
  return spr;
}
const timeLabels = [];
for (let s = 0; s <= Math.floor(T_MAX); s++) {
  const l = makeLabel(s === 0 ? 'now  (t)' : `t − ${s} s`, s === 0 ? '#ffcf6b' : '#9fb3cf');
  l.userData.age = s; timeLabels.push(l); scene.add(l);
}
const axisLabel = makeLabel('time ↓ past  ·  cones = characteristic surfaces', '#6fd8ff', 3.2);
scene.add(axisLabel);

// ---------------------------------------------------------------------------
// Simulation state
// ---------------------------------------------------------------------------
// Flight: attitude is yaw ψ (heading), pitch θ, bank φ (Euler order YZX, nose = +x).
// Banking produces a coordinated turn; the stick returns bank to level when released.
const PITCH_RATE = 0.7;               // rad/s
const PITCH_MAX = 1.2;                // ≈ 70°
const BANK_MAX = 1.2;
const BANK_RATE = 2.2;
const TURN_K = 0.25;                  // ψ̇ = −k · tan φ
const ALT_MIN = GROUND_Y + 6, ALT_MAX = 140;
const state = {
  t: 0, X: 0, M: 0.6, target: 0.6, lastEmit: 0, k: 0,
  P: new THREE.Vector3(), yaw: 0, pitch: 0, bank: 0, leveling: false,
  paused: false, timeScale: 1, morph: 0, morphTarget: 0,
  fieldMode: 'slice',
  show: { field: true, shells: true, rays: true, cone: true, ground: true },
};
// { x: distance flown (along-track), p: world position, t: emission time, k: index }
const emissions = [];
const keys = new Set();
const vDir = new THREE.Vector3(1, 0, 0);
function headingDir(out, yaw, pitch) {
  return out.set(Math.cos(pitch) * Math.cos(yaw), Math.sin(pitch), -Math.cos(pitch) * Math.sin(yaw));
}

function fly(dt) {
  const pitchIn = (keys.has('KeyS') ? 1 : 0) - (keys.has('KeyW') ? 1 : 0);   // S pulls the nose up
  const bankIn = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
  if (pitchIn) state.leveling = false;
  let pr = pitchIn * PITCH_RATE;
  if (state.leveling) pr = THREE.MathUtils.clamp(-state.pitch * 2, -PITCH_RATE, PITCH_RATE);
  // keep clear of the ground and the ceiling
  const alt = state.P.y;
  if (alt < ALT_MIN + 12 && state.pitch < 0) pr = Math.max(pr, -state.pitch * (1 - (alt - ALT_MIN) / 12) * 4);
  if (alt > ALT_MAX - 12 && state.pitch > 0) pr = Math.min(pr, -state.pitch * (1 - (ALT_MAX - alt) / 12) * 4);
  state.pitch = THREE.MathUtils.clamp(state.pitch + pr * dt, -PITCH_MAX, PITCH_MAX);
  const bankTarget = bankIn * BANK_MAX;
  state.bank += THREE.MathUtils.clamp(bankTarget - state.bank, -BANK_RATE * dt, BANK_RATE * dt);
  state.yaw -= TURN_K * Math.tan(state.bank) * dt;
}

function step(dt) {
  const dM = THREE.MathUtils.clamp(state.target - state.M, -ACCEL * dt, ACCEL * dt);
  state.M += dM;
  fly(dt);
  const v = state.M * C;
  headingDir(vDir, state.yaw, state.pitch);
  state.X += v * dt;
  state.P.addScaledVector(vDir, v * dt);
  state.P.y = THREE.MathUtils.clamp(state.P.y, ALT_MIN, ALT_MAX);
  state.t += dt;
  while (state.t - state.lastEmit >= DT_EMIT) {
    state.lastEmit += DT_EMIT;
    const back = v * (state.t - state.lastEmit);
    emissions.push({ x: state.X - back, p: state.P.clone().addScaledVector(vDir, -back), t: state.lastEmit, k: state.k++ });
  }
  while (emissions.length && (state.t - emissions[0].t > T_MAX || emissions.length > MAX_EM)) emissions.shift();
}

// Point on the flight path `s` units along-track from the jet (s < 0: behind),
// relative to the jet. Ahead of the jet the path is extrapolated straight.
const _ap = new THREE.Vector3();
function pathPoint(s, out = _ap) {
  if (s >= 0 || !emissions.length) return out.copy(vDir).multiplyScalar(s);
  const X = state.X;
  for (let i = emissions.length - 1; i >= 0; i--) {
    const e = emissions[i];
    const sx = e.x - X;
    if (sx <= s) {
      const nx = i + 1 < emissions.length ? emissions[i + 1] : null;
      const s1 = nx ? nx.x - X : 0;
      const f = s1 > sx ? (s - sx) / (s1 - sx) : 0;
      out.copy(e.p).sub(state.P);
      if (nx) return out.lerp(_ap2.copy(nx.p).sub(state.P), f);
      return out.lerp(_ap2.set(0, 0, 0), f);
    }
  }
  // older than the oldest pulse: continue straight back from it
  const e0 = emissions[0], e1 = emissions[1];
  out.copy(e0.p).sub(state.P);
  if (!e1) return out.addScaledVector(vDir, s - (e0.x - X));
  _ap2.copy(e0.p).sub(e1.p).normalize();
  return out.addScaledVector(_ap2, (e0.x - X) - s);
}
const _ap2 = new THREE.Vector3();
// warm up so the scene starts populated
for (let i = 0; i < T_MAX * 60; i++) step(1 / 60);

// ---------------------------------------------------------------------------
// Per-frame visual update
// ---------------------------------------------------------------------------
const tmpColor = new THREE.Color();
const _rel = new THREE.Vector3();
const _q = new THREE.Quaternion();
const X_AXIS = new THREE.Vector3(1, 0, 0);
// emission i relative to the jet, morphed: physical (x, y, z) → spacetime (x, −c·age, z)
function relPos(e, smooth, out = _rel) {
  out.copy(e.p).sub(state.P);
  out.y += (-C * (state.t - e.t) - out.y) * smooth;
  return out;
}
function updateVisuals() {
  const m = state.morph;                 // 0 = physical space, 1 = spacetime
  const smooth = m * m * (3 - 2 * m);
  const n = emissions.length;

  // field uniforms; is the recorded path still a straight line along the current heading?
  let straight = true;
  for (let i = 0; i < MAX_EM; i++) {
    if (i < n) {
      const e = emissions[i];
      _rel.copy(e.p).sub(state.P);
      emUniform[i].set(_rel.x, _rel.y, _rel.z, state.t - e.t);
      if (straight && _rel.length() < VOL_R + R_MAX) {
        const along = _rel.dot(vDir);
        if (_rel.addScaledVector(vDir, -along).lengthSq() > 0.25 * 0.25) straight = false;
      }
    }
  }
  fieldMat.uniforms.uCount.value = n;
  flightAxis.copy(vDir);
  axisPerp.crossVectors(vDir, Math.abs(vDir.y) < 0.9 ? Y_AXIS : X_AXIS).normalize();
  volumeMat.uniforms.uUseAtlas.value = !straight;
  // 3-D volume only exists in physical space; in the spacetime view fall back to the slice (the "now" plane)
  const vol = state.fieldMode === 'volume';
  fieldMat.uniforms.uOpacity.value = vol ? smooth : 1;
  field.visible = state.show.field && (!vol || smooth > 0.01);
  volumeMat.uniforms.uOpacity.value = 1 - smooth;
  volume.visible = state.show.field && vol && smooth < 0.99;

  groundMat.uniforms.uOff.value.set(state.P.x % 10, state.P.z % 10);
  groundMat.uniforms.uOpacity.value = 1 - smooth;
  ground.position.y = GROUND_Y - state.P.y;
  ground.visible = state.show.ground && smooth < 0.99;

  // shells and spacetime cones
  let si = 0;
  for (let i = n - 1; i >= 0 && si < N_SHELL; i--) {
    const e = emissions[i];
    if (e.k % SHELL_EVERY) continue;
    const age = state.t - e.t, r = C * age;
    if (r < 0.3) continue;
    const fade = Math.pow(1 - age / T_MAX, 0.8);
    const sphere = shells[si], cone = cones[si];
    const p = _rel.copy(e.p).sub(state.P);
    sphere.position.copy(p); sphere.scale.setScalar(r);
    sphere.material.uniforms.uOpacity.value = 0.42 * fade * (1 - smooth);
    sphere.visible = state.show.shells && smooth < 0.99;
    cone.position.set(p.x, 0, p.z); cone.scale.set(r, r, r);   // apex at (x, −c·age, z): emission event in spacetime
    cone.material.uniforms.uOpacity.value = 0.5 * fade * smooth;
    cone.visible = state.show.shells && smooth > 0.01;
    si++;
  }
  for (; si < N_SHELL; si++) { shells[si].visible = false; cones[si].visible = false; }

  // characteristic rays
  let vi = 0, ti = 0;
  if (state.show.rays) {
    for (let i = n - 1; i >= 0; i--) {
      const e = emissions[i];
      if (e.k % RAY_EVERY) continue;
      const age = state.t - e.t, r = C * age;
      const o = _rel.copy(e.p).sub(state.P);
      const x0 = o.x, z0 = o.z;
      const y0 = o.y * (1 - smooth);                 // tips sit on the "now" plane in spacetime
      const ys = y0 - r * smooth;                    // in spacetime the ray starts at the emission event
      const fade = Math.pow(1 - age / T_MAX, 0.7);
      for (const d of dirs) {
        const w = d.vertical ? (1 - smooth) * 0.8 : 1;
        if (w <= 0.001) continue;
        const tx = x0 + r * d.x, ty = y0 + r * d.y * (1 - smooth), tz = z0 + r * d.z;
        const sy = d.vertical ? y0 : ys;
        rayPos.set([x0, sy, z0, tx, ty, tz], vi * 3);
        tmpColor.setRGB(1.0, 0.78, 0.36).multiplyScalar(0.55 * fade * w);
        rayCol.set([tmpColor.r * 0.4, tmpColor.g * 0.4, tmpColor.b * 0.4, tmpColor.r, tmpColor.g, tmpColor.b], vi * 3);
        vi += 2;
        tipPos.set([tx, ty, tz], ti * 3);
        tipCol.set([fade * w, fade * w * 0.95, fade * w * 0.8], ti * 3);
        ti++;
      }
    }
  }
  rayGeo.setDrawRange(0, vi); rayGeo.attributes.position.needsUpdate = true; rayGeo.attributes.color.needsUpdate = true;
  tipGeo.setDrawRange(0, ti); tipGeo.attributes.position.needsUpdate = true; tipGeo.attributes.color.needsUpdate = true;

  // flight path (physical) / worldline of the source (spacetime)
  for (let i = 0; i < n; i++) {
    const p = relPos(emissions[i], smooth);
    pathPos.set([p.x, p.y, p.z], i * 3);
  }
  pathPos.set([0, 0, 0], n * 3);
  pathGeo.setDrawRange(0, n + 1); pathGeo.attributes.position.needsUpdate = true;

  // Mach cone (only meaningful in physical space for M > 1); steady-state theory
  // for straight flight, drawn along the current velocity
  const M = state.M;
  const oldestAge = n ? state.t - emissions[0].t : 0;
  const coneOn = state.show.cone && M > 1.005 && smooth < 0.99;
  machCone.visible = machEdges.visible = coneOn;
  if (coneOn) {
    const L = Math.min(oldestAge * C * (M * M - 1) / M, 2.2 * R_MAX);
    const R = L / Math.sqrt(M * M - 1);            // L · tan μ
    _q.setFromUnitVectors(X_AXIS, vDir);
    machCone.quaternion.copy(_q); machEdges.quaternion.copy(_q);
    machCone.scale.set(L, R, R);                     // after rotation: x = axis length
    machMat.uniforms.uOpacity.value = 0.35 * Math.min(1, (M - 1) * 8) * (1 - smooth);
    machEdges.scale.set(L, R, R);
    machEdges.material.opacity = 0.9 * (1 - smooth);
  }

  // time labels in spacetime view
  for (const l of timeLabels) {
    const age = l.userData.age;
    let x = 0, z = 0;
    if (age > 0) {
      const e = emissions.find(e => state.t - e.t <= age + 1e-6);
      if (e) { x = e.p.x - state.P.x; z = e.p.z - state.P.z; }
    }
    l.position.set(x + 3, -C * age * smooth, z);
    l.material.opacity = smooth;
    l.visible = smooth > 0.02 && age <= oldestAge + 0.05;
  }
  axisLabel.position.set(-R_MAX * 0.95, 6, 0).applyAxisAngle(Y_AXIS, state.yaw);
  axisLabel.material.opacity = smooth;
  axisLabel.visible = smooth > 0.02;

  // jet attitude (in spacetime the worldline is drawn without altitude: keep the jet level)
  jet.rotation.set(state.bank * (1 - smooth), state.yaw, state.pitch * (1 - smooth), 'YZX');

  // flame
  const fl = jet.userData.flame;
  const thrust = 0.6 + Math.min(state.M, MACH_MAX) * 1.1 + Math.max(0, state.target - state.M) * 3;
  const flick = 1 + 0.08 * Math.sin(performance.now() * 0.05) + 0.05 * Math.sin(performance.now() * 0.13);
  fl.scale.set(thrust * flick, 1, 1);
  fl.children[0].position.x = -0.5;    // unit cones are centred; shift so the base sits at the nozzle
  fl.children[1].scale.y = 0.7;
  fl.children[1].position.x = -0.35;
  fl.visible = state.M > 0.02;
}

// ---------------------------------------------------------------------------
// Knob UI
// ---------------------------------------------------------------------------
const knob = document.getElementById('knob');
const A0 = -135, A1 = 135;
const polar = (a, r) => { const t = (a - 90) * Math.PI / 180; return [100 + r * Math.cos(t), 100 + r * Math.sin(t)]; };
const arc = (a0, a1, r) => {
  const [x0, y0] = polar(a0, r), [x1, y1] = polar(a1, r);
  return `M ${x0} ${y0} A ${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}`;
};
const valToAng = v => A0 + (v / MACH_MAX) * (A1 - A0);
function drawKnobStatic() {
  let s = `<path d="${arc(A0, A1, 82)}" stroke="rgba(140,170,210,.22)" stroke-width="9" fill="none" stroke-linecap="round"/>`;
  s += `<path d="${arc(valToAng(1), A1, 82)}" stroke="rgba(255,106,61,.25)" stroke-width="9" fill="none" stroke-linecap="round"/>`;
  for (let v = 0; v <= MACH_MAX + 1e-9; v += 0.25) {
    const a = valToAng(v), major = Math.abs(v - Math.round(v * 2) / 2) < 1e-6;
    const [x0, y0] = polar(a, major ? 63 : 67), [x1, y1] = polar(a, 72);
    s += `<line x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}" stroke="${v === 1 ? '#ff8a63' : 'rgba(200,215,235,.5)'}" stroke-width="${major ? 2 : 1}"/>`;
    if (Number.isInteger(v)) {
      const [lx, ly] = polar(a, 52);
      s += `<text x="${lx}" y="${ly}" fill="${v === 1 ? '#ff8a63' : '#8496ae'}" font-size="13" text-anchor="middle" dominant-baseline="central" font-family="system-ui">${v}</text>`;
    }
  }
  s += `<circle cx="100" cy="100" r="38" fill="#141c2a" stroke="rgba(140,170,210,.35)"/>`;
  s += `<path id="kVal" stroke="#ffcf6b" stroke-width="9" fill="none" stroke-linecap="round"/>`;
  s += `<path id="kCur" stroke="#6fd8ff" stroke-width="3" fill="none" stroke-linecap="round"/>`;
  s += `<line id="kPtr" x1="100" y1="100" x2="100" y2="70" stroke="#ffcf6b" stroke-width="4" stroke-linecap="round"/>`;
  s += `<text x="100" y="118" fill="#8496ae" font-size="10" text-anchor="middle" font-family="system-ui" letter-spacing="1.5">MACH</text>`;
  knob.innerHTML = s;
}
drawKnobStatic();
const kVal = knob.querySelector('#kVal'), kCur = knob.querySelector('#kCur'), kPtr = knob.querySelector('#kPtr');
function setTarget(v) {
  state.target = THREE.MathUtils.clamp(Math.round(v * 100) / 100, 0, MACH_MAX);
  const a = valToAng(state.target);
  kVal.setAttribute('d', state.target > 0.005 ? arc(A0, a, 82) : '');
  const [x, y] = polar(a, 34);
  kPtr.setAttribute('x2', x); kPtr.setAttribute('y2', y);
  knob.setAttribute('aria-valuenow', state.target.toFixed(2));
}
setTarget(state.target);

let dragging = false;
function knobFromEvent(ev) {
  const r = knob.getBoundingClientRect();
  const dx = ev.clientX - (r.left + r.width / 2), dy = ev.clientY - (r.top + r.height / 2);
  const a = THREE.MathUtils.clamp(Math.atan2(dx, -dy) * 180 / Math.PI, A0, A1);   // 0° = up, clockwise positive
  const v = (a - A0) / (A1 - A0) * MACH_MAX;
  // while dragging, don't let the pointer jump across the dead zone at the bottom (0 ↔ max)
  if (ev.type === 'pointermove' && Math.abs(v - state.target) > MACH_MAX * 0.6) return;
  setTarget(v);
}
knob.addEventListener('pointerdown', ev => { dragging = true; knob.setPointerCapture(ev.pointerId); knobFromEvent(ev); ev.preventDefault(); });
knob.addEventListener('pointermove', ev => { if (dragging) knobFromEvent(ev); });
knob.addEventListener('pointerup', () => { dragging = false; });
knob.addEventListener('pointercancel', () => { dragging = false; });
knob.addEventListener('wheel', ev => { ev.preventDefault(); setTarget(state.target - Math.sign(ev.deltaY) * 0.05); }, { passive: false });

// ---------------------------------------------------------------------------
// Panel controls
// ---------------------------------------------------------------------------
const $ = id => document.getElementById(id);

// typeset the equations (falls back to the plain-text versions if KaTeX failed to load)
if (window.katex) {
  for (const el of document.querySelectorAll('.tex[data-tex]')) {
    try { katex.render(el.dataset.tex, el, { displayMode: true, throwOnError: false }); } catch { /* keep fallback text */ }
  }
}
const bindToggle = (id, key) => $(id).addEventListener('change', e => { state.show[key] = e.target.checked; });
bindToggle('tgField', 'field'); bindToggle('tgShells', 'shells'); bindToggle('tgRays', 'rays');
bindToggle('tgCone', 'cone'); bindToggle('tgGround', 'ground');

$('slTime').addEventListener('input', e => { state.timeScale = +e.target.value; $('oTime').textContent = state.timeScale.toFixed(2) + '×'; });
$('slGain').addEventListener('input', e => { fieldMat.uniforms.uGain.value = volumeMat.uniforms.uGain.value = +e.target.value; $('oGain').textContent = (+e.target.value).toFixed(1); });
$('slRays').addEventListener('input', e => { buildDirs(+e.target.value); $('oRays').textContent = e.target.value; });

function togglePause() { state.paused = !state.paused; $('btnPause').textContent = state.paused ? 'Play' : 'Pause'; $('btnPause').classList.toggle('on', state.paused); }
function toggleMode() {
  state.morphTarget = state.morphTarget ? 0 : 1;
  const st = state.morphTarget === 1;
  $('btnMode').classList.toggle('on', st);
  $('modeName').textContent = st ? 'Spacetime (x, t, z) — air frame' : 'Physical space (x, y, z)';
  setView(st ? 'spacetime' : 'physical');
}
function setFieldMode(mode) {
  state.fieldMode = mode;
  $('btnSlice').classList.toggle('on', mode === 'slice');
  $('btnVolume').classList.toggle('on', mode === 'volume');
}
function toggleFieldMode() { setFieldMode(state.fieldMode === 'slice' ? 'volume' : 'slice'); }
$('btnSlice').addEventListener('click', () => setFieldMode('slice'));
$('btnVolume').addEventListener('click', () => setFieldMode('volume'));
$('btnPause').addEventListener('click', togglePause);
$('btnMode').addEventListener('click', toggleMode);
$('btnView').addEventListener('click', () => setView(state.morphTarget ? 'spacetime' : 'physical'));

const FLY_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD']);
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
addEventListener('keydown', e => {
  // flight keys work even while a slider or checkbox has focus
  if (FLY_KEYS.has(e.code)) { keys.add(e.code); e.preventDefault(); return; }
  if (e.code === 'KeyL') { state.leveling = true; return; }
  if (e.target.tagName === 'INPUT') return;
  if (e.code === 'ArrowUp' || e.code === 'ArrowRight') { setTarget(state.target + 0.05); e.preventDefault(); }
  else if (e.code === 'ArrowDown' || e.code === 'ArrowLeft') { setTarget(state.target - 0.05); e.preventDefault(); }
  else if (e.code === 'Space') { togglePause(); e.preventDefault(); }
  else if (e.code === 'KeyV') toggleMode();
  else if (e.code === 'KeyF') toggleFieldMode();
});

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ---------------------------------------------------------------------------
// Readout
// ---------------------------------------------------------------------------
let lastReadout = 0;
function updateReadout(now) {
  if (now - lastReadout < 80) return;
  lastReadout = now;
  const M = state.M;
  kCur.setAttribute('d', M > 0.005 ? arc(A0, valToAng(Math.min(M, MACH_MAX)), 92) : '');
  $('rMach').innerHTML = `${M.toFixed(2)}<small>Mach</small>`;
  $('rTarget').textContent = state.target.toFixed(2);
  $('rSpeed').textContent = `${Math.round(M * SOUND_MS)} m/s`;
  $('rKmh').textContent = `${Math.round(M * SOUND_MS * 3.6)} km/h`;
  $('rMu').textContent = M > 1 ? `${(Math.asin(1 / M) * 180 / Math.PI).toFixed(1)}°` : '—';
  const reg = $('rRegime');
  const cls = M < 0.8 ? 'sub' : M <= 1.2 ? 'trans' : 'super';
  reg.className = 'regime ' + cls;
  reg.textContent = cls === 'sub' ? 'subsonic' : cls === 'trans' ? 'transonic' : 'supersonic';
}

// ---------------------------------------------------------------------------
// 2-D x–t diagram along the flight axis (air frame, shifted so the jet is at x = 0 now).
// In 1-D the characteristics of p_tt = c² p_xx are the straight lines x ∓ c t = const.
// ---------------------------------------------------------------------------
const xtPanel = $('xt'), xtCanvas = $('xtCanvas'), xtCtx = xtCanvas.getContext('2d');
const xtView = { xmin: -140, xmax: 140 };
const xtLayout = { L: 40, Tp: 8, w: 1, h: 1 };
const xtUI = { hover: null, pinned: null, autoRange: true, down: null, dragging: false };
let probeResult = null;
const UNIT_KM = SOUND_MS / C / 1000;        // scene units → km
function setXT(on) { xtPanel.classList.toggle('hidden', !on); $('tgXT').checked = on; }
const xtShown = () => !xtPanel.classList.contains('hidden') && !xtPanel.classList.contains('min');

// minimise buttons (x–t panel and main panel)
function bindMinimise(btn, panel, cls) {
  btn.addEventListener('click', () => {
    const min = panel.classList.toggle(cls);
    btn.textContent = min ? '+' : '−';
    btn.title = min ? 'Expand' : 'Minimise';
    btn.setAttribute('aria-expanded', String(!min));
    if (panel === xtPanel) clampXT();
  });
}
bindMinimise($('xtMin'), xtPanel, 'min');
bindMinimise($('infoMin'), $('info'), 'collapsed');

// drag the x–t panel by its header
const xtHead = $('xtHead');
let xtDrag = null;
function placeXT(left, top) {
  const r = xtPanel.getBoundingClientRect();
  left = Math.min(Math.max(left, 0), Math.max(0, innerWidth - r.width));
  top = Math.min(Math.max(top, 0), Math.max(0, innerHeight - r.height));
  Object.assign(xtPanel.style, { left: left + 'px', top: top + 'px', right: 'auto', bottom: 'auto' });
}
function clampXT() {
  if (!xtPanel.style.left) return;                 // still at its default CSS position
  placeXT(parseFloat(xtPanel.style.left), parseFloat(xtPanel.style.top));
}
xtHead.addEventListener('pointerdown', ev => {
  if (ev.button !== 0 || ev.target.closest('button')) return;
  const r = xtPanel.getBoundingClientRect();
  xtDrag = { dx: ev.clientX - r.left, dy: ev.clientY - r.top };
  xtHead.setPointerCapture(ev.pointerId);
  xtHead.classList.add('dragging');
  ev.preventDefault();
});
xtHead.addEventListener('pointermove', ev => { if (xtDrag) placeXT(ev.clientX - xtDrag.dx, ev.clientY - xtDrag.dy); });
const endXTDrag = () => { xtDrag = null; xtHead.classList.remove('dragging'); };
xtHead.addEventListener('pointerup', endXTDrag);
xtHead.addEventListener('pointercancel', endXTDrag);
addEventListener('resize', clampXT);
$('tgXT').addEventListener('change', e => setXT(e.target.checked));
$('xtClose').addEventListener('click', () => setXT(false));

function niceStep(range, target) {
  const raw = range / target, p = Math.pow(10, Math.floor(Math.log10(raw)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= raw) return m * p;
  return 10 * p;
}

function drawXT() {
  if (!xtShown()) return;
  const dpr = Math.min(devicePixelRatio, 2);
  const cw = xtCanvas.clientWidth, ch = xtCanvas.clientHeight;
  if (xtCanvas.width !== Math.round(cw * dpr) || xtCanvas.height !== Math.round(ch * dpr)) {
    xtCanvas.width = Math.round(cw * dpr); xtCanvas.height = Math.round(ch * dpr);
  }
  const ctx = xtCtx;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cw, ch);

  const n = emissions.length;
  const ev = emissions.map(e => ({ x: e.x - state.X, a: state.t - e.t, k: e.k }));
  const Tspan = T_MAX;

  // adapt the x-range to the characteristics currently alive (eased)
  let lo = -20, hi = 20;
  for (const e of ev) { lo = Math.min(lo, e.x - C * e.a); hi = Math.max(hi, e.x + C * e.a); }
  lo = Math.max(lo, -4 * R_MAX); hi = Math.min(hi, 2 * R_MAX);
  const pad = (hi - lo) * 0.04;
  if (xtUI.autoRange) {
    xtView.xmin += (lo - pad - xtView.xmin) * 0.08;
    xtView.xmax += (hi + pad - xtView.xmax) * 0.08;
  }
  const { xmin, xmax } = xtView;

  const L = 40, R = 10, Tp = 8, B = 24;
  const w = cw - L - R, h = ch - Tp - B;
  Object.assign(xtLayout, { L, Tp, w, h });
  const px = x => L + (x - xmin) / (xmax - xmin) * w;
  const py = a => Tp + (a / Tspan) * h;           // age 0 (now) at the top, past downwards

  // grid + axes labels
  ctx.font = '10px ui-sans-serif, system-ui, sans-serif';
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(140,170,210,0.12)'; ctx.fillStyle = '#8496ae';
  ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  for (let s = 0; s <= Tspan + 1e-6; s++) {
    const y = Math.round(py(s)) + 0.5;
    ctx.beginPath(); ctx.moveTo(L, y); ctx.lineTo(L + w, y); ctx.stroke();
    ctx.fillText(s === 0 ? 'now' : `−${s} s`, L - 5, y);
  }
  const stepKm = niceStep((xmax - xmin) * UNIT_KM, 6), step = stepKm / UNIT_KM;
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  for (let x = Math.ceil(xmin / step) * step; x <= xmax; x += step) {
    const X = Math.round(px(x)) + 0.5;
    ctx.strokeStyle = Math.abs(x) < 1e-6 ? 'rgba(140,170,210,0.3)' : 'rgba(140,170,210,0.12)';
    ctx.beginPath(); ctx.moveTo(X, Tp); ctx.lineTo(X, Tp + h); ctx.stroke();
    const v = x * UNIT_KM;
    ctx.fillText(`${Math.abs(v) < 1e-9 ? 0 : +v.toFixed(2)}`, X, Tp + h + 4);
  }
  ctx.textAlign = 'right';
  ctx.fillText('x − x_jet (km)', L + w, Tp + h + 13);

  ctx.save();
  ctx.beginPath(); ctx.rect(L, Tp, w, h); ctx.clip();

  // silent zone: points ahead of every C⁺ characteristic that have not yet heard the jet
  // (only where the jet itself is ahead of the front, i.e. the source outruns its sound)
  const rows = 60, poly = [];
  for (let r = 0; r <= rows; r++) {
    const a = (r / rows) * Tspan;
    let front = -Infinity, jetX = null;
    for (let i = 0; i < n; i++) {
      const e = ev[i];
      if (e.a >= a) front = Math.max(front, e.x + C * (e.a - a));
    }
    // jet position at age a: interpolate along the worldline
    if (a === 0) jetX = 0;
    else for (let i = n - 1; i >= 0; i--) {
      if (ev[i].a >= a) {
        const nx = i + 1 < n ? ev[i + 1] : { x: 0, a: 0 };
        const f = (ev[i].a - a) / Math.max(ev[i].a - nx.a, 1e-9);
        jetX = ev[i].x + (nx.x - ev[i].x) * f; break;
      }
    }
    if (jetX !== null && front > -Infinity && front < jetX - 0.05) poly.push([front, a]);
    else if (poly.length) break;
  }
  if (poly.length > 1) {
    ctx.fillStyle = 'rgba(255,106,61,0.10)';
    ctx.beginPath();
    ctx.moveTo(px(xmax), py(poly[0][1]));
    for (const [x, a] of poly) ctx.lineTo(px(x), py(a));
    ctx.lineTo(px(xmax), py(poly[poly.length - 1][1]));
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,138,99,0.75)'; ctx.textAlign = 'right'; ctx.textBaseline = 'top';
    ctx.fillText('silent zone', px(xmax) - 6, py(poly[0][1]) + 4);
  }

  // characteristics from every 2nd emission event
  ctx.lineWidth = 1;
  for (const e of ev) {
    if (e.k % 2) continue;
    const fade = Math.pow(1 - e.a / T_MAX, 0.6);
    const x0 = px(e.x), y0 = py(e.a), y1 = py(0);
    ctx.strokeStyle = `rgba(255,207,107,${0.75 * fade})`;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(px(e.x + C * e.a), y1); ctx.stroke();
    ctx.strokeStyle = `rgba(111,216,255,${0.75 * fade})`;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(px(e.x - C * e.a), y1); ctx.stroke();
  }

  // jet worldline and emission events
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.2;
  ctx.beginPath();
  ev.forEach((e, i) => (i ? ctx.lineTo(px(e.x), py(e.a)) : ctx.moveTo(px(e.x), py(e.a))));
  ctx.lineTo(px(0), py(0)); ctx.stroke();
  ctx.fillStyle = '#ffe2a8';
  for (const e of ev) if (e.k % 2 === 0) { ctx.beginPath(); ctx.arc(px(e.x), py(e.a), 1.6, 0, Math.PI * 2); ctx.fill(); }

  // current time line + jet marker
  ctx.strokeStyle = 'rgba(255,207,107,0.6)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(L, py(0) + 0.5); ctx.lineTo(L + w, py(0) + 0.5); ctx.stroke();

  // probes (pinned + hover): domain of dependence, retarded emission events
  probeResult = null;
  const probes = [];
  if (xtUI.pinned) probes.push({ ...xtUI.pinned, pinned: true });
  if (xtUI.hover && !xtUI.dragging) probes.push({ ...xtUI.hover, pinned: false });
  for (const pr of probes) {
    const res = analyseProbe(pr.x, pr.a, ev);
    if (pr.pinned || !xtUI.pinned) probeResult = res;
    drawProbe(ctx, pr, res, px, py, L, w, Tp, h);
  }
  ctx.restore();

  const jx = px(0), jy = py(0);
  ctx.fillStyle = '#ffcf6b';
  ctx.beginPath(); ctx.moveTo(jx + 7, jy + 1); ctx.lineTo(jx - 5, jy - 4); ctx.lineTo(jx - 5, jy + 6); ctx.closePath(); ctx.fill();

  // probe readout box
  const show = probes.length ? (probes.find(p => !p.pinned) || probes[0]) : null;
  if (show) drawProbeBox(ctx, show, analyseProbe(show.x, show.a, ev), px, py, L, w, Tp, h);
}

// --- probe analysis --------------------------------------------------------
// Solve |x_s(a) − x_p| = c (a − a_p) along the source worldline (piecewise linear in age a).
function analyseProbe(xp, ap, ev) {
  const wl = ev.map(e => ({ x: e.x, a: e.a })); wl.push({ x: 0, a: 0 });   // oldest → now
  const hits = [];
  for (let i = 0; i + 1 < wl.length; i++) {
    const p0 = wl[i], p1 = wl[i + 1];                 // p0 older (larger a)
    if (p0.a <= ap) continue;
    const vM = (p1.x - p0.x) / Math.max(p0.a - p1.a, 1e-9) / C;   // Mach number on this segment
    for (const s of [1, -1]) {                         // s = +1: observer ahead of source
      const h = q => (xp - q.x) - s * C * (q.a - ap);
      const h0 = h(p0), h1 = h(p1);
      if (h0 === 0 && h1 === 0) continue;
      if ((h0 <= 0 && h1 > 0) || (h0 >= 0 && h1 < 0) || (h0 === 0)) {
        const f = h0 / (h0 - h1);
        const a = p0.a + (p1.a - p0.a) * f, x = p0.x + (p1.x - p0.x) * f;
        if (a < ap - 1e-6 || f < 0 || f > 1) continue;
        const denom = 1 - vM * s;                      // 1-D Doppler: f_obs / f_src = 1 / (1 − M cos θ)
        if (!hits.some(hh => Math.abs(hh.a - a) < 1e-4)) hits.push({ x, a, M: vM, s, doppler: 1 / denom });
      }
    }
  }
  hits.sort((p, q) => q.a - p.a);
  // pressure on the axis at the probe (same superposition as the 3-D field shader)
  let p = 0;
  for (const e of ev) {
    if (e.a <= ap) continue;
    const r = Math.abs(xp - e.x), s = (r - C * (e.a - ap)) / 0.85;
    if (Math.abs(s) < 4) p += 2.33 * s * Math.exp(-s * s) * 10 / (r + 10);
  }
  return { x: xp, a: ap, hits, p };
}

function drawProbe(ctx, pr, res, px, py, L, w, Tp, h) {
  const X = px(pr.x), Y = py(pr.a), Yb = py(T_MAX), Yt = py(0);
  const col = pr.pinned ? '255,255,255' : '200,220,255';
  // domain of dependence (past) and domain of influence (future, towards "now")
  const dl = pr.x - C * (T_MAX - pr.a), dr = pr.x + C * (T_MAX - pr.a);
  ctx.fillStyle = `rgba(${col},0.07)`;
  ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(px(dl), Yb); ctx.lineTo(px(dr), Yb); ctx.closePath(); ctx.fill();
  const il = pr.x - C * pr.a, ir = pr.x + C * pr.a;
  ctx.fillStyle = 'rgba(255,207,107,0.05)';
  ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(px(il), Yt); ctx.lineTo(px(ir), Yt); ctx.closePath(); ctx.fill();
  ctx.setLineDash([4, 3]); ctx.lineWidth = 1.2;
  ctx.strokeStyle = `rgba(${col},0.85)`;
  ctx.beginPath(); ctx.moveTo(px(dl), Yb); ctx.lineTo(X, Y); ctx.lineTo(px(dr), Yb); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,207,107,0.45)';
  ctx.beginPath(); ctx.moveTo(px(il), Yt); ctx.lineTo(X, Y); ctx.lineTo(px(ir), Yt); ctx.stroke();
  ctx.setLineDash([]);
  // crosshair
  ctx.strokeStyle = `rgba(${col},0.18)`; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(L, Y); ctx.lineTo(L + w, Y); ctx.moveTo(X, Tp); ctx.lineTo(X, Tp + h); ctx.stroke();
  // retarded emission events
  for (const hit of res.hits) {
    ctx.strokeStyle = '#ff6a3d'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(px(hit.x), py(hit.a)); ctx.lineTo(X, Y); ctx.stroke();
    ctx.fillStyle = '#ff6a3d';
    ctx.beginPath(); ctx.arc(px(hit.x), py(hit.a), 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.2; ctx.stroke();
  }
  ctx.fillStyle = pr.pinned ? '#ffffff' : '#cfe3ff';
  ctx.beginPath(); ctx.arc(X, Y, pr.pinned ? 4.5 : 3.5, 0, Math.PI * 2); ctx.fill();
  if (pr.pinned) { ctx.strokeStyle = '#ff6a3d'; ctx.lineWidth = 1.5; ctx.stroke(); }
}

function drawProbeBox(ctx, pr, res, px, py, L, w, Tp, h) {
  const lines = [
    `x = ${(res.x * UNIT_KM).toFixed(2)} km · t = ${res.a < 0.005 ? 'now' : '−' + res.a.toFixed(2) + ' s'}${pr.pinned ? ' (pinned)' : ''}`,
    `p ≈ ${res.p >= 0 ? '+' : ''}${res.p.toFixed(2)}  ${Math.abs(res.p) < 0.05 ? '' : res.p > 0 ? 'compression' : 'rarefaction'}`,
  ];
  if (!res.hits.length) lines.push('no signal from the jet: outside all characteristics');
  for (const [i, hit] of res.hits.entries()) {
    const d = hit.doppler;
    const dTxt = d < 0 ? `×${Math.abs(d).toFixed(2)}, time-reversed` : `×${d.toFixed(2)}`;
    lines.push(`hears emission #${i + 1} from t = −${hit.a.toFixed(2)} s (M ${hit.M.toFixed(2)}) · Doppler ${dTxt}`);
  }
  ctx.font = '11px ui-sans-serif, system-ui, sans-serif';
  const bw = Math.min(Math.max(...lines.map(l => ctx.measureText(l).width)) + 16, w - 8);
  const bh = lines.length * 15 + 10;
  let bx = px(pr.x) + 12, by = py(pr.a) + 12;
  if (bx + bw > L + w) bx = px(pr.x) - bw - 12;
  if (bx < L + 4) bx = L + 4;
  if (by + bh > Tp + h) by = py(pr.a) - bh - 12;
  if (by < Tp + 2) by = Tp + 2;
  ctx.fillStyle = 'rgba(8,12,20,0.88)'; ctx.strokeStyle = 'rgba(140,170,210,0.35)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 6); ctx.fill(); ctx.stroke();
  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  lines.forEach((l, i) => {
    ctx.fillStyle = i === 0 ? '#dbe6f5' : i === 1 ? (res.p > 0.05 ? '#ff8a63' : res.p < -0.05 ? '#7fb0ff' : '#8496ae') : '#ffb08f';
    if (i >= 2 && !res.hits.length) ctx.fillStyle = '#8496ae';
    ctx.fillText(l, bx + 8, by + 6 + i * 15, bw - 16);
  });
}

// --- interaction on the x–t canvas ---------------------------------------
function xtToData(ev) {
  const r = xtCanvas.getBoundingClientRect();
  const { L, Tp, w, h } = xtLayout;
  const cx = ev.clientX - r.left, cy = ev.clientY - r.top;
  if (cx < L || cx > L + w || cy < Tp || cy > Tp + h) return null;
  return {
    x: xtView.xmin + (cx - L) / w * (xtView.xmax - xtView.xmin),
    a: (cy - Tp) / h * T_MAX,
  };
}
xtCanvas.addEventListener('pointerdown', ev => {
  xtCanvas.setPointerCapture(ev.pointerId);
  xtUI.down = { cx: ev.clientX, moved: false };
});
xtCanvas.addEventListener('pointermove', ev => {
  if (xtUI.down) {
    const dx = ev.clientX - xtUI.down.cx;
    if (!xtUI.down.moved && Math.abs(dx) > 3) { xtUI.down.moved = true; xtUI.dragging = true; xtUI.autoRange = false; xtCanvas.classList.add('panning'); }
    if (xtUI.down.moved) {
      const shift = -dx / xtLayout.w * (xtView.xmax - xtView.xmin);
      xtView.xmin += shift; xtView.xmax += shift; xtUI.down.cx = ev.clientX;
    }
  }
  xtUI.hover = xtToData(ev);
});
xtCanvas.addEventListener('pointerup', ev => {
  if (xtUI.down && !xtUI.down.moved) {
    const d = xtToData(ev);
    if (d) {
      const pin = xtUI.pinned;
      const near = pin && Math.abs(d.x - pin.x) / (xtView.xmax - xtView.xmin) < 0.015 && Math.abs(d.a - pin.a) / T_MAX < 0.03;
      xtUI.pinned = near ? null : d;
    }
  }
  xtUI.down = null; xtUI.dragging = false; xtCanvas.classList.remove('panning');
});
xtCanvas.addEventListener('pointerleave', () => { if (!xtUI.down) xtUI.hover = null; });
xtCanvas.addEventListener('pointercancel', () => { xtUI.down = null; xtUI.dragging = false; xtUI.hover = null; });
xtCanvas.addEventListener('wheel', ev => {
  ev.preventDefault();
  const d = xtToData(ev);
  const range = xtView.xmax - xtView.xmin;
  const cx = d ? d.x : (xtView.xmin + xtView.xmax) / 2;
  const f = Math.exp(ev.deltaY * 0.0015);
  const nr = THREE.MathUtils.clamp(range * f, 5, 8 * R_MAX);
  const k = nr / range;
  xtView.xmin = cx - (cx - xtView.xmin) * k;
  xtView.xmax = cx + (xtView.xmax - cx) * k;
  xtUI.autoRange = false;
}, { passive: false });
xtCanvas.addEventListener('dblclick', () => { xtUI.autoRange = true; xtUI.pinned = null; });

// --- probe marker in the 3-D scene ------------------------------------------
const probeMarker = new THREE.Mesh(new THREE.SphereGeometry(1.1, 20, 14), new THREE.MeshBasicMaterial({ color: 0xffffff }));
const probeRing = new THREE.Mesh(new THREE.RingGeometry(1.6, 2.1, 32), new THREE.MeshBasicMaterial({ color: 0xff6a3d, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }));
probeRing.rotation.x = -Math.PI / 2;
probeMarker.add(probeRing);
const probeLinePos = new Float32Array(4 * 2 * 3);
const probeLineGeo = new THREE.BufferGeometry();
probeLineGeo.setAttribute('position', new THREE.BufferAttribute(probeLinePos, 3).setUsage(THREE.DynamicDrawUsage));
const probeLines = new THREE.LineSegments(probeLineGeo, new THREE.LineBasicMaterial({ color: 0xff6a3d }));
probeLines.frustumCulled = false;
const probeEvents = new THREE.InstancedMesh(new THREE.SphereGeometry(0.9, 14, 10), new THREE.MeshBasicMaterial({ color: 0xff6a3d }), 4);
probeEvents.frustumCulled = false;
probeMarker.renderOrder = probeLines.renderOrder = probeEvents.renderOrder = 5;
scene.add(probeMarker, probeLines, probeEvents);
const tmpMat = new THREE.Matrix4();
const _hp = new THREE.Vector3();
function updateProbe3D() {
  const res = xtShown() ? probeResult : null;
  const on = !!res;
  probeMarker.visible = probeLines.visible = probeEvents.visible = on;
  if (!on) return;
  const sm = state.morph * state.morph * (3 - 2 * state.morph);
  // x–t coordinates are along-track: place them on the flown path (y morphs to −c·age)
  const at = (s, a, out) => { pathPoint(s, out); out.y += (-C * a - out.y) * sm; return out; };
  const pp = at(res.x, res.a, probeMarker.position);
  probeRing.visible = sm > 0.5 || res.a < 0.01;
  let i = 0;
  for (const hit of res.hits.slice(0, 4)) {
    const h = at(hit.x, hit.a, _hp);
    probeLinePos.set([h.x, h.y, h.z, pp.x, pp.y, pp.z], i * 6);
    tmpMat.makeTranslation(h.x, h.y, h.z);
    probeEvents.setMatrixAt(i, tmpMat);
    i++;
  }
  probeEvents.count = i;
  probeEvents.instanceMatrix.needsUpdate = true;
  probeLineGeo.setDrawRange(0, i * 2);
  probeLineGeo.attributes.position.needsUpdate = true;
}

// ---------------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------------
let prev = performance.now();
function frame(now) {
  const real = Math.min((now - prev) / 1000, 0.05);
  prev = now;
  if (!state.paused) {
    let dt = real * state.timeScale;
    while (dt > 1e-6) { const h = Math.min(dt, 1 / 120); step(h); dt -= h; }
  }
  state.morph += THREE.MathUtils.clamp(state.morphTarget - state.morph, -real * 1.5, real * 1.5);
  updateVisuals();
  updateReadout(now);
  drawXT();
  updateProbe3D();
  followHeading(state.yaw);
  controls.update();
  if (volume.visible) {                       // bake p for the volume raymarch
    const atlas = volumeMat.uniforms.uUseAtlas.value;
    bakeQuad.material = atlas ? atlasMat : bakeMat;
    renderer.setRenderTarget(atlas ? atlasRT : bakeRT);
    renderer.render(bakeScene, bakeCam);
    renderer.setRenderTarget(null);
  }
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
