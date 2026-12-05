import {
  clamp,
  hullHalfBeam,
  hullDeckHeight,
  hullKeelY,
  hullSectionCoords,
  getSeabedHeight,
} from './hullMath.js';

export const IMPACT_TIME = 35; // 14:10:00 (torpedo fired 14:09:25)
export const SIM_DURATION = 1235; // 14:30:00 (20m35s total)

const RHO_SEA = 1025; // kg/m^3
const G = 9.81; // m/s^2
const V0 = 9.26; // 18.0 knots in m/s
const TARGET_FINAL_X = 315.0; // Wreck resting site over seabed trench

export const DEFAULT_SCENARIO = {
  secondaryExplosion: 'historical', // 'historical' | 'minor' | 'none'
  openPortholes: true,
  crossFlooding: false,
};

// 14 historically grounded internal watertight/subdivision compartments
export const COMPARTMENTS = [
  { id: 'forepeak', name: 'Forepeak & Chain Locker', xMin: 92, xMax: 118, zMinFrac: -1, zMaxFrac: 1, yMinFrac: 0, yMaxFrac: 1, perm: 0.85, role: 'center' },
  { id: 'hold1_fwd', name: 'Fwd Cargo Holds 1–2', xMin: 56, xMax: 92, zMinFrac: -1, zMaxFrac: 1, yMinFrac: 0, yMaxFrac: 1, perm: 0.82, role: 'center' },

  { id: 'bunker_stbd_1', name: 'Stbd Coal Bunker 1', xMin: 24, xMax: 56, zMinFrac: 0.42, zMaxFrac: 1, yMinFrac: 0, yMaxFrac: 0.82, perm: 0.76, role: 'stbd' },
  { id: 'boiler1', name: 'Boiler Room No. 1', xMin: 24, xMax: 56, zMinFrac: -0.42, zMaxFrac: 0.42, yMinFrac: 0, yMaxFrac: 0.78, perm: 0.84, role: 'center' },
  { id: 'bunker_port_1', name: 'Port Coal Bunker 1', xMin: 24, xMax: 56, zMinFrac: -1, zMaxFrac: -0.42, yMinFrac: 0, yMaxFrac: 0.82, perm: 0.76, role: 'port' },

  { id: 'bunker_stbd_2', name: 'Stbd Coal Bunker 2', xMin: -8, xMax: 24, zMinFrac: 0.42, zMaxFrac: 1, yMinFrac: 0, yMaxFrac: 0.82, perm: 0.76, role: 'stbd' },
  { id: 'boiler2_3', name: 'Boiler Rooms 2 & 3', xMin: -8, xMax: 24, zMinFrac: -0.42, zMaxFrac: 0.42, yMinFrac: 0, yMaxFrac: 0.78, perm: 0.84, role: 'center' },
  { id: 'bunker_port_2', name: 'Port Coal Bunker 2', xMin: -8, xMax: 24, zMinFrac: -1, zMaxFrac: -0.42, yMinFrac: 0, yMaxFrac: 0.82, perm: 0.76, role: 'port' },

  { id: 'bunker_stbd_3', name: 'Stbd Coal Bunker 3', xMin: -38, xMax: -8, zMinFrac: 0.42, zMaxFrac: 1, yMinFrac: 0, yMaxFrac: 0.82, perm: 0.76, role: 'stbd' },
  { id: 'boiler4', name: 'Boiler Room No. 4', xMin: -38, xMax: -8, zMinFrac: -0.42, zMaxFrac: 0.42, yMinFrac: 0, yMaxFrac: 0.78, perm: 0.84, role: 'center' },
  { id: 'bunker_port_3', name: 'Port Coal Bunker 3', xMin: -38, xMax: -8, zMinFrac: -1, zMaxFrac: -0.42, yMinFrac: 0, yMaxFrac: 0.82, perm: 0.76, role: 'port' },

  { id: 'turbines', name: 'Turbine & Engine Rooms', xMin: -74, xMax: -38, zMinFrac: -1, zMaxFrac: 1, yMinFrac: 0, yMaxFrac: 0.8, perm: 0.84, role: 'center' },
  { id: 'aft_holds', name: 'Aft Holds & Steering', xMin: -115, xMax: -74, zMinFrac: -1, zMaxFrac: 1, yMinFrac: 0, yMaxFrac: 1, perm: 0.85, role: 'center' },
  { id: 'upper_stbd_accom', name: 'Stbd Lower Cabins & Promenade', xMin: -48, xMax: 54, zMinFrac: 0.25, zMaxFrac: 1, yMinFrac: 0.65, yMaxFrac: 1.24, perm: 0.88, role: 'stbd_upper' },
];

// Build volumetric buoyancy cells directly from hullMath.js
function buildBuoyancyCells() {
  const cells = [];
  const nx = 26;
  const xMin = -118;
  const xMax = 118;
  const dx = (xMax - xMin) / nx;
  const vBounds = [0, 0.18, 0.36, 0.52, 0.68, 0.84, 1.0];
  const zBounds = [-1.0, -0.5, 0.0, 0.5, 1.0];

  for (let ix = 0; ix < nx; ix++) {
    const x = xMin + (ix + 0.5) * dx;
    const keelY = hullKeelY(x);
    const deckY = hullDeckHeight(x);
    const H = deckY - keelY;

    for (let j = 0; j < vBounds.length - 1; j++) {
      const v0 = vBounds[j];
      const v1 = vBounds[j + 1];
      const vMid = 0.5 * (v0 + v1);
      const cellH = (v1 - v0) * H;
      const y = keelY + vMid * H;
      const halfZ = Math.abs(hullSectionCoords(x, vMid, 1).z);

      for (let kz = 0; kz < zBounds.length - 1; kz++) {
        const zf0 = zBounds[kz];
        const zf1 = zBounds[kz + 1];
        const zMidFrac = 0.5 * (zf0 + zf1);
        const cellW = (zf1 - zf0) * halfZ;
        const z = zMidFrac * halfZ;
        const vol = dx * cellW * cellH;
        if (vol > 0.5) {
          cells.push({ x, y, z, vol, h: cellH, w: cellW });
        }
      }
    }
  }
  return cells;
}

// Build compartment geometry & capacity from hullMath.js
function buildCompartmentSpecs() {
  return COMPARTMENTS.map((def) => {
    const samples = 6;
    const dx = (def.xMax - def.xMin) / samples;
    let totalVol = 0;
    let sumX = 0;
    let sumY = 0;
    let sumZ = 0;
    let minY = Infinity;
    let maxY = -Infinity;
    let maxZAbs = 0;

    for (let i = 0; i < samples; i++) {
      const x = def.xMin + (i + 0.5) * dx;
      const kY = hullKeelY(x);
      const dY = hullDeckHeight(x);
      const H = dY - kY;
      const y0 = kY + def.yMinFrac * H;
      const y1 = kY + def.yMaxFrac * H;
      const sliceH = y1 - y0;
      const vMid = 0.5 * (def.yMinFrac + def.yMaxFrac);
      const halfZ = Math.max(0.2, Math.abs(hullSectionCoords(x, vMid, 1).z));
      const z0 = def.zMinFrac * halfZ;
      const z1 = def.zMaxFrac * halfZ;
      const sliceW = z1 - z0;
      const vol = dx * sliceW * sliceH * def.perm;

      totalVol += vol;
      sumX += x * vol;
      sumY += 0.5 * (y0 + y1) * vol;
      sumZ += 0.5 * (z0 + z1) * vol;
      if (y0 < minY) minY = y0;
      if (y1 > maxY) maxY = y1;
      maxZAbs = Math.max(maxZAbs, Math.abs(z0), Math.abs(z1));
    }

    const xMid = sumX / totalVol;
    const yMid = sumY / totalVol;
    const zMid = sumZ / totalVol;
    const halfWidth = Math.max(1.2, 0.5 * (def.zMaxFrac - def.zMinFrac) * hullHalfBeam(xMid));

    return {
      ...def,
      vMax: totalVol,
      cx: xMid,
      cy: yMid,
      cz: zMid,
      minY,
      maxY,
      halfLen: 0.5 * (def.xMax - def.xMin),
      halfWidth,
    };
  });
}

// 16 hull contact points for seabed collision
function buildContactPoints() {
  const pts = [
    { x: 118, y: -3.8, z: 0 }, // bow stem
    { x: 105, y: -7.6, z: 0 }, // forefoot
    { x: 75, y: -10.2, z: 0 },
    { x: 30, y: -10.2, z: 0 },
    { x: -20, y: -10.2, z: 0 },
    { x: -75, y: -10.2, z: 0 },
    { x: -116, y: -6.2, z: 0 }, // rudder/stern heel
  ];
  for (const x of [75, 30, -25, -75]) {
    const bilge = hullSectionCoords(x, 0.14, 1);
    pts.push({ x: bilge.x, y: bilge.y, z: bilge.z });
    pts.push({ x: bilge.x, y: bilge.y, z: -bilge.z });
    const sheer = hullSectionCoords(x, 1.0, 1);
    pts.push({ x: sheer.x, y: sheer.y, z: sheer.z });
  }
  // Starboard boat deck gunwale edge so 72° resting list stabilizes cleanly
  pts.push({ x: 35, y: 14.2, z: 10.9 });
  pts.push({ x: -25, y: 14.2, z: 10.9 });
  return pts;
}

const BUOYANCY_CELLS = buildBuoyancyCells();
const COMP_SPECS = buildCompartmentSpecs();
const CONTACT_POINTS = buildContactPoints();

// Compute rotation matrix R for Three.js Euler order 'YZX'
// rotX = roll (+stbd down), rotY = yaw, rotZ = pitch (-bow down)
function computeRotationMatrixYZX(rx, ry, rz) {
  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const cz = Math.cos(rz), sz = Math.sin(rz);

  // R = Ry * Rz * Rx
  return [
    cy * cz, cy * (-sz * cx) + sy * sx, cy * (sz * sx) + sy * cx,
    sz, cz * cx, -cz * sx,
    -sy * cz, sy * sz * cx + cy * sx, -sy * sz * sx + cy * cx,
  ];
}

// Precompute intact displacement & hydrostatics at y=0, roll=0, pitch=0
function computeIntactHydrostatics() {
  let vol0 = 0;
  let sumX = 0;
  let sumY = 0;
  for (const c of BUOYANCY_CELLS) {
    const sub = clamp((0 - (c.y - 0.5 * c.h)) / c.h, 0, 1);
    const dv = c.vol * sub;
    vol0 += dv;
    sumX += c.x * dv;
    sumY += (c.y - 0.5 * (1 - sub) * c.h) * dv;
  }
  const xb0 = sumX / vol0;
  const kb0 = sumY / vol0;

  // Measure transverse metacentric height KM_T via 1° roll perturbation
  const dPhi = (1 * Math.PI) / 180;
  const R = computeRotationMatrixYZX(dPhi, 0, 0);
  let sumMz = 0;
  let sumV = 0;
  for (const c of BUOYANCY_CELLS) {
    const wy = R[3] * c.x + R[4] * c.y + R[5] * c.z;
    const wz = R[6] * c.x + R[7] * c.y + R[8] * c.z;
    const effH = Math.max(0.6, Math.abs(R[4]) * c.h + Math.abs(R[5]) * c.w);
    const sub = clamp((0 - (wy - 0.5 * effH)) / effH, 0, 1);
    const dv = c.vol * sub;
    sumV += dv;
    sumMz += wz * dv;
  }
  const zbRoll = sumMz / sumV;
  // Restoring arm GZ = yG*sin(dPhi) + zbRoll -> KM_T ≈ -zbRoll / sin(dPhi)
  // Notice: at positive roll (+stbd down), wz of buoyancy center shifts +Z (starboard), creating -X restoring torque!
  const kmT = zbRoll / Math.sin(dPhi);
  // Target historical lightly-ballasted service GM_T = 0.85 m
  const yG0 = kmT - 0.85;

  return {
    vol0,
    mass0: vol0 * RHO_SEA,
    xb0,
    kb0,
    kmT,
    yG0,
  };
}

export const INTACT = computeIntactHydrostatics();

function worldPoint(px, py, pz, shipX, shipY, shipZ, R) {
  return {
    x: shipX + R[0] * px + R[1] * py + R[2] * pz,
    y: shipY + R[3] * px + R[4] * py + R[5] * pz,
    z: shipZ + R[6] * px + R[7] * py + R[8] * pz,
  };
}

// Orifice Bernoulli inflow/outflow into a compartment
function orificeFlow(ox, oy, oz, area, comp, fillFrac, shipX, shipY, shipZ, R) {
  if (area <= 0) return 0;
  const wp = worldPoint(ox, oy, oz, shipX, shipY, shipZ, R);
  const extDepth = Math.max(0, -wp.y);
  if (extDepth <= 0.02) return 0;

  // Internal water surface world height inside compartment
  const intYLocal = comp.minY + fillFrac * (comp.maxY - comp.minY);
  const intWp = worldPoint(comp.cx, intYLocal, comp.cz, shipX, shipY, shipZ, R);
  // Internal water only resists inflow once its surface rises above the orifice
  const head = intWp.y > wp.y ? Math.max(0, -intWp.y) : extDepth;
  if (head <= 0) return 0;

  const Cd = 0.64;
  return Cd * area * Math.sqrt(2 * G * head);
}

// Runs a single deterministic 6-DOF simulation pass for the given scenario
function simulatePass(scenario, startShipX) {
  const opts = { ...DEFAULT_SCENARIO, ...scenario };
  const dtStep = 0.25;
  const substeps = 4;
  const h = dtStep / substeps;
  const totalSteps = Math.round(SIM_DURATION / dtStep);

  // State vector
  let x = startShipX;
  let y = 0;
  let z = 0;
  let vx = V0;
  let vy = 0;
  let vz = 0;

  let rx = 0; // roll (+ = starboard down)
  let ry = 0; // yaw
  let rz = 0; // pitch (- = bow down)
  let wx = 0;
  let wy = 0;
  let wz = 0;

  const compVol = new Float64Array(COMP_SPECS.length);

  // Inertia constants
  const M0 = INTACT.mass0;
  const Iroll0 = M0 * 96; // ~(0.37 * beam)^2
  const Iyaw0 = M0 * 3600;
  const Ipitch0 = M0 * 3600;

  const frames = [];
  let bowGroundTime = null;
  let sinkTime = null;
  let settleTime = null;
  let impactShipX = null;
  let smoothFloodRateTpm = 0;

  function recordFrame(t, R, totalBuoyancyN, totalWeightN, totalFloodKg, floodRateTpm) {
    const bowTip = worldPoint(118, 11.7, 0, x, y, z, R);
    const bowStem = worldPoint(118, -3.5, 0, x, y, z, R);
    const sternDeck = worldPoint(-118, 11.6, 0, x, y, z, R);
    const sternKeel = worldPoint(-116, -6.2, 0, x, y, z, R);
    const portBoatDeck = worldPoint(0, 14.2, -10.8, x, y, z, R);

    const bowLowestY = Math.min(bowStem.y, bowTip.y);
    const sternHighestY = Math.max(sternDeck.y, sternKeel.y);
    const highestDeckY = Math.max(bowTip.y, sternDeck.y, portBoatDeck.y);

    if (bowGroundTime === null && t > IMPACT_TIME && bowLowestY <= -90.5) {
      bowGroundTime = t;
    }
    if (sinkTime === null && t > IMPACT_TIME && highestDeckY < 0.0 && sternHighestY < 0.0) {
      sinkTime = t;
    }
    if (
      settleTime === null &&
      sinkTime !== null &&
      t > sinkTime + 10 &&
      sternKeel.y <= -74.5 &&
      Math.hypot(vx, vy, vz) < 0.45
    ) {
      settleTime = t;
    }

    const compFills = new Float32Array(COMP_SPECS.length);
    for (let i = 0; i < COMP_SPECS.length; i++) {
      compFills[i] = compVol[i] / COMP_SPECS[i].vMax;
    }

    frames.push({
      t,
      shipX: x,
      shipY: y,
      shipZ: z,
      speed: Math.hypot(vx, vz),
      rollDeg: (rx * 180) / Math.PI,
      pitchDeg: (rz * 180) / Math.PI,
      yawDeg: (ry * 180) / Math.PI,
      bowWorldY: bowLowestY,
      sternWorldY: sternHighestY,
      highestDeckY,
      floodTonnes: totalFloodKg / 1000,
      floodRateTpm,
      buoyancyTonnes: totalBuoyancyN / (G * 1000),
      weightTonnes: totalWeightN / (G * 1000),
      netBuoyancyTonnes: (totalBuoyancyN - totalWeightN) / (G * 1000),
      compFills,
    });
  }

  for (let step = 0; step <= totalSteps; step++) {
    const t = step * dtStep;
    if (impactShipX === null && t >= IMPACT_TIME) {
      impactShipX = x;
    }

    const R = computeRotationMatrixYZX(rx, ry, rz);

    // Compute snapshot forces for recording
    let snapBuoyN = 0;
    for (let i = 0; i < BUOYANCY_CELLS.length; i++) {
      const c = BUOYANCY_CELLS[i];
      const wy = y + R[3] * c.x + R[4] * c.y + R[5] * c.z;
      const effH = Math.max(0.65, Math.abs(R[4]) * c.h + Math.abs(R[5]) * c.w);
      const sub = clamp((0 - (wy - 0.5 * effH)) / effH, 0, 1);
      snapBuoyN += c.vol * sub * RHO_SEA * G;
    }
    let snapFloodKg = 0;
    for (let i = 0; i < COMP_SPECS.length; i++) snapFloodKg += compVol[i] * RHO_SEA;
    const snapWeightN = (M0 + snapFloodKg) * G;

    if (step % 2 === 0 || step === totalSteps) {
      recordFrame(t, R, snapBuoyN, snapWeightN, snapFloodKg, smoothFloodRateTpm);
    }
    if (step === totalSteps) break;

    // 1. Progressive Compartment Flooding (updated once per dtStep)
    const secScale =
      opts.secondaryExplosion === 'historical'
        ? 1.0
        : opts.secondaryExplosion === 'minor'
          ? 0.35
          : 0.0;

    const dV = new Float64Array(COMP_SPECS.length);
    const fill = new Float64Array(COMP_SPECS.length);
    for (let i = 0; i < COMP_SPECS.length; i++) {
      fill[i] = clamp(compVol[i] / COMP_SPECS[i].vMax, 0, 1);
    }

    if (t >= IMPACT_TIME) {
      // Primary G/6 torpedo breach at starboard forward boiler/bunker (x ~ 38..52)
      dV[2] += orificeFlow(44, -2.5, 11.8, 1.32, COMP_SPECS[2], fill[2], x, y, z, R); // bunker_stbd_1
      dV[3] += orificeFlow(44, -3.0, 4.5, 0.34, COMP_SPECS[3], fill[3], x, y, z, R);  // boiler1

      // Secondary internal explosion (t >= 39s) rupturing forward hold bulkhead & bunker 2
      if (t >= IMPACT_TIME + 4 && secScale > 0) {
        dV[1] += orificeFlow(64, -2.8, 9.5, 1.05 * secScale, COMP_SPECS[1], fill[1], x, y, z, R); // hold1_fwd
        dV[3] += orificeFlow(42, -3.0, 2.5, 0.34 * secScale, COMP_SPECS[3], fill[3], x, y, z, R); // boiler1 extra
        dV[5] += orificeFlow(18, -2.5, 13.0, 0.65 * secScale, COMP_SPECS[5], fill[5], x, y, z, R); // bunker_stbd_2
      }

      // Open lower starboard portholes (D/E Deck mid-aft at y ~ +4.9..+5.1m, z ~ +12.6m)
      // Aft of pivot: bow-down trim lifts these clear above water in Cross-Flooding, while starboard heel (>16 deg) plunges them under.
      if (opts.openPortholes) {
        dV[13] += orificeFlow(-2, 4.9, 12.8, 2.15, COMP_SPECS[13], fill[13], x, y, z, R);
        dV[13] += orificeFlow(-18, 5.0, 12.7, 1.75, COMP_SPECS[13], fill[13], x, y, z, R);
        dV[13] += orificeFlow(-34, 5.1, 12.4, 1.25, COMP_SPECS[13], fill[13], x, y, z, R);

        // Downflooding from flooded upper_stbd_accom cascades strongly forward into Holds 1-2 & Forepeak
        if (fill[13] > 0.02) {
          const spill = (fill[13] - 0.02) * 13.5;
          dV[1] += spill * 3.40; // hold1_fwd (dominant bow-first downflooding)
          dV[0] += spill * 2.80; // forepeak
          dV[3] += spill * 0.55; // boiler1
          dV[5] += spill * 0.22; // bunker_stbd_2
          dV[8] += spill * 0.14; // bunker_stbd_3
          dV[6] += spill * 0.09; // boiler2_3
          dV[9] += spill * 0.04; // boiler4
        }
      }

      // Damaged forward collision bulkhead spillover once upper stbd spaces & Hold 1 flood
      if (fill[1] > 0.22 && fill[13] > 0.02) {
        dV[0] += (fill[1] - 0.22) * 9.5;
      }

      // Progressive over-bulkhead & weather-deck downflooding as sheer dips below water
      const fcstDeckWp = worldPoint(90, hullDeckHeight(90), 5.5, x, y, z, R);
      if (fcstDeckWp.y < 0) {
        const fcstHead = Math.min(12, -fcstDeckWp.y);
        dV[0] += 5.5 * Math.sqrt(fcstHead); // forepeak
        dV[1] += 5.5 * Math.sqrt(fcstHead); // hold1_fwd
      }

      const fwdDeckWp = worldPoint(70, hullDeckHeight(70), 8.2, x, y, z, R);
      if (fwdDeckWp.y < 0) {
        const deckHead = Math.min(12, -fwdDeckWp.y);
        dV[0] += 4.0 * Math.sqrt(deckHead); // forepeak
        dV[1] += 5.5 * Math.sqrt(deckHead); // hold1_fwd
        dV[3] += 1.6 * Math.sqrt(deckHead); // boiler1
      }

      const midDeckWp = worldPoint(14, hullDeckHeight(14), 10.5, x, y, z, R);
      if (midDeckWp.y < 0) {
        const midHead = Math.min(12, -midDeckWp.y);
        dV[3] += 1.2 * Math.sqrt(midHead); // boiler1
        dV[6] += 1.45 * Math.sqrt(midHead); // boiler2_3
        dV[8] += 0.85 * Math.sqrt(midHead); // bunker_stbd_3
        dV[9] += 1.15 * Math.sqrt(midHead); // boiler4
        dV[13] += 2.8 * Math.sqrt(midHead); // stbd promenade/cabins
      }

      // Central aft deck hatches & casings (turbines / aft holds flood gradually after bow grounds)
      const aftCtrWp = worldPoint(-68, hullDeckHeight(-68), 1.8, x, y, z, R);
      if (aftCtrWp.y < 0) {
        const aftHead = Math.min(12, -aftCtrWp.y);
        dV[8] += 1.1 * Math.sqrt(aftHead);  // bunker_stbd_3
        dV[9] += 1.3 * Math.sqrt(aftHead);  // boiler4
        dV[11] += 2.2 * Math.sqrt(aftHead); // turbines
        dV[12] += 1.8 * Math.sqrt(aftHead); // aft_holds
      }

      // Full-hull submergence ventilators/hatches ONLY once stern goes under (< 1.5m above water or submerged)
      const sternTopWp = worldPoint(-115, hullDeckHeight(-115), 0, x, y, z, R);
      if (sternTopWp.y < 1.5) {
        const deepHead = Math.max(1.0, Math.min(35, -sternTopWp.y + 2.0));
        dV[6] += 12.0 * Math.sqrt(deepHead);
        dV[8] += 16.0 * Math.sqrt(deepHead);
        dV[9] += 18.0 * Math.sqrt(deepHead);
        dV[11] += 22.0 * Math.sqrt(deepHead);
        dV[12] += 26.0 * Math.sqrt(deepHead);
      }

      // Longitudinal bulkhead spillover (starboard -> center -> aft); port wing bunkers retain trapped air unless cross-flooded
      if (fill[2] > 0.85) dV[3] += (fill[2] - 0.85) * 2.2;
      if (fill[5] > 0.85) dV[6] += (fill[5] - 0.85) * 2.3;
      if (fill[8] > 0.85) dV[9] += (fill[8] - 0.85) * 1.9;
      if (fill[3] > 0.78) dV[6] += (fill[3] - 0.78) * 2.4;
      if (fill[6] > 0.72) dV[9] += (fill[6] - 0.72) * 2.5;
      if (fill[9] > 0.65) dV[11] += (fill[9] - 0.65) * 2.9;
      if (fill[11] > 0.60) dV[12] += (fill[11] - 0.60) * 2.6;

      // Progressive boiler/turbine bulkhead pressure leakage once forward compartments are heavily flooded
      if (fill[0] > 0.50 && fill[1] > 0.80 && fill[3] > 0.80) {
        dV[6] += 2.05;
        dV[9] += 1.65;
        dV[11] += 1.35;
      }

      // Cross-flooding equalizer pipes between Starboard & Port bunkers (what-if scenario)
      if (opts.crossFlooding) {
        const pairs = [
          [2, 4],
          [5, 7],
          [8, 10],
        ];
        for (const [stbdIdx, portIdx] of pairs) {
          const diff = fill[stbdIdx] - fill[portIdx];
          if (Math.abs(diff) > 0.005) {
            const transfer = diff * 42.0; // m^3/s fast equalization flow
            dV[stbdIdx] -= transfer;
            dV[portIdx] += transfer;
          }
        }
      }
    }

    let prevFloodVol = 0;
    let nextFloodVol = 0;
    for (let i = 0; i < COMP_SPECS.length; i++) {
      prevFloodVol += compVol[i];
      compVol[i] = clamp(compVol[i] + dV[i] * dtStep, 0, COMP_SPECS[i].vMax);
      nextFloodVol += compVol[i];
    }
    const instRateTpm = Math.max(0, ((nextFloodVol - prevFloodVol) * RHO_SEA / 1000) * (60 / dtStep));
    smoothFloodRateTpm =
      instRateTpm < 0.05 && smoothFloodRateTpm < 0.8
        ? 0
        : smoothFloodRateTpm * 0.72 + instRateTpm * 0.28;

    // 2. 6-DOF Rigid-Body Force & Torque Substeps
    for (let sub = 0; sub < substeps; sub++) {
      const subT = t + sub * h;
      const Rm = computeRotationMatrixYZX(rx, ry, rz);

      let fx = 0, fy = 0, fz = 0;
      let tx = 0, ty = 0, tz = 0;

      // A) Volumetric Hydrostatic Buoyancy + Submerged Hydrodynamic Damping
      let subCellFracSum = 0;
      for (let i = 0; i < BUOYANCY_CELLS.length; i++) {
        const c = BUOYANCY_CELLS[i];
        const rxL = Rm[0] * c.x + Rm[1] * c.y + Rm[2] * c.z;
        const ryL = Rm[3] * c.x + Rm[4] * c.y + Rm[5] * c.z;
        const rzL = Rm[6] * c.x + Rm[7] * c.y + R_elem(Rm, 8) * c.z;

        const wy = y + ryL;
        const effH = Math.max(0.65, Math.abs(Rm[4]) * c.h + Math.abs(Rm[5]) * c.w);
        const subFrac = clamp((0 - (wy - 0.5 * effH)) / effH, 0, 1);
        if (subFrac <= 0) continue;

        subCellFracSum += subFrac;
        const bf = c.vol * subFrac * RHO_SEA * G;
        fy += bf;

        // Torque r x (0, bf, 0) = (-rzL * bf, 0, rxL * bf)
        tx += -rzL * bf;
        tz += rxL * bf;
      }

      // B) Ship Structural Mass Gravity at G0
      const shipW = M0 * G;
      const g0 = worldPoint(INTACT.xb0, INTACT.yG0, 0, 0, 0, 0, Rm);
      fy -= shipW;
      tx += -g0.z * (-shipW);
      tz += g0.x * (-shipW);

      // C) Floodwater Mass + Free-Surface Lateral/Longitudinal Shifting inside Compartments
      let totalFloodMass = 0;
      const sinRoll = Math.sin(rx);
      const sinPitch = Math.sin(rz);

      for (let i = 0; i < COMP_SPECS.length; i++) {
        const vw = compVol[i];
        if (vw <= 0.01) continue;
        const cs = COMP_SPECS[i];
        const fm = vw * RHO_SEA;
        totalFloodMass += fm;
        const fFrac = vw / cs.vMax;

        // Free-surface centroid shift toward downhill side/end
        const freeSurf = 1 - fFrac;
        const localZ = cs.cz + freeSurf * cs.halfWidth * 0.52 * sinRoll;
        const localX = cs.cx - freeSurf * cs.halfLen * 0.45 * sinPitch;
        const localY = cs.minY + (0.5 * fFrac) * (cs.maxY - cs.minY);

        const wpRel = worldPoint(localX, localY, localZ, 0, 0, 0, Rm);
        const fw = fm * G;
        fy -= fw;
        tx += -wpRel.z * (-fw);
        tz += wpRel.x * (-fw);
      }

      // D) Propulsion & Hydrodynamic Surge/Sway/Heave Drag
      const subRatio = clamp(subCellFracSum / 110, 0.2, 1.8);
      const surgeDragQuad = 14000 * subRatio;
      const surgeDragLin = 190000 * subRatio;
      const fwdX = Rm[0];
      const fwdZ = Rm[6];
      const vForward = vx * fwdX + vz * fwdZ;

      if (subT < IMPACT_TIME) {
        // Engines maintain 18.0 knots steady cruising thrust before strike
        const steadyDrag = surgeDragQuad * V0 * V0 + surgeDragLin * V0;
        const thrust = steadyDrag + (V0 - vForward) * M0 * 0.6;
        fx += thrust * fwdX;
        fz += thrust * fwdZ;
      }

      // Quadratic + linear surge drag + transverse sway drag + vertical heave drag
      const speedHoriz = Math.hypot(vx, vz);
      if (speedHoriz > 1e-4) {
        const dragMag = surgeDragQuad * speedHoriz + surgeDragLin;
        fx -= vx * dragMag;
        fz -= vz * dragMag;
      }
      // Strong lateral keel sway resistance
      const latX = Rm[2];
      const latZ = Rm[8];
      const vLat = vx * latX + vz * latZ;
      const latDrag = -vLat * Math.abs(vLat) * 95000 - vLat * 240000;
      fx += latDrag * latX;
      fz += latDrag * latZ;

      // Vertical water heave damping (added-mass + wave radiation)
      const heaveDamp = 3.2e6 * subRatio;
      fy -= vy * heaveDamp;

      // Angular rotational water damping (roll, yaw, pitch)
      tx -= wx * 1.1e9 * subRatio;
      ty -= wy * 1.4e10 * subRatio;
      tz -= wz * 6.5e10 * subRatio;

      // Subtle asymmetric port rudder turn torque after strike + ocean swell near surface
      if (subT > IMPACT_TIME && y > -40 && speedHoriz > 1.0) {
        ty += 1.8e7 * (speedHoriz / V0);
      }
      if (y > -12) {
        const swell = Math.sin(subT * 0.65) * 4.5e6 + Math.cos(subT * 0.42) * 3.0e6;
        tx += swell;
      }

      // E) 16-Point Seabed Contact & Friction Solver (-93m)
      let seabedContactCount = 0;
      for (let i = 0; i < CONTACT_POINTS.length; i++) {
        const cp = CONTACT_POINTS[i];
        const rxL = Rm[0] * cp.x + Rm[1] * cp.y + Rm[2] * cp.z;
        const ryL = Rm[3] * cp.x + Rm[4] * cp.y + Rm[5] * cp.z;
        const rzL = Rm[6] * cp.x + Rm[7] * cp.y + Rm[8] * cp.z;

        const wxPos = x + rxL;
        const wyPos = y + ryL;
        const wzPos = z + rzL;
        const floorY = getSeabedHeight(wxPos, wzPos);

        if (wyPos < floorY) {
          seabedContactCount++;
          const pen = floorY - wyPos;
          // Point velocity = v + w x r
          const pvx = vx + (wy * rzL - wz * ryL);
          const pvy = vy + (wz * rxL - wx * rzL);
          const pvz = vz + (wx * ryL - wy * rxL);

          const kSpring = 3.2e7;
          const cDamp = 1.6e7;
          const fn = Math.max(0, kSpring * pen - cDamp * pvy);

          // 2D isotropic cohesive seabed mud Coulomb friction + passive mud-plowing resistance
          const vTan = Math.hypot(pvx, pvz);
          if (vTan > 1e-5) {
            const fPlowMax = 1.4e7 * Math.min(3.5, pen);
            const fMax = fn * 0.92 + fPlowMax;
            const fMag = Math.min(fMax, 3.2e7 * vTan);
            const ffx = -(pvx / vTan) * fMag;
            const ffz = -(pvz / vTan) * fMag;

            fx += ffx;
            fz += ffz;

            // Tangential friction torque r x F_tan
            tx += ryL * ffz;
            ty += rzL * ffx - rxL * ffz;
            tz += -ryL * ffx;
          }

          fy += fn;
          // Normal contact torque r x (0, fn, 0)
          tx += -rzL * fn;
          tz += rxL * fn;
        }
      }

      if (seabedContactCount >= 1) {
        // Yaw mud drag resisting pivoting/spinning around a buried bow or keel
        ty -= wy * 2.5e10 * Math.min(4, seabedContactCount);
      }

      if (seabedContactCount >= 4) {
        // Mud settling damping once broadside hull rests on seabed
        tx -= wx * 6.5e8;
        ty -= wy * 8.0e10;
        tz -= wz * 4.5e9;
        if (Math.hypot(vx, vz) < 0.03) {
          vx *= 0.85;
          vz *= 0.85;
        }
      }

      // Integrate linear & angular velocities
      const totalM = M0 + totalFloodMass;
      const massRatio = totalM / M0;
      vx += (fx / totalM) * h;
      vy += (fy / totalM) * h;
      vz += (fz / totalM) * h;

      wx += (tx / (Iroll0 * massRatio)) * h;
      wy += (ty / (Iyaw0 * massRatio)) * h;
      wz += (tz / (Ipitch0 * massRatio)) * h;

      x += vx * h;
      y += vy * h;
      z += vz * h;

      const rxMax = Math.PI * 0.48;
      const nextRx = rx + wx * h;
      if (nextRx >= rxMax) {
        rx = rxMax;
        if (wx > 0) wx = 0;
      } else if (nextRx <= -rxMax) {
        rx = -rxMax;
        if (wx < 0) wx = 0;
      } else {
        rx = nextRx;
      }
      ry += wy * h;
      const rzMax = Math.PI * 0.36;
      const nextRz = rz + wz * h;
      if (nextRz >= rzMax) {
        rz = rzMax;
        if (wz > 0) wz = 0;
      } else if (nextRz <= -rzMax) {
        rz = -rzMax;
        if (wz < 0) wz = 0;
      } else {
        rz = nextRz;
      }
    }
  }

  return {
    frames,
    dtSample: dtStep * 2,
    bowGroundTime,
    sinkTime,
    settleTime,
    sank: sinkTime !== null,
    elapsedToSinkSec: sinkTime !== null ? sinkTime - IMPACT_TIME : null,
    finalShipX: x,
    impactShipX: impactShipX ?? startShipX,
    finalRollDeg: (rx * 180) / Math.PI,
    scenario: opts,
  };
}

function R_elem(Rm, idx) {
  return Rm[idx];
}

// Run two-pass alignment (fast auto-centering so historical resting site always lands at x = +315m seabed trench)
export function runPhysicsSimulation(scenario = {}) {
  const probe = simulatePass(scenario, -600);
  const offset = TARGET_FINAL_X - probe.finalShipX;
  const startX = -600 + offset;
  return simulatePass(scenario, startX);
}

export function samplePhysicsState(run, tRaw) {
  const frames = run.frames;
  const t = clamp(tRaw, 0, SIM_DURATION);
  const idxFloat = t / run.dtSample;
  const i0 = Math.min(frames.length - 1, Math.floor(idxFloat));
  const i1 = Math.min(frames.length - 1, i0 + 1);
  const frac = idxFloat - i0;
  const a = frames[i0];
  const b = frames[i1];

  const compFills = new Array(a.compFills.length);
  for (let k = 0; k < compFills.length; k++) {
    compFills[k] = a.compFills[k] + (b.compFills[k] - a.compFills[k]) * frac;
  }

  return {
    t,
    shipX: a.shipX + (b.shipX - a.shipX) * frac,
    shipY: a.shipY + (b.shipY - a.shipY) * frac,
    shipZ: a.shipZ + (b.shipZ - a.shipZ) * frac,
    speed: a.speed + (b.speed - a.speed) * frac,
    rollDeg: a.rollDeg + (b.rollDeg - a.rollDeg) * frac,
    pitchDeg: a.pitchDeg + (b.pitchDeg - a.pitchDeg) * frac,
    yawDeg: a.yawDeg + (b.yawDeg - a.yawDeg) * frac,
    bowWorldY: a.bowWorldY + (b.bowWorldY - a.bowWorldY) * frac,
    sternWorldY: a.sternWorldY + (b.sternWorldY - a.sternWorldY) * frac,
    highestDeckY: a.highestDeckY + (b.highestDeckY - a.highestDeckY) * frac,
    floodTonnes: a.floodTonnes + (b.floodTonnes - a.floodTonnes) * frac,
    floodRateTpm: a.floodRateTpm + (b.floodRateTpm - a.floodRateTpm) * frac,
    buoyancyTonnes: a.buoyancyTonnes + (b.buoyancyTonnes - a.buoyancyTonnes) * frac,
    weightTonnes: a.weightTonnes + (b.weightTonnes - a.weightTonnes) * frac,
    netBuoyancyTonnes: a.netBuoyancyTonnes + (b.netBuoyancyTonnes - a.netBuoyancyTonnes) * frac,
    compFills,
  };
}
