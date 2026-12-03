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

const VERTEX_SHADER_SOURCE = `#version 300 es
precision highp float;

in vec2 aPosition;
in vec4 aColor;
in float aSize;
in float aGlow;

uniform vec2 uResolution;
uniform float uDpr;

out vec4 vColor;
out float vGlow;

void main() {
  vec2 zeroToOne = aPosition / uResolution;
  vec2 clipSpace = zeroToOne * 2.0 - 1.0;

  gl_Position = vec4(clipSpace.x, -clipSpace.y, 0.0, 1.0);
  // Expand point sprite quad by 2.6x so dot core + 2-3x soft halo fit in one draw call
  gl_PointSize = clamp(aSize * uDpr * 2.6, 2.0, 26.0);
  vColor = aColor;
  vGlow = aGlow;
}
`;

const FRAGMENT_SHADER_SOURCE = `#version 300 es
precision highp float;

in vec4 vColor;
in float vGlow;
out vec4 outColor;

void main() {
  vec2 coord = gl_PointCoord - vec2(0.5);
  float dist = length(coord);
  if (dist > 0.5) {
    discard;
  }

  // Crisp core inside r <= 0.192 (= 0.5 / 2.6) plus soft 0.25-alpha outer glow (boosted by Rayleigh speed)
  float core = 1.0 - smoothstep(0.145, 0.215, dist);
  float halo = (1.0 - smoothstep(0.16, 0.50, dist)) * 0.25 * vGlow;
  float alpha = clamp(vColor.a * max(core, halo), 0.0, 1.0);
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
  @Output() readonly slideWillTransition = new EventEmitter<HeroSlideTransitionPayload>();

  @ViewChild('canvasHost') private canvasHostRef?: ElementRef<HTMLDivElement>;
  @ViewChild('particleCanvas') private canvasRef?: ElementRef<HTMLCanvasElement>;
  @ViewChild('refractFeImage') private refractFeImageRef?: ElementRef<SVGFEImageElement>;

  readonly uid = ++nextComponentUid;
  readonly grainFilterId = `glass-grain-${this.uid}`;
  readonly refractFilterId = `glass-refract-${this.uid}`;

  readonly icons: readonly HeroParticleIconMeta[] = HERO_PARTICLE_ICONS;
  readonly activeIndex = signal(0);
  readonly activeIcon = computed(() => this.icons[this.activeIndex()]);
  readonly isHovering = signal(false);
  readonly isTouching = signal(false);
  readonly reducedMotion = signal(false);
  readonly isCrossfading = signal(false);
  readonly supportsSvgRefraction = signal(false);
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
  private uResolutionLoc: WebGLUniformLocation | null = null;
  private uDprLoc: WebGLUniformLocation | null = null;
  private ctx2d: CanvasRenderingContext2D | null = null;

  // GSAP context, specular quickTo, orb drift, and slide sync timeline
  private gsapCtx: gsap.Context | null = null;
  private slideTimeline: gsap.core.Timeline | null = null;
  private mxQuickTo: gsap.QuickToFunc | null = null;
  private myQuickTo: gsap.QuickToFunc | null = null;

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
    this.setupChromiumRefractionFilter();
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
    this.isHovering.set(true);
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
    this.isHovering.set(false);
    this.clearPointer();
    if (!this.reducedMotion()) {
      this.mxQuickTo?.(50);
      this.myQuickTo?.(35);
    }
    if (this.shouldAutoCycle()) {
      this.startAutoCycle();
    }
  }

  onTouchStart(event: TouchEvent): void {
    if (this.touchResumeTimerId !== null) {
      clearTimeout(this.touchResumeTimerId);
      this.touchResumeTimerId = null;
    }

    this.isTouching.set(true);
    this.stopAutoCycle();

    if (event.touches.length > 0) {
      const touch = event.touches[0];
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
    this.updateSpecularPointer(touch.clientX, touch.clientY);
    if (!this.reducedMotion()) {
      this.updatePointerFromClient(touch.clientX, touch.clientY);
    }
  }

  onTouchEnd(): void {
    this.isTouching.set(false);
    this.isHovering.set(false);
    this.clearPointer();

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

  /**
   * Feature-detects Chromium SVG feDisplacementMap edge refraction and generates
   * a Snell's Law bevel deflection texture map for chromatic R/G/B dispersion.
   */
  private setupChromiumRefractionFilter(): void {
    if (typeof navigator === 'undefined' || typeof window === 'undefined') {
      return;
    }
    const ua = navigator.userAgent || '';
    const isChromium = /Chrom(e|ium)|Edg\//.test(ua) && typeof SVGFEDisplacementMapElement !== 'undefined';
    if (!isChromium) {
      this.supportsSvgRefraction.set(false);
      return;
    }

    const feImg = this.refractFeImageRef?.nativeElement;
    if (!feImg) {
      return;
    }

    try {
      const mapSize = 128;
      const mapCanvas = document.createElement('canvas');
      mapCanvas.width = mapSize;
      mapCanvas.height = mapSize;
      const ctx = mapCanvas.getContext('2d');
      if (!ctx) {
        return;
      }

      const imgData = ctx.createImageData(mapSize, mapSize);
      const data = imgData.data;
      const n1 = 1.0;
      const n2 = 1.48; // Liquid glass refractive index (1.45 - 1.50)

      for (let py = 0; py < mapSize; py++) {
        const ny = (py / (mapSize - 1)) * 2 - 1;
        for (let px = 0; px < mapSize; px++) {
          const nx = (px / (mapSize - 1)) * 2 - 1;
          // Rounded-box radial distance proxy for glass bevel ramp
          const ax = Math.max(0, Math.abs(nx) - 0.35) / 0.65;
          const ay = Math.max(0, Math.abs(ny) - 0.35) / 0.65;
          const bevelDist = Math.min(1, Math.hypot(ax, ay));
          const u = bevelDist * bevelDist * (3 - 2 * bevelDist);

          let offX = 0;
          let offY = 0;
          if (u > 0.001) {
            // Snell's Law: sin(theta_t) = (n1 / n2) * sin(theta_i)
            const thetaI = u * 1.12;
            const sinT = Math.min(0.999, (n1 / n2) * Math.sin(thetaI));
            const thetaT = Math.asin(sinT);
            const deflectNorm = Math.tan(thetaI - thetaT) * 1.35;

            const r = Math.hypot(nx, ny) || 1;
            offX = (nx / r) * deflectNorm;
            offY = (ny / r) * deflectNorm;
          }

          const idx = (py * mapSize + px) * 4;
          data[idx] = Math.max(0, Math.min(255, Math.round(128 + offX * 127)));
          data[idx + 1] = Math.max(0, Math.min(255, Math.round(128 + offY * 127)));
          data[idx + 2] = 128;
          data[idx + 3] = 255;
        }
      }

      ctx.putImageData(imgData, 0, 0);
      const dataUrl = mapCanvas.toDataURL('image/png');
      feImg.setAttribute('href', dataUrl);
      this.supportsSvgRefraction.set(true);
    } catch {
      this.supportsSvgRefraction.set(false);
    }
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
    this.mxQuickTo?.(pctX);
    this.myQuickTo?.(pctY);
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
        antialias: true,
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
    if (!vao || !vbo) {
      gl.deleteProgram(program);
      return false;
    }

    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);

    const strideBytes = VERTEX_STRIDE_FLOATS * 4;
    const posLoc = gl.getAttribLocation(program, 'aPosition');
    const colorLoc = gl.getAttribLocation(program, 'aColor');
    const sizeLoc = gl.getAttribLocation(program, 'aSize');
    const glowLoc = gl.getAttribLocation(program, 'aGlow');

    if (posLoc >= 0) {
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, strideBytes, 0);
    }
    if (colorLoc >= 0) {
      gl.enableVertexAttribArray(colorLoc);
      gl.vertexAttribPointer(colorLoc, 4, gl.FLOAT, false, strideBytes, 2 * 4);
    }
    if (sizeLoc >= 0) {
      gl.enableVertexAttribArray(sizeLoc);
      gl.vertexAttribPointer(sizeLoc, 1, gl.FLOAT, false, strideBytes, 6 * 4);
    }
    if (glowLoc >= 0) {
      gl.enableVertexAttribArray(glowLoc);
      gl.vertexAttribPointer(glowLoc, 1, gl.FLOAT, false, strideBytes, 7 * 4);
    }

    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);

    this.glProgram = program;
    this.glVao = vao;
    this.glVbo = vbo;
    this.uResolutionLoc = gl.getUniformLocation(program, 'uResolution');
    this.uDprLoc = gl.getUniformLocation(program, 'uDpr');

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
    const count = Math.min(this.maxParticles, Math.floor(buf.length / VERTEX_STRIDE_FLOATS));

    gl.viewport(0, 0, Math.round(this.width * this.dpr), Math.round(this.height * this.dpr));
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.useProgram(this.glProgram);
    gl.uniform2f(this.uResolutionLoc, this.width, this.height);
    gl.uniform1f(this.uDprLoc, this.dpr);

    gl.bindVertexArray(this.glVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.glVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, buf);

    gl.drawArrays(gl.POINTS, 0, count);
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
      const qr = Math.round(buf[base + 2] * 255);
      const qg = Math.round(buf[base + 3] * 255);
      const qb = Math.round(buf[base + 4] * 255);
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
