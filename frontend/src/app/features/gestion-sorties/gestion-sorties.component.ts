import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { ElevesApiService, Eleve, PersonneAutorisee } from '../../core/services/eleves-api.service';
import { SectionsApiService, Section } from '../../core/services/sections-api.service';
import { TranslationService } from '../../core/services/translation.service';
import { currentSchoolYearForContext } from '../../shared/utils/school-year';

interface EleveAvecPersonnes extends Eleve {
  personnesAutorisees: PersonneAutorisee[];
  loadingPersonnes: boolean;
}

@Component({
  selector: 'app-gestion-sorties',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './gestion-sorties.component.html',
  styleUrl: './gestion-sorties.component.scss',
})
export class GestionSortiesComponent implements OnInit {
  readonly ts = inject(TranslationService);
  private auth = inject(AuthService);
  private elevesApi = inject(ElevesApiService);
  private sectionsApi = inject(SectionsApiService);

  sections = signal<Section[]>([]);
  selectedSectionId = signal<string | null>(null);
  eleves = signal<EleveAvecPersonnes[]>([]);
  loading = signal(false);
  error = signal<string | null>(null);

  selectedSection = computed(
    () => this.sections().find((s) => s._id === this.selectedSectionId()) ?? null,
  );

  ngOnInit(): void {
    const ecoleId = this.auth.currentUser()?.ecoleId;
    if (!ecoleId) return;
    this.loadSections(ecoleId);
  }

  /**
   * Charge les classes de l'année courante.
   * 1er appel sans année : le backend renvoie l'année scolaire ACTIVE
   * configurée pour l'école (protocole de clôture/bascule d'année).
   * Si la liste est vide (ex. classes déjà créées pour la nouvelle année
   * alors que la bascule de configuration n'a pas encore eu lieu), on
   * retente avec l'année du contexte école (ex. 2026-2027 pour Ladonisô).
   */
  private loadSections(ecoleId: string, anneeExplicite?: string): void {
    this.sectionsApi.getByEcole(ecoleId, anneeExplicite).subscribe({
      next: (list) => {
        const actives = list.filter((s) => s.active);
        const anneeContexte = currentSchoolYearForContext(this.auth.currentUser());
        if (actives.length === 0 && !anneeExplicite) {
          this.loadSections(ecoleId, anneeContexte);
          return;
        }
        this.sections.set(actives);
        // Sélection initiale sur la liste réellement affichée (les classes
        // actives), pas sur la réponse brute qui peut contenir des archivées.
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
