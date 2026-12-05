import * as THREE from 'three';

export function createCameraController(camera, domElement, getSeabedHeight, scene) {
  let mode = 'cinematic'; // 'cinematic' | 'orbit' | 'rov'
  let onModeChangeCb = null;

  // Orbit state
  const orbitTarget = new THREE.Vector3(60, 4, 0);
  const desiredOrbitTarget = new THREE.Vector3(60, 4, 0);
  let spherical = new THREE.Spherical(185, THREE.MathUtils.degToRad(74), THREE.MathUtils.degToRad(36));
  let desiredSpherical = spherical.clone();

  // ROV state
  const rovPos = new THREE.Vector3(385, -72, 65);
  let rovYaw = -2.2;
  let rovPitch = -0.15;
  let rovSpeed = 24;
  const keysDown = new Set();

  // Fly-to transition
  let flyState = null;

  // Pointer drag state
  let isDragging = false;
  let dragButton = 0;
  let lastPointerX = 0;
  let lastPointerY = 0;

  // ROV Headlamp lights attached to camera (off by default; no volumetric beam cones)
  const lightRig = new THREE.Group();
  const spotLights = [];
  let spotlightsEnabled = false;

  for (const side of [-1, 1]) {
    const spot = new THREE.SpotLight('#e6f5ff', 4.5, 220, Math.PI / 5, 0.55, 1.15);
    spot.position.set(side * 1.4, -0.5, -0.4);
    const target = new THREE.Object3D();
    target.position.set(side * 2.5, -2.5, -45);
    lightRig.add(spot);
    lightRig.add(target);
    spot.target = target;
    spotLights.push(spot);
  }
  // Subtle close-range fill light on ROV
  const rovFill = new THREE.PointLight('#b8e6ff', 1.4, 48, 1.5);
  lightRig.add(rovFill);
  camera.add(lightRig);
  scene.add(camera);

  function setSpotlights(enabled) {
    spotlightsEnabled = Boolean(enabled);
  }

  function updateSpotlightsVisibility() {
    const underwater = camera.position.y < -8;
    const active = spotlightsEnabled && underwater;
    const depthFactor = THREE.MathUtils.clamp((-camera.position.y - 8) / 35, 0.25, 1);
    for (const s of spotLights) {
      s.visible = active;
      s.intensity = active ? 3.0 * depthFactor : 0;
    }
    rovFill.visible = active;
    rovFill.intensity = active ? 1.5 * depthFactor : 0;
  }

  function setMode(newMode, simState) {
    if (newMode === mode) return;
    const prevMode = mode;
    mode = newMode;
    flyState = null;

    if (newMode === 'orbit') {
      if (prevMode === 'rov') {
        const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
        desiredOrbitTarget.copy(camera.position).addScaledVector(forward, 65);
        orbitTarget.copy(desiredOrbitTarget);
      } else if (simState) {
        desiredOrbitTarget.set(simState.shipX, simState.shipY, simState.shipZ ?? 0);
        orbitTarget.copy(desiredOrbitTarget);
      } else {
        desiredOrbitTarget.copy(orbitTarget);
      }
      const offset = new THREE.Vector3().subVectors(camera.position, orbitTarget);
      spherical.setFromVector3(offset);
      spherical.radius = THREE.MathUtils.clamp(spherical.radius, 12, 420);
      desiredSpherical.copy(spherical);
    } else if (newMode === 'rov') {
      rovPos.copy(camera.position);
      const euler = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
      rovYaw = euler.y;
      rovPitch = THREE.MathUtils.clamp(euler.x, -1.35, 1.35);
    }

    if (onModeChangeCb) onModeChangeCb(mode);
  }

  function flyTo(camPos, lookAtPos, duration = 1.3, targetMode = null) {
    if (targetMode && targetMode !== mode) {
      mode = targetMode;
      if (onModeChangeCb) onModeChangeCb(mode);
    } else if (mode === 'cinematic') {
      mode = 'orbit';
      if (onModeChangeCb) onModeChangeCb(mode);
    }

    flyState = {
      startPos: camera.position.clone(),
      endPos: camPos.clone(),
      startLook: orbitTarget.clone(),
      endLook: lookAtPos.clone(),
      elapsed: 0,
      duration,
    };

    if (mode === 'orbit') {
      desiredOrbitTarget.copy(lookAtPos);
      const offset = new THREE.Vector3().subVectors(camPos, lookAtPos);
      desiredSpherical.setFromVector3(offset);
      desiredSpherical.radius = THREE.MathUtils.clamp(desiredSpherical.radius, 10, 420);
    }
  }

  function setOrbitTargetImmediate(pos) {
    desiredOrbitTarget.copy(pos);
    orbitTarget.copy(pos);
  }

  // Input listeners
  function onPointerDown(e) {
    if (e.target !== domElement) return;
    isDragging = true;
    dragButton = e.button;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    flyState = null;

    if (mode === 'cinematic') {
      setMode('orbit');
    }
  }

  function onPointerMove(e) {
    if (!isDragging) return;
    const dx = e.clientX - lastPointerX;
    const dy = e.clientY - lastPointerY;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;

    if (mode === 'orbit') {
      if (dragButton === 2 || e.shiftKey) {
        // Pan target
        const panScale = desiredSpherical.radius * 0.0014;
        const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
        const up = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1);
        desiredOrbitTarget.addScaledVector(right, -dx * panScale);
        desiredOrbitTarget.addScaledVector(up, dy * panScale);
      } else {
        desiredSpherical.theta -= dx * 0.0055;
        desiredSpherical.phi = THREE.MathUtils.clamp(
          desiredSpherical.phi - dy * 0.0055,
          0.08,
          Math.PI - 0.08
        );
      }
    } else if (mode === 'rov') {
      rovYaw -= dx * 0.0042;
      rovPitch = THREE.MathUtils.clamp(rovPitch - dy * 0.0042, -1.42, 1.42);
    }
  }

  function onPointerUp() {
    isDragging = false;
  }

  function onWheel(e) {
    if (e.target !== domElement) return;
    e.preventDefault();
    flyState = null;
    if (mode === 'cinematic') setMode('orbit');

    if (mode === 'orbit') {
      const factor = 1 + Math.sign(e.deltaY) * Math.min(0.25, Math.abs(e.deltaY) * 0.0012);
      desiredSpherical.radius = THREE.MathUtils.clamp(desiredSpherical.radius * factor, 10, 480);
    } else if (mode === 'rov') {
      rovSpeed = THREE.MathUtils.clamp(rovSpeed - Math.sign(e.deltaY) * 2.5, 6, 75);
    }
  }

  function onContextMenu(e) {
    if (e.target === domElement) e.preventDefault();
  }

  const MOVE_KEYS = new Set([
    'KeyW',
    'KeyA',
    'KeyS',
    'KeyD',
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
    'KeyQ',
    'KeyE',
  ]);

  function onKeyDown(e) {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    keysDown.add(e.code);
    if (MOVE_KEYS.has(e.code)) {
      if (e.code.startsWith('Arrow')) e.preventDefault();
      if (mode === 'cinematic') {
        setMode('orbit');
      } else if (mode === 'orbit' || mode === 'rov') {
        flyState = null;
      }
    }
  }

  function onKeyUp(e) {
    keysDown.delete(e.code);
  }

  domElement.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  domElement.addEventListener('wheel', onWheel, { passive: false });
  domElement.addEventListener('contextmenu', onContextMenu);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  // Curated cinematic camera poses keyed by physics phase & simulation time
  function getCinematicPose(simState, realTime) {
    const t = simState.t;
    const pid = simState.phase.id;
    const sx = simState.shipX;
    const sy = simState.shipY;
    const sz = simState.shipZ ?? 0;

    const cam = new THREE.Vector3();
    const look = new THREE.Vector3();

    if (pid === 'torpedo') {
      const f = t / 35;
      cam.set(sx + 130 - f * 30, 26 - f * 6, 135 - f * 40);
      look.set(sx + 38, 4, 25 * (1 - f));
    } else if (pid === 'impact') {
      const f = (t - 35) / 85;
      cam.set(sx + 92, 18 + f * 6, sz + 86 + f * 18);
      look.set(sx + 44, 5, sz + 6);
    } else if (pid === 'list') {
      const f = Math.min(1, (t - 120) / 420);
      cam.set(sx + 75 - f * 50, 22 - f * 4, sz + 96 + f * 22);
      look.set(sx + 10, sy + 6, sz + 4);
    } else if (pid === 'afloat') {
      // Gentle surface orbit around stabilized vessel in what-if survival scenarios
      const ang = realTime * 0.08 + 0.6;
      cam.set(sx + Math.cos(ang) * 145, 24, sz + Math.sin(ang) * 125);
      look.set(sx, sy + 6, sz);
    } else if (pid === 'bow_grounds') {
      cam.set(sx + 18, 16, sz + 178);
      look.set(sx + 5, sy * 0.55 - 4, sz);
    } else if (pid === 'final_plunge') {
      const sinkT = simState.sinkTime ?? 1100;
      const startT = Math.max(540, sinkT - 120);
      const f = THREE.MathUtils.clamp((t - startT) / Math.max(1, sinkT - startT), 0, 1);
      cam.set(sx - 85 + f * 45, THREE.MathUtils.lerp(18, -28, f), sz + 95 - f * 20);
      look.set(sx - 15, sy + 4, sz);
    } else if (pid === 'descent') {
      const sinkT = simState.sinkTime ?? 1100;
      const settleT = simState.settleTime ?? sinkT + 75;
      const f = THREE.MathUtils.clamp((t - sinkT) / Math.max(1, settleT - sinkT), 0, 1);
      cam.set(sx + 90 - f * 20, THREE.MathUtils.lerp(-24, -74, f), sz + 92 - f * 12);
      look.set(sx + 5, sy + 2, sz + 8);
    } else {
      // Slow sweeping orbit around the settled seafloor wreck
      const ang = realTime * 0.08 + 0.5;
      cam.set(
        sx + Math.cos(ang) * 165,
        -58 + Math.sin(realTime * 0.14) * 5,
        sz + Math.sin(ang) * 128 + 14
      );
      look.set(sx + 8, -83, sz + 6);
    }

    const floorY = getSeabedHeight(cam.x, cam.z) + 2.0;
    if (cam.y < floorY) cam.y = floorY;
    return { cam, look };
  }

  let realClock = 0;

  function update(simState, dt) {
    realClock += dt;
    const safeDt = Math.min(dt, 0.05);

    if (flyState) {
      flyState.elapsed += safeDt;
      const p = THREE.MathUtils.clamp(flyState.elapsed / flyState.duration, 0, 1);
      const ease = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;

      camera.position.lerpVectors(flyState.startPos, flyState.endPos, ease);
      const curLook = new THREE.Vector3().lerpVectors(flyState.startLook, flyState.endLook, ease);
      camera.lookAt(curLook);
      orbitTarget.copy(curLook);

      if (mode === 'rov') {
        rovPos.copy(camera.position);
        const euler = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
        rovYaw = euler.y;
        rovPitch = euler.x;
      }

      if (p >= 1) {
        flyState = null;
        if (mode === 'orbit') {
          const offset = new THREE.Vector3().subVectors(camera.position, orbitTarget);
          spherical.setFromVector3(offset);
          desiredSpherical.copy(spherical);
        }
      }
    } else if (mode === 'cinematic') {
      const { cam, look } = getCinematicPose(simState, realClock);
      const alpha = 1 - Math.exp(-3.2 * safeDt);
      camera.position.lerp(cam, alpha);
      orbitTarget.lerp(look, alpha);
      camera.lookAt(orbitTarget);
    } else if (mode === 'orbit') {
      const flatForward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
      flatForward.y = 0;
      if (flatForward.lengthSq() < 1e-4) {
        flatForward.set(-Math.sin(spherical.theta), 0, -Math.cos(spherical.theta));
      } else {
        flatForward.normalize();
      }
      const flatRight = new THREE.Vector3()
        .crossVectors(flatForward, THREE.Object3D.DEFAULT_UP)
        .normalize();

      const boost = keysDown.has('ShiftLeft') || keysDown.has('ShiftRight') ? 2.4 : 1.0;
      const slewVel = Math.max(18, spherical.radius * 0.55) * boost * safeDt;

      if (keysDown.has('KeyW') || keysDown.has('ArrowUp'))
        desiredOrbitTarget.addScaledVector(flatForward, slewVel);
      if (keysDown.has('KeyS') || keysDown.has('ArrowDown'))
        desiredOrbitTarget.addScaledVector(flatForward, -slewVel);
      if (keysDown.has('KeyD') || keysDown.has('ArrowRight'))
        desiredOrbitTarget.addScaledVector(flatRight, slewVel);
      if (keysDown.has('KeyA') || keysDown.has('ArrowLeft'))
        desiredOrbitTarget.addScaledVector(flatRight, -slewVel);
      if (keysDown.has('KeyE')) desiredOrbitTarget.y += slewVel * 0.65;
      if (keysDown.has('KeyQ') || keysDown.has('KeyC')) desiredOrbitTarget.y -= slewVel * 0.65;

      desiredOrbitTarget.x = THREE.MathUtils.clamp(desiredOrbitTarget.x, -1400, 1400);
      desiredOrbitTarget.z = THREE.MathUtils.clamp(desiredOrbitTarget.z, -950, 950);
      const minTargetY = getSeabedHeight(desiredOrbitTarget.x, desiredOrbitTarget.z) + 0.5;
      desiredOrbitTarget.y = THREE.MathUtils.clamp(desiredOrbitTarget.y, minTargetY, 180);

      const damp = 1 - Math.exp(-8.5 * safeDt);
      orbitTarget.lerp(desiredOrbitTarget, damp);
      spherical.radius = THREE.MathUtils.lerp(spherical.radius, desiredSpherical.radius, damp);
      spherical.phi = THREE.MathUtils.lerp(spherical.phi, desiredSpherical.phi, damp);
      spherical.theta = THREE.MathUtils.lerp(spherical.theta, desiredSpherical.theta, damp);

      const offset = new THREE.Vector3().setFromSpherical(spherical);
      camera.position.copy(orbitTarget).add(offset);

      const minY = getSeabedHeight(camera.position.x, camera.position.z) + 1.6;
      if (camera.position.y < minY) camera.position.y = minY;
      camera.lookAt(orbitTarget);
    } else if (mode === 'rov') {
      const euler = new THREE.Euler(rovPitch, rovYaw, 0, 'YXZ');
      camera.quaternion.setFromEuler(euler);

      const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);

      const boost = keysDown.has('ShiftLeft') || keysDown.has('ShiftRight') ? 2.4 : 1.0;
      const moveVel = rovSpeed * boost * safeDt;

      if (keysDown.has('KeyW') || keysDown.has('ArrowUp')) rovPos.addScaledVector(forward, moveVel);
      if (keysDown.has('KeyS') || keysDown.has('ArrowDown')) rovPos.addScaledVector(forward, -moveVel);
      if (keysDown.has('KeyD') || keysDown.has('ArrowRight')) rovPos.addScaledVector(right, moveVel);
      if (keysDown.has('KeyA') || keysDown.has('ArrowLeft')) rovPos.addScaledVector(right, -moveVel);
      if (keysDown.has('KeyE') || keysDown.has('Space')) rovPos.y += moveVel * 0.75;
      if (keysDown.has('KeyQ') || keysDown.has('KeyC')) rovPos.y -= moveVel * 0.75;

      // Clamp within ocean bounds & safely above seabed
      rovPos.x = THREE.MathUtils.clamp(rovPos.x, -1400, 1400);
      rovPos.z = THREE.MathUtils.clamp(rovPos.z, -950, 950);
      rovPos.y = Math.min(rovPos.y, 180);
      const minY = getSeabedHeight(rovPos.x, rovPos.z) + 1.4;
      if (rovPos.y < minY) rovPos.y = minY;

      camera.position.copy(rovPos);
    }

    updateSpotlightsVisibility();
  }

  return {
    update,
    setMode,
    getMode: () => mode,
    flyTo,
    setOrbitTargetImmediate,
    setSpotlights,
    getSpotlightsEnabled: () => spotlightsEnabled,
    getRovSpeed: () => rovSpeed,
    onModeChange: (cb) => {
      onModeChangeCb = cb;
    },
  };
}
