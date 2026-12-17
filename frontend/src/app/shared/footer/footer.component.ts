import { version } from '../../../../package.json';
import { Component, OnInit, OnDestroy, signal } from '@angular/core';
import { CommonModule } from '@angular/common';

type NetworkInformation = EventTarget & { downlink?: number };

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
        <span class="footer-version">v{{ version }}</span>
        <span class="footer-sep">·</span>
        <span class="footer-credit">ADAMAS ©2026 🌍</span>
      </div>
    </footer>
  `,
})
export class FooterComponent implements OnInit, OnDestroy {
  readonly version = version;
  speed = signal('—');
  speedGood = signal(false);
  speedBad = signal(false);

  private connection?: NetworkInformation;
  private readonly refreshConnection = () => this.measure();

  ngOnInit(): void {
    this.connection = (navigator as Navigator & { connection?: NetworkInformation }).connection;
    this.measure();
    this.connection?.addEventListener('change', this.refreshConnection);
    window.addEventListener('online', this.refreshConnection);
    window.addEventListener('offline', this.refreshConnection);
  }

  ngOnDestroy(): void {
    this.connection?.removeEventListener('change', this.refreshConnection);
    window.removeEventListener('online', this.refreshConnection);
    window.removeEventListener('offline', this.refreshConnection);
  }

  private measure(): void {
    if (!navigator.onLine) {
      this.speed.set('Hors ligne');
      this.speedGood.set(false);
      this.speedBad.set(true);
      return;
    }
    const downlink = this.connection?.downlink;
    if (typeof downlink === 'number' && Number.isFinite(downlink) && downlink > 0) {
      this.setSpeed(downlink);
      return;
    }
    // Pas de téléchargement artificiel pour mesurer une connexion inconnue.
    this.speed.set('En ligne');
    this.speedGood.set(false);
    this.speedBad.set(false);
  }

  private setSpeed(mbps: number): void {
    const v = mbps < 1 ? `${(mbps * 1000).toFixed(0)} Kbps` : `${mbps.toFixed(1)} Mbps`;
    this.speed.set(v);
    this.speedGood.set(mbps >= 2);
    this.speedBad.set(mbps < 0.5);
  }
}
