import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  inject,
  viewChild,
  viewChildren
} from '@angular/core';
import { PageTransitionService } from '../../../core/services/page-transition.service';

@Component({
  selector: 'app-page-transition',
  standalone: true,
  templateUrl: './page-transition.component.html',
  styleUrl: './page-transition.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class PageTransitionComponent {
  readonly transitionService = inject(PageTransitionService);

  private readonly curtainCols = viewChildren<ElementRef<HTMLElement>>('curtainCol');
  private readonly curtainCaption = viewChild<ElementRef<HTMLElement>>('curtainCaption');
  private readonly curtainRule = viewChild<ElementRef<HTMLElement>>('curtainRule');

  constructor() {
    afterNextRender(() => {
      this.transitionService.registerHosts({
        curtainCols: this.curtainCols().map((ref) => ref.nativeElement),
        curtainCaption: this.curtainCaption()?.nativeElement ?? null,
        curtainRule: this.curtainRule()?.nativeElement ?? null
      });
    });
  }
}
