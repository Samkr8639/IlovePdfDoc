import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { vi } from 'vitest';
import { HomeComponent } from './home.component';

describe('HomeComponent hero integration', () => {
  let fixture: ComponentFixture<HomeComponent>;

  beforeEach(async () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        disconnect = vi.fn();
      }
    );
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe = vi.fn();
        disconnect = vi.fn();
      }
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);

    await TestBed.configureTestingModule({
      imports: [HomeComponent],
      providers: [provideRouter([]), provideTranslateService({ fallbackLang: 'en' })],
    }).compileComponents();

    fixture = TestBed.createComponent(HomeComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture?.destroy();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('mounts borderless .swap headline alongside liquid glass app-hero-particles', () => {
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('.studio-spheres-showcase')).toBeNull();
    expect(el.querySelector('.hero-right-col app-hero-particles')).toBeTruthy();
    expect(el.querySelector('.hero-right-col .glass-surface')).toBeTruthy();
    expect(el.querySelector('.hero-right-col .glass-backdrop')).toBeTruthy();
    expect(el.querySelectorAll('.hero-right-col .glass-orb').length).toBe(4);
    expect(el.querySelector('.hero-left-col .swap__bg')).toBeTruthy();
    expect(el.querySelector('.hero-left-col .swap__word')).toBeTruthy();
    expect(el.querySelector('.hero-left-col .hero-cta-row')).toBeTruthy();
    expect(el.querySelector('.hero-left-col .hero-subhead')).toBeTruthy();
    expect(el.querySelector('.hero-left-col .hero-trust-row')).toBeTruthy();
  });

  it('synchronizes borderless .swap headline word with hero particle carousel indicators', () => {
    const component = fixture.componentInstance;
    const el = fixture.nativeElement as HTMLElement;
    const swapRoot = el.querySelector<HTMLElement>('.swap');

    expect(swapRoot).toBeTruthy();
    expect(component.swapText()).toBe('tailor PDFs');
    expect(swapRoot?.getAttribute('data-swap-icon')).toBe('pdf');

    const wordBtn = el.querySelector<HTMLButtonElement>('.indicator-btn[data-icon="word"]');
    const imgBtn = el.querySelector<HTMLButtonElement>('.indicator-btn[data-icon="image"]');
    expect(wordBtn).toBeTruthy();
    expect(imgBtn).toBeTruthy();

    wordBtn?.click();
    fixture.detectChanges();
    expect(component.swapText()).toBe('tailor Word');
    expect(component.activeSlideMeta().accentHex).toBe('#2B5CE6');
    expect(swapRoot?.getAttribute('data-swap-icon')).toBe('word');

    imgBtn?.click();
    fixture.detectChanges();
    expect(component.swapText()).toBe('convert files');
    expect(component.activeSlideMeta().accentHex).toBe('#F97316');
    expect(swapRoot?.getAttribute('data-swap-icon')).toBe('image');
  });
});
