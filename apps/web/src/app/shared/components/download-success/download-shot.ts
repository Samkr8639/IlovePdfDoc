/** Physics of the download slam dunk, in stage pixels. Gravity, spin and net drag match the upload hoop. */
export const STAGE = { rimX: 160, rimY: 170, netH: 100 };

const GRAVITY = 1100; // px/s^2
const SPIN = 105; // deg/s
const START = { x: 40, y: 300, apexY: 50 };
const FADE_S = 0.2; // time to vanish once the file is well inside the net

export interface Shot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  spin: number;
  /** Horizontal squeeze while dragging through the net. */
  sx: number;
  opacity: number;
  scored: boolean;
}

/** Launch velocity that peaks at the apex and falls through the middle of the rim. */
export function launch(): Shot {
  const vy = -Math.sqrt(2 * GRAVITY * (START.y - START.apexY));
  const flightTime = -vy / GRAVITY + Math.sqrt((2 * (STAGE.rimY - START.apexY)) / GRAVITY);
  return {
    x: START.x,
    y: START.y,
    vx: (STAGE.rimX - START.x) / flightTime,
    vy,
    rot: -SPIN * flightTime, // upright as it reaches the rim
    spin: SPIN,
    sx: 1,
    opacity: 1,
    scored: false
  };
}

/** Moves the shot forward by dt seconds. Returns 'score' when it drops through the rim. */
export function advance(s: Shot, dt: number): 'score' | null {
  const prevY = s.y;
  s.x += s.vx * dt;
  s.y += s.vy * dt + 0.5 * GRAVITY * dt * dt;
  s.vy += GRAVITY * dt;
  s.rot += s.spin * dt;

  let event: 'score' | null = null;
  if (!s.scored && s.vy > 0 && prevY < STAGE.rimY && s.y >= STAGE.rimY) {
    s.scored = true;
    event = 'score';
  }
  if (!s.scored) return event;

  // dragging through the mesh: slow down and squeeze, then vanish at the bottom
  s.vx *= Math.exp(-7 * dt);
  s.spin *= Math.exp(-3 * dt);
  s.vy *= Math.exp(-5 * dt);
  s.sx += (0.8 - s.sx) * Math.min(1, dt * 12);
  if (s.y >= STAGE.rimY + 25) {
    s.opacity = Math.max(0, s.opacity - dt / FADE_S);
  }
  return event;
}
