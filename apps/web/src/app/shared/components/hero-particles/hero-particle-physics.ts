/**
 * Real-time particle physics solver for HeroParticlesComponent.
 *
 * Implements:
 * - Fixed timestep accumulator (dt = 1/120 s, clamped max 5 substeps/frame)
 * - Semi-implicit (symplectic) Euler integration with per-particle mass (1 ± 10%)
 * - Softened Coulomb / Rutherford repulsion: F = k*Q / (r^2 + eps^2) * r_hat (r < R_cut)
 * - Gaussian pointer momentum transfer (wind): dv = alpha * v_pointer * exp(-r^2 / 2*sigma^2)
 * - Underdamped restoring spring (zeta ~ 0.44, attenuated to 15% inside R_cut)
 * - Stokes + quadratic fluid drag
 * - Langevin thermal Brownian jitter boosted when scattered
 * - Boundary restitution (e = 0.5) & Rayleigh velocity-scattering blue/cyan shift
 * - Ambient divergence-free "breathing" flow so the resting icon is never dead still
 * - Press-and-hold vortex (pull + swirl + soft core push) around the pointer
 * - Travelling click/tap shockwave rings (up to 4 concurrent)
 * - Scroll dissolve: weaker springs + lift/drift as the hero scrolls out of view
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
/** [x, y, r, g, b, alpha, size, glow, vx, vy] — velocity feeds the streak shader. */
export const VERTEX_STRIDE_FLOATS = 10;

/** Ambient breathing flow: stream-function force field sampled at each particle's home. */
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

/** Worker offload threshold per specification ("If N > 20k, move the update to a Web Worker"). */
export const WORKER_PARTICLE_THRESHOLD = 20000;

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
  /** Simulation clock in seconds (drives the ambient flow). Optional for back-compat. */
  time?: number;
  /** Shock wave slots, 4 floats each: [x, y, age, strength]. strength <= 0 means free. */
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

/**
 * Pure Rutherford hyperbolic deflection prediction helper:
 *   b0 = (k * Q * q) / (m * v^2),   tan(theta / 2) = b0 / b  =>  theta = 2 * atan(b0 / b)
 */
export function computeExpectedRutherfordDeflection(
  coulombKQ: number,
  chargeQ: number,
  mass: number,
  speed: number,
  impactParameterB: number
): number {
  const safeDenom = Math.max(1e-9, mass * speed * speed);
  const b0 = (coulombKQ * chargeQ) / safeDenom;
  return 2 * Math.atan2(b0, Math.max(1e-9, impactParameterB));
}

/**
 * Integrates one isolated softened-Coulomb scattering event with the exact
 * fixed-timestep symplectic Euler kernel for Rutherford trajectory verification.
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
  const m = params.mass ?? 1.0;
  const invM = 1 / m;
  const kQ = params.coulombKQ ?? PHYSICS_COULOMB_KQ;
  const epsSq = (params.plummerEps ?? PHYSICS_PLUMMER_EPS_PX) ** 2;
  const dt = params.dt ?? PHYSICS_FIXED_DT;
  const totalSteps = params.steps ?? 900;

  let x = params.startX;
  let y = params.impactB;
  let vx = params.speedVx;
  let vy = 0;

  for (let s = 0; s < totalSteps; s++) {
    const distSq = x * x + y * y;
    const denom = distSq + epsSq;
    const r = Math.sqrt(distSq);
    const invR = r > 1e-6 ? 1 / r : 0;
    const fMag = kQ / denom;
    const ax = fMag * (x * invR) * invM;
    const ay = fMag * (y * invR) * invM;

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

const SHOCK_SCRATCH = new Float64Array(PHYSICS_SHOCK_SLOTS * 6);

/**
 * Launches a travelling shock ring from (x, y) plus a small radial kick to nearby dots.
 * `strength` scales both (1 = tap, ~2 = release burst after a long hold).
 */
export function spawnShockwave(
  state: ParticleSimulationBuffers,
  x: number,
  y: number,
  strength = 1
): void {
  if (!state.shocks) {
    state.shocks = new Float32Array(PHYSICS_SHOCK_SLOTS * 4);
  }
  const shocks = state.shocks;
  let slot = 0;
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
  const sb = slot * 4;
  shocks[sb] = x;
  shocks[sb + 1] = y;
  shocks[sb + 2] = 0;
  shocks[sb + 3] = strength;

  const kickR = PHYSICS_SHOCK_KICK_RADIUS_PX;
  const kickRangeSq = kickR * kickR * 16;
  for (let i = 0; i < state.count; i++) {
    const dx = state.x[i] - x;
    const dy = state.y[i] - y;
    const distSq = dx * dx + dy * dy;
    if (distSq > kickRangeSq) {
      continue;
    }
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
    const kick = PHYSICS_SHOCK_KICK_SPEED * strength * Math.exp(-dist / kickR) * Math.sqrt(state.invMass[i]);
    state.vx[i] += ux * kick;
    state.vy[i] += uy * kick;
  }
}

/**
 * Runs one fixed-timestep (dt) semi-implicit Euler physics substep over the flat buffers.
 */
export function stepParticlePhysicsSubstep(
  state: ParticleSimulationBuffers,
  input: PhysicsStepInput
): void {
  const count = state.count;
  const dt = input.dt;
  const width = state.width;
  const height = state.height;

  const rCut = input.rCut ?? PHYSICS_REPULSION_RADIUS_PX;
  const rCutSq = rCut * rCut;
  const epsSq = (input.plummerEps ?? PHYSICS_PLUMMER_EPS_PX) ** 2;
  const kQ = input.coulombKQ ?? PHYSICS_COULOMB_KQ;
  const baseKs = input.springKs ?? PHYSICS_SPRING_KS;
  const zeta = input.dampingRatio ?? PHYSICS_DAMPING_RATIO;
  const gamma = input.stokesGamma ?? PHYSICS_STOKES_GAMMA;
  const quadCoeff = input.quadDrag ?? PHYSICS_QUAD_DRAG;

  const pActive = input.pointerActive;
  const px = input.pointerX;
  const py = input.pointerY;
  const pVx = input.pointerVx;
  const pVy = input.pointerVy;
  const invTwoSigmaSq = 1 / (2 * PHYSICS_WIND_SIGMA_PX * PHYSICS_WIND_SIGMA_PX);
  const windStepFactor = Math.min(0.45, PHYSICS_WIND_RATE * dt);

  const thermalIdleSigma = input.enableThermal ? Math.sqrt(2 * PHYSICS_THERMAL_DIFFUSION * dt) : 0;
  const margin = PHYSICS_BOUNDARY_MARGIN_PX;
  const maxX = Math.max(margin + 1, width - margin);
  const maxY = Math.max(margin + 1, height - margin);
  const e = PHYSICS_BOUNDARY_RESTITUTION;

  const press = input.pointerPress ?? 0;
  const pressing = press > 0.001;
  const disperse = input.disperse ?? 0;
  const dispersing = disperse > 0.001;
  const ambientAmp = (input.ambient ?? 0) * PHYSICS_AMBIENT_FORCE;
  const time = (state.time ?? 0) + dt;
  state.time = time;
  const ambPhaseX = PHYSICS_AMBIENT_WX * time;
  const ambPhaseY = PHYSICS_AMBIENT_WY * time;
  const springScale = 1 - PHYSICS_DISPERSE_SPRING_LOSS * disperse;
  const cursorRangeSq = pressing
    ? Math.max(rCutSq, PHYSICS_VORTEX_RANGE_PX * PHYSICS_VORTEX_RANGE_PX)
    : rCutSq;
  const invTwoVortexSigmaSq = 1 / (2 * PHYSICS_VORTEX_SIGMA_PX * PHYSICS_VORTEX_SIGMA_PX);
  const invTwoCoreSigmaSq = 1 / (2 * PHYSICS_VORTEX_CORE_SIGMA_PX * PHYSICS_VORTEX_CORE_SIGMA_PX);

  // Advance shock rings and cache the active ones: [x, y, radius, force, loSq, hiSq]
  let nWaves = 0;
  const shocks = state.shocks;
  if (shocks) {
    const shockBand = PHYSICS_SHOCK_WIDTH_PX * 2.4;
    for (let k = 0; k < PHYSICS_SHOCK_SLOTS; k++) {
      const b = k * 4;
      const strength = shocks[b + 3];
      if (strength <= 0) {
        continue;
      }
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
      SHOCK_SCRATCH[o + 3] = strength * PHYSICS_SHOCK_FORCE * Math.exp(-radius / PHYSICS_SHOCK_DECAY_PX);
      SHOCK_SCRATCH[o + 4] = lo * lo;
      SHOCK_SCRATCH[o + 5] = hi * hi;
      nWaves++;
    }
  }

  // Advance slide transition staggered home assignments & color interpolation
  if (state.transitionActive) {
    state.transitionElapsed += dt;
    const elapsed = state.transitionElapsed;
    const appearT = Math.min(1, elapsed / TRANSITION_APPEARANCE_SEC);
    // Cubic ease-out for crisp dot tint & opacity settling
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
      state.curAlpha[i] = state.fromAlpha[i] + (state.toAlpha[i] - state.fromAlpha[i]) * appearEase;
    }

    if (!anyPending) {
      state.transitionActive = false;
    }
  }

  let rng = state.rngState >>> 0 || 2463534242;

  for (let i = 0; i < count; i++) {
    let curX = state.x[i];
    let curY = state.y[i];
    let curVx = state.vx[i];
    let curVy = state.vy[i];
    const m = state.mass[i];
    const invM = state.invMass[i];

    let fx = 0;
    let fy = 0;
    let inCursorCut = false;

    // (a) Softened Coulomb / Rutherford cursor repulsion (or press-and-hold vortex)
    // + (b) Gaussian swipe momentum wind
    if (pActive) {
      const dx = curX - px;
      const dy = curY - py;
      const distSq = dx * dx + dy * dy;

      if (distSq < cursorRangeSq) {
        const dist = Math.sqrt(distSq);
        let rHatX: number;
        let rHatY: number;
        if (dist > 0.05) {
          const invD = 1 / dist;
          rHatX = dx * invD;
          rHatY = dy * invD;
        } else {
          const ang = state.phase[i];
          rHatX = Math.cos(ang);
          rHatY = Math.sin(ang);
        }

        if (distSq < rCutSq) {
          inCursorCut = true;
          const fRep = (kQ / (distSq + epsSq)) * (1 - press);
          fx += fRep * rHatX;
          fy += fRep * rHatY;
        }

        if (pressing) {
          const g = Math.exp(-distSq * invTwoVortexSigmaSq);
          const pull = PHYSICS_VORTEX_PULL * press * g;
          const swirl = PHYSICS_VORTEX_SWIRL * press * g;
          const core = PHYSICS_VORTEX_CORE_PUSH * press * Math.exp(-distSq * invTwoCoreSigmaSq);
          fx += -rHatX * pull - rHatY * swirl + rHatX * core;
          fy += -rHatY * pull + rHatX * swirl + rHatY * core;
          if (g > 0.25) {
            inCursorCut = true;
          }
        }
      }

      if (distSq < 9 * PHYSICS_WIND_SIGMA_PX * PHYSICS_WIND_SIGMA_PX) {
        const gauss = Math.exp(-distSq * invTwoSigmaSq);
        const dvScale = windStepFactor * gauss;
        curVx += pVx * dvScale * invM;
        curVy += pVy * dvScale * invM;
      }
    }

    // (b2) Travelling shock rings
    for (let w = 0; w < nWaves; w++) {
      const o = w * 6;
      const sdx = curX - SHOCK_SCRATCH[o];
      const sdy = curY - SHOCK_SCRATCH[o + 1];
      const sDistSq = sdx * sdx + sdy * sdy;
      if (sDistSq >= SHOCK_SCRATCH[o + 4] && sDistSq <= SHOCK_SCRATCH[o + 5]) {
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
    }

    // (b3) Ambient breathing flow (divergence-free, sampled at the dot's home position)
    if (ambientAmp > 0) {
      const aa = PHYSICS_AMBIENT_KX * state.homeX[i] + ambPhaseX;
      const bb = PHYSICS_AMBIENT_KY * state.homeY[i] + ambPhaseY;
      fx += ambientAmp * Math.sin(aa) * Math.cos(bb);
      fy -= ambientAmp * Math.cos(aa) * Math.sin(bb);
    }

    // (b4) Scroll dissolve: lift + sideways drift, weighted per dot by its phase
    if (dispersing) {
      const ph = state.phase[i];
      fy -= disperse * PHYSICS_DISPERSE_LIFT * (0.5 + 0.5 * Math.sin(ph * 3));
      fx += disperse * PHYSICS_DISPERSE_DRIFT * Math.cos(ph);
    }

    // (c) Underdamped restoring spring to home (scaled to 15% inside R_cut so dots scatter cleanly first)
    const dispX = curX - state.homeX[i];
    const dispY = curY - state.homeY[i];
    const effectiveKs =
      (inCursorCut ? baseKs * PHYSICS_SPRING_ACTIVE_CURSOR_SCALE : baseKs) * springScale;
    const omega0 = Math.sqrt(effectiveKs * invM);
    const dampCoeff = 2 * zeta * m * omega0;

    fx += -effectiveKs * dispX - dampCoeff * curVx;
    fy += -effectiveKs * dispY - dampCoeff * curVy;

    // (d) Stokes linear drag + quadratic high-speed fluid drag
    const speed = Math.hypot(curVx, curVy);
    const dragFactor = gamma + quadCoeff * speed;
    fx += -dragFactor * curVx;
    fy += -dragFactor * curVy;

    // Semi-implicit Euler velocity update
    curVx += fx * invM * dt;
    curVy += fy * invM * dt;

    // (e) Langevin Brownian thermal jitter (0.1–0.3 px idle, boosted 2.5x while scattered)
    let jx = 0;
    let jy = 0;
    if (thermalIdleSigma > 0) {
      // Fast inline XORshift32 Gaussian approx (sum of 3 centered uniforms -> unit variance)
      rng ^= rng << 13;
      rng ^= rng >>> 17;
      rng ^= rng << 5;
      const u1 = ((rng >>> 0) & 0xffff) / 65536;
      const u2 = ((rng >>> 16) & 0xffff) / 65536;
      rng ^= rng << 13;
      rng ^= rng >>> 17;
      rng ^= rng << 5;
      const u3 = ((rng >>> 0) & 0xffff) / 65536;
      const u4 = ((rng >>> 16) & 0xffff) / 65536;

      // Irwin-Hall fast normal approximations (~mean 0, std ~1)
      const nX = (u1 + u2 - 1) * 2.4495;
      const nY = (u3 + u4 - 1) * 2.4495;

      const scattered = dispX * dispX + dispY * dispY > 25 || speed > 85;
      const sigma = scattered ? thermalIdleSigma * PHYSICS_SCATTER_THERMAL_BOOST : thermalIdleSigma;
      jx = sigma * nX;
      jy = sigma * nY;
    }

    // Position step
    curX += curVx * dt + jx;
    curY += curVy * dt + jy;

    // (f) Glass card boundary reflections (restitution e = 0.5)
    if (curX < margin) {
      curX = margin;
      if (curVx < 0) curVx = -e * curVx;
    } else if (curX > maxX) {
      curX = maxX;
      if (curVx > 0) curVx = -e * curVx;
    }

    if (curY < margin) {
      curY = margin;
      if (curVy < 0) curVy = -e * curVy;
    } else if (curY > maxY) {
      curY = maxY;
      if (curVy > 0) curVy = -e * curVy;
    }

    state.x[i] = curX;
    state.y[i] = curY;
    state.vx[i] = curVx;
    state.vy[i] = curVy;
  }

  state.rngState = rng;
}

/**
 * Triggers the slide transition explosion impulse (v0 proportional to 1 / sqrt(m))
 * and schedules staggered radial wave assignment of the next icon's home positions.
 */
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

    // Outward radial explosion velocity: v0 scaled by 1 / sqrt(m)
    rng ^= rng << 13;
    rng ^= rng >>> 17;
    rng ^= rng << 5;
    const jitterRand = ((rng >>> 0) & 0xffff) / 65536;
    const invSqrtM = Math.sqrt(state.invMass[i]);
    const burstMag = TRANSITION_EXPLOSION_SPEED * (0.55 + 0.7 * jitterRand) * invSqrtM;

    let ux: number;
    let uy: number;
    if (dist > 1) {
      ux = dx / dist;
      uy = dy / dist;
    } else {
      const ang = state.phase[i];
      ux = Math.cos(ang);
      uy = Math.sin(ang);
    }

    // Subtle tangential swirl blended into outward radial vector for liquid flow
    const spin = (i & 1) === 0 ? 0.22 : -0.22;
    state.vx[i] += (ux - uy * spin) * burstMag;
    state.vy[i] += (uy + ux * spin) * burstMag;
  }

  state.rngState = rng;
  state.transitionElapsed = 0;
  state.transitionActive = true;
}

/**
 * Packs simulation state into interleaved GPU buffer
 * `[x, y, r, g, b, alpha, size, glow, vx, vy]`.
 *
 * Fast dots shift toward a saturated electric blue (not a lighter cyan: brightening toward white
 * makes dots vanish on a light page) and gain halo energy up to 1.6x.
 */
export function packRenderVertexStaging(
  state: ParticleSimulationBuffers,
  outStaging: Float32Array
): void {
  const count = state.count;
  const invVMax = 1 / RAYLEIGH_V_MAX;

  for (let i = 0; i < count; i++) {
    const base = i * VERTEX_STRIDE_FLOATS;
    const speed = Math.hypot(state.vx[i], state.vy[i]);
    const s = speed > 18 ? Math.min(1, speed * invVMax) : 0;

    let r = state.curR[i];
    let g = state.curG[i];
    let b = state.curB[i];
    let glow = 1.0;

    if (s > 0.01) {
      const tintMix = s * 0.55;
      r = r + (0.08 - r) * tintMix;
      g = g + (0.5 - g) * tintMix;
      b = b + (1.0 - b) * tintMix;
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
 * Generates an inline Web Worker script implementing the identical physics formulas
 * using pure self-contained JS (safe under production bundler minification)
 * so scenes with N > 20,000 particles execute physics simulation off the main thread.
 */
export function createParticlePhysicsWorkerSource(): string {
  return `
    var st = null;
    var staging = null;
    var accum = 0;

    var FIXED_DT = ${PHYSICS_FIXED_DT};
    var MAX_STEPS = ${PHYSICS_MAX_STEPS};
    var R_CUT = ${PHYSICS_REPULSION_RADIUS_PX};
    var R_CUT_SQ = R_CUT * R_CUT;
    var EPS_SQ = ${PHYSICS_PLUMMER_EPS_PX * PHYSICS_PLUMMER_EPS_PX};
    var KQ = ${PHYSICS_COULOMB_KQ};
    var INV_TWO_SIGMA_SQ = ${1 / (2 * PHYSICS_WIND_SIGMA_PX * PHYSICS_WIND_SIGMA_PX)};
    var WIND_RANGE_SQ = ${9 * PHYSICS_WIND_SIGMA_PX * PHYSICS_WIND_SIGMA_PX};
    var WIND_RATE = ${PHYSICS_WIND_RATE};
    var BASE_KS = ${PHYSICS_SPRING_KS};
    var CURSOR_KS_SCALE = ${PHYSICS_SPRING_ACTIVE_CURSOR_SCALE};
    var ZETA = ${PHYSICS_DAMPING_RATIO};
    var GAMMA = ${PHYSICS_STOKES_GAMMA};
    var QUAD_COEFF = ${PHYSICS_QUAD_DRAG};
    var THERMAL_DIFFUSION = ${PHYSICS_THERMAL_DIFFUSION};
    var SCATTER_THERMAL_BOOST = ${PHYSICS_SCATTER_THERMAL_BOOST};
    var RESTITUTION = ${PHYSICS_BOUNDARY_RESTITUTION};
    var MARGIN = ${PHYSICS_BOUNDARY_MARGIN_PX};
    var RADIAL_STAGGER_SEC = ${TRANSITION_RADIAL_STAGGER_SEC};
    var EXPLOSION_SPEED = ${TRANSITION_EXPLOSION_SPEED};
    var APPEAR_SEC = ${TRANSITION_APPEARANCE_SEC};
    var INV_V_MAX = ${1 / RAYLEIGH_V_MAX};
    var STRIDE = ${VERTEX_STRIDE_FLOATS};
    var AMB_FORCE = ${PHYSICS_AMBIENT_FORCE};
    var AMB_KX = ${PHYSICS_AMBIENT_KX};
    var AMB_KY = ${PHYSICS_AMBIENT_KY};
    var AMB_WX = ${PHYSICS_AMBIENT_WX};
    var AMB_WY = ${PHYSICS_AMBIENT_WY};
    var VORTEX_RANGE_SQ = ${PHYSICS_VORTEX_RANGE_PX * PHYSICS_VORTEX_RANGE_PX};
    var INV_TWO_VORTEX_SIGMA_SQ = ${1 / (2 * PHYSICS_VORTEX_SIGMA_PX * PHYSICS_VORTEX_SIGMA_PX)};
    var INV_TWO_CORE_SIGMA_SQ = ${1 / (2 * PHYSICS_VORTEX_CORE_SIGMA_PX * PHYSICS_VORTEX_CORE_SIGMA_PX)};
    var VORTEX_PULL = ${PHYSICS_VORTEX_PULL};
    var VORTEX_SWIRL = ${PHYSICS_VORTEX_SWIRL};
    var VORTEX_CORE_PUSH = ${PHYSICS_VORTEX_CORE_PUSH};
    var SHOCK_SLOTS = ${PHYSICS_SHOCK_SLOTS};
    var SHOCK_SPEED = ${PHYSICS_SHOCK_SPEED};
    var SHOCK_WIDTH = ${PHYSICS_SHOCK_WIDTH_PX};
    var SHOCK_FORCE = ${PHYSICS_SHOCK_FORCE};
    var SHOCK_DECAY = ${PHYSICS_SHOCK_DECAY_PX};
    var SHOCK_MAX_R = ${PHYSICS_SHOCK_MAX_RADIUS_PX};
    var SHOCK_KICK_SPEED = ${PHYSICS_SHOCK_KICK_SPEED};
    var SHOCK_KICK_R = ${PHYSICS_SHOCK_KICK_RADIUS_PX};
    var DISPERSE_LIFT = ${PHYSICS_DISPERSE_LIFT};
    var DISPERSE_DRIFT = ${PHYSICS_DISPERSE_DRIFT};
    var DISPERSE_SPRING_LOSS = ${PHYSICS_DISPERSE_SPRING_LOSS};
    var SHOCK_SCRATCH = new Float64Array(SHOCK_SLOTS * 6);

    function spawnShock(x, y, strength) {
      if (!st.shocks) st.shocks = new Float32Array(SHOCK_SLOTS * 4);
      var shocks = st.shocks;
      var slot = 0;
      var oldestAge = -1;
      for (var k = 0; k < SHOCK_SLOTS; k++) {
        var b = k * 4;
        if (shocks[b + 3] <= 0) { slot = k; break; }
        if (shocks[b + 2] > oldestAge) { oldestAge = shocks[b + 2]; slot = k; }
      }
      var sb = slot * 4;
      shocks[sb] = x; shocks[sb + 1] = y; shocks[sb + 2] = 0; shocks[sb + 3] = strength;

      var kickRangeSq = SHOCK_KICK_R * SHOCK_KICK_R * 16;
      for (var i = 0; i < st.count; i++) {
        var dx = st.x[i] - x;
        var dy = st.y[i] - y;
        var distSq = dx * dx + dy * dy;
        if (distSq > kickRangeSq) continue;
        var dist = Math.sqrt(distSq);
        var ux, uy;
        if (dist > 0.05) { ux = dx / dist; uy = dy / dist; }
        else { ux = Math.cos(st.phase[i]); uy = Math.sin(st.phase[i]); }
        var kick = SHOCK_KICK_SPEED * strength * Math.exp(-dist / SHOCK_KICK_R) * Math.sqrt(st.invMass[i]);
        st.vx[i] += ux * kick;
        st.vy[i] += uy * kick;
      }
    }

    function stepSub(dt, pActive, px, py, pVx, pVy, press, ambient, disperse) {
      var count = st.count;
      var maxX = Math.max(MARGIN + 1, st.width - MARGIN);
      var maxY = Math.max(MARGIN + 1, st.height - MARGIN);
      var windStepFactor = Math.min(0.45, WIND_RATE * dt);
      var thermalIdleSigma = Math.sqrt(2 * THERMAL_DIFFUSION * dt);

      var pressing = press > 0.001;
      var dispersing = disperse > 0.001;
      var ambientAmp = ambient * AMB_FORCE;
      var time = (st.time || 0) + dt;
      st.time = time;
      var ambPhaseX = AMB_WX * time;
      var ambPhaseY = AMB_WY * time;
      var springScale = 1 - DISPERSE_SPRING_LOSS * disperse;
      var cursorRangeSq = pressing ? Math.max(R_CUT_SQ, VORTEX_RANGE_SQ) : R_CUT_SQ;

      var nWaves = 0;
      var shocks = st.shocks;
      if (shocks) {
        var shockBand = SHOCK_WIDTH * 2.4;
        for (var k = 0; k < SHOCK_SLOTS; k++) {
          var sb = k * 4;
          var strength = shocks[sb + 3];
          if (strength <= 0) continue;
          var age = shocks[sb + 2] + dt;
          shocks[sb + 2] = age;
          var radius = SHOCK_SPEED * age;
          if (radius > SHOCK_MAX_R) { shocks[sb + 3] = 0; continue; }
          var so = nWaves * 6;
          var lo = Math.max(0, radius - shockBand);
          var hi = radius + shockBand;
          SHOCK_SCRATCH[so] = shocks[sb];
          SHOCK_SCRATCH[so + 1] = shocks[sb + 1];
          SHOCK_SCRATCH[so + 2] = radius;
          SHOCK_SCRATCH[so + 3] = strength * SHOCK_FORCE * Math.exp(-radius / SHOCK_DECAY);
          SHOCK_SCRATCH[so + 4] = lo * lo;
          SHOCK_SCRATCH[so + 5] = hi * hi;
          nWaves++;
        }
      }

      if (st.transitionActive) {
        st.transitionElapsed += dt;
        var elapsed = st.transitionElapsed;
        var appearT = Math.min(1, elapsed / APPEAR_SEC);
        var appearEase = 1 - Math.pow(1 - appearT, 3);
        var anyPending = appearT < 1;

        for (var i = 0; i < count; i++) {
          if (st.homeAssigned[i] === 0) {
            if (elapsed >= st.assignDelay[i]) {
              st.homeX[i] = st.pendingHomeX[i];
              st.homeY[i] = st.pendingHomeY[i];
              st.homeAssigned[i] = 1;
            } else {
              anyPending = true;
            }
          }
          st.curR[i] = st.fromR[i] + (st.toR[i] - st.fromR[i]) * appearEase;
          st.curG[i] = st.fromG[i] + (st.toG[i] - st.fromG[i]) * appearEase;
          st.curB[i] = st.fromB[i] + (st.toB[i] - st.fromB[i]) * appearEase;
          st.curSize[i] = st.fromSize[i] + (st.toSize[i] - st.fromSize[i]) * appearEase;
          st.curAlpha[i] = st.fromAlpha[i] + (st.toAlpha[i] - st.fromAlpha[i]) * appearEase;
        }
        if (!anyPending) {
          st.transitionActive = false;
        }
      }

      var rng = (st.rngState >>> 0) || 2463534242;

      for (var i = 0; i < count; i++) {
        var curX = st.x[i];
        var curY = st.y[i];
        var curVx = st.vx[i];
        var curVy = st.vy[i];
        var m = st.mass[i];
        var invM = st.invMass[i];

        var fx = 0;
        var fy = 0;
        var inCursorCut = false;

        if (pActive) {
          var dx = curX - px;
          var dy = curY - py;
          var distSq = dx * dx + dy * dy;

          if (distSq < cursorRangeSq) {
            var dist = Math.sqrt(distSq);
            var rHatX, rHatY;
            if (dist > 0.05) {
              var invD = 1 / dist;
              rHatX = dx * invD;
              rHatY = dy * invD;
            } else {
              var ang = st.phase[i];
              rHatX = Math.cos(ang);
              rHatY = Math.sin(ang);
            }

            if (distSq < R_CUT_SQ) {
              inCursorCut = true;
              var fRep = (KQ / (distSq + EPS_SQ)) * (1 - press);
              fx += fRep * rHatX;
              fy += fRep * rHatY;
            }

            if (pressing) {
              var g = Math.exp(-distSq * INV_TWO_VORTEX_SIGMA_SQ);
              var pull = VORTEX_PULL * press * g;
              var swirl = VORTEX_SWIRL * press * g;
              var core = VORTEX_CORE_PUSH * press * Math.exp(-distSq * INV_TWO_CORE_SIGMA_SQ);
              fx += -rHatX * pull - rHatY * swirl + rHatX * core;
              fy += -rHatY * pull + rHatX * swirl + rHatY * core;
              if (g > 0.25) inCursorCut = true;
            }
          }

          if (distSq < WIND_RANGE_SQ) {
            var gauss = Math.exp(-distSq * INV_TWO_SIGMA_SQ);
            var dvScale = windStepFactor * gauss;
            curVx += pVx * dvScale * invM;
            curVy += pVy * dvScale * invM;
          }
        }

        for (var w = 0; w < nWaves; w++) {
          var wo = w * 6;
          var sdx = curX - SHOCK_SCRATCH[wo];
          var sdy = curY - SHOCK_SCRATCH[wo + 1];
          var sDistSq = sdx * sdx + sdy * sdy;
          if (sDistSq >= SHOCK_SCRATCH[wo + 4] && sDistSq <= SHOCK_SCRATCH[wo + 5]) {
            var sDist = Math.sqrt(sDistSq);
            var band = (sDist - SHOCK_SCRATCH[wo + 2]) / SHOCK_WIDTH;
            var samp = SHOCK_SCRATCH[wo + 3] * Math.exp(-band * band);
            if (sDist > 0.05) {
              var invS = 1 / sDist;
              fx += sdx * invS * samp;
              fy += sdy * invS * samp;
            } else {
              fx += Math.cos(st.phase[i]) * samp;
              fy += Math.sin(st.phase[i]) * samp;
            }
          }
        }

        if (ambientAmp > 0) {
          var aa = AMB_KX * st.homeX[i] + ambPhaseX;
          var bb = AMB_KY * st.homeY[i] + ambPhaseY;
          fx += ambientAmp * Math.sin(aa) * Math.cos(bb);
          fy -= ambientAmp * Math.cos(aa) * Math.sin(bb);
        }

        if (dispersing) {
          var ph = st.phase[i];
          fy -= disperse * DISPERSE_LIFT * (0.5 + 0.5 * Math.sin(ph * 3));
          fx += disperse * DISPERSE_DRIFT * Math.cos(ph);
        }

        var dispX = curX - st.homeX[i];
        var dispY = curY - st.homeY[i];
        var effKs = (inCursorCut ? BASE_KS * CURSOR_KS_SCALE : BASE_KS) * springScale;
        var omega0 = Math.sqrt(effKs * invM);
        var dampCoeff = 2 * ZETA * m * omega0;

        fx += -effKs * dispX - dampCoeff * curVx;
        fy += -effKs * dispY - dampCoeff * curVy;

        var speed = Math.hypot(curVx, curVy);
        var dragFactor = GAMMA + QUAD_COEFF * speed;
        fx += -dragFactor * curVx;
        fy += -dragFactor * curVy;

        curVx += fx * invM * dt;
        curVy += fy * invM * dt;

        rng ^= rng << 13; rng ^= rng >>> 17; rng ^= rng << 5;
        var u1 = ((rng >>> 0) & 0xffff) / 65536;
        var u2 = ((rng >>> 16) & 0xffff) / 65536;
        rng ^= rng << 13; rng ^= rng >>> 17; rng ^= rng << 5;
        var u3 = ((rng >>> 0) & 0xffff) / 65536;
        var u4 = ((rng >>> 16) & 0xffff) / 65536;

        var nX = (u1 + u2 - 1) * 2.4495;
        var nY = (u3 + u4 - 1) * 2.4495;
        var scattered = dispX * dispX + dispY * dispY > 25 || speed > 85;
        var sigma = scattered ? thermalIdleSigma * SCATTER_THERMAL_BOOST : thermalIdleSigma;

        curX += curVx * dt + sigma * nX;
        curY += curVy * dt + sigma * nY;

        if (curX < MARGIN) {
          curX = MARGIN;
          if (curVx < 0) curVx = -RESTITUTION * curVx;
        } else if (curX > maxX) {
          curX = maxX;
          if (curVx > 0) curVx = -RESTITUTION * curVx;
        }
        if (curY < MARGIN) {
          curY = MARGIN;
          if (curVy < 0) curVy = -RESTITUTION * curVy;
        } else if (curY > maxY) {
          curY = maxY;
          if (curVy > 0) curVy = -RESTITUTION * curVy;
        }

        st.x[i] = curX;
        st.y[i] = curY;
        st.vx[i] = curVx;
        st.vy[i] = curVy;
      }
      st.rngState = rng;
    }

    function triggerExp(toX, toY, toR, toG, toB, toSize, toAlpha, geomCount) {
      var count = st.count;
      var cx = st.width * 0.5;
      var cy = st.height * 0.5;
      var maxRadius = Math.max(80, Math.hypot(cx, cy) * 0.68);
      var rng = (st.rngState >>> 0) || 135792468;

      for (var i = 0; i < count; i++) {
        var targetIdx = i % geomCount;
        var isVisible = i < geomCount;
        st.pendingHomeX[i] = toX[targetIdx];
        st.pendingHomeY[i] = toY[targetIdx];
        st.homeAssigned[i] = 0;

        var dx = st.x[i] - cx;
        var dy = st.y[i] - cy;
        var dist = Math.hypot(dx, dy);
        var normDist = Math.min(1, dist / maxRadius);
        st.assignDelay[i] = normDist * RADIAL_STAGGER_SEC;

        st.fromR[i] = st.curR[i];
        st.fromG[i] = st.curG[i];
        st.fromB[i] = st.curB[i];
        st.fromSize[i] = st.curSize[i];
        st.fromAlpha[i] = st.curAlpha[i];

        st.toR[i] = toR[targetIdx];
        st.toG[i] = toG[targetIdx];
        st.toB[i] = toB[targetIdx];
        st.toSize[i] = toSize[targetIdx];
        st.toAlpha[i] = isVisible ? toAlpha[targetIdx] : 0;

        rng ^= rng << 13; rng ^= rng >>> 17; rng ^= rng << 5;
        var jr = ((rng >>> 0) & 0xffff) / 65536;
        var invSqrtM = Math.sqrt(st.invMass[i]);
        var burstMag = EXPLOSION_SPEED * (0.55 + 0.7 * jr) * invSqrtM;

        var ux, uy;
        if (dist > 1) {
          ux = dx / dist;
          uy = dy / dist;
        } else {
          var ang = st.phase[i];
          ux = Math.cos(ang);
          uy = Math.sin(ang);
        }
        var spin = (i & 1) === 0 ? 0.22 : -0.22;
        st.vx[i] += (ux - uy * spin) * burstMag;
        st.vy[i] += (uy + ux * spin) * burstMag;
      }
      st.rngState = rng;
      st.transitionElapsed = 0;
      st.transitionActive = true;
    }

    function packVertex() {
      var count = st.count;
      for (var i = 0; i < count; i++) {
        var base = i * STRIDE;
        var speed = Math.hypot(st.vx[i], st.vy[i]);
        var s = speed > 18 ? Math.min(1, speed * INV_V_MAX) : 0;
        var r = st.curR[i];
        var g = st.curG[i];
        var b = st.curB[i];
        var glow = 1.0;

        if (s > 0.01) {
          var tintMix = s * 0.55;
          r = r + (0.08 - r) * tintMix;
          g = g + (0.5 - g) * tintMix;
          b = b + (1.0 - b) * tintMix;
          glow = 1 + 0.6 * s;
        }

        staging[base] = st.x[i];
        staging[base + 1] = st.y[i];
        staging[base + 2] = r;
        staging[base + 3] = g;
        staging[base + 4] = b;
        staging[base + 5] = st.curAlpha[i];
        staging[base + 6] = st.curSize[i];
        staging[base + 7] = glow;
        staging[base + 8] = st.vx[i];
        staging[base + 9] = st.vy[i];
      }
    }

    self.onmessage = function(e) {
      var msg = e.data;
      if (msg.type === 'init') {
        var c = msg.count;
        st = {
          count: c,
          width: msg.width,
          height: msg.height,
          x: new Float32Array(msg.x),
          y: new Float32Array(msg.y),
          vx: new Float32Array(msg.vx),
          vy: new Float32Array(msg.vy),
          mass: new Float32Array(msg.mass),
          invMass: new Float32Array(msg.invMass),
          homeX: new Float32Array(msg.homeX),
          homeY: new Float32Array(msg.homeY),
          pendingHomeX: new Float32Array(msg.pendingHomeX),
          pendingHomeY: new Float32Array(msg.pendingHomeY),
          homeAssigned: new Uint8Array(msg.homeAssigned),
          assignDelay: new Float32Array(msg.assignDelay),
          phase: new Float32Array(msg.phase),
          fromR: new Float32Array(msg.fromR),
          fromG: new Float32Array(msg.fromG),
          fromB: new Float32Array(msg.fromB),
          toR: new Float32Array(msg.toR),
          toG: new Float32Array(msg.toG),
          toB: new Float32Array(msg.toB),
          curR: new Float32Array(msg.curR),
          curG: new Float32Array(msg.curG),
          curB: new Float32Array(msg.curB),
          fromSize: new Float32Array(msg.fromSize),
          toSize: new Float32Array(msg.toSize),
          curSize: new Float32Array(msg.curSize),
          fromAlpha: new Float32Array(msg.fromAlpha),
          toAlpha: new Float32Array(msg.toAlpha),
          curAlpha: new Float32Array(msg.curAlpha),
          transitionElapsed: 0,
          transitionActive: false,
          rngState: 987654321,
          time: 0,
          shocks: new Float32Array(SHOCK_SLOTS * 4)
        };
        staging = new Float32Array(c * STRIDE);
        accum = 0;
        packVertex();
        var copy = new Float32Array(staging);
        self.postMessage({ type: 'frame', buffer: copy.buffer }, [copy.buffer]);
      } else if (msg.type === 'explode' && st) {
        triggerExp(
          new Float32Array(msg.toX),
          new Float32Array(msg.toY),
          new Float32Array(msg.toR),
          new Float32Array(msg.toG),
          new Float32Array(msg.toB),
          new Float32Array(msg.toSize),
          new Float32Array(msg.toAlpha),
          msg.geomCount
        );
      } else if (msg.type === 'shock' && st) {
        spawnShock(msg.x, msg.y, msg.strength);
      } else if (msg.type === 'resize' && st) {
        var scaleX = st.width > 0 ? msg.width / st.width : 1;
        var scaleY = st.height > 0 ? msg.height / st.height : 1;
        st.width = msg.width;
        st.height = msg.height;
        var hx = new Float32Array(msg.homeX);
        var hy = new Float32Array(msg.homeY);
        var ha = new Float32Array(msg.toAlpha);
        for (var i = 0; i < st.count; i++) {
          st.x[i] *= scaleX;
          st.y[i] *= scaleY;
          st.homeX[i] = hx[i];
          st.homeY[i] = hy[i];
          st.pendingHomeX[i] = hx[i];
          st.pendingHomeY[i] = hy[i];
          st.homeAssigned[i] = 1;
          st.toAlpha[i] = ha[i];
          st.curAlpha[i] = ha[i];
        }
      } else if (msg.type === 'step' && st) {
        accum = Math.min(accum + msg.dtSec, FIXED_DT * MAX_STEPS);
        var steps = 0;
        while (accum >= FIXED_DT && steps < MAX_STEPS) {
          stepSub(FIXED_DT, msg.pointerActive, msg.pointerX, msg.pointerY, msg.pointerVx, msg.pointerVy,
                  msg.pointerPress || 0, msg.ambient || 0, msg.disperse || 0);
          accum -= FIXED_DT;
          steps++;
        }
        packVertex();
        var out = new Float32Array(staging);
        self.postMessage({ type: 'frame', buffer: out.buffer }, [out.buffer]);
      }
    };
  `;
}