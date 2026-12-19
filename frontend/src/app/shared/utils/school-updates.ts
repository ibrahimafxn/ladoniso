import { DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, debounceTime, filter } from 'rxjs';
import { onVisibleRefresh } from './visible-refresh';

export const schoolUpdate = new Subject<void>();
export function onSchoolUpdate(destroy: DestroyRef, refresh: () => void) {
  onVisibleRefresh(destroy, refresh);
  schoolUpdate
    .pipe(
      debounceTime(300),
      filter(() => !document.hidden),
      takeUntilDestroyed(destroy),
    )
    .subscribe(refresh);
}
