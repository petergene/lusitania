import * as THREE from 'three';
import { createSoftParticleTexture } from './textures.js';
import { SEABED_BASE_Y } from './environment.js';
import { evaluateForwardMotion } from './simulation.js';

// Fixed-capacity pooled point sprite emitter with per-particle size & color
class ParticlePool {
  constructor(scene, maxCount, texture, { additive = false, baseSize = 4 } = {}) {
    this.maxCount = maxCount;
    this.positions = new Float32Array(maxCount * 3);
    this.colors = new Float32Array(maxCount * 3);
    this.sizes = new Float32Array(maxCount);
    this.alphas = new Float32Array(maxCount);

    this.vx = new Float32Array(maxCount);
    this.vy = new Float32Array(maxCount);
    this.vz = new Float32Array(maxCount);
    this.age = new Float32Array(maxCount);
    this.life = new Float32Array(maxCount);
    this.startSize = new Float32Array(maxCount);
    this.endSize = new Float32Array(maxCount);
    this.gravity = new Float32Array(maxCount);
    this.active = new Uint8Array(maxCount);
    this.cursor = 0;

    // Move inactive particles far out of view
    for (let i = 0; i < maxCount; i++) {
      this.positions[i * 3 + 1] = -9999;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1));
    this.geo = geo;

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: texture },
        uScale: { value: baseSize * 120.0 },
      },
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: `
        attribute float aSize;
        attribute float aAlpha;
        attribute vec3 color;
        varying vec3 vColor;
        varying float vAlpha;
        uniform float uScale;
        void main() {
          vColor = color;
          vAlpha = aAlpha;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(aSize * uScale / max(1.0, -mvPos.z), 1.0, 220.0);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          if (vAlpha <= 0.005) discard;
          vec4 tex = texture2D(uMap, gl_PointCoord);
          gl_FragColor = vec4(vColor, tex.a * vAlpha);
        }
      `,
    });

    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  clear() {
    this.active.fill(0);
    for (let i = 0; i < this.maxCount; i++) {
      this.positions[i * 3 + 1] = -9999;
      this.alphas[i] = 0;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aAlpha.needsUpdate = true;
  }

  spawn({ x, y, z, vx, vy, vz, life, startSize, endSize, r, g, b, gravity = 0 }) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.maxCount;

    this.active[i] = 1;
    this.positions[i * 3] = x;
    this.positions[i * 3 + 1] = y;
    this.positions[i * 3 + 2] = z;

    this.colors[i * 3] = r;
    this.colors[i * 3 + 1] = g;
    this.colors[i * 3 + 2] = b;

    this.vx[i] = vx;
    this.vy[i] = vy;
    this.vz[i] = vz;
    this.age[i] = 0;
    this.life[i] = life;
    this.startSize[i] = startSize;
    this.endSize[i] = endSize;
    this.gravity[i] = gravity;
    this.sizes[i] = startSize;
    this.alphas[i] = 0.7;
  }

  step(dt, drag = 0.985) {
    const frameDrag = Math.pow(drag, dt * 60);
    for (let i = 0; i < this.maxCount; i++) {
      if (!this.active[i]) continue;
      this.age[i] += dt;
      const frac = this.age[i] / this.life[i];
      if (frac >= 1) {
        this.active[i] = 0;
        this.positions[i * 3 + 1] = -9999;
        this.alphas[i] = 0;
        continue;
      }

      this.vy[i] += this.gravity[i] * dt;
      this.vx[i] *= frameDrag;
      this.vy[i] *= frameDrag;
      this.vz[i] *= frameDrag;

      this.positions[i * 3] += this.vx[i] * dt;
      this.positions[i * 3 + 1] += this.vy[i] * dt;
      this.positions[i * 3 + 2] += this.vz[i] * dt;

      this.sizes[i] = THREE.MathUtils.lerp(this.startSize[i], this.endSize[i], frac);
      // Fade in quickly then fade out smoothly
      const fadeIn = THREE.MathUtils.clamp(frac * 6.0, 0, 1);
      const fadeOut = Math.pow(1 - frac, 1.4);
      this.alphas[i] = fadeIn * fadeOut * 0.72;
    }

    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
    this.geo.attributes.aSize.needsUpdate = true;
    this.geo.attributes.aAlpha.needsUpdate = true;
  }
}

export function createEffects(scene) {
  const softTex = createSoftParticleTexture();

  // Main smoke / steam / spray / silt pool
  const mainPool = new ParticlePool(scene, 1400, softTex, { additive: false, baseSize: 6.0 });
  // Additive fireball & bright underwater bubble pool
  const glowPool = new ParticlePool(scene, 600, softTex, { additive: true, baseSize: 4.5 });

  // Explosion flash point light
  const blastLight = new THREE.PointLight('#ff8a2b', 0, 140, 1.5);
  scene.add(blastLight);

  // Floating launched lifeboats & wooden surface debris (visible from t >= 42s)
  const floatGroup = new THREE.Group();
  const boatMat = new THREE.MeshStandardMaterial({ color: '#ebe6da', roughness: 0.65 });
  const woodMat = new THREE.MeshStandardMaterial({ color: '#785738', roughness: 0.85 });
  const floatingBoats = [];

  for (let i = 0; i < 6; i++) {
    const bGeo = new THREE.CylinderGeometry(0.85, 0.7, 8.6, 10);
    bGeo.rotateZ(Math.PI / 2);
    bGeo.scale(1, 0.72, 1.4);
    const mesh = new THREE.Mesh(bGeo, boatMat);
    const launchT = 200 + i * 42;
    const shipAtLaunch = evaluateForwardMotion(launchT).shipX;
    mesh.userData = {
      baseX: shipAtLaunch + (40 - i * 9.8),
      baseZ: 34 + (i % 3) * 18,
      driftX: (i - 2.5) * 0.08,
      driftZ: 0.15 + (i % 2) * 0.08,
      phase: i * 1.3,
      launchT,
    };
    floatGroup.add(mesh);
    floatingBoats.push(mesh);
  }

  // Scattered floating deck chairs / timbers
  const plankGeo = new THREE.BoxGeometry(2.6, 0.16, 0.7);
  const floatingPlanks = [];
  for (let i = 0; i < 24; i++) {
    const plank = new THREE.Mesh(plankGeo, woodMat);
    plank.userData = {
      baseX: 195 + (i * 11.7) % 165,
      baseZ: -12 + ((i * 17.3) % 58),
      phase: i * 0.7,
      appearT: 360 + (i % 10) * 55,
    };
    floatGroup.add(plank);
    floatingPlanks.push(plank);
  }
  scene.add(floatGroup);

  let prevSimTime = -1;
  let realClock = 0;
  let accumSmoke = 0;
  let accumWake = 0;
  let accumBubbles = 0;
  let accumSilt = 0;
  let impactBurstDone = false;
  let secondaryBurstDone = false;

  const tmpVec = new THREE.Vector3();

  function spawnExplosionBurst(pos, isSecondary) {
    const sprayCount = isSecondary ? 95 : 130;
    const smokeCount = isSecondary ? 85 : 55;
    for (let i = 0; i < sprayCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 2 + Math.random() * (isSecondary ? 14 : 18);
      mainPool.spawn({
        x: pos.x + (Math.random() - 0.5) * 4,
        y: Math.max(0.4, pos.y + 1.5),
        z: pos.z + (Math.random() - 0.5) * 4,
        vx: Math.cos(ang) * spd * 0.55,
        vy: 14 + Math.random() * (isSecondary ? 26 : 36),
        vz: Math.sin(ang) * spd * 0.55 + 4,
        life: 1.8 + Math.random() * 1.4,
        startSize: 2.2 + Math.random() * 2.0,
        endSize: 6.5 + Math.random() * 4.5,
        r: 0.85,
        g: 0.93,
        b: 0.96,
        gravity: -16.5,
      });
    }

    for (let i = 0; i < smokeCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.5 + Math.random() * 10;
      const c = isSecondary ? 0.14 + Math.random() * 0.14 : 0.28 + Math.random() * 0.2;
      mainPool.spawn({
        x: pos.x + (Math.random() - 0.5) * 5,
        y: 2 + Math.random() * 4,
        z: pos.z + (Math.random() - 0.5) * 5,
        vx: Math.cos(ang) * spd,
        vy: 8 + Math.random() * 18,
        vz: Math.sin(ang) * spd + 3,
        life: 3.4 + Math.random() * 2.4,
        startSize: 3.0,
        endSize: 13.0,
        r: c,
        g: c,
        b: c,
        gravity: 0.8,
      });
    }

    // Fireball glow
    for (let i = 0; i < (isSecondary ? 42 : 24); i++) {
      glowPool.spawn({
        x: pos.x + (Math.random() - 0.5) * 4,
        y: 1.5 + Math.random() * 4,
        z: pos.z + (Math.random() - 0.5) * 4,
        vx: (Math.random() - 0.5) * 9,
        vy: 6 + Math.random() * 12,
        vz: (Math.random() - 0.5) * 9 + 3,
        life: 0.7 + Math.random() * 0.6,
        startSize: 3.2,
        endSize: 8.5,
        r: 1.0,
        g: 0.52 + Math.random() * 0.25,
        b: 0.15,
        gravity: 1.5,
      });
    }
  }

  function update(simTime, simState, ship, dt, isPlaying, playbackSpeed = 1) {
    realClock += dt;

    // Detect timeline scrub / reset (tolerant of high playback speeds up to 30x)
    const scrubThresh = Math.max(2.5, dt * playbackSpeed * 2.5 + 1.5);
    if (prevSimTime < 0 || Math.abs(simTime - prevSimTime) > scrubThresh) {
      mainPool.clear();
      glowPool.clear();
      impactBurstDone = simTime > 38.0;
      secondaryBurstDone = simTime > 43.0;
    }
    prevSimTime = simTime;

    const effDt = isPlaying ? Math.min(dt, 0.05) : Math.min(dt, 0.03);

    // 1. Torpedo Impact (t=35) & Secondary Explosion (t=39)
    const impactPos = simState.torpedoImpactWorld;
    if (simTime >= 35.0 && simTime < 38.0 && !impactBurstDone) {
      spawnExplosionBurst(impactPos, false);
      impactBurstDone = true;
    }
    if (simTime >= 39.0 && simTime < 43.0 && !secondaryBurstDone) {
      spawnExplosionBurst(impactPos, true);
      secondaryBurstDone = true;
    }

    // Blast point light pulse around t=35..37 and t=39..42
    let flashIntensity = 0;
    if (simTime >= 35.0 && simTime < 37.0) {
      flashIntensity = Math.sin(((simTime - 35.0) / 2.0) * Math.PI) * 900;
    } else if (simTime >= 39.0 && simTime < 42.0) {
      flashIntensity = Math.sin(((simTime - 39.0) / 3.0) * Math.PI) * 1400;
    }
    blastLight.position.set(impactPos.x, Math.max(1.5, impactPos.y + 3), impactPos.z + 5);
    blastLight.intensity = flashIntensity;

    // Continuous residual steam/smoke plume from breach while above water (t=35..660)
    if (simTime >= 35 && simTime < 660) {
      accumSmoke += effDt;
      if (accumSmoke > 0.06) {
        const c = simTime < 65 ? 0.25 : 0.72;
        mainPool.spawn({
          x: impactPos.x + (Math.random() - 0.5) * 2,
          y: Math.max(0.2, impactPos.y + 1),
          z: impactPos.z + 1.2,
          vx: -1.2 + (Math.random() - 0.5) * 2,
          vy: 3.5 + Math.random() * 4,
          vz: 1.5 + Math.random() * 2,
          life: 2.2 + Math.random(),
          startSize: 1.8,
          endSize: 6.5,
          r: c,
          g: c,
          b: c + 0.03,
          gravity: 0.4,
        });
      }
    }

    // 2. Funnel Coal Smoke (t < 38) & Blowing Steam (t = 38..1110)
    accumSmoke += effDt;
    if (accumSmoke >= 0.055 && simTime < 1110) {
      accumSmoke = 0;
      const isSteam = simTime >= 38;
      ship.group.updateMatrixWorld(true);
      for (let i = 0; i < ship.parts.funnels.length; i++) {
        const funnel = ship.parts.funnels[i];
        if (!funnel.visible) continue;
        tmpVec.copy(funnel.userData.topLocal).applyMatrix4(funnel.matrixWorld);
        if (tmpVec.y < 0.3) continue;

        const shade = isSteam ? 0.88 : 0.16 + Math.random() * 0.12;
        mainPool.spawn({
          x: tmpVec.x + (Math.random() - 0.5) * 1.4,
          y: tmpVec.y + 0.5,
          z: tmpVec.z + (Math.random() - 0.5) * 1.4,
          vx: -simState.speed * 0.65 - 1.5 + (Math.random() - 0.5) * 1.5,
          vy: (isSteam ? 5.5 : 3.6) + Math.random() * 2.5,
          vz: (Math.random() - 0.5) * 1.8,
          life: isSteam ? 3.5 : 5.2,
          startSize: 2.4,
          endSize: isSteam ? 11.5 : 14.0,
          r: shade,
          g: shade,
          b: isSteam ? 0.93 : shade,
          gravity: isSteam ? 0.6 : 0.25,
        });
      }
    }

    // 3. Bow Wave & Stern Wake while moving above water
    accumWake += effDt;
    if (accumWake >= 0.045 && simState.speed > 0.6 && simTime < 600) {
      accumWake = 0;
      const bowX = simState.shipX + 112;
      for (const side of [-1, 1]) {
        mainPool.spawn({
          x: bowX,
          y: 0.25,
          z: side * 2.2,
          vx: -simState.speed * 0.3,
          vy: 0.4 + Math.random() * 0.6,
          vz: side * (2.2 + Math.random() * 1.5),
          life: 1.6,
          startSize: 1.5,
          endSize: 4.5,
          r: 0.88,
          g: 0.95,
          b: 0.98,
          gravity: -0.4,
        });
      }
      const sternX = simState.shipX - 118;
      mainPool.spawn({
        x: sternX,
        y: 0.18,
        z: (Math.random() - 0.5) * 7,
        vx: -4.0,
        vy: 0.1,
        vz: (Math.random() - 0.5) * 1.8,
        life: 3.2,
        startSize: 2.6,
        endSize: 8.5,
        r: 0.84,
        g: 0.93,
        b: 0.96,
        gravity: 0,
      });
    }

    // 4. Underwater Rising Air Bubbles when hull openings submerge
    accumBubbles += effDt;
    const settleT = simState.settleTime ?? 1175;
    if (accumBubbles >= 0.035 && simTime >= 200 && simState.shipY < -2.2 && (!simState.sank || simTime <= settleT + 25)) {
      accumBubbles = 0;
      const bubbleSources = [
        new THREE.Vector3(45, 0, 12.5),
        new THREE.Vector3(10, 14, 0),
        new THREE.Vector3(-18, 14, 0),
        new THREE.Vector3(-60, 10, 0),
      ];
      for (const src of bubbleSources) {
        tmpVec.copy(src).applyMatrix4(ship.group.matrixWorld);
        if (tmpVec.y < -1.5) {
          glowPool.spawn({
            x: tmpVec.x + (Math.random() - 0.5) * 4,
            y: tmpVec.y,
            z: tmpVec.z + (Math.random() - 0.5) * 4,
            vx: (Math.random() - 0.5) * 1.6,
            vy: 6.5 + Math.random() * 5.0,
            vz: (Math.random() - 0.5) * 1.6,
            life: Math.min(7.5, Math.abs(tmpVec.y) / 7.5),
            startSize: 0.55 + Math.random() * 0.7,
            endSize: 1.5 + Math.random() * 0.9,
            r: 0.72,
            g: 0.94,
            b: 1.0,
            gravity: 1.2,
          });
        }
      }
    }

    // 5. Seabed Silt / Sediment Plume driven by actual bow/stern seabed contact
    accumSilt += effDt;
    if (accumSilt >= 0.05 && simTime >= 60 && (!simState.sank || simTime <= settleT + 35)) {
      accumSilt = 0;
      const bowGroundActive = simState.bowWorldY <= -89.5 && (!simState.sank || simTime <= settleT + 5);
      const hullSettleActive = simState.sank && simState.sternWorldY <= -68.0 && simTime <= settleT + 30;

      if (bowGroundActive) {
        mainPool.spawn({
          x: simState.shipX + 108 + (Math.random() - 0.5) * 16,
          y: SEABED_BASE_Y + 1.5,
          z: (Math.random() - 0.5) * 18,
          vx: (Math.random() - 0.5) * 4.5,
          vy: 1.5 + Math.random() * 2.5,
          vz: (Math.random() - 0.5) * 4.5,
          life: 6.5,
          startSize: 4.5,
          endSize: 18.0,
          r: 0.34,
          g: 0.33,
          b: 0.28,
          gravity: -0.18,
        });
      }
      if (hullSettleActive) {
        for (let k = 0; k < 2; k++) {
          const sx = simState.shipX + (Math.random() - 0.5) * 195;
          mainPool.spawn({
            x: sx,
            y: SEABED_BASE_Y + 1.8,
            z: 8 + (Math.random() - 0.5) * 24,
            vx: (Math.random() - 0.5) * 5.0,
            vy: 2.2 + Math.random() * 3.8,
            vz: 3.5 + (Math.random() - 0.5) * 7.0,
            life: 8.5,
            startSize: 6.0,
            endSize: 26.0,
            r: 0.36,
            g: 0.35,
            b: 0.30,
            gravity: -0.22,
          });
        }
      }
    }

    // 6. Floating Surface Lifeboats & Debris
    for (const boat of floatingBoats) {
      const d = boat.userData;
      if (simTime < d.launchT) {
        boat.visible = false;
      } else {
        boat.visible = true;
        const shipAtLaunch = evaluateForwardMotion(d.launchT).shipX;
        const baseX = shipAtLaunch + (40 - floatingBoats.indexOf(boat) * 9.8);
        const elapsed = simTime - d.launchT;
        const waveY = Math.sin(realClock * 1.4 + d.phase) * 0.25;
        boat.position.set(
          baseX + elapsed * d.driftX,
          0.1 + waveY,
          d.baseZ + elapsed * d.driftZ
        );
        boat.rotation.set(
          Math.sin(realClock * 1.2 + d.phase) * 0.08,
          0.35 + d.phase * 0.2,
          Math.cos(realClock * 1.0 + d.phase) * 0.06
        );
      }
    }

    for (const plank of floatingPlanks) {
      const d = plank.userData;
      if (simTime < d.appearT) {
        plank.visible = false;
      } else {
        plank.visible = true;
        const waveY = Math.sin(realClock * 1.8 + d.phase) * 0.22;
        plank.position.set(d.baseX, 0.06 + waveY, d.baseZ);
        plank.rotation.set(
          Math.sin(realClock + d.phase) * 0.12,
          d.phase,
          Math.cos(realClock * 1.1 + d.phase) * 0.1
        );
      }
    }

    mainPool.step(dt, 0.986);
    glowPool.step(dt, 0.988);
  }

  return {
    update,
    clear: () => {
      mainPool.clear();
      glowPool.clear();
    },
  };
}
