import { TestBed } from '@angular/core/testing';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { PageTransitionService } from './page-transition.service';
import { AnimationService } from './animation.service';
import { ToolRegistryService } from './tool-registry.service';
import { LayoutService } from './layout.service';

describe('PageTransitionService', () => {
  let service: PageTransitionService;
  let layoutService: LayoutService;
  let reducedMotionValue = false;
  let cols: HTMLElement[];
  let caption: HTMLElement;
  let rule: HTMLElement;
  let mainEl: HTMLElement;

  beforeEach(() => {
    reducedMotionValue = false;
    TestBed.configureTestingModule({
      providers: [
        PageTransitionService,
        LayoutService,
        ToolRegistryService,
        {
          provide: AnimationService,
          useValue: {
            get prefersReducedMotion() {
              return reducedMotionValue;
            }
          }
        }
      ]
    });

    service = TestBed.inject(PageTransitionService);
    layoutService = TestBed.inject(LayoutService);

    cols = Array.from({ length: 4 }, () => document.createElement('div'));
    caption = document.createElement('div');
    rule = document.createElement('span');

    mainEl = document.createElement('main');
    mainEl.id = 'main-content';
    document.body.appendChild(mainEl);

    service.registerHosts({
      curtainCols: cols,
      curtainCaption: caption,
      curtainRule: rule
    });
  });

  afterEach(() => {
    service.abortToolRouteCurtain();
    mainEl.remove();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('skips curtain on initial cold load and enables on subsequent tool route navigation', () => {
    expect(service.shouldRunToolRouteCurtain('/merge-pdf')).toBe(false);

    service.markInitialNavigation('/');
    expect(service.shouldRunToolRouteCurtain('/merge-pdf')).toBe(true);
    expect(service.shouldRunToolRouteCurtain('/#tools')).toBe(false);
  });

  it('populates tool metadata eyebrow and title when running route curtain wipe', async () => {
    vi.useFakeTimers();
    service.markInitialNavigation('/');

    const promise = service.runToolRouteCurtain('/merge-pdf');
    expect(service.isCurtainActive()).toBe(true);
    expect(service.curtainEyebrow()).toBe('ORGANIZE PDF');
    expect(service.curtainTitle()).toBe('Merge PDF');

    // Safety timer guarantees resolver unlocks cleanly
    vi.advanceTimersByTime(1100);
    await promise;

    service.abortToolRouteCurtain();
    vi.advanceTimersByTime(600);
  });

  it('plays route curtain with PDFTAILOR STUDIO metadata when navigating back Home from a tool page', async () => {
    vi.useFakeTimers();
    service.markInitialNavigation('/merge-pdf');

    expect(service.shouldRunToolRouteCurtain('/')).toBe(true);
    const promise = service.runToolRouteCurtain('/');
    expect(service.isCurtainActive()).toBe(true);
    expect(service.curtainEyebrow()).toBe('PDFTAILOR STUDIO');
    expect(service.curtainTitle()).toBe('All PDF Tools');

    vi.advanceTimersByTime(1100);
    await promise;

    service.abortToolRouteCurtain();
    vi.advanceTimersByTime(600);
    service.markInitialNavigation('/');
    expect(service.shouldRunToolRouteCurtain('/')).toBe(false);
  });

  it('covers viewport with workspace 4-column curtain before releasing to hideFooter()', async () => {
    vi.useFakeTimers();

    const coverPromise = service.runWorkspaceCurtainCover('/watermark-pdf', 2);
    expect(service.isCurtainActive()).toBe(true);
    expect(service.isWorkspaceCurtainPending()).toBe(true);
    expect(service.curtainEyebrow()).toBe('2 DOCUMENTS UPLOADED · OPENING WORKSPACE');
    expect(service.curtainTitle()).toBe('Watermark PDF');

    vi.advanceTimersByTime(1100);
    await coverPromise;

    layoutService.hideFooter();
    expect(service.isWorkspaceCurtainPending()).toBe(true);

    service.abortToolRouteCurtain();
    vi.advanceTimersByTime(600);
    expect(service.isWorkspaceCurtainPending()).toBe(false);
  });

  it('disables route and workspace curtains cleanly when prefers-reduced-motion is active', async () => {
    reducedMotionValue = true;
    service.markInitialNavigation('/');

    expect(service.canAnimateTransitions()).toBe(false);
    expect(service.shouldRunToolRouteCurtain('/edit-pdf')).toBe(false);

    await service.runWorkspaceCurtainCover('/edit-pdf', 1);
    expect(service.isCurtainActive()).toBe(false);
  });
});
