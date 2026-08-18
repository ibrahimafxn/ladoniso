import { CommonModule } from '@angular/common';
import { Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import {
  Completude,
  CompteParent,
  DossierDetail,
  DossierSummary,
  DossiersApiService,
  EntretienPayload,
  Piece,
  PiecesDossier,
  PointCompletude,
  StatutDossier,
} from '../../core/services/dossiers-api.service';
import { ToastService } from '../../core/services/toast.service';
import { synchroniserDialogueModal } from '../../core/model/dialogue-modal';
import { FicheEditionComponent } from './fiche-edition/fiche-edition.component';
import {
  STATUTS,
  libelleStatut,
  nomEnfant,
  peutInscrire,
  tonStatut,
  transitionsPossibles,
} from '../../core/model/dossier-statuts';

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

/** Circonférence de l'anneau : r = 54 → 2πr. */
const CIRCONFERENCE = 2 * Math.PI * 54;

/**
 * Page d'instruction d'un dossier.
 *
 * Elle remplace la modale qui portait jusqu'ici tout le contenu. Une modale
 * convenait à un panneau de lecture ; elle ne convient plus à un écran de
 * travail où la direction saisit un entretien, valide des pièces et suit une
 * progression — on ne peut ni l'ouvrir dans un onglet, ni la partager par
 * lien, ni y revenir après un rechargement.
 */
@Component({
  selector: 'app-dossier-detail',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, FicheEditionComponent],
  templateUrl: './dossier-detail.component.html',
  styleUrl: './dossier-detail.component.scss',
})
export class DossierDetailComponent {
  private readonly api = inject(DossiersApiService);
  private readonly toast = inject(ToastService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly dossierId = this.route.snapshot.paramMap.get('id') ?? '';

  /**
   * Décision visée par un glisser-déposer sur le tableau, transmise en
   * paramètre d'URL. La page met le bouton correspondant en avant : la
   * direction n'a pas à retrouver ce qu'elle venait de faire.
   */
  private readonly cibleDemandee = this.route.snapshot.queryParamMap.get(
    'cible',
  ) as StatutDossier | null;

  readonly dossier = signal<DossierDetail | null>(null);
  readonly completude = signal<Completude | null>(null);
  readonly chargement = signal(true);
  readonly introuvable = signal(false);

  /** Le détail des points restants, replié par défaut : trois suffisent. */
  readonly toutAfficher = signal(false);

  // ── État d'instruction ───────────────────────────────────────────────

  /** Motif transmis à la famille avec un refus ou une demande de pièces. */
  readonly motif = signal('');

  /**
   * Classe d'affectation retenue au moment d'inscrire. Part de la classe
   * DEMANDÉE : la direction rectifie, elle ne ressaisit pas.
   */
  readonly niveauInscription = signal('');
  readonly niveaux = NIVEAUX;

  readonly pieces = signal<PiecesDossier | null>(null);
  readonly pieceEnCours = signal<string | null>(null);
  /** Motif de refus saisi, par pièce : deux refus ne se mélangent pas. */
  readonly motifsRefus = signal<Record<string, string>>({});

  /**
   * Transition suggérée par un glisser-déposer depuis la liste, en attente de
   * son motif. Le panneau la met en avant pour que la direction n'ait pas à
   * retrouver le bouton qu'elle visait.
   */
  readonly cibleProposee = signal<StatutDossier | null>(null);

  readonly statuts = STATUTS;

  /*
   * Les deux panneaux modaux sont des <dialog> natifs, toujours présents dans
   * le gabarit et pilotés ici. Le cadre de route porte `isolation: isolate` et
   * `overflow-x: clip` : ils enferment tout `position: fixed` de la page, si
   * bien qu'une surcouche classique passait SOUS le bandeau et le menu, quel
   * que soit son z-index. La top layer du navigateur échappe aux deux.
   */
  private readonly dialogueDerogation =
    viewChild<ElementRef<HTMLDialogElement>>('dialogueDerogation');
  private readonly dialogueComptes = viewChild<ElementRef<HTMLDialogElement>>('dialogueComptes');

  constructor() {
    this.charger();

    effect(() =>
      this.synchroniserDialogue(this.dialogueDerogation(), this.blocageCompletude() !== null),
    );
    effect(() =>
      this.synchroniserDialogue(this.dialogueComptes(), this.comptesOuverts().length > 0),
    );
  }

  /** Aligne l'état natif du <dialog> sur le signal qui le commande. */
  private synchroniserDialogue(
    reference: ElementRef<HTMLDialogElement> | undefined,
    doitEtreOuvert: boolean,
  ): void {
    synchroniserDialogueModal(reference?.nativeElement, doitEtreOuvert);
  }

  /**
   * Un clic sur le <dialog> lui-même, et non sur le panneau qu'il contient,
   * est un clic sur le fond : la zone peinte en ::backdrop.
   */
  fermerSiFondClique(evenement: MouseEvent, dialogue: HTMLDialogElement): void {
    if (evenement.target === dialogue) this.abandonnerDerogation();
  }

  charger(): void {
    this.chargement.set(true);
    this.api.detail(this.dossierId).subscribe({
      next: (d) => {
        this.dossier.set(d);
        this.niveauInscription.set(d.niveauDemande);
        this.refleterEntretien(d);
        this.cibleProposee.set(this.cibleDemandee);
        this.chargement.set(false);
      },
      error: () => {
        this.introuvable.set(true);
        this.chargement.set(false);
      },
    });
    this.chargerCompletude();
    this.chargerPieces(this.dossierId);
  }

  private chargerCompletude(): void {
    this.api.completudeDossier(this.dossierId).subscribe({
      next: (c) => this.completude.set(c),
      // Non bloquant : l'instruction reste possible sans l'indicateur.
      error: () => this.completude.set(null),
    });
  }

  /**
   * Les dossiers déposés avant la trace de notification n'ont pas le champ en
   * base : la lecture n'y applique pas le défaut du schéma. On normalise ici
   * plutôt que dans le gabarit.
   */
  readonly notifications = computed(() => this.dossier()?.notificationsFamille ?? []);

  // ── Anneau ───────────────────────────────────────────────────────────

  readonly circonference = CIRCONFERENCE;

  /** Longueur du trait plein, en unités de circonférence. */
  readonly arc = computed(() => {
    const score = this.completude()?.score ?? 0;
    return (score / 100) * CIRCONFERENCE;
  });

  /**
   * Ton de l'anneau. Le rouge est réservé à ce qui BLOQUE : un dossier à 40 %
   * sans point bloquant n'est pas alarmant, il est jeune.
   */
  readonly ton = computed<'bloc' | 'warn' | 'ok'>(() => {
    const c = this.completude();
    if (!c) return 'warn';
    if (c.bloquants > 0) return 'bloc';
    return c.score >= 100 ? 'ok' : 'warn';
  });

  readonly verdict = computed(() => {
    const c = this.completude();
    if (!c) return '';
    if (c.score >= 100) return 'Dossier complet';
    if (c.bloquants > 0) {
      return `${c.bloquants} point${c.bloquants > 1 ? 's' : ''} bloque${c.bloquants > 1 ? 'nt' : ''} l’inscription`;
    }
    return `${c.manquants.length} point${c.manquants.length > 1 ? 's' : ''} à compléter`;
  });

  /** Les domaines réellement applicables : « sans objet » ne s'affiche pas en jauge vide. */
  readonly domaines = computed(() =>
    (this.completude()?.domaines ?? []).filter((d) => d.score !== null),
  );

  readonly sansObjet = computed(() =>
    (this.completude()?.domaines ?? []).filter((d) => d.score === null),
  );

  /** Trois actions en tête : au-delà, une liste devient un mur qu'on referme. */
  readonly prioritaires = computed(() => {
    const tous = this.completude()?.manquants ?? [];
    return this.toutAfficher() ? tous : tous.slice(0, 3);
  });

  readonly resteCache = computed(() => Math.max(0, (this.completude()?.manquants.length ?? 0) - 3));

  tonDomaine(score: number | null): 'bloc' | 'warn' | 'ok' {
    if (score === null) return 'warn';
    if (score >= 100) return 'ok';
    return score < 50 ? 'bloc' : 'warn';
  }

  // ── Actions ──────────────────────────────────────────────────────────

  /**
   * « Rien à signaler » n'est possible qu'une fois l'élève créé : c'est sur sa
   * fiche que la déclaration est datée et signée.
   */
  peutMarquerRas(point: PointCompletude): boolean {
    return point.rasPossible && !!this.completude()?.eleveId;
  }

  marquerRas(point: PointCompletude): void {
    const eleveId = this.completude()?.eleveId;
    if (!eleveId) return;
    this.api.marquerRienASignaler(eleveId, point.code).subscribe({
      next: (c) => {
        this.completude.set(c);
        this.toast.success(`« ${point.libelle} » marqué sans objet.`);
      },
      error: (e: { error?: { message?: string } }) => {
        this.toast.error(e?.error?.message ?? 'Ce point n’a pas pu être marqué.');
      },
    });
  }

  retour(): void {
    void this.router.navigate(['/inscriptions']);
  }

  /**
   * La fiche vient d'être corrigée : tout bouge en même temps.
   *
   * Le score, évidemment — c'est le but. Mais les PIÈCES aussi : ajouter une
   * personne habilitée en fait réclamer une de plus, en retirer une fait
   * disparaître celle qui bloquait. Ne recharger que l'anneau laisserait le
   * volet des pièces mentir jusqu'au prochain passage sur la page.
   */
  apresEnregistrementFiche(): void {
    this.rafraichir();
    this.chargerPieces(this.dossierId);
  }

  /** Recharge le dossier ET son score après une action qui les déplace. */
  /**
   * Recharge le dossier ET son score.
   *
   * Les deux vont ensemble : l'entretien, une pièce validée ou l'inscription
   * déplacent le contenu du dossier, donc le pourcentage. Ne rafraîchir que
   * l'un laissait l'anneau figé sur une valeur périmée — au moment précis où
   * la direction attend de voir son effort récompensé.
   */
  private rafraichir(): void {
    this.api.detail(this.dossierId).subscribe({
      next: (d) => {
        this.dossier.set(d);
        this.refleterEntretien(d);
      },
    });
    this.chargerCompletude();
  }

  // ── Instruction ──────────────────────────────────────────────────────

  libelleStatut = libelleStatut;

  tonStatut = tonStatut;

  transitionsPossibles = transitionsPossibles;

  peutInscrire = peutInscrire;
  changerStatut(dossier: DossierSummary, statut: StatutDossier): void {
    this.api.changerStatut(dossier._id, statut, this.motif() || undefined).subscribe({
      next: (res) => {
        this.toast.success(res.message);
        this.retour();
      },
      error: (e: { error?: { message?: string } }) => {
        // Le serveur refuse les transitions non déclarées : son motif est
        // plus utile qu'un message générique.
        this.toast.error(e?.error?.message ?? 'Cette décision n’a pas pu être enregistrée.');
      },
    });
  }

  nomEnfant = nomEnfant;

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
    ...DossierDetailComponent.ENTRETIEN_VIERGE,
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
    const dossier = this.dossier();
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
          // L'entretien apporte consentements, santé et engagement d'un coup :
          // c'est le geste qui fait le plus monter le score, il doit se voir
          // immédiatement.
          this.rafraichir();
        },
        error: (e: { error?: { message?: string } }) => {
          this.toast.error(e?.error?.message ?? 'L’entretien n’a pas pu être enregistré.');
          this.entretienEnCours.set(false);
        },
      });
  }

  /** Recopie l'entretien déjà enregistré dans les contrôles, s'il existe. */
  private refleterEntretien(dossier: DossierDetail): void {
    const a = dossier.autorisations;
    const f = dossier.financier;
    if (!dossier.entretien || !a) {
      this.entretien.set({ ...DossierDetailComponent.ENTRETIEN_VIERGE });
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
    const ouvertSurCeDossier = this.dossier()?._id === dossier._id;
    const niveau = ouvertSurCeDossier ? this.niveauInscription().trim() : '';
    // N'envoyer la classe que si elle a réellement changé : transmettre la
    // même ferait apparaître une « correction » dans l'historique du dossier.
    const correction = niveau && niveau !== dossier.niveauDemande ? niveau : undefined;
    this.api
      .inscrire(dossier._id, undefined, correction, forcerDossierIncomplet || undefined)
      .subscribe({
        next: (res) => {
          this.toast.success(res.message);
          // L'enfant est inscrit : le score bascule sur la fiche élève.
          this.rafraichir();
          // Les identifiants restent à l'écran tant que la direction ne les a
          // pas notés — on ne quitte donc PAS la page toute seule.
          this.comptesOuverts.set(res.comptesParents ?? []);
        },
        error: (e: { error?: { message?: string; code?: string; manquantes?: string[] } }) => {
          // L'entretien n'a pas de dérogation. Le volet est juste au-dessus
          // sur cette page : le message suffit à y renvoyer.
          if (e?.error?.code === 'ENTRETIEN_REQUIS') {
            this.toast.error(e.error.message ?? 'L’entretien de présentation est requis.');
            return;
          }
          // Dossier incomplet : ce n'est pas une impasse mais une décision à
          // prendre. On propose la dérogation plutôt qu'un toast sans suite.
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
    const dossierId = this.pieces()?.dossierId ?? this.dossier()?._id;
    if (dossierId) this.chargerPieces(dossierId);
    // Une pièce validée déplace le score : le recharger sur place.
    this.rafraichir();
  }

  /**
   * Rattrapage : un dossier repris de l'ancienne collection, ou dont la
   * génération avait échoué, arrive sans aucune pièce. Sans ce bouton, il
   * resterait sans référentiel pour toujours.
   */
  regenererPieces(): void {
    const dossierId = this.pieces()?.dossierId ?? this.dossier()?._id;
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
}
