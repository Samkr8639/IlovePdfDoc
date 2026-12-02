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
import { HeroParticlesComponent } from './hero-particles.component';

function createSyntheticImageData(width: number, height: number): ImageData {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const inOuterBorder =
        x >= 60 && x <= width - 60 && y >= 40 && y <= height - 40 && (x < 74 || x > width - 74 || y < 54 || y > height - 54);
      const inInnerDetail = x >= 110 && x <= 210 && y >= 110 && y <= 210;

      if (inInnerDetail) {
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

  it('samples varied per-icon counts centered in canvas bounds with Ocean + per-icon accent colors', () => {
    const img = createSyntheticImageData(320, 320);

    const pdfGeom = sampleParticlesFromImageData('pdf', img, DESKTOP_PARTICLE_COUNT, 520, 500);
    const wordGeom = sampleParticlesFromImageData('word', img, DESKTOP_PARTICLE_COUNT, 520, 500);
    const imageGeom = sampleParticlesFromImageData('image', img, DESKTOP_PARTICLE_COUNT, 520, 500);

    expect(pdfGeom.count).toBeGreaterThanOrEqual(20000);
    expect(pdfGeom.count).toBeLessThanOrEqual(28000);
    expect(wordGeom.count).toBeGreaterThan(pdfGeom.count);
    expect(imageGeom.count).toBeLessThan(pdfGeom.count);

    const navy = hexToRgbNormalized(HERO_PARTICLE_COLORS.baseInkHex);
    const pdfAccent = hexToRgbNormalized(HERO_PARTICLE_COLORS.pdfAccentHex);
    const teal = hexToRgbNormalized(HERO_PARTICLE_COLORS.accentVioletHex);

    let navyCount = 0;
    let accentOrTealCount = 0;
    let sumX = 0;
    let sumY = 0;

    for (let i = 0; i < pdfGeom.count; i++) {
      expect(pdfGeom.x[i]).toBeGreaterThan(0);
      expect(pdfGeom.x[i]).toBeLessThan(520);
      expect(pdfGeom.y[i]).toBeGreaterThan(0);
      expect(pdfGeom.y[i]).toBeLessThan(500);
      expect(pdfGeom.size[i]).toBeGreaterThanOrEqual(0.9);
      expect(pdfGeom.size[i]).toBeLessThanOrEqual(2.3);
      expect(pdfGeom.alpha[i]).toBeGreaterThan(0);
      expect(pdfGeom.alpha[i]).toBeLessThanOrEqual(1);

      sumX += pdfGeom.x[i];
      sumY += pdfGeom.y[i];

      const isNavy = Math.abs(pdfGeom.r[i] - navy.r) < 0.01 && Math.abs(pdfGeom.g[i] - navy.g) < 0.01;
      const isAccent =
        (Math.abs(pdfGeom.r[i] - pdfAccent.r) < 0.01 && Math.abs(pdfGeom.b[i] - pdfAccent.b) < 0.01) ||
        (Math.abs(pdfGeom.r[i] - teal.r) < 0.01 && Math.abs(pdfGeom.g[i] - teal.g) < 0.01);

      if (isNavy) navyCount++;
      if (isAccent) accentOrTealCount++;
    }

    // ~80-92% Studio Ink base & remainder signature accents centered in viewport
    const navyRatio = navyCount / pdfGeom.count;
    expect(navyRatio).toBeGreaterThan(0.74);
    expect(navyRatio).toBeLessThan(0.92);
    expect(accentOrTealCount).toBeGreaterThan(0);
    expect(sumX / pdfGeom.count).toBeGreaterThan(200);
    expect(sumX / pdfGeom.count).toBeLessThan(320);
    expect(sumY / pdfGeom.count).toBeGreaterThan(190);
    expect(sumY / pdfGeom.count).toBeLessThan(310);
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
    expect(canvas?.getAttribute('aria-label')).toBe('Dotted PDF icon');
    expect(el.querySelectorAll('.indicator-btn').length).toBe(HERO_PARTICLE_ICONS.length);
    expect(el.querySelector('.caption-label')?.textContent?.trim()).toBe('PDF');

    fixture.destroy();
  });

  it('falls back to Canvas 2D when WebGL2 is unavailable, switches icons on indicator click, and cleans up on destroy', async () => {
    const fake2dCtx = {
      clearRect: vi.fn(),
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
      setTransform: vi.fn(),
      getImageData: vi.fn(() => createSyntheticImageData(360, 360)),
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
    expect(el.querySelector('canvas')?.getAttribute('aria-label')).toBe('Dotted Word icon');

    // Jump to Image icon (index 2)
    buttons[2].click();
    fixture.detectChanges();
    expect(component.activeIndex()).toBe(2);
    expect(el.querySelector('.caption-label')?.textContent?.trim()).toBe('Image');
    expect(el.querySelector('canvas')?.getAttribute('aria-label')).toBe('Dotted Image icon');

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
