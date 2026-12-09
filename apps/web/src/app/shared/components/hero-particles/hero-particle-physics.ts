/**
 * Real-time particle physics solver for HeroParticlesComponent.
 *
 * Main-thread and Web Worker implementations intentionally use the same:
 * - softened Plummer repulsion with a smooth radial cutoff;
 * - fixed-step semi-implicit Euler integration;
 * - smooth cursor-dependent spring attenuation;
 * - ambient divergence-free stream-function flow;
 * - deterministic xorshift-based thermal noise;
 * - shockwave, vortex, transition, drag and boundary equations.
 *
 * Worker protocol (backwards-compatible additions):
 * - init: send the existing typed arrays, plus optional rngState/time/transition* /shocks.
 * - step: send dtSec and the existing pointer fields. Optional physics overrides can be
 *   supplied directly on the message or inside `physics`; `enableThermal` defaults to true.
 * - frame: receives { type: 'frame', buffer }. After the renderer has consumed the buffer,
 *   return it with worker.postMessage({ type: 'recycle', buffer }, [buffer]).
 * - resize/explode/shock retain their existing message names and payloads.
 */

export const PHYSICS_FIXED_DT = 1 / 120;
export const PHYSICS_MAX_STEPS = 5;

export const PHYSICS_REPULSION_RADIUS_PX = 140;
export const PHYSICS_PLUMMER_EPS_PX = 8;
export const PHYSICS_COULOMB_KQ = 1.8e7;

export const PHYSICS_WIND_SIGMA_PX = 90;
export const PHYSICS_WIND_RATE = 10.5;

export const PHYSICS_SPRING_KS = 72;
export const PHYSICS_SPRING_ACTIVE_CURSOR_SCALE = 0.15;
export const PHYSICS_DAMPING_RATIO = 0.44;

export const PHYSICS_STOKES_GAMMA = 0.85;
export const PHYSICS_QUAD_DRAG = 0.00085;

export const PHYSICS_THERMAL_DIFFUSION = 1.65;
export const PHYSICS_SCATTER_THERMAL_BOOST = 2.5;
export const PHYSICS_BOUNDARY_RESTITUTION = 0.5;
export const PHYSICS_BOUNDARY_MARGIN_PX = 8;

export const TRANSITION_RADIAL_STAGGER_SEC = 0.15;
export const TRANSITION_EXPLOSION_SPEED = 420;
export const TRANSITION_APPEARANCE_SEC = 0.48;

export const RAYLEIGH_V_MAX = 650;
/** [x, y, r, g, b, alpha, size, glow, vx, vy]. */
export const VERTEX_STRIDE_FLOATS = 10;

/** Ambient breathing flow: a divergence-free stream-function field. */
export const PHYSICS_AMBIENT_FORCE = 85;
export const PHYSICS_AMBIENT_KX = (Math.PI * 2) / 260;
export const PHYSICS_AMBIENT_KY = (Math.PI * 2) / 210;
export const PHYSICS_AMBIENT_WX = 0.55;
export const PHYSICS_AMBIENT_WY = 0.41;

/** Press-and-hold vortex. */
export const PHYSICS_VORTEX_SIGMA_PX = 120;
export const PHYSICS_VORTEX_RANGE_PX = 300;
export const PHYSICS_VORTEX_PULL = 2300;
export const PHYSICS_VORTEX_SWIRL = 1500;
export const PHYSICS_VORTEX_CORE_PUSH = 5200;
export const PHYSICS_VORTEX_CORE_SIGMA_PX = 24;

/** Click / tap / release shockwave rings. */
export const PHYSICS_SHOCK_SLOTS = 4;
export const PHYSICS_SHOCK_SPEED = 540;
export const PHYSICS_SHOCK_WIDTH_PX = 46;
export const PHYSICS_SHOCK_FORCE = 2200;
export const PHYSICS_SHOCK_DECAY_PX = 380;
export const PHYSICS_SHOCK_MAX_RADIUS_PX = 640;
export const PHYSICS_SHOCK_KICK_SPEED = 160;
export const PHYSICS_SHOCK_KICK_RADIUS_PX = 80;

/** Scroll dissolve. */
export const PHYSICS_DISPERSE_LIFT = 600;
export const PHYSICS_DISPERSE_DRIFT = 340;
export const PHYSICS_DISPERSE_SPRING_LOSS = 0.82;

/** Worker offload threshold per specification. */
export const WORKER_PARTICLE_THRESHOLD = 20_000;

export interface ParticleSimulationBuffers {
  count: number;
  width: number;
  height: number;
  x: Float32Array;
  y: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  mass: Float32Array;
  invMass: Float32Array;
  homeX: Float32Array;
  homeY: Float32Array;
  pendingHomeX: Float32Array;
  pendingHomeY: Float32Array;
  homeAssigned: Uint8Array;
  assignDelay: Float32Array;
  phase: Float32Array;
  fromR: Float32Array;
  fromG: Float32Array;
  fromB: Float32Array;
  toR: Float32Array;
  toG: Float32Array;
  toB: Float32Array;
  curR: Float32Array;
  curG: Float32Array;
  curB: Float32Array;
  fromSize: Float32Array;
  toSize: Float32Array;
  curSize: Float32Array;
  fromAlpha: Float32Array;
  toAlpha: Float32Array;
  curAlpha: Float32Array;
  transitionElapsed: number;
  transitionActive: boolean;
  rngState: number;
  /** Simulation clock in seconds (drives ambient flow). */
  time?: number;
  /** Shock slots, 4 floats each: [x, y, age, strength]. strength <= 0 means free. */
  shocks?: Float32Array;
}

export interface PhysicsStepInput {
  dt: number;
  pointerActive: boolean;
  pointerX: number;
  pointerY: number;
  pointerVx: number;
  pointerVy: number;
  enableThermal: boolean;
  /** 0..1 press-and-hold strength; > 0 swaps cursor repulsion for a swirling vortex. */
  pointerPress?: number;
  /** 0..1 ambient breathing flow amount. */
  ambient?: number;
  /** 0..1 scroll dissolve amount. */
  disperse?: number;
  rCut?: number;
  plummerEps?: number;
  coulombKQ?: number;
  springKs?: number;
  dampingRatio?: number;
  stokesGamma?: number;
  quadDrag?: number;
}

export interface ParticleWorkerStepMessage {
  type: 'step';
  dtSec: number;
  pointerActive: boolean;
  pointerX: number;
  pointerY: number;
  pointerVx: number;
  pointerVy: number;
  pointerPress?: number;
  ambient?: number;
  disperse?: number;
  enableThermal?: boolean;
  /** Optional PhysicsStepInput overrides. */
  physics?: Partial<Omit<PhysicsStepInput,
    'dt' | 'pointerActive' | 'pointerX' | 'pointerY' | 'pointerVx' | 'pointerVy'>>;
  /** The same optional overrides can also be sent at the top level for compatibility. */
  rCut?: number;
  plummerEps?: number;
  coulombKQ?: number;
  springKs?: number;
  dampingRatio?: number;
  stokesGamma?: number;
  quadDrag?: number;
}

const SHOCK_SCRATCH = new Float64Array(PHYSICS_SHOCK_SLOTS * 6);

function finiteOr(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function clamp01(value: number | undefined): number {
  return clamp(finiteOr(value, 0), 0, 1);
}

function xorshift32(value: number): number {
  let x = value >>> 0;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  return x >>> 0;
}

function smoothstep01(value: number): number {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
}

/** Smoothly fades force over the outer 20% of the cutoff radius. */
function radialFalloff(distance: number, radius: number): number {
  if (!(radius > 0) || distance >= radius) return 0;
  const fadeStart = radius * 0.8;
  if (distance <= fadeStart) return 1;
  return 1 - smoothstep01((distance - fadeStart) / (radius - fadeStart));
}

/**
 * Pure ideal (unsoftened) Rutherford deflection prediction:
 * b0 = (k * Q * q) / (m * v^2), theta = 2 * atan(b0 / b).
 * This is an analytical reference, not an exact prediction for the softened,
 * cutoff force used by the visual simulation.
 */
export function computeExpectedRutherfordDeflection(
  coulombKQ: number,
  chargeQ: number,
  mass: number,
  speed: number,
  impactParameterB: number
): number {
  const safeMass = Math.max(1e-9, Math.abs(finiteOr(mass, 1)));
  const safeSpeed = Math.max(1e-9, Math.abs(finiteOr(speed, 0)));
  const safeB = Math.max(1e-9, Math.abs(finiteOr(impactParameterB, 0)));
  const b0 = finiteOr(coulombKQ, 0) * finiteOr(chargeQ, 0) /
    (safeMass * safeSpeed * safeSpeed);
  return 2 * Math.atan2(b0, safeB);
}

/**
 * Integrates an isolated softened-Plummer scattering event with symplectic Euler.
 * No cutoff, drag, spring or thermal noise is applied, so it is useful for testing
 * the softened central-force integrator in isolation.
 */
export function simulateIsolatedCoulombScattering(params: {
  startX: number;
  impactB: number;
  speedVx: number;
  mass?: number;
  coulombKQ?: number;
  plummerEps?: number;
  dt?: number;
  steps?: number;
}): { finalVx: number; finalVy: number; deflectionAngleRad: number } {
  const m = Math.max(1e-9, finiteOr(params.mass, 1));
  const invM = 1 / m;
  const kQ = finiteOr(params.coulombKQ, PHYSICS_COULOMB_KQ);
  const eps = Math.max(0, finiteOr(params.plummerEps, PHYSICS_PLUMMER_EPS_PX));
  const epsSq = eps * eps;
  const dt = finiteOr(params.dt, PHYSICS_FIXED_DT);
  const totalSteps = Math.floor(clamp(finiteOr(params.steps, 900), 0, 10_000_000));

  if (!(dt > 0) || !Number.isFinite(params.startX) ||
    !Number.isFinite(params.impactB) || !Number.isFinite(params.speedVx)) {
    return { finalVx: finiteOr(params.speedVx, 0), finalVy: 0, deflectionAngleRad: 0 };
  }

  let x = params.startX;
  let y = params.impactB;
  let vx = params.speedVx;
  let vy = 0;

  for (let s = 0; s < totalSteps; s++) {
    const distSq = x * x + y * y;
    const denom = Math.max(1e-12, distSq + epsSq);
    const invDenomCube = 1 / (denom * Math.sqrt(denom));
    const ax = kQ * x * invDenomCube * invM;
    const ay = kQ * y * invDenomCube * invM;

    vx += ax * dt;
    vy += ay * dt;
    x += vx * dt;
    y += vy * dt;
  }

  return {
    finalVx: vx,
    finalVy: vy,
    deflectionAngleRad: Math.atan2(vy, vx),
  };
}

/** Launches a travelling shock ring and gives nearby particles an initial radial kick. */
export function spawnShockwave(
  state: ParticleSimulationBuffers,
  x: number,
  y: number,
  strength = 1
): void {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  const safeStrength = clamp(finiteOr(strength, 1), 0, 4);
  if (safeStrength <= 0) return;

  if (!state.shocks || state.shocks.length < PHYSICS_SHOCK_SLOTS * 4) {
    state.shocks = new Float32Array(PHYSICS_SHOCK_SLOTS * 4);
  }

  const shocks = state.shocks;
  let slot = -1;
  let oldestAge = -1;
  for (let k = 0; k < PHYSICS_SHOCK_SLOTS; k++) {
    const b = k * 4;
    if (shocks[b + 3] <= 0) {
      slot = k;
      break;
    }
    if (shocks[b + 2] > oldestAge) {
      oldestAge = shocks[b + 2];
      slot = k;
    }
  }
  if (slot < 0) return;

  const sb = slot * 4;
  shocks[sb] = x;
  shocks[sb + 1] = y;
  shocks[sb + 2] = 0;
  shocks[sb + 3] = safeStrength;

  const kickR = PHYSICS_SHOCK_KICK_RADIUS_PX;
  const kickRangeSq = kickR * kickR * 16;
  for (let i = 0; i < state.count; i++) {
    const dx = state.x[i] - x;
    const dy = state.y[i] - y;
    const distSq = dx * dx + dy * dy;
    if (distSq > kickRangeSq) continue;

    const dist = Math.sqrt(distSq);
    let ux: number;
    let uy: number;
    if (dist > 0.05) {
      ux = dx / dist;
      uy = dy / dist;
    } else {
      ux = Math.cos(state.phase[i]);
      uy = Math.sin(state.phase[i]);
    }
    const kick = PHYSICS_SHOCK_KICK_SPEED * safeStrength *
      Math.exp(-dist / kickR) * Math.sqrt(Math.max(0, state.invMass[i]));
    state.vx[i] += ux * kick;
    state.vy[i] += uy * kick;
  }
}

/** Runs one semi-implicit Euler substep over the flat particle buffers. */
export function stepParticlePhysicsSubstep(
  state: ParticleSimulationBuffers,
  input: PhysicsStepInput
): void {
  const dt = input.dt;
  if (!(Number.isFinite(dt) && dt > 0)) return;

  const count = Math.max(0, Math.floor(state.count));
  const width = Math.max(0, finiteOr(state.width, 0));
  const height = Math.max(0, finiteOr(state.height, 0));

  const rCut = Math.max(1, finiteOr(input.rCut, PHYSICS_REPULSION_RADIUS_PX));
  const rCutSq = rCut * rCut;
  const eps = Math.max(0, finiteOr(input.plummerEps, PHYSICS_PLUMMER_EPS_PX));
  const epsSq = eps * eps;
  const kQ = finiteOr(input.coulombKQ, PHYSICS_COULOMB_KQ);
  const baseKs = Math.max(0, finiteOr(input.springKs, PHYSICS_SPRING_KS));
  const zeta = Math.max(0, finiteOr(input.dampingRatio, PHYSICS_DAMPING_RATIO));
  const gamma = Math.max(0, finiteOr(input.stokesGamma, PHYSICS_STOKES_GAMMA));
  const quadCoeff = Math.max(0, finiteOr(input.quadDrag, PHYSICS_QUAD_DRAG));

  const pActive = input.pointerActive &&
    Number.isFinite(input.pointerX) && Number.isFinite(input.pointerY);
  const px = finiteOr(input.pointerX, 0);
  const py = finiteOr(input.pointerY, 0);
  const pVx = finiteOr(input.pointerVx, 0);
  const pVy = finiteOr(input.pointerVy, 0);
  const invTwoSigmaSq = 1 / (2 * PHYSICS_WIND_SIGMA_PX * PHYSICS_WIND_SIGMA_PX);
  const windStepFactor = Math.min(0.45, PHYSICS_WIND_RATE * dt);
  const thermalIdleSigma = input.enableThermal
    ? Math.sqrt(2 * PHYSICS_THERMAL_DIFFUSION * dt)
    : 0;

  const margin = PHYSICS_BOUNDARY_MARGIN_PX;
  const maxX = Math.max(margin + 1, width - margin);
  const maxY = Math.max(margin + 1, height - margin);
  const restitution = PHYSICS_BOUNDARY_RESTITUTION;

  const press = clamp01(input.pointerPress);
  const pressing = press > 0.001;
  const disperse = clamp01(input.disperse);
  const dispersing = disperse > 0.001;
  const ambientAmp = clamp01(input.ambient) * PHYSICS_AMBIENT_FORCE;
  const time = finiteOr(state.time, 0) + dt;
  state.time = time;
  const ambPhaseX = PHYSICS_AMBIENT_WX * time;
  const ambPhaseY = PHYSICS_AMBIENT_WY * time;
  const springScale = 1 - PHYSICS_DISPERSE_SPRING_LOSS * disperse;
  const cursorRangeSq = pressing
    ? Math.max(rCutSq, PHYSICS_VORTEX_RANGE_PX * PHYSICS_VORTEX_RANGE_PX)
    : rCutSq;
  const invTwoVortexSigmaSq = 1 /
    (2 * PHYSICS_VORTEX_SIGMA_PX * PHYSICS_VORTEX_SIGMA_PX);
  const invTwoCoreSigmaSq = 1 /
    (2 * PHYSICS_VORTEX_CORE_SIGMA_PX * PHYSICS_VORTEX_CORE_SIGMA_PX);

  // Advance shock rings and cache active bands: [x, y, radius, force, loSq, hiSq].
  let nWaves = 0;
  const shocks = state.shocks;
  if (shocks && shocks.length >= PHYSICS_SHOCK_SLOTS * 4) {
    const shockBand = PHYSICS_SHOCK_WIDTH_PX * 2.4;
    for (let k = 0; k < PHYSICS_SHOCK_SLOTS; k++) {
      const b = k * 4;
      const strength = shocks[b + 3];
      if (strength <= 0) continue;

      const age = shocks[b + 2] + dt;
      shocks[b + 2] = age;
      const radius = PHYSICS_SHOCK_SPEED * age;
      if (radius > PHYSICS_SHOCK_MAX_RADIUS_PX) {
        shocks[b + 3] = 0;
        continue;
      }

      const o = nWaves * 6;
      const lo = Math.max(0, radius - shockBand);
      const hi = radius + shockBand;
      SHOCK_SCRATCH[o] = shocks[b];
      SHOCK_SCRATCH[o + 1] = shocks[b + 1];
      SHOCK_SCRATCH[o + 2] = radius;
      SHOCK_SCRATCH[o + 3] = strength * PHYSICS_SHOCK_FORCE *
        Math.exp(-radius / PHYSICS_SHOCK_DECAY_PX);
      SHOCK_SCRATCH[o + 4] = lo * lo;
      SHOCK_SCRATCH[o + 5] = hi * hi;
      nWaves++;
    }
  }

  // Advance staggered home assignments and color/size/alpha interpolation.
  if (state.transitionActive) {
    state.transitionElapsed += dt;
    const elapsed = state.transitionElapsed;
    const appearT = Math.min(1, elapsed / TRANSITION_APPEARANCE_SEC);
    const appearEase = 1 - Math.pow(1 - appearT, 3);
    let anyPending = appearT < 1;

    for (let i = 0; i < count; i++) {
      if (state.homeAssigned[i] === 0) {
        if (elapsed >= state.assignDelay[i]) {
          state.homeX[i] = state.pendingHomeX[i];
          state.homeY[i] = state.pendingHomeY[i];
          state.homeAssigned[i] = 1;
        } else {
          anyPending = true;
        }
      }

      state.curR[i] = state.fromR[i] + (state.toR[i] - state.fromR[i]) * appearEase;
      state.curG[i] = state.fromG[i] + (state.toG[i] - state.fromG[i]) * appearEase;
      state.curB[i] = state.fromB[i] + (state.toB[i] - state.fromB[i]) * appearEase;
      state.curSize[i] = state.fromSize[i] + (state.toSize[i] - state.fromSize[i]) * appearEase;
      state.curAlpha[i] = state.fromAlpha[i] +
        (state.toAlpha[i] - state.fromAlpha[i]) * appearEase;
    }

    if (!anyPending) state.transitionActive = false;
  }

  let rng = state.rngState >>> 0 || 2463534242;

  for (let i = 0; i < count; i++) {
    let curX = state.x[i];
    let curY = state.y[i];
    let curVx = state.vx[i];
    let curVy = state.vy[i];
    const mass = Math.max(1e-9, finiteOr(state.mass[i], 1));
    const invMass = Math.max(0, finiteOr(state.invMass[i], 1 / mass));

    let fx = 0;
    let fy = 0;
    let cursorInfluence = 0;

    // Cursor repulsion / vortex and Gaussian pointer momentum transfer.
    if (pActive) {
      const dx = curX - px;
      const dy = curY - py;
      const distSq = dx * dx + dy * dy;
      const dist = Math.sqrt(distSq);

      if (distSq < cursorRangeSq) {
        let rHatX: number;
        let rHatY: number;
        if (dist > 0.05) {
          const invD = 1 / dist;
          rHatX = dx * invD;
          rHatY = dy * invD;
        } else {
          const angle = state.phase[i];
          rHatX = Math.cos(angle);
          rHatY = Math.sin(angle);
        }

        if (distSq < rCutSq) {
          const falloff = radialFalloff(dist, rCut);
          cursorInfluence = Math.max(cursorInfluence, falloff);
          // Standard Plummer-softened repulsion: F = kQ * r / (r² + eps²)^(3/2).
          const denom = Math.max(1e-12, distSq + epsSq);
          const forceScale = kQ * falloff * (1 - press) /
            (denom * Math.sqrt(denom));
          fx += forceScale * dx;
          fy += forceScale * dy;
        }

        if (pressing) {
          const gaussian = Math.exp(-distSq * invTwoVortexSigmaSq);
          const pull = PHYSICS_VORTEX_PULL * press * gaussian;
          const swirl = PHYSICS_VORTEX_SWIRL * press * gaussian;
          const core = PHYSICS_VORTEX_CORE_PUSH * press *
            Math.exp(-distSq * invTwoCoreSigmaSq);
          fx += -rHatX * pull - rHatY * swirl + rHatX * core;
          fy += -rHatY * pull + rHatX * swirl + rHatY * core;
          cursorInfluence = Math.max(cursorInfluence, gaussian);
        }
      }

      if (distSq < 9 * PHYSICS_WIND_SIGMA_PX * PHYSICS_WIND_SIGMA_PX) {
        const gaussian = Math.exp(-distSq * invTwoSigmaSq);
        const dvScale = windStepFactor * gaussian;
        curVx += pVx * dvScale * invMass;
        curVy += pVy * dvScale * invMass;
      }
    }

    // Travelling shockwave rings.
    for (let w = 0; w < nWaves; w++) {
      const o = w * 6;
      const sdx = curX - SHOCK_SCRATCH[o];
      const sdy = curY - SHOCK_SCRATCH[o + 1];
      const sDistSq = sdx * sdx + sdy * sdy;
      if (sDistSq < SHOCK_SCRATCH[o + 4] || sDistSq > SHOCK_SCRATCH[o + 5]) continue;

      const sDist = Math.sqrt(sDistSq);
      const band = (sDist - SHOCK_SCRATCH[o + 2]) / PHYSICS_SHOCK_WIDTH_PX;
      const amp = SHOCK_SCRATCH[o + 3] * Math.exp(-band * band);
      if (sDist > 0.05) {
        const invS = 1 / sDist;
        fx += sdx * invS * amp;
        fy += sdy * invS * amp;
      } else {
        fx += Math.cos(state.phase[i]) * amp;
        fy += Math.sin(state.phase[i]) * amp;
      }
    }

    // Divergence-free ambient flow. The ky/kx factor is required because wave
    // numbers differ: dFx/dx + dFy/dy = 0.
    if (ambientAmp > 0) {
      const aa = PHYSICS_AMBIENT_KX * state.homeX[i] + ambPhaseX;
      const bb = PHYSICS_AMBIENT_KY * state.homeY[i] + ambPhaseY;
      fx += ambientAmp * Math.sin(aa) * Math.cos(bb);
      fy -= ambientAmp * (PHYSICS_AMBIENT_KX / PHYSICS_AMBIENT_KY) *
        Math.cos(aa) * Math.sin(bb);
    }

    // Scroll dissolve: lift and sideways drift weighted by particle phase.
    if (dispersing) {
      const phase = state.phase[i];
      fy -= disperse * PHYSICS_DISPERSE_LIFT * (0.5 + 0.5 * Math.sin(phase * 3));
      fx += disperse * PHYSICS_DISPERSE_DRIFT * Math.cos(phase);
    }

    // Smoothly attenuate the spring around the cursor instead of switching abruptly.
    const dispX = curX - state.homeX[i];
    const dispY = curY - state.homeY[i];
    const influence = clamp(cursorInfluence, 0, 1);
    const cursorSpringScale = 1 -
      (1 - PHYSICS_SPRING_ACTIVE_CURSOR_SCALE) * influence;
    const effectiveKs = baseKs * cursorSpringScale * springScale;
    const omega0 = Math.sqrt(effectiveKs * invMass);
    const dampCoeff = 2 * zeta * mass * omega0;
    fx += -effectiveKs * dispX - dampCoeff * curVx;
    fy += -effectiveKs * dispY - dampCoeff * curVy;

    // Stokes linear drag plus quadratic high-speed fluid drag.
    const speed = Math.hypot(curVx, curVy);
    const dragFactor = gamma + quadCoeff * speed;
    fx += -dragFactor * curVx;
    fy += -dragFactor * curVy;

    // Semi-implicit Euler velocity update.
    curVx += fx * invMass * dt;
    curVy += fy * invMass * dt;

    // Langevin-style Brownian jitter. Three centered uniforms give unit variance.
    let jitterX = 0;
    let jitterY = 0;
    if (thermalIdleSigma > 0) {
      rng = xorshift32(rng);
      const u1 = (rng & 0xffff) / 65536;
      const u2 = (rng >>> 16) / 65536;
      rng = xorshift32(rng);
      const u3 = (rng & 0xffff) / 65536;
      const u4 = (rng >>> 16) / 65536;
      rng = xorshift32(rng);
      const u5 = (rng & 0xffff) / 65536;
      const u6 = (rng >>> 16) / 65536;

      const normalX = (u1 + u2 + u3 - 1.5) * 2;
      const normalY = (u4 + u5 + u6 - 1.5) * 2;
      const scattered = dispX * dispX + dispY * dispY > 25 || speed > 85;
      const sigma = scattered
        ? thermalIdleSigma * PHYSICS_SCATTER_THERMAL_BOOST
        : thermalIdleSigma;
      jitterX = sigma * normalX;
      jitterY = sigma * normalY;
    }

    // Position update.
    curX += curVx * dt + jitterX;
    curY += curVy * dt + jitterY;

    // Boundary reflections.
    if (curX < margin) {
      curX = margin;
      if (curVx < 0) curVx = -restitution * curVx;
    } else if (curX > maxX) {
      curX = maxX;
      if (curVx > 0) curVx = -restitution * curVx;
    }

    if (curY < margin) {
      curY = margin;
      if (curVy < 0) curVy = -restitution * curVy;
    } else if (curY > maxY) {
      curY = maxY;
      if (curVy > 0) curVy = -restitution * curVy;
    }

    state.x[i] = curX;
    state.y[i] = curY;
    state.vx[i] = curVx;
    state.vy[i] = curVy;
  }

  state.rngState = rng;
}

/** Triggers a slide explosion and schedules staggered radial home assignment. */
export function triggerSlidePhysicsExplosion(
  state: ParticleSimulationBuffers,
  nextTargetX: Float32Array,
  nextTargetY: Float32Array,
  nextR: Float32Array,
  nextG: Float32Array,
  nextB: Float32Array,
  nextSize: Float32Array,
  nextAlpha: Float32Array,
  nextGeomCount: number
): void {
  if (!Number.isInteger(nextGeomCount) || nextGeomCount <= 0 ||
    nextTargetX.length < nextGeomCount || nextTargetY.length < nextGeomCount ||
    nextR.length < nextGeomCount || nextG.length < nextGeomCount ||
    nextB.length < nextGeomCount || nextSize.length < nextGeomCount ||
    nextAlpha.length < nextGeomCount) {
    return;
  }

  const count = state.count;
  const cx = state.width * 0.5;
  const cy = state.height * 0.5;
  const maxRadius = Math.max(80, Math.hypot(cx, cy) * 0.68);
  let rng = state.rngState >>> 0 || 135792468;

  for (let i = 0; i < count; i++) {
    const targetIdx = i % nextGeomCount;
    const isVisibleInNext = i < nextGeomCount;

    state.pendingHomeX[i] = nextTargetX[targetIdx];
    state.pendingHomeY[i] = nextTargetY[targetIdx];
    state.homeAssigned[i] = 0;

    const dx = state.x[i] - cx;
    const dy = state.y[i] - cy;
    const dist = Math.hypot(dx, dy);
    const normDist = Math.min(1, dist / maxRadius);
    state.assignDelay[i] = normDist * TRANSITION_RADIAL_STAGGER_SEC;

    state.fromR[i] = state.curR[i];
    state.fromG[i] = state.curG[i];
    state.fromB[i] = state.curB[i];
    state.fromSize[i] = state.curSize[i];
    state.fromAlpha[i] = state.curAlpha[i];

    state.toR[i] = nextR[targetIdx];
    state.toG[i] = nextG[targetIdx];
    state.toB[i] = nextB[targetIdx];
    state.toSize[i] = nextSize[targetIdx];
    state.toAlpha[i] = isVisibleInNext ? nextAlpha[targetIdx] : 0;

    rng = xorshift32(rng);
    const jitterRand = (rng & 0xffff) / 65536;
    const invSqrtMass = Math.sqrt(Math.max(0, state.invMass[i]));
    const burstMag = TRANSITION_EXPLOSION_SPEED *
      (0.55 + 0.7 * jitterRand) * invSqrtMass;

    let ux: number;
    let uy: number;
    if (dist > 1) {
      ux = dx / dist;
      uy = dy / dist;
    } else {
      const angle = state.phase[i];
      ux = Math.cos(angle);
      uy = Math.sin(angle);
    }

    const spin = (i & 1) === 0 ? 0.22 : -0.22;
    state.vx[i] += (ux - uy * spin) * burstMag;
    state.vy[i] += (uy + ux * spin) * burstMag;
  }

  state.rngState = rng;
  state.transitionElapsed = 0;
  state.transitionActive = true;
}

/** Packs simulation state into [x,y,r,g,b,alpha,size,glow,vx,vy] GPU staging. */
export function packRenderVertexStaging(
  state: ParticleSimulationBuffers,
  outStaging: Float32Array
): void {
  const requiredLength = state.count * VERTEX_STRIDE_FLOATS;
  if (outStaging.length < requiredLength) {
    throw new RangeError(`Render staging buffer requires ${requiredLength} floats.`);
  }

  const count = state.count;
  const invVMax = 1 / RAYLEIGH_V_MAX;

  for (let i = 0; i < count; i++) {
    const base = i * VERTEX_STRIDE_FLOATS;
    const speed = Math.hypot(state.vx[i], state.vy[i]);
    const s = speed > 18 ? Math.min(1, speed * invVMax) : 0;

    let r = state.curR[i];
    let g = state.curG[i];
    let b = state.curB[i];
    let glow = 1;

    if (s > 0.01) {
      const tintMix = s * 0.55;
      r += (0.08 - r) * tintMix;
      g += (0.5 - g) * tintMix;
      b += (1 - b) * tintMix;
      glow = 1 + 0.6 * s;
    }

    outStaging[base] = state.x[i];
    outStaging[base + 1] = state.y[i];
    outStaging[base + 2] = r;
    outStaging[base + 3] = g;
    outStaging[base + 4] = b;
    outStaging[base + 5] = state.curAlpha[i];
    outStaging[base + 6] = state.curSize[i];
    outStaging[base + 7] = glow;
    outStaging[base + 8] = state.vx[i];
    outStaging[base + 9] = state.vy[i];
  }
}

/**
 * Generates a self-contained worker. Its equations and random-number sequence mirror
 * stepParticlePhysicsSubstep(), triggerSlidePhysicsExplosion() and packRenderVertexStaging().
 */
export function createParticlePhysicsWorkerSource(): string {
  const constants = {
    fixedDt: PHYSICS_FIXED_DT,
    maxSteps: PHYSICS_MAX_STEPS,
    rCut: PHYSICS_REPULSION_RADIUS_PX,
    eps: PHYSICS_PLUMMER_EPS_PX,
    kQ: PHYSICS_COULOMB_KQ,
    windSigma: PHYSICS_WIND_SIGMA_PX,
    windRate: PHYSICS_WIND_RATE,
    springKs: PHYSICS_SPRING_KS,
    cursorSpringScale: PHYSICS_SPRING_ACTIVE_CURSOR_SCALE,
    dampingRatio: PHYSICS_DAMPING_RATIO,
    stokesGamma: PHYSICS_STOKES_GAMMA,
    quadDrag: PHYSICS_QUAD_DRAG,
    thermalDiffusion: PHYSICS_THERMAL_DIFFUSION,
    scatterBoost: PHYSICS_SCATTER_THERMAL_BOOST,
    restitution: PHYSICS_BOUNDARY_RESTITUTION,
    margin: PHYSICS_BOUNDARY_MARGIN_PX,
    radialStagger: TRANSITION_RADIAL_STAGGER_SEC,
    explosionSpeed: TRANSITION_EXPLOSION_SPEED,
    appearanceSec: TRANSITION_APPEARANCE_SEC,
    rayleighVMax: RAYLEIGH_V_MAX,
    stride: VERTEX_STRIDE_FLOATS,
    ambientForce: PHYSICS_AMBIENT_FORCE,
    ambientKx: PHYSICS_AMBIENT_KX,
    ambientKy: PHYSICS_AMBIENT_KY,
    ambientWx: PHYSICS_AMBIENT_WX,
    ambientWy: PHYSICS_AMBIENT_WY,
    vortexSigma: PHYSICS_VORTEX_SIGMA_PX,
    vortexRange: PHYSICS_VORTEX_RANGE_PX,
    vortexPull: PHYSICS_VORTEX_PULL,
    vortexSwirl: PHYSICS_VORTEX_SWIRL,
    vortexCorePush: PHYSICS_VORTEX_CORE_PUSH,
    vortexCoreSigma: PHYSICS_VORTEX_CORE_SIGMA_PX,
    shockSlots: PHYSICS_SHOCK_SLOTS,
    shockSpeed: PHYSICS_SHOCK_SPEED,
    shockWidth: PHYSICS_SHOCK_WIDTH_PX,
    shockForce: PHYSICS_SHOCK_FORCE,
    shockDecay: PHYSICS_SHOCK_DECAY_PX,
    shockMaxRadius: PHYSICS_SHOCK_MAX_RADIUS_PX,
    shockKickSpeed: PHYSICS_SHOCK_KICK_SPEED,
    shockKickRadius: PHYSICS_SHOCK_KICK_RADIUS_PX,
    disperseLift: PHYSICS_DISPERSE_LIFT,
    disperseDrift: PHYSICS_DISPERSE_DRIFT,
    disperseSpringLoss: PHYSICS_DISPERSE_SPRING_LOSS,
  };

  return `
    'use strict';
    var C = ${JSON.stringify(constants)};
    var st = null;
    var staging = null;
    var accum = 0;
    var outputPool = [];
    var shockScratch = new Float64Array(C.shockSlots * 6);
    var invTwoWindSigmaSq = 1 / (2 * C.windSigma * C.windSigma);
    var invTwoVortexSigmaSq = 1 / (2 * C.vortexSigma * C.vortexSigma);
    var invTwoCoreSigmaSq = 1 / (2 * C.vortexCoreSigma * C.vortexCoreSigma);

    function finiteOr(v, fallback) {
      return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
    }
    function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
    function clamp01(v) { return clamp(finiteOr(v, 0), 0, 1); }
    function xorshift32(value) {
      var x = value >>> 0;
      x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
      return x >>> 0;
    }
    function smoothstep01(value) {
      var t = clamp(value, 0, 1);
      return t * t * (3 - 2 * t);
    }
    function radialFalloff(distance, radius) {
      if (!(radius > 0) || distance >= radius) return 0;
      var fadeStart = radius * 0.8;
      if (distance <= fadeStart) return 1;
      return 1 - smoothstep01((distance - fadeStart) / (radius - fadeStart));
    }
    function makeArray(Type, source, length) {
      var sourceArray = null;
      if (source instanceof ArrayBuffer) {
        sourceArray = new Type(source);
      } else if (ArrayBuffer.isView(source)) {
        sourceArray = new Type(source.buffer, source.byteOffset,
          Math.floor(source.byteLength / Type.BYTES_PER_ELEMENT));
      } else if (source && typeof source.length === 'number') {
        sourceArray = new Type(source);
      }
      var result = new Type(length);
      if (sourceArray) result.set(sourceArray.subarray(0, length));
      return result;
    }
    function asFloat32(source) {
      if (source instanceof ArrayBuffer) return new Float32Array(source);
      if (ArrayBuffer.isView(source)) {
        return new Float32Array(source.buffer, source.byteOffset,
          Math.floor(source.byteLength / Float32Array.BYTES_PER_ELEMENT));
      }
      return source ? new Float32Array(source) : new Float32Array(0);
    }

    function spawnShock(x, y, strength) {
      if (!st || !Number.isFinite(x) || !Number.isFinite(y)) return;
      strength = clamp(finiteOr(strength, 1), 0, 4);
      if (strength <= 0) return;
      if (!st.shocks || st.shocks.length < C.shockSlots * 4) {
        st.shocks = new Float32Array(C.shockSlots * 4);
      }
      var shocks = st.shocks;
      var slot = -1;
      var oldestAge = -1;
      for (var k = 0; k < C.shockSlots; k++) {
        var b = k * 4;
        if (shocks[b + 3] <= 0) { slot = k; break; }
        if (shocks[b + 2] > oldestAge) { oldestAge = shocks[b + 2]; slot = k; }
      }
      if (slot < 0) return;
      var sb = slot * 4;
      shocks[sb] = x; shocks[sb + 1] = y; shocks[sb + 2] = 0; shocks[sb + 3] = strength;

      var kickRangeSq = C.shockKickRadius * C.shockKickRadius * 16;
      for (var i = 0; i < st.count; i++) {
        var dx = st.x[i] - x;
        var dy = st.y[i] - y;
        var distSq = dx * dx + dy * dy;
        if (distSq > kickRangeSq) continue;
        var dist = Math.sqrt(distSq);
        var ux, uy;
        if (dist > 0.05) { ux = dx / dist; uy = dy / dist; }
        else { ux = Math.cos(st.phase[i]); uy = Math.sin(st.phase[i]); }
        var kick = C.shockKickSpeed * strength * Math.exp(-dist / C.shockKickRadius) *
          Math.sqrt(Math.max(0, st.invMass[i]));
        st.vx[i] += ux * kick;
        st.vy[i] += uy * kick;
      }
    }

    function stepSub(dt, msg, cfg) {
      var count = st.count;
      var width = Math.max(0, finiteOr(st.width, 0));
      var height = Math.max(0, finiteOr(st.height, 0));
      var rCut = Math.max(1, finiteOr(cfg.rCut, C.rCut));
      var rCutSq = rCut * rCut;
      var eps = Math.max(0, finiteOr(cfg.plummerEps, C.eps));
      var epsSq = eps * eps;
      var kQ = finiteOr(cfg.coulombKQ, C.kQ);
      var baseKs = Math.max(0, finiteOr(cfg.springKs, C.springKs));
      var zeta = Math.max(0, finiteOr(cfg.dampingRatio, C.dampingRatio));
      var gamma = Math.max(0, finiteOr(cfg.stokesGamma, C.stokesGamma));
      var quadCoeff = Math.max(0, finiteOr(cfg.quadDrag, C.quadDrag));
      var pActive = !!msg.pointerActive && Number.isFinite(msg.pointerX) && Number.isFinite(msg.pointerY);
      var px = finiteOr(msg.pointerX, 0);
      var py = finiteOr(msg.pointerY, 0);
      var pVx = finiteOr(msg.pointerVx, 0);
      var pVy = finiteOr(msg.pointerVy, 0);
      var windStepFactor = Math.min(0.45, C.windRate * dt);
      var thermalIdleSigma = msg.enableThermal === false
        ? 0 : Math.sqrt(2 * C.thermalDiffusion * dt);
      var maxX = Math.max(C.margin + 1, width - C.margin);
      var maxY = Math.max(C.margin + 1, height - C.margin);
      var press = clamp01(msg.pointerPress);
      var pressing = press > 0.001;
      var disperse = clamp01(msg.disperse);
      var dispersing = disperse > 0.001;
      var ambientAmp = clamp01(msg.ambient) * C.ambientForce;
      var time = finiteOr(st.time, 0) + dt;
      st.time = time;
      var ambPhaseX = C.ambientWx * time;
      var ambPhaseY = C.ambientWy * time;
      var springScale = 1 - C.disperseSpringLoss * disperse;
      var cursorRangeSq = pressing ? Math.max(rCutSq, C.vortexRange * C.vortexRange) : rCutSq;

      var nWaves = 0;
      var shocks = st.shocks;
      if (shocks && shocks.length >= C.shockSlots * 4) {
        var shockBand = C.shockWidth * 2.4;
        for (var sk = 0; sk < C.shockSlots; sk++) {
          var sb = sk * 4;
          var strength = shocks[sb + 3];
          if (strength <= 0) continue;
          var age = shocks[sb + 2] + dt;
          shocks[sb + 2] = age;
          var radius = C.shockSpeed * age;
          if (radius > C.shockMaxRadius) { shocks[sb + 3] = 0; continue; }
          var so = nWaves * 6;
          var lo = Math.max(0, radius - shockBand);
          var hi = radius + shockBand;
          shockScratch[so] = shocks[sb];
          shockScratch[so + 1] = shocks[sb + 1];
          shockScratch[so + 2] = radius;
          shockScratch[so + 3] = strength * C.shockForce * Math.exp(-radius / C.shockDecay);
          shockScratch[so + 4] = lo * lo;
          shockScratch[so + 5] = hi * hi;
          nWaves++;
        }
      }

      if (st.transitionActive) {
        st.transitionElapsed += dt;
        var elapsed = st.transitionElapsed;
        var appearT = Math.min(1, elapsed / C.appearanceSec);
        var appearEase = 1 - Math.pow(1 - appearT, 3);
        var anyPending = appearT < 1;
        for (var ti = 0; ti < count; ti++) {
          if (st.homeAssigned[ti] === 0) {
            if (elapsed >= st.assignDelay[ti]) {
              st.homeX[ti] = st.pendingHomeX[ti];
              st.homeY[ti] = st.pendingHomeY[ti];
              st.homeAssigned[ti] = 1;
            } else {
              anyPending = true;
            }
          }
          st.curR[ti] = st.fromR[ti] + (st.toR[ti] - st.fromR[ti]) * appearEase;
          st.curG[ti] = st.fromG[ti] + (st.toG[ti] - st.fromG[ti]) * appearEase;
          st.curB[ti] = st.fromB[ti] + (st.toB[ti] - st.fromB[ti]) * appearEase;
          st.curSize[ti] = st.fromSize[ti] + (st.toSize[ti] - st.fromSize[ti]) * appearEase;
          st.curAlpha[ti] = st.fromAlpha[ti] + (st.toAlpha[ti] - st.fromAlpha[ti]) * appearEase;
        }
        if (!anyPending) st.transitionActive = false;
      }

      var rng = (st.rngState >>> 0) || 2463534242;
      for (var i = 0; i < count; i++) {
        var curX = st.x[i];
        var curY = st.y[i];
        var curVx = st.vx[i];
        var curVy = st.vy[i];
        var mass = Math.max(1e-9, finiteOr(st.mass[i], 1));
        var invMass = Math.max(0, finiteOr(st.invMass[i], 1 / mass));
        var fx = 0;
        var fy = 0;
        var cursorInfluence = 0;

        if (pActive) {
          var dx = curX - px;
          var dy = curY - py;
          var distSq = dx * dx + dy * dy;
          var dist = Math.sqrt(distSq);
          if (distSq < cursorRangeSq) {
            var rHatX, rHatY;
            if (dist > 0.05) { var invD = 1 / dist; rHatX = dx * invD; rHatY = dy * invD; }
            else { var angle = st.phase[i]; rHatX = Math.cos(angle); rHatY = Math.sin(angle); }

            if (distSq < rCutSq) {
              var falloff = radialFalloff(dist, rCut);
              cursorInfluence = Math.max(cursorInfluence, falloff);
              var denom = Math.max(1e-12, distSq + epsSq);
              var forceScale = kQ * falloff * (1 - press) / (denom * Math.sqrt(denom));
              fx += forceScale * dx;
              fy += forceScale * dy;
            }

            if (pressing) {
              var gaussian = Math.exp(-distSq * invTwoVortexSigmaSq);
              var pull = C.vortexPull * press * gaussian;
              var swirl = C.vortexSwirl * press * gaussian;
              var core = C.vortexCorePush * press * Math.exp(-distSq * invTwoCoreSigmaSq);
              fx += -rHatX * pull - rHatY * swirl + rHatX * core;
              fy += -rHatY * pull + rHatX * swirl + rHatY * core;
              cursorInfluence = Math.max(cursorInfluence, gaussian);
            }
          }
          if (distSq < 9 * C.windSigma * C.windSigma) {
            var windGaussian = Math.exp(-distSq * invTwoWindSigmaSq);
            var dvScale = windStepFactor * windGaussian;
            curVx += pVx * dvScale * invMass;
            curVy += pVy * dvScale * invMass;
          }
        }

        for (var w = 0; w < nWaves; w++) {
          var wo = w * 6;
          var sdx = curX - shockScratch[wo];
          var sdy = curY - shockScratch[wo + 1];
          var sDistSq = sdx * sdx + sdy * sdy;
          if (sDistSq < shockScratch[wo + 4] || sDistSq > shockScratch[wo + 5]) continue;
          var sDist = Math.sqrt(sDistSq);
          var band = (sDist - shockScratch[wo + 2]) / C.shockWidth;
          var amp = shockScratch[wo + 3] * Math.exp(-band * band);
          if (sDist > 0.05) { var invS = 1 / sDist; fx += sdx * invS * amp; fy += sdy * invS * amp; }
          else { fx += Math.cos(st.phase[i]) * amp; fy += Math.sin(st.phase[i]) * amp; }
        }

        if (ambientAmp > 0) {
          var aa = C.ambientKx * st.homeX[i] + ambPhaseX;
          var bb = C.ambientKy * st.homeY[i] + ambPhaseY;
          fx += ambientAmp * Math.sin(aa) * Math.cos(bb);
          fy -= ambientAmp * (C.ambientKx / C.ambientKy) * Math.cos(aa) * Math.sin(bb);
        }

        if (dispersing) {
          var phase = st.phase[i];
          fy -= disperse * C.disperseLift * (0.5 + 0.5 * Math.sin(phase * 3));
          fx += disperse * C.disperseDrift * Math.cos(phase);
        }

        var dispX = curX - st.homeX[i];
        var dispY = curY - st.homeY[i];
        var influence = clamp(cursorInfluence, 0, 1);
        var cursorSpringScale = 1 - (1 - C.cursorSpringScale) * influence;
        var effectiveKs = baseKs * cursorSpringScale * springScale;
        var omega0 = Math.sqrt(effectiveKs * invMass);
        var dampCoeff = 2 * zeta * mass * omega0;
        fx += -effectiveKs * dispX - dampCoeff * curVx;
        fy += -effectiveKs * dispY - dampCoeff * curVy;

        var speed = Math.hypot(curVx, curVy);
        var dragFactor = gamma + quadCoeff * speed;
        fx += -dragFactor * curVx;
        fy += -dragFactor * curVy;
        curVx += fx * invMass * dt;
        curVy += fy * invMass * dt;

        var jitterX = 0;
        var jitterY = 0;
        if (thermalIdleSigma > 0) {
          rng = xorshift32(rng);
          var u1 = (rng & 0xffff) / 65536;
          var u2 = (rng >>> 16) / 65536;
          rng = xorshift32(rng);
          var u3 = (rng & 0xffff) / 65536;
          var u4 = (rng >>> 16) / 65536;
          rng = xorshift32(rng);
          var u5 = (rng & 0xffff) / 65536;
          var u6 = (rng >>> 16) / 65536;
          var normalX = (u1 + u2 + u3 - 1.5) * 2;
          var normalY = (u4 + u5 + u6 - 1.5) * 2;
          var scattered = dispX * dispX + dispY * dispY > 25 || speed > 85;
          var sigma = scattered ? thermalIdleSigma * C.scatterBoost : thermalIdleSigma;
          jitterX = sigma * normalX;
          jitterY = sigma * normalY;
        }

        curX += curVx * dt + jitterX;
        curY += curVy * dt + jitterY;
        if (curX < C.margin) { curX = C.margin; if (curVx < 0) curVx = -C.restitution * curVx; }
        else if (curX > maxX) { curX = maxX; if (curVx > 0) curVx = -C.restitution * curVx; }
        if (curY < C.margin) { curY = C.margin; if (curVy < 0) curVy = -C.restitution * curVy; }
        else if (curY > maxY) { curY = maxY; if (curVy > 0) curVy = -C.restitution * curVy; }

        st.x[i] = curX; st.y[i] = curY; st.vx[i] = curVx; st.vy[i] = curVy;
      }
      st.rngState = rng;
    }

    function triggerExp(msg) {
      var geomCount = msg.geomCount;
      if (!Number.isInteger(geomCount) || geomCount <= 0 ||
          !msg.toX || !msg.toY || !msg.toR || !msg.toG || !msg.toB || !msg.toSize || !msg.toAlpha ||
          msg.toX.length < geomCount || msg.toY.length < geomCount || msg.toR.length < geomCount ||
          msg.toG.length < geomCount || msg.toB.length < geomCount || msg.toSize.length < geomCount ||
          msg.toAlpha.length < geomCount) return;

      var toX = asFloat32(msg.toX); var toY = asFloat32(msg.toY);
      var toR = asFloat32(msg.toR); var toG = asFloat32(msg.toG);
      var toB = asFloat32(msg.toB); var toSize = asFloat32(msg.toSize);
      var toAlpha = asFloat32(msg.toAlpha);
      if (toX.length < geomCount || toY.length < geomCount || toR.length < geomCount ||
          toG.length < geomCount || toB.length < geomCount || toSize.length < geomCount ||
          toAlpha.length < geomCount) return;
      var count = st.count;
      var cx = st.width * 0.5;
      var cy = st.height * 0.5;
      var maxRadius = Math.max(80, Math.hypot(cx, cy) * 0.68);
      var rng = (st.rngState >>> 0) || 135792468;

      for (var i = 0; i < count; i++) {
        var targetIdx = i % geomCount;
        st.pendingHomeX[i] = toX[targetIdx];
        st.pendingHomeY[i] = toY[targetIdx];
        st.homeAssigned[i] = 0;
        var dx = st.x[i] - cx;
        var dy = st.y[i] - cy;
        var dist = Math.hypot(dx, dy);
        st.assignDelay[i] = Math.min(1, dist / maxRadius) * C.radialStagger;
        st.fromR[i] = st.curR[i]; st.fromG[i] = st.curG[i]; st.fromB[i] = st.curB[i];
        st.fromSize[i] = st.curSize[i]; st.fromAlpha[i] = st.curAlpha[i];
        st.toR[i] = toR[targetIdx]; st.toG[i] = toG[targetIdx]; st.toB[i] = toB[targetIdx];
        st.toSize[i] = toSize[targetIdx]; st.toAlpha[i] = i < geomCount ? toAlpha[targetIdx] : 0;
        rng = xorshift32(rng);
        var jr = (rng & 0xffff) / 65536;
        var burstMag = C.explosionSpeed * (0.55 + 0.7 * jr) * Math.sqrt(Math.max(0, st.invMass[i]));
        var ux, uy;
        if (dist > 1) { ux = dx / dist; uy = dy / dist; }
        else { var angle = st.phase[i]; ux = Math.cos(angle); uy = Math.sin(angle); }
        var spin = (i & 1) === 0 ? 0.22 : -0.22;
        st.vx[i] += (ux - uy * spin) * burstMag;
        st.vy[i] += (uy + ux * spin) * burstMag;
      }
      st.rngState = rng;
      st.transitionElapsed = 0;
      st.transitionActive = true;
    }

    function packVertex() {
      for (var i = 0; i < st.count; i++) {
        var base = i * C.stride;
        var speed = Math.hypot(st.vx[i], st.vy[i]);
        var s = speed > 18 ? Math.min(1, speed / C.rayleighVMax) : 0;
        var r = st.curR[i]; var g = st.curG[i]; var b = st.curB[i]; var glow = 1;
        if (s > 0.01) {
          var tintMix = s * 0.55;
          r += (0.08 - r) * tintMix;
          g += (0.5 - g) * tintMix;
          b += (1 - b) * tintMix;
          glow = 1 + 0.6 * s;
        }
        staging[base] = st.x[i]; staging[base + 1] = st.y[i];
        staging[base + 2] = r; staging[base + 3] = g; staging[base + 4] = b;
        staging[base + 5] = st.curAlpha[i]; staging[base + 6] = st.curSize[i];
        staging[base + 7] = glow; staging[base + 8] = st.vx[i]; staging[base + 9] = st.vy[i];
      }
    }

    function emitFrame() {
      var byteLength = staging.byteLength;
      var buffer = null;
      while (outputPool.length && !buffer) {
        var candidate = outputPool.pop();
        if (candidate && candidate.byteLength === byteLength) buffer = candidate;
      }
      if (!buffer) buffer = new ArrayBuffer(byteLength);
      new Float32Array(buffer).set(staging);
      self.postMessage({ type: 'frame', buffer: buffer }, [buffer]);
    }

    self.onmessage = function(event) {
      var msg = event.data || {};
      if (msg.type === 'init') {
        var c = Math.max(0, Math.floor(finiteOr(msg.count, 0)));
        st = {
          count: c,
          width: finiteOr(msg.width, 0), height: finiteOr(msg.height, 0),
          x: makeArray(Float32Array, msg.x, c), y: makeArray(Float32Array, msg.y, c),
          vx: makeArray(Float32Array, msg.vx, c), vy: makeArray(Float32Array, msg.vy, c),
          mass: makeArray(Float32Array, msg.mass, c), invMass: makeArray(Float32Array, msg.invMass, c),
          homeX: makeArray(Float32Array, msg.homeX, c), homeY: makeArray(Float32Array, msg.homeY, c),
          pendingHomeX: makeArray(Float32Array, msg.pendingHomeX, c),
          pendingHomeY: makeArray(Float32Array, msg.pendingHomeY, c),
          homeAssigned: makeArray(Uint8Array, msg.homeAssigned, c),
          assignDelay: makeArray(Float32Array, msg.assignDelay, c),
          phase: makeArray(Float32Array, msg.phase, c),
          fromR: makeArray(Float32Array, msg.fromR, c), fromG: makeArray(Float32Array, msg.fromG, c),
          fromB: makeArray(Float32Array, msg.fromB, c), toR: makeArray(Float32Array, msg.toR, c),
          toG: makeArray(Float32Array, msg.toG, c), toB: makeArray(Float32Array, msg.toB, c),
          curR: makeArray(Float32Array, msg.curR, c), curG: makeArray(Float32Array, msg.curG, c),
          curB: makeArray(Float32Array, msg.curB, c), fromSize: makeArray(Float32Array, msg.fromSize, c),
          toSize: makeArray(Float32Array, msg.toSize, c), curSize: makeArray(Float32Array, msg.curSize, c),
          fromAlpha: makeArray(Float32Array, msg.fromAlpha, c), toAlpha: makeArray(Float32Array, msg.toAlpha, c),
          curAlpha: makeArray(Float32Array, msg.curAlpha, c),
          transitionElapsed: Math.max(0, finiteOr(msg.transitionElapsed, 0)),
          transitionActive: !!msg.transitionActive,
          rngState: (finiteOr(msg.rngState, 987654321) >>> 0) || 987654321,
          time: finiteOr(msg.time, 0),
          shocks: msg.shocks && msg.shocks.length >= C.shockSlots * 4
            ? new Float32Array(msg.shocks) : new Float32Array(C.shockSlots * 4)
        };
        staging = new Float32Array(c * C.stride);
        accum = 0;
        outputPool.length = 0;
        packVertex();
        emitFrame();
      } else if (msg.type === 'recycle' && msg.buffer instanceof ArrayBuffer && staging) {
        if (msg.buffer.byteLength === staging.byteLength && outputPool.length < 3) {
          outputPool.push(msg.buffer);
        }
      } else if (msg.type === 'explode' && st) {
        triggerExp(msg);
      } else if (msg.type === 'shock' && st) {
        spawnShock(msg.x, msg.y, msg.strength);
      } else if (msg.type === 'resize' && st) {
        var newWidth = Math.max(0, finiteOr(msg.width, st.width));
        var newHeight = Math.max(0, finiteOr(msg.height, st.height));
        var scaleX = st.width > 0 ? newWidth / st.width : 1;
        var scaleY = st.height > 0 ? newHeight / st.height : 1;
        var hx = new Float32Array(msg.homeX || st.homeX);
        var hy = new Float32Array(msg.homeY || st.homeY);
        var ha = new Float32Array(msg.toAlpha || st.toAlpha);
        if (hx.length < st.count || hy.length < st.count || ha.length < st.count) return;
        st.width = newWidth; st.height = newHeight;
        for (var i = 0; i < st.count; i++) {
          st.x[i] *= scaleX; st.y[i] *= scaleY;
          st.homeX[i] = hx[i]; st.homeY[i] = hy[i];
          st.pendingHomeX[i] = hx[i]; st.pendingHomeY[i] = hy[i];
          st.homeAssigned[i] = 1; st.assignDelay[i] = 0;
          if (st.transitionActive) {
            // Restart the active visual interpolation from its current appearance.
            st.fromR[i] = st.curR[i]; st.fromG[i] = st.curG[i]; st.fromB[i] = st.curB[i];
            st.fromSize[i] = st.curSize[i]; st.fromAlpha[i] = st.curAlpha[i];
            st.toAlpha[i] = ha[i];
          } else {
            st.fromAlpha[i] = ha[i]; st.toAlpha[i] = ha[i]; st.curAlpha[i] = ha[i];
          }
        }
        if (st.transitionActive) st.transitionElapsed = 0;
      } else if (msg.type === 'step' && st) {
        var frameDt = Number.isFinite(msg.dtSec) ? Math.max(0, msg.dtSec) : 0;
        accum = Math.min(accum + frameDt, C.fixedDt * C.maxSteps);
        var cfg = msg.physics || msg;
        var steps = 0;
        while (accum >= C.fixedDt && steps < C.maxSteps) {
          stepSub(C.fixedDt, msg, cfg);
          accum -= C.fixedDt;
          steps++;
        }
        packVertex();
        emitFrame();
      }
    };
  `;
}
