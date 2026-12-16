import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, catchError, finalize, map, of, shareReplay } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { DossierFamilleResume, DossiersApiService } from './dossiers-api.service';

const STATUTS_TERMINAUX = new Set(['REFUSE', 'ANNULE']);

@Injectable({ providedIn: 'root' })
export class ParentDossierAccessService {
  private readonly auth = inject(AuthService);
  private readonly dossiersApi = inject(DossiersApiService);
  private cacheKey = '';
  private cacheUntil = 0;
  private pending$: Observable<boolean> | null = null;

  readonly navigationBloquee = signal(false);
  readonly dossierTerminalId = signal<string | null>(null);
  readonly dossierTerminalLabel = signal<string | null>(null);
  readonly urlMonDossier = computed(() => {
    const slug = this.auth.currentUser()?.ecoleSlug;
    return slug ? `/${slug}/logiciel/mon-dossier` : '/login';
  });

  refresh(force = false): Observable<boolean> {
    const user = this.auth.currentUser();
    if (!user?.roles.includes('PARENT')) {
      this.invalidate();
      this.cacheKey = '';
      this.appliquer([]);
      return of(false);
    }

    const key = `${user.ecoleId}:${user.userId}`;
    if (this.cacheKey !== key) {
      this.invalidate();
      this.appliquer([]);
      this.cacheKey = key;
    }
    const maintenant = Date.now();
    if (!force && key === this.cacheKey && maintenant < this.cacheUntil) {
      return of(this.navigationBloquee());
    }
    if (!force && this.pending$) return this.pending$;

    const isCurrent = () => this.pending$ === request && this.currentKey() === key;
    const request: Observable<boolean> = this.dossiersApi.mesDossiersFamille().pipe(
      map((dossiers) => {
        if (!isCurrent()) return this.navigationBloquee();
        this.cacheUntil = Date.now() + 30_000;
        return this.appliquer(dossiers);
      }),
      catchError(() => of(this.navigationBloquee())),
      finalize(() => {
        if (this.pending$ === request) this.pending$ = null;
      }),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    this.pending$ = request;
    return request;
  }

  invalidate(): void {
    this.pending$ = null;
    this.cacheUntil = 0;
  }

  updateFromDossiers(dossiers: DossierFamilleResume[]): void {
    this.invalidate();
    this.appliquer(dossiers);
    this.cacheKey = this.currentKey();
    this.cacheUntil = Date.now() + 30_000;
  }

  private currentKey(): string {
    const user = this.auth.currentUser();
    return user ? `${user.ecoleId}:${user.userId}` : '';
  }

  private appliquer(dossiers: DossierFamilleResume[]): boolean {
    const verrouille =
      dossiers.length > 0 && dossiers.every((d) => !d.inscrit && STATUTS_TERMINAUX.has(d.statut));
    const premier = verrouille ? dossiers[0] : null;
    this.navigationBloquee.set(verrouille);
    this.dossierTerminalId.set(premier?.id ?? null);
    this.dossierTerminalLabel.set(premier?.numeroDossier ?? null);
    return verrouille;
  }
}
