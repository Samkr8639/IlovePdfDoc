import { isPlatformBrowser } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  EventEmitter,
  inject,
  Input,
  NgZone,
  OnDestroy,
  Output,
  PLATFORM_ID,
  signal,
  ViewChild,
} from '@angular/core';
import gsap from 'gsap';
import {
  DESKTOP_PARTICLE_COUNT,
  HERO_PARTICLE_ICONS,
  HeroParticleIconId,
  HeroParticleIconMeta,
  hexToRgbNormalized,
  resolveParticleBudget,
  SampledIconGeometry,
  sampleHeroIcon,
} from './hero-particle-icons';
import {
  createParticlePhysicsWorkerSource,
  packRenderVertexStaging,
  ParticleSimulationBuffers,
  PHYSICS_FIXED_DT,
  PHYSICS_MAX_STEPS,
  spawnShockwave,
  stepParticlePhysicsSubstep,
  triggerSlidePhysicsExplosion,
  VERTEX_STRIDE_FLOATS,
  WORKER_PARTICLE_THRESHOLD,
} from './hero-particle-physics';

export interface HeroSlideTransitionPayload {
  readonly timeline: gsap.core.Timeline;
  readonly nextIndex: number;
  readonly nextMeta: HeroParticleIconMeta;
}

const AUTO_CYCLE_INTERVAL_MS = 4000;
const REDUCED_MOTION_FADE_MS = 240;
const ORB_TRANSITION_SEC = 0.8;

/** Press-and-hold: vortex starts after PRESS_DELAY_MS and ramps in over PRESS_RAMP_MS. */
const PRESS_DELAY_MS = 140;
const PRESS_RAMP_MS = 220;
/** Releases shorter than this are a "tap" shockwave; longer holds release a stronger burst. */
const TAP_MAX_MS = 260;
const TOUCH_TAP_MAX_MS = 300;
const TOUCH_TAP_SLOP_PX = 12;
/** Max parallax shift (px) between the nearest and farthest dot layers at full pointer tilt. */
const PARALLAX_PX = 16;
/** Wrap for the shader clock; the twinkle uses 2 rad/s so this is seamless (2 * 50 * PI = 100 PI). */
const TWINKLE_WRAP_SEC = Math.PI * 50;

/**
 * Instanced-quad particle renderer. Every dot is a quad that can stretch into a capsule along its
 * velocity (streaks) and gets a stable pseudo-random depth from its instance id (parallax,
 * size, softness, bokeh). All per-dot depth data is derived in the shader, so the vertex buffer
 * stays [x, y, r, g, b, a, size, glow, vx, vy].
 */
const VERTEX_SHADER_SOURCE = `#version 300 es
precision highp float;
precision highp int;

in vec2 aCorner;
in vec2 aPosition;
in vec4 aColor;
in float aSize;
in float aGlow;
in vec2 aVel;

uniform vec2 uResolution;
uniform float uTime;
uniform vec2 uTilt;
uniform float uParallax;
uniform vec3 uAccent;
uniform float uDisperse;
uniform float uStreak;
uniform float uTintSparkles;

out vec4 vColor;
out vec2 vLocal;
out vec4 vShape;
out float vGlow;

float hash01(uint seed) {
  uint h = seed * 747796405u + 2891336453u;
  h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u;
  h = (h >> 22u) ^ h;
  return float(h) * (1.0 / 4294967295.0);
}

void main() {
  uint id = uint(gl_InstanceID);
  float depth = hash01(id);
  float phase = hash01(id ^ 0x9E3779B9u) * 6.2831853;
  // Back ~30% of dots are "out of focus": a touch bigger, softer and dimmer.
  float far = 1.0 - smoothstep(0.0, 0.3, depth);

  // Near-white sparkle dots vanish on a light page: recolour them as a pale tint of the accent.
  vec3 col = aColor.rgb;
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  float whiteness = smoothstep(0.90, 0.97, lum) * uTintSparkles;
  col = mix(col, mix(uAccent, vec3(1.0), 0.2), whiteness);

  float sizeScale = mix(0.94, 1.12, depth) * (1.0 + 0.4 * far);
  float coreR = max(0.45, 0.5 * aSize * sizeScale);
  float haloR = 1.3 * aSize * sizeScale;

  // Resting dots stay perfectly round; only fast dots stretch into a capsule (head at aPosition).
  float speed = length(aVel);
  float streakAmt = uStreak * smoothstep(70.0, 210.0, speed);
  float segLen = streakAmt * min(speed * 0.03, 28.0);
  vec2 dir = speed > 0.001 ? aVel / speed : vec2(1.0, 0.0);
  vec2 perp = vec2(-dir.y, dir.x);

  float pad = haloR + 1.0;
  float halfAlong = 0.5 * segLen + pad;
  vec2 local = vec2(aCorner.x * halfAlong, aCorner.y * pad);

  vec2 parallax = uTilt * (depth - 0.5) * uParallax;
  vec2 center = aPosition + parallax - dir * (0.5 * segLen);
  vec2 pos = center + dir * local.x + perp * local.y;

  vec2 clip = pos / uResolution * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);

  float twinkle = 1.0 + 0.07 * sin(uTime * 2.0 + phase);
  float a = aColor.a * (1.0 - 0.3 * far) * twinkle * (1.0 - 0.55 * uDisperse);

  vColor = vec4(col, clamp(a, 0.0, 1.0));
  vLocal = local;
  vShape = vec4(0.5 * segLen, coreR, 0.22 + 0.95 * far, haloR);
  vGlow = aGlow;
}
`;

const FRAGMENT_SHADER_SOURCE = `#version 300 es
precision highp float;

in vec4 vColor;
in vec2 vLocal;
in vec4 vShape;
in float vGlow;
out vec4 outColor;

void main() {
  float halfSeg = vShape.x;
  float coreR = vShape.y;
  float soft = vShape.z;
  float haloR = vShape.w;

  // Distance to the capsule's centre segment (a point when halfSeg == 0).
  float dx = max(abs(vLocal.x) - halfSeg, 0.0);
  float d = length(vec2(dx, vLocal.y));

  float core = 1.0 - smoothstep(max(coreR - soft, 0.0), coreR + soft, d);
  float halo = (1.0 - smoothstep(coreR * 0.8, haloR, d)) * 0.25 * vGlow;

  // Streak tail fades toward the trailing end.
  float tail = 1.0;
  if (halfSeg > 0.01) {
    float t = clamp((vLocal.x + halfSeg) / (2.0 * halfSeg), 0.0, 1.0);
    tail = mix(0.3, 1.0, t);
  }

  float alpha = clamp(vColor.a * max(core, halo) * tail, 0.0, 1.0);
  if (alpha < 0.004) {
    discard;
  }
  outColor = vec4(vColor.rgb * alpha, alpha);
}
`;

let nextComponentUid = 0;

@Component({
  selector: 'app-hero-particles',
  standalone: true,
  imports: [],
  templateUrl: './hero-particles.component.html',
  styleUrl: './hero-particles.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HeroParticlesComponent implements AfterViewInit, OnDestroy {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly ngZone = inject(NgZone);
  private readonly isBrowser = isPlatformBrowser(this.platformId);

  @Input() slideSyncHandler?: (payload: HeroSlideTransitionPayload) => void;
  /**
   * Set to false if the hero sits on a dark surface: white sparkle dots then stay white instead of
   * being recoloured to a pale accent tint (white-on-white is invisible on a light page).
   */
  @Input() lightBackground = true;
  @Output() readonly slideWillTransition = new EventEmitter<HeroSlideTransitionPayload>();

  @ViewChild('canvasHost') private canvasHostRef?: ElementRef<HTMLDivElement>;
  @ViewChild('particleCanvas') private canvasRef?: ElementRef<HTMLCanvasElement>;

  readonly uid = ++nextComponentUid;
  readonly grainFilterId = `glass-grain-${this.uid}`;

  readonly icons: readonly HeroParticleIconMeta[] = HERO_PARTICLE_ICONS;
  readonly activeIndex = signal(0);
  readonly activeIcon = computed(() => this.icons[this.activeIndex()]);
  readonly isHovering = signal(false);
  readonly isTouching = signal(false);
  readonly reducedMotion = signal(false);
  readonly isCrossfading = signal(false);
  readonly rendererMode = signal<'none' | 'webgl2' | '2d'>('none');

  private width = 520;
  private height = 500;
  private dpr = 1;
  private budget = DESKTOP_PARTICLE_COUNT;
  private maxParticles = DESKTOP_PARTICLE_COUNT;
  private hasDegradedBudget = false;
  private slowFrameStreak = 0;

  private sampledCache = new Map<HeroParticleIconId, SampledIconGeometry>();
  private offscreenSampleCanvas: HTMLCanvasElement | null = null;

  // Flat typed-array simulation buffers
  private simState: ParticleSimulationBuffers | null = null;
  private vertexStaging = new Float32Array(0);

  // Off-thread Blob Web Worker state when particle count > 20,000
  private physicsWorker: Worker | null = null;
  private workerBlobUrl: string | null = null;
  private workerBusy = false;
  private workerStaging: Float32Array | null = null;

  // WebGL2 / 2D rendering handles
  private gl: WebGL2RenderingContext | null = null;
  private glProgram: WebGLProgram | null = null;
  private glVao: WebGLVertexArrayObject | null = null;
  private glVbo: WebGLBuffer | null = null;
  private glCornerVbo: WebGLBuffer | null = null;
  private glUniforms: Record<string, WebGLUniformLocation | null> = {};
  private ctx2d: CanvasRenderingContext2D | null = null;

  // GSAP context, specular quickTo, orb drift, and slide sync timeline
  private gsapCtx: gsap.Context | null = null;
  private slideTimeline: gsap.core.Timeline | null = null;
  private mxQuickTo: gsap.QuickToFunc | null = null;
  private myQuickTo: gsap.QuickToFunc | null = null;

  // Animated accent colour (0..1 rgb) used by the shader to tint sparkle dots; tweened per slide.
  private readonly accentRgb = (() => {
    const c = hexToRgbNormalized(HERO_PARTICLE_ICONS[0].accentHex);
    return { r: c.r, g: c.g, b: c.b };
  })();

  // Depth parallax (smoothed pointer offset, -1..1), press-and-hold, scroll dissolve
  private tiltX = 0;
  private tiltY = 0;
  private tiltTargetX = 0;
  private tiltTargetY = 0;
  private pressing = false;
  private pressStartMs = 0;
  private pressStrength = 0;
  private disperse = 0;
  private disperseTarget = 0;
  private touchStartMs = 0;
  private touchStartX = 0;
  private touchStartY = 0;
  private touchMoved = false;

  // Pointer telemetry (velocity tracked in px/s for wind coupling)
  private pointerActive = false;
  private pointerX = -9999;
  private pointerY = -9999;
  private pointerPrevX = -9999;
  private pointerPrevY = -9999;
  private pointerPrevTimeMs = 0;
  private pointerVelX = 0;
  private pointerVelY = 0;

  // Fixed-timestep physics accumulator & timers
  private physicsAccumSec = 0;
  private rafId: number | null = null;
  private lastFrameMs = 0;
  private cycleTimerId: ReturnType<typeof setInterval> | null = null;
  private touchResumeTimerId: ReturnType<typeof setTimeout> | null = null;
  private fadeTimerId: ReturnType<typeof setTimeout> | null = null;

  private isVisibleInViewport = true;
  private isDocumentVisible = true;
  private destroyed = false;

  private resizeObserver: ResizeObserver | null = null;
  private intersectionObserver: IntersectionObserver | null = null;
  private motionMediaQuery: MediaQueryList | null = null;

  private readonly onVisibilityChange = () => {
    this.isDocumentVisible = typeof document === 'undefined' || document.visibilityState === 'visible';
    this.syncRuntimeState();
  };

  private readonly onMotionPreferenceChange = (event: MediaQueryListEvent) => {
    this.applyReducedMotion(event.matches);
  };

  private readonly onWebGlContextLost = (event: Event) => {
    event.preventDefault();
    this.stopAnimationLoop();
  };

  private readonly onWindowScroll = () => {
    this.updateDisperseTarget();
  };

  /**
   * Pointer / touch listeners are attached natively outside the Angular zone: template bindings
   * would run change detection on every pointermove and register non-passive touch listeners.
   * Only hover enter/leave re-enter the zone (they flip signals the template reads).
   */
  private readonly nativeCanvasListeners: ReadonlyArray<{
    type: string;
    handler: EventListener;
    options?: AddEventListenerOptions;
  }> = [
      { type: 'pointerenter', handler: (e) => this.onPointerEnter(e as PointerEvent) },
      { type: 'pointermove', handler: (e) => this.onPointerMove(e as PointerEvent), options: { passive: true } },
      { type: 'pointerleave', handler: () => this.onPointerLeave() },
      { type: 'pointerdown', handler: (e) => this.onPointerDown(e as PointerEvent) },
      { type: 'pointerup', handler: (e) => this.onPointerUp(e as PointerEvent) },
      { type: 'pointercancel', handler: () => this.releasePress(false) },
      { type: 'touchstart', handler: (e) => this.onTouchStart(e as TouchEvent), options: { passive: true } },
      { type: 'touchmove', handler: (e) => this.onTouchMove(e as TouchEvent), options: { passive: true } },
      { type: 'touchend', handler: () => this.onTouchEnd() },
      { type: 'touchcancel', handler: () => this.onTouchEnd() },
    ];

  ngAfterViewInit(): void {
    if (!this.isBrowser) {
      return;
    }

    const host = this.canvasHostRef?.nativeElement;
    const canvas = this.canvasRef?.nativeElement;
    if (!host || !canvas) {
      return;
    }

    this.setupMotionPreference();
    this.measureHost();
    this.initRenderer(canvas);
    this.sampleAllIcons();
    this.initBuffersFromIcon(this.icons[0].id);
    this.setupPhysicsWorkerIfNeeded();
    this.setupGsapGlassEffects(host);
    this.renderCurrentFrame();

    this.setupObservers(host);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    canvas.addEventListener('webglcontextlost', this.onWebGlContextLost);

    this.ngZone.runOutsideAngular(() => {
      for (const l of this.nativeCanvasListeners) {
        canvas.addEventListener(l.type, l.handler, l.options);
      }
      window.addEventListener('scroll', this.onWindowScroll, { passive: true });
    });
    this.updateDisperseTarget();

    this.syncRuntimeState();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.stopAnimationLoop();
    this.stopAutoCycle();
    this.terminatePhysicsWorker();

    if (this.touchResumeTimerId !== null) {
      clearTimeout(this.touchResumeTimerId);
      this.touchResumeTimerId = null;
    }
    if (this.fadeTimerId !== null) {
      clearTimeout(this.fadeTimerId);
      this.fadeTimerId = null;
    }

    this.slideTimeline?.kill();
    this.slideTimeline = null;
    this.gsapCtx?.revert();
    this.gsapCtx = null;

    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    this.intersectionObserver?.disconnect();
    this.intersectionObserver = null;

    if (this.isBrowser) {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);

      const canvas = this.canvasRef?.nativeElement;
      canvas?.removeEventListener('webglcontextlost', this.onWebGlContextLost);
      if (canvas) {
        for (const l of this.nativeCanvasListeners) {
          canvas.removeEventListener(l.type, l.handler, l.options);
        }
      }
      window.removeEventListener('scroll', this.onWindowScroll);

      if (this.motionMediaQuery) {
        if (typeof this.motionMediaQuery.removeEventListener === 'function') {
          this.motionMediaQuery.removeEventListener('change', this.onMotionPreferenceChange);
        }
        this.motionMediaQuery = null;
      }

      this.disposeWebGLResources();
    }

    this.sampledCache.clear();
    this.offscreenSampleCanvas = null;
  }

  selectIcon(index: number): void {
    if (index < 0 || index >= this.icons.length || index === this.activeIndex()) {
      return;
    }

    this.transitionToIndex(index);
    if (this.shouldAutoCycle()) {
      this.startAutoCycle();
    }
  }

  onPointerEnter(event: PointerEvent): void {
    if (event.pointerType === 'touch') {
      return;
    }
    this.ngZone.run(() => this.isHovering.set(true));
    this.stopAutoCycle();
    this.updateSpecularPointer(event.clientX, event.clientY);

    if (!this.reducedMotion()) {
      this.updatePointerFromClient(event.clientX, event.clientY);
    }
  }

  onPointerMove(event: PointerEvent): void {
    if (event.pointerType === 'touch') {
      return;
    }
    this.updateSpecularPointer(event.clientX, event.clientY);
    if (!this.reducedMotion()) {
      this.updatePointerFromClient(event.clientX, event.clientY);
    }
  }

  onPointerLeave(): void {
    // A held press that leaves the canvas still releases its burst.
    this.releasePress(true);
    this.ngZone.run(() => this.isHovering.set(false));
    this.clearPointer();
    this.tiltTargetX = 0;
    this.tiltTargetY = 0;
    if (!this.reducedMotion()) {
      this.mxQuickTo?.(50);
      this.myQuickTo?.(35);
    }
    if (this.shouldAutoCycle()) {
      this.startAutoCycle();
    }
  }

  /** Mouse / pen press: starts the hold-to-vortex ramp. Releasing fires a shockwave. */
  onPointerDown(event: PointerEvent): void {
    if (event.pointerType === 'touch' || this.reducedMotion()) {
      return;
    }
    if (typeof event.button === 'number' && event.button !== 0) {
      return;
    }
    this.updatePointerFromClient(event.clientX, event.clientY);
    this.pressing = true;
    this.pressStartMs = performance.now();
    this.canvasHostRef?.nativeElement.classList.add('is-pressing');
    try {
      this.canvasRef?.nativeElement.setPointerCapture?.(event.pointerId);
    } catch {
      // Pointer capture is a nicety; ignore synthetic / unsupported pointers.
    }
  }

  onPointerUp(event: PointerEvent): void {
    this.releasePress(true);
    try {
      this.canvasRef?.nativeElement.releasePointerCapture?.(event.pointerId);
    } catch {
      // ignore
    }
  }

  onTouchStart(event: TouchEvent): void {
    if (this.touchResumeTimerId !== null) {
      clearTimeout(this.touchResumeTimerId);
      this.touchResumeTimerId = null;
    }

    this.ngZone.run(() => this.isTouching.set(true));
    this.stopAutoCycle();

    if (event.touches.length > 0) {
      const touch = event.touches[0];
      this.touchStartMs = performance.now();
      this.touchStartX = touch.clientX;
      this.touchStartY = touch.clientY;
      this.touchMoved = false;
      this.updateSpecularPointer(touch.clientX, touch.clientY);
      if (!this.reducedMotion()) {
        this.updatePointerFromClient(touch.clientX, touch.clientY);
      }
    }
  }

  onTouchMove(event: TouchEvent): void {
    if (event.touches.length === 0) {
      return;
    }
    const touch = event.touches[0];
    if (
      Math.abs(touch.clientX - this.touchStartX) > TOUCH_TAP_SLOP_PX ||
      Math.abs(touch.clientY - this.touchStartY) > TOUCH_TAP_SLOP_PX
    ) {
      this.touchMoved = true;
    }
    this.updateSpecularPointer(touch.clientX, touch.clientY);
    if (!this.reducedMotion()) {
      this.updatePointerFromClient(touch.clientX, touch.clientY);
    }
  }

  onTouchEnd(): void {
    // A quick, stationary tap fires a shockwave from where the finger landed.
    if (
      this.pointerActive &&
      !this.touchMoved &&
      performance.now() - this.touchStartMs < TOUCH_TAP_MAX_MS
    ) {
      this.spawnShock(this.pointerX, this.pointerY, 1);
    }

    this.ngZone.run(() => {
      this.isTouching.set(false);
      this.isHovering.set(false);
    });
    this.clearPointer();
    this.tiltTargetX = 0;
    this.tiltTargetY = 0;

    if (this.touchResumeTimerId !== null) {
      clearTimeout(this.touchResumeTimerId);
    }
    this.touchResumeTimerId = setTimeout(() => {
      this.touchResumeTimerId = null;
      if (this.shouldAutoCycle()) {
        this.startAutoCycle();
      }
    }, 1200);
  }

  getParticleCount(): number {
    return this.maxParticles;
  }

  private setupMotionPreference(): void {
    if (typeof window.matchMedia !== 'function') {
      return;
    }
    this.motionMediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.reducedMotion.set(this.motionMediaQuery.matches);
    if (typeof this.motionMediaQuery.addEventListener === 'function') {
      this.motionMediaQuery.addEventListener('change', this.onMotionPreferenceChange);
    }
  }

  private applyReducedMotion(reduced: boolean): void {
    this.reducedMotion.set(reduced);
    const host = this.canvasHostRef?.nativeElement;
    if (host) {
      this.setupGsapGlassEffects(host);
    }

    if (reduced) {
      this.slideTimeline?.kill();
      this.slideTimeline = null;
      this.clearPointer();
      this.snapToIcon(this.activeIcon().id);
      this.stopAnimationLoop();
      this.renderCurrentFrame();
    }
    this.syncRuntimeState();
  }

  private setupGsapGlassEffects(host: HTMLElement): void {
    this.gsapCtx?.revert();
    const initial = this.activeIcon();

    this.gsapCtx = gsap.context(() => {
      gsap.set(host, {
        '--accent': initial.accentHex,
        '--orb-secondary': initial.orbSecondaryHex,
        '--orb-tertiary': initial.orbTertiaryHex,
        '--mx': 50,
        '--my': 35,
      });

      this.mxQuickTo = gsap.quickTo(host, '--mx', { duration: 0.4, ease: 'power3.out' });
      this.myQuickTo = gsap.quickTo(host, '--my', { duration: 0.4, ease: 'power3.out' });

      if (this.reducedMotion()) {
        return;
      }

      const orbs = Array.from(host.querySelectorAll<HTMLElement>('.glass-orb'));
      const driftConfigs = [
        { x: 42, y: 28, scale: 1.08, duration: 9.2 },
        { x: -38, y: -24, scale: 1.1, duration: 11.4 },
        { x: -26, y: 34, scale: 0.94, duration: 13.6 },
        { x: 34, y: -30, scale: 1.06, duration: 8.8 },
      ];

      orbs.forEach((orb, idx) => {
        const cfg = driftConfigs[idx % driftConfigs.length];
        gsap.to(orb, {
          x: cfg.x,
          y: cfg.y,
          scale: cfg.scale,
          duration: cfg.duration,
          delay: idx * 0.45,
          repeat: -1,
          yoyo: true,
          ease: 'sine.inOut',
        });
      });
    }, host);
  }

  private updateSpecularPointer(clientX: number, clientY: number): void {
    const host = this.canvasHostRef?.nativeElement;
    if (!host || this.reducedMotion()) {
      return;
    }
    const rect = host.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }
    const pctX = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
    const pctY = Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100));
    if (Number.isFinite(pctX) && Number.isFinite(pctY)) {
      this.mxQuickTo?.(pctX);
      this.myQuickTo?.(pctY);
      this.tiltTargetX = pctX / 50 - 1;
      this.tiltTargetY = pctY / 50 - 1;
    }
  }

  /** Scroll dissolve target: 0 while the hero is in place, 1 once ~80% of it has scrolled away. */
  private updateDisperseTarget(): void {
    const host = this.canvasHostRef?.nativeElement;
    if (!host || this.reducedMotion()) {
      this.disperseTarget = 0;
      return;
    }
    const rect = host.getBoundingClientRect();
    const h = Math.max(1, rect.height);
    this.disperseTarget = Math.min(1, Math.max(0, -rect.top / (h * 0.8)));
  }

  private releasePress(fireShock: boolean): void {
    if (!this.pressing) {
      return;
    }
    const heldMs = performance.now() - this.pressStartMs;
    this.pressing = false;
    this.canvasHostRef?.nativeElement.classList.remove('is-pressing');
    if (fireShock && this.pointerActive) {
      const strength =
        heldMs < TAP_MAX_MS ? 1 : 1 + Math.min(1, (heldMs - TAP_MAX_MS) / 900) * 1.1;
      this.spawnShock(this.pointerX, this.pointerY, strength);
    }
  }

  private spawnShock(x: number, y: number, strength: number): void {
    const st = this.simState;
    if (!st || this.reducedMotion()) {
      return;
    }
    if (this.physicsWorker) {
      this.physicsWorker.postMessage({ type: 'shock', x, y, strength });
    } else {
      spawnShockwave(st, x, y, strength);
    }
  }

  /** Per-frame smoothing of parallax tilt, press-and-hold ramp and scroll dissolve. */
  private updateDynamics(dtSec: number): void {
    const tiltK = 1 - Math.exp(-dtSec * 6);
    this.tiltX += (this.tiltTargetX - this.tiltX) * tiltK;
    this.tiltY += (this.tiltTargetY - this.tiltY) * tiltK;

    const heldMs = this.pressing ? performance.now() - this.pressStartMs : 0;
    const pressTarget = this.pressing
      ? Math.min(1, Math.max(0, (heldMs - PRESS_DELAY_MS) / PRESS_RAMP_MS))
      : 0;
    const pressK = 1 - Math.exp(-dtSec * (pressTarget > this.pressStrength ? 9 : 14));
    this.pressStrength += (pressTarget - this.pressStrength) * pressK;
    if (pressTarget === 0 && this.pressStrength < 0.002) {
      this.pressStrength = 0;
    }

    const disperseK = 1 - Math.exp(-dtSec * 5);
    this.disperse += (this.disperseTarget - this.disperse) * disperseK;
    if (this.disperseTarget === 0 && this.disperse < 0.002) {
      this.disperse = 0;
    }
  }

  private measureHost(): void {
    const host = this.canvasHostRef?.nativeElement;
    if (!host) {
      return;
    }

    const rect = host.getBoundingClientRect();
    this.width = Math.max(240, Math.round(rect.width) || 520);
    this.height = Math.max(240, Math.round(rect.height) || 500);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    const canvas = this.canvasRef?.nativeElement;
    if (canvas) {
      canvas.width = Math.max(1, Math.round(this.width * this.dpr));
      canvas.height = Math.max(1, Math.round(this.height * this.dpr));
    }
  }

  private initRenderer(canvas: HTMLCanvasElement): void {
    const hwThreads = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency ?? 8 : 8;
    const devMem =
      typeof navigator !== 'undefined'
        ? ((navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 8)
        : 8;

    let gl: WebGL2RenderingContext | null = null;
    try {
      gl = canvas.getContext('webgl2', {
        alpha: true,
        // Dots are anti-aliased analytically in the fragment shader; MSAA would only cost fill rate.
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: 'high-performance',
        premultipliedAlpha: true,
      });
    } catch {
      gl = null;
    }

    if (gl && this.setupWebGLPipeline(gl)) {
      this.gl = gl;
      this.ctx2d = null;
      this.rendererMode.set('webgl2');
      this.budget = resolveParticleBudget(window.innerWidth || this.width, true, hwThreads, devMem);
      return;
    }

    this.gl = null;
    this.ctx2d = canvas.getContext('2d');
    this.rendererMode.set('2d');
    this.budget = resolveParticleBudget(window.innerWidth || this.width, false, hwThreads, devMem);
  }

  private setupWebGLPipeline(gl: WebGL2RenderingContext): boolean {
    const vertShader = this.compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SOURCE);
    const fragShader = this.compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SOURCE);
    if (!vertShader || !fragShader) {
      return false;
    }

    const program = gl.createProgram();
    if (!program) {
      gl.deleteShader(vertShader);
      gl.deleteShader(fragShader);
      return false;
    }

    gl.attachShader(program, vertShader);
    gl.attachShader(program, fragShader);
    gl.linkProgram(program);

    gl.deleteShader(vertShader);
    gl.deleteShader(fragShader);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return false;
    }

    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    const cornerVbo = gl.createBuffer();
    if (!vao || !vbo || !cornerVbo) {
      gl.deleteProgram(program);
      return false;
    }

    gl.bindVertexArray(vao);

    // Static unit quad (triangle strip), shared by every instance.
    gl.bindBuffer(gl.ARRAY_BUFFER, cornerVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const cornerLoc = gl.getAttribLocation(program, 'aCorner');
    if (cornerLoc >= 0) {
      gl.enableVertexAttribArray(cornerLoc);
      gl.vertexAttribPointer(cornerLoc, 2, gl.FLOAT, false, 0, 0);
      gl.vertexAttribDivisor(cornerLoc, 0);
    }

    // Per-instance particle data: [x, y, r, g, b, a, size, glow, vx, vy]
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    const strideBytes = VERTEX_STRIDE_FLOATS * 4;
    const attribs: ReadonlyArray<readonly [string, number, number]> = [
      ['aPosition', 2, 0],
      ['aColor', 4, 2 * 4],
      ['aSize', 1, 6 * 4],
      ['aGlow', 1, 7 * 4],
      ['aVel', 2, 8 * 4],
    ];
    for (const [name, size, offset] of attribs) {
      const loc = gl.getAttribLocation(program, name);
      if (loc >= 0) {
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, strideBytes, offset);
        gl.vertexAttribDivisor(loc, 1);
      }
    }

    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);

    this.glProgram = program;
    this.glVao = vao;
    this.glVbo = vbo;
    this.glCornerVbo = cornerVbo;
    this.glUniforms = {};
    for (const name of [
      'uResolution',
      'uTime',
      'uTilt',
      'uParallax',
      'uAccent',
      'uDisperse',
      'uStreak',
      'uTintSparkles',
    ]) {
      this.glUniforms[name] = gl.getUniformLocation(program, name);
    }

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);

    return true;
  }

  private compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader | null {
    const shader = gl.createShader(type);
    if (!shader) {
      return null;
    }
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  private disposeWebGLResources(): void {
    const gl = this.gl;
    if (!gl) {
      return;
    }
    if (this.glVbo) {
      gl.deleteBuffer(this.glVbo);
      this.glVbo = null;
    }
    if (this.glCornerVbo) {
      gl.deleteBuffer(this.glCornerVbo);
      this.glCornerVbo = null;
    }
    if (this.glVao) {
      gl.deleteVertexArray(this.glVao);
      this.glVao = null;
    }
    if (this.glProgram) {
      gl.deleteProgram(this.glProgram);
      this.glProgram = null;
    }
    this.gl = null;
  }

  private sampleAllIcons(): void {
    if (!this.offscreenSampleCanvas && typeof document !== 'undefined') {
      this.offscreenSampleCanvas = document.createElement('canvas');
    }

    this.sampledCache.clear();
    let maxCount = 0;

    for (const meta of this.icons) {
      const geometry = sampleHeroIcon(
        meta.id,
        this.budget,
        this.width,
        this.height,
        this.offscreenSampleCanvas ?? undefined
      );
      this.sampledCache.set(meta.id, geometry);
      if (geometry.count > maxCount) {
        maxCount = geometry.count;
      }
    }

    this.maxParticles = maxCount;
  }

  private createSimulationBuffers(count: number): ParticleSimulationBuffers {
    return {
      count,
      width: this.width,
      height: this.height,
      x: new Float32Array(count),
      y: new Float32Array(count),
      vx: new Float32Array(count),
      vy: new Float32Array(count),
      mass: new Float32Array(count),
      invMass: new Float32Array(count),
      homeX: new Float32Array(count),
      homeY: new Float32Array(count),
      pendingHomeX: new Float32Array(count),
      pendingHomeY: new Float32Array(count),
      homeAssigned: new Uint8Array(count),
      assignDelay: new Float32Array(count),
      phase: new Float32Array(count),
      fromR: new Float32Array(count),
      fromG: new Float32Array(count),
      fromB: new Float32Array(count),
      toR: new Float32Array(count),
      toG: new Float32Array(count),
      toB: new Float32Array(count),
      curR: new Float32Array(count),
      curG: new Float32Array(count),
      curB: new Float32Array(count),
      fromSize: new Float32Array(count),
      toSize: new Float32Array(count),
      curSize: new Float32Array(count),
      fromAlpha: new Float32Array(count),
      toAlpha: new Float32Array(count),
      curAlpha: new Float32Array(count),
      transitionElapsed: 0,
      transitionActive: false,
      rngState: 2463534242,
    };
  }

  private initBuffersFromIcon(iconId: HeroParticleIconId): void {
    const geom = this.sampledCache.get(iconId);
    if (!geom || this.maxParticles === 0) {
      return;
    }

    const st = this.createSimulationBuffers(this.maxParticles);

    for (let i = 0; i < this.maxParticles; i++) {
      const srcIdx = i % geom.count;
      const visible = i < geom.count;
      const px = geom.x[srcIdx];
      const py = geom.y[srcIdx];
      const alpha = visible ? geom.alpha[srcIdx] : 0;

      // Per-particle mass = 1 ± 10% for organic inertial scatter & spring variation
      const m = 0.9 + Math.random() * 0.2;
      st.mass[i] = m;
      st.invMass[i] = 1 / m;
      st.x[i] = px;
      st.y[i] = py;
      st.homeX[i] = px;
      st.homeY[i] = py;
      st.pendingHomeX[i] = px;
      st.pendingHomeY[i] = py;
      st.homeAssigned[i] = 1;
      st.phase[i] = Math.random() * Math.PI * 2;

      st.fromR[i] = st.toR[i] = st.curR[i] = geom.r[srcIdx];
      st.fromG[i] = st.toG[i] = st.curG[i] = geom.g[srcIdx];
      st.fromB[i] = st.toB[i] = st.curB[i] = geom.b[srcIdx];
      st.fromSize[i] = st.toSize[i] = st.curSize[i] = geom.size[srcIdx];
      st.fromAlpha[i] = st.toAlpha[i] = st.curAlpha[i] = alpha;
    }

    this.simState = st;
    this.vertexStaging = new Float32Array(this.maxParticles * VERTEX_STRIDE_FLOATS);
    packRenderVertexStaging(st, this.vertexStaging);

    if (this.gl && this.glVbo) {
      this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.glVbo);
      this.gl.bufferData(this.gl.ARRAY_BUFFER, this.vertexStaging.byteLength, this.gl.DYNAMIC_DRAW);
      this.gl.bindBuffer(this.gl.ARRAY_BUFFER, null);
    }
  }

  private setupPhysicsWorkerIfNeeded(): void {
    this.terminatePhysicsWorker();
    const st = this.simState;
    if (
      !st ||
      this.reducedMotion() ||
      st.count <= WORKER_PARTICLE_THRESHOLD ||
      typeof Worker === 'undefined' ||
      typeof Blob === 'undefined' ||
      typeof URL.createObjectURL !== 'function'
    ) {
      return;
    }

    try {
      const src = createParticlePhysicsWorkerSource();
      const blob = new Blob([src], { type: 'application/javascript' });
      const blobUrl = URL.createObjectURL(blob);
      const worker = new Worker(blobUrl);

      worker.onmessage = (event: MessageEvent<{ type: string; buffer: ArrayBuffer }>) => {
        if (this.destroyed || event.data?.type !== 'frame') {
          return;
        }
        this.workerStaging = new Float32Array(event.data.buffer);
        this.workerBusy = false;
      };

      worker.onerror = () => {
        this.terminatePhysicsWorker();
      };

      worker.postMessage({
        type: 'init',
        count: st.count,
        width: st.width,
        height: st.height,
        x: st.x.buffer.slice(0),
        y: st.y.buffer.slice(0),
        vx: st.vx.buffer.slice(0),
        vy: st.vy.buffer.slice(0),
        mass: st.mass.buffer.slice(0),
        invMass: st.invMass.buffer.slice(0),
        homeX: st.homeX.buffer.slice(0),
        homeY: st.homeY.buffer.slice(0),
        pendingHomeX: st.pendingHomeX.buffer.slice(0),
        pendingHomeY: st.pendingHomeY.buffer.slice(0),
        homeAssigned: st.homeAssigned.buffer.slice(0),
        assignDelay: st.assignDelay.buffer.slice(0),
        phase: st.phase.buffer.slice(0),
        fromR: st.fromR.buffer.slice(0),
        fromG: st.fromG.buffer.slice(0),
        fromB: st.fromB.buffer.slice(0),
        toR: st.toR.buffer.slice(0),
        toG: st.toG.buffer.slice(0),
        toB: st.toB.buffer.slice(0),
        curR: st.curR.buffer.slice(0),
        curG: st.curG.buffer.slice(0),
        curB: st.curB.buffer.slice(0),
        fromSize: st.fromSize.buffer.slice(0),
        toSize: st.toSize.buffer.slice(0),
        curSize: st.curSize.buffer.slice(0),
        fromAlpha: st.fromAlpha.buffer.slice(0),
        toAlpha: st.toAlpha.buffer.slice(0),
        curAlpha: st.curAlpha.buffer.slice(0),
      });

      this.physicsWorker = worker;
      this.workerBlobUrl = blobUrl;
      this.workerBusy = false;
    } catch {
      this.terminatePhysicsWorker();
    }
  }

  private terminatePhysicsWorker(): void {
    if (this.physicsWorker) {
      this.physicsWorker.terminate();
      this.physicsWorker = null;
    }
    if (this.workerBlobUrl) {
      URL.revokeObjectURL(this.workerBlobUrl);
      this.workerBlobUrl = null;
    }
    this.workerStaging = null;
    this.workerBusy = false;
  }

  private snapToIcon(iconId: HeroParticleIconId): void {
    const geom = this.sampledCache.get(iconId);
    const st = this.simState;
    if (!geom || !st) {
      return;
    }

    for (let i = 0; i < this.maxParticles; i++) {
      const srcIdx = i % geom.count;
      const visible = i < geom.count;
      const px = geom.x[srcIdx];
      const py = geom.y[srcIdx];
      const alpha = visible ? geom.alpha[srcIdx] : 0;

      st.x[i] = px;
      st.y[i] = py;
      st.vx[i] = 0;
      st.vy[i] = 0;
      st.homeX[i] = px;
      st.homeY[i] = py;
      st.pendingHomeX[i] = px;
      st.pendingHomeY[i] = py;
      st.homeAssigned[i] = 1;

      st.curR[i] = st.toR[i] = st.fromR[i] = geom.r[srcIdx];
      st.curG[i] = st.toG[i] = st.fromG[i] = geom.g[srcIdx];
      st.curB[i] = st.toB[i] = st.fromB[i] = geom.b[srcIdx];
      st.curSize[i] = st.toSize[i] = st.fromSize[i] = geom.size[srcIdx];
      st.curAlpha[i] = st.toAlpha[i] = st.fromAlpha[i] = alpha;
    }
    st.transitionActive = false;
    packRenderVertexStaging(st, this.vertexStaging);
  }

  private transitionToIndex(nextIndex: number): void {
    const nextMeta = this.icons[nextIndex];
    const host = this.canvasHostRef?.nativeElement;
    this.activeIndex.set(nextIndex);

    if (this.reducedMotion()) {
      this.slideTimeline?.kill();
      const reducedTl = gsap.timeline();
      this.slideTimeline = reducedTl;
      this.slideSyncHandler?.({ timeline: reducedTl, nextIndex, nextMeta });
      this.slideWillTransition.emit({ timeline: reducedTl, nextIndex, nextMeta });

      if (host) {
        gsap.set(host, {
          '--accent': nextMeta.accentHex,
          '--orb-secondary': nextMeta.orbSecondaryHex,
          '--orb-tertiary': nextMeta.orbTertiaryHex,
        });
      }
      const reducedAccent = hexToRgbNormalized(nextMeta.accentHex);
      this.accentRgb.r = reducedAccent.r;
      this.accentRgb.g = reducedAccent.g;
      this.accentRgb.b = reducedAccent.b;

      if (this.fadeTimerId !== null) {
        clearTimeout(this.fadeTimerId);
      }
      this.isCrossfading.set(true);
      this.fadeTimerId = setTimeout(() => {
        this.fadeTimerId = null;
        if (this.destroyed) {
          return;
        }
        this.snapToIcon(nextMeta.id);
        this.renderCurrentFrame();
        this.isCrossfading.set(false);
      }, REDUCED_MOTION_FADE_MS);
      return;
    }

    this.slideTimeline?.kill();
    const tl = gsap.timeline();
    this.slideTimeline = tl;

    // Emit synchronously BEFORE adding orb/explosion tweens so parent word swap shares exact t = 0 timeline
    const payload: HeroSlideTransitionPayload = { timeline: tl, nextIndex, nextMeta };
    this.slideSyncHandler?.(payload);
    this.slideWillTransition.emit(payload);

    if (host) {
      tl.to(
        host,
        {
          '--accent': nextMeta.accentHex,
          '--orb-secondary': nextMeta.orbSecondaryHex,
          '--orb-tertiary': nextMeta.orbTertiaryHex,
          duration: ORB_TRANSITION_SEC,
          ease: 'power2.inOut',
        },
        0
      );
    }

    const nextAccent = hexToRgbNormalized(nextMeta.accentHex);
    tl.to(
      this.accentRgb,
      { r: nextAccent.r, g: nextAccent.g, b: nextAccent.b, duration: ORB_TRANSITION_SEC, ease: 'power2.inOut' },
      0
    );

    tl.add(() => {
      this.triggerExplosionToIcon(nextMeta.id);
    }, 0);
  }

  private triggerExplosionToIcon(iconId: HeroParticleIconId): void {
    const nextGeom = this.sampledCache.get(iconId);
    const st = this.simState;
    if (!nextGeom || !st) {
      return;
    }

    if (this.physicsWorker) {
      this.physicsWorker.postMessage({
        type: 'explode',
        toX: nextGeom.x.buffer.slice(0),
        toY: nextGeom.y.buffer.slice(0),
        toR: nextGeom.r.buffer.slice(0),
        toG: nextGeom.g.buffer.slice(0),
        toB: nextGeom.b.buffer.slice(0),
        toSize: nextGeom.size.buffer.slice(0),
        toAlpha: nextGeom.alpha.buffer.slice(0),
        geomCount: nextGeom.count,
      });
    } else {
      triggerSlidePhysicsExplosion(
        st,
        nextGeom.x,
        nextGeom.y,
        nextGeom.r,
        nextGeom.g,
        nextGeom.b,
        nextGeom.size,
        nextGeom.alpha,
        nextGeom.count
      );
    }
  }

  private setupObservers(host: HTMLElement): void {
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver((entries) => {
        if (this.destroyed || entries.length === 0) {
          return;
        }
        const entry = entries[0];
        const nextW = Math.max(240, Math.round(entry.contentRect.width));
        const nextH = Math.max(240, Math.round(entry.contentRect.height));
        const nextDpr = Math.min(window.devicePixelRatio || 1, 2);

        if (
          Math.abs(nextW - this.width) >= 2 ||
          Math.abs(nextH - this.height) >= 2 ||
          nextDpr !== this.dpr
        ) {
          this.handleResize(nextW, nextH, nextDpr);
        }
      });
      this.resizeObserver.observe(host);
    }

    if (typeof IntersectionObserver !== 'undefined') {
      this.intersectionObserver = new IntersectionObserver(
        (entries) => {
          if (this.destroyed || entries.length === 0) {
            return;
          }
          this.isVisibleInViewport = entries[0].isIntersecting;
          this.syncRuntimeState();
        },
        { threshold: 0.05 }
      );
      this.intersectionObserver.observe(host);
    }
  }

  private handleResize(nextW: number, nextH: number, nextDpr: number): void {
    const prevW = this.width;
    const prevH = this.height;
    this.width = nextW;
    this.height = nextH;
    this.dpr = nextDpr;

    const canvas = this.canvasRef?.nativeElement;
    if (canvas) {
      canvas.width = Math.max(1, Math.round(nextW * nextDpr));
      canvas.height = Math.max(1, Math.round(nextH * nextDpr));
    }

    const hwThreads = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency ?? 8 : 8;
    const devMem =
      typeof navigator !== 'undefined'
        ? ((navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 8)
        : 8;
    const resolved = resolveParticleBudget(
      window.innerWidth || nextW,
      this.rendererMode() === 'webgl2',
      hwThreads,
      devMem
    );
    const nextBudget = this.hasDegradedBudget ? Math.round(resolved * 0.55) : resolved;

    const budgetChanged = nextBudget !== this.budget;
    this.budget = nextBudget;
    this.sampleAllIcons();

    const activeGeom = this.sampledCache.get(this.activeIcon().id);
    if (!activeGeom) {
      return;
    }

    if (budgetChanged || !this.simState) {
      this.initBuffersFromIcon(this.activeIcon().id);
      this.setupPhysicsWorkerIfNeeded();
    } else {
      const st = this.simState;
      const scaleX = prevW > 0 ? nextW / prevW : 1;
      const scaleY = prevH > 0 ? nextH / prevH : 1;
      st.width = nextW;
      st.height = nextH;

      for (let i = 0; i < this.maxParticles; i++) {
        const targetIdx = i % activeGeom.count;
        const visible = i < activeGeom.count;
        st.x[i] *= scaleX;
        st.y[i] *= scaleY;
        st.homeX[i] = activeGeom.x[targetIdx];
        st.homeY[i] = activeGeom.y[targetIdx];
        st.pendingHomeX[i] = activeGeom.x[targetIdx];
        st.pendingHomeY[i] = activeGeom.y[targetIdx];
        st.homeAssigned[i] = 1;
        st.toAlpha[i] = visible ? activeGeom.alpha[targetIdx] : 0;
        st.curAlpha[i] = st.toAlpha[i];
      }

      if (this.physicsWorker) {
        this.physicsWorker.postMessage({
          type: 'resize',
          width: nextW,
          height: nextH,
          homeX: st.homeX.buffer.slice(0),
          homeY: st.homeY.buffer.slice(0),
          toAlpha: st.toAlpha.buffer.slice(0),
        });
      }
      packRenderVertexStaging(st, this.vertexStaging);
    }

    this.renderCurrentFrame();
  }

  private syncRuntimeState(): void {
    if (this.destroyed || !this.isBrowser) {
      return;
    }

    const activeOnScreen = this.isVisibleInViewport && this.isDocumentVisible;

    if (this.reducedMotion()) {
      this.stopAnimationLoop();
      this.renderCurrentFrame();
    } else if (activeOnScreen) {
      this.startAnimationLoop();
    } else {
      this.stopAnimationLoop();
    }

    if (this.shouldAutoCycle()) {
      this.startAutoCycle();
    } else {
      this.stopAutoCycle();
    }
  }

  private shouldAutoCycle(): boolean {
    return (
      !this.destroyed &&
      this.isVisibleInViewport &&
      this.isDocumentVisible &&
      !this.isHovering() &&
      !this.isTouching()
    );
  }

  private startAutoCycle(): void {
    this.stopAutoCycle();
    this.ngZone.runOutsideAngular(() => {
      this.cycleTimerId = setInterval(() => {
        if (!this.shouldAutoCycle()) {
          return;
        }
        this.ngZone.run(() => {
          const next = (this.activeIndex() + 1) % this.icons.length;
          this.transitionToIndex(next);
        });
      }, AUTO_CYCLE_INTERVAL_MS);
    });
  }

  private stopAutoCycle(): void {
    if (this.cycleTimerId !== null) {
      clearInterval(this.cycleTimerId);
      this.cycleTimerId = null;
    }
  }

  private startAnimationLoop(): void {
    if (this.rafId !== null || this.destroyed || this.reducedMotion()) {
      return;
    }

    this.lastFrameMs = performance.now();
    this.physicsAccumSec = 0;

    this.ngZone.runOutsideAngular(() => {
      const tick = (nowMs: number) => {
        if (this.destroyed || !this.isVisibleInViewport || !this.isDocumentVisible || this.reducedMotion()) {
          this.rafId = null;
          return;
        }

        const rawDtMs = nowMs - this.lastFrameMs;
        this.lastFrameMs = nowMs;

        // Adaptive performance monitor: if frame time > 20ms for 30 consecutive frames, scale down particle budget
        if (rawDtMs > 20 && rawDtMs < 150) {
          this.slowFrameStreak++;
          if (this.slowFrameStreak >= 30 && !this.hasDegradedBudget) {
            this.hasDegradedBudget = true;
            this.budget = Math.max(4500, Math.round(this.budget * 0.55));
            this.sampleAllIcons();
            this.initBuffersFromIcon(this.activeIcon().id);
            this.setupPhysicsWorkerIfNeeded();
          }
        } else {
          this.slowFrameStreak = 0;
        }

        const clampedDtSec = Math.min(0.05, Math.max(0.001, rawDtMs * 0.001));
        this.updateDynamics(clampedDtSec);
        this.stepPhysics(clampedDtSec * 1000);
        this.renderCurrentFrame();

        this.rafId = requestAnimationFrame(tick);
      };

      this.rafId = requestAnimationFrame(tick);
    });
  }

  private stopAnimationLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private updatePointerFromClient(clientX: number, clientY: number): void {
    const canvas = this.canvasRef?.nativeElement;
    if (!canvas) {
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const nx = clientX - rect.left;
    const ny = clientY - rect.top;
    const now = performance.now();

    if (this.pointerActive && this.pointerPrevTimeMs > 0) {
      const dtSec = Math.max(0.004, Math.min(0.08, (now - this.pointerPrevTimeMs) * 0.001));
      const instVx = (nx - this.pointerPrevX) / dtSec;
      const instVy = (ny - this.pointerPrevY) / dtSec;
      // Exponential blend so fast swipes sustain realistic wind momentum briefly
      this.pointerVelX = this.pointerVelX * 0.35 + instVx * 0.65;
      this.pointerVelY = this.pointerVelY * 0.35 + instVy * 0.65;
    } else {
      this.pointerVelX = 0;
      this.pointerVelY = 0;
    }

    this.pointerPrevX = nx;
    this.pointerPrevY = ny;
    this.pointerPrevTimeMs = now;
    this.pointerX = nx;
    this.pointerY = ny;
    this.pointerActive = true;
  }

  private clearPointer(): void {
    this.pointerActive = false;
    this.pointerX = -9999;
    this.pointerY = -9999;
    this.pointerPrevTimeMs = 0;
    this.pointerVelX = 0;
    this.pointerVelY = 0;
  }

  private stepPhysics(dtMs: number): void {
    const st = this.simState;
    if (!st) {
      return;
    }

    const dtSec = Math.min(0.05, Math.max(0.001, dtMs * 0.001));

    // Smoothly decay pointer swipe wind velocity when mouse pauses over canvas
    const windDecay = Math.exp(-10 * dtSec);
    this.pointerVelX *= windDecay;
    this.pointerVelY *= windDecay;

    if (this.physicsWorker) {
      if (!this.workerBusy) {
        this.workerBusy = true;
        this.physicsWorker.postMessage({
          type: 'step',
          dtSec,
          pointerActive: this.pointerActive,
          pointerX: this.pointerX,
          pointerY: this.pointerY,
          pointerVx: this.pointerVelX,
          pointerVy: this.pointerVelY,
          pointerPress: this.pressStrength,
          ambient: 1,
          disperse: this.disperse,
        });
      }
      return;
    }

    this.physicsAccumSec = Math.min(
      this.physicsAccumSec + dtSec,
      PHYSICS_FIXED_DT * PHYSICS_MAX_STEPS
    );

    let substeps = 0;
    while (this.physicsAccumSec >= PHYSICS_FIXED_DT && substeps < PHYSICS_MAX_STEPS) {
      stepParticlePhysicsSubstep(st, {
        dt: PHYSICS_FIXED_DT,
        pointerActive: this.pointerActive,
        pointerX: this.pointerX,
        pointerY: this.pointerY,
        pointerVx: this.pointerVelX,
        pointerVy: this.pointerVelY,
        enableThermal: true,
        pointerPress: this.pressStrength,
        ambient: 1,
        disperse: this.disperse,
      });
      this.physicsAccumSec -= PHYSICS_FIXED_DT;
      substeps++;
    }

    packRenderVertexStaging(st, this.vertexStaging);
  }

  private renderCurrentFrame(): void {
    const buf = this.physicsWorker && this.workerStaging ? this.workerStaging : this.vertexStaging;
    if (this.gl && this.glProgram && this.glVao && this.glVbo && buf.length > 0) {
      this.renderWebGL2(buf);
    } else if (this.ctx2d && buf.length > 0) {
      this.renderCanvas2D(buf);
    }
  }

  private renderWebGL2(buf: Float32Array): void {
    const gl = this.gl!;
    const u = this.glUniforms;
    const count = Math.min(this.maxParticles, Math.floor(buf.length / VERTEX_STRIDE_FLOATS));
    const calm = this.reducedMotion();

    gl.viewport(0, 0, Math.round(this.width * this.dpr), Math.round(this.height * this.dpr));
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.useProgram(this.glProgram);
    gl.uniform2f(u['uResolution'], this.width, this.height);
    gl.uniform1f(u['uTime'], (performance.now() * 0.001) % TWINKLE_WRAP_SEC);
    gl.uniform2f(u['uTilt'], calm ? 0 : this.tiltX, calm ? 0 : this.tiltY);
    gl.uniform1f(u['uParallax'], calm ? 0 : PARALLAX_PX);
    gl.uniform3f(u['uAccent'], this.accentRgb.r, this.accentRgb.g, this.accentRgb.b);
    gl.uniform1f(u['uDisperse'], this.disperse);
    gl.uniform1f(u['uStreak'], calm ? 0 : 1);
    gl.uniform1f(u['uTintSparkles'], this.lightBackground ? 1 : 0);

    gl.bindVertexArray(this.glVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.glVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, buf);

    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    gl.bindVertexArray(null);
  }

  private renderCanvas2D(buf: Float32Array): void {
    const ctx = this.ctx2d!;
    const count = Math.min(this.maxParticles, Math.floor(buf.length / VERTEX_STRIDE_FLOATS));

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);

    const coreBuckets = new Map<string, number[]>();
    const glowBuckets = new Map<string, number[]>();

    for (let i = 0; i < count; i++) {
      const base = i * VERTEX_STRIDE_FLOATS;
      const a = buf[base + 5];
      if (a <= 0.02) {
        continue;
      }
      let cr = buf[base + 2];
      let cg = buf[base + 3];
      let cb = buf[base + 4];
      if (this.lightBackground && 0.299 * cr + 0.587 * cg + 0.114 * cb > 0.93) {
        // Same sparkle recolour as the WebGL shader: pale accent tint instead of invisible white.
        cr = this.accentRgb.r + (1 - this.accentRgb.r) * 0.2;
        cg = this.accentRgb.g + (1 - this.accentRgb.g) * 0.2;
        cb = this.accentRgb.b + (1 - this.accentRgb.b) * 0.2;
      }
      const qr = Math.round(cr * 255);
      const qg = Math.round(cg * 255);
      const qb = Math.round(cb * 255);
      const qa = Math.round(a * 4) / 4;
      const glow = buf[base + 7];
      const coreKey = `rgba(${qr},${qg},${qb},${qa})`;

      let coreIndices = coreBuckets.get(coreKey);
      if (!coreIndices) {
        coreIndices = [];
        coreBuckets.set(coreKey, coreIndices);
      }
      coreIndices.push(i);

      // Soft 2.5x outer glow pass at ~0.25 relative alpha (boosted by Rayleigh scattering)
      const glowAlpha = Math.min(0.45, Math.round(qa * 0.25 * glow * 20) / 20);
      if (glowAlpha >= 0.05) {
        const glowKey = `rgba(${qr},${qg},${qb},${glowAlpha})`;
        let glowIndices = glowBuckets.get(glowKey);
        if (!glowIndices) {
          glowIndices = [];
          glowBuckets.set(glowKey, glowIndices);
        }
        glowIndices.push(i);
      }
    }

    const tau = Math.PI * 2;
    for (const [fillStyle, indices] of glowBuckets.entries()) {
      ctx.fillStyle = fillStyle;
      ctx.beginPath();
      for (let k = 0; k < indices.length; k++) {
        const base = indices[k] * VERTEX_STRIDE_FLOATS;
        const px = buf[base];
        const py = buf[base + 1];
        const rad = buf[base + 6] * 1.25;
        ctx.moveTo(px + rad, py);
        ctx.arc(px, py, rad, 0, tau);
      }
      ctx.fill();
    }

    for (const [fillStyle, indices] of coreBuckets.entries()) {
      ctx.fillStyle = fillStyle;
      ctx.beginPath();
      for (let k = 0; k < indices.length; k++) {
        const base = indices[k] * VERTEX_STRIDE_FLOATS;
        const px = buf[base];
        const py = buf[base + 1];
        const rad = buf[base + 6] * 0.5;
        ctx.moveTo(px + rad, py);
        ctx.arc(px, py, rad, 0, tau);
      }
      ctx.fill();
    }
  }
}