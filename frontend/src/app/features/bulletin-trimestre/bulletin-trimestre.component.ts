import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule, DecimalPipe, Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription, catchError, finalize, forkJoin, of } from 'rxjs';
import {
  EvaluationsApiService,
  BulletinScolaire,
  Trimestre,
  TRIMESTRE_LABELS,
  mentionKey,
} from '../../core/services/evaluations-api.service';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import { SectionsApiService, Section } from '../../core/services/sections-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { AnneeScolaireActiveService } from '../../core/services/annee-scolaire-active.service';
import { enteteOfficiellePourEcole } from '../../shared/utils/entete-officielle';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

/**
 * Bulletin trimestriel — système éducatif ivoirien (notes /20, trimestres T1/T2/T3).
 * Visible par PARENT (filtré à ses enfants par le backend) + ENSEIGNANT / DIRECTEUR / ADMIN.
 */
@Component({
  selector: 'app-bulletin-trimestre',
  standalone: true,
  imports: [CommonModule, FormsModule, DecimalPipe, ActionButtonDirective],
  templateUrl: './bulletin-trimestre.component.html',
  styleUrls: ['./bulletin-trimestre.component.scss'],
})
export class BulletinTrimestreComponent implements OnInit {
  readonly ts = inject(TranslationService);
  private api = inject(EvaluationsApiService);
  private elevesApi = inject(ElevesApiService);
  private sectionsApi = inject(SectionsApiService);
  readonly auth = inject(AuthService);
  private anneeActive = inject(AnneeScolaireActiveService);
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
  /**
   * Année scolaire courante — initialisée sur le contexte école puis
   * affinée avec l'année ACTIVE configurée (résolue au ngOnInit). C'est
   * cette valeur qui est affichée sur le bulletin ET envoyée à l'API.
   */
  anneeScol = signal(this.anneeActive.fallback());
  /**
   * En-tête officiel selon le contexte école (ex. Ladonisô → Mali) ;
   * `null` = en-tête par défaut de l'application (i18n, Côte d'Ivoire).
   */
  readonly entete = computed(() => enteteOfficiellePourEcole(this.auth.currentUser()));

  /**
   * Sous-titre de la page : le système éducatif affiché suit le pays de
   * l'école (ex. « Système éducatif malien ») ; repli i18n : sous-titre
   * ivoirien historique.
   */
  readonly sousTitre = computed(() => {
    const entete = this.entete();
    return entete
      ? `${entete.systemeEducatif} — ${this.ts.t('bulletinTrimestre.sousTitreNotes')}`
      : this.ts.t('bulletinTrimestre.sousTitre');
  });

  // Bulletin chargé
  bulletin = signal<BulletinScolaire | null>(null);

  loading = signal(false);
  error = signal<string | null>(null);

  readonly trimestres: Trimestre[] = ['T1', 'T2', 'T3'];
  trimestreLabel(t: Trimestre): string {
    const key = `trimestres.${t}`;
    const label = this.ts.t(key);
    return label === key ? TRIMESTRE_LABELS[t] : label;
  }

  readonly isParent = computed(
    () =>
      this.auth.hasRole('PARENT') &&
      !this.auth.hasRole('ENSEIGNANT') &&
      !this.auth.hasRole('DIRECTEUR'),
  );

  visibleSections = computed(() => {
    const all = this.sections();
    // Le filtre « sections de l'enseignant » ne concerne QUE ENSEIGNANT/ATSEM.
    // Il ne doit jamais s'appliquer à PARENT : un parent n'est jamais titulaire
    // d'une section, donc appliquer ce filtre avant celui du parent viderait
    // systématiquement la liste, quelle que soit la classe réelle de l'enfant.
    const scoped =
      this.auth.hasRole('DIRECTEUR') || this.auth.hasRole('ADMIN') || this.isParent()
        ? all
        : all.filter((s) => s.enseignantId === this.auth.currentUser()?.userId);
    const sectionIdsAutorises = new Set(
      this.eleves()
        .map((e) => e.sectionId)
        .filter((id): id is string => Boolean(id)),
    );
    const borned = this.isParent() ? scoped.filter((s) => sectionIdsAutorises.has(s._id)) : scoped;
    return borned.filter((s) => s.active && s.anneeScol === this.anneeScol());
  });

  elevesSection = computed(() => {
    const sid = this.selectedSection();
    if (!sid) return [];
    return this.eleves()
      .filter((e) => e.actif && e.sectionId === sid)
      .sort((a, b) => `${a.prenom} ${a.nom}`.localeCompare(`${b.prenom} ${b.nom}`));
  });

  /** Effectif (élèves actifs) d'une classe — affiché dans le sélecteur. */
  effectifSection(sectionId: string): number {
    return this.eleves().filter((e) => e.actif && e.sectionId === sectionId).length;
  }

  /** Mention pédagogique selon la moyenne. */
  mentionLabel = computed(() => {
    const b = this.bulletin();
    return b?.format === 'notes' ? this.ts.t(`mentions20.${mentionKey(b.moyenneGenerale)}`) : '';
  });

  /** Classe de couleur selon la moyenne (pour visuel ministre). */
  mentionClass = computed(() => {
    const b = this.bulletin();
    if (b?.format !== 'notes') return '';
    const m = b.moyenneGenerale;
    if (m >= 14) return 'mention-bien';
    if (m >= 10) return 'mention-passable';
    return 'mention-insuffisant';
  });

  ngOnInit(): void {
    // Résoudre d'abord l'année scolaire ACTIVE de l'école : élèves, classes
    // et bulletin sont ensuite chargés sur la bonne période (l'API bulletin
    // est interrogée avec `anneeScol`). En cas d'échec (ex. rôle PARENT sans
    // accès au profil école), le repli contexte est conservé.
    this.anneeActive.resolve().subscribe((annee) => {
      this.anneeScol.set(annee);
      this.loadReferentiels();
    });
  }

  /** Changement manuel d'année : recharge classes/élèves de cette année. */
  onAnneeChange(annee: string): void {
    const normalisee = annee.trim();
    if (!normalisee || normalisee === this.anneeScol()) return;
    this.chargement?.unsubscribe();
    this.selectedSection.set('');
    this.selectedEleve.set('');
    this.anneeScol.set(normalisee);
    this.bulletin.set(null);
    this.loadReferentiels();
  }

  private references?: Subscription;
  private chargement?: Subscription;

  private loadReferentiels(): void {
    this.references?.unsubscribe();
    this.loading.set(true);
    this.references = forkJoin({
      eleves: this.elevesApi.getEleves(this.ecoleId).pipe(catchError(() => of<Eleve[]>([]))),
      // Classes de l'année affichée sur le bulletin (année active résolue).
      sections: this.sectionsApi
        .getByEcole(this.ecoleId, this.anneeScol())
        .pipe(catchError(() => of<Section[]>([]))),
    }).subscribe({
      next: ({ eleves, sections }) => {
        this.loading.set(false);
        this.eleves.set(eleves);
        this.sections.set(sections);
        // Pré-sélection utile : d'abord une classe qui a des élèves
        // (sinon la liste « Élève » paraît vide alors que d'autres
        // classes sont peuplées) ; à défaut, la première classe.
        const visibles = this.visibleSections();
        const firstSection = visibles.find((s) => this.effectifSection(s._id) > 0) ?? visibles[0];
        if (firstSection) {
          this.selectedSection.set(firstSection._id);
          const firstEleve = this.elevesSection()[0];
          if (firstEleve) {
            this.selectedEleve.set(firstEleve._id);
            this.loadBulletin();
          }
        }
      },
      error: () => {
        this.loading.set(false);
        this.error.set(this.ts.t('bulletinTrimestre.erreurReferences'));
      },
    });
  }

  onSectionChange(sectionId: string): void {
    this.chargement?.unsubscribe();
    this.loading.set(false);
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
    this.chargement?.unsubscribe();
    this.loading.set(false);
    this.selectedEleve.set(eleveId);
    this.bulletin.set(null);
    this.loadBulletin();
  }

  onTrimestreChange(t: Trimestre): void {
    this.selectedTrimestre.set(t);
    if (this.selectedEleve()) this.loadBulletin();
  }

  loadBulletin(): void {
    this.chargement?.unsubscribe();
    this.bulletin.set(null);
    const eleveId = this.selectedEleve();
    if (!eleveId) return;
    this.loading.set(true);
    this.error.set(null);
    this.chargement = this.api
      .getBulletin(eleveId, this.anneeScol(), this.selectedTrimestre())
      .pipe(
        finalize(() => {
          this.loading.set(false);
        }),
      )
      .subscribe({
        next: (b) => {
          this.bulletin.set(b);
        },
        error: () => {
          this.error.set(this.ts.t('bulletin.erreurChargement'));
        },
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

  /** Lance l'impression navigateur (raccourci rapide). */
  imprimer(): void {
    window.print();
  }

  /**
   * Télécharge le bulletin au format PDF officiel (style DECO),
   * généré côté serveur — utilisable pour archivage et signature.
   */
  telechargerPdf(): void {
    const eleveId = this.selectedEleve();
    if (!eleveId) return;
    this.loading.set(true);
    this.error.set(null);
    const trimestre = this.selectedTrimestre();
    this.api
      .getBulletinPdf(eleveId, this.anneeScol(), trimestre)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (blob) => {
          const eleve = this.eleves().find((e) => e._id === eleveId);
          const nomFichier = eleve
            ? `Bulletin-${trimestre}-${eleve.nom}-${eleve.prenom}.pdf`
            : `bulletin-${trimestre}.pdf`;
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = nomFichier;
          a.click();
          URL.revokeObjectURL(url);
        },
        error: () => this.error.set(this.ts.t('bulletinTrimestre.erreurPdf')),
      });
  }
}
