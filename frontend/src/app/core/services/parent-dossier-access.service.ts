import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, catchError, finalize, map, of, shareReplay, tap } from 'rxjs';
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
      this.appliquer([]);
      return of(false);
    }

    const key = `${user.ecoleId}:${user.userId}`;
    const maintenant = Date.now();
    if (!force && key === this.cacheKey && maintenant < this.cacheUntil) {
      return of(this.navigationBloquee());
    }
    if (!force && this.pending$) return this.pending$;

    this.cacheKey = key;
    this.pending$ = this.dossiersApi.mesDossiersFamille().pipe(
      map((dossiers) => this.appliquer(dossiers)),
      tap(() => {
        this.cacheUntil = Date.now() + 30_000;
      }),
      catchError(() => {
        this.appliquer([]);
        return of(false);
      }),
      finalize(() => {
        this.pending$ = null;
      }),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    return this.pending$;
  }

  invalidate(): void {
    this.cacheUntil = 0;
  }

  updateFromDossiers(dossiers: DossierFamilleResume[]): void {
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
      dossiers.length > 0 &&
      dossiers.every((d) => !d.inscrit && STATUTS_TERMINAUX.has(d.statut));
    const premier = verrouille ? dossiers[0] : null;
    this.navigationBloquee.set(verrouille);
    this.dossierTerminalId.set(premier?.id ?? null);
    this.dossierTerminalLabel.set(premier?.numeroDossier ?? null);
    return verrouille;
  }
}
