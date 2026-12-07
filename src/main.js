import * as THREE from 'three';
import './style.css';

// 1. Scene & Both Cameras (Orthographic for Stages 1-2, Perspective for Stage 3)
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x182b49);

const viewHeight = 10;
const aspect = window.innerWidth / window.innerHeight;

const orthoCamera = new THREE.OrthographicCamera(
  (-viewHeight * aspect) / 2,
  (viewHeight * aspect) / 2,
  viewHeight / 2,
  -viewHeight / 2,
  0.1,
  160
);

const perspCamera = new THREE.PerspectiveCamera(29, aspect, 0.1, 180);
let activeCamera = orthoCamera;

// 3D Lighting (used by 3D boat, 3D pine forest & Gate 2)
const hemiLight = new THREE.HemisphereLight(0xbae6fd, 0x334155, 0.85);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff1d6, 1.35);
sunLight.position.set(10, 18, 8);
scene.add(sunLight);

// 2. Renderer & Offscreen Render Target
const renderer = new THREE.WebGLRenderer({
  antialias: false,
  powerPreference: 'high-performance',
});
document.body.appendChild(renderer.domElement);

const pixelRatio = Math.min(window.devicePixelRatio, 2);
renderer.setPixelRatio(pixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);

const renderTarget = new THREE.WebGLRenderTarget(
  Math.max(1, window.innerWidth),
  Math.max(1, window.innerHeight),
  {
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    generateMipmaps: false,
  }
);

// 3. 8x8 Bayer Texture + Retro Post-Process Pass
const bayerMatrix = [
   0, 32,  8, 40,  2, 34, 10, 42,
  48, 16, 56, 24, 50, 18, 58, 26,
  12, 44,  4, 36, 14, 46,  6, 38,
  60, 28, 52, 20, 62, 30, 54, 22,
   3, 35, 11, 43,  1, 33,  9, 41,
  51, 19, 59, 27, 49, 17, 57, 25,
  15, 47,  7, 39, 13, 45,  5, 37,
  63, 31, 55, 23, 61, 29, 53, 21,
];

const bayerData = new Uint8Array(64 * 4);
for (let i = 0; i < 64; i++) {
  const v = Math.round(((bayerMatrix[i] + 0.5) / 64) * 255);
  bayerData[i * 4] = v;
  bayerData[i * 4 + 1] = v;
  bayerData[i * 4 + 2] = v;
  bayerData[i * 4 + 3] = 255;
}

const bayerTex = new THREE.DataTexture(bayerData, 8, 8, THREE.RGBAFormat);
bayerTex.wrapS = THREE.RepeatWrapping;
bayerTex.wrapT = THREE.RepeatWrapping;
bayerTex.minFilter = THREE.NearestFilter;
bayerTex.magFilter = THREE.NearestFilter;
bayerTex.needsUpdate = true;

const retroBlockCssPx = 4;

const postScene = new THREE.Scene();
const postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

const postMaterial = new THREE.ShaderMaterial({
  uniforms: {
    tDiffuse: { value: renderTarget.texture },
    uBayerTex: { value: bayerTex },
    uResolution: { value: new THREE.Vector2() },
    uPixelSize: { value: retroBlockCssPx * pixelRatio },
    uAspect: { value: aspect },
    uTime: { value: 0 },
    uRetroMix: { value: 1.0 },
    uBoatUv: { value: new THREE.Vector2(0.5, 0.5) },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform sampler2D uBayerTex;
    uniform vec2 uResolution;
    uniform float uPixelSize;
    uniform float uAspect;
    uniform float uTime;
    uniform float uRetroMix;
    uniform vec2 uBoatUv;
    varying vec2 vUv;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }

    void main() {
      vec2 pixelCoord = floor(gl_FragCoord.xy / uPixelSize);
      vec2 snappedUv = (pixelCoord * uPixelSize + 0.5 * uPixelSize) / uResolution;

      vec3 worldColor = texture2D(tDiffuse, snappedUv).rgb;

      float shimmer = (hash(pixelCoord + floor(uTime * 3.5)) - 0.5) * 0.05;
      vec2 boatDelta = vec2((snappedUv.x - uBoatUv.x) * uAspect, snappedUv.y - uBoatUv.y);
      float boatGlow = (1.0 - smoothstep(0.0, 0.3, length(boatDelta))) * 0.08;

      vec3 litColor = clamp(worldColor + vec3(boatGlow + shimmer), 0.0, 1.0);

      float threshold = texture2D(uBayerTex, pixelCoord / 8.0).r;
      float levels = 5.0;
      float spread = 0.22;
      vec3 ditherColor = clamp(
        floor((litColor + (threshold - 0.5) * spread) * levels + 0.5) / levels,
        0.0,
        1.0
      );

      gl_FragColor = vec4(mix(worldColor, ditherColor, uRetroMix), 1.0);
    }
  `,
});

renderer.getDrawingBufferSize(postMaterial.uniforms.uResolution.value);
postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), postMaterial));

// 4. Story Overlay
const storyEl = document.createElement('div');
storyEl.id = 'story-text';
storyEl.textContent = 'At the riverbank, a wooden boat rests. Click it (or press Space) to cast off.';
document.body.appendChild(storyEl);

// 5. Painted Colored Artwork Helper (runs once at startup)
function paintTexture(width, height, drawFn) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  drawFn(ctx, width, height);

  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const boatTex = paintTexture(192, 96, (ctx) => {
  ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
  ctx.beginPath();
  ctx.ellipse(94, 54, 76, 20, 0, 0, Math.PI * 2);
  ctx.fill();

  const hullGrad = ctx.createLinearGradient(20, 26, 170, 72);
  hullGrad.addColorStop(0, '#7c3f1d');
  hullGrad.addColorStop(0.55, '#b46535');
  hullGrad.addColorStop(1, '#e09f67');
  ctx.fillStyle = hullGrad;
  ctx.beginPath();
  ctx.moveTo(16, 48);
  ctx.quadraticCurveTo(32, 24, 98, 26);
  ctx.quadraticCurveTo(156, 28, 182, 48);
  ctx.quadraticCurveTo(154, 68, 96, 68);
  ctx.quadraticCurveTo(30, 68, 16, 48);
  ctx.fill();

  ctx.strokeStyle = '#f3c694';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(22, 45);
  ctx.quadraticCurveTo(96, 24, 178, 48);
  ctx.stroke();
});

const travelerTex = paintTexture(96, 128, (ctx) => {
  const cloakGrad = ctx.createLinearGradient(24, 34, 72, 118);
  cloakGrad.addColorStop(0, '#ef4444');
  cloakGrad.addColorStop(1, '#991b1b');
  ctx.fillStyle = cloakGrad;
  ctx.beginPath();
  ctx.moveTo(48, 34);
  ctx.quadraticCurveTo(72, 68, 74, 116);
  ctx.quadraticCurveTo(48, 122, 22, 116);
  ctx.quadraticCurveTo(26, 68, 48, 34);
  ctx.fill();

  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.moveTo(40, 46);
  ctx.quadraticCurveTo(14, 52, 10, 66);
  ctx.quadraticCurveTo(28, 64, 44, 54);
  ctx.fill();

  ctx.fillStyle = '#fef3c7';
  ctx.beginPath();
  ctx.arc(48, 28, 14, 0, Math.PI * 2);
  ctx.fill();
});

const treeTex = paintTexture(128, 192, (ctx) => {
  ctx.fillStyle = '#5c3a21';
  ctx.fillRect(58, 126, 12, 62);
  for (const [cx, cy, r] of [[64, 108, 48], [64, 80, 40], [64, 54, 30], [64, 32, 20]]) {
    const grad = ctx.createRadialGradient(cx - r * 0.25, cy - r * 0.25, 2, cx, cy, r);
    grad.addColorStop(0, '#6ee7b7');
    grad.addColorStop(0.45, '#2d6a4f');
    grad.addColorStop(1, '#1b4332');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }
});

const reedTex = paintTexture(64, 96, (ctx) => {
  ctx.strokeStyle = '#65a30d';
  ctx.lineWidth = 3;
  for (const [x0, y0, x1, y1] of [[32, 94, 14, 24], [32, 94, 28, 12], [34, 94, 48, 18]]) {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo((x0 + x1) * 0.5, y1 + 24, x1, y1);
    ctx.stroke();
  }
});

const cloudTex = paintTexture(256, 128, (ctx) => {
  for (const [cx, cy, r] of [[76, 76, 38], [118, 56, 48], [164, 68, 40], [200, 82, 28], [52, 86, 26]]) {
    const grad = ctx.createRadialGradient(cx, cy - r * 0.2, 4, cx, cy, r);
    grad.addColorStop(0, 'rgba(255, 247, 237, 0.9)');
    grad.addColorStop(0.6, 'rgba(226, 232, 240, 0.55)');
    grad.addColorStop(1, 'rgba(226, 232, 240, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }
});

const birdTex = paintTexture(96, 48, (ctx) => {
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(10, 26);
  ctx.quadraticCurveTo(28, 8, 48, 26);
  ctx.quadraticCurveTo(68, 8, 86, 26);
  ctx.stroke();
});

const gateTex = paintTexture(256, 192, (ctx) => {
  ctx.fillStyle = '#64748b';
  ctx.fillRect(22, 44, 24, 148);
  ctx.fillRect(210, 44, 24, 148);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(22, 44, 10, 148);
  ctx.fillRect(210, 44, 10, 148);

  ctx.fillStyle = '#475569';
  ctx.beginPath();
  ctx.moveTo(4, 34);
  ctx.quadraticCurveTo(128, 52, 252, 34);
  ctx.lineTo(244, 54);
  ctx.quadraticCurveTo(128, 68, 12, 54);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(20, 68, 216, 10);

  for (const lx of [58, 198]) {
    const glow = ctx.createRadialGradient(lx, 96, 3, lx, 96, 34);
    glow.addColorStop(0, 'rgba(253, 224, 71, 0.95)');
    glow.addColorStop(0.45, 'rgba(249, 115, 22, 0.45)');
    glow.addColorStop(1, 'rgba(249, 115, 22, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(lx, 96, 34, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fef08a';
    ctx.fillRect(lx - 6, 86, 12, 18);
  }
});

const horizonTex = paintTexture(512, 256, (ctx, w, h) => {
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0.0, '#182b49');
  sky.addColorStop(0.45, '#4c759a');
  sky.addColorStop(0.75, '#9db4c8');
  sky.addColorStop(1.0, '#8ca1b8');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#4b6584';
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, 162);
  ctx.quadraticCurveTo(80, 106, 160, 148);
  ctx.quadraticCurveTo(245, 90, 330, 142);
  ctx.quadraticCurveTo(420, 96, w, 150);
  ctx.lineTo(w, h);
  ctx.fill();

  ctx.fillStyle = '#335463';
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, 188);
  ctx.quadraticCurveTo(115, 148, 220, 182);
  ctx.quadraticCurveTo(340, 140, w, 184);
  ctx.lineTo(w, h);
  ctx.fill();
});

// 6. Colored Winding River & Grassy Banks Shader
function riverCenterX(z) {
  return Math.sin(z * 0.14) * 1.1;
}
const riverHalfWidth = 2.15;

const groundMaterial = new THREE.ShaderMaterial({
  uniforms: {
    uTime: { value: 0 },
    uCameraZ: { value: 5 },
  },
  vertexShader: `
    varying vec3 vWorldPos;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldPos = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `,
  fragmentShader: `
    uniform float uTime;
    uniform float uCameraZ;
    varying vec3 vWorldPos;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }

    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      float a = hash(i);
      float b = hash(i + vec2(1.0, 0.0));
      float c = hash(i + vec2(0.0, 1.0));
      float d = hash(i + vec2(1.0, 1.0));
      return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
    }

    void main() {
      float center = sin(vWorldPos.z * 0.14) * 1.1;
      float edgeWobble = (noise(vWorldPos.xz * 1.4) - 0.5) * 0.35;
      float distFromRiver = abs(vWorldPos.x - center) + edgeWobble;

      float waterMask = 1.0 - smoothstep(1.95, 2.3, distFromRiver);

      float wave1 = sin(vWorldPos.z * 3.2 + uTime * 1.6 + sin(vWorldPos.x * 2.5) * 1.5);
      float wave2 = noise(vec2(vWorldPos.x * 3.5, vWorldPos.z * 1.8 + uTime * 0.9));
      float glint = smoothstep(0.62, 0.95, wave1 * 0.4 + wave2 * 0.7);
      vec3 waterColor = mix(vec3(0.11, 0.31, 0.44), vec3(0.55, 0.82, 0.92), glint);

      float shoreLine = smoothstep(2.4, 2.05, distFromRiver) * smoothstep(1.85, 2.1, distFromRiver);
      float grassGrain = noise(vWorldPos.xz * 2.6) * 0.12 + noise(vWorldPos.xz * 8.0) * 0.06;
      vec3 bankColor = vec3(0.22, 0.44, 0.29) + vec3(grassGrain * 0.6, grassGrain, grassGrain * 0.4);
      bankColor = mix(bankColor, vec3(0.66, 0.60, 0.46), shoreLine * 0.65);

      vec3 col = mix(bankColor, waterColor, waterMask);

      // Reflections beneath Gate 1 (z = -18) and Gate 2 (z = -36)
      float gate1Glow = (1.0 - smoothstep(0.0, 2.2, abs(vWorldPos.z - (-18.0)))) * waterMask;
      float gate2Glow = (1.0 - smoothstep(0.0, 2.5, abs(vWorldPos.z - (-36.0)))) * waterMask;
      col += vec3(0.45, 0.30, 0.08) * gate1Glow;
      col += vec3(0.15, 0.42, 0.52) * gate2Glow;

      // Seamless distant horizon mist
      float mist = smoothstep(uCameraZ - 26.0, uCameraZ - 46.0, vWorldPos.z);
      col = mix(col, vec3(0.55, 0.63, 0.72), mist);

      gl_FragColor = vec4(col, 1.0);
    }
  `,
});

const ground = new THREE.Mesh(new THREE.PlaneGeometry(120, 170), groundMaterial);
ground.rotation.x = -Math.PI / 2;
ground.position.set(0, 0, -50);
scene.add(ground);

const horizonBackdrop = new THREE.Mesh(
  new THREE.PlaneGeometry(150, 38),
  new THREE.MeshBasicMaterial({ map: horizonTex, depthWrite: false, fog: false })
);
horizonBackdrop.position.set(0, 6.0, -45);
scene.add(horizonBackdrop);

// 7. 2.5D Sprites (Stages 1-2) + 3D Instanced Pine Forest (Stage 3)
const treeMaterial = new THREE.SpriteMaterial({ map: treeTex, alphaTest: 0.15 });
const reedMaterial = new THREE.SpriteMaterial({ map: reedTex, alphaTest: 0.15 });

for (let i = 0; i < 20; i++) {
  const z = 10 - i * 1.9; // covers z = +10 down to -26 (Stages 1 & 2)
  const cx = riverCenterX(z);
  const side = i % 2 === 0 ? -1 : 1;

  const tree = new THREE.Sprite(treeMaterial);
  const scale = 1.65 + (i % 3) * 0.45;
  tree.scale.set(scale * 0.75, scale * 1.15, 1);
  tree.position.set(cx + side * (riverHalfWidth + 1.2 + (i % 4) * 1.4), scale * 0.5, z);
  scene.add(tree);

  const reed = new THREE.Sprite(reedMaterial);
  reed.scale.set(0.65, 0.9, 1);
  reed.position.set(cx - side * (riverHalfWidth + 0.15), 0.35, z - 0.5);
  scene.add(reed);
}

// 3D Instanced Pine Forest from z = -26 to -106 (only 3 draw calls total!)
const tree3DCount = 48;
const trunkGeo = new THREE.CylinderGeometry(0.12, 0.18, 1.1, 7);
const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.9 });
const coneLowerGeo = new THREE.ConeGeometry(0.95, 1.8, 8);
const coneUpperGeo = new THREE.ConeGeometry(0.68, 1.4, 8);
const foliageMat = new THREE.MeshStandardMaterial({ color: 0x2d6a4f, roughness: 0.85 });

const trunksInst = new THREE.InstancedMesh(trunkGeo, trunkMat, tree3DCount);
const lowerConesInst = new THREE.InstancedMesh(coneLowerGeo, foliageMat, tree3DCount);
const upperConesInst = new THREE.InstancedMesh(coneUpperGeo, foliageMat, tree3DCount);

const dummy = new THREE.Object3D();
for (let i = 0; i < tree3DCount; i++) {
  const z = -26 - i * 1.7;
  const cx = riverCenterX(z);
  const side = i % 2 === 0 ? -1 : 1;
  const x = cx + side * (riverHalfWidth + 1.3 + (i % 5) * 1.45);
  const s = 0.85 + (i % 3) * 0.28;

  dummy.position.set(x, 0.55 * s, z);
  dummy.scale.set(s, s, s);
  dummy.updateMatrix();
  trunksInst.setMatrixAt(i, dummy.matrix);

  dummy.position.set(x, 1.7 * s, z);
  dummy.updateMatrix();
  lowerConesInst.setMatrixAt(i, dummy.matrix);

  dummy.position.set(x, 2.75 * s, z);
  dummy.updateMatrix();
  upperConesInst.setMatrixAt(i, dummy.matrix);
}
scene.add(trunksInst, lowerConesInst, upperConesInst);

// 8. Checkpoints: Gate 1 (z = -18, 2.5D transition) & Gate 2 (z = -36, 3D transition)
const gate1TriggerZ = -16.2;
const checkpointGate1 = new THREE.Sprite(
  new THREE.SpriteMaterial({ map: gateTex, alphaTest: 0.1 })
);
checkpointGate1.scale.set(5.4, 4.0, 1);
checkpointGate1.position.set(riverCenterX(-18), 1.85, -18);
scene.add(checkpointGate1);

const gate2Z = -36;
const gate2TriggerZ = -34.2;
const gate2Group = new THREE.Group();
const pillarGeo = new THREE.BoxGeometry(0.45, 3.8, 0.45);
const pillarMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.6 });
for (const side of [-1, 1]) {
  const pillar = new THREE.Mesh(pillarGeo, pillarMat);
  pillar.position.set(side * 2.3, 1.9, 0);
  gate2Group.add(pillar);
}
const portalArch = new THREE.Mesh(
  new THREE.TorusGeometry(2.3, 0.1, 8, 24, Math.PI),
  new THREE.MeshBasicMaterial({ color: 0x7dd3fc })
);
portalArch.position.y = 3.2;
gate2Group.add(portalArch);
gate2Group.position.set(riverCenterX(gate2Z), 0, gate2Z);
scene.add(gate2Group);

// 9. Boat Group (2D Sprites for Stages 1-2, swapping cleanly to 3D Skiff in Stage 3)
const boatGroup = new THREE.Group();

const boatMesh = new THREE.Mesh(
  new THREE.PlaneGeometry(1.75, 0.88),
  new THREE.MeshBasicMaterial({ map: boatTex, transparent: true, alphaTest: 0.15, side: THREE.DoubleSide })
);
boatMesh.rotation.x = -Math.PI / 2;
boatMesh.position.y = 0.16;
boatGroup.add(boatMesh);

const travelerSprite = new THREE.Sprite(
  new THREE.SpriteMaterial({ map: travelerTex, alphaTest: 0.15 })
);
travelerSprite.scale.set(0.65, 0.86, 1);
travelerSprite.position.set(-0.08, 0.52, 0.05);
boatGroup.add(travelerSprite);

// 3D Boat & Traveler (built facing +X so boatGroup.rotation.y = PI/2 points forward along -Z)
const boat3DGroup = new THREE.Group();
const woodMat = new THREE.MeshStandardMaterial({ color: 0xa05a2c, roughness: 0.75 });
const trimMat = new THREE.MeshStandardMaterial({ color: 0xd99b66, roughness: 0.65 });

const hull3D = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.26, 0.62), woodMat);
hull3D.position.y = 0.14;
boat3DGroup.add(hull3D);

const bow3D = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.55, 4), trimMat);
bow3D.rotation.z = -Math.PI / 2;
bow3D.rotation.x = Math.PI / 4;
bow3D.position.set(0.92, 0.16, 0);
boat3DGroup.add(bow3D);

const cloak3D = new THREE.Mesh(
  new THREE.ConeGeometry(0.22, 0.62, 10),
  new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.8 })
);
cloak3D.position.set(-0.1, 0.48, 0);
boat3DGroup.add(cloak3D);

const head3D = new THREE.Mesh(
  new THREE.SphereGeometry(0.14, 12, 12),
  new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.6 })
);
head3D.position.set(-0.1, 0.86, 0);
boat3DGroup.add(head3D);

const bowLantern = new THREE.Mesh(
  new THREE.SphereGeometry(0.08, 8, 8),
  new THREE.MeshBasicMaterial({ color: 0xfde047 })
);
bowLantern.position.set(1.05, 0.34, 0);
boat3DGroup.add(bowLantern);

boat3DGroup.visible = false;
boatGroup.add(boat3DGroup);

const startZ = 2.0;
const startBankX = riverCenterX(startZ) - 1.35;
boatGroup.position.set(startBankX, 0.02, startZ);
scene.add(boatGroup);

orthoCamera.position.set(boatGroup.position.x * 0.35, 16, boatGroup.position.z + 3.0);
orthoCamera.lookAt(boatGroup.position.x * 0.35, 0, boatGroup.position.z - 2.0);

// 10. Clouds & Birds
const cloudMaterial = new THREE.SpriteMaterial({ map: cloudTex, transparent: true, depthWrite: false });
const clouds = [
  [-5.5, 4.5, 2.0, 4.4, 2.1, 0.28],
  [3.5, 5.2, -6.0, 5.0, 2.4, -0.22],
  [-3.0, 4.8, -14.0, 4.2, 2.0, 0.24],
  [5.0, 5.4, -22.0, 4.8, 2.3, -0.18],
  [-1.5, 5.0, -30.0, 4.6, 2.2, 0.20],
].map(([x, y, z, w, h, speed]) => {
  const sprite = new THREE.Sprite(cloudMaterial);
  sprite.scale.set(w, h, 1);
  sprite.position.set(x, y, z);
  scene.add(sprite);
  return { sprite, speed };
});

const birdMaterial = new THREE.SpriteMaterial({ map: birdTex, alphaTest: 0.15 });
const birds = [
  [-4.2, 3.2, -1.0, 0.95, 0.0],
  [3.8, 3.6, -8.5, -0.85, 1.8],
  [-2.5, 3.4, -16.0, 0.75, 3.2],
].map(([x, y, z, speedX, offset]) => {
  const sprite = new THREE.Sprite(birdMaterial);
  sprite.scale.set(0.75, 0.38, 1);
  sprite.position.set(x, y, z);
  scene.add(sprite);
  return { sprite, baseY: y, speedX, offset };
});

// 11. Constant Floating Tiny Pixels
const particleCount = 95;
const particlePositions = new Float32Array(particleCount * 3);
for (let i = 0; i < particleCount; i++) {
  particlePositions[i * 3] = (Math.random() - 0.5) * 20;
  particlePositions[i * 3 + 1] = Math.random() * 5.8;
  particlePositions[i * 3 + 2] = 6 - Math.random() * 34;
}
const particleGeometry = new THREE.BufferGeometry();
particleGeometry.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3));
const floatingPixels = new THREE.Points(
  particleGeometry,
  new THREE.PointsMaterial({
    color: 0xfef3c7,
    size: 2.5,
    sizeAttenuation: false,
    transparent: true,
    opacity: 0.85,
  })
);
scene.add(floatingPixels);

// Story State: 'banked' -> 'turning' -> 'stage1' -> 'stage2' -> 'stage3'
let phase = 'banked';
let turnProgress = 0;
let stage2Progress = 0;
let stage3Progress = 0;
let retroMix = 1.0;

// 12. Raycaster & Controls
const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();
const waterPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const hitPoint = new THREE.Vector3();
const boatScreenUv = new THREE.Vector2();
const boatProj = new THREE.Vector3();
const lookAtTarget = new THREE.Vector3();

const input = { left: false, right: false };
let isDragging = false;
let dragOffsetX = 0;
let targetX = null;

function isSailingPhase() {
  return phase === 'stage1' || phase === 'stage2' || phase === 'stage3';
}

function setRayFromPointer(clientX, clientY) {
  pointerNdc.set(
    (clientX / window.innerWidth) * 2 - 1,
    -(clientY / window.innerHeight) * 2 + 1
  );
  raycaster.setFromCamera(pointerNdc, activeCamera);
}

function launchBoat() {
  if (phase === 'banked') {
    phase = 'turning';
    storyEl.textContent = 'The boat turns toward the open river...';
  }
}

window.addEventListener('keydown', (e) => {
  if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
    launchBoat();
  }
  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') input.left = true;
  if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
    input.right = true;
    launchBoat();
  }
});

window.addEventListener('keyup', (e) => {
  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') input.left = false;
  if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') input.right = false;
});

window.addEventListener('pointerdown', (e) => {
  setRayFromPointer(e.clientX, e.clientY);

  const boatHits = raycaster.intersectObject(boatGroup, true);
  if (boatHits.length > 0) {
    launchBoat();
    if (isSailingPhase() && raycaster.ray.intersectPlane(waterPlane, hitPoint)) {
      isDragging = true;
      targetX = null;
      dragOffsetX = boatGroup.position.x - hitPoint.x;
      document.body.style.cursor = 'grabbing';
    }
    return;
  }

  if (isSailingPhase() && raycaster.ray.intersectPlane(waterPlane, hitPoint)) {
    const center = riverCenterX(boatGroup.position.z);
    targetX = Math.max(center - 1.45, Math.min(center + 1.45, hitPoint.x));
  }
});

window.addEventListener('pointermove', (e) => {
  if (!isDragging || !isSailingPhase()) return;
  setRayFromPointer(e.clientX, e.clientY);
  if (raycaster.ray.intersectPlane(waterPlane, hitPoint)) {
    const center = riverCenterX(boatGroup.position.z);
    boatGroup.position.x = Math.max(center - 1.45, Math.min(center + 1.45, hitPoint.x + dragOffsetX));
  }
});

function stopInteraction() {
  input.left = false;
  input.right = false;
  isDragging = false;
  document.body.style.cursor = 'default';
}

window.addEventListener('pointerup', stopInteraction);
window.addEventListener('pointercancel', stopInteraction);
window.addEventListener('blur', stopInteraction);

// 13. Resize Handler
window.addEventListener('resize', () => {
  const newAspect = window.innerWidth / window.innerHeight;
  orthoCamera.left = (-viewHeight * newAspect) / 2;
  orthoCamera.right = (viewHeight * newAspect) / 2;
  orthoCamera.updateProjectionMatrix();

  perspCamera.aspect = newAspect;
  perspCamera.updateProjectionMatrix();

  renderer.setSize(window.innerWidth, window.innerHeight);
  renderTarget.setSize(Math.max(1, window.innerWidth), Math.max(1, window.innerHeight));
  renderer.getDrawingBufferSize(postMaterial.uniforms.uResolution.value);
  postMaterial.uniforms.uAspect.value = newAspect;
});

// 14. Game Loop
let lastTime = 0;
let elapsed = 0;
const sailSpeed = 1.75;
const steerSpeed = 2.8;

function animate(currentTime) {
  requestAnimationFrame(animate);

  if (lastTime === 0) lastTime = currentTime;
  const dt = Math.min((currentTime - lastTime) / 1000, 0.1);
  lastTime = currentTime;
  elapsed += dt;

  // Phase 1: Bobbing gently by the bank
  if (phase === 'banked') {
    boatGroup.position.y = 0.02 + Math.sin(elapsed * 2.2) * 0.03;
  }

  // Phase 2: Turn 90° into the river
  if (phase === 'turning') {
    turnProgress = Math.min(1, turnProgress + dt * 0.65);
    const smooth = turnProgress * turnProgress * (3 - 2 * turnProgress);
    const center = riverCenterX(boatGroup.position.z);
    boatGroup.position.x = startBankX + (center - startBankX) * smooth;
    boatGroup.position.z -= dt * 0.55;
    boatGroup.rotation.y = (Math.PI / 2) * smooth;

    if (turnProgress >= 1) {
      phase = 'stage1';
      storyEl.textContent = 'Sail north to the Lantern Gate... (steer with A/D or drag)';
    }
  }

  // Sailing Controls (active in Stages 1, 2, and 3)
  if (isSailingPhase()) {
    boatGroup.position.z -= sailSpeed * dt;
    boatGroup.position.y = 0.02 + Math.sin(elapsed * 3.0) * 0.025;

    const center = riverCenterX(boatGroup.position.z);
    let steerDir = 0;

    if (!isDragging) {
      if (input.left) steerDir -= 1;
      if (input.right) steerDir += 1;

      if (steerDir !== 0) {
        targetX = null;
        boatGroup.position.x += steerDir * steerSpeed * dt;
      } else if (targetX !== null) {
        const diff = targetX - boatGroup.position.x;
        const step = steerSpeed * dt;
        if (Math.abs(diff) <= step) {
          boatGroup.position.x = targetX;
          targetX = null;
        } else {
          steerDir = Math.sign(diff);
          boatGroup.position.x += steerDir * step;
        }
      }
      boatGroup.position.x = Math.max(center - 1.45, Math.min(center + 1.45, boatGroup.position.x));
    }

    const targetYaw = Math.PI / 2 - steerDir * 0.16;
    boatGroup.rotation.y += (targetYaw - boatGroup.rotation.y) * Math.min(1, dt * 8);

    // Trigger Stage 2 (2.5D Mid-Angled + Subtle Zoom) at Gate 1
    if (phase === 'stage1' && boatGroup.position.z <= gate1TriggerZ) {
      phase = 'stage2';
      storyEl.textContent = 'Gate 1 crossed — zooming into 2.5D! Head for the Horizon Arch.';
    }

    // Trigger Stage 3 (Ground-Level Third-Person 3D Perspective) at Gate 2
    if (phase === 'stage2' && boatGroup.position.z <= gate2TriggerZ) {
      phase = 'stage3';
      activeCamera = perspCamera;
      perspCamera.position.copy(orthoCamera.position);
      boatMesh.visible = false;
      travelerSprite.visible = false;
      boat3DGroup.visible = true;
      scene.fog = new THREE.FogExp2(0x8ca1b8, 0.017);
      storyEl.textContent = 'Horizon Arch crossed — welcome to the 3D world!';
    }
  }

  // Camera Blend 1 -> 2: Top-Down Retro -> Mid-Angled 2.5D + Subtle Zoom
  if (phase === 'stage2' || phase === 'stage3') {
    stage2Progress = Math.min(1, stage2Progress + dt * 0.45);
  }
  const blend2 = stage2Progress * stage2Progress * (3 - 2 * stage2Progress);

  // Save ground level for 3D: Stage 2 stops at mid-height y = 9.2 and zooms gently (1.0 -> 1.16)
  const orthoCamY = 16.0 + (9.2 - 16.0) * blend2;
  const orthoZOffset = 3.0 + (8.5 - 3.0) * blend2;
  const orthoLookY = 0.0 + (0.4 - 0.0) * blend2;
  const orthoLookZOffset = -2.0 + (-5.5 - -2.0) * blend2;

  const targetZoom = 1.0 + 0.16 * blend2;
  if (Math.abs(orthoCamera.zoom - targetZoom) > 0.001) {
    orthoCamera.zoom = targetZoom;
    orthoCamera.updateProjectionMatrix();
  }

  boatMesh.rotation.x = -Math.PI / 2 + (Math.PI / 2 - Math.PI / 2.6) * blend2;

  retroMix = 1.0 - blend2;
  postMaterial.uniforms.uRetroMix.value = retroMix;
  postMaterial.uniforms.uPixelSize.value =
    (retroBlockCssPx + (1.0 - retroBlockCssPx) * blend2) * pixelRatio;

  const follow = 1 - Math.exp(-5 * dt);
  const desiredOrthoX = boatGroup.position.x * 0.35;
  const desiredOrthoZ = boatGroup.position.z + orthoZOffset;

  orthoCamera.position.y += (orthoCamY - orthoCamera.position.y) * follow;
  orthoCamera.position.x += (desiredOrthoX - orthoCamera.position.x) * follow;
  orthoCamera.position.z += (desiredOrthoZ - orthoCamera.position.z) * follow;

  lookAtTarget.set(
    orthoCamera.position.x * 0.5,
    orthoLookY,
    boatGroup.position.z + orthoLookZOffset
  );
  orthoCamera.lookAt(lookAtTarget);

  // Camera Blend 2 -> 3: 2.5D Mid-Angled -> Ground-Level Third-Person 3D
  if (phase === 'stage3') {
    stage3Progress = Math.min(1, stage3Progress + dt * 0.38);
    const blend3 = stage3Progress * stage3Progress * (3 - 2 * stage3Progress);

    // Widen FOV smoothly from ortho-like 29° to cinematic 56°
    perspCamera.fov = 29 + (56 - 29) * blend3;
    perspCamera.updateProjectionMatrix();

    // Drop down smoothly from y = 9.2 to ground-level third-person y = 1.55 behind the boat
    const pCamY = 9.2 + (1.55 - 9.2) * blend3;
    const pZOffset = 8.5 + (4.2 - 8.5) * blend3;
    const pLookY = 0.4 + (1.05 - 0.4) * blend3;
    const pLookZOffset = -5.5 + (-9.5 - -5.5) * blend3;

    perspCamera.position.y += (pCamY - perspCamera.position.y) * follow;
    perspCamera.position.x += (boatGroup.position.x * 0.85 - perspCamera.position.x) * follow;
    perspCamera.position.z += ((boatGroup.position.z + pZOffset) - perspCamera.position.z) * follow;

    lookAtTarget.set(
      boatGroup.position.x * 0.9,
      pLookY,
      boatGroup.position.z + pLookZOffset
    );
    perspCamera.lookAt(lookAtTarget);
  }

  // Loop the boat gently if you sail far past the 3D forest
  if (boatGroup.position.z < -95) {
    boatGroup.position.z = -38;
    perspCamera.position.z = boatGroup.position.z + 4.2;
  }

  // Keep sky/mountains pinned ahead of whichever camera is active
  horizonBackdrop.position.z = activeCamera.position.z - 52;
  horizonBackdrop.position.x = activeCamera.position.x * 0.65;
  groundMaterial.uniforms.uCameraZ.value = activeCamera.position.z;

  // Drift & wrap clouds and birds smoothly
  for (const cloud of clouds) {
    cloud.sprite.position.x += cloud.speed * dt;
    if (cloud.sprite.position.x > 14) cloud.sprite.position.x = -14;
    if (cloud.sprite.position.x < -14) cloud.sprite.position.x = 14;
    if (cloud.sprite.position.z > activeCamera.position.z + 2) {
      cloud.sprite.position.z -= 34;
    }
  }

  for (const bird of birds) {
    bird.sprite.position.x += bird.speedX * dt;
    bird.sprite.position.y = bird.baseY + Math.sin(elapsed * 5 + bird.offset) * 0.16;
    if (bird.sprite.position.x > 11) bird.sprite.position.x = -11;
    if (bird.sprite.position.x < -11) bird.sprite.position.x = 11;
    if (bird.sprite.position.z > activeCamera.position.z + 2) {
      bird.sprite.position.z -= 26;
    }
  }

  // Animate constant floating tiny pixels
  const posAttr = particleGeometry.attributes.position;
  for (let i = 0; i < particleCount; i++) {
    let py = posAttr.getY(i) + dt * 0.18;
    let px = posAttr.getX(i) + Math.sin(elapsed + i) * dt * 0.08;
    let pz = posAttr.getZ(i);

    if (py > 6.2) py = 0.05;
    if (pz > activeCamera.position.z + 2) pz -= 30;
    if (pz < activeCamera.position.z - 28) pz += 30;

    posAttr.setXYZ(i, px, py, pz);
  }
  posAttr.needsUpdate = true;

  groundMaterial.uniforms.uTime.value = elapsed;

  if (retroMix > 0.001) {
    postMaterial.uniforms.uTime.value = elapsed;
    boatProj.copy(boatGroup.position).project(activeCamera);
    boatScreenUv.set(boatProj.x * 0.5 + 0.5, boatProj.y * 0.5 + 0.5);
    postMaterial.uniforms.uBoatUv.value.copy(boatScreenUv);

    renderer.setRenderTarget(renderTarget);
    renderer.render(scene, activeCamera);
    renderer.setRenderTarget(null);
    renderer.render(postScene, postCamera);
  } else {
    renderer.render(scene, activeCamera);
  }
}

requestAnimationFrame(animate);