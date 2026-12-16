import { DestroyRef, inject } from '@angular/core';
import { Subject, takeUntil } from 'rxjs';

/** Annule les lectures d'une sélection à la bascule et à la fermeture de l'écran. */
export function createRequestScope() {
  const cancelled = new Subject<void>();
  const cancel = () => cancelled.next();
  inject(DestroyRef).onDestroy(cancel);
  return { cancel, untilCancelled: <T>() => takeUntil<T>(cancelled) };
}
