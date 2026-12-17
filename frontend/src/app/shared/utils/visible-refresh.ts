import { DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter, fromEvent, interval, merge } from 'rxjs';

// Pas de trafic périodique pour un onglet masqué. Rattrapage au retour.
export function onVisibleRefresh(destroy: DestroyRef, callback: () => void) {
  merge(interval(20000), fromEvent(document, 'visibilitychange'))
    .pipe(
      filter(() => !document.hidden),
      takeUntilDestroyed(destroy),
    )
    .subscribe(callback);
}
