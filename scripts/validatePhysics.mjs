import { runPhysicsSimulation, samplePhysicsState, IMPACT_TIME } from '../src/physics.js';

function assert(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exitCode = 1;
  } else {
    console.log(`PASS: ${msg}`);
  }
}

console.log('=== RMS Lusitania 6-DOF Physics Calibration & Validation ===\n');

const tStart = performance.now();
const hist = runPhysicsSimulation({
  secondaryExplosion: 'historical',
  openPortholes: true,
  crossFlooding: false,
});
const elapsedMs = performance.now() - tStart;

const s0 = samplePhysicsState(hist, 0);
const s35 = samplePhysicsState(hist, IMPACT_TIME);
const s180 = samplePhysicsState(hist, IMPACT_TIME + 150); // T+2m30s
const s515 = samplePhysicsState(hist, IMPACT_TIME + 480); // T+8m00s
const sEnd = samplePhysicsState(hist, 1235);

console.log(`Solver runtime (2 passes): ${elapsedMs.toFixed(1)} ms`);
console.log(`Intact (t=0): Y=${s0.shipY.toFixed(2)}m, Roll=${s0.rollDeg.toFixed(2)}°, Speed=${(s0.speed * 1.94384).toFixed(2)}kt`);
console.log(`Strike (t=35): X=${s35.shipX.toFixed(1)}m, Speed=${(s35.speed * 1.94384).toFixed(2)}kt, Roll=${s35.rollDeg.toFixed(2)}°`);
console.log(`T+2m30s: Roll=${s180.rollDeg.toFixed(2)}°, Pitch=${s180.pitchDeg.toFixed(2)}°, Flood=${s180.floodTonnes.toFixed(0)}t, Rate=${s180.floodRateTpm.toFixed(0)}t/min`);
console.log(`T+8m00s: Roll=${s515.rollDeg.toFixed(2)}°, Pitch=${s515.pitchDeg.toFixed(2)}°, Flood=${s515.floodTonnes.toFixed(0)}t, Rate=${s515.floodRateTpm.toFixed(0)}t/min`);
console.log(`Bow Ground Time: ${hist.bowGroundTime ? `T+${((hist.bowGroundTime - IMPACT_TIME) / 60).toFixed(2)}m` : 'none'}`);
if (hist.bowGroundTime) {
  const sBow = samplePhysicsState(hist, hist.bowGroundTime + 15);
  console.log(`At Bow Ground (+15s): BowY=${sBow.bowWorldY.toFixed(1)}m, SternY=${sBow.sternWorldY.toFixed(1)}m, Roll=${sBow.rollDeg.toFixed(1)}°, Pitch=${sBow.pitchDeg.toFixed(1)}°, Rate=${sBow.floodRateTpm.toFixed(0)}t/min`);
}
console.log(`Sink Time: ${hist.sinkTime ? `T+${(hist.elapsedToSinkSec / 60).toFixed(2)}m (${hist.elapsedToSinkSec.toFixed(1)}s)` : 'STAYS AFLOAT'}`);
console.log(`Settle Time: ${hist.settleTime ? `T+${((hist.settleTime - IMPACT_TIME) / 60).toFixed(2)}m` : 'none'}`);
console.log(`Final (t=1235): X=${sEnd.shipX.toFixed(1)}m, Y=${sEnd.shipY.toFixed(1)}m, Roll=${sEnd.rollDeg.toFixed(1)}°, Pitch=${sEnd.pitchDeg.toFixed(1)}°, Speed=${sEnd.speed.toFixed(3)}m/s, BowY=${sEnd.bowWorldY.toFixed(1)}m, SternY=${sEnd.sternWorldY.toFixed(1)}m, Rate=${sEnd.floodRateTpm.toFixed(1)}t/min\n`);

assert(Math.abs(s0.shipY) < 0.6, `Intact waterline near 0m (got ${s0.shipY.toFixed(2)}m)`);
assert(Math.abs(s0.rollDeg) < 0.8, `Intact list < 0.8° (got ${s0.rollDeg.toFixed(2)}°)`);
assert(Math.abs(s35.speed * 1.94384 - 18.0) < 0.5, `Strike speed at t=35s ~ 18.0 kt (got ${(s35.speed * 1.94384).toFixed(2)} kt)`);
assert(s180.rollDeg >= 9 && s180.rollDeg <= 22, `Early list (T+2.5m) 9°–22° (got ${s180.rollDeg.toFixed(2)}°)`);
assert(s515.rollDeg >= 18 && s515.rollDeg <= 34, `Mid list (T+8m) 18°–34° (got ${s515.rollDeg.toFixed(2)}°)`);
assert(s515.pitchDeg <= -3.5, `Bow-first trim at T+8m (Pitch <= -3.5°, got ${s515.pitchDeg.toFixed(2)}°)`);
assert(hist.bowGroundTime !== null && (hist.bowGroundTime - IMPACT_TIME) <= 860, `Bow grounds on 93m seabed by T+14.3m (got ${hist.bowGroundTime ? 'T+' + ((hist.bowGroundTime - IMPACT_TIME) / 60).toFixed(2) + 'm' : 'none'})`);
if (hist.bowGroundTime !== null) {
  const sBG0 = samplePhysicsState(hist, hist.bowGroundTime);
  const sBow = samplePhysicsState(hist, hist.bowGroundTime + 15);
  const sBowSettled = samplePhysicsState(hist, hist.bowGroundTime + 35);
  assert(sBow.bowWorldY <= -90.0 && sBow.sternWorldY >= 10.0 && sBow.pitchDeg <= -18.0, `Bow grounded (${sBow.bowWorldY.toFixed(1)}m) while stern raised (${sBow.sternWorldY.toFixed(1)}m) & Pitch <= -18° (${sBow.pitchDeg.toFixed(1)}°)`);

  const lateralSlideZ = Math.abs(sEnd.shipZ - sBG0.shipZ);
  const xzTravel = Math.hypot(sEnd.shipX - sBG0.shipX, sEnd.shipZ - sBG0.shipZ);
  console.log(`Seabed Friction Check: BowGround Z=${sBG0.shipZ.toFixed(2)}m -> End Z=${sEnd.shipZ.toFixed(2)}m (slideZ=${lateralSlideZ.toFixed(2)}m, XZtravel=${xzTravel.toFixed(2)}m, spd+35s=${sBowSettled.speed.toFixed(3)}m/s)`);
  assert(lateralSlideZ < 8.0, `Seabed lateral Z slide < 8.0 m (got ${lateralSlideZ.toFixed(2)} m)`);
  assert(xzTravel < 20.0, `Seabed total XZ travel after bow ground < 20.0 m (got ${xzTravel.toFixed(2)} m)`);
  assert(sBowSettled.speed < 0.15, `Grounded horizontal speed (BG+35s) < 0.15 m/s (got ${sBowSettled.speed.toFixed(3)} m/s)`);
}
assert(hist.sank && hist.elapsedToSinkSec >= 1032 && hist.elapsedToSinkSec <= 1128, `Sinks in 17.2–18.8 min (got ${hist.elapsedToSinkSec ? (hist.elapsedToSinkSec / 60).toFixed(2) : 'N/A'} min)`);
assert(sEnd.speed < 0.25 && sEnd.rollDeg >= 55 && sEnd.rollDeg <= 80, `Settles stable on starboard side 55°–80° (got ${sEnd.rollDeg.toFixed(1)}°, speed ${sEnd.speed.toFixed(3)} m/s)`);
assert(s0.floodRateTpm === 0 && s180.floodRateTpm > 100 && s515.floodRateTpm > 100 && sEnd.floodRateTpm < 5, `Flood rate sanity (t=0:${s0.floodRateTpm.toFixed(0)}, T+2.5m:${s180.floodRateTpm.toFixed(0)}, T+8m:${s515.floodRateTpm.toFixed(0)}, end:${sEnd.floodRateTpm.toFixed(1)} t/min)`);

console.log('\n--- What-If Scenarios ---');
for (const [label, opts] of [
  ['Cross-Flooding ON', { secondaryExplosion: 'historical', openPortholes: true, crossFlooding: true }],
  ['Portholes CLOSED', { secondaryExplosion: 'historical', openPortholes: false, crossFlooding: false }],
  ['No Secondary Explosion', { secondaryExplosion: 'none', openPortholes: true, crossFlooding: false }],
]) {
  const run = runPhysicsSimulation(opts);
  const f = samplePhysicsState(run, 1235);
  console.log(`${label}: sank=${run.sank}, sinkTime=${run.elapsedToSinkSec ? (run.elapsedToSinkSec / 60).toFixed(2) + 'm' : 'Afloat'}, finalRoll=${f.rollDeg.toFixed(1)}°, flood=${f.floodTonnes.toFixed(0)}t`);
  assert(run.sank === false, `What-If "${label}" stays afloat`);
  if (opts.crossFlooding) {
    assert(f.rollDeg < 15.0, `What-If "${label}" stays upright (Roll < 15°, got ${f.rollDeg.toFixed(1)}°)`);
  }
}
