import { TestBed } from '@angular/core/testing';
import { DownloadSuccessService } from '../../../core/services/download-success.service';
import { FileDownloadService } from '../../../core/services/file-download.service';
import { DownloadSuccessComponent } from './download-success.component';
import { STAGE, advance, launch } from './download-shot';

describe('Download success slam dunk', () => {
  afterEach(() => delete window.showSaveFilePicker);

  it('throws the file through the middle of the rim, then bounces it to rest', () => {
    const shot = launch();
    let scoredAt: number | null = null;
    let bounces = 0;
    for (let i = 0; i < 600 && !shot.resting; i++) {
      const event = advance(shot, 1 / 120);
      if (event === 'score') scoredAt = shot.x;
      if (event === 'bounce') bounces++;
    }

    expect(Math.abs(scoredAt! - STAGE.rimX)).toBeLessThan(3);
    expect(bounces).toBeGreaterThan(0);
    expect(shot.resting).toBe(true);
    expect(shot.rot % 360 === 0).toBe(true);
    expect(shot.y).toBeLessThan(STAGE.floorY);
  });

  it('plays in the result screen instead of the corner card while one is open', () => {
    const success = TestBed.inject(DownloadSuccessService);
    const corner = TestBed.createComponent(DownloadSuccessComponent);
    const leave = success.host();
    success.celebrate('a.zip', true);
    corner.detectChanges();
    expect(corner.nativeElement.querySelector('.stage')).toBeNull();

    leave();
    expect(success.current()).toBeNull();
  });

  it('celebrates a saved file, but not a cancelled one', async () => {
    const downloads = TestBed.inject(FileDownloadService);
    const success = TestBed.inject(DownloadSuccessService);
    const picker = vi.fn().mockRejectedValueOnce(new DOMException('cancelled', 'AbortError'));
    window.showSaveFilePicker = picker;

    await downloads.saveFile(new Blob(['x']), 'report.pdf');
    expect(success.current()).toBeNull();

    picker.mockResolvedValueOnce({ createWritable: async () => ({ write: vi.fn(), close: vi.fn() }) });
    await downloads.saveFile(new Blob(['x']), 'report.pdf');
    expect(success.current()).toMatchObject({ badge: 'PDF', confirmed: true });

    const fixture = TestBed.createComponent(DownloadSuccessComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('File saved');
  });
});
