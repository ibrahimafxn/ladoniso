import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule } from '@angular/forms';
import { AuthService } from '../../../core/auth/auth.service';

@Component({
  selector: 'app-invitation',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  template: `
    <div class="invitation-container">
      <h2>Créer votre compte parent</h2>
      <p>Vous avez été invité à rejoindre l'espace de l'école. Veuillez créer votre mot de passe pour continuer.</p>
      <form [formGroup]="form" (ngSubmit)="onSubmit()">
        <div class="form-group">
          <label for="password">Mot de passe</label>
          <input id="password" type="password" formControlName="password">
        </div>
        <button type="submit" [disabled]="form.invalid">Créer mon compte</button>
      </form>
    </div>
  `
})
export class InvitationComponent implements OnInit {
  form: FormGroup;
  token: string | null;

  constructor(
    private fb: FormBuilder,
    private route: ActivatedRoute,
    private router: Router,
    private authService: AuthService
  ) {
    this.token = this.route.snapshot.queryParamMap.get('token');
    this.form = this.fb.group({
      password: ['', [Validators.required, Validators.minLength(8)]]
    });
  }

  ngOnInit(): void {
    if (!this.token) {
      this.router.navigate(['/login']);
    }
  }

  onSubmit(): void {
    if (this.form.invalid || !this.token) {
      return;
    }
    // La logique d'acceptation de l'invitation doit être implémentée dans le AuthService
    // this.authService.acceptInvitation(this.token, this.form.value.password).subscribe(...)
  }
}
