import { Component, OnInit, OnDestroy, signal } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-footer',
  standalone: true,
  imports: [CommonModule],
  template: `
    <footer class="app-footer">
      <span class="footer-logo">DONISO</span>
      <div class="footer-meta">
        <span class="footer-speed" [class.speed-good]="speedGood()" [class.speed-bad]="speedBad()">
          📶 {{ speed() }}
        </span>
        <span class="footer-sep">·</span>
        <span class="footer-version">v0.0.1</span>
        <span class="footer-sep">·</span>
        <span class="footer-credit">ADAMAS ©2026 🌍</span>
      </div>
    </footer>
  `,
})
export class FooterComponent implements OnInit, OnDestroy {
  speed = signal('—');
  speedGood = signal(false);
  speedBad = signal(false);

  private interval?: ReturnType<typeof setInterval>;

  ngOnInit(): void {
    this.measure();
    this.interval = setInterval(() => this.measure(), 30_000);
  }

  ngOnDestroy(): void {
    clearInterval(this.interval);
  }

  private measure(): void {
    // 1. Network Information API (Chrome/Android)
    const conn = (navigator as any).connection;
    if (conn?.downlink) {
      this.setSpeed(conn.downlink);
      return;
    }

    // 2. Fallback : fetch favicon + chronomètre
    const url = `/favicon.ico?_=${Date.now()}`;
    const t0 = performance.now();
    fetch(url, { cache: 'no-store' })
      .then((r) => r.blob())
      .then((blob) => {
        const secs = (performance.now() - t0) / 1000;
        const mbps = (blob.size * 8) / secs / 1_000_000;
        this.setSpeed(mbps);
      })
      .catch(() => this.speed.set('—'));
  }

  private setSpeed(mbps: number): void {
    const v = mbps < 1 ? `${(mbps * 1000).toFixed(0)} Kbps` : `${mbps.toFixed(1)} Mbps`;
    this.speed.set(v);
    this.speedGood.set(mbps >= 2);
    this.speedBad.set(mbps < 0.5);
  }
}
