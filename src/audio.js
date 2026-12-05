// Procedural Web Audio engine (zero external audio files required)
export function createAudioEngine() {
  let ctx = null;
  let masterGain = null;
  let noiseFilter = null;
  let noiseGain = null;
  let enabled = false;

  let prevT = -1;
  let firedImpact = false;
  let firedSecondary = false;
  let firedGroan = false;

  function ensureContext() {
    if (ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    ctx = new AudioCtx();
    masterGain = ctx.createGain();
    masterGain.gain.value = 0;
    masterGain.connect(ctx.destination);

    // Filtered pink-ish noise buffer for surface waves / underwater rumble
    const len = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.08) * 0.25;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'lowpass';
    noiseFilter.frequency.value = 650;

    noiseGain = ctx.createGain();
    noiseGain.gain.value = 0.25;

    src.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(masterGain);
    src.start();
  }

  function setEnabled(on) {
    enabled = Boolean(on);
    if (enabled) {
      ensureContext();
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
    }
    if (ctx && masterGain) {
      masterGain.gain.setTargetAtTime(enabled ? 0.55 : 0, ctx.currentTime, 0.12);
    }
  }

  function playExplosion(heavy = false) {
    if (!enabled || !ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(heavy ? 75 : 105, now);
    osc.frequency.exponentialRampToValueAtTime(22, now + (heavy ? 1.8 : 1.2));

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(heavy ? 0.75 : 0.5, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 2.2 : 1.5));

    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(now);
    osc.stop(now + 2.3);
  }

  function playHullGroan() {
    if (!enabled || !ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(58, now);
    osc.frequency.linearRampToValueAtTime(42, now + 2.6);

    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 180;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.6);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 2.8);

    osc.connect(filt);
    filt.connect(gain);
    gain.connect(masterGain);
    osc.start(now);
    osc.stop(now + 2.9);
  }

  function playSonarPing() {
    if (!enabled || !ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1180, now);
    osc.frequency.exponentialRampToValueAtTime(1140, now + 0.8);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.28, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 1.6);

    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(now);
    osc.stop(now + 1.7);
  }

  function update(simTime, cameraY, isPlaying) {
    if (!enabled || !ctx) {
      prevT = simTime;
      return;
    }

    // Crossfade ambient noise from surface waves to deep muffled rumble
    const underwater = cameraY < 0;
    const targetFreq = underwater
      ? THREE_CLAMP_FREQ(cameraY)
      : 680;
    const targetVol = underwater ? 0.16 : 0.24;
    noiseFilter.frequency.setTargetAtTime(targetFreq, ctx.currentTime, 0.2);
    noiseGain.gain.setTargetAtTime(targetVol, ctx.currentTime, 0.2);

    if (prevT >= 0 && Math.abs(simTime - prevT) > 4.0) {
      firedImpact = simTime > 37.0;
      firedSecondary = simTime > 41.5;
      firedGroan = simTime > 790;
    }

    if (isPlaying) {
      if (simTime >= 35.0 && simTime < 37.0 && !firedImpact) {
        firedImpact = true;
        playExplosion(false);
      }
      if (simTime >= 39.0 && simTime < 41.5 && !firedSecondary) {
        firedSecondary = true;
        playExplosion(true);
      }
      if (simTime >= 760.0 && simTime < 790.0 && !firedGroan) {
        firedGroan = true;
        playHullGroan();
      }
    }
    prevT = simTime;
  }

  return {
    setEnabled,
    isEnabled: () => enabled,
    playSonarPing,
    update,
  };
}

function THREE_CLAMP_FREQ(y) {
  const depth = Math.min(95, Math.max(0, -y));
  return 340 - (depth / 95) * 230;
}
