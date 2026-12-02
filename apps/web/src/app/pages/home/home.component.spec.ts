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

  it('replaces studio spheres card with app-hero-particles and moves subhead + trust badges to hero-left-col', () => {
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('.studio-spheres-showcase')).toBeNull();
    expect(el.querySelector('.hero-right-col app-hero-particles')).toBeTruthy();
    expect(el.querySelector('.hero-left-col .hero-cta-row')).toBeTruthy();
    expect(el.querySelector('.hero-left-col .hero-subhead')).toBeTruthy();
    expect(el.querySelector('.hero-left-col .hero-trust-row')).toBeTruthy();
    expect(el.querySelector('.hero-right-col .hero-subhead')).toBeNull();
    expect(el.querySelector('.hero-right-col .hero-trust-row')).toBeNull();
  });
});
