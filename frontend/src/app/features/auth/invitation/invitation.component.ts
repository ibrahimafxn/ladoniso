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
import {
  indicatifPourPays,
  placeholderTelephonePourPays,
} from '../../../shared/utils/indicatifs-pays';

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

  readonly loading = signal(false);
  readonly tokenValid = signal(false);
  readonly invitationDetails = signal<ValidateInvitationResponse | null>(null);
  readonly showPassword = signal(false);
  readonly showConfirmPassword = signal(false);
  readonly schoolBranding = signal<SchoolLoginBranding | null>(null);

  readonly invitationSchoolName = computed(
    () => this.schoolBranding()?.nom || this.invitationDetails()?.schoolName || 'Votre école',
  );
  readonly invitationSchoolCity = computed(() => this.schoolBranding()?.ville?.trim() || '');

  readonly indicatifTelephone = computed(
    () =>
      indicatifPourPays(this.schoolBranding()?.pays) ??
      indicatifPourPays(this.invitationDetails()?.schoolCountry) ??
      '+223',
  );
  readonly placeholderTelephone = computed(() =>
    placeholderTelephonePourPays(
      this.schoolBranding()?.pays ?? this.invitationDetails()?.schoolCountry ?? 'Mali',
    ),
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
      pays: details?.schoolCountry ?? null,
    });
  });

  readonly invitationLogoBackground = computed(() => {
    const url = this.invitationLogoUrl();
    if (!url) return 'none';
    return `url("${url.replace(/["\\]/g, '\\$&')}")`;
  });

  readonly emailImposeParEcole = computed(() => {
    const details = this.invitationDetails();
    return !!details?.email && !details.isGroupCode;
  });

  constructor() {
    this.form = this.fb.group(
      {
        email: ['', [Validators.required, Validators.email]],
        firstName: ['', [Validators.required, Validators.maxLength(80)]],
        lastName: ['', [Validators.required, Validators.maxLength(80)]],
        qualite: [null, [Validators.required]],
        telephone: ['', [Validators.required, Validators.pattern(/^\+\d[\d\s().-]{7,18}$/)]],
        adresse: ['', [Validators.maxLength(250)]],
        situationFamiliale: ['', [Validators.maxLength(80)]],
        autoriteParentale: [null, [Validators.required]],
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
        this.preparerIndicatifTelephone();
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
        this.preparerIndicatifTelephone();
        this.loading.set(false);
      },
      error: () => {
        this.toast.error("Lien d'invitation expiré ou invalide");
        void this.router.navigate(['/login']);
        this.loading.set(false);
      },
    });
  }

  private preparerIndicatifTelephone(): void {
    const control = this.form.get('telephone');
    const actuel = String(control?.value ?? '').trim();
    if (!control || actuel) return;
    control.setValue(`${this.indicatifTelephone()} `);
  }

  onSubmit(): void {
    if (this.form.invalid || !this.token || !this.schoolSlug) {
      this.form.markAllAsTouched();
      return;
    }

    this.loading.set(true);
    const payload = {
      token: this.token,
      schoolSlug: this.schoolSlug,
      firstName: this.form.value.firstName,
      lastName: this.form.value.lastName,
      email: this.form.value.email,
      telephone: this.form.value.telephone,
      password: this.form.value.password,
      parentProfile: {
        qualite: this.form.value.qualite,
        telephone: this.form.value.telephone,
        adresse: this.form.value.adresse || undefined,
        situationFamiliale: this.form.value.situationFamiliale || undefined,
        autoriteParentale: this.form.value.autoriteParentale,
      },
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
        this.toast.success(
          'Compte créé avec succès ! Vos informations seront reprises à l’inscription.',
        );
        const targetSlug = response?.schoolSlug || this.schoolSlug;
        setTimeout(() => {
          void this.router.navigate([`/${targetSlug}/logiciel/parent/dashboard`]);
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
