import { Injectable, inject, signal, OnDestroy } from '@angular/core';
import { HttpClient, HttpContext, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { lastValueFrom, Subscription } from 'rxjs';
import { TokenStorageService } from '../auth/token-storage.service';
import {
  OfflineDbService,
  OfflineRequest,
  OfflineSummary,
  requestScope,
} from './offline-db.service';
import {
  OFFLINE_REQUEST_SCOPE,
  offlineSessionScope,
  newOfflineOperationId,
} from './offline-request-context';

export interface OfflineFailure {
  id: number;
  scope: string;
  label: string;
  summary?: OfflineSummary;
}

@Injectable({ providedIn: 'root' })
export class OfflineSyncService implements OnDestroy {
  private http = inject(HttpClient);
  private db = inject(OfflineDbService);
  private storage = inject(TokenStorageService);

  readonly pendingCount = signal(0);
  readonly isSyncing = signal(false);
  readonly syncError = signal<string | null>(null);
  readonly failedRequest = signal<OfflineFailure | null>(null);

  private onlineHandler = () => {
    void this.sync();
  };
  private refreshTimer?: ReturnType<typeof setInterval>;

  private readonly sessionChanges: Subscription;
  private refreshVersion = 0;

  constructor() {
    this.sessionChanges = this.storage.sessionChanges$.subscribe(() => {
      this.pendingCount.set(0);
      this.failedRequest.set(null);
      this.syncError.set(null);
      void this.refreshCount();
    });
    window.addEventListener('online', this.onlineHandler);
    this.refreshTimer = setInterval(() => {
      void this.refreshCount();
    }, 10_000);
    void this.refreshCount();
  }

  ngOnDestroy(): void {
    this.sessionChanges.unsubscribe();
    window.removeEventListener('online', this.onlineHandler);
    if (this.refreshTimer) clearInterval(this.refreshTimer);
  }

  get isOnline(): boolean {
    return navigator.onLine;
  }

  async enqueue(
    url: string,
    method: string,
    body: unknown,
    authToken?: string,
    details?: Partial<OfflineSummary>,
  ): Promise<void> {
    const scope = offlineSessionScope(authToken ?? null);
    if (!scope) throw new Error('Une session école est nécessaire pour enregistrer hors ligne.');
    const multipart: OfflineRequest['multipart'] = body instanceof FormData ? [] : undefined;
    if (body instanceof FormData) {
      body.forEach((value, name) => {
        multipart!.push({
          name,
          value,
          ...(value instanceof File ? { filename: value.name } : {}),
        });
      });
    }
    const parsedUrl = new URL(url, window.location.origin);
    const data =
      body instanceof FormData
        ? Object.fromEntries([...body.keys()].map((key) => [key, body.get(key)]))
        : ((body ?? {}) as Record<string, unknown>);
    const id =
      typeof data['eleveId'] === 'string'
        ? data['eleveId']
        : parsedUrl.pathname.match(/pointage\/([a-f0-9]{24})/)?.[1];
    const summary: OfflineSummary = {
      label: url.includes('/justifications')
        ? "Justificatif d'absence"
        : url.includes('/pointage')
          ? 'Pointage'
          : url.includes('/acquis')
            ? 'Évaluation'
            : 'Appréciation',
      eleveId: id,
      date:
        typeof data['date'] === 'string'
          ? data['date']
          : (parsedUrl.searchParams.get('date') ?? new Date().toISOString().slice(0, 10)),
      ...details,
    };
    await this.db.enqueue({
      operationId: newOfflineOperationId(),
      summary,
      url,
      method: method.toUpperCase(),
      body: multipart ? 'null' : JSON.stringify(body ?? null),
      // Les jetons restent dans TokenStorage ; seules l'identité et l'école sont persistées.
      headers: '{}',
      scope,
      ...(multipart ? { multipart } : {}),
    });
    await this.refreshCount();
  }

  private scopeOf(item: OfflineRequest): string | null {
    return requestScope(item);
  }

  async sync(): Promise<void> {
    if (this.isSyncing()) return;
    const scope = offlineSessionScope(this.storage.getAccessToken());
    if (!scope || !navigator.onLine) return;
    this.isSyncing.set(true);
    this.syncError.set(null);
    try {
      await this.db.withSyncLock(async () => {
        const entries = await this.db.getPendingMetadata(scope);
        for (const entry of entries) {
          const item = await this.db.getRequest(entry.id);
          if (!item || this.scopeOf(item) !== scope) continue;
          if (!navigator.onLine || offlineSessionScope(this.storage.getAccessToken()) !== scope)
            break;
          try {
            // Une ancienne file a déjà perdu les paramètres ou le multipart : ne pas
            // rejouer une mutation incomplète. Elle reste visible pour récupération.
            if (
              !item.scope &&
              (item.url.includes('/pointage') || item.url.includes('/justifications'))
            ) {
              throw new Error(
                'Ancienne saisie incomplète : vérifiez puis ressaisissez le pointage ou le justificatif.',
              );
            }
            let body: unknown = JSON.parse(item.body);
            if (item.multipart) {
              const form = new FormData();
              for (const entry of item.multipart) {
                if (typeof entry.value === 'string') form.append(entry.name, entry.value);
                else form.append(entry.name, entry.value, entry.filename ?? 'piece');
              }
              body = form;
            }
            const response = await lastValueFrom(
              this.http.request(item.method, item.url, {
                body,
                headers: new HttpHeaders({
                  'Idempotency-Key': item.operationId ?? `legacy-${item.queuedAt}-${item.id}`,
                }),
                context: new HttpContext().set(OFFLINE_REQUEST_SCOPE, scope),
                observe: 'response',
              }),
            );
            // Une coupure pendant le replay peut remettre la requête en file via
            // l'intercepteur. Un 202 local ne confirme jamais l'écriture serveur.
            if (response.status === 202 && (response.body as { queued?: boolean } | null)?.queued) {
              throw new Error('Connexion interrompue : saisie conservée.');
            }
            await this.db.remove(item.id!);
          } catch (error) {
            const message =
              error instanceof HttpErrorResponse
                ? `${typeof error.error?.message === 'string' ? error.error.message : `Synchronisation échouée (${error.status || 'réseau'}).`} Vos saisies sont conservées.`
                : error instanceof Error
                  ? error.message
                  : 'Synchronisation échouée. Vos saisies sont conservées.';
            await this.db.markFailed(item.id!, message);
            if (offlineSessionScope(this.storage.getAccessToken()) === scope)
              this.syncError.set(message);
            // Préserver l'ordre des mutations dépendantes et permettre une nouvelle tentative.
            break;
          }
        }
      });
    } catch {
      this.syncError.set('Impossible de lire la file hors ligne. Réessayez la synchronisation.');
    } finally {
      this.isSyncing.set(false);
      await this.refreshCount();
    }
  }

  private async refreshCount(): Promise<void> {
    const version = ++this.refreshVersion;
    const scope = offlineSessionScope(this.storage.getAccessToken());
    const isCurrent = () =>
      version === this.refreshVersion &&
      scope === offlineSessionScope(this.storage.getAccessToken());
    try {
      const items = scope ? await this.db.getPendingMetadata(scope) : [];
      if (!isCurrent()) return;
      this.pendingCount.set(items.length);
      this.syncError.set(items.find((item) => item.lastError)?.lastError ?? null);
      const failed = items.find((item) => item.lastError);
      this.failedRequest.set(
        failed && scope
          ? {
              id: failed.id!,
              scope,
              label: failed.summary.label,
              summary: failed.summary,
            }
          : null,
      );
    } catch {
      if (isCurrent()) this.syncError.set('Impossible de lire les saisies hors ligne.');
    }
  }

  /** Called only after the user confirms abandoning this specific failed action. */
  async discardFailedRequest(failure: OfflineFailure): Promise<void> {
    if (this.isSyncing() || offlineSessionScope(this.storage.getAccessToken()) !== failure.scope)
      return;
    this.isSyncing.set(true);
    try {
      await this.db.withSyncLock(async () => {
        const item = await this.db.getRequest(failure.id);
        if (
          item?.lastError &&
          this.scopeOf(item) === failure.scope &&
          offlineSessionScope(this.storage.getAccessToken()) === failure.scope
        ) {
          await this.db.remove(failure.id);
        }
      });
    } catch {
      this.syncError.set('Impossible de retirer cette saisie. Elle reste conservée.');
    } finally {
      this.isSyncing.set(false);
      await this.refreshCount();
    }
  }
}
