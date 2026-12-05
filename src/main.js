import * as THREE from 'three';
import { buildLusitania } from './shipBuilder.js';
import { buildEnvironment, getSeabedHeight } from './environment.js';
import { createEffects } from './effects.js';
import {
  COMPARTMENTS,
  DEFAULT_SCENARIO,
  IMPACT_TIME,
  SIM_DURATION,
  PHASES,
  evaluateSimulation,
  applySimulationToShip,
  setPhysicsScenario,
  getPhysicsSummary,
  getCurrentScenario,
} from './simulation.js';
import { createCameraController } from './cameraController.js';
import { createAudioEngine } from './audio.js';

const canvas = document.getElementById('sim-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const fog = new THREE.FogExp2('#9bc0d6', 0.00055);
scene.fog = fog;
scene.background = new THREE.Color('#9bc0d6');

const camera = new THREE.PerspectiveCamera(54, window.innerWidth / window.innerHeight, 0.4, 3400);
camera.position.set(-805, 26, 135);

// Lighting
const hemiLight = new THREE.HemisphereLight('#d9eeff', '#28455c', 0.95);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight('#fff2da', 2.4);
sunLight.position.set(220, 260, 210);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.bias = -0.0005;
sunLight.shadow.normalBias = 0.04;
sunLight.shadow.camera.near = 20;
sunLight.shadow.camera.far = 900;
const d = 190;
sunLight.shadow.camera.left = -d;
sunLight.shadow.camera.right = d;
sunLight.shadow.camera.top = d;
sunLight.shadow.camera.bottom = -d;
scene.add(sunLight);
scene.add(sunLight.target);

// World Modules
const ship = buildLusitania();
scene.add(ship.group);

const env = buildEnvironment(scene);
const effects = createEffects(scene);
const camCtrl = createCameraController(camera, canvas, getSeabedHeight, scene);
const audio = createAudioEngine();

// App State
let simTime = 0;
let isPlaying = true;
let playbackSpeed = 1.0;
let activePoi = 'overview';
let markersEnabled = true;
let hudHidden = false;
let decayValue = 0;

// DOM Elements
const hudEl = document.getElementById('hud');
const hudRestoreBtn = document.getElementById('btn-hud-restore');
const rovOverlay = document.getElementById('rov-overlay');
const orbitOverlay = document.getElementById('orbit-overlay');
const poiOverlay = document.getElementById('poi-overlay');

const clockBadge = document.getElementById('clock-badge');
const phaseBadge = document.getElementById('phase-badge');
const depthZoneBadge = document.getElementById('depth-zone-badge');
const phaseNarrative = document.getElementById('phase-narrative');

const telElapsed = document.getElementById('tel-elapsed');
const telCamDepth = document.getElementById('tel-cam-depth');
const telList = document.getElementById('tel-list');
const telPitch = document.getElementById('tel-pitch');
const telKeel = document.getElementById('tel-keel');
const telSpeed = document.getElementById('tel-speed');

const slider = document.getElementById('timeline-slider');
const phaseMarkersEl = document.getElementById('phase-markers');
const btnPlay = document.getElementById('btn-play');
const btnReset = document.getElementById('btn-reset');
const simTimeReadout = document.getElementById('sim-time-readout');

const btnExploreWreck = document.getElementById('btn-explore-wreck');
const btnAudio = document.getElementById('btn-audio');
const btnHudToggle = document.getElementById('btn-hud-toggle');
const btnLights = document.getElementById('btn-lights');
const btnSonar = document.getElementById('btn-sonar');
const btnMarkers = document.getElementById('btn-markers');
const btnDecay = document.getElementById('btn-decay');
const inspectorPanel = document.getElementById('inspector-panel');
const btnCollapseInspector = document.getElementById('btn-collapse-inspector');

const poiTitleEl = document.getElementById('poi-title');
const poiDescEl = document.getElementById('poi-desc');

// Physics & Flooding Lab Elements
const physicsPanel = document.getElementById('physics-panel');
const btnCollapsePhysics = document.getElementById('btn-collapse-physics');
const phyFloodEl = document.getElementById('phy-flood');
const phyFloodRateEl = document.getElementById('phy-flood-rate');
const phyBuoyEl = document.getElementById('phy-buoy');
const phySinkTimeEl = document.getElementById('phy-sink-time');
const compartmentSvg = document.getElementById('compartment-svg');
const btnPortholes = document.getElementById('btn-portholes');
const btnCrossflood = document.getElementById('btn-crossflood');
const btnResetScenario = document.getElementById('btn-reset-scenario');

// Build 2D Plan-View Compartment Cutaway SVG (Stern -120 on left, Bow +120 on right, Port -Z top, Stbd +Z bottom)
const SVG_NS = 'http://www.w3.org/2000/svg';
const hullOutline = document.createElementNS(SVG_NS, 'path');
hullOutline.setAttribute(
  'd',
  'M -118 -7 L -88 -12.5 L 55 -12.5 C 88 -11 108 -5.5 119 0 C 108 5.5 88 11 55 12.5 L -88 12.5 L -118 7 Z'
);
hullOutline.setAttribute('fill', 'rgba(12, 24, 36, 0.78)');
hullOutline.setAttribute('stroke', 'rgba(150, 205, 230, 0.55)');
hullOutline.setAttribute('stroke-width', '0.9');
compartmentSvg.appendChild(hullOutline);

const compSvgCells = COMPARTMENTS.map((c) => {
  // Map zMinFrac..zMaxFrac onto half-beam ~12.2, placing upper_stbd_accom cleanly as outer starboard strip
  const rect = document.createElementNS(SVG_NS, 'rect');
  const w = c.xMax - c.xMin;
  let yTop, h;
  if (c.id === 'upper_stbd_accom') {
    yTop = 12.6;
    h = 3.2;
  } else {
    const z0 = c.zMinFrac * 11.8;
    const z1 = c.zMaxFrac * 11.8;
    yTop = z0;
    h = z1 - z0;
  }
  rect.setAttribute('x', String(c.xMin));
  rect.setAttribute('y', String(yTop));
  rect.setAttribute('width', String(w));
  rect.setAttribute('height', String(h));
  rect.setAttribute('rx', '0.8');
  rect.setAttribute('class', 'comp-cell');
  rect.setAttribute('fill', 'rgba(28, 52, 74, 0.55)');

  const title = document.createElementNS(SVG_NS, 'title');
  title.textContent = `${c.name}: 0%`;
  rect.appendChild(title);
  compartmentSvg.appendChild(rect);
  return { def: c, rect, title };
});

function refreshScenarioUI() {
  const sc = getCurrentScenario();
  const sum = getPhysicsSummary();

  document.querySelectorAll('[data-sec]').forEach((b) => {
    b.classList.toggle('active', b.dataset.sec === sc.secondaryExplosion);
  });

  btnPortholes.classList.toggle('active', sc.openPortholes);
  btnPortholes.textContent = sc.openPortholes ? 'Portholes: Open (1915)' : 'Portholes: Closed';

  btnCrossflood.classList.toggle('active', sc.crossFlooding);
  btnCrossflood.textContent = sc.crossFlooding ? 'Cross-Flood: On' : 'Cross-Flood: Off (1915)';

  if (sum.sank && sum.elapsedToSinkSec !== null) {
    const mins = Math.floor(sum.elapsedToSinkSec / 60);
    const secs = Math.round(sum.elapsedToSinkSec % 60);
    phySinkTimeEl.textContent = `${mins}m ${String(secs).padStart(2, '0')}s`;
    phySinkTimeEl.classList.remove('pos');
    phySinkTimeEl.classList.add('neg');
  } else {
    phySinkTimeEl.textContent = 'Stays Afloat';
    phySinkTimeEl.classList.remove('neg');
    phySinkTimeEl.classList.add('pos');
  }
}

function applyScenarioChange(opts) {
  setPhysicsScenario(opts);
  refreshScenarioUI();
  const st = evaluateSimulation(simTime);
  applySimulationToShip(st, ship, 0);
}

// Build phase marker buttons along timeline
const markerButtons = [];
PHASES.forEach((p) => {
  const btn = document.createElement('button');
  btn.className = 'phase-marker-btn';
  btn.textContent = p.shortLabel;
  btn.addEventListener('click', () => {
    const sum = getPhysicsSummary();
    let targetT = p.start;
    if (p.id === 'torpedo') {
      targetT = 0.5;
    } else if (p.id === 'impact') {
      targetT = IMPACT_TIME;
    } else if (p.id === 'list') {
      targetT = 240;
    } else if (p.id === 'bow_grounds') {
      targetT = sum.bowGroundTime !== null ? Math.min(SIM_DURATION, sum.bowGroundTime + 15) : p.start;
    } else if (p.id === 'final_plunge') {
      targetT = sum.sinkTime !== null ? Math.max((sum.bowGroundTime ?? 700) + 35, sum.sinkTime - 70) : p.start;
    } else if (p.id === 'descent') {
      targetT = sum.sinkTime !== null ? Math.min(SIM_DURATION, sum.sinkTime + 8) : p.start;
    } else if (p.id === 'wreck') {
      targetT = SIM_DURATION;
    }
    setTime(targetT);
  });
  phaseMarkersEl.appendChild(btn);
  markerButtons.push({ phase: p, btn });
});

// Build floating POI pin elements
const POI_LABELS = {
  breach: 'Bow Breach',
  bridge: 'Bridge',
  funnels: 'Cunard Funnels',
  boats: 'Boat Deck',
  stern: 'Stern & Propellers',
  u20: 'SM U-20',
};
const poiPinElements = {};
for (const [id, label] of Object.entries(POI_LABELS)) {
  const pin = document.createElement('button');
  pin.className = 'poi-pin';
  pin.textContent = label;
  pin.addEventListener('click', () => focusPOI(id));
  poiOverlay.appendChild(pin);
  poiPinElements[id] = pin;
}

// State Helpers
function formatSec(sec) {
  const s = Math.floor(sec);
  const mm = Math.floor(s / 60);
  const ss = s % 60;
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

function updateCamModeButtons(mode) {
  document.querySelectorAll('[data-cam-mode]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.camMode === mode);
  });
  rovOverlay.classList.toggle('hidden', mode !== 'rov');
  orbitOverlay.classList.toggle('hidden', mode !== 'orbit');
}

camCtrl.onModeChange(updateCamModeButtons);

function setTime(t) {
  simTime = THREE.MathUtils.clamp(t, 0, SIM_DURATION);
  slider.value = String(simTime);
  const st = evaluateSimulation(simTime);
  applySimulationToShip(st, ship, 0);
  if (camCtrl.getMode() === 'orbit') {
    camCtrl.setOrbitTargetImmediate(new THREE.Vector3(st.shipX, st.shipY, st.shipZ));
  }
}

function setPlaying(val) {
  isPlaying = Boolean(val);
  btnPlay.textContent = isPlaying ? 'Pause' : 'Play';
}

function setMode(mode) {
  const st = evaluateSimulation(simTime);
  camCtrl.setMode(mode, st);
  updateCamModeButtons(camCtrl.getMode());
}

function focusPOI(id) {
  activePoi = id;
  document.querySelectorAll('.poi-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.poi === id);
  });
  Object.entries(poiPinElements).forEach(([pid, el]) => {
    el.classList.toggle('active', pid === id);
  });

  const st = evaluateSimulation(simTime);
  applySimulationToShip(st, ship, 0);
  const data = ship.getPOIWorldData(id, env.u20Group.position);

  poiTitleEl.textContent = data.title;
  poiDescEl.textContent = data.description;

  const targetMode = camCtrl.getMode() === 'rov' ? 'rov' : 'orbit';
  camCtrl.flyTo(data.recommendedCamPos, data.worldPos, 1.25, targetMode);
}

function jumpToWreck() {
  if (!getPhysicsSummary().sank) {
    applyScenarioChange({ ...DEFAULT_SCENARIO });
  }
  setPlaying(false);
  setTime(SIM_DURATION);
  const st = evaluateSimulation(SIM_DURATION);
  applySimulationToShip(st, ship, 0);

  const wreckCenter = new THREE.Vector3(st.shipX + 4, -82, st.shipZ + 6);
  const camPos = new THREE.Vector3(st.shipX + 145, -56, st.shipZ + 138);
  camCtrl.flyTo(camPos, wreckCenter, 1.1, 'rov');
  focusPOI('overview');
  // Re-apply ROV mode cleanly after focusPOI so user lands ready to pilot around the wreck
  camCtrl.flyTo(camPos, wreckCenter, 1.1, 'rov');
}

function setDecay(val) {
  decayValue = THREE.MathUtils.clamp(val, 0, 1);
  ship.setDecay(decayValue);
  const isDecayed = decayValue >= 0.5;
  btnDecay.classList.toggle('active', isDecayed);
  btnDecay.textContent = isDecayed ? 'State: Modern Decay' : 'State: 1915 Fresh';
}

function toggleLights(forceVal) {
  const next = typeof forceVal === 'boolean' ? forceVal : !camCtrl.getSpotlightsEnabled();
  camCtrl.setSpotlights(next);
  btnLights.classList.toggle('active', next);
}

function triggerSonar() {
  const st = evaluateSimulation(simTime);
  const origin =
    camCtrl.getMode() === 'rov'
      ? camera.position.clone()
      : new THREE.Vector3(st.shipX, Math.max(-90, st.shipY - 6), 4);
  env.triggerSonar(origin);
  audio.playSonarPing();
}

// Event Wiring
slider.addEventListener('input', () => {
  setTime(parseFloat(slider.value));
});

btnPlay.addEventListener('click', () => {
  if (!isPlaying && simTime >= SIM_DURATION - 0.1) {
    setTime(0);
  }
  setPlaying(!isPlaying);
});

btnReset.addEventListener('click', () => {
  setTime(0);
  setPlaying(true);
  setMode('cinematic');
  focusPOI('overview');
});

document.querySelectorAll('.speed-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    playbackSpeed = parseFloat(btn.dataset.speed);
    document.querySelectorAll('.speed-btn').forEach((b) => b.classList.toggle('active', b === btn));
  });
});

document.querySelectorAll('[data-cam-mode]').forEach((btn) => {
  btn.addEventListener('click', () => setMode(btn.dataset.camMode));
});

btnExploreWreck.addEventListener('click', jumpToWreck);

btnAudio.addEventListener('click', () => {
  const next = !audio.isEnabled();
  audio.setEnabled(next);
  btnAudio.textContent = next ? 'Audio On' : 'Audio Off';
  btnAudio.classList.toggle('active', next);
});

function toggleHud() {
  hudHidden = !hudHidden;
  hudEl.classList.toggle('hidden', hudHidden);
  hudRestoreBtn.classList.toggle('hidden', !hudHidden);
}
btnHudToggle.addEventListener('click', toggleHud);
hudRestoreBtn.addEventListener('click', toggleHud);

btnCollapseInspector.addEventListener('click', () => {
  const collapsed = inspectorPanel.classList.toggle('collapsed');
  btnCollapseInspector.textContent = collapsed ? '+' : '−';
});

btnCollapsePhysics.addEventListener('click', () => {
  const collapsed = physicsPanel.classList.toggle('collapsed');
  btnCollapsePhysics.textContent = collapsed ? '+' : '−';
});

document.querySelectorAll('[data-sec]').forEach((btn) => {
  btn.addEventListener('click', () => applyScenarioChange({ secondaryExplosion: btn.dataset.sec }));
});
btnPortholes.addEventListener('click', () => {
  applyScenarioChange({ openPortholes: !getCurrentScenario().openPortholes });
});
btnCrossflood.addEventListener('click', () => {
  applyScenarioChange({ crossFlooding: !getCurrentScenario().crossFlooding });
});
btnResetScenario.addEventListener('click', () => {
  applyScenarioChange({ ...DEFAULT_SCENARIO });
});

refreshScenarioUI();

document.querySelectorAll('.poi-btn').forEach((btn) => {
  btn.addEventListener('click', () => focusPOI(btn.dataset.poi));
});

btnLights.addEventListener('click', () => toggleLights());
btnSonar.addEventListener('click', triggerSonar);
btnMarkers.addEventListener('click', () => {
  markersEnabled = !markersEnabled;
  btnMarkers.classList.toggle('active', markersEnabled);
  poiOverlay.classList.toggle('hidden', !markersEnabled);
});
btnDecay.addEventListener('click', () => setDecay(decayValue >= 0.5 ? 0 : 1));

window.addEventListener('keydown', (e) => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
  if (e.code === 'Space' && camCtrl.getMode() !== 'rov') {
    e.preventDefault();
    setPlaying(!isPlaying);
  } else if (e.code === 'KeyL') {
    toggleLights();
  } else if (e.code === 'KeyP') {
    triggerSonar();
  } else if (e.code === 'KeyM') {
    markersEnabled = !markersEnabled;
    btnMarkers.classList.toggle('active', markersEnabled);
    poiOverlay.classList.toggle('hidden', !markersEnabled);
  } else if (e.code === 'KeyH') {
    toggleHud();
  }
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Initialize default POI text
focusPOI('overview');
setMode('cinematic');

// Dynamic Water-Surface Atmosphere & Fog Transition
const surfaceSkyCol = new THREE.Color('#9bc0d6');
const shallowWaterCol = new THREE.Color('#1ca7c9');
const deepWaterCol = new THREE.Color('#0a5275');
const tmpColor = new THREE.Color();

function updateAtmosphereForCamera() {
  const y = camera.position.y;
  if (y >= 0) {
    env.skyDome.visible = true;
    scene.background.copy(surfaceSkyCol);
    fog.color.copy(surfaceSkyCol);
    fog.density = 0.00052;
    sunLight.intensity = 2.4;
    hemiLight.intensity = 0.95;
    hemiLight.color.set('#d9eeff');
    hemiLight.groundColor.set('#28455c');
    renderer.toneMappingExposure = 1.05;
  } else {
    env.skyDome.visible = false;
    const depth = -y;
    const depthFrac = THREE.MathUtils.clamp(depth / 93, 0, 1);
    tmpColor.lerpColors(shallowWaterCol, deepWaterCol, Math.pow(depthFrac, 0.72));
    scene.background.copy(tmpColor);
    fog.color.copy(tmpColor);
    // Crystal-clear tropical underwater visibility so the full 240m vessel is visible
    fog.density = THREE.MathUtils.lerp(0.0012, 0.0020, depthFrac);
    sunLight.intensity = THREE.MathUtils.lerp(2.1, 1.45, depthFrac);
    hemiLight.intensity = THREE.MathUtils.lerp(1.15, 0.92, depthFrac);
    hemiLight.color.set('#7be6ff');
    hemiLight.groundColor.set('#2c6b78');
    renderer.toneMappingExposure = THREE.MathUtils.lerp(1.08, 1.18, depthFrac);
  }
}

// Project 3D POI markers onto screen overlay
const projVec = new THREE.Vector3();
function updatePOIMarkers(simState) {
  if (!markersEnabled || hudHidden) return;

  const w = window.innerWidth;
  const h = window.innerHeight;
  for (const [id, el] of Object.entries(poiPinElements)) {
    // Hide U-20 marker when deep underwater exploring the seabed wreck
    if (id === 'u20' && camera.position.y < -25) {
      el.classList.add('hidden');
      continue;
    }

    const data = ship.getPOIWorldData(id, env.u20Group.position);
    projVec.copy(data.worldPos).project(camera);

    // Behind camera or too far from view frustum
    if (projVec.z > 1 || projVec.z < -1) {
      el.classList.add('hidden');
      continue;
    }
    const sx = (projVec.x * 0.5 + 0.5) * w;
    const sy = (-projVec.y * 0.5 + 0.5) * h;

    if (sx < 20 || sx > w - 20 || sy < 70 || sy > h - 110) {
      el.classList.add('hidden');
      continue;
    }
    el.classList.remove('hidden');
    el.style.left = `${sx.toFixed(1)}px`;
    el.style.top = `${sy.toFixed(1)}px`;
  }
}

function updateHUD(simState) {
  clockBadge.textContent = simState.clockText;
  phaseBadge.textContent = simState.phase.label;
  phaseNarrative.textContent = simState.phase.narrative;

  const camDepth = Math.max(0, -camera.position.y);
  if (camera.position.y >= 0) {
    depthZoneBadge.textContent = 'Surface · Celtic / Irish Sea';
  } else if (camDepth < 45) {
    depthZoneBadge.textContent = `Subsurface · ${camDepth.toFixed(1)} m`;
  } else {
    depthZoneBadge.textContent = `Seabed Twilight · ${camDepth.toFixed(1)} m`;
  }

  telElapsed.textContent = simState.elapsedText;
  telCamDepth.textContent = `${camDepth.toFixed(1)} m`;
  telList.textContent = `${simState.rollDeg.toFixed(1)}°`;
  telPitch.textContent = `${simState.pitchDeg.toFixed(1)}°`;
  telKeel.textContent = `${simState.keelDepth.toFixed(1)} m`;
  telSpeed.textContent = `${(simState.speed * 1.94384).toFixed(1)} kt`;

  slider.value = String(simTime);
  const sum = getPhysicsSummary();
  const sinkLabel = sum.sank && sum.elapsedToSinkSec !== null
    ? `${Math.floor(sum.elapsedToSinkSec / 60)}m${String(Math.round(sum.elapsedToSinkSec % 60)).padStart(2, '0')}s to sink`
    : 'stays afloat';
  simTimeReadout.textContent = `${formatSec(simTime)} / ${formatSec(SIM_DURATION)} (${sinkLabel})`;

  // Live Hydrostatics & 2D Compartment Cutaway
  phyFloodEl.textContent = `${Math.round(simState.floodTonnes).toLocaleString()} t`;
  const rateTpm = Math.round(simState.floodRateTpm || 0);
  phyFloodRateEl.textContent = rateTpm > 0 ? `+${rateTpm.toLocaleString()} t/min` : '0 t/min';
  phyFloodRateEl.classList.toggle('active', rateTpm > 0);
  const netB = Math.round(simState.netBuoyancyTonnes) || 0;
  phyBuoyEl.textContent = `${netB > 0 ? '+' : ''}${netB.toLocaleString()} t`;
  phyBuoyEl.classList.toggle('neg', netB < -50);
  phyBuoyEl.classList.toggle('pos', netB >= -50);

  for (let i = 0; i < compSvgCells.length; i++) {
    const f = simState.compFills[i] ?? 0;
    const cell = compSvgCells[i];
    if (f <= 0.01) {
      cell.rect.setAttribute('fill', 'rgba(26, 48, 68, 0.55)');
    } else {
      const alpha = (0.28 + f * 0.68).toFixed(2);
      const r = Math.round(40 + (1 - f) * 20);
      const g = Math.round(170 + f * 50);
      const b = Math.round(220 + f * 35);
      cell.rect.setAttribute('fill', `rgba(${r}, ${g}, ${b}, ${alpha})`);
    }
    cell.title.textContent = `${cell.def.name}: ${Math.round(f * 100)}%`;
  }

  for (const m of markerButtons) {
    m.btn.classList.toggle('active', m.phase.id === simState.phase.id);
  }
}

// Main Loop
let lastTime = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.08, (now - lastTime) / 1000);
  lastTime = now;

  if (isPlaying) {
    simTime += dt * playbackSpeed;
    if (simTime >= SIM_DURATION) {
      simTime = SIM_DURATION;
      setPlaying(false);
    }
  }

  const simState = evaluateSimulation(simTime);
  applySimulationToShip(simState, ship, isPlaying ? dt * playbackSpeed : 0);

  // Keep directional shadow frustum centered near the moving/sinking ship
  sunLight.position.set(simState.shipX + 220, Math.max(120, simState.shipY + 260), 210);
  sunLight.target.position.set(simState.shipX, simState.shipY, 0);

  camCtrl.update(simState, dt);
  env.update(simTime, simState, camera, dt);
  effects.update(simTime, simState, ship, dt, isPlaying, playbackSpeed);
  audio.update(simTime, camera.position.y, isPlaying);

  updateAtmosphereForCamera();
  updateHUD(simState);
  updatePOIMarkers(simState);

  renderer.render(scene, camera);
}

requestAnimationFrame(animate);

// Programmatic inspection & testing API
window.__lusitaniaSim = {
  setTime,
  setPlaying,
  setMode,
  jumpToWreck,
  focusPOI,
  setDecay,
  toggleLights,
  triggerSonar,
  setScenario: applyScenarioChange,
  getPhysicsSummary,
  getState: () => {
    const st = evaluateSimulation(simTime);
    return {
      simTime,
      isPlaying,
      mode: camCtrl.getMode(),
      decayValue,
      spotlightsEnabled: camCtrl.getSpotlightsEnabled(),
      cameraPos: camera.position.toArray(),
      shipPos: [st.shipX, st.shipY, st.shipZ],
      rollDeg: st.rollDeg,
      pitchDeg: st.pitchDeg,
      floodTonnes: st.floodTonnes,
      floodRateTpm: st.floodRateTpm,
      bowWorldY: st.bowWorldY,
      sternWorldY: st.sternWorldY,
      netBuoyancyTonnes: st.netBuoyancyTonnes,
      phase: st.phase.id,
      sank: st.sank,
    };
  },
};
