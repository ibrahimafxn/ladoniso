import { ModuleSearchComponent } from '../../shared/module-search/module-search.component';
import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { messageErreurApi } from '../../core/http/message-erreur';
import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import {
  UtilisateursApiService,
  UtilisateurStaff,
  RoleStaff,
} from '../../core/services/utilisateurs-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { PaginationComponent } from '../../shared/pagination/pagination.component';
import { smartFilter, paginate } from '../../shared/utils/smart-filter';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

@Component({
  selector: 'app-utilisateurs',
  standalone: true,
  imports: [ModuleSearchComponent, ModuleBarComponent, CommonModule, RouterLink, PaginationComponent, ActionButtonDirective],
  templateUrl: './utilisateurs.component.html',
  styleUrl: './utilisateurs.component.scss',
})
export class UtilisateursComponent implements OnInit {
  private api = inject(UtilisateursApiService);
  readonly auth = inject(AuthService);
  readonly ts = inject(TranslationService);
  private location = inject(Location);

  /** Retour navigation (appbar mobile-first). */
  goBack(): void {
    this.location.back();
  }
  private confirmSvc = inject(ConfirmService);

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';

  users = signal<UtilisateurStaff[]>([]);
  loading = signal(false);
  error = signal<string | null>(null);
  success = signal<string | null>(null);
  showForm = signal(false);
  showFormPassword = signal(false);
  saving = signal(false);

  // Filtre par rôle + recherche
  filterRole = signal<string>('');
  searchQuery = signal('');
  page = signal(1);
  readonly PAGE_SIZE = 12;

  filteredUsers = computed(() => {
    const role = this.filterRole();
    const byRole =
      role === 'PARENT'
        ? this.users().filter((u) => u.roles.includes('PARENT'))
        : role
          ? this.users().filter((u) => u.roles.includes(role) && !u.roles.includes('PARENT'))
          : this.users().filter((u) => !u.roles.includes('PARENT'));
    return smartFilter(byRole, this.searchQuery(), ['prenom', 'nom', 'email']);
  });

  isEditingParent = computed(() => {
    const id = this.editingId();
    if (!id) return false;
    const u = this.users().find((x) => x._id === id);
    return u?.roles.includes('PARENT') ?? false;
  });

  pagedUsers = computed(() => paginate(this.filteredUsers(), this.page(), this.PAGE_SIZE));

  onSearch(q: string): void {
    this.searchQuery.set(q);
    this.page.set(1);
  }
  onRoleFilter(r: string): void {
    this.filterRole.set(r);
    this.page.set(1);
  }

  // Réinitialisation mot de passe
  resetPasswordId = signal<string | null>(null);
  newPassword = signal('');
  showResetPassword = signal(false);

  openResetPassword(u: UtilisateurStaff): void {
    this.resetPasswordId.set(u._id);
    this.newPassword.set('');
    this.showResetPassword.set(false);
    this.editingId.set(null);
    this.error.set(null);
  }

  cancelResetPassword(): void {
    this.resetPasswordId.set(null);
    this.newPassword.set('');
    this.showResetPassword.set(false);
  }

  async saveResetPassword(): Promise<void> {
    const id = this.resetPasswordId();
    if (!id || this.newPassword().length < 8) return;
    const ok = await this.confirmSvc.confirm({
      title: 'Réinitialiser le mot de passe',
      message: 'Confirmer la réinitialisation du mot de passe ?',
    });
    if (!ok) return;
    this.saving.set(true);
    this.api
      .resetPassword(id, this.newPassword())
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => {
          this.success.set('Mot de passe réinitialisé.');
          this.cancelResetPassword();
        },
        error: (err) => this.error.set(messageErreurApi(err, 'Erreur lors de la réinitialisation.')),
      });
  }

  // Formulaire création / édition
  editingId = signal<string | null>(null);
  formPrenom = signal('');
  formNom = signal('');
  formEmail = signal('');
  formPassword = signal('');
  formRole = signal<RoleStaff>('ENSEIGNANT');

  readonly roleOptions: { value: RoleStaff; label: string }[] = [
    { value: 'ENSEIGNANT', label: 'Enseignant(e)' },
    { value: 'ATSEM', label: 'ATSEM' },
    { value: 'SURVEILLANT', label: 'Surveillant entrée' },
    { value: 'DIRECTEUR', label: 'Directeur / Directrice' },
    { value: 'ADMIN', label: 'Administrateur' },
    { value: 'GESTIONNAIRE_CANTINE', label: 'Gestionnaire cantine' },
    { value: 'RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE', label: 'Responsable activité extra-scolaire' },
  ];

  readonly roleFilterOptions = [
    { value: '', label: 'Tous le staff' },
    { value: 'ENSEIGNANT', label: 'Enseignants' },
    { value: 'ATSEM', label: 'ATSEM' },
    { value: 'SURVEILLANT', label: 'Surveillants' },
    { value: 'DIRECTEUR', label: 'Directeurs' },
    { value: 'ADMIN', label: 'Admins' },
    { value: 'GESTIONNAIRE_CANTINE', label: 'Cantine' },
    { value: 'RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE', label: 'Activités extra-scolaires' },
    { value: 'PARENT', label: 'Parents' },
  ];

  roleLabel(roles: string[]): string {
    const map: Record<string, string> = {
      ADMIN: 'Admin',
      DIRECTEUR: 'Directeur',
      ENSEIGNANT: 'Enseignant',
      ATSEM: 'ATSEM',
      SURVEILLANT: 'Surveillant',
      GESTIONNAIRE_CANTINE: 'Gestionnaire cantine',
      RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE: 'Responsable activité',
      PARENT: 'Parent',
    };
    return roles.map((r) => map[r] ?? r).join(', ');
  }

  roleColor(roles: string[]): string {
    if (roles.includes('ADMIN')) return '#c62828';
    if (roles.includes('DIRECTEUR')) return '#1565c0';
    if (roles.includes('ENSEIGNANT')) return '#2e7d32';
    if (roles.includes('ATSEM')) return '#6a1b9a';
    if (roles.includes('SURVEILLANT')) return '#0f766e';
    if (roles.includes('GESTIONNAIRE_CANTINE')) return '#ef6c00';
    if (roles.includes('RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE')) return '#00838f';
    return '#546e7a';
  }

  /**
   * Badge MFA de la fiche utilisateur : `null` si le rôle n'exige pas la
   * double authentification (ex. PARENT) — pas de bruit visuel inutile.
   * Sinon, distingue activée (vert) vs non activée (rouge, à relancer).
   */
  mfaBadge(u: UtilisateurStaff): { label: string; className: string } | null {
    if (!u.mfaRequired) return null;
    return u.mfaEnabled
      ? { label: this.ts.t('utilisateurs.mfaActivee'), className: 'mfa-badge mfa-badge--on' }
      : { label: this.ts.t('utilisateurs.mfaNonActivee'), className: 'mfa-badge mfa-badge--off' };
  }

  initiales(u: UtilisateurStaff): string {
    if (u.prenom && u.nom) return (u.prenom[0] + u.nom[0]).toUpperCase();
    return u.email[0].toUpperCase();
  }

  ngOnInit(): void {
    this.loadUsers();
  }

  loadUsers(): void {
    this.loading.set(true);
    this.api
      .list()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (data) => this.users.set(data),
        error: () => this.error.set('Impossible de charger les utilisateurs.'),
      });
  }

  startEdit(u: UtilisateurStaff): void {
    this.editingId.set(u._id);
    this.formPrenom.set(u.prenom ?? '');
    this.formNom.set(u.nom ?? '');
    this.formEmail.set(u.email);
    this.formPassword.set('');
    const staffRole = u.roles.find((r): r is RoleStaff =>
      [
        'ENSEIGNANT',
        'ATSEM',
        'SURVEILLANT',
        'DIRECTEUR',
        'ADMIN',
        'RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE',
      ].includes(r),
    );
    this.formRole.set(staffRole ?? 'ENSEIGNANT');
    this.showForm.set(false);
    this.error.set(null);
    this.success.set(null);
  }

  cancelEdit(): void {
    this.editingId.set(null);
    this.resetForm();
  }

  async saveEdit(): Promise<void> {
    const id = this.editingId();
    if (!id || !this.formEmail()) return;
    this.saving.set(true);
    this.error.set(null);
    this.api
      .update(id, {
        prenom: this.formPrenom() || undefined,
        nom: this.formNom() || undefined,
        email: this.formEmail(),
        ...(!this.isEditingParent() && { roles: [this.formRole()] }),
      })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (updated) => {
          this.users.update((list) => list.map((u) => (u._id === updated._id ? updated : u)));
          this.success.set('Compte mis à jour.');
          this.editingId.set(null);
          this.resetForm();
        },
        error: (err) => this.error.set(messageErreurApi(err, 'Erreur lors de la mise à jour.')),
      });
  }

  async createUser(): Promise<void> {
    if (!this.formEmail() || !this.formPassword()) return;
    const ok = await this.confirmSvc.confirm({
      title: 'Créer le compte',
      message: `Créer le compte ${this.roleOptions.find((r) => r.value === this.formRole())?.label} pour ${this.formEmail()} ?`,
    });
    if (!ok) return;

    this.saving.set(true);
    this.api
      .create({
        email: this.formEmail(),
        password: this.formPassword(),
        nom: this.formNom() || undefined,
        prenom: this.formPrenom() || undefined,
        roles: [this.formRole()],
        ecoleId: this.ecoleId,
      })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => {
          this.success.set('Compte créé avec succès.');
          this.showForm.set(false);
          this.resetForm();
          this.loadUsers();
        },
        error: (err) => this.error.set(messageErreurApi(err, 'Erreur lors de la création.')),
      });
  }

  async deleteUser(u: UtilisateurStaff): Promise<void> {
    const ok = await this.confirmSvc.confirm({
      title: 'Supprimer le compte',
      message: `Supprimer le compte de ${u.prenom ?? ''} ${u.nom ?? ''} (${u.email}) ? Cette action est irréversible.`,
      confirmLabel: 'Supprimer',
      type: 'danger',
    });
    if (!ok) return;
    this.api.delete(u._id).subscribe({
      next: () => {
        this.success.set('Compte supprimé.');
        this.users.update((list) => list.filter((x) => x._id !== u._id));
      },
      error: (err) => this.error.set(messageErreurApi(err, 'Impossible de supprimer ce compte.')),
    });
  }

  private resetForm(): void {
    this.formPrenom.set('');
    this.formNom.set('');
    this.formEmail.set('');
    this.formPassword.set('');
    this.showFormPassword.set(false);
    this.formRole.set('ENSEIGNANT');
  }
}
