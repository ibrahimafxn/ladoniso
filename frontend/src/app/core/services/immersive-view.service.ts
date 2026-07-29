import { Injectable, signal } from '@angular/core';

/** Permet à une vue (ex: player d'animation) de masquer le header/menu du shell global. */
@Injectable({ providedIn: 'root' })
export class ImmersiveViewService {
  readonly active = signal(false);

  enter(): void {
    this.active.set(true);
  }

  exit(): void {
    this.active.set(false);
  }
}
