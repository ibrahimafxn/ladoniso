import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule, DecimalPipe, Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { catchError, finalize, forkJoin, of } from 'rxjs';
import {
  EvaluationsApiService,
  BulletinScolaire,
  Trimestre,
  TRIMESTRE_LABELS,
  mention,
} from '../../core/services/evaluations-api.service';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import {
  SectionsApiService,
  Section,
  NIVEAU_TO_CYCLE,
} from '../../core/services/sections-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { currentSchoolYear } from '../../shared/utils/school-year';

/**
 * Bulletin trimestriel ivoirien : acquis APC au primaire, notes /20 au secondaire.
 * Visible par PARENT (filtré à ses enfants par le backend) + ENSEIGNANT / DIRECTEUR / ADMIN.
 */
@Component({
  selector: 'app-bulletin-trimestre',
  standalone: true,
  imports: [CommonModule, FormsModule, DecimalPipe],
  templateUrl: './bulletin-trimestre.component.html',
  styleUrls: ['./bulletin-trimestre.component.scss'],
})
export class BulletinTrimestreComponent implements OnInit {
  private api = inject(EvaluationsApiService);
  private elevesApi = inject(ElevesApiService);
  private sectionsApi = inject(SectionsApiService);
  readonly auth = inject(AuthService);
  private location = inject(Location);

  goBack(): void {
    this.location.back();
  }

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';

  // Référentiels
  eleves = signal<Eleve[]>([]);
  sections = signal<Section[]>([]);

  // Sélection
  selectedSection = signal('');
  selectedEleve = signal('');
  selectedTrimestre = signal<Trimestre>('T1');
  anneeScol = signal(currentSchoolYear());

  // Bulletin chargé
  bulletin = signal<BulletinScolaire | null>(null);

  loading = signal(false);
  error = signal<string | null>(null);

  readonly trimestres: Trimestre[] = ['T1', 'T2', 'T3'];
  readonly trimestreLabels = TRIMESTRE_LABELS;

  readonly isParent = computed(
    () =>
      this.auth.hasRole('PARENT') &&
      !this.auth.hasRole('ENSEIGNANT') &&
      !this.auth.hasRole('DIRECTEUR'),
  );

  visibleSections = computed(() => {
    const all = this.sections();
    const scoped =
      this.auth.hasRole('DIRECTEUR') || this.auth.hasRole('ADMIN')
        ? all
        : all.filter((s) => s.enseignantId === this.auth.currentUser()?.userId);
    const sectionIdsAutorises = new Set(
      this.eleves()
        .map((e) => e.sectionId)
        .filter((id): id is string => Boolean(id)),
    );
    const borned = this.isParent() ? scoped.filter((s) => sectionIdsAutorises.has(s._id)) : scoped;
    return borned.filter((s) => this.isBulletinSection(s));
  });

  elevesSection = computed(() => {
    const sid = this.selectedSection();
    if (!sid) return [];
    return this.eleves()
      .filter((e) => e.sectionId === sid)
      .sort((a, b) => `${a.prenom} ${a.nom}`.localeCompare(`${b.prenom} ${b.nom}`));
  });

  /** Mention pédagogique selon la moyenne. */
  mentionLabel = computed(() => {
    const b = this.bulletin();
    return b?.format === 'notes' ? mention(b.moyenneGenerale) : '';
  });

  /** Classe de couleur selon la moyenne (pour visuel ministre). */
  mentionClass = computed(() => {
    const b = this.bulletin();
    const m = b?.format === 'notes' ? b.moyenneGenerale : 0;
    if (m >= 14) return 'mention-bien';
    if (m >= 10) return 'mention-passable';
    return 'mention-insuffisant';
  });

  ngOnInit(): void {
    this.loadReferentiels();
  }

  private loadReferentiels(): void {
    this.loading.set(true);
    forkJoin({
      eleves: this.elevesApi.getEleves(this.ecoleId).pipe(catchError(() => of<Eleve[]>([]))),
      sections: this.sectionsApi.getByEcole(this.ecoleId).pipe(catchError(() => of<Section[]>([]))),
    })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: ({ eleves, sections }) => {
          this.eleves.set(eleves);
          this.sections.set(sections);
          const firstSection = this.visibleSections()[0];
          if (firstSection) {
            this.selectedSection.set(firstSection._id);
            const firstEleve = this.elevesSection()[0];
            if (firstEleve) {
              this.selectedEleve.set(firstEleve._id);
              this.loadBulletin();
            }
          }
        },
        error: () => this.error.set('Impossible de charger les références.'),
      });
  }

  onSectionChange(sectionId: string): void {
    this.selectedSection.set(sectionId);
    this.selectedEleve.set('');
    this.bulletin.set(null);
    const firstEleve = this.elevesSection()[0];
    if (firstEleve) {
      this.selectedEleve.set(firstEleve._id);
      this.loadBulletin();
    }
  }

  selectEleve(eleveId: string): void {
    this.selectedEleve.set(eleveId);
    this.bulletin.set(null);
    this.loadBulletin();
  }

  onTrimestreChange(t: Trimestre): void {
    this.selectedTrimestre.set(t);
    if (this.selectedEleve()) this.loadBulletin();
  }

  loadBulletin(): void {
    const eleveId = this.selectedEleve();
    if (!eleveId) return;
    this.loading.set(true);
    this.error.set(null);
    this.api
      .getBulletin(eleveId, this.anneeScol(), this.selectedTrimestre())
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (b) => this.bulletin.set(b),
        error: () => this.error.set('Impossible de charger le bulletin.'),
      });
  }

  eleveLabel(eleveId: string): string {
    const e = this.eleves().find((x) => x._id === eleveId);
    return e ? `${e.prenom} ${e.nom}` : eleveId;
  }

  sectionLabel(eleveId: string): string {
    const e = this.eleves().find((x) => x._id === eleveId);
    if (!e?.sectionId) return '—';
    const s = this.sections().find((sec) => sec._id === e.sectionId);
    return s ? `${s.nom} (${s.niveau})` : '—';
  }

  private isBulletinSection(section: Section): boolean {
    const cycle = NIVEAU_TO_CYCLE[section.niveau];
    return cycle === 'primaire' || cycle === 'college' || cycle === 'lycee';
  }

  niveauLabel(niveau: string): string {
    return { acquis: 'A', en_cours: 'EC', non_evalue: 'NE' }[niveau] ?? niveau;
  }

  niveauClass(niveau: string): string {
    return (
      {
        acquis: 'niveau-acquis',
        en_cours: 'niveau-encours',
        non_evalue: 'niveau-non',
      }[niveau] ?? ''
    );
  }

  /** Lance l'impression navigateur (raccourci rapide). */
  imprimer(): void {
    window.print();
  }

  /**
   * Télécharge le bulletin au format PDF institutionnel,
   * généré côté serveur — utilisable pour archivage et signature.
   */
  telechargerPdf(): void {
    const eleveId = this.selectedEleve();
    if (!eleveId) return;
    this.loading.set(true);
    this.error.set(null);
    this.api
      .getBulletinPdf(eleveId, this.anneeScol(), this.selectedTrimestre())
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (blob) => {
          const eleve = this.eleves().find((e) => e._id === eleveId);
          const nomFichier = eleve
            ? `Bulletin-${this.selectedTrimestre()}-${eleve.nom}-${eleve.prenom}.pdf`
            : `bulletin-${this.selectedTrimestre()}.pdf`;
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = nomFichier;
          a.click();
          URL.revokeObjectURL(url);
        },
        error: () => this.error.set('Impossible de générer le PDF du bulletin.'),
      });
  }
}
