import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  Campagne,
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
  imports: [CommonModule, FormsModule],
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
    // Le sélecteur part de la classe demandée par la famille : il rectifie,
    // il ne redemande pas — rien à saisir dans le cas courant.
    this.niveauInscription.set(dossier.niveauDemande);
    this.detailOuvert.set(true);
    this.detail.set(null);
    this.pieces.set(null);
    this.motifsRefus.set({});
    this.api.detail(dossier._id).subscribe({
      next: (d) => this.detail.set(d),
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

  /** Idem pour un responsable légal, dont l'identité est aussi en deux champs. */
  nomResponsable(personne: { prenom: string; nom: string }): string {
    return `${personne.prenom} ${personne.nom}`.trim();
  }

  inscrire(dossier: DossierSummary): void {
    // N'envoyer la classe que si elle a réellement changé : transmettre la
    // même ferait apparaître une « correction » dans l'historique du dossier.
    const niveau = this.niveauInscription().trim();
    const correction = niveau && niveau !== dossier.niveauDemande ? niveau : undefined;
    this.api.inscrire(dossier._id, undefined, correction).subscribe({
      next: (res) => {
        this.toast.success(res.message);
        this.fermerDetail();
        this.charger();
      },
      error: (e: { error?: { message?: string } }) => {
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
