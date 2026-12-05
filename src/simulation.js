import * as THREE from 'three';
import { getSeabedHeight } from './environment.js';
import {
  COMPARTMENTS,
  DEFAULT_SCENARIO,
  IMPACT_TIME,
  SIM_DURATION,
  runPhysicsSimulation,
  samplePhysicsState,
} from './physics.js';

export { COMPARTMENTS, DEFAULT_SCENARIO, IMPACT_TIME, SIM_DURATION };

export const PHASES = [
  {
    id: 'torpedo',
    label: 'Torpedo Fired',
    shortLabel: 'Torpedo',
    start: 0,
    end: 35,
    clockStart: '14:09:25',
    clockEnd: '14:10:00',
    narrative:
      'May 7, 1915 — Steaming at 18 knots off the Old Head of Kinsale, RMS Lusitania crosses the sights of SM U-20. At ~700 meters range, U-20 fires a single G/6 torpedo racing 35 seconds toward the starboard bow.',
  },
  {
    id: 'impact',
    label: 'Impact & Second Explosion',
    shortLabel: 'Impact',
    start: 35,
    end: 120,
    clockStart: '14:10:00',
    clockEnd: '14:11:25',
    narrative:
      'At 14:10:00 the torpedo breaches Boiler Room No. 1 and Starboard Coal Bunker 1, followed 4 seconds later by a secondary internal blast. Hydrostatic pressure drives rapid asymmetric starboard flooding.',
  },
  {
    id: 'list',
    label: 'Rapid Starboard List',
    shortLabel: 'List',
    start: 120,
    end: 565,
    clockStart: '14:11:25',
    clockEnd: '14:18:50',
    narrative:
      'Trapped floodwater in the starboard coal bunkers heels the ship steeply, dipping open lower starboard portholes below sea level and accelerating downflooding as power fails and steam propulsion dies.',
  },
  {
    id: 'bow_grounds',
    label: 'Bow Grounds & Stern Rises',
    shortLabel: 'Bow Grounds',
    start: 565,
    end: 1015,
    clockStart: '14:18:50',
    clockEnd: '14:26:20',
    narrative:
      'Forward compartments lose reserve buoyancy and plunge the bow into the 93 m seabed, while buoyant aft turbine and hold spaces still lift her counter stern and propellers high above the waves.',
  },
  {
    id: 'final_plunge',
    label: 'Final Plunge',
    shortLabel: 'Final Plunge',
    start: 1015,
    end: 1100,
    clockStart: '14:26:20',
    clockEnd: '14:27:45',
    narrative:
      'Downflooding cascades into the stern compartments. Once total floodwater mass exceeds reserve buoyancy, the liner pivots over her grounded bow and slips beneath the Atlantic surface.',
  },
  {
    id: 'descent',
    label: 'Underwater Descent',
    shortLabel: 'Descent',
    start: 1115,
    end: 1175,
    clockStart: '14:28:00',
    clockEnd: '14:29:00',
    narrative:
      'Negative buoyancy drives the 31,550-ton hull to the Irish Sea floor, rolling heavily onto her starboard side before resting on the seabed in a spreading cloud of silt.',
  },
  {
    id: 'wreck',
    label: 'Seafloor Wreck',
    shortLabel: 'Wreck',
    start: 1175,
    end: 1235,
    clockStart: '93m Depth',
    clockEnd: 'Seabed Wreck',
    narrative:
      'Settled on her starboard side at 93 meters depth, the collapsed Cunard funnels, snapped foremast, and scattered debris field emerge as the silt clears. Switch to ROV Dive or Orbit to explore the wreck.',
  },
];

const AFLOAT_PHASE = {
  id: 'afloat',
  label: 'Afloat (Stabilized)',
  shortLabel: 'Stabilized',
  start: 420,
  end: 1235,
  clockStart: '14:16:25',
  clockEnd: '14:30:00',
  narrative:
    'Under this "What-If" configuration, flooding stabilizes before reserve buoyancy is exhausted. Lusitania remains afloat with positive net buoyancy—demonstrating how cross-flooding or sealed lower portholes could have prevented capsizing.',
};

let currentScenario = { ...DEFAULT_SCENARIO };
let currentRun = runPhysicsSimulation(currentScenario);

export function getCurrentScenario() {
  return { ...currentScenario };
}

export function getPhysicsSummary() {
  return {
    scenario: { ...currentScenario },
    sank: currentRun.sank,
    bowGroundTime: currentRun.bowGroundTime,
    sinkTime: currentRun.sinkTime,
    settleTime: currentRun.settleTime,
    elapsedToSinkSec: currentRun.elapsedToSinkSec,
    finalRollDeg: currentRun.finalRollDeg,
    finalShipX: currentRun.finalShipX,
    impactShipX: currentRun.impactShipX,
  };
}

export function setPhysicsScenario(partialOpts = {}) {
  currentScenario = { ...currentScenario, ...partialOpts };
  currentRun = runPhysicsSimulation(currentScenario);
  return getPhysicsSummary();
}

export function evaluateForwardMotion(t) {
  const s = samplePhysicsState(currentRun, t);
  return { shipX: s.shipX, speed: s.speed };
}

function smoothStep(edge0, edge1, x) {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function formatClock(t) {
  const settleT = currentRun.settleTime ?? 1175;
  if (currentRun.sank && t >= settleT) return '93m Depth · Wreck';
  const totalSec = Math.round(14 * 3600 + 9 * 60 + 25 + t);
  const hh = Math.floor(totalSec / 3600);
  const mm = Math.floor((totalSec % 3600) / 60);
  const ss = totalSec % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

function formatElapsedSinceStrike(t) {
  const diff = Math.round(t - IMPACT_TIME);
  const sign = diff < 0 ? '-' : '+';
  const abs = Math.abs(diff);
  const mm = Math.floor(abs / 60);
  const ss = abs % 60;
  return `T${sign}${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

export function getPhaseAtTime(t) {
  if (t < IMPACT_TIME) return PHASES[0];
  if (t < 120) return PHASES[1];

  if (!currentRun.sank) {
    return t < 420 ? PHASES[2] : AFLOAT_PHASE;
  }

  const bowT = currentRun.bowGroundTime ?? 680;
  const sinkT = currentRun.sinkTime ?? 1110;
  const settleT = currentRun.settleTime ?? 1175;

  if (t < Math.max(240, bowT - 15)) return PHASES[2];
  if (t < Math.max(bowT + 30, sinkT - 85)) return PHASES[3];
  if (t < sinkT) return PHASES[4];
  if (t < settleT) return PHASES[5];
  return PHASES[6];
}

// Evaluates physics-driven ship state at any t in [0, 1235]
export function evaluateSimulation(tRaw) {
  const t = THREE.MathUtils.clamp(tRaw, 0, SIM_DURATION);
  const phase = getPhaseAtTime(t);
  const phys = samplePhysicsState(currentRun, t);

  const shipMatrix = new THREE.Matrix4();
  const euler = new THREE.Euler(
    THREE.MathUtils.degToRad(phys.rollDeg),
    THREE.MathUtils.degToRad(phys.yawDeg),
    THREE.MathUtils.degToRad(phys.pitchDeg),
    'YZX'
  );
  shipMatrix.compose(
    new THREE.Vector3(phys.shipX, phys.shipY, phys.shipZ),
    new THREE.Quaternion().setFromEuler(euler),
    new THREE.Vector3(1, 1, 1)
  );

  const impactAt35X = currentRun.impactShipX + 45.0;
  const curImpactWorld = new THREE.Vector3(45, 0.5, 13.0).applyMatrix4(shipMatrix);
  const torpedoImpactWorld =
    t <= IMPACT_TIME ? new THREE.Vector3(impactAt35X, -1.2, 13.1) : curImpactWorld;

  const secMode = currentScenario.secondaryExplosion;
  const breachStage =
    t < IMPACT_TIME ? 0 : t < IMPACT_TIME + 4 || secMode === 'none' ? 1 : 2;

  // Interior power fails progressively once boiler rooms flood
  const boilerFlood = Math.max(phys.compFills[3], phys.compFills[6]);
  let lightIntensity = 1.0;
  if (t > IMPACT_TIME && boilerFlood > 0.15) {
    const base = 1 - smoothStep(0.15, 0.72, boilerFlood);
    const flicker = Math.sin(t * 7.5) * 0.12 + Math.cos(t * 13) * 0.08;
    lightIntensity = THREE.MathUtils.clamp(base + flicker * base, 0, 1);
  }

  const propellerRpmFactor = t < 40 ? 1.0 : Math.max(0, 1 - smoothStep(40, 210, t));
  const boatDeployProgress = smoothStep(150, 460, t);

  // Funnels & foremast collapse only if the ship actually plunges to the seabed
  let funnel1Collapse = 0;
  let funnel2Collapse = 0;
  let funnel3Collapse = 0;
  let funnel4Bend = 0;
  let foremastCollapse = 0;

  if (currentRun.sank && currentRun.sinkTime !== null) {
    const sT = currentRun.sinkTime;
    const setT = currentRun.settleTime ?? sT + 75;
    funnel1Collapse = smoothStep(sT - 20, setT - 15, t);
    funnel2Collapse = smoothStep(sT - 5, setT - 8, t);
    funnel3Collapse = smoothStep(sT + 10, setT, t);
    funnel4Bend = smoothStep(sT + 25, setT + 5, t);
    foremastCollapse = smoothStep(sT + 15, setT + 2, t);
  }

  const keelDepth = Math.max(0, -(phys.shipY - 10.2 * Math.cos(THREE.MathUtils.degToRad(phys.rollDeg))));

  return {
    t,
    clockText: formatClock(t),
    elapsedText: formatElapsedSinceStrike(t),
    elapsedSinceStrikeSec: t - IMPACT_TIME,
    phase,
    shipX: phys.shipX,
    shipY: phys.shipY,
    shipZ: phys.shipZ,
    speed: phys.speed,
    rollDeg: phys.rollDeg,
    pitchDeg: phys.pitchDeg,
    yawDeg: phys.yawDeg,
    bowWorldY: phys.bowWorldY,
    sternWorldY: phys.sternWorldY,
    highestDeckY: phys.highestDeckY,
    keelDepth,
    floodTonnes: phys.floodTonnes,
    floodRateTpm: phys.floodRateTpm,
    buoyancyTonnes: phys.buoyancyTonnes,
    weightTonnes: phys.weightTonnes,
    netBuoyancyTonnes: phys.netBuoyancyTonnes,
    compFills: phys.compFills,
    breachStage,
    lightIntensity,
    propellerRpmFactor,
    boatDeployProgress,
    funnelCollapse: [funnel1Collapse, funnel2Collapse, funnel3Collapse, funnel4Bend],
    foremastCollapse,
    torpedoImpactWorld,
    sank: currentRun.sank,
    sinkTime: currentRun.sinkTime,
    settleTime: currentRun.settleTime,
    bowGroundTime: currentRun.bowGroundTime,
    impactShipX: currentRun.impactShipX,
    finalShipX: currentRun.finalShipX,
  };
}

// Applies evaluated state to the 3D ship group and articulated sub-parts
export function applySimulationToShip(simState, ship, dt) {
  const { group, parts } = ship;

  group.position.set(simState.shipX, simState.shipY, simState.shipZ);
  group.rotation.set(
    THREE.MathUtils.degToRad(simState.rollDeg),
    THREE.MathUtils.degToRad(simState.yawDeg),
    THREE.MathUtils.degToRad(simState.pitchDeg),
    'YZX'
  );

  ship.setBreachState(simState.breachStage);
  ship.setInteriorLights(simState.lightIntensity);
  ship.setPropellerSpin(dt * 8.5 * simState.propellerRpmFactor);

  const rollRad = THREE.MathUtils.degToRad(simState.rollDeg);
  for (let i = 0; i < parts.starboardBoats.length; i++) {
    const boat = parts.starboardBoats[i];
    const rp = boat.userData.restPos;
    const isLaunched = i < 6 && simState.t >= 200 + i * 42;
    if (isLaunched) {
      boat.visible = false;
    } else {
      boat.visible = true;
      const swing = smoothStep(0, 0.7, simState.boatDeployProgress);
      const drop = i < 6 ? smoothStep(0.3, 1.0, simState.boatDeployProgress) * 11 : swing * 1.4;
      boat.position.set(rp.x, rp.y - drop, rp.z + swing * 2.2);
      boat.rotation.set(-rollRad * 0.65 * swing, 0, 0);
    }
  }

  for (let i = 0; i < parts.portBoats.length; i++) {
    const boat = parts.portBoats[i];
    const rp = boat.userData.restPos;
    const inward = Math.min(1.6, rollRad * 2.2);
    boat.position.set(rp.x, rp.y - inward * 0.25, rp.z + inward);
    boat.rotation.set(-rollRad * 0.2, 0, 0);
  }

  group.updateMatrixWorld(true);
  const invShipMatrix = new THREE.Matrix4().copy(group.matrixWorld).invert();

  const seabedFunnelTargets = [
    { wx: simState.shipX + 36, wz: 28, yaw: 0.45 },
    { wx: simState.shipX + 12, wz: 31, yaw: 0.72 },
    { wx: simState.shipX - 16, wz: 27, yaw: 0.28 },
  ];

  for (let i = 0; i < 3; i++) {
    const funnel = parts.funnels[i];
    const c = simState.funnelCollapse[i];
    const rp = funnel.userData.restPos;
    const rr = funnel.userData.restRot;

    if (c <= 0.001) {
      funnel.position.copy(rp);
      funnel.rotation.copy(rr);
    } else {
      const tgt = seabedFunnelTargets[i];
      const wy = getSeabedHeight(tgt.wx, tgt.wz) + 2.4;
      const localTarget = new THREE.Vector3(tgt.wx, wy, tgt.wz).applyMatrix4(invShipMatrix);

      funnel.position.lerpVectors(rp, localTarget, c);
      funnel.rotation.set(
        THREE.MathUtils.lerp(rr.x, 0.22, c),
        THREE.MathUtils.lerp(rr.y, tgt.yaw, c),
        THREE.MathUtils.lerp(rr.z, -Math.PI * 0.38, c)
      );
    }
  }

  const f4 = parts.funnels[3];
  const f4Bend = simState.funnelCollapse[3];
  f4.position.copy(f4.userData.restPos);
  f4.rotation.set(
    THREE.MathUtils.lerp(f4.userData.restRot.x, 0.28, f4Bend),
    f4.userData.restRot.y,
    THREE.MathUtils.lerp(f4.userData.restRot.z, 0.24, f4Bend)
  );

  const mast = parts.foremast;
  const mc = simState.foremastCollapse;
  mast.position.copy(mast.userData.restPos);
  mast.rotation.set(
    THREE.MathUtils.lerp(mast.userData.restRot.x, 0.42, mc),
    mast.userData.restRot.y,
    THREE.MathUtils.lerp(mast.userData.restRot.z, -0.18, mc)
  );
}
