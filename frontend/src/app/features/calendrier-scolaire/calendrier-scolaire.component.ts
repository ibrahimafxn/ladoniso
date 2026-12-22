import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { finalize } from 'rxjs';
import {
  CalendrierScolaireApiService,
  CreatePeriodeFermetureDto,
  PeriodeFermeture,
  TypeFermeture,
  TYPE_FERMETURE_EMOJIS,
  TYPE_FERMETURE_LABELS,
} from '../../core/services/calendrier-scolaire-api.service';
import { AnneeScolaireConfig, SchoolsApiService } from '../../core/services/schools-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';
import { currentSchoolYearForContext } from '../../shared/utils/school-year';
import { AnneeScolaireActiveService } from '../../core/services/annee-scolaire-active.service';

@Component({
  selector: 'app-calendrier-scolaire',
  standalone: true,
  imports: [ModuleBarComponent, CommonModule, ActionButtonDirective],
  templateUrl: './calendrier-scolaire.component.html',
  styleUrls: ['./calendrier-scolaire.component.scss'],
})
export class CalendrierScolaireComponent implements OnInit {
  private api = inject(CalendrierScolaireApiService);
  private schoolsApi = inject(SchoolsApiService);
  private anneeActive = inject(AnneeScolaireActiveService);
  readonly auth = inject(AuthService);
  private confirmSvc = inject(ConfirmService);
  private location = inject(Location);

  goBack(): void {
    this.location.back();
  }

  // Repli le temps de charger le profil école ci-dessous. `currentSchoolYearForContext`
  // force '2026-2027' pour tout compte Ladonisô, quelle que soit l'année scolaire
  // réellement active en base (`School.anneeScolaireActive`) — un décalage constaté
  // en juillet 2026 alors que 2025-2026 était toujours l'année active configurée.
  // Ce repli ne doit donc JAMAIS rester la valeur affichée : `load()` l'écrase dès
  // que le profil école répond.
  readonly anneeScolaireCode = signal(currentSchoolYearForContext(this.auth.currentUser()));
  readonly anneesScolaires = signal<AnneeScolaireConfig[]>([]);

  periodes = signal<PeriodeFermeture[]>([]);
  showForm = signal(false);
  editingId = signal<string | null>(null);

  loading = signal(false);
  error = signal<string | null>(null);
  success = signal<string | null>(null);

  libelle = signal('');
  type = signal<TypeFermeture>('VACANCES');
  dateDebut = signal('');
  dateFin = signal('');
  recurrenceAnnuelle = signal(false);
  excluPresences = signal(true);
  visibleAgenda = signal(true);

  readonly typeOptions: TypeFermeture[] = [
    'VACANCES',
    'JOUR_FERIE',
    'PONT',
    'FERMETURE_EXCEPTIONNELLE',
  ];
  readonly typeLabels = TYPE_FERMETURE_LABELS;
  readonly typeEmojis = TYPE_FERMETURE_EMOJIS;

  readonly periodesTriees = computed(() =>
    [...this.periodes()].sort((a, b) => a.dateDebut.localeCompare(b.dateDebut)),
  );

  readonly peutGerer = computed(() => this.auth.hasRole('DIRECTEUR') || this.auth.hasRole('ADMIN'));

  ngOnInit(): void {
    this.loading.set(true);
    this.error.set(null);
    this.schoolsApi.getMonEcoleProfil().subscribe({
      next: (profil) => {
        this.anneesScolaires.set(profil.anneesScolaires ?? []);
        this.anneeScolaireCode.set(this.anneeActive.resolveFromProfil(profil));
        this.load();
      },
      error: () => this.load(), // profil indisponible : on garde le repli et on tente quand même
    });
  }

  selectAnnee(code: string): void {
    if (!code || code === this.anneeScolaireCode()) return;
    this.anneeScolaireCode.set(code);
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    // Capturé à l'appel : un changement rapide d'année via le sélecteur
    // déclenche un nouveau `load()` sans annuler le précédent. Si la
    // réponse de l'ancienne année arrive APRÈS celle de la nouvelle, elle
    // ne doit pas écraser une liste déjà à jour pour une autre année.
    const codeDemande = this.anneeScolaireCode();
    this.api
      .getByEcole(codeDemande)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (periodes) => {
          if (this.anneeScolaireCode() === codeDemande) this.periodes.set(periodes);
        },
        error: () => this.error.set('Impossible de charger le calendrier scolaire.'),
      });
  }

  openForm(): void {
    this.editingId.set(null);
    this.resetForm();
    this.showForm.set(true);
  }

  startEdit(periode: PeriodeFermeture): void {
    this.editingId.set(periode._id);
    this.libelle.set(periode.libelle);
    this.type.set(periode.type);
    this.dateDebut.set(periode.dateDebut.slice(0, 10));
    this.dateFin.set(periode.dateFin.slice(0, 10));
    this.recurrenceAnnuelle.set(periode.recurrenceAnnuelle);
    this.excluPresences.set(periode.excluPresences);
    this.visibleAgenda.set(periode.visibleAgenda);
    this.showForm.set(true);
  }

  resetForm(): void {
    this.libelle.set('');
    this.type.set('VACANCES');
    this.dateDebut.set('');
    this.dateFin.set('');
    this.recurrenceAnnuelle.set(false);
    this.excluPresences.set(true);
    this.visibleAgenda.set(true);
  }

  private buildDto(): CreatePeriodeFermetureDto {
    return {
      anneeScolaireCode: this.anneeScolaireCode(),
      libelle: this.libelle(),
      type: this.type(),
      dateDebut: this.dateDebut(),
      dateFin: this.dateFin(),
      recurrenceAnnuelle: this.recurrenceAnnuelle(),
      excluPresences: this.excluPresences(),
      visibleAgenda: this.visibleAgenda(),
    };
  }

  async savePeriode(): Promise<void> {
    if (!this.libelle() || !this.dateDebut() || !this.dateFin()) return;
    const isEdit = !!this.editingId();
    const ok = await this.confirmSvc.confirm({
      title: isEdit ? 'Modifier la période' : 'Créer la période',
      message: `${isEdit ? 'Modifier' : 'Créer'} "${this.libelle()}" ?`,
    });
    if (!ok) return;

    this.loading.set(true);
    this.error.set(null);
    this.success.set(null);

    const obs = isEdit
      ? this.api.update(this.editingId()!, this.buildDto())
      : this.api.create(this.buildDto());

    obs.pipe(finalize(() => this.loading.set(false))).subscribe({
      next: () => {
        this.success.set(isEdit ? 'Période modifiée.' : 'Période créée.');
        this.showForm.set(false);
        this.resetForm();
        this.load();
      },
      error: () => this.error.set("Impossible d'enregistrer cette période."),
    });
  }

  async removePeriode(id: string, libelle: string): Promise<void> {
    const ok = await this.confirmSvc.confirm({
      title: 'Supprimer la période',
      message: `Supprimer "${libelle}" ?`,
      confirmLabel: 'Supprimer',
      type: 'danger',
    });
    if (!ok) return;
    this.api.remove(id).subscribe({
      next: () => this.periodes.update((ps) => ps.filter((p) => p._id !== id)),
      error: () => this.error.set('Impossible de supprimer cette période.'),
    });
  }

  formatPlage(periode: PeriodeFermeture): string {
    // dateDebut/dateFin sont des dates pures stockées en UTC minuit (pas des
    // horodatages) : formater avec timeZone: 'UTC' évite qu'un navigateur
    // dans un fuseau négatif (ex. diaspora) affiche le jour précédent.
    const debut = new Date(periode.dateDebut).toLocaleDateString('fr-FR', {
      day: 'numeric',
      month: 'long',
      timeZone: 'UTC',
    });
    const fin = new Date(periode.dateFin).toLocaleDateString('fr-FR', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
    return `${debut} → ${fin}`;
  }
}
