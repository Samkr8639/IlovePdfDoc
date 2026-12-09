import {
  createParticlePhysicsWorkerSource,
  packRenderVertexStaging,
  ParticleSimulationBuffers,
  PHYSICS_FIXED_DT,
  spawnShockwave,
  stepParticlePhysicsSubstep,
  VERTEX_STRIDE_FLOATS,
} from './hero-particle-physics';

function makeState(count: number, width = 520, height = 500, seed = 1): ParticleSimulationBuffers {
  let s = seed >>> 0;
  const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  const f = () => new Float32Array(count);
  const st: ParticleSimulationBuffers = {
    count, width, height,
    x: f(), y: f(), vx: f(), vy: f(), mass: f(), invMass: f(), homeX: f(), homeY: f(),
    pendingHomeX: f(), pendingHomeY: f(), homeAssigned: new Uint8Array(count).fill(1), assignDelay: f(), phase: f(),
    fromR: f(), fromG: f(), fromB: f(), toR: f(), toG: f(), toB: f(), curR: f(), curG: f(), curB: f(),
    fromSize: f(), toSize: f(), curSize: f(), fromAlpha: f(), toAlpha: f(), curAlpha: f(),
    transitionElapsed: 0, transitionActive: false, rngState: 987654321,
  };
  for (let i = 0; i < count; i++) {
    const m = 0.9 + rnd() * 0.2;
    st.mass[i] = m; st.invMass[i] = 1 / m;
    st.homeX[i] = st.x[i] = 60 + rnd() * (width - 120);
    st.homeY[i] = st.y[i] = 60 + rnd() * (height - 120);
    st.pendingHomeX[i] = st.homeX[i]; st.pendingHomeY[i] = st.homeY[i];
    st.phase[i] = rnd() * Math.PI * 2;
    st.curR[i] = st.curG[i] = st.curB[i] = 0.4;
    st.curSize[i] = 1.4; st.curAlpha[i] = 0.9;
  }
  return st;
}

const idle = { dt: PHYSICS_FIXED_DT, pointerActive: false, pointerX: -9999, pointerY: -9999, pointerVx: 0, pointerVy: 0, enableThermal: true };

function run(st: ParticleSimulationBuffers, seconds: number, extra: Record<string, unknown> = {}) {
  const steps = Math.round(seconds / PHYSICS_FIXED_DT);
  for (let i = 0; i < steps; i++) stepParticlePhysicsSubstep(st, { ...idle, ...extra } as never);
}

describe('new physics features', () => {
  it('worker source and main-thread solver agree (ambient + vortex + shock + disperse)', () => {
    const main = makeState(500);
    const wst = makeState(500);

    const posted: any[] = [];
    const self: any = { postMessage: (m: any) => posted.push(m) };
    new Function('self', createParticlePhysicsWorkerSource())(self);
    const b = (a: Float32Array | Uint8Array) => a.buffer.slice(0);
    self.onmessage({ data: { type: 'init', count: wst.count, width: wst.width, height: wst.height,
      x: b(wst.x), y: b(wst.y), vx: b(wst.vx), vy: b(wst.vy), mass: b(wst.mass), invMass: b(wst.invMass),
      homeX: b(wst.homeX), homeY: b(wst.homeY), pendingHomeX: b(wst.pendingHomeX), pendingHomeY: b(wst.pendingHomeY),
      homeAssigned: b(wst.homeAssigned), assignDelay: b(wst.assignDelay), phase: b(wst.phase),
      fromR: b(wst.fromR), fromG: b(wst.fromG), fromB: b(wst.fromB), toR: b(wst.toR), toG: b(wst.toG), toB: b(wst.toB),
      curR: b(wst.curR), curG: b(wst.curG), curB: b(wst.curB), fromSize: b(wst.fromSize), toSize: b(wst.toSize),
      curSize: b(wst.curSize), fromAlpha: b(wst.fromAlpha), toAlpha: b(wst.toAlpha), curAlpha: b(wst.curAlpha) } });
    posted.length = 0;

    spawnShockwave(main, 260, 250, 1.4);
    self.onmessage({ data: { type: 'shock', x: 260, y: 250, strength: 1.4 } });

    let lastFrame: Float32Array | null = null;
    for (let f = 0; f < 40; f++) {
      const press = f > 10 ? 0.8 : 0;
      const disperse = f > 25 ? 0.4 : 0;
      const dtSec = PHYSICS_FIXED_DT * 2; // two substeps per frame
      for (let k = 0; k < 2; k++) {
        stepParticlePhysicsSubstep(main, { ...idle, pointerActive: true, pointerX: 250, pointerY: 240, pointerVx: 120, pointerVy: -40,
          pointerPress: press, ambient: 1, disperse });
      }
      self.onmessage({ data: { type: 'step', dtSec, pointerActive: true, pointerX: 250, pointerY: 240, pointerVx: 120, pointerVy: -40,
        pointerPress: press, ambient: 1, disperse } });
      lastFrame = new Float32Array(posted[posted.length - 1].buffer);
    }

    const packed = new Float32Array(main.count * VERTEX_STRIDE_FLOATS);
    packRenderVertexStaging(main, packed);
    let maxErr = 0;
    for (let i = 0; i < packed.length; i++) maxErr = Math.max(maxErr, Math.abs(packed[i] - lastFrame![i]));
    expect(maxErr).toBeLessThan(0.05);
  });

  it('ambient flow keeps resting dots breathing by roughly 0.3–6 px, never drifting away', () => {
    const st = makeState(800);
    run(st, 8, { ambient: 1 });
    let maxD = 0; let sum = 0;
    for (let i = 0; i < st.count; i++) { const d = Math.hypot(st.x[i] - st.homeX[i], st.y[i] - st.homeY[i]); maxD = Math.max(maxD, d); sum += d; }
    expect(sum / st.count).toBeGreaterThan(0.3);
    expect(maxD).toBeLessThan(6);
  });

  it('is a no-op when the new inputs are omitted (back-compat with the old spec)', () => {
    const a = makeState(50, 400, 400, 7); const b = makeState(50, 400, 400, 7);
    run(a, 0.5, { enableThermal: false });
    run(b, 0.5, { enableThermal: false, ambient: 0, disperse: 0, pointerPress: 0 });
    for (let i = 0; i < 50; i++) expect(a.x[i]).toBeCloseTo(b.x[i], 6);
  });

  it('shock ring pushes dots outward as the front passes and dies out', () => {
    const st = makeState(3000);
    spawnShockwave(st, 260, 250, 1);
    // track a dot ~200 px away
    let probe = 0; let best = 1e9;
    for (let i = 0; i < st.count; i++) { const d = Math.abs(Math.hypot(st.x[i] - 260, st.y[i] - 250) - 200); if (d < best) { best = d; probe = i; } }
    const hx = st.homeX[probe]; const hy = st.homeY[probe];
    let peak = 0;
    for (let s = 0; s < 120; s++) {
      stepParticlePhysicsSubstep(st, { ...idle, enableThermal: false });
      peak = Math.max(peak, Math.hypot(st.x[probe] - hx, st.y[probe] - hy));
    }
    expect(peak).toBeGreaterThan(6);
    expect(peak).toBeLessThan(80);
    run(st, 4, { enableThermal: false });
    expect(Math.hypot(st.x[probe] - hx, st.y[probe] - hy)).toBeLessThan(1.5);
    expect(Array.from(st.shocks!).filter((_, k) => k % 4 === 3 && st.shocks![k] > 0).length).toBe(0);
  });

  it('press-and-hold vortex draws dots in and swirls them without blowing up, then releases back home', () => {
    const st = makeState(4000);
    const px = 260; const py = 250;
    const meanR = () => { let s = 0; let n = 0; for (let i = 0; i < st.count; i++) { const d = Math.hypot(st.x[i] - px, st.y[i] - py); if (d < 200) { s += d; n++; } } return s / n; };
    const before = meanR();
    run(st, 1.2, { pointerActive: true, pointerX: px, pointerY: py, pointerPress: 1 });
    const during = meanR();
    let angMom = 0; let maxDist = 0;
    for (let i = 0; i < st.count; i++) {
      const rx = st.x[i] - px; const ry = st.y[i] - py;
      angMom += rx * st.vy[i] - ry * st.vx[i];
      maxDist = Math.max(maxDist, Math.hypot(rx, ry));
      expect(Number.isFinite(st.x[i]) && Number.isFinite(st.vx[i])).toBe(true);
    }
    expect(during).toBeLessThan(before * 0.8);
    expect(angMom).toBeGreaterThan(0);
    expect(maxDist).toBeLessThan(420);
    run(st, 5, { enableThermal: false });
    let worst = 0; for (let i = 0; i < st.count; i++) worst = Math.max(worst, Math.hypot(st.x[i] - st.homeX[i], st.y[i] - st.homeY[i]));
    expect(worst).toBeLessThan(2);
  });

  it('scroll dissolve lifts dots upward and fully recovers', () => {
    const st = makeState(1500);
    run(st, 2, { disperse: 1, enableThermal: false });
    let dy = 0; for (let i = 0; i < st.count; i++) dy += st.y[i] - st.homeY[i];
    expect(dy / st.count).toBeLessThan(-8);
    run(st, 5, { disperse: 0, enableThermal: false });
    let worst = 0; for (let i = 0; i < st.count; i++) worst = Math.max(worst, Math.hypot(st.x[i] - st.homeX[i], st.y[i] - st.homeY[i]));
    expect(worst).toBeLessThan(1);
  });

  it('packs velocity into the last two floats of each vertex', () => {
    const st = makeState(3); st.vx[1] = 123; st.vy[1] = -45;
    const out = new Float32Array(3 * VERTEX_STRIDE_FLOATS);
    packRenderVertexStaging(st, out);
    expect(out[VERTEX_STRIDE_FLOATS + 8]).toBe(123);
    expect(out[VERTEX_STRIDE_FLOATS + 9]).toBe(-45);
  });
});
