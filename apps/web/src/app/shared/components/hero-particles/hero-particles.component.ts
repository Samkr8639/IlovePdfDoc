import { isPlatformBrowser } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  NgZone,
  OnDestroy,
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

const AUTO_CYCLE_INTERVAL_MS = 4000;
const MORPH_DURATION_SEC = 1.35;
const MORPH_MAX_STAGGER = 0.34;
const REPULSION_RADIUS_PX = 155;
const REPULSION_STRENGTH = 6.4;
const SWIRL_STRENGTH = 2.4;
const JITTER_STRENGTH = 1.15;
const SPRING_STIFFNESS = 0.072;
const VELOCITY_DAMPING = 0.88;
const IDLE_BREATHE_AMPLITUDE = 1.15;
const REDUCED_MOTION_FADE_MS = 240;

const VERTEX_SHADER_SOURCE = `#version 300 es
precision highp float;

in vec2 aPosition;
in vec4 aColor;
in float aSize;

uniform vec2 uResolution;
uniform float uDpr;

out vec4 vColor;

void main() {
  vec2 zeroToOne = aPosition / uResolution;
  vec2 zeroToTwo = zeroToOne * 2.0;
  vec2 clipSpace = zeroToTwo - 1.0;

  gl_Position = vec4(clipSpace.x, -clipSpace.y, 0.0, 1.0);
  gl_PointSize = clamp(aSize * uDpr, 1.0, 8.0);
  vColor = aColor;
}
`;

const FRAGMENT_SHADER_SOURCE = `#version 300 es
precision highp float;

in vec4 vColor;
out vec4 outColor;

void main() {
  vec2 coord = gl_PointCoord - vec2(0.5);
  float dist = length(coord);
  if (dist > 0.5) {
    discard;
  }

  float edgeAlpha = 1.0 - smoothstep(0.36, 0.5, dist);
  float alpha = vColor.a * edgeAlpha;
  outColor = vec4(vColor.rgb * alpha, alpha);
}
`;

const STRIDE_FLOATS = 7;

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

  @ViewChild('canvasHost') private canvasHostRef?: ElementRef<HTMLDivElement>;
  @ViewChild('particleCanvas') private canvasRef?: ElementRef<HTMLCanvasElement>;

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

  private sampledCache = new Map<HeroParticleIconId, SampledIconGeometry>();
  private offscreenSampleCanvas: HTMLCanvasElement | null = null;

  // Flat Float32Array physics + morph buffers (zero per-particle heap objects)
  private x = new Float32Array(0);
  private y = new Float32Array(0);
  private vx = new Float32Array(0);
  private vy = new Float32Array(0);
  private homeX = new Float32Array(0);
  private homeY = new Float32Array(0);
  private fromX = new Float32Array(0);
  private fromY = new Float32Array(0);
  private toX = new Float32Array(0);
  private toY = new Float32Array(0);
  private arcFactor = new Float32Array(0);
  private morphDelay = new Float32Array(0);
  private phase = new Float32Array(0);

  private fromR = new Float32Array(0);
  private fromG = new Float32Array(0);
  private fromB = new Float32Array(0);
  private toR = new Float32Array(0);
  private toG = new Float32Array(0);
  private toB = new Float32Array(0);
  private curR = new Float32Array(0);
  private curG = new Float32Array(0);
  private curB = new Float32Array(0);

  private fromSize = new Float32Array(0);
  private toSize = new Float32Array(0);
  private curSize = new Float32Array(0);
  private fromAlpha = new Float32Array(0);
  private toAlpha = new Float32Array(0);
  private curAlpha = new Float32Array(0);

  // Interleaved WebGL vertex staging array [x, y, r, g, b, alpha, size]
  private vertexStaging = new Float32Array(0);

  // WebGL2 / 2D rendering handles
  private gl: WebGL2RenderingContext | null = null;
  private glProgram: WebGLProgram | null = null;
  private glVao: WebGLVertexArrayObject | null = null;
  private glVbo: WebGLBuffer | null = null;
  private uResolutionLoc: WebGLUniformLocation | null = null;
  private uDprLoc: WebGLUniformLocation | null = null;
  private ctx2d: CanvasRenderingContext2D | null = null;

  // Morph, pointer, timers, observers, and loop flags
  private morphState = { progress: 1 };
  private morphTween: gsap.core.Tween | null = null;
  private pointerActive = false;
  private pointerX = -9999;
  private pointerY = -9999;
  private pointerPrevX = -9999;
  private pointerPrevY = -9999;
  private pointerVelX = 0;
  private pointerVelY = 0;

  private rafId: number | null = null;
  private lastFrameMs = 0;
  private elapsedSec = 0;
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
    this.measureHost();
    this.initRenderer(canvas);
    this.sampleAllIcons();
    this.initBuffersFromIcon(this.icons[0].id);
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

    if (this.touchResumeTimerId !== null) {
      clearTimeout(this.touchResumeTimerId);
      this.touchResumeTimerId = null;
    }
    if (this.fadeTimerId !== null) {
      clearTimeout(this.fadeTimerId);
      this.fadeTimerId = null;
    }

    this.morphTween?.kill();
    this.morphTween = null;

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
    // Reset timer cadence so manual selection gives user a full viewing cycle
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

    if (!this.reducedMotion()) {
      this.updatePointerFromClient(event.clientX, event.clientY);
    }
  }

  onPointerMove(event: PointerEvent): void {
    if (event.pointerType === 'touch' || this.reducedMotion()) {
      return;
    }
    this.updatePointerFromClient(event.clientX, event.clientY);
  }

  onPointerLeave(): void {
    this.isHovering.set(false);
    this.clearPointer();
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

    if (!this.reducedMotion() && event.touches.length > 0) {
      const touch = event.touches[0];
      this.updatePointerFromClient(touch.clientX, touch.clientY);
    }
  }

  onTouchMove(event: TouchEvent): void {
    if (this.reducedMotion() || event.touches.length === 0) {
      return;
    }
    const touch = event.touches[0];
    this.updatePointerFromClient(touch.clientX, touch.clientY);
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

  /**
   * Exposed primarily for deterministic unit test inspection of buffer capacity & physics state.
   */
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
    if (reduced) {
      this.morphTween?.kill();
      this.morphTween = null;
      this.clearPointer();
      this.snapToIcon(this.activeIcon().id);
      this.stopAnimationLoop();
      this.renderCurrentFrame();
    }
    this.syncRuntimeState();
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

    // Seamless fallback to Canvas 2D with adjusted particle budget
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

    const strideBytes = STRIDE_FLOATS * 4;
    const posLoc = gl.getAttribLocation(program, 'aPosition');
    const colorLoc = gl.getAttribLocation(program, 'aColor');
    const sizeLoc = gl.getAttribLocation(program, 'aSize');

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

  private allocateBuffers(count: number): void {
    this.x = new Float32Array(count);
    this.y = new Float32Array(count);
    this.vx = new Float32Array(count);
    this.vy = new Float32Array(count);
    this.homeX = new Float32Array(count);
    this.homeY = new Float32Array(count);
    this.fromX = new Float32Array(count);
    this.fromY = new Float32Array(count);
    this.toX = new Float32Array(count);
    this.toY = new Float32Array(count);
    this.arcFactor = new Float32Array(count);
    this.morphDelay = new Float32Array(count);
    this.phase = new Float32Array(count);

    this.fromR = new Float32Array(count);
    this.fromG = new Float32Array(count);
    this.fromB = new Float32Array(count);
    this.toR = new Float32Array(count);
    this.toG = new Float32Array(count);
    this.toB = new Float32Array(count);
    this.curR = new Float32Array(count);
    this.curG = new Float32Array(count);
    this.curB = new Float32Array(count);

    this.fromSize = new Float32Array(count);
    this.toSize = new Float32Array(count);
    this.curSize = new Float32Array(count);
    this.fromAlpha = new Float32Array(count);
    this.toAlpha = new Float32Array(count);
    this.curAlpha = new Float32Array(count);

    this.vertexStaging = new Float32Array(count * STRIDE_FLOATS);

    if (this.gl && this.glVbo) {
      this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.glVbo);
      this.gl.bufferData(this.gl.ARRAY_BUFFER, this.vertexStaging.byteLength, this.gl.DYNAMIC_DRAW);
      this.gl.bindBuffer(this.gl.ARRAY_BUFFER, null);
    }
  }

  private initBuffersFromIcon(iconId: HeroParticleIconId): void {
    const geom = this.sampledCache.get(iconId);
    if (!geom || this.maxParticles === 0) {
      return;
    }

    this.allocateBuffers(this.maxParticles);

    for (let i = 0; i < this.maxParticles; i++) {
      const srcIdx = i % geom.count;
      const visible = i < geom.count;

      const px = geom.x[srcIdx];
      const py = geom.y[srcIdx];
      const alpha = visible ? geom.alpha[srcIdx] : 0;

      this.x[i] = px;
      this.y[i] = py;
      this.homeX[i] = px;
      this.homeY[i] = py;
      this.fromX[i] = px;
      this.fromY[i] = py;
      this.toX[i] = px;
      this.toY[i] = py;

      this.fromR[i] = this.toR[i] = this.curR[i] = geom.r[srcIdx];
      this.fromG[i] = this.toG[i] = this.curG[i] = geom.g[srcIdx];
      this.fromB[i] = this.toB[i] = this.curB[i] = geom.b[srcIdx];
      this.fromSize[i] = this.toSize[i] = this.curSize[i] = geom.size[srcIdx];
      this.fromAlpha[i] = this.toAlpha[i] = this.curAlpha[i] = alpha;

      this.phase[i] = Math.random() * Math.PI * 2;
      this.morphDelay[i] = Math.random() * MORPH_MAX_STAGGER;
      this.arcFactor[i] = (Math.random() - 0.5) * 32;
    }
  }

  private snapToIcon(iconId: HeroParticleIconId): void {
    const geom = this.sampledCache.get(iconId);
    if (!geom) {
      return;
    }

    for (let i = 0; i < this.maxParticles; i++) {
      const srcIdx = i % geom.count;
      const visible = i < geom.count;

      const px = geom.x[srcIdx];
      const py = geom.y[srcIdx];
      const alpha = visible ? geom.alpha[srcIdx] : 0;

      this.x[i] = px;
      this.y[i] = py;
      this.vx[i] = 0;
      this.vy[i] = 0;
      this.homeX[i] = px;
      this.homeY[i] = py;
      this.fromX[i] = px;
      this.fromY[i] = py;
      this.toX[i] = px;
      this.toY[i] = py;

      this.curR[i] = this.toR[i] = this.fromR[i] = geom.r[srcIdx];
      this.curG[i] = this.toG[i] = this.fromG[i] = geom.g[srcIdx];
      this.curB[i] = this.toB[i] = this.fromB[i] = geom.b[srcIdx];
      this.curSize[i] = this.toSize[i] = this.fromSize[i] = geom.size[srcIdx];
      this.curAlpha[i] = this.toAlpha[i] = this.fromAlpha[i] = alpha;
    }
  }

  private transitionToIndex(nextIndex: number): void {
    const nextMeta = this.icons[nextIndex];
    this.activeIndex.set(nextIndex);

    if (this.reducedMotion()) {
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

    const nextGeom = this.sampledCache.get(nextMeta.id);
    if (!nextGeom) {
      return;
    }

    this.morphTween?.kill();

    for (let i = 0; i < this.maxParticles; i++) {
      // Snapshot current home & appearance as morph origin
      this.fromX[i] = this.homeX[i];
      this.fromY[i] = this.homeY[i];
      this.fromR[i] = this.curR[i];
      this.fromG[i] = this.curG[i];
      this.fromB[i] = this.curB[i];
      this.fromSize[i] = this.curSize[i];
      this.fromAlpha[i] = this.curAlpha[i];

      // Target assignment by index; wrap extras back into the new silhouette & fade out
      const targetIdx = i % nextGeom.count;
      const isVisibleInNext = i < nextGeom.count;
      this.toX[i] = nextGeom.x[targetIdx];
      this.toY[i] = nextGeom.y[targetIdx];
      this.toR[i] = nextGeom.r[targetIdx];
      this.toG[i] = nextGeom.g[targetIdx];
      this.toB[i] = nextGeom.b[targetIdx];
      this.toSize[i] = nextGeom.size[targetIdx];
      this.toAlpha[i] = isVisibleInNext ? nextGeom.alpha[targetIdx] : 0;

      // Refresh per-particle organic stagger and curl arc for every morph
      this.morphDelay[i] = Math.random() * MORPH_MAX_STAGGER;
      this.arcFactor[i] = (Math.random() - 0.5) * 30;
    }

    this.morphState.progress = 0;
    this.ngZone.runOutsideAngular(() => {
      this.morphTween = gsap.to(this.morphState, {
        progress: 1,
        duration: MORPH_DURATION_SEC,
        ease: 'expo.out',
        onUpdate: () => {
          this.applyMorphProgress(this.morphState.progress);
        },
        onComplete: () => {
          this.applyMorphProgress(1);
          this.morphTween = null;
        },
      });
    });
  }

  private applyMorphProgress(progress: number): void {
    const count = this.maxParticles;
    for (let i = 0; i < count; i++) {
      const delay = this.morphDelay[i];
      const raw = (progress - delay) / (1 - delay);
      const t = raw <= 0 ? 0 : raw >= 1 ? 1 : raw;

      // Smooth cubic ease paired with perpendicular arc curve for organic swarm migration
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) * 0.5;
      const dx = this.toX[i] - this.fromX[i];
      const dy = this.toY[i] - this.fromY[i];
      const invLen = Math.hypot(dx, dy) > 1e-3 ? 1 / Math.hypot(dx, dy) : 0;
      const arc = Math.sin(eased * Math.PI) * this.arcFactor[i];

      this.homeX[i] = this.fromX[i] + dx * eased + -dy * invLen * arc;
      this.homeY[i] = this.fromY[i] + dy * eased + dx * invLen * arc;

      this.curR[i] = this.fromR[i] + (this.toR[i] - this.fromR[i]) * eased;
      this.curG[i] = this.fromG[i] + (this.toG[i] - this.fromG[i]) * eased;
      this.curB[i] = this.fromB[i] + (this.toB[i] - this.fromB[i]) * eased;
      this.curSize[i] = this.fromSize[i] + (this.toSize[i] - this.fromSize[i]) * eased;
      this.curAlpha[i] = this.fromAlpha[i] + (this.toAlpha[i] - this.fromAlpha[i]) * eased;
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
    const nextBudget = resolveParticleBudget(
      window.innerWidth || nextW,
      this.rendererMode() === 'webgl2',
      hwThreads,
      devMem
    );

    const budgetChanged = nextBudget !== this.budget;
    this.budget = nextBudget;
    this.sampleAllIcons();

    const activeGeom = this.sampledCache.get(this.activeIcon().id);
    if (!activeGeom) {
      return;
    }

    if (budgetChanged) {
      this.morphTween?.kill();
      this.morphTween = null;
      this.initBuffersFromIcon(this.activeIcon().id);
    } else {
      const scaleX = prevW > 0 ? nextW / prevW : 1;
      const scaleY = prevH > 0 ? nextH / prevH : 1;

      for (let i = 0; i < this.maxParticles; i++) {
        const targetIdx = i % activeGeom.count;
        const visible = i < activeGeom.count;
        this.x[i] *= scaleX;
        this.y[i] *= scaleY;
        this.toX[i] = activeGeom.x[targetIdx];
        this.toY[i] = activeGeom.y[targetIdx];
        this.homeX[i] = activeGeom.x[targetIdx];
        this.homeY[i] = activeGeom.y[targetIdx];
        this.toAlpha[i] = visible ? activeGeom.alpha[targetIdx] : 0;
        this.curAlpha[i] = this.toAlpha[i];
      }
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
    this.ngZone.runOutsideAngular(() => {
      const tick = (nowMs: number) => {
        if (this.destroyed || !this.isVisibleInViewport || !this.isDocumentVisible || this.reducedMotion()) {
          this.rafId = null;
          return;
        }

        const dtMs = Math.min(34, Math.max(4, nowMs - this.lastFrameMs));
        this.lastFrameMs = nowMs;
        this.stepPhysics(dtMs);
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

    if (this.pointerActive) {
      this.pointerVelX = (nx - this.pointerPrevX) * 0.35;
      this.pointerVelY = (ny - this.pointerPrevY) * 0.35;
    } else {
      this.pointerVelX = 0;
      this.pointerVelY = 0;
    }

    this.pointerPrevX = nx;
    this.pointerPrevY = ny;
    this.pointerX = nx;
    this.pointerY = ny;
    this.pointerActive = true;
  }

  private clearPointer(): void {
    this.pointerActive = false;
    this.pointerX = -9999;
    this.pointerY = -9999;
    this.pointerVelX = 0;
    this.pointerVelY = 0;
  }

  private stepPhysics(dtMs: number): void {
    const dtScale = dtMs / 16.6667;
    this.elapsedSec += dtMs * 0.001;
    const timeSec = this.elapsedSec;

    const count = this.maxParticles;
    const pActive = this.pointerActive;
    const px = this.pointerX;
    const py = this.pointerY;
    const radiusSq = REPULSION_RADIUS_PX * REPULSION_RADIUS_PX;
    const damping = Math.pow(VELOCITY_DAMPING, dtScale);

    // Decay pointer movement inertia smoothly
    this.pointerVelX *= 0.85;
    this.pointerVelY *= 0.85;

    for (let i = 0; i < count; i++) {
      const ph = this.phase[i];
      // Gentle living sine drift around home target
      const targetX = this.homeX[i] + Math.sin(timeSec * 1.45 + ph) * IDLE_BREATHE_AMPLITUDE;
      const targetY = this.homeY[i] + Math.cos(timeSec * 1.2 + ph * 1.3) * IDLE_BREATHE_AMPLITUDE;

      let curX = this.x[i];
      let curY = this.y[i];
      let curVx = this.vx[i];
      let curVy = this.vy[i];

      // Spring pull back toward home
      curVx += (targetX - curX) * SPRING_STIFFNESS * dtScale;
      curVy += (targetY - curY) * SPRING_STIFFNESS * dtScale;

      if (pActive) {
        const dx = curX - px;
        const dy = curY - py;
        const distSq = dx * dx + dy * dy;

        if (distSq < radiusSq) {
          const dist = Math.sqrt(distSq);
          const prox = 1 - dist / REPULSION_RADIUS_PX;
          const forceFalloff = prox * prox * (0.4 + 0.6 * prox);

          let dirX: number;
          let dirY: number;
          if (dist > 0.01) {
            dirX = dx / dist;
            dirY = dy / dist;
          } else {
            dirX = Math.cos(ph);
            dirY = Math.sin(ph);
          }

          // Perpendicular swirl direction alternates per particle for liquid vortex burst
          const spinSign = (i & 1) === 0 ? 1 : -1;
          const swirlX = -dirY * spinSign;
          const swirlY = dirX * spinSign;

          // Subtle time-varying angular burst
          const jitter = Math.sin(ph * 4.1 + timeSec * 12.0) * JITTER_STRENGTH;
          const radialPush = REPULSION_STRENGTH * forceFalloff * dtScale;
          const swirlPush = SWIRL_STRENGTH * forceFalloff * dtScale;

          curVx += dirX * radialPush + swirlX * swirlPush + dirY * jitter * forceFalloff + this.pointerVelX * forceFalloff * 0.28;
          curVy += dirY * radialPush + swirlY * swirlPush - dirX * jitter * forceFalloff + this.pointerVelY * forceFalloff * 0.28;
        }
      }

      curVx *= damping;
      curVy *= damping;
      curX += curVx * dtScale;
      curY += curVy * dtScale;

      this.x[i] = curX;
      this.y[i] = curY;
      this.vx[i] = curVx;
      this.vy[i] = curVy;
    }
  }

  private renderCurrentFrame(): void {
    if (this.gl && this.glProgram && this.glVao && this.glVbo) {
      this.renderWebGL2();
    } else if (this.ctx2d) {
      this.renderCanvas2D();
    }
  }

  private renderWebGL2(): void {
    const gl = this.gl!;
    const count = this.maxParticles;
    const buf = this.vertexStaging;

    for (let i = 0; i < count; i++) {
      const base = i * STRIDE_FLOATS;
      buf[base] = this.x[i];
      buf[base + 1] = this.y[i];
      buf[base + 2] = this.curR[i];
      buf[base + 3] = this.curG[i];
      buf[base + 4] = this.curB[i];
      buf[base + 5] = this.curAlpha[i];
      buf[base + 6] = this.curSize[i];
    }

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

  private renderCanvas2D(): void {
    const ctx = this.ctx2d!;
    const count = this.maxParticles;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);

    // Group draw calls into quantized color+alpha buckets so Canvas 2D stays ~60fps without WebGL2
    const buckets = new Map<string, number[]>();

    for (let i = 0; i < count; i++) {
      const a = this.curAlpha[i];
      if (a <= 0.02) {
        continue;
      }
      const qr = Math.round(this.curR[i] * 255);
      const qg = Math.round(this.curG[i] * 255);
      const qb = Math.round(this.curB[i] * 255);
      const qa = Math.round(a * 4) / 4; // 4 clean alpha tiers
      const key = `rgba(${qr},${qg},${qb},${qa})`;

      let indices = buckets.get(key);
      if (!indices) {
        indices = [];
        buckets.set(key, indices);
      }
      indices.push(i);
    }

    const tau = Math.PI * 2;
    for (const [fillStyle, indices] of buckets.entries()) {
      ctx.fillStyle = fillStyle;
      ctx.beginPath();
      for (let k = 0; k < indices.length; k++) {
        const idx = indices[k];
        const px = this.x[idx];
        const py = this.y[idx];
        const rad = this.curSize[idx] * 0.5;
        ctx.moveTo(px + rad, py);
        ctx.arc(px, py, rad, 0, tau);
      }
      ctx.fill();
    }
  }
}
