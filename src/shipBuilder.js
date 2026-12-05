import * as THREE from 'three';
import {
  createHullTexture,
  createLowerHullTexture,
  createFunnelTexture,
  createDeckTexture,
  createSuperstructureTexture,
  createNameboardTexture,
} from './textures.js';

import {
  hullHalfBeam,
  hullDeckHeight,
  hullKeelY,
  hullSectionCoords,
} from './hullMath.js';

function hullSectionPoint(x, vFrac, sideSign) {
  const c = hullSectionCoords(x, vFrac, sideSign);
  return new THREE.Vector3(c.x, c.y, c.z);
}

function buildLoftedHullGeometries() {
  const xSamples = [];
  for (let x = -120; x <= 120; x += 2) {
    xSamples.push(x);
  }

  function buildHalfSide(sideSign, isUpper, skipBreachWindow) {
    const vSteps = 10;
    const positions = [];
    const uvs = [];
    const indices = [];
    const patchIndices = [];

    const grid = [];
    for (let i = 0; i < xSamples.length; i++) {
      const x = xSamples[i];
      const keelY = hullKeelY(x);
      const deckY = hullDeckHeight(x);
      const waterlineV = THREE.MathUtils.clamp((0 - keelY) / Math.max(0.1, deckY - keelY), 0.05, 0.92);

      const col = [];
      for (let j = 0; j <= vSteps; j++) {
        const t = j / vSteps;
        const vFrac = isUpper
          ? THREE.MathUtils.lerp(waterlineV, 1.0, t)
          : THREE.MathUtils.lerp(0.0, waterlineV, t);
        col.push(hullSectionPoint(x, vFrac, sideSign));
      }
      grid.push(col);
    }

    const rowStride = vSteps + 1;
    for (let i = 0; i < xSamples.length; i++) {
      const x = xSamples[i];
      const uTex = (x + 120) / 240;
      for (let j = 0; j <= vSteps; j++) {
        const p = grid[i][j];
        positions.push(p.x, p.y, p.z);
        uvs.push(uTex, j / vSteps);
      }
    }

    for (let i = 0; i < xSamples.length - 1; i++) {
      const xMid = (xSamples[i] + xSamples[i + 1]) * 0.5;
      for (let j = 0; j < vSteps; j++) {
        const pMidY = (grid[i][j].y + grid[i + 1][j + 1].y) * 0.5;

        const a = i * rowStride + j;
        const b = (i + 1) * rowStride + j;
        const c = (i + 1) * rowStride + (j + 1);
        const d = i * rowStride + (j + 1);

        const isBreachQuad =
          skipBreachWindow &&
          sideSign > 0 &&
          xMid >= 38 &&
          xMid <= 52 &&
          pMidY >= -4.2 &&
          pMidY <= 5.2;

        const targetIndices = isBreachQuad ? patchIndices : indices;
        if (sideSign > 0) {
          targetIndices.push(a, b, c);
          targetIndices.push(a, c, d);
        } else {
          targetIndices.push(a, c, b);
          targetIndices.push(a, d, c);
        }
      }
    }

    const posAttr = new THREE.Float32BufferAttribute(positions, 3);
    const uvAttr = new THREE.Float32BufferAttribute(uvs, 2);

    const fullGeo = new THREE.BufferGeometry();
    fullGeo.setAttribute('position', posAttr);
    fullGeo.setIndex(indices.concat(patchIndices));
    fullGeo.computeVertexNormals();
    const normAttr = fullGeo.getAttribute('normal');

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', posAttr);
    geo.setAttribute('normal', normAttr);
    geo.setAttribute('uv', uvAttr);
    geo.setIndex(indices);

    if (!skipBreachWindow) {
      return geo;
    }

    const patchGeo = new THREE.BufferGeometry();
    patchGeo.setAttribute('position', posAttr);
    patchGeo.setAttribute('normal', normAttr);
    patchGeo.setAttribute('uv', uvAttr);
    patchGeo.setIndex(patchIndices);

    return { geo, patchGeo };
  }

  function buildMainDeckGeo() {
    const positions = [];
    const uvs = [];
    const indices = [];
    for (let i = 0; i < xSamples.length; i++) {
      const x = xSamples[i];
      const port = hullSectionPoint(x, 1.0, -1);
      const stbd = hullSectionPoint(x, 1.0, 1);
      const midY = (port.y + stbd.y) * 0.5 + 0.25;
      positions.push(port.x, port.y, port.z);
      positions.push(x, midY, 0);
      positions.push(stbd.x, stbd.y, stbd.z);
      const u = (x + 120) / 240;
      uvs.push(u, 0, u, 0.5, u, 1);
    }
    for (let i = 0; i < xSamples.length - 1; i++) {
      const a = i * 3;
      const b = (i + 1) * 3;
      indices.push(a, a + 1, b + 1, a, b + 1, b);
      indices.push(a + 1, a + 2, b + 2, a + 1, b + 2, b + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  const upperStbdRes = buildHalfSide(1, true, true);
  const lowerStbdRes = buildHalfSide(1, false, true);

  return {
    upperStbd: upperStbdRes.geo,
    upperPort: buildHalfSide(-1, true, false),
    lowerStbd: lowerStbdRes.geo,
    lowerPort: buildHalfSide(-1, false, false),
    patchUpper: upperStbdRes.patchGeo,
    patchLower: lowerStbdRes.patchGeo,
    mainDeck: buildMainDeckGeo(),
  };
}

// Double-ended clinker wooden lifeboat geometry (~9.1m long, 2.7m beam)
function createDoubleEndedBoatGeometry() {
  const lenSegs = 14;
  const profSegs = 6; // keel -> bilge -> gunwale on one side
  const halfLen = 4.55;
  const maxHalfBeam = 1.38;
  const depth = 1.15;

  const positions = [];
  const indices = [];

  for (let side of [-1, 1]) {
    const baseIdx = positions.length / 3;
    for (let i = 0; i <= lenSegs; i++) {
      const u = (i / lenSegs) * 2 - 1; // -1 stern .. +1 bow
      const x = u * halfLen;
      const beamProfile = Math.pow(Math.max(0, 1 - u * u), 0.78);
      const sheerLift = 0.26 * Math.pow(Math.abs(u), 2.1);

      for (let j = 0; j <= profSegs; j++) {
        const v = j / profSegs; // 0 = keel, 1 = gunwale
        const y = -depth * 0.55 + v * (depth + sheerLift);
        const zMag = maxHalfBeam * beamProfile * Math.pow(Math.sin(v * Math.PI * 0.5), 0.55);
        positions.push(x, y, side * zMag);
      }
    }

    const stride = profSegs + 1;
    for (let i = 0; i < lenSegs; i++) {
      for (let j = 0; j < profSegs; j++) {
        const a = baseIdx + i * stride + j;
        const b = baseIdx + (i + 1) * stride + j;
        const c = baseIdx + (i + 1) * stride + (j + 1);
        const d = baseIdx + i * stride + (j + 1);
        if (side > 0) {
          indices.push(a, b, c, a, c, d);
        } else {
          indices.push(a, c, b, a, d, c);
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

const SHARED_BOAT_GEO = createDoubleEndedBoatGeometry();

function buildLifeboatMesh(hullMat, thwartMat, gunwaleMat, coverMat, covered = false) {
  const boat = new THREE.Group();
  const hull = new THREE.Mesh(SHARED_BOAT_GEO, hullMat);
  hull.castShadow = true;
  hull.receiveShadow = true;
  boat.add(hull);

  // Teak gunwale rim
  const rim = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.1, 2.2), gunwaleMat);
  rim.position.y = 0.48;
  rim.scale.set(1, 1, 0.08);
  for (const s of [-1, 1]) {
    const rail = rim.clone();
    rail.position.z = s * 1.12;
    boat.add(rail);
  }

  if (covered) {
    // Symmetric double-ended canvas weather tarpaulin over ridge pole
    const tarpGeo = new THREE.CylinderGeometry(1.12, 1.12, 6.4, 10, 1, false, 0, Math.PI);
    tarpGeo.rotateZ(Math.PI / 2);
    tarpGeo.scale(1, 0.28, 1.02);
    const tarp = new THREE.Mesh(tarpGeo, coverMat);
    tarp.position.y = 0.48;
    boat.add(tarp);
  } else {
    // Interior wooden rowing thwarts (benches)
    for (let tx = -2.4; tx <= 2.4; tx += 1.2) {
      const benchWidth = 2.45 * Math.sqrt(Math.max(0.2, 1 - Math.pow(tx / 4.5, 2)));
      const bench = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, benchWidth), thwartMat);
      bench.position.set(tx, 0.22, 0);
      boat.add(bench);
    }
  }

  return boat;
}

// Helper: creates a curved rail/railing strip along an array of 3D points
function createRailingStrip(points, height, whiteMat, teakMat, numBars = 2) {
  const group = new THREE.Group();
  const postGeo = new THREE.CylinderGeometry(0.035, 0.04, height, 6);
  const inst = new THREE.InstancedMesh(postGeo, whiteMat, points.length);
  const dummy = new THREE.Object3D();

  for (let i = 0; i < points.length; i++) {
    dummy.position.set(points[i].x, points[i].y + height * 0.5, points[i].z);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  }
  inst.instanceMatrix.needsUpdate = true;
  group.add(inst);

  // Horizontal bars + top teak handrail
  for (let b = 1; b <= numBars; b++) {
    const yOff = (b / numBars) * height;
    const barPts = points.map((p) => new THREE.Vector3(p.x, p.y + yOff, p.z));
    const curve = new THREE.CatmullRomCurve3(barPts);
    const barGeo = new THREE.TubeGeometry(curve, Math.max(8, points.length * 2), b === numBars ? 0.055 : 0.028, 5, false);
    const barMesh = new THREE.Mesh(barGeo, b === numBars ? teakMat : whiteMat);
    group.add(barMesh);
  }

  return group;
}

// Helper: curved gooseneck ventilator cowl
function buildVentilator(whiteMat, throatMat, scale = 1.0) {
  const g = new THREE.Group();
  const elbowCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 1.35 * scale, 0),
    new THREE.Vector3(0.35 * scale, 1.95 * scale, 0),
    new THREE.Vector3(0.85 * scale, 2.05 * scale, 0),
  ]);
  const pipe = new THREE.Mesh(new THREE.TubeGeometry(elbowCurve, 12, 0.36 * scale, 10, false), whiteMat);
  g.add(pipe);

  // Flared bell mouth
  const bellGeo = new THREE.CylinderGeometry(0.78 * scale, 0.36 * scale, 0.65 * scale, 14, 1, true);
  bellGeo.rotateZ(-Math.PI / 2);
  const bell = new THREE.Mesh(bellGeo, whiteMat);
  bell.position.set(1.02 * scale, 2.05 * scale, 0);
  g.add(bell);

  // Red painted interior throat disc
  const throat = new THREE.Mesh(new THREE.CircleGeometry(0.72 * scale, 14), throatMat);
  throat.rotation.y = Math.PI / 2;
  throat.position.set(1.22 * scale, 2.05 * scale, 0);
  g.add(throat);

  return g;
}

// Helper: brass engine-room telegraph (Chadburn)
function buildTelegraph(brassMat, darkMat) {
  const g = new THREE.Group();
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 1.08, 10), brassMat);
  col.position.y = 0.54;
  g.add(col);

  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.16, 14), brassMat);
  head.rotation.x = Math.PI / 2;
  head.position.y = 1.15;
  g.add(head);

  const dial = new THREE.Mesh(new THREE.CircleGeometry(0.19, 14), darkMat);
  dial.position.set(0, 1.15, 0.085);
  g.add(dial);

  const dialBack = dial.clone();
  dialBack.rotation.y = Math.PI;
  dialBack.position.z = -0.085;
  g.add(dialBack);

  return g;
}

// Helper: inclined companionway stair flight
function buildStairway(start, end, width, whiteMat, teakMat) {
  const g = new THREE.Group();
  const dir = new THREE.Vector3().subVectors(end, start);
  const len = dir.length();
  const steps = Math.max(4, Math.round(len / 0.42));

  // Twin side stringers
  const mid = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);
  const yaw = Math.atan2(-dir.z, dir.x);
  const horiz = Math.hypot(dir.x, dir.z);
  const pitch = Math.atan2(dir.y, horiz);

  const frame = new THREE.Group();
  frame.position.copy(mid);
  frame.rotation.order = 'YXZ';
  frame.rotation.y = yaw;
  frame.rotation.z = pitch;

  const stringerGeo = new THREE.BoxGeometry(len, 0.16, 0.08);
  const railGeo = new THREE.BoxGeometry(len, 0.06, 0.06);
  for (const s of [-1, 1]) {
    const str = new THREE.Mesh(stringerGeo, whiteMat);
    str.position.z = s * (width * 0.5);
    frame.add(str);

    const hr = new THREE.Mesh(railGeo, teakMat);
    hr.position.set(0, 0.72, s * (width * 0.5));
    frame.add(hr);

    for (let k = -1; k <= 1; k++) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.72, 0.05), whiteMat);
      post.position.set((k * len) * 0.42, 0.36, s * (width * 0.5));
      frame.add(post);
    }
  }
  g.add(frame);

  // Horizontal treads
  const treadGeo = new THREE.BoxGeometry(0.32, 0.06, width * 0.92);
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    const p = new THREE.Vector3().lerpVectors(start, end, f);
    const tread = new THREE.Mesh(treadGeo, teakMat);
    tread.position.copy(p);
    tread.rotation.y = yaw;
    g.add(tread);
  }
  return g;
}

// Helper: curved deck crane
function buildCargoCrane(whiteMat, darkMat) {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.52, 2.2, 10), whiteMat);
  base.position.y = 1.1;
  g.add(base);

  const jibCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 1.8, 0),
    new THREE.Vector3(0.4, 4.2, 0),
    new THREE.Vector3(2.8, 5.8, 0),
    new THREE.Vector3(5.0, 6.2, 0),
  ]);
  const jib = new THREE.Mesh(new THREE.TubeGeometry(jibCurve, 12, 0.16, 8, false), whiteMat);
  g.add(jib);

  const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 3.6, 5), darkMat);
  cable.position.set(4.9, 4.4, 0);
  g.add(cable);
  return g;
}

export function buildLusitania() {
  const group = new THREE.Group();
  group.name = 'RMS_Lusitania';
  group.rotation.order = 'YZX';

  // Fresh (1915) & Decayed (modern seabed) textures
  const texFresh = {
    hull: createHullTexture(false),
    lowerHull: createLowerHullTexture(false),
    funnel: createFunnelTexture(false),
    deck: createDeckTexture(false),
    superstructure: createSuperstructureTexture(false),
    nameboard: createNameboardTexture(false),
  };
  const texDecay = {
    hull: createHullTexture(true),
    lowerHull: createLowerHullTexture(true),
    funnel: createFunnelTexture(true),
    deck: createDeckTexture(true),
    superstructure: createSuperstructureTexture(true),
    nameboard: createNameboardTexture(true),
  };

  // Materials
  const mats = {
    upperHull: new THREE.MeshStandardMaterial({
      map: texFresh.hull,
      roughness: 0.58,
      metalness: 0.25,
      emissive: new THREE.Color('#2a1d0b'),
      emissiveIntensity: 0.25,
      side: THREE.DoubleSide,
    }),
    lowerHull: new THREE.MeshStandardMaterial({
      map: texFresh.lowerHull,
      roughness: 0.65,
      metalness: 0.15,
      side: THREE.DoubleSide,
    }),
    deck: new THREE.MeshStandardMaterial({
      map: texFresh.deck,
      roughness: 0.78,
      metalness: 0.04,
      side: THREE.DoubleSide,
    }),
    superstructure: new THREE.MeshStandardMaterial({
      map: texFresh.superstructure,
      roughness: 0.5,
      metalness: 0.1,
      emissive: new THREE.Color('#302411'),
      emissiveIntensity: 0.22,
    }),
    whiteTrim: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#f0ede5'),
      roughness: 0.48,
      metalness: 0.08,
      side: THREE.DoubleSide,
    }),
    teakWood: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#6f4929'),
      roughness: 0.68,
      metalness: 0.05,
    }),
    bridgeGlass: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#132433'),
      emissive: new THREE.Color('#3f2d12'),
      emissiveIntensity: 0.4,
      roughness: 0.15,
      metalness: 0.55,
      side: THREE.DoubleSide,
    }),
    funnel: new THREE.MeshStandardMaterial({
      map: texFresh.funnel,
      roughness: 0.56,
      metalness: 0.22,
    }),
    darkMetal: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#1b1f25'),
      roughness: 0.6,
      metalness: 0.55,
    }),
    bronze: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#c49449'),
      roughness: 0.3,
      metalness: 0.88,
      side: THREE.DoubleSide,
    }),
    mastWood: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#bc935d'),
      roughness: 0.68,
      metalness: 0.05,
    }),
    boatHull: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#f1ede2'),
      roughness: 0.58,
      metalness: 0.06,
      side: THREE.DoubleSide,
    }),
    boatCover: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#c8beaa'),
      roughness: 0.85,
    }),
    skylightGlass: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffe2a8'),
      emissive: new THREE.Color('#ffba52'),
      emissiveIntensity: 0.85,
      roughness: 0.2,
      metalness: 0.1,
    }),
    breachDark: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#07090b'),
      roughness: 0.95,
      metalness: 0.15,
      side: THREE.DoubleSide,
    }),
    tornSteel: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#2b211c'),
      roughness: 0.72,
      metalness: 0.6,
      side: THREE.DoubleSide,
    }),
    nameboard: new THREE.MeshStandardMaterial({
      map: texFresh.nameboard,
      roughness: 0.55,
      metalness: 0.3,
    }),
    ventThroat: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#9c241b'),
      roughness: 0.7,
      side: THREE.DoubleSide,
    }),
    rusticle: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#7c3c1e'),
      roughness: 0.92,
      metalness: 0.05,
    }),
  };

  // 1. LOFTED WATERTIGHT HULL & MAIN WEATHER DECK
  const hullGroup = new THREE.Group();
  const hullGeos = buildLoftedHullGeometries();

  for (const geo of [hullGeos.upperStbd, hullGeos.upperPort]) {
    const m = new THREE.Mesh(geo, mats.upperHull);
    m.castShadow = true;
    m.receiveShadow = true;
    hullGroup.add(m);
  }
  for (const geo of [hullGeos.lowerStbd, hullGeos.lowerPort]) {
    const m = new THREE.Mesh(geo, mats.lowerHull);
    m.castShadow = true;
    m.receiveShadow = true;
    hullGroup.add(m);
  }
  const mainDeckMesh = new THREE.Mesh(hullGeos.mainDeck, mats.deck);
  mainDeckMesh.receiveShadow = true;
  hullGroup.add(mainDeckMesh);
  group.add(hullGroup);

  // Hull Nameplates ("LUSITANIA") on bow & stern quarters
  function placeNameplate(x, yFrac, sideSign, length, height) {
    const pA = hullSectionPoint(x - length * 0.5, yFrac, sideSign);
    const pB = hullSectionPoint(x + length * 0.5, yFrac, sideSign);
    const mid = new THREE.Vector3().addVectors(pA, pB).multiplyScalar(0.5);
    const dir = new THREE.Vector3().subVectors(pB, pA);
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(length, height), mats.nameboard);
    plate.position.copy(mid);
    plate.position.z += sideSign * 0.38;
    plate.rotation.y = sideSign > 0 ? Math.atan2(-dir.z, dir.x) : Math.PI + Math.atan2(-dir.z, dir.x);
    group.add(plate);
  }
  placeNameplate(103, 0.91, 1, 7.2, 1.15);
  placeNameplate(103, 0.91, -1, 7.2, 1.15);
  placeNameplate(-108, 0.88, 1, 6.4, 1.0);
  placeNameplate(-108, 0.88, -1, 6.4, 1.0);

  // Sheer Bulwarks & Railings along Forecastle, Well Decks, and Poop
  for (const side of [-1, 1]) {
    const fwdRailPts = [];
    for (let x = 56; x <= 118; x += 4) {
      fwdRailPts.push(hullSectionPoint(x, 1.0, side).multiplyScalar(1).setZ(hullSectionPoint(x, 1.0, side).z * 0.96));
    }
    group.add(createRailingStrip(fwdRailPts, 1.05, mats.whiteTrim, mats.teakWood, 2));

    const aftRailPts = [];
    for (let x = -118; x <= -62; x += 4) {
      const pt = hullSectionPoint(x, 1.0, side);
      aftRailPts.push(new THREE.Vector3(pt.x, pt.y, pt.z * 0.96));
    }
    group.add(createRailingStrip(aftRailPts, 1.05, mats.whiteTrim, mats.teakWood, 2));
  }

  // 2. TORPEDO & SECONDARY EXPLOSION BREACH SYSTEM (Starboard forward x ≈ +38..+52)
  const intactPatch = new THREE.Group();
  const patchUpperMesh = new THREE.Mesh(hullGeos.patchUpper, mats.upperHull);
  const patchLowerMesh = new THREE.Mesh(hullGeos.patchLower, mats.lowerHull);
  intactPatch.add(patchUpperMesh, patchLowerMesh);
  group.add(intactPatch);

  const breachGroup = new THREE.Group();
  breachGroup.visible = false;

  const voidBox = new THREE.Mesh(new THREE.BoxGeometry(12.6, 8.2, 3.4), mats.breachDark);
  voidBox.position.set(45, 0.4, 8.1);
  breachGroup.add(voidBox);

  for (let rx = 39.5; rx <= 50.5; rx += 2.2) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.28, 8.2, 1.2), mats.tornSteel);
    rib.position.set(rx, 0.3, 10.2);
    rib.rotation.z = (rx - 45) * 0.03;
    rib.rotation.y = ((rx % 3) - 1) * 0.14;
    breachGroup.add(rib);
  }

  function hullRimPt(x, yTarget) {
    const keelY = hullKeelY(x);
    const deckY = hullDeckHeight(x);
    const vFrac = THREE.MathUtils.clamp((yTarget - keelY) / Math.max(0.1, deckY - keelY), 0.1, 0.95);
    return hullSectionPoint(x, vFrac, 1);
  }

  const jaggedOffsets = [
    { pos: hullRimPt(38.2, 0.4), ry: -0.65, rz: 0.12, h: 8.4, w: 1.6 },
    { pos: hullRimPt(51.8, 0.4), ry: 0.72, rz: -0.1, h: 8.2, w: 1.6 },
    { pos: hullRimPt(45.0, 5.1), ry: 0.05, rx: -0.65, h: 1.5, w: 13.0 },
    { pos: hullRimPt(45.0, -4.1), ry: 0.02, rx: 0.55, h: 1.5, w: 12.6 },
  ];
  jaggedOffsets.forEach((o) => {
    const shard = new THREE.Mesh(new THREE.BoxGeometry(o.w, o.h, 0.25), mats.tornSteel);
    shard.position.set(o.pos.x, o.pos.y, o.pos.z + 0.12);
    if (o.rx) shard.rotation.x = o.rx;
    if (o.ry) shard.rotation.y = o.ry;
    if (o.rz) shard.rotation.z = o.rz;
    breachGroup.add(shard);
  });

  const secondaryBreachExtras = new THREE.Group();
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const sx = 45 + Math.cos(angle) * 5.6;
    const sy = 0.5 + Math.sin(angle) * 3.8;
    const rim = hullRimPt(sx, sy);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.5, 0.2), mats.tornSteel);
    plate.position.set(rim.x, rim.y, rim.z + 0.2);
    plate.rotation.set(Math.sin(angle) * 0.5, -Math.cos(angle) * 0.6, angle);
    secondaryBreachExtras.add(plate);
  }
  breachGroup.add(secondaryBreachExtras);
  group.add(breachGroup);

  // 3. AUTHENTIC MULTI-TIERED PROMENADE SUPERSTRUCTURE (B-Deck, A-Deck, Boat Deck C)
  const superGroup = new THREE.Group();

  // Helper for curved forward superstructure deck / screen profile
  function createSuperDeckShape(xStart, xEnd, halfW, bowCurveLen) {
    const s = new THREE.Shape();
    s.moveTo(xStart, -halfW);
    s.lineTo(xEnd, -halfW);
    s.bezierCurveTo(
      xEnd + bowCurveLen * 0.9,
      -halfW * 0.9,
      xEnd + bowCurveLen,
      -halfW * 0.35,
      xEnd + bowCurveLen,
      0
    );
    s.bezierCurveTo(
      xEnd + bowCurveLen,
      halfW * 0.35,
      xEnd + bowCurveLen * 0.9,
      halfW * 0.9,
      xEnd,
      halfW
    );
    s.lineTo(xStart, halfW);
    s.closePath();
    return s;
  }

  // B-DECK (y = 8.4..11.2): Inset inner cabin wall + recessed teak promenade + curved glazed fwd screen
  const bDeckShape = createSuperDeckShape(-62, 48, 10.6, 8.2);
  const bFloorGeo = new THREE.ExtrudeGeometry(bDeckShape, { depth: 0.32, bevelEnabled: false });
  bFloorGeo.rotateX(-Math.PI / 2);
  const bFloor = new THREE.Mesh(bFloorGeo, mats.deck);
  bFloor.position.y = 8.45;
  bFloor.receiveShadow = true;
  superGroup.add(bFloor);

  // Inner cabin wall on B-Deck
  const bInnerHouse = new THREE.Mesh(new THREE.BoxGeometry(108, 2.7, 16.4), mats.superstructure);
  bInnerHouse.position.set(-6, 9.85, 0);
  bInnerHouse.castShadow = true;
  bInnerHouse.receiveShadow = true;
  superGroup.add(bInnerHouse);

  // Rounded forward B-Deck screen bulkhead (x = 48..55.5) with tall observation windows
  const bScreenGeo = new THREE.CylinderGeometry(10.3, 10.3, 2.7, 24, 1, false, -Math.PI * 0.5, Math.PI);
  bScreenGeo.rotateY(Math.PI * 0.5);
  const bFwdScreen = new THREE.Mesh(bScreenGeo, mats.whiteTrim);
  bFwdScreen.scale.set(0.7, 1, 1);
  bFwdScreen.position.set(48, 9.85, 0);
  superGroup.add(bFwdScreen);

  const bFwdGlassGeo = new THREE.CylinderGeometry(10.36, 10.36, 1.15, 24, 1, true, -Math.PI * 0.42, Math.PI * 0.84);
  bFwdGlassGeo.rotateY(Math.PI * 0.5);
  const bFwdGlass = new THREE.Mesh(bFwdGlassGeo, mats.bridgeGlass);
  bFwdGlass.scale.set(0.7, 1, 1);
  bFwdGlass.position.set(48, 10.15, 0);
  superGroup.add(bFwdGlass);

  // Forward enclosed B-Deck side promenade screens (x = +10..+48) with glazed bays
  for (const side of [-1, 1]) {
    const sideWall = new THREE.Mesh(new THREE.BoxGeometry(38, 2.7, 0.25), mats.whiteTrim);
    sideWall.position.set(29, 9.85, side * 10.3);
    superGroup.add(sideWall);

    const glassStrip = new THREE.Mesh(new THREE.BoxGeometry(36.5, 1.25, 0.3), mats.bridgeGlass);
    glassStrip.position.set(29, 10.1, side * 10.32);
    superGroup.add(glassStrip);

    // Mullions along enclosed screen
    for (let mx = 12; mx <= 46; mx += 2.6) {
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.35, 0.34), mats.whiteTrim);
      mullion.position.set(mx, 10.1, side * 10.32);
      superGroup.add(mullion);
    }

    // Open pillared B-Deck aft promenade (x = -60..+10)
    const bAftPts = [];
    for (let x = -60; x <= 10; x += 3.5) {
      bAftPts.push(new THREE.Vector3(x, 8.75, side * 10.35));
    }
    superGroup.add(createRailingStrip(bAftPts, 1.0, mats.whiteTrim, mats.teakWood, 2));

    for (let px = -60; px <= 10; px += 5.0) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.75, 0.22), mats.whiteTrim);
      pillar.position.set(px, 9.85, side * 10.32);
      superGroup.add(pillar);
    }
  }

  // A-DECK (y = 11.2..14.0): Open teak promenade walkway + inset cabin house + rounded lounge front
  const aDeckShape = createSuperDeckShape(-62, 48, 10.6, 8.2);
  const aFloorGeo = new THREE.ExtrudeGeometry(aDeckShape, { depth: 0.32, bevelEnabled: false });
  aFloorGeo.rotateX(-Math.PI / 2);
  const aFloor = new THREE.Mesh(aFloorGeo, mats.deck);
  aFloor.position.y = 11.2;
  aFloor.castShadow = true;
  aFloor.receiveShadow = true;
  superGroup.add(aFloor);

  const aInnerHouse = new THREE.Mesh(new THREE.BoxGeometry(108, 2.7, 15.2), mats.superstructure);
  aInnerHouse.position.set(-6, 12.6, 0);
  aInnerHouse.castShadow = true;
  aInnerHouse.receiveShadow = true;
  superGroup.add(aInnerHouse);

  const aScreenGeo = new THREE.CylinderGeometry(10.1, 10.1, 2.7, 24, 1, false, -Math.PI * 0.5, Math.PI);
  aScreenGeo.rotateY(Math.PI * 0.5);
  const aFwdScreen = new THREE.Mesh(aScreenGeo, mats.whiteTrim);
  aFwdScreen.scale.set(0.68, 1, 1);
  aFwdScreen.position.set(48, 12.6, 0);
  superGroup.add(aFwdScreen);

  const aFwdGlassGeo = new THREE.CylinderGeometry(10.16, 10.16, 1.15, 24, 1, true, -Math.PI * 0.42, Math.PI * 0.84);
  aFwdGlassGeo.rotateY(Math.PI * 0.5);
  const aFwdGlass = new THREE.Mesh(aFwdGlassGeo, mats.bridgeGlass);
  aFwdGlass.scale.set(0.68, 1, 1);
  aFwdGlass.position.set(48, 12.9, 0);
  superGroup.add(aFwdGlass);

  // A-Deck open promenade stanchions & railings
  for (const side of [-1, 1]) {
    const aSidePts = [];
    for (let x = -60; x <= 48; x += 3.6) {
      aSidePts.push(new THREE.Vector3(x, 11.5, side * 10.35));
    }
    superGroup.add(createRailingStrip(aSidePts, 1.0, mats.whiteTrim, mats.teakWood, 2));

    for (let px = -60; px <= 48; px += 6.0) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.75, 0.2), mats.whiteTrim);
      pillar.position.set(px, 12.6, side * 10.32);
      superGroup.add(pillar);
    }
  }

  // BOAT DECK (C-DECK, y = 14.0..17.1): Curved teak deck + segmented architectural deckhouses
  const boatDeckShape = createSuperDeckShape(-62, 49, 10.9, 8.2);
  const boatDeckGeo = new THREE.ExtrudeGeometry(boatDeckShape, { depth: 0.35, bevelEnabled: false });
  boatDeckGeo.rotateX(-Math.PI / 2);
  const boatDeckFloor = new THREE.Mesh(boatDeckGeo, mats.deck);
  boatDeckFloor.position.y = 14.0;
  boatDeckFloor.castShadow = true;
  boatDeckFloor.receiveShadow = true;
  superGroup.add(boatDeckFloor);

  // Boat deck perimeter railing (around forward & aft ends, leaving davit bays open midships)
  for (const side of [-1, 1]) {
    const fwdEdgePts = [];
    for (let a = 0; a <= 6; a++) {
      const ang = (a / 6) * Math.PI * 0.5;
      fwdEdgePts.push(new THREE.Vector3(49 + Math.sin(ang) * 8.0, 14.34, side * Math.cos(ang) * 10.7));
    }
    superGroup.add(createRailingStrip(fwdEdgePts, 1.0, mats.whiteTrim, mats.teakWood, 2));
  }

  // Segmented Boat Deckhouses (instead of one giant slab)
  const deckhouses = [
    // Officers' Quarters & Forward House
    { x: 45.5, len: 11.0, w: 12.4, h: 2.9 },
    // First-Class Grand Entrance & Lounge
    { x: 27.5, len: 21.0, w: 14.0, h: 3.1 },
    // Midships Boiler & Engine Casings
    { x: -4.0, len: 36.0, w: 13.2, h: 2.85 },
    // First-Class Smoking Room & Aft Entrance
    { x: -41.0, len: 31.0, w: 13.8, h: 3.05 },
  ];

  deckhouses.forEach((dh) => {
    const body = new THREE.Mesh(new THREE.BoxGeometry(dh.len, dh.h, dh.w), mats.superstructure);
    body.position.set(dh.x, 14.35 + dh.h * 0.5, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    superGroup.add(body);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(dh.len + 0.6, 0.26, dh.w + 0.7), mats.whiteTrim);
    roof.position.set(dh.x, 14.35 + dh.h + 0.13, 0);
    roof.castShadow = true;
    superGroup.add(roof);
  });

  // Curved forward bulkhead on Officers' House (x = +51)
  const offFront = new THREE.Mesh(
    new THREE.CylinderGeometry(6.2, 6.2, 2.9, 16, 1, false, -Math.PI * 0.5, Math.PI),
    mats.whiteTrim
  );
  offFront.rotation.y = Math.PI * 0.5;
  offFront.scale.set(0.55, 1, 1);
  offFront.position.set(51.0, 15.8, 0);
  superGroup.add(offFront);

  // Raised Clerestory Lounge Skylights & Smoking Room Barrel Dome
  const loungeClerestory = new THREE.Mesh(new THREE.BoxGeometry(13.5, 1.15, 7.6), mats.whiteTrim);
  loungeClerestory.position.set(27.5, 17.95, 0);
  superGroup.add(loungeClerestory);

  const loungeGlass = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.65, 7.8), mats.skylightGlass);
  loungeGlass.position.set(27.5, 18.0, 0);
  superGroup.add(loungeGlass);

  // Barrel-vaulted skylight dome over Smoking Room (x = -41)
  const smokeVault = new THREE.Mesh(
    new THREE.CylinderGeometry(2.8, 2.8, 12.0, 14, 1, false, 0, Math.PI),
    mats.skylightGlass
  );
  smokeVault.rotation.z = Math.PI / 2;
  smokeVault.rotation.y = Math.PI / 2;
  smokeVault.position.set(-41, 17.45, 0);
  superGroup.add(smokeVault);

  // Midships Engine-room skylight hatches
  for (const sx of [2, -12]) {
    const hatch = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.9, 4.4), mats.skylightGlass);
    hatch.position.set(sx, 17.65, 0);
    superGroup.add(hatch);
  }

  // Smooth Curved Gooseneck Ventilator Cowls along Boat Deck roof
  for (let vx = -52; vx <= 44; vx += 14) {
    for (const side of [-1, 1]) {
      const vent = buildVentilator(mats.whiteTrim, mats.ventThroat, 0.85);
      vent.position.set(vx, 17.25, side * 5.2);
      vent.rotation.y = side * 0.35;
      superGroup.add(vent);
    }
  }

  // 4. HIGH-FIDELITY NAVIGATING BRIDGE COMPLEX (x ≈ +47..+58, y = 17.1..22.5)
  const bridgeGroup = new THREE.Group();

  // Elevated Bridge Deck Platform (y = 17.25) spanning full beam z in [-12.8, +12.8]
  const bridgeDeckShape = new THREE.Shape();
  bridgeDeckShape.moveTo(-4.0, -12.6);
  bridgeDeckShape.lineTo(1.2, -12.6);
  bridgeDeckShape.lineTo(2.4, -7.2);
  bridgeDeckShape.lineTo(3.2, 0);
  bridgeDeckShape.lineTo(2.4, 7.2);
  bridgeDeckShape.lineTo(1.2, 12.6);
  bridgeDeckShape.lineTo(-4.0, 12.6);
  bridgeDeckShape.lineTo(-4.0, 7.2);
  bridgeDeckShape.lineTo(-5.2, 6.2);
  bridgeDeckShape.lineTo(-5.2, -6.2);
  bridgeDeckShape.lineTo(-4.0, -7.2);
  bridgeDeckShape.closePath();

  const bridgeDeckGeo = new THREE.ExtrudeGeometry(bridgeDeckShape, { depth: 0.28, bevelEnabled: false });
  bridgeDeckGeo.rotateX(-Math.PI / 2);
  const bridgeDeckMesh = new THREE.Mesh(bridgeDeckGeo, mats.deck);
  bridgeDeckMesh.position.set(53.0, 17.22, 0);
  bridgeDeckMesh.castShadow = true;
  bridgeDeckMesh.receiveShadow = true;
  bridgeGroup.add(bridgeDeckMesh);

  // Angled white steel knee-brackets / support struts under overhanging bridge wings
  for (const side of [-1, 1]) {
    for (const zOff of [7.8, 9.8, 11.6]) {
      const strutPts = [
        new THREE.Vector3(52.5, 14.3, side * (zOff - 1.6)),
        new THREE.Vector3(52.8, 17.22, side * zOff),
      ];
      const strutCurve = new THREE.LineCurve3(strutPts[0], strutPts[1]);
      const strut = new THREE.Mesh(new THREE.TubeGeometry(strutCurve, 2, 0.14, 6, false), mats.whiteTrim);
      bridgeGroup.add(strut);
    }
    // Vertical wingtip stanchions down to A-deck sheer
    const wingPost = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 3.0, 8), mats.whiteTrim);
    wingPost.position.set(51.5, 15.7, side * 10.1);
    bridgeGroup.add(wingPost);
  }

  // Solid White Weather Bulwark / Dodger Apron wrapping bridge front & wing edges
  const bulwarkPts = [
    new THREE.Vector3(49.1, 17.45, -12.55),
    new THREE.Vector3(54.15, 17.45, -12.55),
    new THREE.Vector3(55.35, 17.45, -7.15),
    new THREE.Vector3(56.15, 17.45, 0),
    new THREE.Vector3(55.35, 17.45, 7.15),
    new THREE.Vector3(54.15, 17.45, 12.55),
    new THREE.Vector3(49.1, 17.45, 12.55),
  ];

  for (let i = 0; i < bulwarkPts.length - 1; i++) {
    const p1 = bulwarkPts[i];
    const p2 = bulwarkPts[i + 1];
    const segLen = p1.distanceTo(p2);
    const mid = new THREE.Vector3().addVectors(p1, p2).multiplyScalar(0.5);
    const yaw = Math.atan2(-(p2.z - p1.z), p2.x - p1.x);

    // White steel bulwark wall (1.12m high)
    const wall = new THREE.Mesh(new THREE.BoxGeometry(segLen + 0.08, 1.12, 0.14), mats.whiteTrim);
    wall.position.set(mid.x, mid.y + 0.56, mid.z);
    wall.rotation.y = yaw;
    wall.castShadow = true;
    bridgeGroup.add(wall);

    // Teak cap rail
    const cap = new THREE.Mesh(new THREE.BoxGeometry(segLen + 0.12, 0.09, 0.22), mats.teakWood);
    cap.position.set(mid.x, mid.y + 1.15, mid.z);
    cap.rotation.y = yaw;
    bridgeGroup.add(cap);

    // Angled glass wind-deflector screen along forward segments
    if (i >= 1 && i <= 4) {
      const deflector = new THREE.Mesh(new THREE.BoxGeometry(segLen * 0.96, 0.55, 0.05), mats.bridgeGlass);
      deflector.position.set(mid.x, mid.y + 1.4, mid.z);
      deflector.rotation.y = yaw;
      deflector.rotation.x = -0.25;
      bridgeGroup.add(deflector);
    }
  }

  // Wingtip Lookout Cab Shelters (port & starboard wingtips)
  for (const side of [-1, 1]) {
    const cab = new THREE.Group();
    cab.position.set(52.2, 17.5, side * 11.7);

    const cabBack = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.3, 0.16), mats.whiteTrim);
    cabBack.position.set(0, 1.15, side * 0.72);
    cab.add(cabBack);

    const cabRoof = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.14, 1.8), mats.whiteTrim);
    cabRoof.position.set(0, 2.35, 0);
    cab.add(cabRoof);

    const cabFront = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.3, 1.6), mats.whiteTrim);
    cabFront.position.set(1.25, 1.15, 0);
    cab.add(cabFront);

    const cabWin = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.95, 1.25), mats.bridgeGlass);
    cabWin.position.set(1.26, 1.55, 0);
    cab.add(cabWin);

    bridgeGroup.add(cab);
  }

  // Chamfered 5-Facet Wheelhouse / Pilothouse (x ≈ 51.5..55.6, y = 17.5..20.15)
  const whShape = new THREE.Shape();
  whShape.moveTo(-2.2, -3.4);
  whShape.lineTo(1.1, -3.4);
  whShape.lineTo(2.4, -1.6);
  whShape.lineTo(2.4, 1.6);
  whShape.lineTo(1.1, 3.4);
  whShape.lineTo(-2.2, 3.4);
  whShape.closePath();

  // Lower varnished teak paneling (height 1.15m)
  const whLowerGeo = new THREE.ExtrudeGeometry(whShape, { depth: 1.15, bevelEnabled: false });
  whLowerGeo.rotateX(-Math.PI / 2);
  const whLower = new THREE.Mesh(whLowerGeo, mats.teakWood);
  whLower.position.set(53.1, 17.5, 0);
  whLower.castShadow = true;
  bridgeGroup.add(whLower);

  // Upper glass window band (height 1.1m) + corner mullions
  const whGlassGeo = new THREE.ExtrudeGeometry(whShape, { depth: 1.05, bevelEnabled: false });
  whGlassGeo.rotateX(-Math.PI / 2);
  const whGlass = new THREE.Mesh(whGlassGeo, mats.bridgeGlass);
  whGlass.scale.set(0.985, 1, 0.985);
  whGlass.position.set(53.1, 18.65, 0);
  bridgeGroup.add(whGlass);

  // Window mullions around wheelhouse facets
  const whMullionPts = [
    [55.48, -1.6],
    [55.48, -0.55],
    [55.48, 0.55],
    [55.48, 1.6],
    [54.2, -3.38],
    [54.85, -2.5],
    [54.85, 2.5],
    [54.2, 3.38],
    [52.6, -3.38],
    [52.6, 3.38],
  ];
  whMullionPts.forEach(([mx, mz]) => {
    const mull = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.15, 0.14), mats.whiteTrim);
    mull.position.set(mx, 19.18, mz);
    bridgeGroup.add(mull);
  });

  // Wheelhouse upper white frieze & roof overhang
  const whUpperGeo = new THREE.ExtrudeGeometry(whShape, { depth: 0.42, bevelEnabled: false });
  whUpperGeo.rotateX(-Math.PI / 2);
  const whUpper = new THREE.Mesh(whUpperGeo, mats.whiteTrim);
  whUpper.position.set(53.1, 19.7, 0);
  whUpper.scale.set(1.06, 1, 1.06);
  whUpper.castShadow = true;
  bridgeGroup.add(whUpper);

  // Chartroom & Captain's Sea Cabin immediately abaft wheelhouse (x = 47.4..51.1)
  const chartroom = new THREE.Mesh(new THREE.BoxGeometry(3.8, 2.55, 8.8), mats.superstructure);
  chartroom.position.set(49.2, 18.78, 0);
  chartroom.castShadow = true;
  bridgeGroup.add(chartroom);

  const chartRoof = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.2, 9.3), mats.whiteTrim);
  chartRoof.position.set(49.2, 20.15, 0);
  bridgeGroup.add(chartRoof);

  // Monkey Island (Standard Compass Platform) atop wheelhouse (y = 20.22)
  const monkeyDeckGeo = new THREE.ExtrudeGeometry(whShape, { depth: 0.18, bevelEnabled: false });
  monkeyDeckGeo.rotateX(-Math.PI / 2);
  const monkeyDeck = new THREE.Mesh(monkeyDeckGeo, mats.deck);
  monkeyDeck.position.set(53.1, 20.12, 0);
  monkeyDeck.scale.set(1.04, 1, 1.04);
  bridgeGroup.add(monkeyDeck);

  const monkeyRailPts = [
    new THREE.Vector3(50.9, 20.3, -3.45),
    new THREE.Vector3(54.2, 20.3, -3.45),
    new THREE.Vector3(55.55, 20.3, -1.65),
    new THREE.Vector3(55.55, 20.3, 1.65),
    new THREE.Vector3(54.2, 20.3, 3.45),
    new THREE.Vector3(50.9, 20.3, 3.45),
  ];
  bridgeGroup.add(createRailingStrip(monkeyRailPts, 0.92, mats.whiteTrim, mats.teakWood, 2));

  // Standard Compass Binnacle & Signal Mast on Monkey Island
  const stdCompass = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 1.25, 10), mats.bronze);
  stdCompass.position.set(53.4, 20.92, 0);
  bridgeGroup.add(stdCompass);

  const compassHood = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), mats.bronze);
  compassHood.position.set(53.4, 21.62, 0);
  bridgeGroup.add(compassHood);

  const sigMast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 3.2, 8), mats.mastWood);
  sigMast.position.set(52.2, 21.8, 0);
  bridgeGroup.add(sigMast);

  // Brass Engine-Room Telegraphs (Chadburns) on both bridge wings & bridge front
  for (const side of [-1, 1]) {
    const wingTel = buildTelegraph(mats.bronze, mats.darkMetal);
    wingTel.position.set(53.3, 17.5, side * 10.6);
    wingTel.rotation.y = Math.PI * 0.5;
    bridgeGroup.add(wingTel);

    const innerTel = buildTelegraph(mats.bronze, mats.darkMetal);
    innerTel.position.set(55.0, 17.5, side * 4.4);
    innerTel.rotation.y = Math.PI * 0.5;
    bridgeGroup.add(innerTel);

    // Twin inclined access companionways from aft bridge wings to Boat Deck
    bridgeGroup.add(
      buildStairway(
        new THREE.Vector3(49.2, 17.3, side * 8.6),
        new THREE.Vector3(45.2, 14.35, side * 8.6),
        1.1,
        mats.whiteTrim,
        mats.teakWood
      )
    );
  }

  superGroup.add(bridgeGroup);

  // 5. FORECASTLE, WELL DECKS & AFT POOP DECK FITTINGS
  // V-shaped teak breakwater on forecastle
  for (const side of [-1, 1]) {
    const bw = new THREE.Mesh(new THREE.BoxGeometry(6.2, 1.2, 0.35), mats.teakWood);
    const yBase = hullDeckHeight(97);
    bw.position.set(97.5, yBase + 0.55, side * 2.4);
    bw.rotation.y = side * -0.58;
    superGroup.add(bw);
  }

  // Twin anchor capstans & windlasses + anchor chains
  for (const side of [-1, 1]) {
    const capstan = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.85, 1.4, 12), mats.darkMetal);
    capstan.position.set(103.5, hullDeckHeight(103.5) + 0.7, side * 2.4);
    superGroup.add(capstan);

    const chain = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.22, 0.45), mats.darkMetal);
    chain.position.set(108.5, hullDeckHeight(108.5) + 0.12, side * 2.1);
    chain.rotation.y = side * 0.08;
    superGroup.add(chain);

    // Sculpted 3D stockless bow anchor (shank + twin angled flukes) outside hawsepipe
    const anchorGrp = new THREE.Group();
    const pt = hullSectionPoint(107, 0.84, side);
    anchorGrp.position.set(pt.x, pt.y, pt.z + side * 0.35);
    anchorGrp.rotation.y = side * 0.38;

    const shank = new THREE.Mesh(new THREE.BoxGeometry(0.32, 2.9, 0.28), mats.darkMetal);
    const crown = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.45, 0.38), mats.darkMetal);
    crown.position.y = -1.35;
    for (const fs of [-1, 1]) {
      const fluke = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.65, 4), mats.darkMetal);
      fluke.position.set(fs * 0.65, -0.55, 0);
      fluke.rotation.z = fs * 0.18;
      anchorGrp.add(fluke);
    }
    anchorGrp.add(shank, crown);
    superGroup.add(anchorGrp);
  }

  // Bow anchor crane
  const bowCrane = buildCargoCrane(mats.whiteTrim, mats.darkMetal);
  bowCrane.position.set(112, hullDeckHeight(112), 0);
  bowCrane.scale.setScalar(0.62);
  superGroup.add(bowCrane);

  // Cargo hatches & forward/aft deck cranes
  for (const hx of [84, 66, -80]) {
    const hatch = new THREE.Mesh(new THREE.BoxGeometry(6.8, 1.15, 5.4), mats.deck);
    hatch.position.set(hx, hullDeckHeight(hx) + 0.55, 0);
    superGroup.add(hatch);
    const coaming = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.72, 5.8), mats.whiteTrim);
    coaming.position.set(hx, hullDeckHeight(hx) + 0.28, 0);
    superGroup.add(coaming);
  }

  for (const side of [-1, 1]) {
    const fwdCrane = buildCargoCrane(mats.whiteTrim, mats.darkMetal);
    fwdCrane.position.set(62, hullDeckHeight(62), side * 5.8);
    fwdCrane.rotation.y = side * 0.65;
    superGroup.add(fwdCrane);

    const aftCrane = buildCargoCrane(mats.whiteTrim, mats.darkMetal);
    aftCrane.position.set(-76, hullDeckHeight(-76), side * 5.4);
    aftCrane.rotation.y = Math.PI - side * 0.65;
    superGroup.add(aftCrane);
  }

  // Aft Second-Class Poop Deckhouse & Docking Bridge (x = -90..-108)
  const poopHouse = new THREE.Mesh(new THREE.BoxGeometry(15.5, 2.8, 10.6), mats.superstructure);
  const poopBaseY = hullDeckHeight(-98);
  poopHouse.position.set(-98, poopBaseY + 1.4, 0);
  poopHouse.castShadow = true;
  superGroup.add(poopHouse);

  const dockingBridge = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.28, 14.2), mats.deck);
  dockingBridge.position.set(-100, poopBaseY + 2.95, 0);
  superGroup.add(dockingBridge);

  const aftTel = buildTelegraph(mats.bronze, mats.darkMetal);
  aftTel.position.set(-100, poopBaseY + 3.1, 1.8);
  aftTel.scale.setScalar(0.85);
  superGroup.add(aftTel);

  const ensignStaff = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 7.5, 6), mats.mastWood);
  ensignStaff.position.set(-118.2, hullDeckHeight(-118.2) + 3.6, 0);
  ensignStaff.rotation.z = 0.22;
  superGroup.add(ensignStaff);

  group.add(superGroup);

  // 6. FOUR ARTICULATED CUNARD FUNNELS WITH FIDLEY CASINGS, STEAM PIPES & GUY-STAYS
  const funnelXs = [34, 10, -14, -38];
  const funnels = [];
  const funnelGeo = new THREE.CylinderGeometry(2.85, 3.05, 20.5, 26, 1, false);
  const funnelRimGeo = new THREE.CylinderGeometry(2.96, 2.96, 0.55, 26);
  const steamPipeGeo = new THREE.CylinderGeometry(0.2, 0.2, 19.6, 8);

  funnelXs.forEach((fx, idx) => {
    // Raised fidley casing base on Boat Deck roof
    const fidley = new THREE.Mesh(new THREE.BoxGeometry(9.2, 1.3, 6.8), mats.whiteTrim);
    fidley.position.set(fx, 17.5, 0);
    fidley.castShadow = true;
    superGroup.add(fidley);

    const fGroup = new THREE.Group();
    fGroup.name = `Funnel_${idx + 1}`;
    fGroup.position.set(fx, 17.8, 0);
    fGroup.rotation.z = THREE.MathUtils.degToRad(7);

    const body = new THREE.Mesh(funnelGeo, mats.funnel);
    body.scale.set(1.32, 1, 0.9);
    body.position.y = 10.25;
    body.castShadow = true;
    body.receiveShadow = true;
    fGroup.add(body);

    const topCap = new THREE.Mesh(new THREE.CylinderGeometry(2.65, 2.65, 0.35, 22), mats.breachDark);
    topCap.scale.set(1.3, 1, 0.88);
    topCap.position.y = 20.4;
    fGroup.add(topCap);

    // Top iron safety grille bars across funnel opening
    for (let gx = -2.4; gx <= 2.4; gx += 0.95) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 4.6), mats.darkMetal);
      bar.position.set(gx, 20.55, 0);
      fGroup.add(bar);
    }

    const rim = new THREE.Mesh(funnelRimGeo, mats.darkMetal);
    rim.scale.set(1.32, 1, 0.9);
    rim.position.y = 20.38;
    fGroup.add(rim);

    // Paired external steam exhaust pipes + brass whistle on forward face
    for (const side of [-0.55, 0.55]) {
      const steamPipe = new THREE.Mesh(steamPipeGeo, mats.darkMetal);
      steamPipe.position.set(3.85, 10.0, side);
      fGroup.add(steamPipe);
    }
    const whistle = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1.1, 8), mats.bronze);
    whistle.position.set(4.0, 17.6, 0);
    fGroup.add(whistle);

    // 6 wire guy-stays anchored outward toward Boat Deck roof
    const stayMat = new THREE.LineBasicMaterial({ color: 0x3b444f, transparent: true, opacity: 0.55 });
    const stayPts = [
      new THREE.Vector3(0, 17.2, 2.6),
      new THREE.Vector3(-4.5, 0.2, 6.4),
      new THREE.Vector3(0, 17.2, -2.6),
      new THREE.Vector3(-4.5, 0.2, -6.4),
      new THREE.Vector3(2.2, 17.2, 2.1),
      new THREE.Vector3(6.5, 0.2, 6.2),
      new THREE.Vector3(2.2, 17.2, -2.1),
      new THREE.Vector3(6.5, 0.2, -6.2),
      new THREE.Vector3(-2.6, 17.2, 1.8),
      new THREE.Vector3(-7.0, 0.2, 5.4),
      new THREE.Vector3(-2.6, 17.2, -1.8),
      new THREE.Vector3(-7.0, 0.2, -5.4),
    ];
    fGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(stayPts), stayMat));

    fGroup.userData.restPos = fGroup.position.clone();
    fGroup.userData.restRot = fGroup.rotation.clone();
    fGroup.userData.topLocal = new THREE.Vector3(0, 20.6, 0);

    funnels.push(fGroup);
    group.add(fGroup);
  });

  // 7. MASTS, CROW'S NEST, RIGGING & MARCONI AERIAL
  function buildMast(xPos, hasCrowsNest) {
    const mGroup = new THREE.Group();
    mGroup.position.set(xPos, 9.8, 0);
    mGroup.rotation.z = THREE.MathUtils.degToRad(7.5);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.62, 43, 12), mats.mastWood);
    pole.position.y = 21.5;
    pole.castShadow = true;
    mGroup.add(pole);

    // Lower steel mast collar
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.72, 2.6, 12), mats.whiteTrim);
    collar.position.y = 1.3;
    mGroup.add(collar);

    // Signal yardarm + spreader crosstrees
    const yard = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 15.5, 8), mats.mastWood);
    yard.rotation.x = Math.PI / 2;
    yard.position.y = 28.5;
    mGroup.add(yard);

    const spreader = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 8.6), mats.mastWood);
    spreader.position.y = 36.5;
    mGroup.add(spreader);

    // Stowed angled cargo derrick booms
    for (const side of [-1, 1]) {
      const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 14, 8), mats.mastWood);
      boom.position.set(xPos > 0 ? 3.5 : -3.5, 8.2, side * 1.4);
      boom.rotation.z = xPos > 0 ? -0.62 : 0.62;
      mGroup.add(boom);
    }

    if (hasCrowsNest) {
      const nest = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 0.76, 1.65, 12), mats.whiteTrim);
      nest.position.set(0.55, 22.5, 0);
      mGroup.add(nest);

      const nestRim = new THREE.Mesh(new THREE.TorusGeometry(1.06, 0.06, 6, 16), mats.teakWood);
      nestRim.rotation.x = Math.PI / 2;
      nestRim.position.set(0.55, 23.35, 0);
      mGroup.add(nestRim);

      // Mast ladder up to crow's nest
      const ladder = new THREE.Mesh(new THREE.BoxGeometry(0.08, 20.5, 0.48), mats.darkMetal);
      ladder.position.set(-0.52, 12.2, 0);
      mGroup.add(ladder);
    }

    // Mast wire shrouds & forestay/backstay
    const stayMat = new THREE.LineBasicMaterial({
      color: 0x3b444f,
      transparent: true,
      opacity: 0.65,
    });
    const stayPts = [
      new THREE.Vector3(0, 39, 0),
      new THREE.Vector3(-2.5, 3, 10.2),
      new THREE.Vector3(0, 39, 0),
      new THREE.Vector3(-2.5, 3, -10.2),
      new THREE.Vector3(0, 36.5, 4.2),
      new THREE.Vector3(-1.5, 3, 10.2),
      new THREE.Vector3(0, 36.5, -4.2),
      new THREE.Vector3(-1.5, 3, -10.2),
      new THREE.Vector3(0, 41, 0),
      new THREE.Vector3(xPos > 0 ? 36 : -36, 2, 0),
    ];
    mGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(stayPts), stayMat));

    mGroup.userData.restPos = mGroup.position.clone();
    mGroup.userData.restRot = mGroup.rotation.clone();
    return mGroup;
  }

  const foremast = buildMast(72, true);
  const mainmast = buildMast(-72, false);
  group.add(foremast, mainmast);

  // Marconi 4-wire wireless aerial stretched between foremast and mainmast spreaders
  const aerialPts = [];
  for (const zOff of [-2.4, -0.8, 0.8, 2.4]) {
    aerialPts.push(new THREE.Vector3(67.2, 46.0, zOff), new THREE.Vector3(-76.8, 46.0, zOff));
  }
  const marconiAerial = new THREE.LineSegments(
    new THREE.BufferGeometry().setFromPoints(aerialPts),
    new THREE.LineBasicMaterial({ color: 0x2e3640, transparent: true, opacity: 0.55 })
  );
  group.add(marconiAerial);

  // 8. DOUBLE-ENDED LIFEBOATS, SWAN-NECK DAVITS & COLLAPSIBLE ENGLEHARDT BOATS
  const starboardBoats = [];
  const portBoats = [];
  const boatXs = [];
  for (let i = 0; i < 11; i++) {
    boatXs.push(40 - i * 9.8);
  }

  boatXs.forEach((bx, idx) => {
    for (const side of [1, -1]) {
      const slot = new THREE.Group();
      slot.position.set(bx, 14.35, side * 10.6);

      // Pair of curved swan-neck steel davits + vertical rope falls
      for (const dx of [-3.4, 3.4]) {
        const davitCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(dx, 0, -side * 0.25),
          new THREE.Vector3(dx, 2.35, -side * 0.15),
          new THREE.Vector3(dx, 3.55, side * 0.45),
          new THREE.Vector3(dx, 3.35, side * 0.95),
        ]);
        const davitMesh = new THREE.Mesh(
          new THREE.TubeGeometry(davitCurve, 10, 0.095, 6, false),
          mats.whiteTrim
        );
        slot.add(davitMesh);

        const fallLine = new THREE.Mesh(
          new THREE.CylinderGeometry(0.025, 0.025, 1.35, 5),
          mats.boatCover
        );
        fallLine.position.set(dx, 2.65, side * 0.9);
        slot.add(fallLine);
      }

      // Stowed collapsible Englehardt boat beneath davits (alternating positions)
      if (idx % 2 === 0) {
        const collBoat = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.42, 2.1), mats.boatCover);
        collBoat.position.set(0, 0.22, -side * 1.15);
        slot.add(collBoat);
      }

      const boat = buildLifeboatMesh(
        mats.boatHull,
        mats.teakWood,
        mats.teakWood,
        mats.boatCover,
        idx % 3 === 1
      );
      boat.position.set(0, 1.85, side * 0.55);
      boat.userData.restPos = boat.position.clone();
      boat.userData.restRot = boat.rotation.clone();
      boat.userData.side = side;
      boat.userData.index = idx;
      slot.add(boat);

      group.add(slot);
      if (side === 1) starboardBoats.push(boat);
      else portBoats.push(boat);
    }
  });

  // 9. SCULPTED QUADRUPLE BRONZE PROPELLERS & BALANCED COUNTER RUDDER
  const propellers = [];
  const propSpecs = [
    { x: -102, y: -7.1, z: 4.8 },
    { x: -102, y: -7.1, z: -4.8 },
    { x: -110.5, y: -7.5, z: 2.3 },
    { x: -110.5, y: -7.5, z: -2.3 },
  ];

  // Curved elliptical hydrofoil propeller blade shape
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(0, 0);
  bladeShape.bezierCurveTo(0.32, 0.55, 0.72, 1.45, 0.22, 2.25);
  bladeShape.bezierCurveTo(0.05, 2.45, -0.18, 2.42, -0.32, 2.15);
  bladeShape.bezierCurveTo(-0.56, 1.45, -0.28, 0.55, 0, 0);

  const hydroBladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
    depth: 0.11,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  hydroBladeGeo.translate(0, 0.28, -0.055);
  hydroBladeGeo.rotateY(Math.PI / 2);

  propSpecs.forEach((spec, idx) => {
    // Streamlined shaft bossing
    const boss = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.78, 10.0, 12), mats.lowerHull);
    boss.rotation.z = Math.PI / 2;
    boss.position.set(spec.x + 4.8, spec.y, spec.z * 0.76);
    group.add(boss);

    const prop = new THREE.Group();
    prop.position.set(spec.x, spec.y, spec.z);
    prop.name = `Propeller_${idx + 1}`;

    const hub = new THREE.Mesh(new THREE.ConeGeometry(0.62, 2.1, 14), mats.bronze);
    hub.rotation.z = Math.PI / 2;
    prop.add(hub);

    for (let b = 0; b < 4; b++) {
      const bladeWrap = new THREE.Group();
      bladeWrap.rotation.x = (b * Math.PI) / 2;
      const blade = new THREE.Mesh(hydroBladeGeo, mats.bronze);
      blade.rotation.y = 0.48;
      bladeWrap.add(blade);
      prop.add(bladeWrap);
    }

    propellers.push(prop);
    group.add(prop);
  });

  // Contoured Balanced Counter Rudder
  const rudderShape = new THREE.Shape();
  rudderShape.moveTo(0, 3.8);
  rudderShape.lineTo(-3.4, 3.2);
  rudderShape.bezierCurveTo(-4.6, 1.2, -4.4, -2.5, -2.8, -3.7);
  rudderShape.lineTo(0.4, -3.7);
  rudderShape.closePath();

  const rudderGeo = new THREE.ExtrudeGeometry(rudderShape, {
    depth: 0.42,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.08,
    bevelSegments: 2,
  });
  rudderGeo.translate(0, 0, -0.21);
  const rudder = new THREE.Mesh(rudderGeo, mats.lowerHull);
  rudder.position.set(-115.2, -6.2, 0);
  group.add(rudder);

  // 10. RUSTICLES & MARINE GROWTH OVERLAY (Modern Decay mode)
  const rusticleGroup = new THREE.Group();
  rusticleGroup.visible = false;
  const rusticleCount = 160;
  const rusticleGeo = new THREE.ConeGeometry(0.18, 1.0, 5);
  rusticleGeo.translate(0, -0.5, 0);
  const rusticleMesh = new THREE.InstancedMesh(rusticleGeo, mats.rusticle, rusticleCount);
  const dummy = new THREE.Object3D();

  for (let i = 0; i < rusticleCount; i++) {
    const rx = -105 + ((i * 7.13) % 210);
    const sideChoice = i % 3 === 0 ? 1 : -1;
    const beam = hullHalfBeam(rx) * (0.85 + (i % 5) * 0.03);
    const ry = hullDeckHeight(rx) - (i % 4) * 1.4;
    dummy.position.set(rx, ry, sideChoice * beam);
    dummy.rotation.set(-THREE.MathUtils.degToRad(72), 0, 0);
    const len = 1.2 + (i % 7) * 0.65;
    dummy.scale.set(0.8 + (i % 3) * 0.4, len, 0.8 + (i % 3) * 0.4);
    dummy.updateMatrix();
    rusticleMesh.setMatrixAt(i, dummy.matrix);
  }
  rusticleMesh.instanceMatrix.needsUpdate = true;
  rusticleGroup.add(rusticleMesh);
  group.add(rusticleGroup);

  // CONTROLLERS
  function setBreachState(stage) {
    if (stage <= 0) {
      intactPatch.visible = true;
      breachGroup.visible = false;
      secondaryBreachExtras.visible = false;
    } else if (stage === 1) {
      intactPatch.visible = false;
      breachGroup.visible = true;
      secondaryBreachExtras.visible = false;
    } else {
      intactPatch.visible = false;
      breachGroup.visible = true;
      secondaryBreachExtras.visible = true;
    }
  }

  function setInteriorLights(intensity) {
    const clamped = THREE.MathUtils.clamp(intensity, 0, 1);
    mats.upperHull.emissiveIntensity = 0.25 * clamped;
    mats.superstructure.emissiveIntensity = 0.22 * clamped;
    mats.skylightGlass.emissiveIntensity = 0.85 * clamped;
    mats.bridgeGlass.emissiveIntensity = 0.4 * clamped;
  }

  function setPropellerSpin(deltaRad) {
    for (let i = 0; i < propellers.length; i++) {
      const dir = i % 2 === 0 ? 1 : -1;
      propellers[i].rotation.x += deltaRad * dir;
    }
    // Hide wireless aerial once foremast collapses onto seabed
    marconiAerial.visible = Math.abs(foremast.rotation.x) < 0.08;
  }

  let currentDecay = 0;
  function setDecay(amount) {
    const d = THREE.MathUtils.clamp(amount, 0, 1);
    currentDecay = d;
    const useDecayedTex = d >= 0.5;

    mats.upperHull.map = useDecayedTex ? texDecay.hull : texFresh.hull;
    mats.lowerHull.map = useDecayedTex ? texDecay.lowerHull : texFresh.lowerHull;
    mats.funnel.map = useDecayedTex ? texDecay.funnel : texFresh.funnel;
    mats.deck.map = useDecayedTex ? texDecay.deck : texFresh.deck;
    mats.superstructure.map = useDecayedTex ? texDecay.superstructure : texFresh.superstructure;
    mats.nameboard.map = useDecayedTex ? texDecay.nameboard : texFresh.nameboard;

    mats.upperHull.roughness = THREE.MathUtils.lerp(0.58, 0.92, d);
    mats.lowerHull.roughness = THREE.MathUtils.lerp(0.65, 0.94, d);
    mats.funnel.roughness = THREE.MathUtils.lerp(0.56, 0.9, d);
    mats.superstructure.roughness = THREE.MathUtils.lerp(0.5, 0.88, d);
    mats.whiteTrim.color.lerpColors(new THREE.Color('#f0ede5'), new THREE.Color('#6f6c61'), d);
    mats.teakWood.color.lerpColors(new THREE.Color('#6f4929'), new THREE.Color('#474238'), d);
    mats.bronze.color.lerpColors(new THREE.Color('#c49449'), new THREE.Color('#4f6956'), d);
    mats.bronze.roughness = THREE.MathUtils.lerp(0.3, 0.72, d);

    rusticleGroup.visible = d >= 0.45;
    for (const m of [
      mats.upperHull,
      mats.lowerHull,
      mats.funnel,
      mats.deck,
      mats.superstructure,
      mats.nameboard,
    ]) {
      m.needsUpdate = true;
    }
  }

  const POI_DEFINITIONS = {
    breach: {
      localPos: new THREE.Vector3(45, 0.5, 13.0),
      camOffset: new THREE.Vector3(20, 8, 34),
      title: 'Torpedo Impact & Secondary Explosion Breach',
      description:
        'At 14:10, SM U-20’s G/6 torpedo struck the starboard forward hull near Boiler Room No. 1, followed seconds later by a catastrophic internal explosion that tore open the lower plating and flooded starboard coal bunkers.',
    },
    bridge: {
      localPos: new THREE.Vector3(54, 19.0, 0),
      camOffset: new THREE.Vector3(18, 9, 20),
      title: 'Navigating Bridge & Wheelhouse',
      description:
        'Captain William Turner ordered hard-a-port toward the Irish coast and full astern, but severed steam lines and flooded steering gear rendered Lusitania uncontrollable as her starboard list rapidly steepened.',
    },
    funnels: {
      localPos: new THREE.Vector3(10, 26, 4),
      camOffset: new THREE.Vector3(28, 22, 46),
      title: 'Four Cunard Funnels & Debris Field',
      description:
        'Four towering vermilion-and-black elliptical funnels vented steam as boilers blew down. During the final plunge and seabed impact, the forward funnels tore away and collapsed into the silt beside the starboard hull.',
    },
    boats: {
      localPos: new THREE.Vector3(8, 15.5, 11.4),
      camOffset: new THREE.Vector3(24, 12, 34),
      title: 'Boat Deck & Lifeboat Davits',
      description:
        'Of 22 wooden lifeboats and 26 collapsibles, severe starboard list made port-side boats swing inboard against the deckhouse while starboard boats swung far out over the water. Only 6 boats were successfully lowered.',
    },
    stern: {
      localPos: new THREE.Vector3(-108, -2, 0),
      camOffset: new THREE.Vector3(-34, 14, 34),
      title: 'Counter Stern & Quadruple Bronze Propellers',
      description:
        'Because the Irish Sea is only 93 m deep here—shallower than Lusitania’s 240 m length—her bow struck the seabed while her counter stern and four manganese-bronze propellers rose dramatically above the waves.',
    },
    u20: {
      localPos: new THREE.Vector3(0, 0, 0),
      camOffset: new THREE.Vector3(0, 0, 0),
      title: 'SM U-20 Periscope Station',
      description:
        'Kapitänleutnant Walther Schwieger’s Type U-19 submarine fired a single G/6 torpedo from roughly 700 meters off the starboard bow in calm, clear afternoon visibility off the Old Head of Kinsale.',
    },
    overview: {
      localPos: new THREE.Vector3(0, 8, 0),
      camOffset: new THREE.Vector3(145, 68, 175),
      title: 'RMS Lusitania · Full Vessel Overview',
      description:
        'Launched in 1906 by John Brown & Co., Clydebank, the 31,550-ton Cunard express liner sank in just 18 minutes on May 7, 1915, with the loss of 1,197 lives.',
    },
  };

  function getPOIWorldData(poiId, u20Pos) {
    const def = POI_DEFINITIONS[poiId] || POI_DEFINITIONS.overview;
    if (poiId === 'u20' && u20Pos) {
      const worldPos = u20Pos.clone().add(new THREE.Vector3(0, 3, 0));
      return {
        id: 'u20',
        worldPos,
        recommendedCamPos: worldPos.clone().add(new THREE.Vector3(18, 9, 24)),
        title: def.title,
        description: def.description,
      };
    }

    group.updateMatrixWorld(true);
    const worldPos = def.localPos.clone().applyMatrix4(group.matrixWorld);

    const q = new THREE.Quaternion();
    group.getWorldQuaternion(q);
    const shipWorldPos = new THREE.Vector3();
    group.getWorldPosition(shipWorldPos);
    const isDeep = shipWorldPos.y < -45;

    let recommendedCamPos;
    if (isDeep) {
      const worldOffset = def.camOffset.clone();
      if (poiId === 'breach') worldOffset.set(16, 12, 24);
      else if (poiId === 'stern') worldOffset.set(-28, 14, 24);
      else if (poiId === 'funnels') worldOffset.set(22, 18, 34);
      else if (poiId === 'bridge') worldOffset.set(16, 11, 20);
      else if (poiId === 'boats') worldOffset.set(16, 16, 22);
      else worldOffset.set(95, 42, 120);
      recommendedCamPos = worldPos.clone().add(worldOffset);
      recommendedCamPos.y = Math.max(recommendedCamPos.y, -90.5);
    } else {
      const worldOffset = def.camOffset.clone().applyQuaternion(q);
      worldOffset.y = Math.max(worldOffset.y, 4);
      recommendedCamPos = worldPos.clone().add(worldOffset);
    }

    return {
      id: poiId,
      worldPos,
      recommendedCamPos,
      title: def.title,
      description: def.description,
    };
  }

  return {
    group,
    parts: {
      funnels,
      foremast,
      mainmast,
      starboardBoats,
      portBoats,
      propellers,
      intactPatch,
      breachGroup,
      rusticleGroup,
    },
    setBreachState,
    setInteriorLights,
    setPropellerSpin,
    setDecay,
    getPOIWorldData,
    getDecay: () => currentDecay,
  };
}
