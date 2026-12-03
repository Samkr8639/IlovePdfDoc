import { inject } from '@angular/core';
import { ResolveFn } from '@angular/router';
import { PageTransitionService } from '../services/page-transition.service';

/**
 * Plays Transition 1 (Staggered 4-Column Curtain Wipe) before swapping <router-outlet>
 * whenever the user navigates in-app onto a tool upload page or returns Home.
 */
export const toolTransitionResolver: ResolveFn<boolean> = async (_route, state) => {
  const transitionService = inject(PageTransitionService);
  if (transitionService.shouldRunToolRouteCurtain(state.url)) {
    await transitionService.runToolRouteCurtain(state.url);
  }
  return true;
};
