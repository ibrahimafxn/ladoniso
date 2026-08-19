import {
  Component,
  ElementRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';

import { Eleve } from '../../../core/model/eleve.model';
import { ElevesService } from '../../../core/services/eleves.service';
import {
  ElevesApiService,
  FicheEleve,
  Vulnerabilite,
} from '../../../core/services/eleves-api.service';
import {
  AcquisApiService,
  RadarSectionData,
} from '../../../core/services/acquis-api.service';
import {
  Completude,
  DossiersApiService,
  StatutDossier,
} from '../../../core/services/dossiers-api.service';
import {
  Section,
  SectionsApiService,
} from '../../../core/services/sections-api.service';
import { AuthService } from '../../../core/auth/auth.service';
import { DossierCompletionService } from '../../../core/services/dossier-completion.service';
import {
  AppreciationsApiService,
  Appreciation,
} from '../../../core/services/appreciations-api.service';
import { RadarClasseComponent } from '../../radar-classe/radar-classe.component';
import { FicheIdentiteComponent } from './fiche-identite/fiche-identite.component';
import { FicheSanteComponent } from './fiche-sante/fiche-sante.component';
import { FicheCrecheComponent } from './fiche-creche/fiche-creche.component';
import { FicheConformiteComponent } from './fiche-conformite/fiche-conformite.component';
import { FicheFinancierComponent } from './fiche-financier/fiche-financier.component';
import { libelleStatut } from '../../../core/model/dossier-statuts';

/** Volet santé, tel que le serveur le rend — absent sur la fiche allégée. */
interface SanteFiche {
  allergies?: string | null;
  pathologies?: string | null;
  traitements?: string | null;
  medecinContact?: string | null;
  vaccinationsAJour?: boolean | null;
  autorisationDoliprane?: boolean | null;
  numeroAssuranceMaladie?: string | null;
}

type FicheAffichee = FicheEleve & {
  sectionId?: string | null;
  photoUrl?: string | null;
  actif?: boolean;
  inscritCantine?: boolean;
  sante?: SanteFiche | null;
};

@Component({
  selector: 'app-eleve-detail',
  standalone: true,
  imports: [
    DatePipe,
    FormsModule,
    RouterLink,
    RadarClasseComponent,
    FicheIdentiteComponent,
    FicheSanteComponent,
    FicheCrecheComponent,
    FicheConformiteComponent,
    FicheFinancierComponent,
  ],
  templateUrl: './eleve-detail.component.html',
  styleUrls: ['./eleve-detail.component.scss'],
})
export class EleveDetailComponent {
  private readonly hote: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly elevesService = inject(ElevesService);
  private readonly elevesApi = inject(ElevesApiService);
  private readonly acquisApi = inject(AcquisApiService);
  private readonly dossiersApi = inject(DossiersApiService);
  private readonly sectionsApi = inject(SectionsApiService);
  private readonly completionService = inject(DossierCompletionService);
  private readonly auth = inject(AuthService);
  private readonly appreciationsApi = inject(AppreciationsApiService);

  readonly libelleStatut = libelleStatut;
  readonly eleveId = this.route.snapshot.paramMap.get('id') ?? '';

  readonly chargement = signal(true);
  readonly introuvable = signal(false);
  readonly fiche = signal<FicheAffichee | null>(null);
  readonly completude = signal<Completude | null>(null);
  readonly radar = signal<RadarSectionData | null>(null);
  readonly section = signal<Section | null>(null);
  readonly dossier = signal<{
    id: string;
    numeroDossier: string;
    statut: StatutDossier;
  } | null>(null);

  readonly edition = signal(false);
  readonly enregistrement = signal(false);
  readonly succes = signal(false);
  readonly erreur = signal<string | null>(null);
  eleve: Eleve | null = null;
  private original: Eleve | null = null;
  completion = { inscription: 0, conformite: 0 };

  // ── Cantine / Archivage ──────────────────────────────────────────────
  readonly actionCantine = signal(false);
  readonly actionArchive = signal(false);

  // ── Appréciation pédagogique ─────────────────────────────────────────
  readonly periodesDisponibles = this.buildPeriodes();
  periodeSelectionnee = this.periodesDisponibles[0]?.valeur ?? '';
  readonly chargementAppreciation = signal(false);
  readonly appreciationCourante = signal<Appreciation | null>(null);
  readonly editionAppreciation = signal(false);
  readonly sauvegardeAppreciation = signal(false);
  drafAppreciation = '';

  // ── Inclusion & vulnérabilité ────────────────────────────────────────
  readonly editionVulnerabilite = signal(false);
  readonly sauvegardeVulnerabilite = signal(false);
  readonly vulnerabilite = computed<Vulnerabilite | null>(
    () => (this.fiche() as FicheAffichee & { vulnerabilite?: Vulnerabilite | null })?.vulnerabilite ?? null,
  );
  readonly nombreMarqueurs = computed(() => {
    const v = this.vulnerabilite();
    if (!v) return 0;
    let n = 0;
    if (v.situationHandicap) n++;
    if (v.amenagementRequis) n++;
    if (v.orphelin && v.orphelin !== 'non') n++;
    if (v.deplaceInterne) n++;
    if (v.enfantRefugie) n++;
    if (v.risqueDecrochage && v.risqueDecrochage !== 'aucun') n++;
    if (v.priseEnChargeSociale) n++;
    return n;
  });
  vulnEdit: Partial<Vulnerabilite> = {};

  constructor() {
    this.charger();
  }

  private charger(): void {
    if (!this.eleveId) {
      this.chargement.set(false);
      this.introuvable.set(true);
      return;
    }
    const ecoleId = this.auth.currentUser()?.ecoleId ?? '';

    forkJoin({
      fiche: this.elevesApi.getFiche(this.eleveId),
      acquis: this.acquisApi
        .getByEleve(this.eleveId)
        .pipe(catchError(() => of([]))),
      completude: this.dossiersApi
        .completudeEleve(this.eleveId)
        .pipe(catchError(() => of(null))),
      dossier: this.dossiersApi
        .dossierDeLEleve(this.eleveId)
        .pipe(catchError(() => of(null))),
      sections: ecoleId
        ? this.sectionsApi.getByEcole(ecoleId).pipe(catchError(() => of([])))
        : of([] as Section[]),
    }).subscribe({
      next: ({ fiche, acquis, completude, dossier, sections }) => {
        const affichee = fiche as FicheAffichee;

        /*
         * Un enfant ENCORE EN INSTRUCTION n'a rien à faire sur sa fiche : ce
         * qui le concerne — pièces, entretien, décision, versement — vit sur
         * son dossier. On l'y emmène, en remplaçant l'entrée d'historique
         * pour que « retour » ramène à la liste et non ici.
         *
         * Inscrit = affecté à une classe, ou dossier passé à INSCRIT. Sans
         * dossier (160 élèves sur 161, entrés par import), la fiche reste le
         * seul écran possible : on n'y touche pas.
         */
        const inscrit = !!affichee.sectionId || dossier?.statut === 'INSCRIT';
        if (!inscrit && dossier) {
          void this.router.navigate(['/inscriptions', dossier.id], {
            replaceUrl: true,
          });
          return;
        }
        this.fiche.set(affichee);
        this.completude.set(completude);
        this.dossier.set(dossier);
        this.radar.set(EleveDetailComponent.radarDe(acquis));
        this.section.set(
          sections.find((s) => s._id === affichee.sectionId) ?? null,
        );

        this.eleve = this.completerVides(fiche as unknown as Eleve);
        this.original = JSON.parse(JSON.stringify(this.eleve)) as Eleve;
        this.completion = this.completionService.calculateCompletion(this.eleve);
        this.chargement.set(false);
        // Charger l'appréciation pédagogique de la période courante
        this.chargerAppreciation(this.periodeSelectionnee);
      },
      error: () => {
        this.chargement.set(false);
        this.introuvable.set(true);
      },
    });
  }

  private static radarDe(
    acquis: Array<{ domaine: string | null; niveau: string; periode?: string }>,
  ): RadarSectionData | null {
    if (acquis.length === 0) return null;

    const parDomaine = new Map<
      string,
      { acquis: number; enCours: number; nonEvalue: number; total: number }
    >();

    for (const item of acquis) {
      const domaine = item.domaine?.trim() || 'Autres';
      const ligne =
        parDomaine.get(domaine) ??
        { acquis: 0, enCours: 0, nonEvalue: 0, total: 0 };
      if (item.niveau === 'acquis') ligne.acquis += 1;
      else if (item.niveau === 'en_cours') ligne.enCours += 1;
      else ligne.nonEvalue += 1;
      ligne.total += 1;
      parDomaine.set(domaine, ligne);
    }

    const domaines = [...parDomaine.entries()]
      .map(([domaine, l]) => ({
        domaine,
        ...l,
        pct: l.total
          ? Math.round(((l.acquis + l.enCours * 0.5) / l.total) * 100)
          : 0,
      }))
      .sort((a, b) => a.domaine.localeCompare(b.domaine));

    return {
      periode: acquis[0]?.periode ?? '',
      nbEleves: 1,
      domaines,
    };
  }

  // ── Ce qu'il reste à faire ──────────────────────────────────────────

  /**
   * Section de CETTE fiche où se règle un point de complétude.
   *
   * Le score seul — « 86 %, 1 point bloquant » — dit qu'il manque quelque
   * chose sans dire quoi ni où : la direction devait ouvrir le dossier pour
   * l'apprendre. Ce qui se corrige ici y mène directement ; le reste renvoie
   * au dossier, qui porte les pièces, l'entretien et la décision.
   */
  private static sectionDe(code: string): string | null {
    if (code.startsWith('SANTE_')) return 'SANTE';
    if (code.startsWith('ENTOURAGE_')) return 'ENTOURAGE';
    if (code.startsWith('ARTCI_')) return 'AUTORISATIONS';
    if (code.startsWith('VULNERABILITE_')) return 'INCLUSION';
    // Identité, pièces, classe, versement : hors de cet écran.
    return null;
  }

  readonly pointsManquants = computed(() =>
    (this.completude()?.manquants ?? []).map((point) => ({
      ...point,
      section: EleveDetailComponent.sectionDe(point.code),
    })),
  );

  /** Halo de repérage, le temps qu'on trouve le bloc des yeux. */
  private static readonly DUREE_HALO_MS = 2200;

  allerAuPoint(section: string | null): void {
    if (!section) return;
    const bloc = this.hote.nativeElement.querySelector<HTMLElement>(
      `[data-ancre="${section}"]`,
    );
    if (!bloc) return;
    bloc.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    bloc.classList.add('ed-vise');
    setTimeout(
      () => bloc.classList.remove('ed-vise'),
      EleveDetailComponent.DUREE_HALO_MS,
    );
  }

  readonly nomComplet = computed(() => {
    const f = this.fiche();
    return f ? `${f.prenom} ${f.nom}`.trim() : '';
  });

  readonly age = computed(() => {
    const naissance = this.fiche()?.dateNaissance;
    if (!naissance) return null;
    const jour = new Date(naissance);
    if (Number.isNaN(jour.getTime())) return null;
    const maintenant = new Date();
    let ans = maintenant.getFullYear() - jour.getFullYear();
    const mois = maintenant.getMonth() - jour.getMonth();
    if (mois < 0 || (mois === 0 && maintenant.getDate() < jour.getDate())) ans -= 1;
    return ans;
  });

  readonly sante = computed<SanteFiche | null>(() => this.fiche()?.sante ?? null);

  readonly aDesInfosSante = computed(() => {
    const s = this.sante();
    if (!s) return false;
    return Object.values(s).some((v) => v !== null && v !== undefined && v !== '');
  });

  readonly autorisations = computed(() => {
    const a = this.fiche()?.autorisations;
    if (!a) return [];
    return [
      { libelle: 'Initiation religieuse', valeur: a.initiationIslamique },
      { libelle: 'Sorties et activités', valeur: a.activitesSorties },
      { libelle: 'Retrait par un tiers', valeur: a.retraitParPersonnesAutorisees },
      { libelle: 'Règlement intérieur', valeur: a.reglementInterieurAccepte },
    ];
  });

  reponse(valeur: boolean | null | undefined): string {
    if (valeur === true) return 'Oui';
    if (valeur === false) return 'Non';
    return 'Sans réponse';
  }

  libelleResponsable(type: string): string {
    return { pere: 'Père', mere: 'Mère', tuteur: 'Tuteur' }[type] ?? type;
  }

  basculerEdition(): void {
    const suivant = !this.edition();
    if (!suivant && this.original) {
      this.eleve = JSON.parse(JSON.stringify(this.original)) as Eleve;
      this.majCompletion();
    }
    this.edition.set(suivant);
    this.succes.set(false);
    this.erreur.set(null);
  }

  surChangementEleve(maj: Eleve): void {
    this.eleve = maj;
    this.majCompletion();
  }

  private majCompletion(): void {
    this.completion = this.completionService.calculateCompletion(this.eleve);
  }

  private completerVides(eleve: Eleve): Eleve {
    eleve.sante = eleve.sante ?? { allergies: [], nombreBiberons: 0 };
    eleve.creche = eleve.creche ?? {};
    eleve.financier = eleve.financier ?? {};
    eleve.consentementImage = eleve.consentementImage ?? { accord: false };
    eleve.entretienPresentation = eleve.entretienPresentation ?? null;
    return eleve;
  }

  enregistrer(): void {
    const eleve = this.eleve;
    if (!eleve) return;

    this.enregistrement.set(true);
    this.succes.set(false);
    this.erreur.set(null);

    this.elevesService.update(eleve._id, eleve).subscribe({
      next: (maj) => {
        this.eleve = this.completerVides(maj);
        this.original = JSON.parse(JSON.stringify(this.eleve)) as Eleve;
        this.majCompletion();
        this.enregistrement.set(false);
        this.edition.set(false);
        this.succes.set(true);
        // Mettre à jour la fiche principale avec les nouvelles données
        this.fiche.set(maj as FicheAffichee);
      },
      error: () => {
        this.enregistrement.set(false);
        this.erreur.set(
          'Les modifications n’ont pas pu être enregistrées. Réessayez.',
        );
      },
    });
  }

  // ── Cantine ──────────────────────────────────────────────────────────

  toggleCantine(inscrire: boolean): void {
    const msg = inscrire
      ? 'Inscrire cet élève à la cantine ?'
      : 'Désinscrire cet élève de la cantine ?';
    if (!confirm(msg)) return;
    this.actionCantine.set(true);
    this.elevesApi.setCantine(this.eleveId, inscrire).subscribe({
      next: () => {
        const f = this.fiche();
        if (f) this.fiche.set({ ...f, inscritCantine: inscrire });
        this.actionCantine.set(false);
      },
      error: () => {
        this.erreur.set('Impossible de modifier le statut cantine. Réessayez.');
        this.actionCantine.set(false);
      },
    });
  }

  // ── Archivage ─────────────────────────────────────────────────────────

  archiver(): void {
    const nom = this.nomComplet();
    if (!confirm(`Archiver ${nom} ? Cette action est irréversible.`)) return;
    this.actionArchive.set(true);
    this.elevesApi.archiveEleve(this.eleveId).subscribe({
      next: () => void this.router.navigate(['/eleves']),
      error: () => {
        this.erreur.set("Impossible d'archiver cet élève. Réessayez.");
        this.actionArchive.set(false);
      },
    });
  }

  // ── Appréciations pédagogiques ────────────────────────────────────────

  private buildPeriodes(): { valeur: string; label: string }[] {
    const annee = new Date().getFullYear();
    return [
      { valeur: `${annee}-${annee + 1}`, label: `${annee}-${annee + 1}` },
      { valeur: `${annee - 1}-${annee}`, label: `${annee - 1}-${annee}` },
      { valeur: `${annee - 2}-${annee - 1}`, label: `${annee - 2}-${annee - 1}` },
    ];
  }

  chargerAppreciation(periode: string): void {
    this.periodeSelectionnee = periode;
    this.appreciationCourante.set(null);
    this.editionAppreciation.set(false);
    this.chargementAppreciation.set(true);
    this.appreciationsApi.getByEleve(this.eleveId, periode).subscribe({
      next: (list) => {
        this.appreciationCourante.set(list[0] ?? null);
        this.chargementAppreciation.set(false);
      },
      error: () => this.chargementAppreciation.set(false),
    });
  }

  ouvrirEditionAppreciation(): void {
    this.drafAppreciation = this.appreciationCourante()?.texte ?? '';
    this.editionAppreciation.set(true);
  }

  annulerEditionAppreciation(): void {
    this.editionAppreciation.set(false);
    this.drafAppreciation = '';
  }

  sauvegarderAppreciation(): void {
    const texte = this.drafAppreciation.trim();
    if (!texte) return;
    const ecoleId = this.auth.currentUser()?.ecoleId ?? '';
    this.sauvegardeAppreciation.set(true);
    this.appreciationsApi
      .upsert({ eleveId: this.eleveId, ecoleId, periode: this.periodeSelectionnee, texte })
      .subscribe({
        next: (app) => {
          this.appreciationCourante.set(app);
          this.editionAppreciation.set(false);
          this.drafAppreciation = '';
          this.sauvegardeAppreciation.set(false);
        },
        error: () => {
          this.erreur.set("Impossible d'enregistrer l'appréciation. Réessayez.");
          this.sauvegardeAppreciation.set(false);
        },
      });
  }

  supprimerAppreciation(id: string): void {
    if (!confirm('Supprimer cette appréciation ?')) return;
    this.appreciationsApi.delete(id).subscribe({
      next: () => this.appreciationCourante.set(null),
      error: () => this.erreur.set("Impossible de supprimer l'appréciation. Réessayez."),
    });
  }

  // ── Inclusion & vulnérabilité ─────────────────────────────────────────

  basculerEditionVulnerabilite(): void {
    if (!this.editionVulnerabilite()) {
      const v = this.vulnerabilite();
      this.vulnEdit = v
        ? { ...v }
        : {
            situationHandicap: false,
            typeHandicap: null,
            amenagementRequis: false,
            orphelin: 'non',
            deplaceInterne: false,
            enfantRefugie: false,
            risqueDecrochage: 'aucun',
            priseEnChargeSociale: false,
            observations: null,
          };
    }
    this.editionVulnerabilite.set(!this.editionVulnerabilite());
  }

  sauvegarderVulnerabilite(): void {
    this.sauvegardeVulnerabilite.set(true);
    this.elevesApi.updateVulnerabilite(this.eleveId, this.vulnEdit).subscribe({
      next: ({ vulnerabilite }) => {
        const f = this.fiche();
        if (f)
          this.fiche.set(
            { ...f, vulnerabilite } as FicheAffichee & { vulnerabilite: Vulnerabilite },
          );
        this.editionVulnerabilite.set(false);
        this.sauvegardeVulnerabilite.set(false);
      },
      error: () => {
        this.erreur.set("Impossible de sauvegarder les marqueurs d'inclusion. Réessayez.");
        this.sauvegardeVulnerabilite.set(false);
      },
    });
  }
}
