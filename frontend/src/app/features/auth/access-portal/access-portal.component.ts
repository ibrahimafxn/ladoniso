import { environment } from '../../../../environments/environment';
import { isNativePlatform } from '../../../shared/utils/capacitor-platform';
import { schoolLoginParams } from '../../../core/auth/login-audience';
import { APP_TAGLINE } from '../../../core/branding/app-brand';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, debounceTime, distinctUntilChanged, of, switchMap } from 'rxjs';
import {
  SchoolLoginDirectoryItem,
  SchoolsApiService,
} from '../../../core/services/schools-api.service';
import { PwaBrandingService } from '../../../core/services/pwa-branding.service';
import { TranslationService } from '../../../core/services/translation.service';

@Component({
  selector: 'app-access-portal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './access-portal.component.html',
  styleUrl: './access-portal.component.scss',
})
export class AccessPortalComponent {
  readonly appTagline = APP_TAGLINE;
  readonly ts = inject(TranslationService);
  private readonly schoolsApi = inject(SchoolsApiService);
  private readonly pwaBranding = inject(PwaBrandingService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly search$ = new Subject<string>();

  readonly schoolQuery = signal('');
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly results = signal<SchoolLoginDirectoryItem[]>([]);
  readonly hasTypedEnough = computed(() => this.schoolQuery().trim().length >= 2);

  constructor() {
    this.redirectFromGeneralLogin();
    this.search$
      .pipe(
        debounceTime(250),
        distinctUntilChanged(),
        switchMap((query) => {
          const trimmed = query.trim();
          if (trimmed.length < 2) {
            this.loading.set(false);
            this.error.set(null);
            this.results.set([]);
            return of([]);
          }
          this.loading.set(true);
          this.error.set(null);
          return this.schoolsApi.searchPublicDirectory(trimmed);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (schools) => {
          this.results.set(schools);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.loading.set(false);
          this.results.set([]);
          this.error.set(this.describeSearchError(err));
        },
      });
  }

  onSchoolQueryChange(value: string): void {
    this.schoolQuery.set(value);
    this.search$.next(value);
  }

  goToMinistryLogin(): void {
    void this.router.navigate(['/login/ministere']);
  }

  goToSchoolLogin(schoolId: string): void {
    this.pwaBranding.rememberSchoolContext(schoolId);
    this.openSchool(['/login/ecole', schoolId], false);
  }

  typeLabel(type: string): string {
    const keys: Record<string, string> = {
      prescolaire: 'accessPortal.typePrescolaire',
      maternelle: 'accessPortal.typeMaternelle',
      maternelle_primaire: 'accessPortal.typeMaternellePrimaire',
      primaire: 'accessPortal.typePrimaire',
      college: 'accessPortal.typeCollege',
      lycee: 'accessPortal.typeLycee',
      mixte: 'accessPortal.typeMixte',
    };
    return keys[type] ? this.ts.t(keys[type]) : type;
  }

  private describeSearchError(err: unknown): string {
    if (err instanceof HttpErrorResponse && err.status === 0) {
      return this.ts.t('accessPortal.errAnnuaire');
    }
    return this.ts.t('accessPortal.errIndispo');
  }

  private openSchool(commands: string[], replaceUrl: boolean): void {
    const query = this.route.snapshot.queryParamMap;
    const queryParams = schoolLoginParams(
      query?.get('audience'),
      query?.get('returnUrl'),
      this.router.config,
    );
    void this.router.navigate(commands, { queryParams, replaceUrl });
  }

  private redirectFromGeneralLogin(): void {
    if (this.route.snapshot.data['skipGeneralLoginRedirect']) return;
    const nativeSlug = environment.nativeSchoolSlug?.trim();
    if (nativeSlug && isNativePlatform()) {
      this.openSchool(['/login', nativeSlug], true);
      return;
    }
    const schoolId = this.pwaBranding.preferredSchoolId();
    if (schoolId) {
      this.openSchool(['/login/ecole', schoolId], true);
      return;
    }
    // Une demande d'accès école sans établissement ouvre l'annuaire.
    const query = this.route.snapshot.queryParamMap;
    if (query?.get('audience') || query?.get('returnUrl')) return;
    void this.router.navigate(['/login/ministere'], { replaceUrl: true });
  }
}
