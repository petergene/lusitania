import * as THREE from 'three';

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return { canvas, ctx: canvas.getContext('2d') };
}

function finalizeTexture(canvas, { repeatX = 1, repeatY = 1, srgb = true } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// Deterministic pseudo-random helper so fresh and decayed variants match plating layout
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createHullTexture(decayed = false) {
  const w = 1024;
  const h = 512;
  const { canvas, ctx } = makeCanvas(w, h);
  const rand = mulberry32(1915);

  // Base hull black or corroded dark iron-brown
  ctx.fillStyle = decayed ? '#25211e' : '#12161c';
  ctx.fillRect(0, 0, w, h);

  // Subtle steel plate strakes
  const rows = 8;
  const cols = 16;
  const rowH = h / rows;
  const colW = w / cols;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const shade = (rand() - 0.5) * 12;
      if (decayed) {
        ctx.fillStyle = `rgb(${40 + shade}, ${34 + shade * 0.7}, ${30 + shade * 0.5})`;
      } else {
        ctx.fillStyle = `rgb(${18 + shade * 0.5}, ${22 + shade * 0.5}, ${28 + shade * 0.5})`;
      }
      ctx.fillRect(c * colW, r * rowH, colW - 1, rowH - 1);

      // Plate seam highlight
      ctx.strokeStyle = decayed ? 'rgba(90,50,28,0.45)' : 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      ctx.strokeRect(c * colW + 0.5, r * rowH + 0.5, colW - 1, rowH - 1);

      // Rivet dots along horizontal strakes
      ctx.fillStyle = decayed ? 'rgba(130,72,34,0.35)' : 'rgba(200,215,235,0.08)';
      for (let rx = 4; rx < colW; rx += 10) {
        ctx.fillRect(c * colW + rx, r * rowH + 2, 1.5, 1.5);
      }
    }
  }

  // Sheer gold/buff cove stripe near top of black hull
  ctx.fillStyle = decayed ? 'rgba(135,105,65,0.35)' : '#c7a45a';
  ctx.fillRect(0, 14, w, 4);

  // Rows of portholes
  const portRows = [h * 0.24, h * 0.44, h * 0.64];
  for (let pr = 0; pr < portRows.length; pr++) {
    const py = portRows[pr];
    const spacing = 26;
    for (let px = 14; px < w - 10; px += spacing) {
      if (rand() < 0.08) continue;
      // Brass rim
      ctx.beginPath();
      ctx.arc(px, py, 4.2, 0, Math.PI * 2);
      ctx.fillStyle = decayed ? '#4b3b2c' : '#5f523a';
      ctx.fill();

      // Porthole interior
      ctx.beginPath();
      ctx.arc(px, py, 2.9, 0, Math.PI * 2);
      if (decayed) {
        ctx.fillStyle = '#070b0f';
      } else {
        const lit = rand() < 0.52;
        ctx.fillStyle = lit ? '#ffdca0' : '#0b141e';
      }
      ctx.fill();
    }
  }

  // Salt streaks (1915) or heavy rusticles / algae / corrosion (decayed)
  if (decayed) {
    for (let i = 0; i < 160; i++) {
      const x = rand() * w;
      const y = rand() * h * 0.85;
      const len = 30 + rand() * 140;
      const width = 2 + rand() * 9;
      const grad = ctx.createLinearGradient(x, y, x, y + len);
      grad.addColorStop(0, 'rgba(148, 66, 26, 0.72)');
      grad.addColorStop(0.5, 'rgba(104, 48, 22, 0.42)');
      grad.addColorStop(1, 'rgba(46, 56, 36, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, width, len);
    }
    // Greenish seabed silt near lower edge
    const siltGrad = ctx.createLinearGradient(0, h * 0.68, 0, h);
    siltGrad.addColorStop(0, 'rgba(65,75,58,0)');
    siltGrad.addColorStop(1, 'rgba(72,78,62,0.58)');
    ctx.fillStyle = siltGrad;
    ctx.fillRect(0, h * 0.68, w, h * 0.32);
  } else {
    for (let i = 0; i < 45; i++) {
      const x = rand() * w;
      const y = h * 0.2 + rand() * h * 0.5;
      const len = 25 + rand() * 70;
      const grad = ctx.createLinearGradient(x, y, x, y + len);
      grad.addColorStop(0, 'rgba(210, 220, 230, 0.09)');
      grad.addColorStop(1, 'rgba(210, 220, 230, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, 2 + rand() * 4, len);
    }
  }

  return finalizeTexture(canvas, { repeatX: 3, repeatY: 1, srgb: true });
}

export function createLowerHullTexture(decayed = false) {
  const w = 512;
  const h = 256;
  const { canvas, ctx } = makeCanvas(w, h);
  const rand = mulberry32(1916);

  ctx.fillStyle = decayed ? '#3e2720' : '#6e1f1c';
  ctx.fillRect(0, 0, w, h);

  // Subtle plating grid
  const rows = 5;
  const cols = 10;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const d = (rand() - 0.5) * 14;
      if (decayed) {
        ctx.fillStyle = `rgb(${64 + d}, ${40 + d * 0.7}, ${32 + d * 0.6})`;
      } else {
        ctx.fillStyle = `rgb(${112 + d}, ${32 + d * 0.4}, ${28 + d * 0.4})`;
      }
      ctx.fillRect((c * w) / cols, (r * h) / rows, w / cols - 1, h / rows - 1);
    }
  }

  // White boot-topping waterline stripe at top edge
  ctx.fillStyle = decayed ? 'rgba(130, 126, 110, 0.45)' : '#d6d2c8';
  ctx.fillRect(0, 0, w, 10);

  if (decayed) {
    // Barnacles & rust blotches
    for (let i = 0; i < 350; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const rad = 1.5 + rand() * 6;
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fillStyle =
        rand() < 0.5
          ? `rgba(135, 68, 30, ${0.22 + rand() * 0.35})`
          : `rgba(88, 92, 74, ${0.2 + rand() * 0.35})`;
      ctx.fill();
    }
  }

  return finalizeTexture(canvas, { repeatX: 3, repeatY: 1, srgb: true });
}

export function createFunnelTexture(decayed = false) {
  const w = 512;
  const h = 512;
  const { canvas, ctx } = makeCanvas(w, h);
  const rand = mulberry32(1917);

  // Cunard vermilion / orange-red body
  ctx.fillStyle = decayed ? '#6a3524' : '#c84221';
  ctx.fillRect(0, 0, w, h);

  // Top matte black cap (approx top 22% of funnel height)
  ctx.fillStyle = decayed ? '#1a1a1c' : '#141619';
  ctx.fillRect(0, 0, w, h * 0.22);

  // Two signature thin black Cunard bands below the cap
  ctx.fillStyle = decayed ? '#1d1c1d' : '#141619';
  ctx.fillRect(0, h * 0.275, w, h * 0.032);
  ctx.fillRect(0, h * 0.34, w, h * 0.032);

  // Vertical rivet strips
  for (let x = 0; x < w; x += 64) {
    ctx.fillStyle = decayed ? 'rgba(30,20,16,0.35)' : 'rgba(0,0,0,0.12)';
    ctx.fillRect(x, 0, 2, h);
  }

  // Soot & weathering
  const sootGrad = ctx.createLinearGradient(0, 0, 0, h * 0.35);
  sootGrad.addColorStop(0, 'rgba(10,10,12,0.45)');
  sootGrad.addColorStop(1, 'rgba(10,10,12,0)');
  ctx.fillStyle = sootGrad;
  ctx.fillRect(0, 0, w, h * 0.35);

  if (decayed) {
    for (let i = 0; i < 180; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const rw = 4 + rand() * 18;
      const rh = 10 + rand() * 60;
      ctx.fillStyle =
        rand() < 0.6 ? 'rgba(92, 46, 22, 0.55)' : 'rgba(54, 62, 48, 0.45)';
      ctx.fillRect(x, y, rw, rh);
    }
  }

  return finalizeTexture(canvas, { repeatX: 1, repeatY: 1, srgb: true });
}

export function createDeckTexture(decayed = false) {
  const w = 512;
  const h = 512;
  const { canvas, ctx } = makeCanvas(w, h);
  const rand = mulberry32(1918);

  ctx.fillStyle = decayed ? '#4a473f' : '#9c7853';
  ctx.fillRect(0, 0, w, h);

  // Longitudinal teak planking
  const plankH = 8;
  for (let y = 0; y < h; y += plankH) {
    const tone = (rand() - 0.5) * 18;
    if (decayed) {
      ctx.fillStyle = `rgb(${74 + tone}, ${71 + tone}, ${62 + tone * 0.8})`;
    } else {
      ctx.fillStyle = `rgb(${156 + tone}, ${120 + tone * 0.8}, ${82 + tone * 0.6})`;
    }
    ctx.fillRect(0, y, w, plankH - 1);

    // Caulking line
    ctx.fillStyle = decayed ? 'rgba(20,20,18,0.45)' : 'rgba(42,30,20,0.45)';
    ctx.fillRect(0, y + plankH - 1, w, 1);

    // Butt joints
    for (let j = 0; j < 4; j++) {
      const jx = rand() * w;
      ctx.fillRect(jx, y, 1.5, plankH);
    }
  }

  if (decayed) {
    for (let i = 0; i < 90; i++) {
      const x = rand() * w;
      const y = rand() * h;
      ctx.fillStyle = `rgba(60, 66, 52, ${0.15 + rand() * 0.25})`;
      ctx.beginPath();
      ctx.arc(x, y, 6 + rand() * 24, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = finalizeTexture(canvas, { repeatX: 12, repeatY: 4, srgb: true });
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function createSuperstructureTexture(decayed = false) {
  const w = 1024;
  const h = 512;
  const { canvas, ctx } = makeCanvas(w, h);
  const rand = mulberry32(1919);

  // Cream-white Edwardian steel paneling
  ctx.fillStyle = decayed ? '#7a776d' : '#f1eee6';
  ctx.fillRect(0, 0, w, h);

  // Subtle vertical steel plate seams
  for (let x = 0; x < w; x += 64) {
    ctx.fillStyle = decayed ? 'rgba(42,36,28,0.35)' : 'rgba(55,65,78,0.1)';
    ctx.fillRect(x, 0, 1.5, h);
  }

  // Horizontal deck cornice & plating bands
  ctx.fillStyle = decayed ? 'rgba(35,30,24,0.45)' : 'rgba(65,74,84,0.22)';
  ctx.fillRect(0, 0, w, 6);
  ctx.fillRect(0, h * 0.48, w, 6);
  ctx.fillRect(0, h - 6, w, 6);

  // Teak-framed First-Class promenade windows with white mullions + paneled cabin doors
  for (const rowY of [h * 0.12, h * 0.58]) {
    const winH = h * 0.27;
    let idx = 0;
    for (let x = 18; x < w - 24; x += 42, idx++) {
      if (idx % 9 === 4) {
        // Paneled teak cabin door
        ctx.fillStyle = decayed ? '#3b2e24' : '#5e3c24';
        ctx.fillRect(x, rowY - 4, 24, winH + 14);
        ctx.strokeStyle = decayed ? '#251e18' : '#2e1c10';
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 3, rowY, 18, winH * 0.45);
        ctx.strokeRect(x + 3, rowY + winH * 0.52, 18, winH * 0.42);
        // Brass porthole in upper door
        ctx.beginPath();
        ctx.arc(x + 12, rowY + 14, 4, 0, Math.PI * 2);
        ctx.fillStyle = decayed ? '#0d1318' : '#d6b67c';
        ctx.fill();
      } else {
        // Tall recessed window pair with brass/teak frame & white center mullion
        const winW = 28;
        ctx.fillStyle = decayed ? '#35322b' : '#7b6245';
        ctx.fillRect(x - 2, rowY - 2, winW + 4, winH + 4);
        ctx.fillStyle = decayed ? '#080e13' : rand() < 0.4 ? '#edd29c' : '#162230';
        ctx.fillRect(x, rowY, winW, winH);
        // White center mullion & transom bar
        ctx.fillStyle = decayed ? '#68655c' : '#e8e4da';
        ctx.fillRect(x + winW * 0.5 - 1.2, rowY, 2.4, winH);
        ctx.fillRect(x, rowY + winH * 0.3, winW, 2);
      }
    }
  }

  if (decayed) {
    for (let i = 0; i < 180; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const len = 24 + rand() * 110;
      const grad = ctx.createLinearGradient(x, y, x, y + len);
      grad.addColorStop(0, 'rgba(130, 62, 26, 0.58)');
      grad.addColorStop(1, 'rgba(58, 66, 52, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, 3 + rand() * 8, len);
    }
  }

  return finalizeTexture(canvas, { repeatX: 7, repeatY: 1, srgb: true });
}

export function createNameboardTexture(decayed = false) {
  const w = 512;
  const h = 96;
  const { canvas, ctx } = makeCanvas(w, h);

  ctx.fillStyle = decayed ? '#25211e' : '#12161c';
  ctx.fillRect(0, 0, w, h);

  ctx.font = 'bold 54px Georgia, "Times New Roman", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = decayed ? '#827154' : '#e2c172';
  ctx.fillText('L U S I T A N I A', w * 0.5, h * 0.52);

  if (decayed) {
    ctx.fillStyle = 'rgba(110, 56, 26, 0.42)';
    ctx.fillRect(0, 0, w, h);
  }

  return finalizeTexture(canvas, { repeatX: 1, repeatY: 1, srgb: true });
}

export function createSeabedTexture() {
  const w = 512;
  const h = 512;
  const { canvas, ctx } = makeCanvas(w, h);
  const { canvas: bumpCanvas, ctx: bumpCtx } = makeCanvas(w, h);
  const rand = mulberry32(1920);

  ctx.fillStyle = '#3c433a';
  ctx.fillRect(0, 0, w, h);

  bumpCtx.fillStyle = '#808080';
  bumpCtx.fillRect(0, 0, w, h);

  // Current ripples across sandy floor
  for (let y = 0; y < h; y += 2) {
    const wave = Math.sin((y / h) * Math.PI * 18) * 14;
    const c = Math.round(62 + wave * 0.45);
    ctx.fillStyle = `rgb(${c}, ${c + 6}, ${c - 3})`;
    ctx.fillRect(0, y, w, 2);

    const bc = Math.round(128 + wave * 2.4);
    bumpCtx.fillStyle = `rgb(${bc},${bc},${bc})`;
    bumpCtx.fillRect(0, y, w, 2);
  }

  // Gravel, pebbles, and silt patches
  for (let i = 0; i < 2400; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = 0.8 + rand() * 3.2;
    const bright = rand() > 0.5;
    ctx.fillStyle = bright ? 'rgba(115, 118, 98, 0.28)' : 'rgba(28, 32, 26, 0.3)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    bumpCtx.fillStyle = bright ? 'rgba(210,210,210,0.35)' : 'rgba(60,60,60,0.35)';
    bumpCtx.beginPath();
    bumpCtx.arc(x, y, r, 0, Math.PI * 2);
    bumpCtx.fill();
  }

  const map = finalizeTexture(canvas, { repeatX: 28, repeatY: 28, srgb: true });
  map.wrapT = THREE.RepeatWrapping;

  const bumpMap = finalizeTexture(bumpCanvas, { repeatX: 28, repeatY: 28, srgb: false });
  bumpMap.wrapT = THREE.RepeatWrapping;

  return { map, bumpMap };
}

export function createSoftParticleTexture() {
  const size = 128;
  const { canvas, ctx } = makeCanvas(size, size);
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 2, half, half, half);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.65)');
  grad.addColorStop(0.7, 'rgba(255,255,255,0.2)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
