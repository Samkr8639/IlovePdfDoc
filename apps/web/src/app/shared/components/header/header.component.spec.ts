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

  it('opens sleek command search popover with live defaults, filters query, and closes cleanly', () => {
    const el = fixture.nativeElement as HTMLElement;
    const input = el.querySelector<HTMLInputElement>('.header-search-input')!;
    expect(input).toBeTruthy();

    component.onSearchFocus();
    fixture.detectChanges();

    const panel = el.querySelector('.search-dropdown-panel');
    expect(panel).toBeTruthy();
    expect(panel?.textContent).toContain('QUICK JUMP');
    expect(panel?.textContent).toContain('Navigate');
    expect(el.querySelectorAll('.dropdown-item').length).toBe(6);

    input.value = 'watermark';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(panel?.textContent).toContain('SEARCH RESULTS');
    const items = Array.from(el.querySelectorAll('.dropdown-item'));
    expect(items.some((item) => item.textContent?.includes('Watermark PDF'))).toBe(true);

    component.closeSearch();
    fixture.detectChanges();
    expect(el.querySelector('.search-dropdown-panel')).toBeNull();
  });
});
