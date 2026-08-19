import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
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

@Component({
  selector: 'app-invitation',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  templateUrl: './invitation.component.html',
  styleUrls: ['./invitation.component.scss'],
})
export class InvitationComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly invitationsApi = inject(InvitationsApiService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  form: FormGroup;
  token: string | null = null;
  schoolSlug: string | null = null;
  loading = false;
  tokenValid = false;
  invitationDetails: ValidateInvitationResponse | null = null;

  /**
   * L'adresse n'est verrouillée que lorsque l'école l'a elle-même désignée,
   * c'est-à-dire sur une invitation individuelle. Le code de groupe circule
   * sur WhatsApp sans adresse attachée : chaque parent doit y saisir la
   * sienne, faute de quoi le champ reste vide, `Validators.required` échoue
   * et le formulaire ne peut jamais être soumis.
   */
  get emailImposeParEcole(): boolean {
    return !!this.invitationDetails?.email && !this.invitationDetails?.isGroupCode;
  }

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

  ngOnInit(): void {
    this.token =
      this.route.snapshot.queryParamMap.get('token') ||
      this.route.snapshot.queryParamMap.get('code');
    this.schoolSlug = this.route.snapshot.paramMap.get('schoolSlug');

    if (!this.token || !this.schoolSlug) {
      this.toast.error('Lien ou code d\'invitation manquant');
      this.router.navigate(['/login', this.schoolSlug || '']);
      return;
    }

    this.validateToken();
  }

  validateToken(): void {
    this.loading = true;
    this.invitationsApi
      .validateToken(this.token!, this.schoolSlug!)
      .subscribe({
        next: (response: ValidateInvitationResponse) => {
          this.tokenValid = true;
          this.invitationDetails = response;
          this.form.patchValue({
            email: response.email || '',
            firstName: response.firstName || '',
            lastName: response.lastName || '',
          });
          this.loading = false;
        },
        error: () => {
          this.toast.error('Lien d\'invitation expiré ou invalide');
          this.router.navigate(['/login']);
          this.loading = false;
        },
      });
  }

  onSubmit(): void {
    if (this.form.invalid || !this.token || !this.schoolSlug) {
      return;
    }

    this.loading = true;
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
          this.router.navigate([`/${targetSlug}/logiciel/inscription`]);
        }, 1200);
      },
      error: (error: { error?: { message?: string } }) => {
        this.toast.error(
          error?.error?.message ??
            'Une erreur est survenue lors de la création de votre compte',
        );
        this.loading = false;
      },
    });
  }
}
