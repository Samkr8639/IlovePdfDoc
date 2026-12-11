import { Component, ElementRef, computed, effect, inject, viewChild } from '@angular/core';
import { DownloadSuccessService } from '../../../core/services/download-success.service';
import { buildNetPaths } from '../../utils/hoop-net';
import { advance, launch } from './download-shot';

const HOLD_MS = 1200; // how long "Saved" stays after the file lands
const STILL_MS = 2000; // reduced motion: show the tick only

/** Slam dunk played over the page after a download. Never takes clicks or focus. */
@Component({
  selector: 'app-download-success',
  templateUrl: './download-success.component.html',
  styleUrl: './download-success.component.css'
})
export class DownloadSuccessComponent {
  private readonly service = inject(DownloadSuccessService);
  /** A one-item list, so a new download rebuilds the stage from scratch. */
  readonly shots = computed(() => {
    const current = this.service.current();
    return current ? [current] : [];
  });
  readonly net = buildNetPaths();

  private readonly stage = viewChild<ElementRef<HTMLElement>>('stage');

  constructor() {
    effect(onCleanup => {
      const stage = this.stage()?.nativeElement;
      const current = this.service.current();
      if (!stage || !current || stage.dataset['shot'] !== String(current.id)) return;

      let frame = 0;
      let timer = 0;
      onCleanup(() => {
        cancelAnimationFrame(frame);
        clearTimeout(timer);
      });
      const dismissAfter = (ms: number) =>
        (timer = window.setTimeout(() => this.service.dismiss(current.id), ms));

      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        stage.classList.add('still', 'landed');
        dismissAfter(STILL_MS);
        return;
      }

      const file = stage.querySelector<HTMLElement>('.shot-file')!;
      const shot = launch();
      let last = 0;
      const step = (now: number) => {
        // Capped so a background tab does not teleport the file through the rim.
        const dt = last ? Math.min((now - last) / 1000, 0.032) : 0;
        last = now;
        if (advance(shot, dt) === 'score') stage.classList.add('scored');
        file.style.transform =
          `translate(${shot.x}px, ${shot.y}px) translate(-50%, -50%) rotate(${shot.rot}deg) scaleX(${shot.sx})`;
        file.style.opacity = '1';
        if (shot.resting) {
          stage.classList.add('landed');
          dismissAfter(HOLD_MS);
        } else {
          frame = requestAnimationFrame(step);
        }
      };
      frame = requestAnimationFrame(step);
    });
  }
}
