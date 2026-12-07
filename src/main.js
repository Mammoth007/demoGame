import * as THREE from 'three';
import './style.css';

// 1. Scene
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0f19);

// 2. Orthographic Camera
const viewHeight = 10;
const aspect = window.innerWidth / window.innerHeight;
const camera = new THREE.OrthographicCamera(
  (-viewHeight * aspect) / 2,
  (viewHeight * aspect) / 2,
  viewHeight / 2,
  -viewHeight / 2,
  0.1,
  100
);
camera.position.z = 10;

// 3. WebGL Renderer
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

// 4. The 1D World (a horizontal line + the player)
const lineWidth = 10;
const lineGeometry = new THREE.PlaneGeometry(lineWidth, 0.05);
const lineMaterial = new THREE.MeshBasicMaterial({ color: 0x334155 });
const worldLine = new THREE.Mesh(lineGeometry, lineMaterial);
scene.add(worldLine);

const playerGeometry = new THREE.PlaneGeometry(0.45, 0.45);
const playerMaterial = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
const player = new THREE.Mesh(playerGeometry, playerMaterial);
player.position.z = 0.01;
scene.add(player);

// 5. Input State (Keyboard + Touch/Mouse)
const input = { left: false, right: false };

window.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') input.left = true;
  if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') input.right = true;
});

window.addEventListener('keyup', (e) => {
  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') input.left = false;
  if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') input.right = false;
});

window.addEventListener('pointerdown', (e) => {
  if (e.clientX < window.innerWidth / 2) {
    input.left = true;
    input.right = false;
  } else {
    input.right = true;
    input.left = false;
  }
});

function clearPointerInput() {
  input.left = false;
  input.right = false;
}

window.addEventListener('pointerup', clearPointerInput);
window.addEventListener('pointercancel', clearPointerInput);
window.addEventListener('blur', clearPointerInput);

// 6. Resize Handler
window.addEventListener('resize', () => {
  const newAspect = window.innerWidth / window.innerHeight;
  camera.left = (-viewHeight * newAspect) / 2;
  camera.right = (viewHeight * newAspect) / 2;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// 7. Game Loop
let lastTime = 0;
const moveSpeed = 4;
const halfLimit = lineWidth / 2 - 0.25;

function animate(currentTime) {
  requestAnimationFrame(animate);

  if (lastTime === 0) lastTime = currentTime;
  const dt = Math.min((currentTime - lastTime) / 1000, 0.1);
  lastTime = currentTime;

  // Move along the 1D X-axis only
  let direction = 0;
  if (input.left) direction -= 1;
  if (input.right) direction += 1;

  player.position.x += direction * moveSpeed * dt;
  player.position.x = Math.max(-halfLimit, Math.min(halfLimit, player.position.x));

  // Smoothly follow the player (so narrow portrait phones never lose sight of you)
  const followFactor = 1 - Math.exp(-8 * dt);
  camera.position.x += (player.position.x - camera.position.x) * followFactor;

  renderer.render(scene, camera);
}

requestAnimationFrame(animate);