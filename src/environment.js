import * as THREE from 'three';
import { createSeabedTexture, createSoftParticleTexture } from './textures.js';
import { SEABED_BASE_Y, getSeabedHeight } from './hullMath.js';

export { SEABED_BASE_Y, getSeabedHeight };

export function buildEnvironment(scene) {
  const sunDir = new THREE.Vector3(0.55, 0.62, 0.56).normalize();

  // 1. ATMOSPHERIC SKY DOME
  const skyGeo = new THREE.SphereGeometry(2200, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSunDir: { value: sunDir },
      uTopColor: { value: new THREE.Color('#2d5a8c') },
      uHorizonColor: { value: new THREE.Color('#a7c7dc') },
      uSunColor: { value: new THREE.Color('#fff2d2') },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunColor;
      varying vec3 vWorldDir;
      void main() {
        float h = clamp(vWorldDir.y, 0.0, 1.0);
        vec3 col = mix(uHorizonColor, uTopColor, pow(h, 0.55));
        float sunAmt = max(dot(normalize(vWorldDir), uSunDir), 0.0);
        col += uSunColor * pow(sunAmt, 24.0) * 0.35;
        col += uSunColor * smoothstep(0.9985, 0.9997, sunAmt) * 0.9;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  scene.add(skyDome);

  // 2. DISTANT OLD HEAD OF KINSALE COASTLINE SILHOUETTE (North horizon, -Z)
  const coastGroup = new THREE.Group();
  const coastMat = new THREE.MeshStandardMaterial({
    color: '#4e6372',
    roughness: 0.95,
    metalness: 0.0,
  });
  const headlandGeo = new THREE.ConeGeometry(180, 52, 7);
  headlandGeo.scale(4.2, 1, 1.4);
  const headland = new THREE.Mesh(headlandGeo, coastMat);
  headland.position.set(350, 14, -1480);
  coastGroup.add(headland);

  const ridge = new THREE.Mesh(new THREE.BoxGeometry(1100, 26, 120), coastMat);
  ridge.position.set(-120, 6, -1520);
  coastGroup.add(ridge);

  // Tiny white Kinsale lighthouse silhouette
  const lighthouse = new THREE.Mesh(
    new THREE.CylinderGeometry(1.4, 2.2, 18, 8),
    new THREE.MeshBasicMaterial({ color: '#e6edf2' })
  );
  lighthouse.position.set(420, 38, -1430);
  coastGroup.add(lighthouse);
  scene.add(coastGroup);

  // 3. ANIMATED OCEAN SURFACE (y = 0) WITH ABOVE-WATER FRESNEL + UNDERWATER SNELL'S WINDOW
  const oceanGeo = new THREE.PlaneGeometry(4800, 4800, 140, 140);
  oceanGeo.rotateX(-Math.PI / 2);

  const oceanMat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: sunDir },
      uCamPos: { value: new THREE.Vector3() },
    },
    vertexShader: `
      uniform float uTime;
      varying vec3 vWorldPos;
      varying float vWaveHeight;
      varying vec3 vNormalApprox;

      float waveFn(vec2 p, float t) {
        float w = sin(p.x * 0.045 + t * 1.15) * 0.36;
        w += cos(p.y * 0.062 - t * 0.95) * 0.28;
        w += sin((p.x + p.y) * 0.095 + t * 1.65) * 0.14;
        return w;
      }

      void main() {
        vec3 pos = position;
        float h = waveFn(pos.xz, uTime);
        pos.y += h;

        float eps = 0.6;
        float hx = waveFn(pos.xz + vec2(eps, 0.0), uTime);
        float hz = waveFn(pos.xz + vec2(0.0, eps), uTime);
        vec3 n = normalize(vec3(h - hx, eps, h - hz));

        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vWorldPos = wp.xyz;
        vWaveHeight = h;
        vNormalApprox = n;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      uniform vec3 uCamPos;
      varying vec3 vWorldPos;
      varying float vWaveHeight;
      varying vec3 vNormalApprox;

      void main() {
        vec3 V = normalize(uCamPos - vWorldPos);
        vec3 N = normalize(vNormalApprox);
        float dist = length(uCamPos - vWorldPos);

        if (gl_FrontFacing) {
          // Above-water view
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.6);
          vec3 deepWater = vec3(0.04, 0.30, 0.42);
          vec3 skyRefl = vec3(0.45, 0.64, 0.78);
          vec3 col = mix(deepWater, skyRefl, clamp(fresnel * 0.92, 0.0, 0.95));

          // Sun specular sparkle
          vec3 H = normalize(uSunDir + V);
          float spec = pow(max(dot(N, H), 0.0), 140.0);
          col += vec3(1.0, 0.94, 0.80) * spec * 1.3;

          // Subtle wave crest foam
          float crest = smoothstep(0.55, 0.78, vWaveHeight);
          col = mix(col, vec3(0.75, 0.84, 0.88), crest * 0.22);

          // Distance horizon blend
          float horizonFade = smoothstep(500.0, 1550.0, dist);
          col = mix(col, vec3(0.62, 0.75, 0.84), horizonFade);
          float waterAlpha = mix(0.72, 0.92, smoothstep(80.0, 520.0, dist));
          gl_FragColor = vec4(col, waterAlpha);
        } else {
          // Underwater looking up: Snell's Window effect
          vec3 Ndown = -N;
          float cosTheta = max(dot(Ndown, V), 0.0);
          // Total internal reflection outside ~48.6 degrees (cos ~ 0.66)
          float snell = smoothstep(0.56, 0.80, cosTheta);
          vec3 darkTeal = vec3(0.06, 0.36, 0.50);
          vec3 brightSky = vec3(0.55, 0.88, 0.96);
          vec3 col = mix(darkTeal, brightSky, snell);
          float depthFade = 1.0 - smoothstep(180.0, 520.0, dist);
          gl_FragColor = vec4(col, mix(0.88, 0.62, snell) * (0.45 + 0.55 * depthFade));
        }
      }
    `,
  });
  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
  oceanMesh.position.set(-200, 0, 0);
  scene.add(oceanMesh);

  // 4. SCULPTED IRISH SEA SEABED AT -93M
  const seabedTex = createSeabedTexture();
  const seabedGeo = new THREE.PlaneGeometry(3600, 3600, 180, 180);
  seabedGeo.rotateX(-Math.PI / 2);
  const posAttr = seabedGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const wx = posAttr.getX(i) - 100;
    const wz = posAttr.getZ(i);
    posAttr.setY(i, getSeabedHeight(wx, wz));
  }
  seabedGeo.computeVertexNormals();

  const seabedMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#c8d8cc'),
    map: seabedTex.map,
    bumpMap: seabedTex.bumpMap,
    bumpScale: 0.45,
    roughness: 0.94,
    metalness: 0.02,
  });
  const seabedMesh = new THREE.Mesh(seabedGeo, seabedMat);
  seabedMesh.position.set(-100, 0, 0);
  seabedMesh.receiveShadow = true;
  scene.add(seabedMesh);

  // 5. SEABED WRECK DEBRIS FIELD (cargo crates, deck timbers, sunken boats, porcelain/luggage)
  const debrisGroup = new THREE.Group();
  debrisGroup.visible = false;
  const crateMat = new THREE.MeshStandardMaterial({ color: '#4c4337', roughness: 0.88 });
  const ironDebrisMat = new THREE.MeshStandardMaterial({ color: '#3b332c', roughness: 0.82, metalness: 0.35 });
  const sunkenBoatMat = new THREE.MeshStandardMaterial({ color: '#5c594f', roughness: 0.86 });

  const debrisSpecs = [
    { x: 356, z: 28, w: 3.4, h: 1.6, d: 2.2, ry: 0.4, mat: crateMat },
    { x: 340, z: 34, w: 4.8, h: 0.4, d: 1.2, ry: -0.3, mat: crateMat },
    { x: 312, z: 36, w: 2.4, h: 1.8, d: 2.0, ry: 0.9, mat: crateMat },
    { x: 295, z: 26, w: 6.2, h: 0.5, d: 0.8, ry: 0.15, mat: ironDebrisMat },
    { x: 274, z: 32, w: 3.0, h: 1.4, d: 2.4, ry: -0.6, mat: crateMat },
    { x: 248, z: 29, w: 5.5, h: 0.35, d: 1.6, ry: 0.55, mat: ironDebrisMat },
    { x: 382, z: 24, w: 2.8, h: 1.5, d: 2.1, ry: 1.1, mat: crateMat },
    { x: 225, z: 18, w: 4.0, h: 0.45, d: 1.1, ry: -0.75, mat: ironDebrisMat },
  ];
  debrisSpecs.forEach((s) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(s.w, s.h, s.d), s.mat);
    const sy = getSeabedHeight(s.x, s.z);
    m.position.set(s.x, sy + s.h * 0.35, s.z);
    m.rotation.set(0.08, s.ry, -0.05);
    m.castShadow = true;
    m.receiveShadow = true;
    debrisGroup.add(m);
  });

  // Two sunken lifeboat hulls resting near starboard side on the seabed
  for (const bx of [332, 266]) {
    const bz = bx === 332 ? 43 : 40;
    const by = getSeabedHeight(bx, bz);
    const bGeo = new THREE.CylinderGeometry(0.85, 0.7, 8.4, 10);
    bGeo.rotateZ(Math.PI / 2);
    bGeo.scale(1, 0.72, 1.4);
    const bMesh = new THREE.Mesh(bGeo, sunkenBoatMat);
    bMesh.position.set(bx, by + 0.45, bz);
    bMesh.rotation.set(0.35, bx === 332 ? 0.4 : -0.5, 0.1);
    debrisGroup.add(bMesh);
  }
  scene.add(debrisGroup);

  // 6. SM U-20 SUBMARINE & G/6 TORPEDO (~640m range off starboard bow)
  const u20Group = new THREE.Group();
  u20Group.position.set(-520, -6.5, 650);
  // Point toward Lusitania intercept point at t=35 (x ~ -566.0, z ~ 13.1)
  const interceptVec = new THREE.Vector3(-566.0 - -520, 0, 13.1 - 650).normalize();
  u20Group.rotation.y = Math.atan2(-interceptVec.z, interceptVec.x);

  const uboatMat = new THREE.MeshStandardMaterial({
    color: '#2d373d',
    roughness: 0.65,
    metalness: 0.4,
  });
  const uHull = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.3, 56, 14), uboatMat);
  uHull.rotation.z = Math.PI / 2;
  uHull.scale.set(1, 1.0, 0.82);
  u20Group.add(uHull);

  const conningTower = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.6, 4.4, 12), uboatMat);
  conningTower.scale.set(1.8, 1, 0.75);
  conningTower.position.set(2, 3.0, 0);
  u20Group.add(conningTower);

  // Brass periscope breaking the surface (+2.8m above water)
  const periscope = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.12, 4.8, 8),
    new THREE.MeshStandardMaterial({ color: '#7b7457', roughness: 0.35, metalness: 0.8 })
  );
  periscope.position.set(3.2, 7.2, 0);
  u20Group.add(periscope);

  // Subtle white foam V-wake around periscope at y=0.05
  const wakeGeo = new THREE.RingGeometry(0.25, 1.4, 18);
  wakeGeo.rotateX(-Math.PI / 2);
  const periscopeWake = new THREE.Mesh(
    wakeGeo,
    new THREE.MeshBasicMaterial({ color: '#d7edf5', transparent: true, opacity: 0.55 })
  );
  periscopeWake.position.set(3.2, 6.55, 0);
  u20Group.add(periscopeWake);
  scene.add(u20Group);

  // G/6 Torpedo & surface bubble wake ribbon
  const torpedoGroup = new THREE.Group();
  const torpBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.26, 0.26, 6.0, 12),
    new THREE.MeshStandardMaterial({ color: '#a58c4c', roughness: 0.3, metalness: 0.85 })
  );
  torpBody.rotation.z = Math.PI / 2;
  torpedoGroup.add(torpBody);

  const torpHead = new THREE.Mesh(
    new THREE.SphereGeometry(0.26, 10, 8),
    new THREE.MeshStandardMaterial({ color: '#363b40', roughness: 0.4, metalness: 0.7 })
  );
  torpHead.position.x = 3.0;
  torpedoGroup.add(torpHead);
  scene.add(torpedoGroup);

  // White bubbly torpedo track line along surface y = 0.08
  const trackMat = new THREE.MeshBasicMaterial({
    color: '#e5f6fc',
    transparent: true,
    opacity: 0.75,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const trackPlane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1.5), trackMat);
  trackPlane.rotation.x = -Math.PI / 2;
  scene.add(trackPlane);

  // 7. MARINE SNOW (1,200 suspended particles wrapped in an 80m cube around camera)
  const snowCount = 1200;
  const snowPositions = new Float32Array(snowCount * 3);
  for (let i = 0; i < snowCount; i++) {
    snowPositions[i * 3] = (Math.random() - 0.5) * 80;
    snowPositions[i * 3 + 1] = (Math.random() - 0.5) * 80;
    snowPositions[i * 3 + 2] = (Math.random() - 0.5) * 80;
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3));
  const softTex = createSoftParticleTexture();
  const snowMat = new THREE.PointsMaterial({
    map: softTex,
    color: '#b6dce6',
    size: 0.26,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const marineSnow = new THREE.Points(snowGeo, snowMat);
  marineSnow.visible = false;
  scene.add(marineSnow);

  // 9. AMBIENT FISH SCHOOLS (120 fish in 3 schools near seabed wreck)
  const fishCount = 120;
  const fishGeo = new THREE.ConeGeometry(0.14, 0.72, 5);
  fishGeo.rotateZ(-Math.PI / 2);
  fishGeo.scale(1, 0.7, 0.42);
  const fishMat = new THREE.MeshStandardMaterial({
    color: '#7da5b8',
    roughness: 0.35,
    metalness: 0.6,
  });
  const fishMesh = new THREE.InstancedMesh(fishGeo, fishMat, fishCount);
  fishMesh.visible = false;
  const fishDummy = new THREE.Object3D();
  const fishCenters = [
    new THREE.Vector3(355, -83, 10),
    new THREE.Vector3(305, -78, -6),
    new THREE.Vector3(245, -82, 14),
  ];
  scene.add(fishMesh);

  // 10. SONAR PING PULSE RING
  const sonarGeo = new THREE.RingGeometry(0.6, 1.0, 64);
  sonarGeo.rotateX(-Math.PI / 2);
  const sonarMat = new THREE.MeshBasicMaterial({
    color: '#39f0ff',
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sonarRing = new THREE.Mesh(sonarGeo, sonarMat);
  sonarRing.visible = false;
  scene.add(sonarRing);

  // Secondary vertical spherical shell aura for sonar depth cue
  const sonarSphereMat = new THREE.MeshBasicMaterial({
    color: '#22d4ee',
    transparent: true,
    opacity: 0,
    wireframe: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sonarSphere = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), sonarSphereMat);
  sonarSphere.visible = false;
  scene.add(sonarSphere);

  let sonarActive = false;
  let sonarAge = 0;
  const sonarDuration = 4.0;
  const sonarOrigin = new THREE.Vector3(315, -88, 0);

  function triggerSonar(origin) {
    if (origin) sonarOrigin.copy(origin);
    sonarActive = true;
    sonarAge = 0;
    sonarRing.visible = true;
    sonarRing.position.set(sonarOrigin.x, Math.max(sonarOrigin.y, SEABED_BASE_Y + 2.5), sonarOrigin.z);
    sonarSphere.visible = true;
    sonarSphere.position.copy(sonarOrigin);
  }

  let realClock = 0;
  const startTorpPos = new THREE.Vector3(-520, -2.5, 650);

  function update(simTime, simState, camera, dt) {
    realClock += dt;

    // Ocean animation & camera uniform
    oceanMat.uniforms.uTime.value = realClock;
    oceanMat.uniforms.uCamPos.value.copy(camera.position);

    // Subtle periscope wake pulse
    const wakePulse = 1 + Math.sin(realClock * 4.5) * 0.14;
    periscopeWake.scale.set(wakePulse, wakePulse, 1);

    // Position U-20 & torpedo track relative to the physics run's strike X
    const u20X = simState.impactShipX - 89.0;
    const impactAt35X = simState.impactShipX + 45.0;
    u20Group.position.set(u20X, -6.5, 650);
    const interceptVec = new THREE.Vector3(impactAt35X - u20X, 0, 13.1 - 650).normalize();
    u20Group.rotation.y = Math.atan2(-interceptVec.z, interceptVec.x);
    startTorpPos.set(u20X, -2.5, 650);

    // Torpedo & surface track visibility (t in [0, 35.0], ~35s run at ~35.4 kt)
    if (simTime >= 0 && simTime <= 35.0) {
      torpedoGroup.visible = true;
      trackPlane.visible = true;

      const frac = THREE.MathUtils.clamp(simTime / 35.0, 0, 1);
      const impactPos = simState.torpedoImpactWorld;
      const curPos = new THREE.Vector3().lerpVectors(startTorpPos, impactPos, frac);
      torpedoGroup.position.copy(curPos);

      const dir = new THREE.Vector3().subVectors(impactPos, startTorpPos).normalize();
      torpedoGroup.rotation.y = Math.atan2(-dir.z, dir.x);

      const tailPos = curPos.clone().lerp(startTorpPos, 0.55);
      const mid = new THREE.Vector3().addVectors(curPos, tailPos).multiplyScalar(0.5);
      const len = curPos.distanceTo(tailPos);
      trackPlane.position.set(mid.x, 0.12, mid.z);
      trackPlane.rotation.z = Math.atan2(-dir.z, dir.x);
      trackPlane.scale.set(Math.max(1, len), 1.4, 1);
      trackMat.opacity = 0.68;
    } else if (simTime > 35.0 && simTime < 75.0) {
      torpedoGroup.visible = false;
      trackPlane.visible = true;
      trackMat.opacity = THREE.MathUtils.lerp(0.68, 0, (simTime - 35.0) / 40.0);
    } else {
      torpedoGroup.visible = false;
      trackPlane.visible = false;
    }

    // Seabed debris field appears only if ship actually sinks & settles
    const sinkT = simState.sinkTime ?? 1100;
    const settleT = simState.settleTime ?? 1165;
    debrisGroup.visible = simState.sank && simTime >= sinkT - 40;
    debrisGroup.position.x = simState.finalShipX - 315;

    // Underwater elements when camera is below water (y < 0)
    const isUnderwater = camera.position.y < 0;

    marineSnow.visible = isUnderwater;
    if (isUnderwater) {
      // Snap snow cube center near camera in 40m increments so flakes don't pop
      const snap = 20;
      marineSnow.position.set(
        Math.round(camera.position.x / snap) * snap,
        Math.round(camera.position.y / snap) * snap - ((realClock * 0.35) % snap),
        Math.round(camera.position.z / snap) * snap
      );
    }

    // Ambient fish schools near seabed wreck once settled
    const showFish = simState.sank && simTime >= settleT - 10 && camera.position.y < -25;
    fishMesh.visible = showFish;
    if (showFish) {
      for (let i = 0; i < fishCount; i++) {
        const schoolIdx = i % 3;
        const center = fishCenters[schoolIdx];
        const phase = realClock * (0.45 + (i % 5) * 0.04) + i * 0.53;
        const radius = 8 + (i % 7) * 2.2;
        const fx = center.x + Math.cos(phase) * radius;
        const fz = center.z + Math.sin(phase * 0.9) * radius * 0.7;
        const fy = center.y + Math.sin(phase * 1.7 + i) * 2.1;

        const vx = -Math.sin(phase) * radius;
        const vz = Math.cos(phase * 0.9) * radius * 0.7 * 0.9;
        fishDummy.position.set(fx, fy, fz);
        fishDummy.rotation.set(0, Math.atan2(-vz, vx), 0);
        const s = 0.8 + (i % 4) * 0.18;
        fishDummy.scale.set(s, s, s);
        fishDummy.updateMatrix();
        fishMesh.setMatrixAt(i, fishDummy.matrix);
      }
      fishMesh.instanceMatrix.needsUpdate = true;
    }

    // Sonar ping animation
    if (sonarActive) {
      sonarAge += dt;
      const p = sonarAge / sonarDuration;
      if (p >= 1) {
        sonarActive = false;
        sonarRing.visible = false;
        sonarSphere.visible = false;
      } else {
        const radius = 4 + p * 260;
        sonarRing.scale.set(radius, radius, 1);
        sonarMat.opacity = Math.pow(1 - p, 1.5) * 0.85;
        sonarSphere.scale.setScalar(radius);
        sonarSphereMat.opacity = Math.pow(1 - p, 2.0) * 0.14;
      }
    }
  }

  return {
    update,
    triggerSonar,
    getSeabedHeight,
    u20Group,
    torpedoGroup,
    skyDome,
  };
}
