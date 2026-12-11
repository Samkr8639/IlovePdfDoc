/** Physics of the download slam dunk, in stage pixels. Gravity, spin and net drag match the upload hoop. */
export const STAGE = { width: 320, height: 400, rimX: 160, rimY: 170, netH: 100, floorY: 340 };

const GRAVITY = 1100; // px/s^2
const SPIN = 105; // deg/s
const HALF_HEIGHT = 45; // half the file art
const START = { x: 40, y: 300, apexY: 50 };
const RESTITUTION = 0.45; // share of speed kept on each floor bounce
const REST_SPEED = 60; // px/s, a slower impact stops the bouncing

export interface Shot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  spin: number;
  /** Horizontal squeeze while dragging through the net. */
  sx: number;
  scored: boolean;
  /** Has touched the floor: it stops tumbling and settles upright. */
  grounded: boolean;
  resting: boolean;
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
    scored: false,
    grounded: false,
    resting: false
  };
}

/** Moves the shot forward by dt seconds and reports what it hit. */
export function advance(s: Shot, dt: number): 'score' | 'bounce' | null {
  if (s.resting) return null;
  const prevY = s.y;
  s.x += s.vx * dt;
  s.y += s.vy * dt + 0.5 * GRAVITY * dt * dt;
  s.vy += GRAVITY * dt;
  s.rot += s.spin * dt;
  const upright = Math.round(s.rot / 360) * 360;
  if (s.grounded) s.rot += (upright - s.rot) * Math.min(1, dt * 12);

  let event: 'score' | 'bounce' | null = null;
  if (!s.scored && s.vy > 0 && prevY < STAGE.rimY && s.y >= STAGE.rimY) {
    s.scored = true;
    event = 'score';
  }
  if (!s.scored) return event;

  s.vx *= Math.exp(-7 * dt);
  s.spin *= Math.exp(-3 * dt);
  const inNet = s.y < STAGE.rimY + STAGE.netH + 6;
  if (inNet) s.vy *= Math.exp(-5 * dt);
  s.sx += ((inNet ? 0.8 : 1) - s.sx) * Math.min(1, dt * 12);

  const restY = STAGE.floorY - HALF_HEIGHT;
  if (s.y >= restY && s.vy > 0) {
    s.y = restY;
    s.grounded = true;
    s.spin = 0;
    if (s.vy < REST_SPEED) {
      s.vy = 0;
      s.resting = true;
      s.sx = 1;
      s.rot = upright;
    } else {
      s.vy = -s.vy * RESTITUTION;
      event = 'bounce';
    }
  }
  return event;
}
