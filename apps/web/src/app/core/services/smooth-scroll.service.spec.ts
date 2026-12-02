import { TestBed } from '@angular/core/testing';
import { PLATFORM_ID } from '@angular/core';
import { SmoothScrollService } from './smooth-scroll.service';

describe('SmoothScrollService', () => {
  it('initializes safely without matchMedia in jsdom fallback mode', () => {
    TestBed.configureTestingModule({
      providers: [{ provide: PLATFORM_ID, useValue: 'browser' }]
    });

    const service = TestBed.inject(SmoothScrollService);
    expect(() => service.init()).not.toThrow();
    expect(() => service.scrollToTop(true)).not.toThrow();
    expect(() => service.scrollTo(120)).not.toThrow();
    expect(() => service.refresh()).not.toThrow();
    expect(() => service.destroy()).not.toThrow();
  });

  it('initializes Lenis and GSAP ticker when matchMedia is available', () => {
    const originalMatchMedia = window.matchMedia;
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: (query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false
      })
    });

    try {
      TestBed.configureTestingModule({
        providers: [{ provide: PLATFORM_ID, useValue: 'browser' }]
      });

      const service = TestBed.inject(SmoothScrollService);
      expect(() => service.init()).not.toThrow();
      expect(() => service.scrollToTop(true)).not.toThrow();
      expect(() => service.scrollTo(120)).not.toThrow();
      expect(() => service.refresh()).not.toThrow();
      expect(() => service.destroy()).not.toThrow();
    } finally {
      Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        writable: true,
        value: originalMatchMedia
      });
    }
  });

  it('safely no-ops during SSR server rendering', () => {
    TestBed.configureTestingModule({
      providers: [{ provide: PLATFORM_ID, useValue: 'server' }]
    });

    const service = TestBed.inject(SmoothScrollService);
    expect(() => service.init()).not.toThrow();
    expect(() => service.scrollToTop(true)).not.toThrow();
    expect(() => service.destroy()).not.toThrow();
  });
});
