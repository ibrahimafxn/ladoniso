import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { finalize } from 'rxjs';
import { PoliciesApiService, RequiredPolicy } from '../../core/services/policies-api.service';
import { TranslationService } from '../../core/services/translation.service';
import { UserJourneyService } from '../../core/services/user-journey.service';
import { AuthService } from '../../core/auth/auth.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

@Component({
  selector: 'app-policy-acceptance',
  standalone: true,
  imports: [CommonModule, ActionButtonDirective],
  templateUrl: './policy-acceptance.component.html',
  styleUrls: ['./policy-acceptance.component.scss'],
})
export class PolicyAcceptanceComponent {
  private readonly policiesApi = inject(PoliciesApiService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthService);
  private readonly journey = inject(UserJourneyService);
  readonly ts = inject(TranslationService);

  readonly loading = signal(true);
  readonly submitting = signal(false);
  readonly error = signal<string | null>(null);
  readonly policies = signal<RequiredPolicy[]>([]);
  readonly openedId = signal<string | null>(null);
  readonly readIds = signal<Set<string>>(new Set());
  readonly confirmation = signal(false);

  readonly pendingPolicies = computed(() => this.policies().filter((policy) => !policy.accepted));
  readonly readCount = computed(() => this.readIds().size);
  readonly progressPct = computed(() => {
    const total = this.pendingPolicies().length;
    return total === 0 ? 100 : Math.round((this.readCount() / total) * 100);
  });
  readonly canSubmit = computed(
    () =>
      this.pendingPolicies().length > 0 &&
      this.readCount() >= this.pendingPolicies().length &&
      this.confirmation() &&
      !this.submitting(),
  );

  constructor() {
    this.load();
  }

  togglePolicy(policy: RequiredPolicy): void {
    this.openedId.set(this.openedId() === policy.id ? null : policy.id);
    this.readIds.update((current) => new Set(current).add(policy.id));
  }

  acceptAll(): void {
    if (!this.canSubmit()) return;

    this.submitting.set(true);
    this.error.set(null);
    const ids = this.pendingPolicies().map((policy) => policy.id);
    this.policiesApi
      .accept(ids, this.ts.lang())
      .pipe(finalize(() => this.submitting.set(false)))
      .subscribe({
        next: (result) => {
          if (!result.accepted) {
            this.error.set(this.ts.t('policyAcceptance.errNonValidees'));
            return;
          }
          void this.router.navigateByUrl(this.returnUrl());
        },
        error: () => {
          this.error.set(this.ts.t('policyAcceptance.errValidation'));
        },
      });
  }

  private load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.policiesApi
      .requiredForMe()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (result) => {
          this.policies.set(result.required);
          if (result.allAccepted) void this.router.navigateByUrl(this.returnUrl());
        },
        error: () => {
          this.error.set('Impossible de charger les politiques obligatoires.');
        },
      });
  }

  private returnUrl(): string {
    const requested = this.route.snapshot.queryParamMap.get('returnUrl');
    if (requested && requested !== '/politiques/validation') return requested;
    return this.journey.homeRouteFor(this.auth.currentUser()?.roles ?? []);
  }
}
