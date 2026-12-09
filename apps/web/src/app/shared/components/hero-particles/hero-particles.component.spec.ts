import { PLATFORM_ID } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import {
  DESKTOP_PARTICLE_COUNT,
  FALLBACK_2D_PARTICLE_COUNT,
  HERO_PARTICLE_COLORS,
  HERO_PARTICLE_ICONS,
  MOBILE_PARTICLE_COUNT,
  hexToRgbNormalized,
  resolveParticleBudget,
  sampleParticlesFromImageData,
} from './hero-particle-icons';
import {
  computeExpectedRutherfordDeflection,
  PHYSICS_FIXED_DT,
  simulateIsolatedCoulombScattering,
  stepParticlePhysicsSubstep,
} from './hero-particle-physics';
import { HeroParticlesComponent } from './hero-particles.component';

function createSyntheticImageData(width: number, height: number): ImageData {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const inOuterBorder =
        x >= 60 && x <= width - 60 && y >= 40 && y <= height - 130 && (x < 74 || x > width - 74 || y < 54 || y > height - 144);
      const inInnerDetail = x >= 110 && x <= 210 && y >= 95 && y <= 175;
      const inBottomWordsBand = x >= 70 && x <= width - 70 && y >= height - 70 && y <= height - 35;

      if (inBottomWordsBand) {
        data[idx] = 255;
        data[idx + 1] = 255;
        data[idx + 2] = 0;
        data[idx + 3] = 255;
      } else if (inInnerDetail) {
        data[idx] = 0;
        data[idx + 1] = 255;
        data[idx + 2] = 255;
        data[idx + 3] = 255;
      } else if (inOuterBorder) {
        data[idx] = 255;
        data[idx + 1] = 0;
        data[idx + 2] = 0;
        data[idx + 3] = 255;
      }
    }
  }
  return { data, width, height, colorSpace: 'srgb' } as ImageData;
}

describe('hero-particle-icons sampling utilities', () => {
  it('scales particle budgets across desktop, mobile, low-end, and Canvas 2D fallback', () => {
    expect(resolveParticleBudget(1440, true, 8, 16)).toBe(DESKTOP_PARTICLE_COUNT);
    expect(resolveParticleBudget(375, true, 8, 8)).toBe(MOBILE_PARTICLE_COUNT);
    expect(resolveParticleBudget(1440, true, 4, 8)).toBeLessThan(DESKTOP_PARTICLE_COUNT);
    expect(resolveParticleBudget(1440, false, 8, 8)).toBe(FALLBACK_2D_PARTICLE_COUNT);
  });

  it('samples varied per-icon counts centered in canvas bounds with deep accent cores, ~12% sparkles, and #0B1220 label ink', () => {
    const img = createSyntheticImageData(320, 320);

    const pdfGeom = sampleParticlesFromImageData('pdf', img, DESKTOP_PARTICLE_COUNT, 520, 500);
    const wordGeom = sampleParticlesFromImageData('word', img, DESKTOP_PARTICLE_COUNT, 520, 500);
    const imageGeom = sampleParticlesFromImageData('image', img, DESKTOP_PARTICLE_COUNT, 520, 500);

    expect(pdfGeom.count).toBeGreaterThanOrEqual(22000);
    expect(pdfGeom.count).toBeLessThanOrEqual(28000);
    expect(wordGeom.count).toBeGreaterThan(pdfGeom.count);
    expect(imageGeom.count).toBeLessThan(pdfGeom.count);

    const core = hexToRgbNormalized(HERO_PARTICLE_COLORS.pdfCoreHex);
    const pdfAccent = hexToRgbNormalized(HERO_PARTICLE_COLORS.pdfAccentHex);
    const sparkle = hexToRgbNormalized(HERO_PARTICLE_COLORS.sparkleWhiteHex);
    const wordInk = hexToRgbNormalized(HERO_PARTICLE_COLORS.baseInkHex);

    let coreOrAccentCount = 0;
    let sparkleCount = 0;
    let wordInkCount = 0;
    let bottomWordZoneCount = 0;
    let sumX = 0;
    let sumY = 0;

    for (let i = 0; i < pdfGeom.count; i++) {
      expect(pdfGeom.x[i]).toBeGreaterThan(0);
      expect(pdfGeom.x[i]).toBeLessThan(520);
      expect(pdfGeom.y[i]).toBeGreaterThan(0);
      expect(pdfGeom.y[i]).toBeLessThan(500);
      expect(pdfGeom.size[i]).toBeGreaterThanOrEqual(0.8);
      expect(pdfGeom.size[i]).toBeLessThanOrEqual(2.0);
      expect(pdfGeom.alpha[i]).toBeGreaterThan(0);
      expect(pdfGeom.alpha[i]).toBeLessThanOrEqual(1);

      sumX += pdfGeom.x[i];
      sumY += pdfGeom.y[i];
      if (pdfGeom.y[i] > 320) {
        bottomWordZoneCount++;
      }

      const isCoreOrAccent =
        (Math.abs(pdfGeom.r[i] - core.r) < 0.01 && Math.abs(pdfGeom.b[i] - core.b) < 0.01) ||
        (Math.abs(pdfGeom.r[i] - pdfAccent.r) < 0.01 && Math.abs(pdfGeom.b[i] - pdfAccent.b) < 0.01);
      const isSparkle =
        Math.abs(pdfGeom.r[i] - sparkle.r) < 0.01 &&
        Math.abs(pdfGeom.g[i] - sparkle.g) < 0.01 &&
        Math.abs(pdfGeom.b[i] - sparkle.b) < 0.01;
      const isWordInk =
        Math.abs(pdfGeom.r[i] - wordInk.r) < 0.01 &&
        Math.abs(pdfGeom.g[i] - wordInk.g) < 0.01 &&
        Math.abs(pdfGeom.b[i] - wordInk.b) < 0.01;

      if (isCoreOrAccent) coreOrAccentCount++;
      if (isSparkle) sparkleCount++;
      if (isWordInk) {
        wordInkCount++;
        // Label typography dots use ~85% opacity
        expect(pdfGeom.alpha[i]).toBeGreaterThanOrEqual(0.79);
        expect(pdfGeom.alpha[i]).toBeLessThanOrEqual(0.91);
      }
    }

    const iconCount = Math.max(1, pdfGeom.count - wordInkCount);
    const sparkleRatio = sparkleCount / iconCount;
    expect(sparkleRatio).toBeGreaterThan(0.08);
    expect(sparkleRatio).toBeLessThan(0.18);
    expect(coreOrAccentCount).toBeGreaterThan(wordInkCount);
    expect(wordInkCount).toBeGreaterThan(3000);
    expect(bottomWordZoneCount).toBeGreaterThan(3000);
    expect(sumX / pdfGeom.count).toBeGreaterThan(190);
    expect(sumX / pdfGeom.count).toBeLessThan(330);
    expect(sumY / pdfGeom.count).toBeGreaterThan(190);
    expect(sumY / pdfGeom.count).toBeLessThan(340);
  });

  it('reproduces hyperbolic Rutherford scattering deflection tan(theta/2) = b0 / b under symplectic integration', () => {
    const kQ = 1.8e7;
    const speedVx = 650;
    const impactB = 110;
    const mass = 1.0;

    const expectedTheta = computeExpectedRutherfordDeflection(kQ, 1, mass, speedVx, impactB);
    const sim = simulateIsolatedCoulombScattering({
      startX: -1200,
      impactB,
      speedVx,
      mass,
      coulombKQ: kQ,
      plummerEps: 8,
      dt: PHYSICS_FIXED_DT,
      steps: 600,
    });

    // Finite-range truncation & Plummer softening slightly trim tail impulse; angle matches hyperbolic law closely
    expect(sim.deflectionAngleRad).toBeGreaterThan(0.25);
    expect(Math.abs(sim.deflectionAngleRad - expectedTheta) / expectedTheta).toBeLessThan(0.22);
  });

  it('applies cursor repulsion, momentum transfer wind, boundary restitution, and underdamped spring recovery', () => {
    const state = {
      count: 1,
      width: 400,
      height: 400,
      x: new Float32Array([215]),
      y: new Float32Array([200]),
      vx: new Float32Array([0]),
      vy: new Float32Array([0]),
      mass: new Float32Array([1]),
      invMass: new Float32Array([1]),
      homeX: new Float32Array([200]),
      homeY: new Float32Array([200]),
      pendingHomeX: new Float32Array([200]),
      pendingHomeY: new Float32Array([200]),
      homeAssigned: new Uint8Array([1]),
      assignDelay: new Float32Array([0]),
      phase: new Float32Array([0]),
      fromR: new Float32Array([0.5]),
      fromG: new Float32Array([0.2]),
      fromB: new Float32Array([0.2]),
      toR: new Float32Array([0.5]),
      toG: new Float32Array([0.2]),
      toB: new Float32Array([0.2]),
      curR: new Float32Array([0.5]),
      curG: new Float32Array([0.2]),
      curB: new Float32Array([0.2]),
      fromSize: new Float32Array([1.4]),
      toSize: new Float32Array([1.4]),
      curSize: new Float32Array([1.4]),
      fromAlpha: new Float32Array([0.9]),
      toAlpha: new Float32Array([0.9]),
      curAlpha: new Float32Array([0.9]),
      transitionElapsed: 0,
      transitionActive: false,
      rngState: 123456,
    };

    // Active cursor near (200, 200) pushes dot outward + swipes upward
    for (let s = 0; s < 12; s++) {
      stepParticlePhysicsSubstep(state, {
        dt: PHYSICS_FIXED_DT,
        pointerActive: true,
        pointerX: 200,
        pointerY: 200,
        pointerVx: 0,
        pointerVy: -1200,
        enableThermal: false,
      });
    }

    expect(state.x[0]).toBeGreaterThan(218);
    expect(state.vy[0]).toBeLessThan(-20);

    // Cursor leaves: underdamped spring pulls dot back toward home (200, 200)
    for (let s = 0; s < 180; s++) {
      stepParticlePhysicsSubstep(state, {
        dt: PHYSICS_FIXED_DT,
        pointerActive: false,
        pointerX: -9999,
        pointerY: -9999,
        pointerVx: 0,
        pointerVy: 0,
        enableThermal: false,
      });
    }

    expect(Math.hypot(state.x[0] - 200, state.y[0] - 200)).toBeLessThan(4);
  });
});

describe('HeroParticlesComponent', () => {
  let intersectionCallback: ((entries: IntersectionObserverEntry[]) => void) | null = null;
  let disconnectResizeSpy: ReturnType<typeof vi.fn>;
  let disconnectIntersectionSpy: ReturnType<typeof vi.fn>;
  let matchMediaMatches = false;

  beforeEach(() => {
    matchMediaMatches = false;
    intersectionCallback = null;
    disconnectResizeSpy = vi.fn();
    disconnectIntersectionSpy = vi.fn();

    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        disconnect = disconnectResizeSpy;
      }
    );

    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: (entries: IntersectionObserverEntry[]) => void) {
          intersectionCallback = cb;
        }
        observe = vi.fn();
        disconnect = disconnectIntersectionSpy;
      }
    );

    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('prefers-reduced-motion') ? matchMediaMatches : false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('renders cleanly on SSR server platform without touching browser APIs', async () => {
    await TestBed.configureTestingModule({
      imports: [HeroParticlesComponent],
      providers: [{ provide: PLATFORM_ID, useValue: 'server' }],
    }).compileComponents();

    const fixture = TestBed.createComponent(HeroParticlesComponent);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const canvas = el.querySelector('canvas');
    expect(canvas).toBeTruthy();
    expect(canvas?.getAttribute('role')).toBe('img');
    expect(canvas?.getAttribute('aria-label')).toBe(
      'Dotted PDF icon and particle text: Convert to PDF'
    );
    expect(el.querySelectorAll('.indicator-btn').length).toBe(HERO_PARTICLE_ICONS.length);
    expect(el.querySelector('.caption-label')?.textContent?.trim()).toBe('PDF');

    fixture.destroy();
  });

  it('falls back to Canvas 2D when WebGL2 is unavailable, switches icons on indicator click, and cleans up on destroy', async () => {
    const fake2dCtx = {
      clearRect: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      scale: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      closePath: vi.fn(),
      roundRect: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      fillText: vi.fn(),
      strokeText: vi.fn(),
      measureText: vi.fn(() => ({ width: 18 })),
      setTransform: vi.fn(),
      getImageData: vi.fn(() => createSyntheticImageData(420, 420)),
      lineCap: 'round',
      lineJoin: 'round',
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      font: '',
      textAlign: 'center',
      textBaseline: 'middle',
    } as unknown as CanvasRenderingContext2D;

    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((contextId: string) => {
      if (contextId === 'webgl2') {
        return null;
      }
      if (contextId === '2d') {
        return fake2dCtx;
      }
      return null;
    });

    await TestBed.configureTestingModule({
      imports: [HeroParticlesComponent],
      providers: [{ provide: PLATFORM_ID, useValue: 'browser' }],
    }).compileComponents();

    const fixture: ComponentFixture<HeroParticlesComponent> =
      TestBed.createComponent(HeroParticlesComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();

    expect(component.rendererMode()).toBe('2d');
    expect(component.getParticleCount()).toBeLessThanOrEqual(FALLBACK_2D_PARTICLE_COUNT);

    const el = fixture.nativeElement as HTMLElement;
    const buttons = el.querySelectorAll<HTMLButtonElement>('.indicator-btn');
    expect(buttons.length).toBe(3);

    // Jump to Word icon (index 1)
    buttons[1].click();
    fixture.detectChanges();
    expect(component.activeIndex()).toBe(1);
    expect(el.querySelector('.caption-label')?.textContent?.trim()).toBe('Word');
    expect(el.querySelector('canvas')?.getAttribute('aria-label')).toBe(
      'Dotted Word icon and particle text: Convert to Word'
    );

    // Jump to Image icon (index 2)
    buttons[2].click();
    fixture.detectChanges();
    expect(component.activeIndex()).toBe(2);
    expect(el.querySelector('.caption-label')?.textContent?.trim()).toBe('Image');
    expect(el.querySelector('canvas')?.getAttribute('aria-label')).toBe(
      'Dotted Image icon and particle text: Convert to JPG'
    );

    fixture.destroy();
    expect(disconnectResizeSpy).toHaveBeenCalledTimes(1);
    expect(disconnectIntersectionSpy).toHaveBeenCalledTimes(1);
  });

  it('pauses auto-rotation while cursor hovers the canvas and resumes after pointerleave', async () => {
    vi.useFakeTimers();

    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);

    await TestBed.configureTestingModule({
      imports: [HeroParticlesComponent],
      providers: [{ provide: PLATFORM_ID, useValue: 'browser' }],
    }).compileComponents();

    const fixture = TestBed.createComponent(HeroParticlesComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();

    const canvas = (fixture.nativeElement as HTMLElement).querySelector('canvas')!;
    expect(component.activeIndex()).toBe(0);

    // Hover pauses auto-rotation even across multiple intervals
    canvas.dispatchEvent(new Event('pointerenter'));
    fixture.detectChanges();
    expect(component.isHovering()).toBe(true);

    vi.advanceTimersByTime(8500);
    expect(component.activeIndex()).toBe(0);

    // Leaving resumes auto-rotation
    canvas.dispatchEvent(new Event('pointerleave'));
    fixture.detectChanges();
    expect(component.isHovering()).toBe(false);

    vi.advanceTimersByTime(4100);
    expect(component.activeIndex()).toBe(1);

    fixture.destroy();
  });

  it('respects prefers-reduced-motion by disabling physics RAF and fading between icons', async () => {
    vi.useFakeTimers();
    matchMediaMatches = true;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);

    await TestBed.configureTestingModule({
      imports: [HeroParticlesComponent],
      providers: [{ provide: PLATFORM_ID, useValue: 'browser' }],
    }).compileComponents();

    const fixture = TestBed.createComponent(HeroParticlesComponent);
    const component = fixture.componentInstance;
    const stepPhysicsSpy = vi.spyOn(
      component as unknown as { stepPhysics: (dt: number) => void },
      'stepPhysics'
    );
    const startLoopSpy = vi.spyOn(
      component as unknown as { startAnimationLoop: () => void },
      'startAnimationLoop'
    );

    fixture.detectChanges();

    expect(component.reducedMotion()).toBe(true);
    expect(startLoopSpy).not.toHaveBeenCalled();
    expect(stepPhysicsSpy).not.toHaveBeenCalled();

    const el = fixture.nativeElement as HTMLElement;
    const wordBtn = el.querySelectorAll<HTMLButtonElement>('.indicator-btn')[1];
    wordBtn.click();
    fixture.detectChanges();

    expect(component.isCrossfading()).toBe(true);
    vi.advanceTimersByTime(300);
    fixture.detectChanges();

    expect(component.isCrossfading()).toBe(false);
    expect(component.activeIndex()).toBe(1);
    expect(stepPhysicsSpy).not.toHaveBeenCalled();

    fixture.destroy();
  });

  it('click fires a shockwave and press-and-hold ramps the vortex; listeners are native and passive', async () => {
    const fake2dCtx = {
      clearRect: vi.fn(), save: vi.fn(), restore: vi.fn(), translate: vi.fn(), scale: vi.fn(),
      beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), quadraticCurveTo: vi.fn(), closePath: vi.fn(),
      roundRect: vi.fn(), arc: vi.fn(), fill: vi.fn(), stroke: vi.fn(), fillText: vi.fn(), strokeText: vi.fn(),
      measureText: vi.fn(() => ({ width: 18 })), setTransform: vi.fn(),
      getImageData: vi.fn(() => createSyntheticImageData(420, 420)),
      lineCap: 'round', lineJoin: 'round', fillStyle: '', strokeStyle: '', lineWidth: 1, font: '',
      textAlign: 'center', textBaseline: 'middle',
    } as unknown as CanvasRenderingContext2D;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((id: string) =>
      id === '2d' ? fake2dCtx : null
    );
    const addSpy = vi.spyOn(HTMLCanvasElement.prototype, 'addEventListener');

    await TestBed.configureTestingModule({
      imports: [HeroParticlesComponent],
      providers: [{ provide: PLATFORM_ID, useValue: 'browser' }],
    }).compileComponents();

    const fixture = TestBed.createComponent(HeroParticlesComponent);
    fixture.detectChanges();
    const internals = fixture.componentInstance as unknown as {
      simState: { shocks?: Float32Array } | null;
      pressStrength: number;
      pressStartMs: number;
      pressing: boolean;
      updateDynamics: (dt: number) => void;
    };
    const canvas = (fixture.nativeElement as HTMLElement).querySelector('canvas')!;

    // touch listeners must be passive; pointermove must not be a template binding
    const passiveTouch = addSpy.mock.calls.filter(
      ([type, , opts]) => (type === 'touchstart' || type === 'touchmove') && (opts as AddEventListenerOptions)?.passive === true
    );
    expect(passiveTouch.length).toBe(2);

    const at = (type: string) => new MouseEvent(type, { clientX: 120, clientY: 140, button: 0 });
    canvas.dispatchEvent(at('pointerenter'));
    canvas.dispatchEvent(at('pointermove'));

    // quick click => shock slot activated
    canvas.dispatchEvent(at('pointerdown'));
    expect(canvas.parentElement!.classList.contains('is-pressing')).toBe(true);
    canvas.dispatchEvent(at('pointerup'));
    expect(canvas.parentElement!.classList.contains('is-pressing')).toBe(false);
    const active = () => Array.from(internals.simState!.shocks ?? []).filter((_, k) => k % 4 === 3 && internals.simState!.shocks![k] > 0).length;
    expect(active()).toBe(1);

    // hold: vortex ramps in after the delay, then decays after release
    canvas.dispatchEvent(at('pointerdown'));
    internals.pressStartMs = performance.now() - 600;
    for (let i = 0; i < 20; i++) internals.updateDynamics(0.016);
    expect(internals.pressStrength).toBeGreaterThan(0.8);
    canvas.dispatchEvent(at('pointerup'));
    for (let i = 0; i < 60; i++) internals.updateDynamics(0.016);
    expect(internals.pressStrength).toBe(0);
    expect(active()).toBe(2);

    fixture.destroy();
  });

  it('pauses RAF loop when IntersectionObserver reports the canvas off-screen', async () => {
    const cancelRafSpy = vi.spyOn(window, 'cancelAnimationFrame');
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);

    await TestBed.configureTestingModule({
      imports: [HeroParticlesComponent],
      providers: [{ provide: PLATFORM_ID, useValue: 'browser' }],
    }).compileComponents();

    const fixture = TestBed.createComponent(HeroParticlesComponent);
    fixture.detectChanges();

    expect(intersectionCallback).toBeTruthy();
    intersectionCallback!([{ isIntersecting: false } as IntersectionObserverEntry]);

    expect(cancelRafSpy).toHaveBeenCalled();
    fixture.destroy();
  });
});