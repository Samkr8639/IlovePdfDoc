import { describe, it, expect, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Location } from '@angular/common';
import { routes } from './app.routes';
import { provideTranslateService } from '@ngx-translate/core';
import { toolTransitionResolver } from './core/resolvers/tool-transition.resolver';

describe('App Routes: Live vs Coming Soon Navigation', () => {
  let router: Router;
  let location: Location;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideTranslateService({ fallbackLang: 'en' })
      ]
    }).compileComponents();

    router = TestBed.inject(Router);
    location = TestBed.inject(Location);
  });

  const comingSoonPaths = [
    'rotate-pdf',
    'html-to-pdf',
    'unlock-pdf',
    'protect-pdf'
  ];

  for (const path of comingSoonPaths) {
    it(`should NOT navigate to coming soon tool /${path} and redirect to root`, async () => {
      await router.navigateByUrl(`/${path}`);
      expect(location.path()).toBe('');
    });
  }

  it('should allow navigation to live tool /jpg-to-pdf', async () => {
    await router.navigateByUrl('/jpg-to-pdf');
    expect(location.path()).toBe('/jpg-to-pdf');
  });

  it('should redirect legacy /images-to-pdf route to /jpg-to-pdf', async () => {
    await router.navigateByUrl('/images-to-pdf');
    expect(location.path()).toBe('/jpg-to-pdf');
  });

  it('should allow navigation to live tool /powerpoint-to-pdf', async () => {
    await router.navigateByUrl('/powerpoint-to-pdf');
    expect(location.path()).toBe('/powerpoint-to-pdf');
  });

  it('should allow navigation to live tool /excel-to-pdf', async () => {
    await router.navigateByUrl('/excel-to-pdf');
    expect(location.path()).toBe('/excel-to-pdf');
  });

  it('should allow navigation to live tool /word-to-pdf', async () => {
    await router.navigateByUrl('/word-to-pdf');
    expect(location.path()).toBe('/word-to-pdf');
  });

  it('should allow navigation to live tool /edit-pdf', async () => {
    await router.navigateByUrl('/edit-pdf');
    expect(location.path()).toBe('/edit-pdf');
  });

  it('should allow navigation to live tool /watermark-pdf', async () => {
    await router.navigateByUrl('/watermark-pdf');
    expect(location.path()).toBe('/watermark-pdf');
  });

  it('should allow navigation to live tool /sign-pdf', async () => {
    await router.navigateByUrl('/sign-pdf');
    expect(location.path()).toBe('/sign-pdf');
  });

  it('should allow navigation to Phase 2 signer route /sign/:token', async () => {
    await router.navigateByUrl('/sign/sample-token-123456');
    expect(location.path()).toBe('/sign/sample-token-123456');
  });

  it('should allow navigation to live tool /pdf-to-jpg', async () => {
    await router.navigateByUrl('/pdf-to-jpg');
    expect(location.path()).toBe('/pdf-to-jpg');
  });

  it('should allow navigation to live tool /pdf-to-excel', async () => {
    await router.navigateByUrl('/pdf-to-excel');
    expect(location.path()).toBe('/pdf-to-excel');
  });

  it('should allow navigation to live tool /pdf-to-word', async () => {
    await router.navigateByUrl('/pdf-to-word');
    expect(location.path()).toBe('/pdf-to-word');
  });

  it('should allow navigation to live tool /merge-pdf', async () => {
    await router.navigateByUrl('/merge-pdf');
    expect(location.path()).toBe('/merge-pdf');
  });

  it('should attach toolTransitionResolver consistently to every live tool route', () => {
    const toolPaths = [
      'merge-pdf',
      'split-pdf',
      'compress-pdf',
      'pdf-to-word',
      'pdf-to-powerpoint',
      'pdf-to-excel',
      'word-to-pdf',
      'powerpoint-to-pdf',
      'excel-to-pdf',
      'edit-pdf',
      'pdf-to-jpg',
      'jpg-to-pdf',
      'sign-pdf',
      'watermark-pdf'
    ];
    for (const p of toolPaths) {
      const route = routes.find((r) => r.path === p);
      expect(route?.resolve?.['pageTransition']).toBe(toolTransitionResolver);
    }
  });

  it('should attach toolTransitionResolver to the Home route for brand-logo return transitions', () => {
    const homeRoute = routes.find((r) => r.path === '');
    expect(homeRoute?.resolve?.['pageTransition']).toBe(toolTransitionResolver);
  });
});
