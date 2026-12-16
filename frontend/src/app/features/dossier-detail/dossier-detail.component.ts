import { NIVEAUX } from './niveaux-dossier';
import { SectionsApiService, Section, codeTarif } from '../../core/services/sections-api.service';
import { CommonModule } from '@angular/common';
import { messageErreurApi } from '../../core/http/message-erreur';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { FormsModule } from '@angular/forms';
import {
  Completude,
  CompteParent,
  DossierDetail,
  DossierSummary,
  DossiersApiService,
  EntretienPayload,
  MoyenVersement,
  Piece,
  PiecesDossier,
  PointCompletude,
  PremierVersement,
  ScoreDomaine,
  StatutDossier,
} from '../../core/services/dossiers-api.service';
import { ToastService } from '../../core/services/toast.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { synchroniserDialogueModal } from '../../core/model/dialogue-modal';
import { FicheEditionComponent, ficheSertPoint } from './fiche-edition/fiche-edition.component';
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

const LIBELLES_MOYEN: Record<string, string> = {
  especes: 'Espèces',
  mobile_money: 'Mobile Money',
  virement: 'Virement',
  cheque: 'Chèque',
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

/** Circonférence de l'anneau : r = 54 → 2πr. */
const CIRCONFERENCE = 2 * Math.PI * 54;

const ICONES_DOMAINE: Record<string, string> = {
  IDENTITE: 'ID',
  SCOLARITE: 'CL',
  SANTE: 'RX',
  ENTOURAGE: 'FM',
  FAMILLE: 'FM',
  ARTCI: 'RG',
  CRECHE: 'PE',
  FINANCES: 'FC',
  PIECES: 'PJ',
  ENTRETIEN: 'EN',
  VULNERABILITE: 'AL',
};

const COULEURS_DOMAINE: Record<string, string> = {
  IDENTITE: '#2563eb',
  SCOLARITE: '#0891b2',
  SANTE: '#e11d48',
  ENTOURAGE: '#db2777',
  FAMILLE: '#db2777',
  ARTCI: '#4f46e5',
  CRECHE: '#ea580c',
  FINANCES: '#0f766e',
  PIECES: '#7c3aed',
  ENTRETIEN: '#0891b2',
  VULNERABILITE: '#dc2626',
};

const ICONES_POINT: Array<[RegExp, string]> = [
  [/SANTE|VACCIN|DOLIPRANE|ALLERG|MEDECIN|PATHO/i, 'RX'],
  [/PIECE|DOCUMENT|IDENTITE|ACTE|PHOTO|CARNET|CERTIFICAT/i, 'PJ'],
  [/FINANCE|VERSEMENT|PAIEMENT|FRAIS/i, 'FC'],
  [/ARTCI|IMAGE|SORTIES|RETRAIT|REGLEMENT|INITIATION/i, 'RG'],
  [/CONTACT|PARENT|FAMILLE|RESPONSABLE/i, 'FM'],
  [/CLASSE|SCOLARITE|IDENTITE/i, 'ID'],
];

const ICONES_PIECE: Array<[RegExp, string]> = [
  [/PHOTO/i, 'PH'],
  [/VACCIN|CARNET/i, 'RX'],
  [/NAISSANCE|ACTE/i, 'NA'],
  [/IDENTIT/i, 'ID'],
  [/SCOLARIT|DOSSIER/i, 'DS'],
  [/VERSEMENT|PAIEMENT|RECU|FRAIS/i, 'FC'],
];

const ICONES_ENTRETIEN: Partial<Record<keyof EntretienPayload, string>> & { default: string } = {
  vaccinationsAJour: 'RX',
  autorisationDoliprane: 'SO',
  initiationIslamique: 'IN',
  activitesSorties: 'AS',
  droitImage: 'IM',
  retraitParPersonnesAutorisees: 'RT',
  reglementInterieurAccepte: 'RI',
  modePaiement: 'FC',
  engagementAccepte: 'OK',
  default: 'EN',
};

/** SVG path data (stroke-based, viewBox 0 0 24 24) pour chaque code d'icône. */
const ICON_SVG: Record<string, string> = {
  // Identité — silhouette
  ID: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  // Scolarité — livre ouvert
  CL: 'M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2zM22 3h-6a4 4 0 0 1-4 4v14a3 3 0 0 1 3-3h7z',
  // Santé — cœur
  RX: 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21.3l7.8-7.8 1-1a5.5 5.5 0 0 0 0-7.8z',
  // Alerte / vulnérabilité
  AL: 'M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h16.4a2 2 0 0 0 1.7-3l-8.5-15a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01',
  // Famille — groupe de personnes
  FM: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  // Consentements / ARTCI — bouclier
  RG: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
  // Finances — carte bancaire
  FC: 'M21 4H3a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h18a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zM1 10h22',
  // Pièces — dossier
  PJ: 'M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z',
  // Entretien — bulle de dialogue
  EN: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  // Décision — cercle coché
  GO: 'M22 11.1V12a10 10 0 1 1-5.9-9.1M22 4L12 14l-3-3',
  // Historique — horloge
  HT: 'M12 22a10 10 0 1 1 0-20 10 10 0 0 1 0 20zM12 6v6l4 2',
  // Petite enfance — étoile
  PE: 'M12 2l3.1 6.3 7 1-5.1 4.9 1.2 7L12 17.8l-6.2 3.3 1.2-6.9-5.1-4.9 7-1z',
  // Soins d'urgence — thermomètre
  SO: 'M14 14.8V3a2 2 0 0 0-4 0v11.8a4 4 0 1 0 4 0z',
  // Initiation islamique — livre
  IN: 'M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20',
  // Activités et sorties — soleil
  AS: 'M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  // Droit à l'image — appareil photo
  IM: 'M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  // Retrait par tiers — personne +
  RT: 'M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM20 8v6M23 11h-6',
  // Règlement intérieur — document coché
  RI: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M9 15l2 2 4-4',
  // Engagement — cercle coché
  OK: 'M22 11.1V12a10 10 0 1 1-5.9-9.1M22 4L12 14l-3-3',
  // Photo d'identité
  PH: 'M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  // Acte de naissance
  NA: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M16 13H8M16 17H8M10 9H8',
  // Dossier scolaire
  DS: 'M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20',
  // Notifications — cloche
  NOTIF: 'M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0',
};

/**
 * Page d'instruction d'un dossier.
 *
 * Elle remplace la modale qui portait jusqu'ici tout le contenu. Une modale
 * convenait à un panneau de lecture ; elle ne convient plus à un écran de
 * travail où la direction saisit un entretien, valide des pièces et suit une
 * progression — on ne peut ni l'ouvrir dans un onglet, ni la partager par
 * lien, ni y revenir après un rechargement.
 */
/** Durée du halo qui désigne le bloc atteint depuis « À faire ensuite ». */
const DUREE_HALO_MS = 2200;

@Component({
  selector: 'app-dossier-detail',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, FicheEditionComponent, ActionButtonDirective],
  templateUrl: './dossier-detail.component.html',
  styleUrl: './dossier-detail.component.scss',
  /*
   * L'application tourne SANS zone.js : chaque écriture de signal, d'où
   * qu'elle vienne, déclenche un passage de détection sur tout l'arbre monté.
   * L'horloge du bandeau en écrit une par seconde, en permanence. En stratégie
   * `Default`, ce battement faisait re-vérifier l'intégralité de cet écran —
   * le plus gros du module — une fois par seconde, sans qu'aucune donnée n'ait
   * bougé. En `OnPush`, le passage saute la vue tant qu'aucun signal qu'elle
   * lit n'a changé.
   *
   * Rien de ce que ce gabarit affiche ne vit hors d'un signal : c'est ce qui
   * rend la bascule sûre.
   */
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DossierDetailComponent {
  private readonly api = inject(DossiersApiService);
  private readonly sectionsApi = inject(SectionsApiService);
  private readonly toast = inject(ToastService);
  private readonly confirmSvc = inject(ConfirmService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly sanitizer = inject(DomSanitizer);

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
  readonly autreNiveau = signal(false);
  readonly dossierClos = computed(() =>
    ['INSCRIT', 'REFUSE', 'ANNULE'].includes(this.dossier()?.statut ?? ''),
  );

  basculerNiveau(): void {
    this.autreNiveau.update((actif) => !actif);
    if (!this.autreNiveau()) {
      this.niveauInscription.set(this.dossier()!.niveauDemande);
      this.sectionId.set('');
    }
  }
  readonly niveauSansGrille = signal('');
  readonly anneeIncompatible = computed(() => {
    const d = this.dossier();
    return d?.anneeScolaireActive && d.anneeScolaireActive !== d.anneeScol
      ? d.anneeScolaireActive
      : null;
  });
  readonly classes = signal<Section[] | null>(null);
  readonly erreurClasses = signal(false);
  readonly sectionId = signal(this.route.snapshot.queryParamMap.get('section') ?? '');
  readonly classesDuNiveau = computed(
    () =>
      this.classes()?.filter(
        (s) =>
          s.active &&
          s.anneeScol === this.dossier()?.anneeScol &&
          codeTarif(s.niveau) === this.niveauInscription(),
      ) ?? [],
  );
  readonly classeChoisie = computed(() =>
    this.classesDuNiveau().find((s) => s._id === this.sectionId()),
  );

  chargerClasses(): void {
    this.erreurClasses.set(false);
    this.sectionsApi.classesActives().subscribe({
      next: (data) => this.classes.set(data),
      error: () => this.erreurClasses.set(true),
    });
  }
  readonly grilleManquante = computed(() => {
    const d = this.dossier();
    const niveau = this.niveauInscription();
    return (
      !!d &&
      !!niveau &&
      (this.niveauSansGrille() === niveau ||
        (d.financier?.['engagementAccepte'] === true &&
          d.grillePubliee === false &&
          niveau === d.niveauDemande))
    );
  });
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

  // ── Aperçu intégré des fichiers ──────────────────────────────────────
  readonly apercu = signal<{
    url: string;
    safeUrl: SafeResourceUrl;
    type: 'image' | 'pdf';
    nom: string;
  } | null>(null);
  private readonly dialogueApercu = viewChild<ElementRef<HTMLDialogElement>>('dialogueApercu');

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
    effect(() => this.synchroniserDialogue(this.dialogueApercu(), this.apercu() !== null));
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
    if (evenement.target !== dialogue) return;
    if (dialogue === this.dialogueApercu()?.nativeElement) {
      this.fermerApercu();
    } else {
      this.abandonnerDerogation();
    }
  }

  fermerApercu(): void {
    const ancien = this.apercu();
    this.apercu.set(null);
    if (ancien) URL.revokeObjectURL(ancien.url);
  }

  charger(): void {
    this.chargement.set(true);
    this.api.detail(this.dossierId).subscribe({
      next: (d) => {
        this.dossier.set(d);
        const retour = this.route.snapshot.queryParamMap.get('niveau');
        this.niveauInscription.set(
          retour && this.niveaux.some((n) => n.code === retour) ? retour : d.niveauDemande,
        );
        this.autreNiveau.set(this.niveauInscription() !== d.niveauDemande);
        if (peutInscrire(d) && !this.anneeIncompatible()) this.chargerClasses();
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

  iconeDomaine(domaine: ScoreDomaine): string {
    const cle = domaine.domaine.toUpperCase();
    return ICONES_DOMAINE[cle] ?? 'DS';
  }

  couleurDomaine(domaine: ScoreDomaine): string {
    const cle = domaine.domaine.toUpperCase();
    return COULEURS_DOMAINE[cle] ?? '#2563eb';
  }

  couleurPoint(point: PointCompletude): string {
    const source = `${point.code} ${point.libelle} ${point.action}`;
    if (/SANTE|VACCIN|DOLIPRANE|ALLERG|MEDECIN|PATHO/i.test(source)) return '#e11d48';
    if (/PIECE|DOCUMENT|IDENTITE|ACTE|PHOTO|CARNET|CERTIFICAT/i.test(source)) return '#7c3aed';
    if (/FINANCE|VERSEMENT|PAIEMENT|FRAIS/i.test(source)) return '#0f766e';
    if (/ARTCI|IMAGE|SORTIES|RETRAIT|REGLEMENT|INITIATION/i.test(source)) return '#4f46e5';
    if (/CONTACT|PARENT|FAMILLE|RESPONSABLE/i.test(source)) return '#db2777';

    const cle = point.domaine.toUpperCase();
    if (COULEURS_DOMAINE[cle]) return COULEURS_DOMAINE[cle];
    return '#2563eb';
  }

  iconePoint(point: PointCompletude): string {
    const source = `${point.code} ${point.domaine} ${point.libelle} ${point.action}`;
    return ICONES_POINT.find(([pattern]) => pattern.test(source))?.[1] ?? 'OK';
  }

  iconePiece(piece: Piece): string {
    const source = `${piece.code} ${piece.libelle}`;
    return ICONES_PIECE.find(([pattern]) => pattern.test(source))?.[1] ?? 'PJ';
  }

  iconeStatutPiece(piece: Piece): string {
    if (piece.statut === 'VALIDEE') return '✓';
    if (piece.statut === 'DEPOSEE') return '!';
    if (piece.statut === 'REPORTEE') return '↷';
    return '…';
  }

  iconeQuestionEntretien(cle: keyof EntretienPayload): string {
    return ICONES_ENTRETIEN[cle] ?? ICONES_ENTRETIEN.default;
  }

  svgPath(code: string): string {
    return ICON_SVG[code] ?? '';
  }

  // ── Actions ──────────────────────────────────────────────────────────

  /**
   * « Rien à signaler » n'est possible qu'une fois l'élève créé : c'est sur sa
   * fiche que la déclaration est datée et signée.
   */
  // ── Aller à la donnée manquante ──────────────────────────────────────
  private readonly fiche = viewChild(FicheEditionComponent);
  private readonly hote = inject<ElementRef<HTMLElement>>(ElementRef);

  /**
   * Points qui ne se règlent pas dans le formulaire mais ailleurs sur l'écran.
   * `PIECE_*` est indexé (`PIECE_0`, `PIECE_1`…) : on cible le bloc, pas la
   * ligne, car l'ordre des pièces n'est pas garanti d'un calcul à l'autre.
   */
  private ancreEcran(code: string): string | null {
    if (code.startsWith('PIECE_')) return 'PIECES';
    if (code === 'IDENTITE_CLASSE') return 'DECISION';
    // Consentements, vaccinations et Doliprane se recueillent à l'entretien :
    // avant l'admission, c'est le seul endroit où ils s'écrivent.
    if (this.questionsEntretien.some((q) => q.code === code)) return code;
    // Le versement se saisit dans le bloc « Paiement », qui porte l'ancre.
    if (code === 'FINANCES_PREMIER_VERSEMENT') return code;
    return null;
  }

  /**
   * Un point n'est cliquable que si l'écran sait vraiment où l'emmener.
   * Photo, droit à l'image et accès des parents se traitent ailleurs :
   * les présenter comme des liens promettrait un saut sans destination.
   */
  estAtteignable(point: PointCompletude): boolean {
    return ficheSertPoint(point.code, this.stadeFiche()) || this.ancreEcran(point.code) !== null;
  }

  /** Sur quoi la fiche écrit : le dossier avant l'admission, l'élève après. */
  private stadeFiche(): 'DOSSIER' | 'ELEVE' {
    return this.dossier()?.eleveId ? 'ELEVE' : 'DOSSIER';
  }

  /** Emmène à la donnée manquante, comme une ancre. */
  allerAuPoint(point: PointCompletude): void {
    if (ficheSertPoint(point.code, this.stadeFiche())) {
      this.fiche()?.ciblerPoint(point.code);
      return;
    }
    this.allerAuBloc(this.ancreEcran(point.code));
  }

  allerAuBloc(ancre: string | null | undefined): void {
    if (!ancre) return;
    const bloc = this.hote.nativeElement.querySelector<HTMLElement>(`[data-ancre="${ancre}"]`);
    if (!bloc) return;
    const volet = bloc.closest('details');
    if (volet) volet.open = true;
    bloc.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    bloc.classList.add('dd-vise');
    setTimeout(() => bloc.classList.remove('dd-vise'), DUREE_HALO_MS);
  }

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
        this.toast.error(messageErreurApi(e, 'Ce point n’a pas pu être marqué.'));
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
        if (d.niveauDemande !== this.dossier()?.niveauDemande) {
          this.niveauInscription.set(d.niveauDemande);
          this.niveauSansGrille.set('');
          this.autreNiveau.set(false);
          this.sectionId.set('');
        }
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
  async changerStatut(dossier: DossierSummary, statut: StatutDossier): Promise<void> {
    const partChezLaFamille: Partial<Record<StatutDossier, string>> = {
      ACCEPTE_SOUS_RESERVE_PAIEMENT: 'Un courriel d’admission part à la famille.',
      PIECES_MANQUANTES: 'La famille reçoit la liste des pièces qui manquent.',
      REFUSE: 'Un courriel de refus part à la famille.',
    };
    const motif = this.motif().trim();
    const ok = await this.confirmSvc.confirm({
      title: `Passer le dossier à « ${this.libelleStatut(statut)} » ?`,
      message: `Dossier ${dossier.numeroDossier} — ${nomEnfant(dossier.enfant)}.`,
      details: [
        ...(partChezLaFamille[statut] ? [partChezLaFamille[statut]] : []),
        motif ? `Motif transmis : « ${motif} »` : 'Aucun motif n’accompagnera la décision.',
      ],
      confirmLabel: 'Enregistrer la décision',
      type: statut === 'REFUSE' ? 'danger' : 'primary',
    });
    if (!ok) return;

    this.api.changerStatut(dossier._id, statut, this.motif() || undefined).subscribe({
      next: (res) => {
        this.toast.success(res.message);
        this.retour();
      },
      error: (e: { error?: { message?: string } }) => {
        // Le serveur refuse les transitions non déclarées : son motif est
        // plus utile qu'un message générique.
        this.toast.error(messageErreurApi(e, 'Cette décision n’a pas pu être enregistrée.'));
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
  /**
   * Aucune réponse n'est présumée.
   *
   * Ces champs valaient `false` : une case non cochée partait donc en REFUS,
   * et la complétude la comptait comme renseignée — le score montait sans
   * que personne ait répondu. `null` veut dire « question encore ouverte ».
   */
  private static readonly ENTRETIEN_VIERGE: EntretienPayload = {
    droitImage: null,
    initiationIslamique: null,
    activitesSorties: null,
    retraitParPersonnesAutorisees: null,
    reglementInterieurAccepte: null,
    vaccinationsAJour: null,
    autorisationDoliprane: null,
    modePaiement: null,
    engagementAccepte: null,
  };

  readonly entretien = signal<EntretienPayload>({
    ...DossierDetailComponent.ENTRETIEN_VIERGE,
  });
  readonly signataire = signal('');
  readonly entretienEnCours = signal(false);

  /**
   * Les sept questions de l'entretien, dans l'ordre où la direction les lit.
   * `code` est celui de la complétude : c'est lui qui fait de chaque ligne une
   * destination atteignable depuis « À faire ensuite ».
   */
  readonly questionsEntretien: Array<{
    cle: keyof EntretienPayload;
    libelle: string;
    code: string;
  }> = [
    {
      cle: 'vaccinationsAJour',
      libelle: 'Vaccinations obligatoires à jour',
      code: 'SANTE_VACCINATIONS',
    },
    {
      cle: 'autorisationDoliprane',
      libelle: 'Soins d’urgence / Doliprane (au-delà de 38,5 °C)',
      code: 'SANTE_DOLIPRANE',
    },
    { cle: 'initiationIslamique', libelle: 'Initiation islamique', code: 'ARTCI_INITIATION' },
    { cle: 'activitesSorties', libelle: 'Activités et sorties', code: 'ARTCI_SORTIES' },
    { cle: 'droitImage', libelle: 'Droit à l’image', code: 'ARTCI_DROIT_IMAGE' },
    {
      cle: 'retraitParPersonnesAutorisees',
      libelle: 'Retrait par les personnes autorisées',
      code: 'ARTCI_RETRAIT_TIERS',
    },
    {
      cle: 'reglementInterieurAccepte',
      libelle: 'Règlement intérieur accepté',
      code: 'ARTCI_REGLEMENT',
    },
  ];

  /** Valeur du contrôle : '' (sans réponse), 'oui' ou 'non'. */
  reponseEntretien(cle: keyof EntretienPayload): string {
    const v = this.entretien()[cle];
    if (v === true) return 'oui';
    if (v === false) return 'non';
    return '';
  }

  changerReponseEntretien(cle: keyof EntretienPayload, valeur: string): void {
    const reponse = valeur === 'oui' ? true : valeur === 'non' ? false : null;
    this.entretien.update((e) => ({ ...e, [cle]: reponse }));
  }

  changerModePaiement(mode: string): void {
    this.entretien.update((e) => ({
      ...e,
      modePaiement: (mode || null) as EntretienPayload['modePaiement'],
    }));
  }

  /** Ce qui manque encore pour pouvoir attester l'entretien. */
  readonly reponsesManquantes = computed<string[]>(() => {
    const e = this.entretien();
    const manquants = this.questionsEntretien
      .filter((q) => typeof e[q.cle] !== 'boolean')
      .map((q) => q.libelle);
    if (!e.modePaiement) manquants.push('Mode de paiement');
    if (typeof e.engagementAccepte !== 'boolean') {
      manquants.push('Engagement de paiement');
    }
    return manquants;
  });

  readonly entretienValidable = computed(() => this.reponsesManquantes().length === 0);

  async enregistrerEntretien(valide = false): Promise<void> {
    const dossier = this.dossier();
    if (!dossier) return;
    if (valide && !this.entretienValidable()) return;

    // Le brouillon s'enregistre sans cérémonie : il se reprend. La
    // validation, elle, fige les consentements et l'engagement financier.
    if (valide) {
      const ok = await this.confirmSvc.confirm({
        title: 'Valider l’entretien de présentation ?',
        message: `Dossier ${dossier.numeroDossier} — ${nomEnfant(dossier.enfant)}.`,
        details: [
          'Les consentements et les déclarations de santé sont figés à cette date.',
          'L’engagement financier de la famille est enregistré.',
        ],
        confirmLabel: 'Valider l’entretien',
      });
      if (!ok) return;
    }

    this.entretienEnCours.set(true);
    const signataire = this.signataire().trim();
    this.api
      .enregistrerEntretien(dossier._id, {
        ...this.entretien(),
        valide,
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
          this.toast.error(messageErreurApi(e, 'L’entretien n’a pas pu être enregistré.'));
          this.entretienEnCours.set(false);
        },
      });
  }

  /**
   * Recopie dans les contrôles ce qui a déjà été recueilli.
   *
   * On lit `autorisations`/`financier` SANS exiger que l'entretien soit
   * attesté : sinon un brouillon enregistré serait réaffiché vierge, et le
   * ré-enregistrer effacerait les réponses déjà obtenues.
   */
  private refleterEntretien(dossier: DossierDetail): void {
    const a = dossier.autorisations;
    const f = dossier.financier;
    if (!a && !f) {
      this.entretien.set({ ...DossierDetailComponent.ENTRETIEN_VIERGE });
      this.signataire.set('');
      return;
    }
    // `=== true` écrasait un refus en « sans réponse » : on distingue
    // désormais les trois états.
    const rep = (v: unknown): boolean | null => (typeof v === 'boolean' ? v : null);
    this.entretien.set({
      droitImage: rep(a?.['droitImage']),
      initiationIslamique: rep(a?.['initiationIslamique']),
      activitesSorties: rep(a?.['activitesSorties']),
      retraitParPersonnesAutorisees: rep(a?.['retraitParPersonnesAutorisees']),
      reglementInterieurAccepte: rep(a?.['reglementInterieurAccepte']),
      vaccinationsAJour: rep(a?.['vaccinationsAJour']),
      autorisationDoliprane: rep(a?.['autorisationDoliprane']),
      modePaiement: (f?.['modePaiement'] as EntretienPayload['modePaiement']) ?? null,
      engagementAccepte: rep(f?.['engagementAccepte']),
    });
    this.signataire.set(dossier.entretien?.signataireNom ?? '');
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

  // ── Envoi des identifiants aux parents ─────────────────────────────

  readonly envoiIdentifiants = signal(false);

  /** Seuls les comptes créés lors de cette admission ont de nouveaux accès. */
  readonly destinatairesIdentifiants = computed(() =>
    this.comptesOuverts().filter(
      (c) => c.statut === 'CREE' && !!c.email && !!c.motDePasseTemporaire,
    ),
  );

  /**
   * Envoie leurs accès aux parents, puis referme le panneau.
   *
   * La direction recopiait jusqu'ici un mot de passe provisoire à la main
   * pour le dicter au téléphone — illisible, fastidieux, et perdu dès que
   * l'écran se refermait. Le panneau ne se referme QU'EN CAS de succès
   * complet : un échec doit laisser les identifiants sous les yeux, puisque
   * c'est le seul endroit où ils existent encore.
   */
  async envoyerIdentifiants(): Promise<void> {
    const destinataires = this.destinatairesIdentifiants();
    if (destinataires.length === 0) {
      this.fermerComptes();
      return;
    }

    const ok = await this.confirmSvc.confirm({
      title: `Envoyer les identifiants à ${destinataires.length} parent${destinataires.length > 1 ? 's' : ''} ?`,
      message: destinataires.map((c) => c.email).join(', '),
      details: [
        'Chaque parent reçoit son mot de passe provisoire par courriel.',
        'Le mot de passe ne sera plus affiché ici après l’envoi.',
      ],
      confirmLabel: 'Envoyer les identifiants',
    });
    if (!ok) return;

    this.envoiIdentifiants.set(true);
    this.api
      .envoyerIdentifiantsParents(
        this.dossierId,
        destinataires.map((c) => ({
          email: c.email as string,
          motDePasseTemporaire: c.motDePasseTemporaire,
        })),
      )
      .subscribe({
        next: ({ envoyes, echecs }) => {
          this.envoiIdentifiants.set(false);
          if (echecs.length === 0) {
            this.toast.success(
              `Identifiants envoyés à ${envoyes} parent${envoyes > 1 ? 's' : ''}.`,
            );
            this.fermerComptes();
            return;
          }
          this.toast.error(
            `${envoyes} envoi(s) réussi(s), ${echecs.length} échec(s) : ` +
              echecs.map((e) => e.email).join(', ') +
              '. Notez les identifiants avant de fermer.',
          );
        },
        error: (e: { error?: { message?: string } }) => {
          this.envoiIdentifiants.set(false);
          this.toast.error(
            messageErreurApi(e, 'L’envoi a échoué. Notez les identifiants avant de fermer.'),
          );
        },
      });
  }

  // ── Premier versement des frais d'inscription ──────────────────────

  readonly versementMontant = signal<number | null>(null);
  readonly versementMoyen = signal<MoyenVersement>('especes');
  readonly versementReference = signal('');
  readonly versementEnCours = signal(false);

  /** Le versement déjà encaissé, s'il y en a un. */
  readonly premierVersement = computed(() => {
    const brut = this.dossier()?.financier?.['premierVersement'];
    return (brut as PremierVersement | null | undefined) ?? null;
  });

  readonly preuveChoisie = signal<number | null>(null);
  readonly motifRefusPreuve = signal('');
  readonly paiementSuffisant = computed(
    () => (this.premierVersement()?.montant ?? 0) > 0 || this.montantAttendu() === 0,
  );
  readonly paiementOuvert = computed(() => {
    return !!this.dossier() && !this.dossierClos() && !this.paiementSuffisant();
  });
  readonly preuveEnAttente = computed(() =>
    this.justificatifs().some((j) => j.deposeParFamille && !j.motifRefus),
  );
  readonly versementValide = computed(() => {
    const montant = this.versementMontant() ?? 0;
    const attendu = this.montantAttendu();
    const index = this.preuveChoisie();
    if (!this.paiementOuvert() || !Number.isSafeInteger(montant) || montant <= 0) return false;
    if (index === null) return !this.preuveEnAttente();
    const preuve = this.justificatifs()[index];
    return (
      !!preuve?.deposeParFamille && !preuve.motifRefus && (attendu === null || montant <= attendu)
    );
  });

  libelleMoyen(code: string): string {
    return this.valeur(code, LIBELLES_MOYEN);
  }

  /** Preuves déposées par la famille, en attente de vérification. */
  readonly justificatifs = computed(() => this.dossier()?.justificatifsVersement ?? []);

  readonly montantAttendu = computed(() => this.dossier()?.montantAttendu ?? null);
  readonly resteAPayer = computed(() => this.dossier()?.resteAPayer ?? null);

  /**
   * Affiche un justificatif dans l’aperçu intégré.
   *
   * Le blob est demandé au moment du clic, jamais rendu avec la page : une
   * URL d’objet qui traîne dans le HTML d’un écran resté ouvert survivrait à
   * la session qui l’a obtenue.
   */
  ouvrirJustificatif(index: number): void {
    if (this.versementEnCours()) return;
    this.reinitialiserPreuve();
    this.api.blobJustificatif(this.dossierId, index).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const type = blob.type.startsWith('image/') ? ('image' as const) : ('pdf' as const);
        const safeUrl = this.sanitizer.bypassSecurityTrustResourceUrl(url);
        const preuve = this.justificatifs()[index];
        if (this.paiementOuvert() && preuve?.deposeParFamille && !preuve.motifRefus) {
          this.preuveChoisie.set(index);
        }
        this.apercu.set({ url, safeUrl, type, nom: `Justificatif ${index + 1}` });
      },
      error: () => this.toast.error('Impossible d’ouvrir ce justificatif.'),
    });
  }

  private reinitialiserPreuve(): void {
    this.preuveChoisie.set(null);
    this.motifRefusPreuve.set('');
    this.versementMontant.set(null);
    this.versementReference.set('');
    this.versementMoyen.set('especes');
  }

  async refuserPreuve(): Promise<void> {
    const index = this.preuveChoisie();
    const motif = this.motifRefusPreuve().trim();
    if (index === null || !motif || !this.paiementOuvert() || this.versementEnCours()) return;
    const ok = await this.confirmSvc.confirm({
      title: `Refuser la preuve n° ${index + 1} ?`,
      message: motif,
      details: [
        'La famille verra ce motif dans son dossier et pourra envoyer une nouvelle preuve.',
      ],
      confirmLabel: 'Refuser la preuve',
    });
    if (!ok) return;
    this.versementEnCours.set(true);
    this.api.refuserJustificatif(this.dossierId, index, motif).subscribe({
      next: (d) => {
        this.dossier.set(d);
        this.reinitialiserPreuve();
        this.versementEnCours.set(false);
        this.toast.success('Preuve refusée. Le motif est visible par la famille.');
      },
      error: (e) => {
        this.versementEnCours.set(false);
        this.toast.error(messageErreurApi(e, 'Impossible de refuser cette preuve.'));
      },
    });
  }

  async enregistrerVersement(): Promise<void> {
    const montant = this.versementMontant();
    if (!montant || !this.versementValide() || this.versementEnCours()) return;
    const index = this.preuveChoisie();
    const moyen = this.versementMoyen();
    const reference = this.versementReference().trim() || undefined;

    const ok = await this.confirmSvc.confirm({
      title:
        index === null
          ? 'Enregistrer ce versement ?'
          : `Valider la preuve n° ${index + 1} et le versement ?`,
      message: `${montant.toLocaleString('fr-FR')} FCFA — ${this.libelleMoyen(moyen)}${reference ? ' · ' + reference : ''}.`,
      details: [
        'Le premier versement ne s’enregistre qu’une fois : une correction demandera la comptabilité.',
      ],
      confirmLabel: 'Enregistrer le versement',
    });
    if (!ok) return;

    this.versementEnCours.set(true);
    this.api
      .enregistrerVersement(this.dossierId, {
        montant,
        moyen,
        reference,
        ...(index !== null ? { justificatifIndex: index } : {}),
      })
      .subscribe({
        next: (d) => {
          this.versementEnCours.set(false);
          this.reinitialiserPreuve();
          this.dossier.set(d);
          this.chargerCompletude();
          this.toast.success('Versement enregistré.');
        },
        error: (e: { error?: { message?: string } }) => {
          this.versementEnCours.set(false);
          this.toast.error(messageErreurApi(e, 'Le versement n’a pas pu être enregistré.'));
        },
      });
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

  /** Le bloc petite enfance concerne la crèche et la maternelle. */
  estDossierCreche(dossier: DossierDetail | DossierSummary): boolean {
    const niveauxPetiteEnfance = ['NIDO', 'NIDO+', 'NIDO_PLUS', 'TPS', 'PS', 'MS', 'GS'];
    const crecheObj = 'creche' in dossier ? dossier.creche : null;
    return (
      dossier.categorie === 'CRECHE' ||
      dossier.categorie === 'MATERNELLE' ||
      niveauxPetiteEnfance.includes(dossier.niveauDemande) ||
      !!(crecheObj && Object.values(crecheObj).some((v) => v !== null && v !== ''))
    );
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
    return this.destinatairesIdentifiants().length > 0;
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
    void this.inscrire(blocage.dossier, true);
  }

  async inscrire(dossier: DossierSummary, forcerDossierIncomplet = false): Promise<void> {
    // La correction ne vaut que pour le dossier ACTUELLEMENT ouvert.
    //
    // Le bouton « Inscrire » de la liste appelle cette même méthode sans que
    // le sélecteur soit à l'écran : sans ce garde-fou, la valeur laissée par
    // un dossier consulté juste avant réaffectait un autre enfant, avec une
    // « correction » dans l'historique que personne n'avait demandée.
    const reprise =
      dossier.statut === 'INSCRIT' && dossier.synchronisationAdmissionRequise === true;
    const ouvertSurCeDossier = this.dossier()?._id === dossier._id;
    const classe = ouvertSurCeDossier && !reprise ? this.classeChoisie() : undefined;
    const niveau = ouvertSurCeDossier ? this.niveauInscription().trim() : '';
    // N'envoyer la classe que si elle a réellement changé : transmettre la
    // même ferait apparaître une « correction » dans l'historique du dossier.
    const correction = !reprise && niveau && niveau !== dossier.niveauDemande ? niveau : undefined;

    /*
     * La dérogation EST la confirmation.
     *
     * Quand la direction arrive par le panneau d'incomplétude, elle a déjà lu
     * les points bloquants et cliqué « inscrire quand même ». Rouvrir une
     * modale par-dessus ferait trois gestes pour une seule décision — et
     * c'est ainsi qu'on apprend à cliquer sans lire.
     */
    const ok =
      forcerDossierIncomplet ||
      (await this.confirmSvc.confirm({
        title: reprise
          ? `Finaliser l’accès de ${nomEnfant(dossier.enfant)} ?`
          : `Inscrire ${nomEnfant(dossier.enfant)} ?`,
        message: `Dossier ${dossier.numeroDossier} · ${classe?.nom ?? correction ?? dossier.niveauDemande} · ${dossier.anneeScol}.`,
        details: [
          reprise
            ? 'L’enfant reste inscrit dans sa classe. Les éléments en attente seront repris.'
            : 'La fiche élève est créée et l’enfant rejoint la classe.',
          ...(correction ? [`Classe corrigée : ${dossier.niveauDemande} → ${correction}.`] : []),
          reprise
            ? 'Les éléments déjà finalisés sont conservés.'
            : 'L’opération ne se rejoue pas : un second appel sera refusé.',
        ],
        confirmLabel: reprise ? 'Reprendre la finalisation' : 'Inscrire l’enfant',
      }));
    if (!ok) return;

    this.api
      .inscrire(dossier._id, classe?._id, correction, forcerDossierIncomplet || undefined)
      .subscribe({
        next: (res) => {
          if (res.synchronisationAdmissionRequise)
            this.toast.warning(
              'L’enfant est inscrit. Des éléments restent à finaliser depuis ce dossier.',
            );
          else this.toast.success(res.message);
          // L'enfant est inscrit : le score bascule sur la fiche élève.
          this.rafraichir();
          // Les identifiants restent à l'écran tant que la direction ne les a
          // pas notés — on ne quitte donc PAS la page toute seule.
          this.comptesOuverts.set(res.comptesParents ?? []);
        },
        error: (e: { error?: { message?: string; code?: string; manquantes?: string[] } }) => {
          // L'entretien n'a pas de dérogation. Le volet est juste au-dessus
          // sur cette page : le message suffit à y renvoyer.
          if (e?.error?.code === 'ANNEE_SCOLAIRE_INACTIVE') {
            this.toast.error(messageErreurApi(e, 'Vérifiez l’année active.'));
            this.rafraichir();
            return;
          }
          if (e?.error?.code === 'GRILLE_TARIFAIRE_MANQUANTE') {
            this.niveauSansGrille.set(correction ?? dossier.niveauDemande);
            this.toast.error(e.error.message ?? 'Publiez la grille tarifaire du niveau choisi.');
            return;
          }
          if (e?.error?.code === 'PREMIER_VERSEMENT_REQUIS') {
            this.toast.error(e.error.message ?? 'Confirmez un premier versement.');
            this.allerAuBloc('FINANCES_PREMIER_VERSEMENT');
            return;
          }
          if (e?.error?.code === 'ENTRETIEN_REQUIS') {
            this.toast.error(e.error.message ?? 'L’entretien de présentation est requis.');
            this.allerAuBloc('ENTRETIEN');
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
          this.toast.error(messageErreurApi(e, 'L’inscription n’a pas pu être effectuée.'));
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
  async regenererPieces(): Promise<void> {
    const dossierId = this.pieces()?.dossierId ?? this.dossier()?._id;
    if (!dossierId) return;

    const ok = await this.confirmSvc.confirm({
      title: 'Régénérer la liste des pièces ?',
      message: 'La liste sera recalculée à partir du référentiel en vigueur.',
      details: ['Les pièces déjà déposées et validées sont conservées.'],
      confirmLabel: 'Régénérer',
    });
    if (!ok) return;

    this.api.regenererPieces(dossierId).subscribe({
      next: (res) => {
        this.toast.success(res.message);
        this.rafraichirApresPiece();
      },
      error: (e: { error?: { message?: string } }) => {
        this.toast.error(messageErreurApi(e, 'Les pièces n’ont pas pu être générées.'));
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
        this.toast.error(messageErreurApi(e, 'Le fichier n’a pas pu être enregistré.'));
        this.pieceEnCours.set(null);
      },
    });
  }

  /**
   * Affiche un fichier de pièce dans l’aperçu intégré. Le blob est demandé
   * via le proxy backend (même route que les justificatifs) pour éviter les
   * problèmes CORS des URL signées R2.
   */
  ouvrirFichier(piece: Piece, index: number): void {
    const fichier = piece.fichiers.find((f) => f.index === index);
    const nom = fichier?.nomOriginal || `${piece.libelle} (${index + 1})`;
    const mime = fichier?.mimeType ?? '';

    this.api.urlFichier(piece.id, index).subscribe({
      next: (res) => {
        const type =
          mime.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(res.url)
            ? ('image' as const)
            : ('pdf' as const);
        const safeUrl = this.sanitizer.bypassSecurityTrustResourceUrl(res.url);
        this.apercu.set({ url: res.url, safeUrl, type, nom });
      },
      error: (e: { error?: { message?: string } }) => {
        this.toast.error(messageErreurApi(e, 'Ce document n’a pas pu être ouvert.'));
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
        this.toast.error(messageErreurApi(e, 'Cette pièce n’a pas pu être validée.'));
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
        this.toast.error(messageErreurApi(e, 'Ce refus n’a pas pu être enregistré.'));
      },
    });
  }

  // ── Relances ─────────────────────────────────────────────────────────
}
