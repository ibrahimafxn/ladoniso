import { Component, inject, signal, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { OfflineSyncService } from '../../core/services/offline-sync.service';
import { ConfirmService } from '../../core/services/confirm.service';

@Component({
  selector: 'app-offline-banner',
  standalone: true,
  imports: [CommonModule],
  template: `
    @if (!online() || pendingCount() > 0 || syncError()) {
      <div class="offline-banner" [class.syncing]="syncing()">
        <span class="offline-dot"></span>
        @if (!online()) {
          <span
            >Hors ligne — {{ pendingCount() }} action{{ pendingCount() > 1 ? 's' : '' }} en
            attente</span
          >
        } @else if (syncing()) {
          <span>Synchronisation en cours…</span>
        } @else if (pendingCount() > 0) {
          <span>{{ pendingCount() }} action{{ pendingCount() > 1 ? 's' : '' }} à synchroniser</span>
          <button type="button" class="sync-btn" (click)="sync()">Synchroniser</button>
        }
        @if (syncError()) {
          <span role="alert">{{ syncError() }}</span>
          @if (failedRequest()) {
            <button type="button" class="sync-btn" [disabled]="syncing()" (click)="abandonner()">
              Abandonner la saisie en erreur
            </button>
          }
        }
      </div>
    }
  `,
  styles: [
    `
      .offline-banner {
        position: fixed;
        left: 0.75rem;
        right: 0.75rem;
        bottom: calc(0.75rem + env(safe-area-inset-bottom));
        z-index: 9999;
        background: rgba(15, 23, 42, 0.94);
        color: #f8fafc;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0.6rem;
        padding: 0.7rem 0.9rem;
        font-size: 0.82rem;
        font-weight: 600;
        border-radius: 16px;
        box-shadow: 0 14px 30px rgba(15, 23, 42, 0.26);
        backdrop-filter: blur(14px);
      }
      .offline-banner.syncing {
        background: rgba(13, 148, 136, 0.95);
      }
      .offline-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #f59e0b;
        flex-shrink: 0;
        animation: pulse 1.4s infinite;
      }
      .syncing .offline-dot {
        background: #6ee7b7;
      }
      .sync-btn {
        margin-left: auto;
        padding: 0.28rem 0.75rem;
        border-radius: 999px;
        border: 1px solid rgba(255, 255, 255, 0.28);
        background: rgba(255, 255, 255, 0.12);
        color: #fff;
        font-size: 0.78rem;
        font-weight: 700;
        cursor: pointer;
        min-height: 44px;
        &:hover {
          background: rgba(255, 255, 255, 0.2);
        }
      }
      @keyframes pulse {
        0%,
        100% {
          opacity: 1;
        }
        50% {
          opacity: 0.35;
        }
      }
      @media (max-width: 768px) {
        .offline-banner {
          bottom: calc(5.8rem + env(safe-area-inset-bottom));
          left: 0.75rem;
          right: 0.75rem;
        }
      }
    `,
  ],
})
export class OfflineBannerComponent implements OnInit, OnDestroy {
  private syncSvc = inject(OfflineSyncService);
  private confirmSvc = inject(ConfirmService);

  readonly online = signal(navigator.onLine);
  readonly pendingCount = this.syncSvc.pendingCount;
  readonly syncing = this.syncSvc.isSyncing;
  readonly syncError = this.syncSvc.syncError;
  readonly failedRequest = this.syncSvc.failedRequest;

  private onOnline = () => this.online.set(true);
  private onOffline = () => this.online.set(false);

  ngOnInit(): void {
    window.addEventListener('online', this.onOnline);
    window.addEventListener('offline', this.onOffline);
  }

  ngOnDestroy(): void {
    window.removeEventListener('online', this.onOnline);
    window.removeEventListener('offline', this.onOffline);
  }

  sync(): void {
    this.syncSvc.sync();
  }

  async abandonner(): Promise<void> {
    const failure = this.failedRequest();
    if (!failure) return;
    const accepted = await this.confirmSvc.confirm({
      title: 'Abandonner cette saisie ?',
      message: `${failure.label} : le résultat serveur de cette saisie doit être vérifié avant de la ressaisir ou de l'abandonner.`,
      details: [
        failure.summary?.eleveNom
          ? `Élève : ${failure.summary.eleveNom}`
          : `Élève : ${failure.summary?.eleveId ?? 'saisie groupée ou historique'}`,
        `Date : ${failure.summary?.date ?? 'non renseignée'}`,
        'La copie en attente sur cet appareil sera supprimée.',
      ],
      confirmLabel: 'Abandonner',
      type: 'danger',
    });
    if (accepted) await this.syncSvc.discardFailedRequest(failure);
  }
}
