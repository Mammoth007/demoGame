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

// 5. Screen-to-World Converter (reuses one object to avoid memory garbage)
const pointerWorld = { x: 0, y: 0 };

function updatePointerWorld(clientX, clientY) {
  const ndcX = (clientX / window.innerWidth) * 2 - 1;
  const ndcY = -(clientY / window.innerHeight) * 2 + 1;
  pointerWorld.x = camera.position.x + ndcX * camera.right;
  pointerWorld.y = camera.position.y + ndcY * camera.top;
}

// 6. Drag, Click-to-Move & Keyboard Input
const input = { left: false, right: false };
let isDragging = false;
let dragOffsetX = 0;
let targetX = null; // world X position the player walks toward when you click the line
const hitRadius = 0.45;
const halfLimit = lineWidth / 2 - 0.25;

window.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') input.left = true;
  if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') input.right = true;
});

window.addEventListener('keyup', (e) => {
  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') input.left = false;
  if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') input.right = false;
});

window.addEventListener('pointerdown', (e) => {
  updatePointerWorld(e.clientX, e.clientY);

  const hitX = Math.abs(pointerWorld.x - player.position.x) <= hitRadius;
  const hitY = Math.abs(pointerWorld.y - player.position.y) <= hitRadius;

  if (hitX && hitY) {
    isDragging = true;
    targetX = null;
    dragOffsetX = player.position.x - pointerWorld.x;
    player.scale.set(1.2, 1.2, 1);
    player.material.color.setHex(0x7dd3fc);
    document.body.style.cursor = 'grabbing';
  } else {
    // Clicked away from the rectangle: set a target on that side of the line
    targetX = Math.max(-halfLimit, Math.min(halfLimit, pointerWorld.x));
  }
});

window.addEventListener('pointermove', (e) => {
  if (!isDragging) return;

  updatePointerWorld(e.clientX, e.clientY);
  const nextX = pointerWorld.x + dragOffsetX;
  player.position.x = Math.max(-halfLimit, Math.min(halfLimit, nextX));
});

function stopInteraction() {
  input.left = false;
  input.right = false;

  if (!isDragging) return;
  isDragging = false;
  player.scale.set(1, 1, 1);
  player.material.color.setHex(0x38bdf8);
  document.body.style.cursor = 'default';
}

window.addEventListener('pointerup', stopInteraction);
window.addEventListener('pointercancel', stopInteraction);
window.addEventListener('blur', stopInteraction);

// 7. Resize Handler
window.addEventListener('resize', () => {
  const newAspect = window.innerWidth / window.innerHeight;
  camera.left = (-viewHeight * newAspect) / 2;
  camera.right = (viewHeight * newAspect) / 2;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// 8. Game Loop
let lastTime = 0;
const moveSpeed = 4;

function animate(currentTime) {
  requestAnimationFrame(animate);

  if (lastTime === 0) lastTime = currentTime;
  const dt = Math.min((currentTime - lastTime) / 1000, 0.1);
  lastTime = currentTime;

  if (!isDragging) {
    let direction = 0;
    if (input.left) direction -= 1;
    if (input.right) direction += 1;

    if (direction !== 0) {
      targetX = null; // keyboard takes over immediately
      player.position.x += direction * moveSpeed * dt;
    } else if (targetX !== null) {
      const diff = targetX - player.position.x;
      const step = moveSpeed * dt;

      if (Math.abs(diff) <= step) {
        player.position.x = targetX;
        targetX = null;
      } else {
        player.position.x += Math.sign(diff) * step;
      }
    }

    player.position.x = Math.max(-halfLimit, Math.min(halfLimit, player.position.x));
  }

  const followFactor = 1 - Math.exp(-8 * dt);
  camera.position.x += (player.position.x - camera.position.x) * followFactor;

  renderer.render(scene, camera);
}

requestAnimationFrame(animate);