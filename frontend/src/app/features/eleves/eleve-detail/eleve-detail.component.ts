import { Component, computed, inject, signal } from '@angular/core';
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
  private readonly router = inject(Router);
  private readonly elevesService = inject(ElevesService);
  private readonly elevesApi = inject(ElevesApiService);
  private readonly acquisApi = inject(AcquisApiService);
  private readonly dossiersApi = inject(DossiersApiService);
  private readonly sectionsApi = inject(SectionsApiService);
  private readonly completionService = inject(DossierCompletionService);
  private readonly auth = inject(AuthService);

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
}
