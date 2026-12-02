import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { HeaderComponent } from './header.component';
import { LayoutService } from '../../../core/services/layout.service';

describe('HeaderComponent', () => {
  let fixture: ComponentFixture<HeaderComponent>;
  let component: HeaderComponent;
  let layoutService: LayoutService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HeaderComponent],
      providers: [provideRouter([]), provideTranslateService({ fallbackLang: 'en' })]
    }).compileComponents();

    layoutService = TestBed.inject(LayoutService);
    fixture = TestBed.createComponent(HeaderComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture?.destroy();
  });

  it('marks Edit PDF and Watermark PDF as active Live links inside the All PDF Tools mega menu', () => {
    component.openMenu('all');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const megaLinks = Array.from(el.querySelectorAll<HTMLAnchorElement>('.mega-item-link'));

    const editLink = megaLinks.find((a) => a.textContent?.includes('Edit PDF'));
    const watermarkLink = megaLinks.find((a) => a.textContent?.includes('Watermark PDF'));

    expect(editLink).toBeTruthy();
    expect(editLink?.classList.contains('item-disabled')).toBe(false);
    expect(editLink?.textContent).toContain('Live');
    expect(editLink?.getAttribute('href')).toBe('/edit-pdf');

    expect(watermarkLink).toBeTruthy();
    expect(watermarkLink?.classList.contains('item-disabled')).toBe(false);
    expect(watermarkLink?.textContent).toContain('Live');
    expect(watermarkLink?.getAttribute('href')).toBe('/watermark-pdf');
  });

  it('toggles mobile navigation popover via LayoutService without rendering desktop sidebar toggles', () => {
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('.desktop-rail-toggle')).toBeNull();
    expect(el.textContent).not.toContain('Convert PDF');

    el.querySelector<HTMLButtonElement>('.mobile-toggle')?.click();
    fixture.detectChanges();

    expect(layoutService.isMobileSidebarOpen()).toBe(true);
    expect(el.querySelector('.mobile-nav-popover')).toBeTruthy();
  });
});
