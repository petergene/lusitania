// Pure hull & seabed mathematical geometry shared by 3D rendering and 6-DOF physics

export const SEABED_BASE_Y = -93.0;

export function clamp(val, min, max) {
  return val < min ? min : val > max ? max : val;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(x, min, max) {
  if (x <= min) return 0;
  if (x >= max) return 1;
  const t = (x - min) / (max - min);
  return t * t * (3 - 2 * t);
}

export function hullHalfBeam(x) {
  const u = x / 120; // -1..+1
  if (u >= 0) {
    if (u < 0.22) return 13.35;
    const t = (u - 0.22) / 0.78;
    return 13.35 * Math.pow(1 - Math.pow(t, 1.55), 0.78);
  } else {
    const au = -u;
    if (au < 0.2) return 13.35;
    const t = (au - 0.2) / 0.8;
    return 13.35 * Math.pow(1 - Math.pow(t, 1.7), 0.72);
  }
}

export function hullDeckHeight(x) {
  const u = x / 120;
  const sheer = u >= 0 ? 3.5 * Math.pow(u, 2.1) : 2.0 * Math.pow(-u, 2.0);
  const forecastle = x > 76 ? smoothstep(x, 76, 80) * 2.2 : 0;
  const poop = x < -88 ? smoothstep(-x, 88, 92) * 1.4 : 0;
  return 8.2 + sheer + forecastle + poop;
}

export function hullKeelY(x) {
  const u = x / 120;
  if (u > 0.88) {
    const t = (u - 0.88) / 0.12;
    return -10.2 + t * 5.2;
  }
  if (u < -0.78) {
    const t = (-u - 0.78) / 0.22;
    return -10.2 + Math.pow(t, 1.45) * 11.4;
  }
  return -10.2;
}

export function hullSectionCoords(x, vFrac, sideSign) {
  const halfB = hullHalfBeam(x);
  const keelY = hullKeelY(x);
  const deckY = hullDeckHeight(x);
  const y = lerp(keelY, deckY, vFrac);

  const u = x / 120;
  let fullness = 0.28;
  if (u > 0.55) fullness = lerp(0.28, 0.75, (u - 0.55) / 0.45);
  if (u < -0.55) fullness = lerp(0.28, 0.85, (-u - 0.55) / 0.45);

  let zMag = halfB * Math.pow(Math.sin(vFrac * Math.PI * 0.5), fullness);
  if (u > 0.55 && vFrac > 0.65) {
    zMag *= 1 + 0.14 * ((vFrac - 0.65) / 0.35) * ((u - 0.55) / 0.45);
  }
  if (Math.abs(u) < 0.4 && vFrac > 0.85) {
    zMag *= 1 - 0.025 * ((vFrac - 0.85) / 0.15);
  }

  if (x > 119.2) zMag = Math.min(zMag, 0.15);
  if (x < -119.2) zMag = Math.min(zMag, 1.1 * Math.max(0.1, vFrac));

  return { x, y, z: sideSign * zMag };
}

export function getSeabedHeight(x, z) {
  let h = SEABED_BASE_Y;
  h += Math.sin(x * 0.025 + z * 0.015) * 0.55;
  h += Math.cos(x * 0.06 - z * 0.05) * 0.22;

  const cx = (x - 318) / 135;
  const cz = (z - 4) / 26;
  const distSq = cx * cx + cz * cz;
  if (distSq < 1.8) {
    const trench = Math.exp(-distSq * 1.9);
    h -= trench * 1.15;
    if (z > 14 && z < 48) {
      const berm = Math.exp(-Math.pow((z - 28) / 10, 2)) * Math.exp(-cx * cx * 1.5);
      h += berm * 0.75;
    }
  }

  const farDist = Math.hypot(x - 315, z);
  if (farDist > 160) {
    const factor = smoothstep(farDist, 160, 420);
    h += factor * (Math.sin(x * 0.012) * Math.cos(z * 0.014) * 3.8);
  }
  return h;
}
