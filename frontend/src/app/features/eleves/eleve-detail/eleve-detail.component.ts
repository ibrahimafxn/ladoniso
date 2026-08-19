import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';

import { Eleve } from '../../../core/model/eleve.model';
import { ElevesService } from '../../../core/services/eleves.service';
import {
  ElevesApiService,
  FicheEleve,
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

/**
 * Fiche d'un élève.
 *
 * Cet écran n'affichait qu'un formulaire à cinq blocs — identité, santé,
 * crèche, conformité, financier — sans responsables, sans classe, sans
 * compétences : la direction qui cliquait sur un enfant depuis la liste
 * tombait sur une page de saisie, alors que tout ce qui se consulte vivait
 * ailleurs (le dossier d'inscription, le bulletin, le radar de la classe).
 *
 * Il devient la page de référence de l'enfant, indépendante de son dossier :
 * sur 161 élèves, 160 sont entrés par un import et n'en ont aucun. Le
 * formulaire n'a pas disparu pour autant — il passe derrière « Modifier ».
 */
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
  private readonly route = inject(ActivatedRoute);
  private readonly elevesService = inject(ElevesService);
  private readonly elevesApi = inject(ElevesApiService);
  private readonly acquisApi = inject(AcquisApiService);
  private readonly dossiersApi = inject(DossiersApiService);
  private readonly sectionsApi = inject(SectionsApiService);
  private readonly completionService = inject(DossierCompletionService);
  private readonly auth = inject(AuthService);

  readonly libelleStatut = libelleStatut;
  readonly eleveId = this.route.snapshot.paramMap.get('id') ?? '';

  /*
   * État en signaux, et non en champs simples : l'application tourne sans
   * zone.js. Une affectation ordinaire faite depuis une réponse HTTP ne marque
   * aucune vue à rafraîchir — l'écran précédent s'en sortait à coups de
   * `detectChanges()` manuels, un par callback.
   */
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

  // ── Édition ─────────────────────────────────────────────────────────
  readonly edition = signal(false);
  readonly enregistrement = signal(false);
  readonly succes = signal(false);
  readonly erreur = signal<string | null>(null);
  /** Objet de travail du formulaire : les sous-fiches le mutent en place. */
  eleve: Eleve | null = null;
  private original: Eleve | null = null;
  completion = { inscription: 0, conformite: 0 };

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

    /*
     * Une seule salve, et chaque source tolère son propre échec : la
     * complétude et le dossier sont réservés à la direction, un enseignant
     * reçoit un 403 sur ces deux-là et doit malgré tout voir la fiche.
     */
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
        this.fiche.set(affichee);
        this.completude.set(completude);
        this.dossier.set(dossier);
        this.radar.set(EleveDetailComponent.radarDe(acquis));
        this.section.set(
          sections.find((s) => s._id === affichee.sectionId) ?? null,
        );

        // L'objet de travail du formulaire reste l'ancien modèle : les
        // sous-fiches n'ont pas été réécrites, et le faire ici mêlerait deux
        // chantiers.
        this.eleve = this.completerVides(fiche as unknown as Eleve);
        this.original = JSON.parse(JSON.stringify(this.eleve)) as Eleve;
        this.completion = this.completionService.calculateCompletion(this.eleve);
        this.chargement.set(false);
      },
      error: () => {
        this.chargement.set(false);
        this.introuvable.set(true);
      },
    });
  }

  /**
   * Radar des compétences de l'ENFANT, au format du radar de classe.
   *
   * Calculé ici plutôt que servi par l'API : les acquis d'un élève tiennent
   * dans une requête, et le serveur n'expose de synthèse par domaine qu'à
   * l'échelle d'une section. Le dessin, lui, reste celui de la classe — deux
   * radars aux géométries différentes ne se compareraient plus.
   */
  private static radarDe(
    acquis: Array<{ domaine: string | null; niveau: string; periode?: string }>,
  ): RadarSectionData | null {
    if (acquis.length === 0) return null;

    const parDomaine = new Map<
      string,
      { acquis: number; enCours: number; nonEvalue: number; total: number }
    >();

    for (const item of acquis) {
      // Une compétence sans domaine ne peut pas porter d'axe : la ranger
      // sous « Autres » vaut mieux que la perdre.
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
        // Un « en cours » vaut la moitié d'un acquis : sans cela, un enfant
        // qui progresse partout resterait à zéro jusqu'à la validation.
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

  // ── Lecture ─────────────────────────────────────────────────────────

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

  /** Vrai quand le volet santé porte au moins une information. */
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
    // Trois états : « sans réponse » n'est pas un refus.
    return 'Sans réponse';
  }

  libelleResponsable(type: string): string {
    return { pere: 'Père', mere: 'Mère', tuteur: 'Tuteur' }[type] ?? type;
  }

  // ── Édition ─────────────────────────────────────────────────────────

  basculerEdition(): void {
    const suivant = !this.edition();
    if (!suivant && this.original) {
      // Annuler restaure la copie prise au chargement.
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
        // La fiche affichée doit refléter ce qui vient d'être écrit.
        this.charger();
      },
      error: () => {
        this.enregistrement.set(false);
        this.erreur.set(
          'Les modifications n’ont pas pu être enregistrées. Réessayez.',
        );
      },
    });
  }
}
