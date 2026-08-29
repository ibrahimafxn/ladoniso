import { Injectable, computed, signal } from '@angular/core';

export type ViewportMode = 'mobile' | 'tablet' | 'desktop';

const MOBILE_MAX = 768;
const TABLET_MAX = 1023;

type ViewportWindow = Pick<Window, 'innerWidth' | 'visualViewport' | 'screen'>;

export function readViewportWidth(win: ViewportWindow | undefined): number {
  if (!win) return MOBILE_MAX;
  return Math.min(
    win.innerWidth,
    win.visualViewport?.width ?? win.innerWidth,
    win.screen?.width ?? win.innerWidth,
  );
}

@Injectable({ providedIn: 'root' })
export class ViewportService {
  private readonly width = signal(this.readWidth());

  readonly mode = computed<ViewportMode>(() => {
    const width = this.width();
    if (width <= MOBILE_MAX) return 'mobile';
    if (width <= TABLET_MAX) return 'tablet';
    return 'desktop';
  });

  readonly isMobile = computed(() => this.mode() === 'mobile');
  readonly isTablet = computed(() => this.mode() === 'tablet');
  readonly isDesktop = computed(() => this.mode() === 'desktop');

  private readonly onResize = () => this.width.set(this.readWidth());

  constructor() {
    if (typeof window === 'undefined') return;

    window.addEventListener('resize', this.onResize, { passive: true });
    window.addEventListener('orientationchange', this.onResize, { passive: true });
  }

  private readWidth(): number {
    return readViewportWidth(typeof window === 'undefined' ? undefined : window);
  }
}
