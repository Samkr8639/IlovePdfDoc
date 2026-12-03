import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { DropzoneComponent } from './dropzone.component';
import { ToolRegistryService } from '../../../core/services/tool-registry.service';
import { PageTransitionService } from '../../../core/services/page-transition.service';

describe('DropzoneComponent', () => {
  let component: DropzoneComponent;
  let fixture: ComponentFixture<DropzoneComponent>;
  let pageTransitionMock: {
    canAnimateTransitions: ReturnType<typeof vi.fn>;
    runWorkspaceCurtainCover: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    pageTransitionMock = {
      canAnimateTransitions: vi.fn().mockReturnValue(false),
      runWorkspaceCurtainCover: vi.fn().mockResolvedValue(undefined)
    };

    await TestBed.configureTestingModule({
      imports: [DropzoneComponent],
      providers: [
        provideRouter([]),
        {
          provide: ToolRegistryService,
          useValue: {
            getToolByRoute: vi.fn().mockReturnValue(null)
          }
        },
        {
          provide: PageTransitionService,
          useValue: pageTransitionMock
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(DropzoneComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('creates the component with initial empty state (no ball visible)', () => {
    expect(component).toBeTruthy();
    expect(component.hasBall()).toBe(false);
    expect(component.uploadedCount()).toBe(0);
    const compiled = fixture.nativeElement as HTMLElement;
    const ballEl = compiled.querySelector('.file-ball');
    expect(ballEl).toBeTruthy();
    expect(ballEl?.classList.contains('visible')).toBe(false);
  });

  it('spawns the file at the launch position when user selects a file', () => {
    const file = new File(['test content'], 'sample-invoice.pdf', { type: 'application/pdf' });
    const event = {
      target: {
        files: [file],
        value: ''
      }
    } as unknown as Event;

    component.onFileInputChange(event);
    fixture.detectChanges();

    expect(component.hasBall()).toBe(true);
    expect(component.ballLabel()).toBe('sample-invoice.pdf');
    expect(component.fileBadge()).toBe('PDF');

    const compiled = fixture.nativeElement as HTMLElement;
    const ballEl = compiled.querySelector('.file-ball');
    expect(ballEl?.classList.contains('visible')).toBe(true);
  });

  it('computes correct extension badge for different file types', () => {
    const jpgFile = new File(['image'], 'photo.jpg', { type: 'image/jpeg' });
    const event = {
      target: {
        files: [jpgFile],
        value: ''
      }
    } as unknown as Event;

    component.onFileInputChange(event);
    expect(component.fileBadge()).toBe('JPG');
  });

  it('launches the file into the net and emits filesSelected on score', async () => {
    vi.useFakeTimers();
    (component as any).reduceMotion = true;
    const file = new File(['test'], 'contract.pdf', { type: 'application/pdf' });
    const emitSpy = vi.fn();
    component.filesSelected.subscribe(emitSpy);

    // Select file
    component.onFileInputChange({
      target: { files: [file], value: '' }
    } as unknown as Event);

    expect(component.hasBall()).toBe(true);

    // User takes shot / launches file into net
    component.takeShot();

    // Fast-forward score timeline timers
    vi.advanceTimersByTime(2000);

    expect(emitSpy).toHaveBeenCalledWith([file]);
    expect(component.uploadedCount()).toBe(1);
    expect(component.hasBall()).toBe(false);

    vi.useRealTimers();
  });

  it('sweeps workspace 4-column curtain before emitting filesSelected when animations are enabled', async () => {
    vi.useFakeTimers();
    let resolveCurtain!: () => void;
    const deferredCurtain = new Promise<void>((res) => {
      resolveCurtain = res;
    });
    pageTransitionMock.canAnimateTransitions.mockReturnValue(true);
    pageTransitionMock.runWorkspaceCurtainCover.mockReturnValue(deferredCurtain);

    const file = new File(['test'], 'deck.pdf', { type: 'application/pdf' });
    const emitSpy = vi.fn();
    component.filesSelected.subscribe(emitSpy);

    component.onFileInputChange({
      target: { files: [file], value: '' }
    } as unknown as Event);

    // Trigger post-hoop-score timeline directly and advance past progress bar + 220ms beat
    (component as any).runScoreTimeline();
    vi.advanceTimersByTime(1650);

    expect(pageTransitionMock.runWorkspaceCurtainCover).toHaveBeenCalledTimes(1);
    expect(emitSpy).not.toHaveBeenCalled();

    // Once curtain locks over Dropzone and resolves, filesSelected fires cleanly underneath
    resolveCurtain();
    await Promise.resolve();
    await Promise.resolve();

    expect(emitSpy).toHaveBeenCalledWith([file]);
    vi.useRealTimers();
  });

  it('rejects unsupported file extensions before playing hoop animation when validateOnSelect is true', () => {
    fixture.componentRef.setInput('acceptedTypes', '.jpg,.png,image/jpeg,image/png');
    fixture.componentRef.setInput('validateOnSelect', true);
    fixture.detectChanges();

    const rejectedSpy = vi.fn();
    component.filesRejected.subscribe(rejectedSpy);

    const svgFile = new File(['<svg></svg>'], 'icon.svg', { type: 'image/svg+xml' });
    component.onFileInputChange({
      target: { files: [svgFile], value: '' }
    } as unknown as Event);

    expect(rejectedSpy).toHaveBeenCalledWith([svgFile]);
    expect(component.hasBall()).toBe(false);
    expect(component.uploadedCount()).toBe(0);
    expect(pageTransitionMock.runWorkspaceCurtainCover).not.toHaveBeenCalled();
  });

  it('rejects files exceeding maxFiles and maxFileSizeBytes before hoop animation when validateOnSelect is true', () => {
    fixture.componentRef.setInput('acceptedTypes', '.pdf,application/pdf');
    fixture.componentRef.setInput('validateOnSelect', true);
    fixture.componentRef.setInput('maxFiles', 2);
    fixture.componentRef.setInput('maxFileSizeBytes', 10 * 1024 * 1024);
    fixture.componentRef.setInput('limitInfo', 'Up to 2 files • Max 10 MB each');
    fixture.detectChanges();

    const validationSpy = vi.fn();
    component.validationRejected.subscribe(validationSpy);

    // 3 files when maxFiles = 2
    const smallFiles = [
      new File(['%PDF'], 'a.pdf', { type: 'application/pdf' }),
      new File(['%PDF'], 'b.pdf', { type: 'application/pdf' }),
      new File(['%PDF'], 'c.pdf', { type: 'application/pdf' })
    ];
    component.onFileInputChange({
      target: { files: smallFiles, value: '' }
    } as unknown as Event);

    expect(validationSpy).toHaveBeenCalledTimes(1);
    expect(validationSpy.mock.calls[0][0].reason).toBe('count');
    expect(component.hasBall()).toBe(false);

    // 1 oversized file (12 MB > 10 MB)
    const oversized = new File(['%PDF'], 'huge.pdf', { type: 'application/pdf' });
    Object.defineProperty(oversized, 'size', { value: 12 * 1024 * 1024 });
    component.onFileInputChange({
      target: { files: [oversized], value: '' }
    } as unknown as Event);

    expect(validationSpy).toHaveBeenCalledTimes(2);
    expect(validationSpy.mock.calls[1][0].reason).toBe('file-size');
    expect(validationSpy.mock.calls[1][0].message).toContain('10 MB');
    expect(component.hasBall()).toBe(false);

    const limitChip = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="dropzone-limit-chip"]');
    expect(limitChip?.textContent).toContain('Up to 2 files • Max 10 MB each');
  });
});
