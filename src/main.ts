import './style.css';
import * as THREE from 'three';
import { DEFAULT_TRACK_LENGTH, DIFFICULTY_PRESETS, getBiomeForZ } from './config/gameConfig';
import type { DisasterType } from './types/events';
import { SoundEngine } from './audio/SoundEngine';
import { SkyAtmosphere } from './world/SkyAtmosphere';
import { DesertTrack } from './world/DesertTrack';
import { FloodWall } from './world/FloodWall';
import { RallyCar } from './vehicle/RallyCar';
import { VehiclePhysics, type VehicleInput } from './vehicle/VehiclePhysics';
import { ChaosDirector } from './chaos/ChaosDirector';
import { LiveClient } from './live/LiveClient';
import { HudManager } from './ui/HudManager';
import { SimulatorPanel } from './ui/SimulatorPanel';

const appEl = document.getElementById('app')!;
const stageWrapper = document.getElementById('stage-wrapper')!;
const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;

// Three.js Renderer & Scene
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(64, 9 / 16, 0.5, 650);

// Core Systems
const sound = new SoundEngine();
const sky = new SkyAtmosphere(scene);
const track = new DesertTrack(scene, DEFAULT_TRACK_LENGTH);
const flood = new FloodWall(scene);
const car = new RallyCar(scene);
const physics = new VehiclePhysics();
const hud = new HudManager();

let gameState: 'title' | 'playing' | 'ended' = 'title';
let autoRestartEnabled = false;
let autoRestartTimer: ReturnType<typeof setTimeout> | null = null;
let cameraShake = 0;

const chaos = new ChaosDirector(scene, sound, {
  onBanner: (action) => hud.showAlertBanner(action),
  onShake: (amount) => {
    cameraShake = Math.max(cameraShake, amount);
  },
  onEventLogged: (ev) => simPanel.appendLog(ev),
});
chaos.botEnabled = true;

const liveClient = new LiveClient({
  onEvent: (ev) => {
    if (gameState === 'playing') {
      chaos.enqueueLiveEvent(ev);
    } else {
      simPanel.appendLog(ev);
    }
  },
  onStatus: (status) => simPanel.updateConnectionStatus(status),
});

const simPanel = new SimulatorPanel({
  onTrigger: (action) => {
    sound.unlock();
    if (gameState === 'title') startGame();
    chaos.triggerManual(action);
  },
  onBotToggle: (enabled) => {
    chaos.botEnabled = enabled;
  },
  onAutoRestartToggle: (enabled) => {
    autoRestartEnabled = enabled;
  },
  onDifficultyChange: (profile) => {
    chaos.difficulty = profile;
  },
  onTrackLengthChange: (len) => {
    track.setTrackLength(len);
    resetRun(gameState === 'playing');
  },
  onConnectOffline: () => liveClient.setOffline(),
  onConnectTikFinityDirect: () => liveClient.connectTikFinityDirect(),
  onConnectBridgeDirect: (username, apiKey) =>
    liveClient.connectBridge('ws://127.0.0.1:8787', {
      type: 'connect_direct',
      username,
      apiKey,
    }),
  onConnectBridgeTikFinity: () =>
    liveClient.connectBridge('ws://127.0.0.1:8787', {
      type: 'connect_tikfinity',
    }),
});

// Input Handling
const keys = new Set<string>();
const HOTKEY_ACTIONS: Record<string, DisasterType> = {
  Digit1: 'lightning',
  Digit2: 'tornado',
  Digit3: 'boulder',
  Digit4: 'oil_slick',
  Digit5: 'crosswind',
  Digit6: 'tsunami_surge',
  Digit7: 'apocalypse_f5',
  Digit8: 'ally_supercharge',
};

window.addEventListener('keydown', (e) => {
  const tag = (e.target as HTMLElement)?.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

  if (e.code === 'Tab') {
    e.preventDefault();
    simPanel.toggle();
    return;
  }

  if (e.code === 'KeyR' && gameState === 'ended') {
    startGame();
    return;
  }

  if (HOTKEY_ACTIONS[e.code]) {
    sound.unlock();
    if (gameState === 'title') startGame();
    chaos.triggerManual(HOTKEY_ACTIONS[e.code], 'TeclaSim');
    return;
  }

  keys.add(e.code);
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
});

// UI Buttons
document.getElementById('btn-start')?.addEventListener('click', () => {
  sound.unlock();
  startGame();
});

document.getElementById('btn-restart')?.addEventListener('click', () => {
  sound.unlock();
  startGame();
});

const aspectBtn = document.getElementById('btn-aspect')!;
aspectBtn.addEventListener('click', () => {
  const isVertical = appEl.classList.contains('mode-vertical');
  appEl.classList.toggle('mode-vertical', !isVertical);
  appEl.classList.toggle('mode-wide', isVertical);
  aspectBtn.textContent = isVertical ? '16:9' : '9:16';
  resizeRenderer();
});

const muteBtn = document.getElementById('btn-mute')!;
muteBtn.addEventListener('click', () => {
  sound.unlock();
  const nextMuted = !sound.isMuted();
  sound.setMuted(nextMuted);
  muteBtn.textContent = nextMuted ? '🔇' : '🔊';
});

function resizeRenderer(): void {
  const rect = stageWrapper.getBoundingClientRect();
  const w = Math.max(1, Math.floor(rect.width));
  const h = Math.max(1, Math.floor(rect.height));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w < h ? 72 : 62;
  camera.updateProjectionMatrix();
}

window.addEventListener('resize', resizeRenderer);
resizeRenderer();

function resetRun(countAttempt: boolean): void {
  if (autoRestartTimer) {
    clearTimeout(autoRestartTimer);
    autoRestartTimer = null;
  }
  physics.reset(track);
  car.repairChassis();
  flood.reset();
  chaos.reset();
  track.update(physics.position.z);
  if (countAttempt) hud.recordNewAttempt();
}

function startGame(): void {
  hud.hideStartScreen();
  hud.hideEndScreen();
  resetRun(true);
  gameState = 'playing';
}

function endGame(victory: boolean, reason: string): void {
  if (gameState === 'ended') return;
  gameState = 'ended';
  if (victory) {
    hud.recordWin();
    sound.playVictory();
  } else {
    sound.playGameOver();
  }
  hud.showEndScreen({
    victory,
    distance: physics.position.z,
    reason,
    autoRestart: autoRestartEnabled,
  });

  if (autoRestartEnabled) {
    autoRestartTimer = setTimeout(() => {
      if (gameState === 'ended') startGame();
    }, 3000);
  }
}

// Initialize world for live animated title background
resetRun(false);
const clock = new THREE.Clock();
const camTargetPos = new THREE.Vector3();
const camLookAt = new THREE.Vector3();

function animate(): void {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);

  const input: VehicleInput = {
    forward: keys.has('KeyW') || keys.has('ArrowUp'),
    backward: keys.has('KeyS') || keys.has('ArrowDown'),
    left: keys.has('KeyA') || keys.has('ArrowLeft'),
    right: keys.has('KeyD') || keys.has('ArrowRight'),
    drift: keys.has('Space'),
    boost: keys.has('ShiftLeft') || keys.has('ShiftRight'),
    slamLeft: keys.has('KeyQ'),
    slamRight: keys.has('KeyE'),
  };

  if (gameState === 'playing') {
    const res = physics.update(dt, input, track);
    if (res.slammed) {
      sound.playSlam();
      cameraShake = Math.max(cameraShake, 0.25);
    }

    const preset = DIFFICULTY_PRESETS[chaos.difficulty];
    flood.update(
      dt,
      physics.position.x,
      physics.position.z,
      track.getTrackLength(),
      preset.floodBaseSpeed,
      preset.floodMaxSpeed,
      preset.floodRubberBandSpeed
    );

    chaos.update(dt, true, physics, car, track, flood, sky);

    // Check Win / Loss conditions
    if (physics.position.z >= track.getTrackLength()) {
      endGame(true, '¡Sobreviviste al caos del chat y alcanzaste El Arca!');
    } else if (flood.z >= physics.position.z - 2.2) {
      endGame(false, `Alcanzado por el Diluvio · Último golpe: ${chaos.lastAttacker}`);
    } else if (physics.health <= 0) {
      endGame(false, `Motor destruido · Último golpe: ${chaos.lastAttacker}`);
    }

    hud.updateBestDistance(physics.position.z);
  } else if (gameState === 'title') {
    // Subtle idle preview animation on title screen
    flood.update(dt, physics.position.x, physics.position.z, track.getTrackLength(), 0, 0, 0);
  }

  // Update Terrain, Sky, Car Visuals
  const biome = getBiomeForZ(physics.position.z, track.getTrackLength());
  track.update(physics.position.z);
  sky.setBiome(biome);
  sky.update(dt, physics.position);

  car.root.position.copy(physics.position);
  car.root.rotation.set(physics.pitch, physics.heading, physics.roll, 'YXZ');
  car.updateVisuals(
    dt,
    physics.speed,
    physics.steerAngle,
    physics.isBoosting,
    input.backward,
    physics.isDrifting,
    physics.health,
    physics.shieldTimer > 0,
    physics.grounded
  );

  // Dynamic 3rd-person arcade chase camera (Too Close style)
  const forwardVec = new THREE.Vector3(Math.sin(physics.heading), 0, Math.cos(physics.heading));
  const followDist = physics.isBoosting ? 12.2 : 10.6;
  const followHeight = appEl.classList.contains('mode-vertical') ? 5.6 : 4.8;

  camTargetPos
    .copy(physics.position)
    .addScaledVector(forwardVec, -followDist)
    .add(new THREE.Vector3(0, followHeight, 0));

  camera.position.lerp(camTargetPos, Math.min(1, dt * 8.5));

  // Camera shake on thunder/impacts
  if (cameraShake > 0.005) {
    camera.position.x += (Math.random() - 0.5) * cameraShake * 1.4;
    camera.position.y += (Math.random() - 0.5) * cameraShake * 1.1;
    cameraShake = Math.max(0, cameraShake - dt * 2.6);
  }

  // Dynamic FOV punch when boosting
  const baseFov = appEl.classList.contains('mode-vertical') ? 72 : 62;
  const targetFov = baseFov + (physics.isBoosting ? 11 : Math.min(6, physics.speed * 0.1));
  camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 6);
  camera.updateProjectionMatrix();

  camLookAt.copy(physics.position).addScaledVector(forwardVec, 14).add(new THREE.Vector3(0, 1.8, 0));
  camera.lookAt(camLookAt);

  // Continuous Web Audio + HUD update
  sound.updateContinuous(
    physics.speed,
    physics.isBoosting,
    physics.driftAmount,
    Math.max(0, physics.position.z - flood.z),
    gameState === 'playing'
  );

  hud.updateTelemetry({
    distance: physics.position.z,
    trackLength: track.getTrackLength(),
    floodZ: flood.z,
    biomeName: biome.name,
    speedMps: physics.speed,
    nitro: physics.nitro,
    health: physics.health,
    saboteurs: chaos.getTopSaboteurs(3),
  });

  renderer.render(scene, camera);
}

animate();
