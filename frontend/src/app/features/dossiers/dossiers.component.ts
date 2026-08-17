import { CommonModule } from '@angular/common';
import { CdkDragDrop, DragDropModule } from '@angular/cdk/drag-drop';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  Campagne,
  CompteParent,
  EntretienPayload,
  DossierDetail,
  DossierSummary,
  DossiersApiService,
  LigneRelance,
  Piece,
  PiecesDossier,
  StatutDossier,
  TypeDemande,
} from '../../core/services/dossiers-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { AnneeScolaireActiveService } from '../../core/services/annee-scolaire-active.service';

/**
 * Libellés et intentions des statuts. L'ordre est celui de la vie réelle
 * d'un dossier, pas l'ordre alphabétique : c'est ce que la directrice suit
 * des yeux.
 */
const STATUTS: Array<{
  code: StatutDossier;
  libelle: string;
  ton: 'attente' | 'action' | 'succes' | 'refus';
}> = [
  { code: 'SOUMIS', libelle: 'Reçu', ton: 'attente' },
  { code: 'EN_INSTRUCTION', libelle: 'En instruction', ton: 'action' },
  { code: 'PIECES_MANQUANTES', libelle: 'Pièces manquantes', ton: 'action' },
  { code: 'LISTE_ATTENTE', libelle: "Liste d'attente", ton: 'attente' },
  {
    code: 'ACCEPTE_SOUS_RESERVE_PAIEMENT',
    libelle: 'Accepté, en attente de paiement',
    ton: 'action',
  },
  { code: 'INSCRIT', libelle: 'Inscrit', ton: 'succes' },
  { code: 'REFUSE', libelle: 'Refusé', ton: 'refus' },
  { code: 'ANNULE', libelle: 'Annulé', ton: 'refus' },
];

/**
 * Transitions proposées à la direction, miroir de la table serveur.
 * `INSCRIT` en est volontairement absent : ce passage a des effets de bord
 * (fiche élève, affectation) et se fait par le bouton dédié.
 */
const TRANSITIONS: Partial<Record<StatutDossier, StatutDossier[]>> = {
  SOUMIS: ['EN_INSTRUCTION', 'PIECES_MANQUANTES', 'ANNULE'],
  EN_INSTRUCTION: [
    'PIECES_MANQUANTES',
    'ACCEPTE_SOUS_RESERVE_PAIEMENT',
    'LISTE_ATTENTE',
    'REFUSE',
    'ANNULE',
  ],
  PIECES_MANQUANTES: ['EN_INSTRUCTION', 'REFUSE', 'ANNULE'],
  ACCEPTE_SOUS_RESERVE_PAIEMENT: ['LISTE_ATTENTE', 'ANNULE'],
  LISTE_ATTENTE: ['ACCEPTE_SOUS_RESERVE_PAIEMENT', 'REFUSE', 'ANNULE'],
  INSCRIT: ['ANNULE'],
};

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

/**
 * Traductions des codes stockés au dossier.
 *
 * La direction instruit sur ce qu'elle lit : « journee_complete_sans_cantine_bebe »
 * n'est pas une information, c'est un identifiant. Tout ce qui s'affiche dans
 * le panneau passe par ces tables.
 */
const LIBELLES_FORMULE: Record<string, string> = {
  journee_complete_cantine: 'Journée complète avec cantine',
  demi_journee_sans_cantine: 'Demi-journée sans cantine',
  journee_complete_sans_cantine_bebe: 'Journée complète sans cantine (bébé)',
};

const LIBELLES_PAIEMENT: Record<string, string> = {
  mensuel: 'Mensuel (avant le 05)',
  trimestriel: 'Trimestriel',
  annuel: 'Annuel',
};

const LIBELLES_COUCHES: Record<string, string> = {
  journee: 'Journée',
  sieste: 'Uniquement à la sieste',
  non: 'Non',
};

const LIBELLES_TOILETTES: Record<string, string> = {
  seul: 'Seul',
  accompagne: 'Besoin d’être accompagné',
  sollicite: 'Besoin d’être sollicité',
};

/**
 * Consentements, dans l'ordre du formulaire rempli par la famille. Ils sont
 * TOUS affichés, y compris ceux refusés : un refus est une décision opposable,
 * pas une absence de réponse.
 */
const CONSENTEMENTS: Array<{ cle: string; libelle: string }> = [
  { cle: 'vaccinationsAJour', libelle: 'Vaccinations obligatoires à jour' },
  { cle: 'autorisationDoliprane', libelle: 'Soins d’urgence / Doliprane' },
  { cle: 'initiationIslamique', libelle: 'Initiation islamique' },
  { cle: 'activitesSorties', libelle: 'Activités et sorties' },
  { cle: 'droitImage', libelle: 'Droit à l’image' },
  {
    cle: 'retraitParPersonnesAutorisees',
    libelle: 'Retrait par les personnes autorisées',
  },
  { cle: 'reglementInterieurAccepte', libelle: 'Règlement intérieur accepté' },
];

/** Habitudes de crèche, dans l'ordre du formulaire. */
const CHAMPS_CRECHE: Array<{
  cle: string;
  libelle: string;
  table?: Record<string, string>;
}> = [
  { cle: 'nombreBiberons', libelle: 'Nombre de biberons' },
  { cle: 'quantiteEauMl', libelle: 'Quantité d’eau / température' },
  { cle: 'regimesParticuliers', libelle: 'Régimes particuliers' },
  { cle: 'couches', libelle: 'Couches', table: LIBELLES_COUCHES },
  { cle: 'toilettes', libelle: 'Toilettes', table: LIBELLES_TOILETTES },
];

/** Classes proposées à l'affectation, dans l'ordre de la scolarité. */
const NIVEAUX: Array<{ code: string; libelle: string }> = [
  { code: 'NIDO', libelle: 'NIDO' },
  { code: 'NIDO_PLUS', libelle: 'NIDO+' },
  { code: 'TPS', libelle: 'TPS' },
  { code: 'PS', libelle: 'Petite Section' },
  { code: 'MS', libelle: 'Moyenne Section' },
  { code: 'GS', libelle: 'Grande Section' },
  { code: 'CP', libelle: 'CP' },
  { code: 'CE1', libelle: 'CE1' },
  { code: 'CE2', libelle: 'CE2' },
  { code: 'CM1', libelle: 'CM1' },
  { code: 'CM2', libelle: 'CM2' },
];

@Component({
  selector: 'app-dossiers',
  standalone: true,
  imports: [CommonModule, FormsModule, DragDropModule],
  templateUrl: './dossiers.component.html',
  styleUrl: './dossiers.component.scss',
})
export class DossiersComponent {
  private readonly api = inject(DossiersApiService);
  private readonly toast = inject(ToastService);
  private readonly anneeActive = inject(AnneeScolaireActiveService);
  readonly auth = inject(AuthService);

  readonly statuts = STATUTS;

  readonly chargement = signal(false);
  readonly dossiers = signal<DossierSummary[]>([]);
  readonly compteurs = signal<Partial<Record<StatutDossier, number>>>({});
  readonly filtreStatut = signal<StatutDossier | ''>('');
  readonly anneeScol = signal('');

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

  /** Toutes les campagnes de l'école, telles qu'elles sont en base. */
  readonly campagnes = signal<Campagne[]>([]);
  readonly campagnesChargees = signal(false);
  readonly campagneOuverte = signal(false);
  readonly campagneTypes = signal<TypeDemande[]>(['INSCRIPTION', 'REINSCRIPTION']);

  /**
   * Année visée par la campagne — la RENTRÉE À VENIR, pas l'année en cours.
   *
   * Une campagne d'inscription prépare l'année suivante : la caler sur
   * `anneeScolaireActive` (2025-2026) créait une campagne pour une année déjà
   * commencée, pendant que le portail public, lui, demandait 2026-2027. La
   * direction cliquait « ouvrir », voyait un message de succès, et le portail
   * restait fermé.
   */
  readonly anneeCampagne = signal('');

  /** Années proposables : l'année en cours et les deux suivantes. */
  readonly anneesCampagne = computed(() => {
    const active = this.anneeScol();
    const debut = Number.parseInt(active.slice(0, 4), 10);
    if (Number.isNaN(debut)) return [];
    return [0, 1, 2].map((n) => `${debut + n}-${debut + n + 1}`);
  });

  /** La campagne correspondant à l'année sélectionnée, si elle existe. */
  readonly campagne = computed(
    () => this.campagnes().find((c) => c.anneeScol === this.anneeCampagne()) ?? null,
  );

  /**
   * Ce que voit réellement une famille sur le portail public. C'est la seule
   * information qui compte : tout le reste est de la configuration.
   */
  readonly portailOuvert = computed(() => {
    const c = this.campagne();
    if (!c?.ouverte) return false;
    const types = c.typesDemandeOuverts ?? [];
    return types.length === 0 || types.includes('INSCRIPTION');
  });

  // ── Pièces justificatives ────────────────────────────────────────────

  readonly pieces = signal<PiecesDossier | null>(null);
  readonly pieceEnCours = signal<string | null>(null);
  /** Motif de refus saisi, par pièce : deux refus simultanés ne se mélangent pas. */
  readonly motifsRefus = signal<Record<string, string>>({});

  readonly relances = signal<LigneRelance[]>([]);
  readonly relancesOuvertes = signal(false);
  readonly relancesChargement = signal(false);
  readonly relancesSelection = signal<Set<string>>(new Set());

  /**
   * Ce qui appelle une action de la direction, par opposition aux dossiers
   * déjà tranchés. C'est le premier chiffre qu'elle regarde le matin.
   */
  readonly aTraiter = computed(() => {
    const c = this.compteurs();
    return (c.SOUMIS ?? 0) + (c.EN_INSTRUCTION ?? 0) + (c.PIECES_MANQUANTES ?? 0);
  });

  readonly dossiersAffiches = computed(() => {
    const filtre = this.filtreStatut();
    const tous = this.dossiers();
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

  deposer(evenement: CdkDragDrop<StatutDossier>): void {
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
      // Après l'ouverture, qui remet la cible à zéro.
      this.ouvrirDetail(dossier);
      this.cibleProposee.set(cible);
      return;
    }

    this.changerStatut(dossier, cible);
  }

  /**
   * Transition suggérée par un glisser-déposer, en attente de son motif.
   * Le panneau la met en avant pour que la direction n'ait pas à retrouver
   * le bouton qu'elle visait.
   */
  readonly cibleProposee = signal<StatutDossier | null>(null);

  constructor() {
    this.anneeActive.resolve().subscribe((annee) => {
      this.anneeScol.set(annee ?? '');
      // La campagne prépare la rentrée SUIVANTE, pas l'année en cours.
      this.anneeCampagne.set(this.anneesCampagne()[1] ?? this.anneeScol());
      this.charger();
      this.chargerCampagnes();
    });
  }

  /** Reflète l'état réel du portail, au lieu de le supposer fermé. */
  private chargerCampagnes(): void {
    this.api.campagnes().subscribe({
      next: (campagnes) => {
        this.campagnes.set(campagnes);
        this.campagnesChargees.set(true);
        this.refleterCampagne();
      },
      error: () => this.campagnesChargees.set(true),
    });
  }

  /** Recopie la campagne sélectionnée dans les contrôles du formulaire. */
  private refleterCampagne(): void {
    const c = this.campagne();
    this.campagneOuverte.set(c?.ouverte ?? false);
    this.campagneTypes.set(
      c?.typesDemandeOuverts?.length ? c.typesDemandeOuverts : ['INSCRIPTION'],
    );
  }

  changerAnneeCampagne(annee: string): void {
    this.anneeCampagne.set(annee);
    this.refleterCampagne();
  }

  libelleStatut(code: StatutDossier): string {
    return STATUTS.find((s) => s.code === code)?.libelle ?? code;
  }

  tonStatut(code: StatutDossier): string {
    return STATUTS.find((s) => s.code === code)?.ton ?? 'attente';
  }

  transitionsPossibles(statut: StatutDossier): StatutDossier[] {
    return TRANSITIONS[statut] ?? [];
  }

  /** L'inscription effective n'est offerte qu'aux dossiers acceptés. */
  peutInscrire(dossier: DossierSummary): boolean {
    return dossier.statut === 'ACCEPTE_SOUS_RESERVE_PAIEMENT';
  }

  charger(): void {
    this.chargement.set(true);
    this.api.lister({ anneeScol: this.anneeScol() || undefined }).subscribe({
      next: (liste) => {
        this.dossiers.set(liste.items);
        this.compteurs.set(liste.compteurs);
        this.chargement.set(false);
      },
      error: (e: { error?: { message?: string } }) => {
        this.toast.error(e?.error?.message ?? 'Impossible de charger les dossiers.');
        this.chargement.set(false);
      },
    });
  }

  ouvrirDetail(dossier: DossierSummary): void {
    this.motif.set('');
    this.cibleProposee.set(null);
    // Le sélecteur part de la classe demandée par la famille : il rectifie,
    // il ne redemande pas — rien à saisir dans le cas courant.
    this.niveauInscription.set(dossier.niveauDemande);
    this.detailOuvert.set(true);
    this.detail.set(null);
    this.pieces.set(null);
    this.motifsRefus.set({});
    this.api.detail(dossier._id).subscribe({
      next: (d) => {
        this.detail.set(d);
        this.refleterEntretien(d);
      },
      error: (e: { error?: { message?: string } }) => {
        this.toast.error(e?.error?.message ?? 'Impossible d’ouvrir ce dossier.');
        this.detailOuvert.set(false);
      },
    });
    this.chargerPieces(dossier._id);
  }

  fermerDetail(): void {
    this.detailOuvert.set(false);
    this.detail.set(null);
    this.pieces.set(null);
    this.cibleProposee.set(null);
    // Aucun résidu de classe d'un dossier à l'autre.
    this.niveauInscription.set('');
  }

  changerStatut(dossier: DossierSummary, statut: StatutDossier): void {
    this.api.changerStatut(dossier._id, statut, this.motif() || undefined).subscribe({
      next: (res) => {
        this.toast.success(res.message);
        this.fermerDetail();
        this.charger();
      },
      error: (e: { error?: { message?: string } }) => {
        // Le serveur refuse les transitions non déclarées : son motif est
        // plus utile qu'un message générique.
        this.toast.error(e?.error?.message ?? 'Cette décision n’a pas pu être enregistrée.');
      },
    });
  }

  /** « Prénom Nom » d'un enfant, pour l'affichage. */
  nomEnfant(enfant: { prenom: string; nom: string }): string {
    return `${enfant.prenom} ${enfant.nom}`.trim();
  }

  // ── Entretien de présentation ────────────────────────────────────────

  /**
   * Saisie de l'entretien.
   *
   * Tout part à FAUX : la fiche en ligne pré-cochait le droit à l'image, ce
   * qui enregistrait un accord que le parent n'avait jamais donné — le point
   * le plus attaquable du dossier ARTCI. Ici chaque case est cochée devant la
   * famille, ou reste refusée.
   */
  private static readonly ENTRETIEN_VIERGE: EntretienPayload = {
    droitImage: false,
    initiationIslamique: false,
    activitesSorties: false,
    retraitParPersonnesAutorisees: false,
    reglementInterieurAccepte: false,
    vaccinationsAJour: false,
    autorisationDoliprane: false,
    modePaiement: 'mensuel',
    engagementAccepte: false,
  };

  readonly entretien = signal<EntretienPayload>({
    ...DossiersComponent.ENTRETIEN_VIERGE,
  });
  readonly signataire = signal('');
  readonly entretienEnCours = signal(false);

  /** Les sept cases de l'entretien, dans l'ordre où la direction les lit. */
  readonly casesEntretien: Array<{ cle: keyof EntretienPayload; libelle: string }> = [
    { cle: 'vaccinationsAJour', libelle: 'Vaccinations obligatoires à jour' },
    { cle: 'autorisationDoliprane', libelle: 'Soins d’urgence / Doliprane (au-delà de 38,5 °C)' },
    { cle: 'initiationIslamique', libelle: 'Initiation islamique' },
    { cle: 'activitesSorties', libelle: 'Activités et sorties' },
    { cle: 'droitImage', libelle: 'Droit à l’image' },
    { cle: 'retraitParPersonnesAutorisees', libelle: 'Retrait par les personnes autorisées' },
    { cle: 'reglementInterieurAccepte', libelle: 'Règlement intérieur accepté' },
  ];

  caseEntretien(cle: keyof EntretienPayload): boolean {
    return this.entretien()[cle] === true;
  }

  basculerCaseEntretien(cle: keyof EntretienPayload, valeur: boolean): void {
    this.entretien.update((e) => ({ ...e, [cle]: valeur }));
  }

  changerModePaiement(mode: EntretienPayload['modePaiement']): void {
    this.entretien.update((e) => ({ ...e, modePaiement: mode }));
  }

  enregistrerEntretien(): void {
    const dossier = this.detail();
    if (!dossier) return;
    this.entretienEnCours.set(true);
    const signataire = this.signataire().trim();
    this.api
      .enregistrerEntretien(dossier._id, {
        ...this.entretien(),
        ...(signataire ? { signataireNom: signataire } : {}),
      })
      .subscribe({
        next: (res) => {
          this.toast.success(res.message);
          this.entretienEnCours.set(false);
          // Recharge le dossier : la trace d'entretien conditionne
          // l'inscription, elle doit être visible immédiatement.
          this.rechargerDetail(dossier._id);
        },
        error: (e: { error?: { message?: string } }) => {
          this.toast.error(e?.error?.message ?? 'L’entretien n’a pas pu être enregistré.');
          this.entretienEnCours.set(false);
        },
      });
  }

  private rechargerDetail(dossierId: string): void {
    this.api.detail(dossierId).subscribe({
      next: (d) => {
        this.detail.set(d);
        this.refleterEntretien(d);
      },
    });
  }

  /** Recopie l'entretien déjà enregistré dans les contrôles, s'il existe. */
  private refleterEntretien(dossier: DossierDetail): void {
    const a = dossier.autorisations;
    const f = dossier.financier;
    if (!dossier.entretien || !a) {
      this.entretien.set({ ...DossiersComponent.ENTRETIEN_VIERGE });
      this.signataire.set('');
      return;
    }
    this.entretien.set({
      droitImage: a['droitImage'] === true,
      initiationIslamique: a['initiationIslamique'] === true,
      activitesSorties: a['activitesSorties'] === true,
      retraitParPersonnesAutorisees: a['retraitParPersonnesAutorisees'] === true,
      reglementInterieurAccepte: a['reglementInterieurAccepte'] === true,
      vaccinationsAJour: a['vaccinationsAJour'] === true,
      autorisationDoliprane: a['autorisationDoliprane'] === true,
      modePaiement: (f?.['modePaiement'] as EntretienPayload['modePaiement']) ?? 'mensuel',
      engagementAccepte: f?.['engagementAccepte'] === true,
    });
    this.signataire.set(dossier.entretien.signataireNom ?? '');
  }

  /** Libellé du moment notifié, tel que la direction le nomme. */
  libelleMomentNotifie(moment: string): string {
    return (
      {
        RECU: 'Accusé de réception envoyé',
        PIECES_MANQUANTES: 'Pièces manquantes signalées',
        ACCEPTE: 'Acceptation annoncée',
        REFUSE: 'Refus transmis',
        INSCRIT: 'Inscription annoncée',
      }[moment] ?? moment
    );
  }

  // ── Lecture du dossier avant décision ────────────────────────────────

  /**
   * Une valeur vide s'affiche « Non renseigné », elle ne disparaît pas.
   *
   * Masquer un champ vide laisse croire qu'il n'existe pas : la direction
   * doit pouvoir distinguer « le parent n'a rien mis » de « la fiche ne le
   * demande pas », puisque c'est sur cette lecture qu'elle valide.
   */
  valeur(v: unknown, table?: Record<string, string>): string {
    if (v === null || v === undefined || v === '') return 'Non renseigné';
    const brut = String(v).trim();
    if (!brut) return 'Non renseigné';
    return table?.[brut] ?? brut;
  }

  /** Un consentement non répondu n'est ni un accord ni un refus. */
  ouiNon(v: boolean | null | undefined): string {
    if (v === true) return 'Oui';
    if (v === false) return 'Non';
    return 'Non renseigné';
  }

  libelleFormule(code: string): string {
    return this.valeur(code, LIBELLES_FORMULE);
  }

  libellePaiement(code: unknown): string {
    return this.valeur(code, LIBELLES_PAIEMENT);
  }

  /** Les sept consentements du dossier, prêts à afficher. */
  consentements(
    autorisations: Record<string, boolean | null> | null,
  ): Array<{ libelle: string; reponse: string }> {
    return CONSENTEMENTS.map(({ cle, libelle }) => ({
      libelle,
      reponse: this.ouiNon(autorisations?.[cle]),
    }));
  }

  /** Habitudes de crèche, prêtes à afficher — vides comprises. */
  habitudesCreche(
    creche: Record<string, unknown> | null,
  ): Array<{ libelle: string; reponse: string }> {
    return CHAMPS_CRECHE.map(({ cle, libelle, table }) => ({
      libelle,
      reponse: this.valeur(creche?.[cle], table),
    }));
  }

  /** Le bloc crèche n'existe que sur un dossier de cette catégorie. */
  estDossierCreche(dossier: DossierSummary): boolean {
    return dossier.categorie === 'CRECHE';
  }

  /** Idem pour un responsable légal, dont l'identité est aussi en deux champs. */
  nomResponsable(personne: { prenom: string; nom: string }): string {
    return `${personne.prenom} ${personne.nom}`.trim();
  }

  /**
   * Accès famille ouverts par la dernière inscription.
   *
   * Les mots de passe temporaires ne transitent qu'une fois : ce panneau est
   * le seul endroit où la direction peut les lire, et il se ferme sur un
   * geste explicite — pas sur un clic à côté.
   */
  readonly comptesOuverts = signal<CompteParent[]>([]);

  fermerComptes(): void {
    this.comptesOuverts.set([]);
  }

  /** Un identifiant à recopier existe-t-il dans ce lot ? */
  aDesIdentifiants(): boolean {
    return this.comptesOuverts().some((c) => !!c.motDePasseTemporaire);
  }

  /**
   * Dossier que le serveur refuse d'inscrire faute de pièces, et la liste de
   * ce qui manque.
   *
   * La dérogation n'est jamais le comportement du bouton « Inscrire » : elle
   * n'apparaît qu'après ce refus, et elle est réclamée par un second geste.
   */
  readonly blocageCompletude = signal<{
    dossier: DossierSummary;
    manquantes: string[];
  } | null>(null);

  abandonnerDerogation(): void {
    this.blocageCompletude.set(null);
  }

  /** Second geste : la direction assume l'écart, qui sera tracé au dossier. */
  inscrireMalgreIncompletude(): void {
    const blocage = this.blocageCompletude();
    if (!blocage) return;
    this.blocageCompletude.set(null);
    this.inscrire(blocage.dossier, true);
  }

  inscrire(dossier: DossierSummary, forcerDossierIncomplet = false): void {
    // La correction ne vaut que pour le dossier ACTUELLEMENT ouvert.
    //
    // Le bouton « Inscrire » de la liste appelle cette même méthode sans que
    // le sélecteur soit à l'écran : sans ce garde-fou, la valeur laissée par
    // un dossier consulté juste avant réaffectait un autre enfant, avec une
    // « correction » dans l'historique que personne n'avait demandée.
    const ouvertSurCeDossier = this.detail()?._id === dossier._id;
    const niveau = ouvertSurCeDossier ? this.niveauInscription().trim() : '';
    // N'envoyer la classe que si elle a réellement changé : transmettre la
    // même ferait apparaître une « correction » dans l'historique du dossier.
    const correction = niveau && niveau !== dossier.niveauDemande ? niveau : undefined;
    this.api
      .inscrire(dossier._id, undefined, correction, forcerDossierIncomplet || undefined)
      .subscribe({
        next: (res) => {
          this.toast.success(res.message);
          this.fermerDetail();
          this.charger();
          // Affiché APRÈS la fermeture du panneau d'instruction, sinon les
          // identifiants s'ouvriraient derrière lui.
          this.comptesOuverts.set(res.comptesParents ?? []);
        },
        error: (e: { error?: { message?: string; code?: string; manquantes?: string[] } }) => {
          // Dossier incomplet : ce n'est pas une impasse mais une décision à
          // prendre. On propose la dérogation plutôt qu'un toast sans suite.
          // L'entretien n'a pas de dérogation : on renvoie la direction vers
          // le volet à remplir, plutôt qu'un message qu'elle ne peut pas suivre.
          if (e?.error?.code === 'ENTRETIEN_REQUIS') {
            this.toast.error(e.error.message ?? 'L’entretien de présentation est requis.');
            if (this.detail()?._id !== dossier._id) this.ouvrirDetail(dossier);
            return;
          }
          if (e?.error?.code === 'DOSSIER_INCOMPLET') {
            this.blocageCompletude.set({
              dossier,
              manquantes: e.error.manquantes ?? [],
            });
            return;
          }
          // Classe pleine, aucune classe du niveau, capacité atteinte : autant
          // de refus métier que la directrice doit lire tels quels.
          this.toast.error(e?.error?.message ?? 'L’inscription n’a pas pu être effectuée.');
        },
      });
  }

  // ── Campagne ─────────────────────────────────────────────────────────

  enregistrerCampagne(): void {
    const anneeScol = this.anneeCampagne();
    if (!anneeScol) {
      this.toast.error('Aucune année scolaire active pour cet établissement.');
      return;
    }
    this.api
      .definirCampagne({
        anneeScol,
        ouverte: this.campagneOuverte(),
        typesDemandeOuverts: this.campagneTypes(),
      })
      .subscribe({
        next: (c) => {
          // Remplace la campagne de cette année, ou l'ajoute si elle est neuve.
          this.campagnes.update((liste) => [
            c,
            ...liste.filter((existante) => existante.anneeScol !== c.anneeScol),
          ]);
          this.toast.success(
            this.campagneOuverte()
              ? `Inscriptions ouvertes pour ${anneeScol}.`
              : `Inscriptions fermées pour ${anneeScol}.`,
          );
        },
        error: (e: { error?: { message?: string } }) => {
          this.toast.error(e?.error?.message ?? 'La campagne n’a pas pu être enregistrée.');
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

  private chargerPieces(dossierId: string): void {
    this.api.pieces(dossierId).subscribe({
      next: (p) => this.pieces.set(p),
      error: () => {
        // Non bloquant : l'instruction reste possible sans le volet pièces.
        this.pieces.set(null);
      },
    });
  }

  /** Recharge le volet ET la liste : la complétude peut avoir changé l'état. */
  private rafraichirApresPiece(): void {
    const dossierId = this.pieces()?.dossierId ?? this.detail()?._id;
    if (dossierId) this.chargerPieces(dossierId);
    this.charger();
  }

  /**
   * Rattrapage : un dossier repris de l'ancienne collection, ou dont la
   * génération avait échoué, arrive sans aucune pièce. Sans ce bouton, il
   * resterait sans référentiel pour toujours.
   */
  regenererPieces(): void {
    const dossierId = this.pieces()?.dossierId ?? this.detail()?._id;
    if (!dossierId) return;
    this.api.regenererPieces(dossierId).subscribe({
      next: (res) => {
        this.toast.success(res.message);
        this.rafraichirApresPiece();
      },
      error: (e: { error?: { message?: string } }) => {
        this.toast.error(e?.error?.message ?? 'Les pièces n’ont pas pu être générées.');
      },
    });
  }

  motifRefus(pieceId: string): string {
    return this.motifsRefus()[pieceId] ?? '';
  }

  setMotifRefus(pieceId: string, valeur: string): void {
    this.motifsRefus.set({ ...this.motifsRefus(), [pieceId]: valeur });
  }

  /** Dépôt au guichet : la famille apporte le papier, l'école le numérise. */
  deposerFichier(piece: Piece, evenement: Event): void {
    const champ = evenement.target as HTMLInputElement;
    const fichier = champ.files?.[0];
    // Vidé tout de suite : sans cela, redéposer le même fichier ne
    // déclencherait aucun événement `change`.
    champ.value = '';
    if (!fichier) return;

    this.pieceEnCours.set(piece.id);
    this.api.deposerFichier(piece.id, fichier).subscribe({
      next: (res) => {
        this.toast.success(res.message);
        this.pieceEnCours.set(null);
        this.rafraichirApresPiece();
      },
      error: (e: { error?: { message?: string } }) => {
        this.toast.error(e?.error?.message ?? 'Le fichier n’a pas pu être enregistré.');
        this.pieceEnCours.set(null);
      },
    });
  }

  /**
   * Ouvre un fichier dans un nouvel onglet via une URL signée demandée à
   * l'instant. Rien n'est mis en cache : un lien qui traîne est un lien
   * partageable.
   */
  ouvrirFichier(piece: Piece, index: number): void {
    this.api.urlFichier(piece.id, index).subscribe({
      next: (res) => window.open(res.url, '_blank', 'noopener'),
      error: (e: { error?: { message?: string } }) => {
        this.toast.error(e?.error?.message ?? 'Ce document n’a pas pu être ouvert.');
      },
    });
  }

  validerPiece(piece: Piece): void {
    this.api.validerPiece(piece.id).subscribe({
      next: (res) => {
        this.toast.success(res.message);
        this.rafraichirApresPiece();
      },
      error: (e: { error?: { message?: string } }) => {
        this.toast.error(e?.error?.message ?? 'Cette pièce n’a pas pu être validée.');
      },
    });
  }

  refuserPiece(piece: Piece): void {
    const motif = this.motifRefus(piece.id).trim();
    if (!motif) {
      // Le serveur refuserait de toute façon : autant le dire ici, où la
      // directrice peut corriger immédiatement.
      this.toast.info('Indiquez ce que la famille doit corriger.');
      return;
    }
    this.api.refuserPiece(piece.id, motif).subscribe({
      next: (res) => {
        this.toast.success(res.message);
        this.setMotifRefus(piece.id, '');
        this.rafraichirApresPiece();
      },
      error: (e: { error?: { message?: string } }) => {
        this.toast.error(e?.error?.message ?? 'Ce refus n’a pas pu être enregistré.');
      },
    });
  }

  // ── Relances ─────────────────────────────────────────────────────────

  ouvrirRelances(): void {
    this.relancesOuvertes.set(true);
    this.relancesChargement.set(true);
    this.relancesSelection.set(new Set());
    this.api.relances(this.anneeScol() || undefined).subscribe({
      next: (res) => {
        this.relances.set(res.items);
        this.relancesChargement.set(false);
      },
      error: (e: { error?: { message?: string } }) => {
        this.toast.error(e?.error?.message ?? 'La liste de relance n’a pas pu être chargée.');
        this.relancesChargement.set(false);
      },
    });
  }

  fermerRelances(): void {
    this.relancesOuvertes.set(false);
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

  envoyerRelances(): void {
    const ids = [...this.relancesSelection()];
    if (ids.length === 0) {
      this.toast.info('Sélectionnez au moins un dossier à relancer.');
      return;
    }
    this.api.marquerRelance(ids).subscribe({
      next: (res) => {
        // Le message dit explicitement que l'envoi automatique n'est pas
        // branché : la directrice ne doit pas croire que les SMS sont partis.
        this.toast.success(res.message);
        this.ouvrirRelances();
      },
      error: (e: { error?: { message?: string } }) => {
        this.toast.error(e?.error?.message ?? 'La relance n’a pas pu être enregistrée.');
      },
    });
  }
}
