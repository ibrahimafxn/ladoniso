import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  FormBuilder,
  FormGroup,
  Validators,
  ReactiveFormsModule,
  AbstractControl,
  ValidationErrors,
} from '@angular/forms';
import { ToastService } from '../../../core/services/toast.service';
import {
  AcceptInvitationResponse,
  InvitationsApiService,
  ValidateInvitationResponse,
} from '../../../core/services/invitations-api.service';
import { AuthService } from '../../../core/auth/auth.service';
import { SchoolLoginBranding, SchoolsApiService } from '../../../core/services/schools-api.service';
import { PwaBrandingService } from '../../../core/services/pwa-branding.service';

@Component({
  selector: 'app-invitation',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './invitation.component.html',
  styleUrls: ['./invitation.component.scss'],
})
export class InvitationComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly invitationsApi = inject(InvitationsApiService);
  private readonly auth = inject(AuthService);
  private readonly schoolsApi = inject(SchoolsApiService);
  private readonly pwaBranding = inject(PwaBrandingService);
  private readonly toast = inject(ToastService);

  form: FormGroup;
  token: string | null = null;
  schoolSlug: string | null = null;

  /**
   * État en signaux, et non en champs simples : l'application tourne sans
   * zone.js. Une affectation ordinaire faite depuis une réponse HTTP ne
   * marque aucune vue à rafraîchir — l'écran restait figé sur son spinner et
   * la passe de vérification du mode développement signalait un NG0100.
   */
  readonly loading = signal(false);
  readonly tokenValid = signal(false);
  readonly invitationDetails = signal<ValidateInvitationResponse | null>(null);
  readonly showPassword = signal(false);
  readonly showConfirmPassword = signal(false);
  readonly schoolBranding = signal<SchoolLoginBranding | null>(null);

  readonly invitationSchoolName = computed(
    () => this.schoolBranding()?.nom || this.invitationDetails()?.schoolName || 'Votre école',
  );

  readonly invitationSchoolCity = computed(
    () => this.schoolBranding()?.ville?.trim() || '',
  );

  readonly isLadonisoInvitation = computed(() => {
    const identity = [
      this.schoolBranding()?.slug,
      this.schoolBranding()?.nom,
      this.invitationDetails()?.schoolSlug,
      this.invitationDetails()?.schoolName,
      this.schoolSlug,
    ]
      .filter(Boolean)
      .join(' ');

    return /ladoni\s*-?\s*s[oô]/i.test(identity) || /ladoniso/i.test(identity);
  });

  readonly invitationLogoUrl = computed(() => {
    const branding = this.schoolBranding();
    if (branding) return this.pwaBranding.logoUrlFor(branding);

    const details = this.invitationDetails();
    const slug = details?.schoolSlug || this.schoolSlug || '';
    const nom = details?.schoolName || slug || 'École';

    return this.pwaBranding.logoUrlFor({
      _id: details?.schoolId || '',
      slug,
      nom,
      ville: '',
      typeEtablissement: 'mixte',
      logoUrl: null,
      loginMarketingUrl: null,
    });
  });

  readonly invitationLogoBackground = computed(() => {
    const url = this.invitationLogoUrl();
    if (!url) return 'none';
    return `url("${url.replace(/["\\]/g, '\\$&')}")`;
  });


  /**
   * L'adresse n'est verrouillée que lorsque l'école l'a elle-même désignée,
   * c'est-à-dire sur une invitation individuelle. Le code de groupe circule
   * sur WhatsApp sans adresse attachée : chaque parent doit y saisir la
   * sienne, faute de quoi le champ reste vide, `Validators.required` échoue
   * et le formulaire ne peut jamais être soumis.
   */
  readonly emailImposeParEcole = computed(() => {
    const details = this.invitationDetails();
    return !!details?.email && !details.isGroupCode;
  });

  constructor() {
    this.form = this.fb.group(
      {
        email: ['', [Validators.required, Validators.email]],
        firstName: ['', [Validators.required]],
        lastName: ['', [Validators.required]],
        password: ['', [Validators.required, Validators.minLength(8)]],
        confirmPassword: ['', [Validators.required]],
        acceptTerms: [false, [Validators.requiredTrue]],
      },
      { validators: this.passwordMatchValidator },
    );
  }

  passwordMatchValidator(control: AbstractControl): ValidationErrors | null {
    const password = control.get('password');
    const confirmPassword = control.get('confirmPassword');

    if (!password || !confirmPassword) return null;

    return password.value === confirmPassword.value ? null : { passwordMismatch: true };
  }

  motsDePasseValides(): boolean {
    const password = this.form.get('password')?.value ?? '';
    const confirmPassword = this.form.get('confirmPassword')?.value ?? '';
    return password.length >= 8 && confirmPassword.length >= 8 && password === confirmPassword;
  }

  ngOnInit(): void {
    this.token =
      this.route.snapshot.queryParamMap.get('token') ||
      this.route.snapshot.queryParamMap.get('code');
    this.schoolSlug = this.route.snapshot.paramMap.get('schoolSlug');

    if (!this.token || !this.schoolSlug) {
      this.toast.error("Lien ou code d'invitation manquant");
      void this.router.navigate(['/login', this.schoolSlug || '']);
      return;
    }

    this.validateToken();
  }

  private chargerBrandingEcole(response: ValidateInvitationResponse): void {
    const slug = response.schoolSlug || this.schoolSlug;
    if (!slug) return;

    this.schoolsApi.getPublicLoginBrandingBySlug(slug).subscribe({
      next: (branding) => {
        if (!branding) return;
        this.schoolBranding.set(branding);
        this.pwaBranding.applySchoolBranding(branding._id, branding);
      },
      error: () => {
        // Le slug suffit au fallback local Ladonisô.
      },
    });
  }

  validateToken(): void {
    this.loading.set(true);
    this.invitationsApi.validateToken(this.token!, this.schoolSlug!).subscribe({
      next: (response: ValidateInvitationResponse) => {
        this.tokenValid.set(true);
        this.invitationDetails.set(response);
        this.chargerBrandingEcole(response);
        this.form.patchValue({
          email: response.email || '',
          firstName: response.firstName || '',
          lastName: response.lastName || '',
        });
        this.loading.set(false);
      },
      error: () => {
        this.toast.error("Lien d'invitation expiré ou invalide");
        void this.router.navigate(['/login']);
        this.loading.set(false);
      },
    });
  }

  onSubmit(): void {
    if (this.form.invalid || !this.token || !this.schoolSlug) {
      return;
    }

    this.loading.set(true);
    const payload = {
      token: this.token,
      schoolSlug: this.schoolSlug,
      firstName: this.form.value.firstName,
      lastName: this.form.value.lastName,
      email: this.form.value.email,
      password: this.form.value.password,
    };

    this.invitationsApi.acceptInvitation(payload).subscribe({
      next: (response: AcceptInvitationResponse) => {
        const { access_token, refresh_token, expires_in } = response;
        if (access_token && refresh_token) {
          this.auth.setSession({
            access_token,
            refresh_token,
            expires_in: expires_in ?? 0,
          });
        }
        this.toast.success('Compte créé avec succès ! Redirection vers l’inscription…');
        const targetSlug = response?.schoolSlug || this.schoolSlug;
        setTimeout(() => {
          /*
           * Vers le SUIVI du dossier, pas vers le formulaire de dépôt.
           *
           * Le code d'invitation circule pendant la campagne, alors que les
           * dossiers arrivent au fil de l'eau : la plupart des parents qui
           * créent leur compte ont déjà déposé. Les renvoyer au formulaire
           * leur faisait déposer un doublon. L'écran de suivi propose le
           * rattachement quand aucun dossier n'est encore lié.
           */
          void this.router.navigate([`/${targetSlug}/logiciel/mon-dossier`]);
        }, 1200);
      },
      error: (error: { error?: { message?: string } }) => {
        this.toast.error(
          error?.error?.message ?? 'Une erreur est survenue lors de la création de votre compte',
        );
        this.loading.set(false);
      },
    });
  }
}
