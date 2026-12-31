import { ClassLabelPipe } from '../../shared/class-picker/class-label.pipe';
import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { ElevesApiService, Eleve, PersonneAutorisee } from '../../core/services/eleves-api.service';
import { SectionsApiService, Section } from '../../core/services/sections-api.service';
import { TranslationService } from '../../core/services/translation.service';
import { currentSchoolYearForContext } from '../../shared/utils/school-year';
import { AnneeScolaireActiveService } from '../../core/services/annee-scolaire-active.service';

interface EleveAvecPersonnes extends Eleve {
  personnesAutorisees: PersonneAutorisee[];
  loadingPersonnes: boolean;
}

@Component({
  selector: 'app-gestion-sorties',
  standalone: true,
  imports: [ClassLabelPipe, ModuleBarComponent, CommonModule, RouterLink],
  templateUrl: './gestion-sorties.component.html',
  styleUrl: './gestion-sorties.component.scss',
})
export class GestionSortiesComponent implements OnInit {
  readonly ts = inject(TranslationService);
  private auth = inject(AuthService);
  private elevesApi = inject(ElevesApiService);
  private sectionsApi = inject(SectionsApiService);
  private anneeActive = inject(AnneeScolaireActiveService);

  sections = signal<Section[]>([]);
  selectedSectionId = signal<string | null>(null);
  eleves = signal<EleveAvecPersonnes[]>([]);
  loading = signal(false);
  error = signal<string | null>(null);
  // Repli le temps de résoudre l'année active réelle de l'école (voir ngOnInit).
  readonly anneeScolaireCourante = signal(currentSchoolYearForContext(this.auth.currentUser()));

  selectedSection = computed(
    () => this.sections().find((s) => s._id === this.selectedSectionId()) ?? null,
  );

  ngOnInit(): void {
    const ecoleId = this.auth.currentUser()?.ecoleId;
    if (!ecoleId) return;
    this.anneeActive.resolve().subscribe((code) => {
      this.anneeScolaireCourante.set(code);
      this.loadSections(ecoleId);
    });
  }

  /** Charge uniquement les classes actives créées sur l'année scolaire courante. */
  private loadSections(ecoleId: string): void {
    const anneeScol = this.anneeScolaireCourante();
    this.sectionsApi.getByEcole(ecoleId, anneeScol).subscribe({
      next: (list) => {
        const actives = list.filter((s) => s.active && s.anneeScol === anneeScol);
        this.sections.set(actives);
        this.eleves.set([]);
        this.selectedSectionId.set(null);

        if (actives.length > 0) this.selectSection(actives[0]._id);
      },
      error: () => this.error.set('Impossible de charger les sections.'),
    });
  }

  selectSection(sectionId: string): void {
    this.selectedSectionId.set(sectionId);
    this.loading.set(true);
    this.error.set(null);
    const ecoleId = this.auth.currentUser()?.ecoleId ?? '';
    this.elevesApi.getEleves(ecoleId).subscribe({
      next: (all) => {
        const sectionEleves = all
          .filter((e) => e.sectionId === sectionId && e.actif)
          .map(
            (e) =>
              ({ ...e, personnesAutorisees: [], loadingPersonnes: true }) as EleveAvecPersonnes,
          );
        this.eleves.set(sectionEleves);
        this.loading.set(false);
        this.loadAllPersonnes(sectionEleves);
      },
      error: () => {
        this.error.set(this.ts.t('presences.erreurEleves'));
        this.loading.set(false);
      },
    });
  }

  private loadAllPersonnes(eleves: EleveAvecPersonnes[]): void {
    if (eleves.length === 0) return;
    const calls = eleves.map((e) => this.elevesApi.getPersonnesAutorisees(e._id));
    forkJoin(calls).subscribe({
      next: (results) => {
        this.eleves.update((list) =>
          list.map((e, i) => ({ ...e, personnesAutorisees: results[i], loadingPersonnes: false })),
        );
      },
      error: () => {
        this.eleves.update((list) => list.map((e) => ({ ...e, loadingPersonnes: false })));
      },
    });
  }

  initiales(e: Eleve): string {
    return `${e.prenom[0] ?? ''}${e.nom[0] ?? ''}`.toUpperCase();
  }

  personneInitiales(p: PersonneAutorisee): string {
    return `${p.prenom[0] ?? ''}${p.nom[0] ?? ''}`.toUpperCase();
  }
}
