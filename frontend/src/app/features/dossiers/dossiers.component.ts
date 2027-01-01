import { ListSort, SortHeader } from '../../shared/sort/list-sort';
import { niveauDansCycles } from '../../core/services/sections-api.service';
import { NIVEAUX, niveauxCampagne } from '../../shared/utils/niveaux-inscription';
import { CommonModule } from '@angular/common';
import { messageErreurApi } from '../../core/http/message-erreur';
import { CdkDragDrop, DragDropModule } from '@angular/cdk/drag-drop';
import {
  ChangeDetectionStrategy,
  DestroyRef,
  Component,
  computed,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import {
  Campagne,
  DossierDetail,
  DossierSummary,
  DossiersApiService,
  LigneRelance,
  PiecesDossier,
  StatutDossier,
  TypeDemande,
} from '../../core/services/dossiers-api.service';
import { AuthService } from '../../core/auth/auth.service';
import {
  CampaignCommunication,
  InvitationsApiService,
} from '../../core/services/invitations-api.service';
import { synchroniserDialogueModal } from '../../core/model/dialogue-modal';
import { ToastService } from '../../core/services/toast.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { AnneeScolaireActiveService } from '../../core/services/annee-scolaire-active.service';
import {
  STATUTS,
  libelleStatut,
  nomEnfant,
  peutInscrire,
  tonStatut,
  transitionsPossibles,
} from '../../core/model/dossier-statuts';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

/**
 * Décisions qu'un glisser-déposer ne déclenche pas tout seul : il ouvre le
 * dossier pour que la direction écrive ce que la famille lira.
 *
 * Deux raisons de figurer ici, et il suffit d'une :
 *  - la famille reçoit la décision (`REFUSE`, `PIECES_MANQUANTES`) — refuser
 *    un enfant d'un geste de souris, sans un mot, n'est pas une décision ;
 *  - elle est sans retour (`REFUSE`, `ANNULE` sont terminaux dans la table
 *    serveur) — une carte lâchée trop tôt ne doit pas pouvoir clore un
 *    dossier que plus aucune transition ne rouvrira.
 */
const DECISIONS_MOTIVEES: StatutDossier[] = ['REFUSE', 'PIECES_MANQUANTES', 'ANNULE'];

@Component({
  selector: 'app-dossiers',
  standalone: true,
  imports: [ListSort, SortHeader, CommonModule, FormsModule, DragDropModule, ActionButtonDirective],
  templateUrl: './dossiers.component.html',
  styleUrl: './dossiers.component.scss',
  /*
   * `OnPush` — même raison que sur l'écran d'instruction (voir
   * `dossier-detail.component.ts`) : sans zone.js, l'horloge du bandeau
   * écrit un signal par seconde et fait re-vérifier tout l'arbre monté.
   * Ce tableau en est la plus grosse vue, et rien de ce qu'il affiche ne
   * vit hors d'un signal.
   */
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DossiersComponent {
  private readonly api = inject(DossiersApiService);
  private readonly destroyRef = inject(DestroyRef);
  private confirmationEmailVisible = false;
  private readonly toast = inject(ToastService);
  private readonly confirmSvc = inject(ConfirmService);
  private readonly anneeActive = inject(AnneeScolaireActiveService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute, { optional: true });
  readonly auth = inject(AuthService);

  readonly statuts = STATUTS;

  readonly chargement = signal(false);
  readonly suppressionEnCours = signal<Set<string>>(new Set());
  readonly dossiers = signal<DossierSummary[]>([]);
  readonly compteurs = signal<Partial<Record<StatutDossier, number>>>({});
  readonly filtreType = signal<TypeDemande | ''>('');
  readonly anneeActiveEcole = signal('');
  private listRequest = 0;
  private anneeDossiersChoisie = false;
  readonly filtreStatut = signal<StatutDossier | 'OUVERTS' | 'A_TRAITER' | ''>('');
  readonly anneeScol = signal('');
  readonly suppressionMotDePasseDossier = signal<DossierSummary | null>(null);
  readonly suppressionMotDePasse = signal('');

  readonly detail = signal<DossierDetail | null>(null);
  readonly detailOuvert = signal(false);
  readonly motif = signal('');

  /**
   * Classe d'affectation retenue au moment d'inscrire.
   *
   * Elle part de la CLASSE DEMANDÉE par la famille, qui la saisit elle-même
   * en tête de son dossier. La direction ne la rectifie que si elle en décide
   * autrement — redoublement, dérogation, classe complète — et l'écart est
   * alors tracé dans l'historique du dossier.
   */
  readonly niveauInscription = signal('');
  readonly niveaux = NIVEAUX;
  readonly niveauxDisponibles = computed(() => {
    const cycles = this.auth.currentUser()?.ecoleCycles;
    return NIVEAUX.filter(({code}) => niveauDansCycles(code, cycles));
  });

  /** Toutes les campagnes de l'école, telles qu'elles sont en base. */
  readonly campagnes = signal<Campagne[]>([]);
  readonly campagnesChargees = signal(false);
  readonly campagnesErreur = signal(false);
  readonly campagneOuverte = signal(false);

  /** Affiche le formulaire avancé de configuration de la campagne. */
  readonly configurationCampagneVisible = signal(false);
  readonly diffusionType = signal<'TOUTES' | TypeDemande>('TOUTES');
  readonly communication = signal<CampaignCommunication | null>(null);
  readonly emailEnvoye = signal<boolean | null>(null);
  private communicationRequest = 0;
  private emailRequest = 0;
  readonly campagneNiveaux = signal<string[]>([]);
  changerNiveauCampagne(code: string, actif: boolean): void {
    this.campagneNiveaux.update(liste => {
      if (!actif) return liste.filter(n => n !== code);
      const autres = code === 'CP' ? ['CP1', 'CP2'] : ['CP1', 'CP2'].includes(code) ? ['CP'] : [];
      return [...new Set([...liste.filter(n => !autres.includes(n)), code])];
    });
  }
  readonly campagneDatesOuverture = signal('');
  readonly campagneDatesFermeture = signal('');
  readonly campagneMode = computed(() =>
    this.campagneTypes().length === 2 ? 'TOUTES' : (this.campagneTypes()[0] ?? 'INSCRIPTION'),
  );
  changerModeCampagne(mode: string): void {
    this.campagneTypes.set(
      mode === 'TOUTES' ? ['INSCRIPTION', 'REINSCRIPTION'] : [mode as TypeDemande],
    );
  }
  readonly campagneTypes = signal<TypeDemande[]>(['INSCRIPTION', 'REINSCRIPTION']);

  /**
   * Barème des frais, en francs CFA. Vide = aucun montant annoncé.
   *
   * Deux lignes parce qu'une première inscription comporte des droits
   * d'entrée que la réinscription n'a pas.
   */
  readonly fraisInscription = signal<number | null>(null);
  readonly fraisReinscription = signal<number | null>(null);

  readonly enregistrementCampagne = signal(false);
  readonly anneeCampagne = signal('');

  /** Années proposables : l'année en cours et les deux suivantes. */
  readonly anneesCampagne = computed(() => {
    const active = this.anneeActiveEcole() || this.anneeScol();
    const debut = Number.parseInt(active.slice(0, 4), 10);
    if (Number.isNaN(debut)) return [];
    return [
      ...new Set([
        ...this.campagnes().map((c) => c.anneeScol),
        ...[0, 1, 2].map((n) => `${debut + n}-${debut + n + 1}`),
      ]),
    ].sort();
  });

  /** Même priorité que le portail et les invitations pour les anciennes campagnes multiples. */
  readonly campagneSelectionnee = computed(
    () =>
      this.campagnes()
        .filter((c) => c.ouverte)
        .sort(
          (a, b) =>
            (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '') ||
            b.anneeScol.localeCompare(a.anneeScol),
        )
        .at(0) ?? null,
  );

  readonly autresOuvertes = computed(() =>
    this.campagnes()
      .filter((c) => c.ouverte && c.anneeScol !== this.anneeCampagne())
      .map((c) => c.anneeScol),
  );

  readonly campagneActive = computed(() => {
    const candidate = this.campagneSelectionnee();
    if (!candidate) return null;
    const now = Date.now();
    if (
      (candidate.dateOuverture && new Date(candidate.dateOuverture).getTime() > now) ||
      (candidate.dateFermeture && new Date(candidate.dateFermeture).getTime() < now)
    )
      return null;
    return candidate;
  });

  /** Les types cochés dans le formulaire, avant enregistrement. */
  readonly libellesTypesChoisis = computed(() => {
    const types = this.campagneTypes();
    if (types.length === 0) return 'aucune';
    return types
      .map((t) => (t === 'INSCRIPTION' ? '1re inscription' : 'réinscription'))
      .join(' et ');
  });

  readonly libellesTypesOuverts = computed(() => {
    const stored = this.campagneActive()?.typesDemandeOuverts;
    const types: TypeDemande[] = stored?.length ? stored : ['INSCRIPTION', 'REINSCRIPTION'];
    return types
      .map((t) => (t === 'INSCRIPTION' ? '1re inscription' : 'réinscription'))
      .join(' et ');
  });

  /** La campagne correspondant à l'année sélectionnée, si elle existe. */
  readonly campagne = computed(
    () => this.campagnes().find((c) => c.anneeScol === this.anneeCampagne()) ?? null,
  );

  /**
   * Ce que voit réellement une famille sur le portail public. C'est la seule
   * information qui compte : tout le reste est de la configuration.
   */
  readonly campagneAccessible = computed(
    () => this.campagneActive()?.anneeScol === this.anneeCampagne(),
  );
  readonly portailOuvert = computed(
    () =>
      this.campagneAccessible() &&
      (!this.campagne()?.typesDemandeOuverts?.length ||
        this.campagne()!.typesDemandeOuverts.includes('INSCRIPTION')),
  );

  // ── Pièces justificatives ────────────────────────────────────────────

  readonly pieces = signal<PiecesDossier | null>(null);
  readonly pieceEnCours = signal<string | null>(null);
  /** Motif de refus saisi, par pièce : deux refus simultanés ne se mélangent pas. */
  readonly motifsRefus = signal<Record<string, string>>({});
  private resolutionMotDePasseSuppression: ((password: string | null) => void) | null = null;

  readonly relances = signal<LigneRelance[]>([]);
  readonly relancesOuvertes = signal(false);
  readonly relancesChargement = signal(false);
  readonly relancesSelection = signal<Set<string>>(new Set());

  /**
   * Ce qui appelle une action de la direction, par opposition aux dossiers
   * déjà tranchés. C'est le premier chiffre qu'elle regarde le matin.
   */
  private readonly statutsATraiter: StatutDossier[] = [
    'SOUMIS', 'EN_INSTRUCTION', 'PIECES_MANQUANTES',
  ];
  readonly aTraiter = computed(() =>
    this.statutsATraiter.reduce((total, statut) => total + (this.compteurs()[statut] ?? 0), 0),
  );
  readonly attentePlace = computed(() => this.compteurs().LISTE_ATTENTE ?? 0);
  readonly suivi = computed(() => [
    { code: 'OUVERTS', libelle: 'Ouverts', nombre: this.aTraiter() + this.attentePlace() },
    { code: 'A_TRAITER', libelle: 'À traiter', nombre: this.aTraiter() },
    { code: 'LISTE_ATTENTE', libelle: 'En attente de place', nombre: this.attentePlace() },
  ] as const);

  readonly dossiersAffiches = computed(() => {
    const filtre = this.filtreStatut();
    const tous = this.dossiers();
    if (filtre === 'OUVERTS' || filtre === 'A_TRAITER') {
      return tous.filter((d) =>
        this.statutsATraiter.includes(d.statut) ||
        (filtre === 'OUVERTS' && d.statut === 'LISTE_ATTENTE'),
      );
    }
    return filtre ? tous.filter((d) => d.statut === filtre) : tous;
  });

  // ── Vue tableau ──────────────────────────────────────────────────────

  /**
   * Liste ou tableau. La liste reste le mode par défaut : elle supporte le
   * filtre, le tri visuel et se lit sur un téléphone, là où le tableau
   * demande de la largeur.
   */
  readonly vue = signal<'liste' | 'tableau'>('liste');

  /**
   * Une colonne = un statut, jamais un regroupement.
   *
   * Déposer une carte VAUT transition : si une colonne couvrait deux états,
   * le geste n'aurait pas de traduction unique côté serveur. Les colonnes
   * suivent donc `STATUTS`, dans l'ordre de la vie du dossier, et se
   * recalculent depuis `dossiers()` — c'est ce qui fait qu'un refus serveur
   * remet spontanément la carte à sa place.
   */
  readonly colonnes = computed(() =>
    STATUTS.map((statut) => ({
      ...statut,
      dossiers: this.dossiers().filter((d) => d.statut === statut.code),
    })),
  );

  /** Carte actuellement soulevée — sert à éteindre les colonnes interdites. */
  readonly carteSaisie = signal<DossierSummary | null>(null);

  /**
   * `INSCRIT` n'est pas une case où l'on pose une carte : le serveur refuse
   * ce passage par la voie des statuts (il crée la fiche élève et l'affecte à
   * une classe). Le rendre non déposable évite de proposer un geste dont on
   * sait qu'il finira en erreur.
   */
  peutRecevoir(statut: StatutDossier): boolean {
    return statut !== 'INSCRIT';
  }

  /**
   * Prédicats de dépôt, un par colonne, mémorisés.
   *
   * `cdkDropListEnterPredicate` est une entrée de composant : en fabriquer
   * une fonction neuve à chaque cycle de détection la ferait changer
   * d'identité en continu pendant le glissement, pour un prédicat qui ne
   * varie jamais. Chacun lit le signal à l'appel, donc la mémorisation ne
   * fige rien.
   */
  private readonly predicats = new Map<StatutDossier, () => boolean>();

  depotAutorise(statut: StatutDossier): () => boolean {
    let predicat = this.predicats.get(statut);
    if (!predicat) {
      predicat = () => {
        const carte = this.carteSaisie();
        if (!carte) return this.peutRecevoir(statut);
        return (
          this.peutRecevoir(statut) && this.transitionsPossibles(carte.statut).includes(statut)
        );
      };
      this.predicats.set(statut, predicat);
    }
    return predicat;
  }

  async deposer(evenement: CdkDragDrop<StatutDossier>): Promise<void> {
    this.carteSaisie.set(null);
    const cible = evenement.container.data;
    const dossier = evenement.item.data as DossierSummary;
    if (!dossier || dossier.statut === cible) return;

    if (!this.transitionsPossibles(dossier.statut).includes(cible)) {
      this.toast.info(
        `Un dossier « ${this.libelleStatut(dossier.statut)} » ne peut pas passer à « ${this.libelleStatut(cible)} ».`,
      );
      return;
    }

    // Refus et pièces manquantes partent chez la famille : on ouvre le
    // dossier pour que la direction motive, au lieu d'envoyer un couperet
    // muet. La carte ne bouge pas tant que la décision n'est pas signée.
    if (DECISIONS_MOTIVEES.includes(cible)) {
      // La décision se motive sur la page du dossier : on y emmène la
      // direction avec la cible qu'elle visait, plutôt que de lui demander
      // de la retrouver.
      void this.router.navigate(['/inscriptions', dossier._id], {
        queryParams: { cible },
      });
      return;
    }

    await this.changerStatut(dossier, cible);
  }

  /**
   * Transition suggérée par un glisser-déposer, en attente de son motif.
   * Le panneau la met en avant pour que la direction n'ait pas à retrouver
   * le bouton qu'elle visait.
   */
  readonly cibleProposee = signal<StatutDossier | null>(null);

  constructor() {
    this.anneeActive
      .resolve()
      .pipe(takeUntilDestroyed())
      .subscribe((annee) => {
        this.anneeActiveEcole.set(annee ?? '');
        const params = this.route?.snapshot?.queryParamMap;
        const cible = params?.get('anneeScol');
        if (params?.get('suivi') === 'ouverts' && cible && /^\d{4}-\d{4}$/.test(cible)) {
          this.anneeDossiersChoisie = true;
          this.filtreStatut.set('OUVERTS');
          this.anneeScol.set(cible);
        } else {
          this.anneeScol.set(annee ?? '');
        }
        this.anneeCampagne.set(this.anneeScol());
        this.chargement.set(true);
        this.chargerCampagnes();
      });

    this.route?.queryParamMap?.pipe(takeUntilDestroyed()).subscribe((params) => {
      if (params.get('action') === 'inviter') {
        setTimeout(() => this.ouvrirModalInvitation(), 150);
      }
    });
  }

  /** Reflète l'état réel du portail, au lieu de le supposer fermé. */
  chargerCampagnes(): void {
    this.api.campagnes().subscribe({
      next: (campagnes) => {
        this.campagnesErreur.set(false);
        this.campagnes.set(campagnes);
        this.anneeCampagne.set(this.campagneSelectionnee()?.anneeScol ?? this.anneeActiveEcole());
        this.campagnesChargees.set(true);
        this.refleterCampagne();
        this.appliquerAnneeDossiersAutomatique();
        this.charger();
      },
      error: () => {
        this.campagnesErreur.set(true);
        this.campagnesChargees.set(true);
        this.charger();
      },
    });
  }

  /** Le filtre suit le portail public, jusqu'à un choix explicite de la direction. */
  private appliquerAnneeDossiersAutomatique(): void {
    if (!this.anneeDossiersChoisie) {
      this.anneeScol.set(this.campagneActive()?.anneeScol ?? this.anneeActiveEcole());
    }
  }

  changerAnneeDossiers(annee: string): void {
    this.anneeDossiersChoisie = true;
    this.anneeScol.set(annee);
    this.charger();
  }

  afficherCampagneActive(): void {
    this.anneeDossiersChoisie = false;
    this.appliquerAnneeDossiersAutomatique();
    this.charger();
  }

  readonly anneesDossiers = computed(() =>
    [
      ...new Set([
        ...this.anneesCampagne(),
        ...this.dossiers().map((d) => d.anneeScol),
        ...(this.anneeScol() ? [this.anneeScol()] : []),
      ]),
    ].sort(),
  );

  /** Recopie la campagne sélectionnée dans les contrôles du formulaire. */
  private refleterCampagne(): void {
    const c = this.campagne();
    this.campagneOuverte.set(c?.ouverte ?? false);
    const selection = niveauxCampagne(c?.niveauxOuverts ?? [], this.auth.currentUser()?.cpEnDeuxAns, !c);
    this.campagneNiveaux.set(selection.filter(code => this.niveauxDisponibles().some(n => n.code === code)));
    this.campagneTypes.set(
      c
        ? c.typesDemandeOuverts?.length
          ? c.typesDemandeOuverts
          : ['INSCRIPTION', 'REINSCRIPTION']
        : ['INSCRIPTION'],
    );
    this.campagneDatesOuverture.set(c?.dateOuverture?.slice(0, 16) ?? '');
    this.campagneDatesFermeture.set(c?.dateFermeture?.slice(0, 16) ?? '');
    this.fraisInscription.set(c?.fraisInscription?.INSCRIPTION ?? null);
    this.fraisReinscription.set(c?.fraisInscription?.REINSCRIPTION ?? null);
  }

  changerAnneeCampagne(annee: string): void {
    this.anneeCampagne.set(annee);
    this.refleterCampagne();
  }

  charger(): void {
    this.chargement.set(true);
    this.dossiers.set([]);
    this.compteurs.set({});
    const request = ++this.listRequest;
    this.api
      .lister({
        anneeScol: this.anneeScol() || undefined,
        ...(this.filtreType() ? { typeDemande: this.filtreType() as TypeDemande } : {}),
      })
      .subscribe({
        next: (liste) => {
          if (request !== this.listRequest) return;
          this.dossiers.set(liste.items);
          this.compteurs.set(liste.compteurs);
          this.chargement.set(false);
        },
        error: (e: { error?: { message?: string } }) => {
          if (request !== this.listRequest) return;
          this.toast.error(messageErreurApi(e, 'Impossible de charger les dossiers.'));
          this.chargement.set(false);
        },
      });
  }

  /**
   * L'instruction se fait sur une PAGE, plus dans une modale.
   *
   * Un écran de travail où l'on saisit un entretien et suit une progression
   * doit pouvoir s'ouvrir dans un onglet, se partager par lien et survivre à
   * un rechargement — trois choses qu'une modale ne sait pas faire.
   */
  libelleStatut = libelleStatut;
  tonStatut = tonStatut;
  transitionsPossibles = transitionsPossibles;
  peutInscrire = peutInscrire;
  nomEnfant = nomEnfant;

  /**
   * Transition sans motif, déclenchée par un glisser-déposer.
   *
   * Les décisions qui se motivent ne passent pas par ici : elles ouvrent la
   * page du dossier, où la direction écrit ce que la famille lira.
   */
  /**
   * Ce que la famille verra partir, selon la décision.
   *
   * Une confirmation qui se contente de redemander « êtes-vous sûr ? » ne
   * retient personne. Ce qui arrête la main, c'est de lire qu'un courriel
   * part, ou qu'une place est retenue.
   */
  private consequencesStatut(statut: StatutDossier): string[] {
    switch (statut) {
      case 'ACCEPTE_SOUS_RESERVE_PAIEMENT':
        return [
          'Un courriel d’admission part à la famille.',
          'La place est retenue sous réserve du versement.',
        ];
      case 'PIECES_MANQUANTES':
        return ['La famille reçoit la liste des pièces qui manquent.'];
      case 'REFUSE':
        return ['Un courriel de refus part à la famille.'];
      case 'LISTE_ATTENTE':
        return ['Le dossier quitte l’instruction pour la liste d’attente.'];
      default:
        return [];
    }
  }

  async changerStatut(dossier: DossierSummary, statut: StatutDossier): Promise<void> {
    const ok = await this.confirmSvc.confirm({
      title: `Passer le dossier à « ${this.libelleStatut(statut)} » ?`,
      message: `Dossier ${dossier.numeroDossier} — ${dossier.enfant.prenom} ${dossier.enfant.nom}.`,
      details: this.consequencesStatut(statut),
      confirmLabel: 'Enregistrer la décision',
      type: statut === 'REFUSE' ? 'danger' : 'primary',
    });
    if (!ok) return;

    this.api.changerStatut(dossier._id, statut).subscribe({
      next: (res) => {
        this.toast.success(res.message);
        this.charger();
      },
      error: (e: { error?: { message?: string } }) => {
        this.toast.error(messageErreurApi(e, 'Cette décision n’a pas pu être enregistrée.'));
      },
    });
  }

  /**
   * L'admin peut supprimer un dossier quel que soit son statut, mais le
   * serveur exige la ressaisie du mot de passe et refuse les traces de paiement.
   */
  peutSupprimerDossier(dossier: DossierSummary): boolean {
    return !!dossier._id;
  }

  async supprimerDossier(dossier: DossierSummary): Promise<void> {
    const nom = this.nomEnfant(dossier.enfant);
    const confirme = await this.confirmSvc.confirm({
      title: 'Supprimer définitivement ce dossier ?',
      message: `Le dossier ${dossier.numeroDossier} de ${nom} sera supprimé de façon irréversible.`,
      details: [
        'Le dossier disparaîtra de la liste des inscriptions.',
        'Les pièces justificatives propres à ce dossier seront supprimées.',
        'Les fichiers MinIO non réutilisés ailleurs seront effacés.',
        'Cette action ne peut pas être annulée.',
      ],
      confirmLabel: 'Supprimer définitivement',
      cancelLabel: 'Conserver le dossier',
      type: 'danger',
    });

    if (!confirme) return;

    const password = await this.demanderMotDePasseSuppression(dossier);
    if (!password) return;

    this.suppressionEnCours.update((actuels) => {
      const suivants = new Set(actuels);
      suivants.add(dossier._id);
      return suivants;
    });

    this.api.supprimer(dossier._id, password).subscribe({
      next: (resultat) => {
        this.suppressionEnCours.update((actuels) => {
          const suivants = new Set(actuels);
          suivants.delete(dossier._id);
          return suivants;
        });
        this.toast.success(`${resultat.numeroDossier} a été supprimé définitivement.`);
        this.charger();
      },
      error: (erreur) => {
        this.suppressionEnCours.update((actuels) => {
          const suivants = new Set(actuels);
          suivants.delete(dossier._id);
          return suivants;
        });
        this.toast.error(
          messageErreurApi(erreur, 'Impossible de supprimer définitivement ce dossier.'),
        );
      },
    });
  }

  private demanderMotDePasseSuppression(dossier: DossierSummary): Promise<string | null> {
    if (this.resolutionMotDePasseSuppression) {
      this.resolutionMotDePasseSuppression(null);
    }
    this.suppressionMotDePasse.set('');
    this.suppressionMotDePasseDossier.set(dossier);
    return new Promise((resolve) => {
      this.resolutionMotDePasseSuppression = resolve;
    });
  }

  confirmerMotDePasseSuppression(): void {
    const password = this.suppressionMotDePasse();
    if (!password) return;
    this.resolutionMotDePasseSuppression?.(password);
    this.resolutionMotDePasseSuppression = null;
    this.suppressionMotDePasse.set('');
    this.suppressionMotDePasseDossier.set(null);
  }

  annulerMotDePasseSuppression(): void {
    this.resolutionMotDePasseSuppression?.(null);
    this.resolutionMotDePasseSuppression = null;
    this.suppressionMotDePasse.set('');
    this.suppressionMotDePasseDossier.set(null);
  }

  ouvrirDossier(dossier: DossierSummary): void {
    void this.router.navigate(['/inscriptions', dossier._id]);
  }

  // ── Campagne ─────────────────────────────────────────────────────────

  /**
   * Adresse du portail famille de l'école.
   *
   * Construite sur l'origine du lien d'invitation, que le serveur fabrique à
   * partir d'`APP_URL` : en production elle vaut « https://ladoniso.vercel.app »,
   * en développement l'hôte local. La coder en dur aurait donné l'adresse de
   * LadoniSô à toutes les écoles, et un lien mort en développement.
   *
   * Distincte du lien d'invitation : celle-ci sert au parent qui a DÉJÀ un
   * compte, celui-là au parent qui doit encore en créer un.
   */
  readonly lienPortailFamille = computed(() => {
    return this.communication()?.familyUrl ?? null;
  });

  readonly relanceEnCours = signal(false);

  /**
   * Relance les familles dont le dossier est accepté sans versement.
   *
   * Le compte rendu dit ce qui est réellement PARTI, pas ce qui a été tenté :
   * une famille sans adresse au dossier ne reçoit rien, et la direction doit
   * le savoir pour décrocher son téléphone.
   */
  async relancerPaiements(): Promise<void> {
    if (!this.anneeScol()) {
      this.toast.error('Sélectionnez une année avant de relancer les frais impayés.');
      return;
    }
    const ok = await this.confirmSvc.confirm({
      title: 'Relancer les familles qui n’ont pas versé ?',
      message: `Année ${this.anneeScol()} · ${this.filtreType() || 'inscriptions et réinscriptions'} : dossiers acceptés dont le versement manque.`,
      details: [
        'Un courriel part à chaque famille concernée.',
        'Les familles sans adresse au dossier ne recevront rien : le compte rendu les signale.',
      ],
      confirmLabel: 'Envoyer les relances',
    });
    if (!ok) return;

    this.relanceEnCours.set(true);
    this.api
      .relancerPaiements({
        anneeScol: this.anneeScol(),
        ...(this.filtreType() ? { typeDemande: this.filtreType() as TypeDemande } : {}),
      })
      .subscribe({
        next: ({ dossiers, famillesRelancees }) => {
          this.relanceEnCours.set(false);
          if (dossiers === 0) {
            this.toast.success('Aucun dossier accepté n’attend de versement.');
            return;
          }
          this.toast.success(
            `${famillesRelancees} famille${famillesRelancees > 1 ? 's' : ''} relancée${famillesRelancees > 1 ? 's' : ''} ` +
              `sur ${dossiers} dossier${dossiers > 1 ? 's' : ''} en attente.`,
          );
        },
        error: (e: { error?: { message?: string } }) => {
          this.relanceEnCours.set(false);
          this.toast.error(messageErreurApi(e, 'Les relances n’ont pas pu être envoyées.'));
        },
      });
  }

  async enregistrerCampagne(): Promise<void> {
    if (this.enregistrementCampagne() || !this.campagnesChargees() || this.campagnesErreur())
      return;
    const anneeScol = this.anneeCampagne();
    if (!anneeScol) {
      this.toast.error('Aucune année scolaire active pour cet établissement.');
      return;
    }

    const niveauxOuverts = this.campagneNiveaux();
    const ouverte = this.campagneOuverte();
    if (ouverte && !niveauxOuverts.length) {
      this.toast.error('Choisissez au moins un niveau.');
      return;
    }
    if (!this.campagneTypes().length) {
      this.toast.error('Choisissez au moins un type de demande.');
      return;
    }
    if (
      this.campagneDatesOuverture() &&
      this.campagneDatesFermeture() &&
      this.campagneDatesFermeture() < this.campagneDatesOuverture()
    ) {
      this.toast.error('La fermeture doit suivre l’ouverture.');
      return;
    }
    const autres = this.autresOuvertes().join(', ');
    const ok = await this.confirmSvc.confirm({
      title: ouverte
        ? `Activer la campagne ${anneeScol} ?`
        : `Mettre ${anneeScol} en préparation ?`,
      message: ouverte
        ? autres
          ? `Les dépôts pour ${autres} seront fermés immédiatement. Les familles pourront déposer pour ${anneeScol} selon les dates définies.`
          : 'Les familles pourront déposer selon les dates définies.'
        : `Aucun nouveau dépôt ne sera accepté pour ${anneeScol}.`,
      details: [
        `Demandes sélectionnées pour ${anneeScol} — ${this.libellesTypesChoisis()}.`,
        'Les dossiers existants et l’année scolaire active restent inchangés.',
      ],
      confirmLabel: 'Enregistrer la campagne',
      type: ouverte ? 'primary' : 'danger',
    });
    if (!ok || this.enregistrementCampagne() || this.anneeCampagne() !== anneeScol) return;
    this.enregistrementCampagne.set(true);
    this.api
      .definirCampagne({
        anneeScol,
        ouverte,
        typesDemandeOuverts: this.campagneTypes(),
        ...(niveauxOuverts.length ? { niveauxOuverts } : {}),
        dateOuverture: this.campagneDatesOuverture()
          ? this.campagneDatesOuverture() + ':00.000Z'
          : null,
        dateFermeture: this.campagneDatesFermeture()
          ? this.campagneDatesFermeture() + ':00.000Z'
          : null,
        /*
         * Un champ vidé doit EFFACER le barème, pas le laisser en place :
         * une école qui retire son tarif ne veut pas continuer à l'annoncer.
         * D'où l'envoi d'un objet complet plutôt que des seules clés remplies.
         */
        fraisInscription: {
          INSCRIPTION: this.fraisInscription() ?? undefined,
          REINSCRIPTION: this.fraisReinscription() ?? undefined,
        },
      })
      .subscribe({
        next: (c) => {
          this.enregistrementCampagne.set(false);
          this.campagnes.update((liste) => [
            c,
            ...liste
              .filter((autre) => autre.anneeScol !== c.anneeScol)
              .map((autre) => (c.ouverte && autre.ouverte ? { ...autre, ouverte: false } : autre)),
          ]);
          this.refleterCampagne();
          if (c.ouverte) this.anneeDossiersChoisie = false;
          this.appliquerAnneeDossiersAutomatique();
          this.charger();
          this.communicationRequest++;
          this.diffusionType.set('TOUTES');
          this.communication.set(null);
          if (this.invitationOuverte()) this.chargerCodeGroupeWhatsapp();
          this.toast.success(
            c.ouverte
              ? this.campagneAccessible()
                ? `Campagne ouverte pour ${anneeScol}.`
                : `Campagne ${anneeScol} enregistrée. Les dates ne permettent pas de dépôt actuellement.`
              : `Campagne ${anneeScol} en préparation.`,
          );
        },
        error: (e: { error?: { message?: string } }) => {
          this.enregistrementCampagne.set(false);
          this.toast.error(messageErreurApi(e, 'La campagne n’a pas pu être enregistrée.'));
        },
      });
  }

  basculerType(type: TypeDemande): void {
    const actuels = this.campagneTypes();
    const suivants = actuels.includes(type)
      ? actuels.filter((t) => t !== type)
      : [...actuels, type];
    // Fermer les deux types reviendrait à fermer la campagne sans le dire :
    // on garde au moins un type ouvert.
    if (suivants.length === 0) {
      this.toast.info('Au moins un type de demande doit rester ouvert.');
      return;
    }
    this.campagneTypes.set(suivants);
  }

  typeOuvert(type: TypeDemande): boolean {
    return this.campagneTypes().includes(type);
  }

  // ── Pièces justificatives ────────────────────────────────────────────

  /**
   * Référence au <dialog> natif — voir `synchroniserDialogueModal` pour la
   * raison : c'est la seule façon de sortir du cadre de route, qui isole et
   * rogne tout ce que la page positionne.
   */
  private readonly dialogueRelances = viewChild<ElementRef<HTMLDialogElement>>('dialogueRelances');

  ouvrirRelances(): void {
    this.relancesOuvertes.set(true);
    synchroniserDialogueModal(this.dialogueRelances()?.nativeElement, true);
    this.relancesChargement.set(true);
    this.relancesSelection.set(new Set());
    this.api.relances(this.anneeScol() || undefined).subscribe({
      next: (res) => {
        this.relances.set(res.items);
        this.relancesChargement.set(false);
      },
      error: (e: { error?: { message?: string } }) => {
        this.toast.error(messageErreurApi(e, 'La liste de relance n’a pas pu être chargée.'));
        this.relancesChargement.set(false);
      },
    });
  }

  fermerRelances(): void {
    synchroniserDialogueModal(this.dialogueRelances()?.nativeElement, false);
    // `close()` émet l'évènement (close) qui repose déjà le signal ; on le
    // repose ici pour le repli jsdom, où l'évènement n'existe pas.
    this.relancesOuvertes.set(false);
  }

  /**
   * Un clic sur le <dialog> lui-même, et non sur le panneau qu'il contient,
   * est un clic sur le fond : c'est la zone que le navigateur peint en
   * ::backdrop, et le geste attendu est la fermeture.
   */
  fermerSiFondClique(evenement: MouseEvent): void {
    if (evenement.target === this.dialogueRelances()?.nativeElement) {
      this.fermerRelances();
    }
  }

  relanceSelectionnee(dossierId: string): boolean {
    return this.relancesSelection().has(dossierId);
  }

  basculerRelance(dossierId: string): void {
    const suivante = new Set(this.relancesSelection());
    if (suivante.has(dossierId)) suivante.delete(dossierId);
    else suivante.add(dossierId);
    this.relancesSelection.set(suivante);
  }

  toutSelectionner(): void {
    const tous = this.relances().map((r) => r.dossierId);
    const tousDeja = tous.every((id) => this.relancesSelection().has(id));
    this.relancesSelection.set(tousDeja ? new Set() : new Set(tous));
  }

  async envoyerRelances(): Promise<void> {
    const ids = [...this.relancesSelection()];
    if (ids.length === 0) {
      this.toast.info('Sélectionnez au moins un dossier à relancer.');
      return;
    }

    const ok = await this.confirmSvc.confirm({
      title: `Marquer ${ids.length} dossier${ids.length > 1 ? 's' : ''} comme relancé${ids.length > 1 ? 's' : ''} ?`,
      message: 'La date de relance sera inscrite sur chaque dossier retenu.',
      details: ['L’envoi lui-même reste à faire : le logiciel ne l’automatise pas.'],
      confirmLabel: 'Marquer comme relancés',
    });
    if (!ok) return;

    this.api.marquerRelance(ids).subscribe({
      next: (res) => {
        // Le message dit explicitement que l'envoi automatique n'est pas
        // branché : la directrice ne doit pas croire que les SMS sont partis.
        this.toast.success(res.message);
        this.ouvrirRelances();
      },
      error: (e: { error?: { message?: string } }) => {
        this.toast.error(messageErreurApi(e, 'La relance n’a pas pu être enregistrée.'));
      },
    });
  }

  // ── Invitations Parents & Groupe WhatsApp ───────────────────────────

  private readonly invitationsApi = inject(InvitationsApiService);

  readonly dialogueInvitation = viewChild<ElementRef<HTMLDialogElement>>('dialogueInvitation');
  readonly invitationOuverte = signal(false);
  readonly invitationEmail = signal('');
  readonly invitationPrenom = signal('');
  readonly invitationNom = signal('');
  readonly invitationChargement = signal(false);
  readonly invitationErreur = signal<string | null>(null);
  readonly invitationGeneree = signal<{ url: string } | null>(null);
  readonly invitationCopiee = signal(false);

  readonly chargementCodeGroupe = signal(false);
  /**
   * Pourquoi le code de groupe manque.
   *
   * Le serveur refuse de produire un lien qui pointerait sur « localhost »
   * et le dit ; l'écran avalait ce refus et n'affichait plus rien. La
   * direction croyait alors à un écran vide, pas à une variable absente.
   */
  readonly erreurCodeGroupe = signal<string | null>(null);
  readonly messageWhatsappCopie = signal(false);

  ouvrirModalInvitation(): void {
    this.emailRequest++;
    this.invitationChargement.set(false);
    this.diffusionType.set('TOUTES');
    this.communication.set(null);
    this.emailEnvoye.set(null);
    this.invitationOuverte.set(true);
    this.invitationEmail.set('');
    this.invitationPrenom.set('');
    this.invitationNom.set('');
    this.invitationErreur.set(null);
    this.invitationGeneree.set(null);
    this.invitationCopiee.set(false);
    this.messageWhatsappCopie.set(false);
    synchroniserDialogueModal(this.dialogueInvitation()?.nativeElement, true);
    this.chargerCodeGroupeWhatsapp();
  }

  readonly messageWhatsappPersonnalise = signal('');

  chargerCodeGroupeWhatsapp(): void {
    const schoolId = this.auth.currentUser()?.ecoleId;
    if (!schoolId) return;

    this.chargementCodeGroupe.set(true);
    this.erreurCodeGroupe.set(null);
    const request = ++this.communicationRequest;
    const type = this.diffusionType();
    this.communication.set(null);
    this.messageWhatsappPersonnalise.set('');
    this.invitationsApi
      .campaignCommunication(schoolId, type === 'TOUTES' ? undefined : type)
      .subscribe({
        next: (res) => {
          if (request !== this.communicationRequest) return;
          this.chargementCodeGroupe.set(false);
          this.communication.set(res);
          this.messageWhatsappPersonnalise.set(res.whatsappMessage);
        },
        error: (e) => {
          if (request !== this.communicationRequest) return;
          this.chargementCodeGroupe.set(false);
          this.erreurCodeGroupe.set(
            messageErreurApi(e, 'La diffusion est indisponible. Vérifiez la campagne enregistrée.'),
          );
        },
      });
  }

  changerCibleDiffusion(type: 'TOUTES' | TypeDemande): void {
    this.diffusionType.set(type);
    this.messageWhatsappCopie.set(false);
    this.invitationGeneree.set(null);
    this.emailEnvoye.set(null);
    this.chargerCodeGroupeWhatsapp();
  }

  reinitialiserMessageWhatsapp(): void {
    const message = this.communication()?.whatsappMessage;
    if (message) this.messageWhatsappPersonnalise.set(message);
  }

  copierMessageWhatsapp(): void {
    const message =
      this.messageWhatsappPersonnalise().trim() || this.communication()?.whatsappMessage;
    if (!message || !this.communication()) return;
    navigator.clipboard.writeText(message).then(
      () => {
        this.messageWhatsappCopie.set(true);
        this.toast.success('Message copié. Collez-le dans votre conversation WhatsApp.');
      },
      () => this.toast.error('Copie impossible. Sélectionnez le texte du message.'),
    );
  }

  ouvrirPartageWhatsapp(): void {
    const messageAEnvoyer =
      this.messageWhatsappPersonnalise().trim() || this.communication()?.whatsappMessage;
    if (!messageAEnvoyer || !this.communication()) return;

    const url = `https://api.whatsapp.com/send?text=${encodeURIComponent(messageAEnvoyer)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  invitationFermee(): void {
    // Une confirmation globale doit passer devant le dialogue natif : sa fermeture
    // temporaire ne ferme pas le parcours, et un ancien événement close est ignoré.
    if (this.confirmationEmailVisible || this.dialogueInvitation()?.nativeElement.open) return;
    this.invitationOuverte.set(false);
    this.communicationRequest++;
    this.emailRequest++;
  }

  fermerModalInvitation(): void {
    synchroniserDialogueModal(this.dialogueInvitation()?.nativeElement, false);
    this.invitationOuverte.set(false);
    this.communicationRequest++;
    this.communication.set(null);
  }

  fermerInvitationParFond(evenement: MouseEvent): void {
    if (evenement.target === this.dialogueInvitation()?.nativeElement) {
      this.fermerModalInvitation();
    }
  }

  private montrerResultatEmail(): void {
    const dialog = this.dialogueInvitation()?.nativeElement;
    if (!dialog?.open) return;
    requestAnimationFrame(() => {
      if (!this.destroyRef.destroyed && dialog.open)
        dialog
          .querySelector('.dos-email-section')
          ?.scrollIntoView({ block: 'start', behavior: 'auto' });
    });
  }

  async genererInvitation(): Promise<void> {
    const email = this.invitationEmail().trim();
    if (!email) {
      this.invitationErreur.set('Merci de renseigner l’adresse e-mail du parent.');
      return;
    }
    const schoolId = this.auth.currentUser()?.ecoleId;
    if (!schoolId) {
      this.toast.error('Identifiant d’école introuvable.');
      return;
    }

    if (this.invitationChargement() || !this.communication()) return;
    this.invitationChargement.set(true);
    const request = ++this.emailRequest;
    this.confirmationEmailVisible = true;
    synchroniserDialogueModal(this.dialogueInvitation()?.nativeElement, false);
    const confirmed = await this.confirmSvc.confirm({
      title: 'Envoyer le courriel ?',
      message: `Destinataire : ${email}`,
      details: [
        `Campagne ${this.communication()!.anneeScol}`,
        `Demandes : ${this.communication()!.typesDemande.join(', ')}`,
      ],
      confirmLabel: 'Envoyer',
      type: 'primary',
    });
    if (this.destroyRef.destroyed) return;
    synchroniserDialogueModal(this.dialogueInvitation()?.nativeElement, true);
    this.confirmationEmailVisible = false;
    if (!confirmed) {
      this.invitationChargement.set(false);
      return;
    }
    if (request !== this.emailRequest) return;
    this.invitationErreur.set(null);
    this.invitationsApi
      .sendCampaignEmail(
        schoolId,
        email,
        this.diffusionType() === 'TOUTES' ? undefined : (this.diffusionType() as TypeDemande),
        this.invitationPrenom().trim() || undefined,
        this.invitationNom().trim() || undefined,
      )
      .subscribe({
        next: (res) => {
          if (request !== this.emailRequest) return;
          this.invitationChargement.set(false);
          this.invitationGeneree.set({ url: res.accessUrl });
          this.emailEnvoye.set(res.emailSent);
          if (res.mailStatus)
            this.communication.update((current) =>
              current ? { ...current, mailStatus: res.mailStatus! } : current,
            );
          if (res.emailSent) this.toast.success('Courriel envoyé au parent.');
          else
            this.invitationErreur.set(
              'Le courriel n’a pas pu être envoyé. Vous pouvez copier le lien ci-dessous pour le transmettre personnellement.',
            );
          this.montrerResultatEmail();
        },
        error: (e: { error?: { message?: string } }) => {
          if (request !== this.emailRequest) return;
          this.invitationChargement.set(false);
          this.invitationErreur.set(messageErreurApi(e, 'Le courriel n’a pas pu être envoyé.'));
          this.montrerResultatEmail();
        },
      });
  }

  copierLienInvitation(): void {
    const gen = this.invitationGeneree();
    if (!gen) return;
    navigator.clipboard.writeText(gen.url).then(
      () => {
        this.invitationCopiee.set(true);
        this.toast.success('Lien d’invitation copié dans le presse-papiers !');
        setTimeout(() => this.invitationCopiee.set(false), 3000);
      },
      () => {
        this.toast.error('Erreur lors de la copie du lien.');
      },
    );
  }
}
