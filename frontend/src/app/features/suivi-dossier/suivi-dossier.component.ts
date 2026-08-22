import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  InscriptionsPubliquesApiService,
  PieceSuivi,
  SuiviDossierReponse,
} from '../../core/services/inscriptions-publiques-api.service';

type SuiviDossier = SuiviDossierReponse;

/** Ce que chaque état de pièce veut dire pour la famille. */
const ETATS_PIECE: Record<string, { texte: string; ton: string }> = {
  ATTENDUE: { texte: 'À fournir', ton: 'action' },
  DEPOSEE: { texte: 'Reçue, en cours de vérification', ton: 'attente' },
  VALIDEE: { texte: 'Validée', ton: 'succes' },
  REPORTEE: { texte: 'Déjà fournie les années précédentes', ton: 'succes' },
};

/**
 * Ce que chaque état signifie POUR LA FAMILLE.
 *
 * Les codes internes (`ACCEPTE_SOUS_RESERVE_PAIEMENT`) ne veulent rien dire
 * pour un parent : on lui dit ce qui se passe et, quand c'est à lui d'agir,
 * ce qu'il doit faire.
 */
const ETATS: Record<string, { titre: string; explication: string; ton: string }> = {
  SOUMIS: {
    titre: 'Dossier reçu',
    explication: "Votre dossier est bien arrivé. L'école va l'examiner prochainement.",
    ton: 'attente',
  },
  EN_INSTRUCTION: {
    titre: "En cours d'examen",
    explication: "L'école étudie votre dossier. Aucune action de votre part.",
    ton: 'attente',
  },
  PIECES_MANQUANTES: {
    titre: 'Pièces manquantes',
    explication: "Il manque des documents. Rapprochez-vous de l'école pour les fournir.",
    ton: 'action',
  },
  LISTE_ATTENTE: {
    titre: "Sur liste d'attente",
    explication:
      "Les places du niveau demandé sont prises. L'école vous recontactera dès qu'une place se libère.",
    ton: 'attente',
  },
  ACCEPTE_SOUS_RESERVE_PAIEMENT: {
    titre: 'Dossier accepté',
    explication:
      "La place de votre enfant est réservée. Elle sera définitive après règlement des frais d'inscription auprès de l'école.",
    ton: 'action',
  },
  INSCRIT: {
    titre: 'Inscription confirmée',
    explication: 'Votre enfant est inscrit et affecté à sa classe. Bienvenue !',
    ton: 'succes',
  },
  REFUSE: {
    titre: 'Dossier refusé',
    explication: "L'école n'a pas donné suite à cette demande.",
    ton: 'refus',
  },
  ANNULE: {
    titre: 'Dossier annulé',
    explication: 'Cette demande a été annulée.',
    ton: 'refus',
  },
  BROUILLON: {
    titre: 'Dossier non transmis',
    explication: "Ce dossier n'a pas encore été envoyé à l'école.",
    ton: 'attente',
  },
};

@Component({
  selector: 'app-suivi-dossier',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './suivi-dossier.component.html',
  styleUrl: './suivi-dossier.component.scss',
})
export class SuiviDossierComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(InscriptionsPubliquesApiService);

  readonly slug = this.route.snapshot.paramMap.get('slug') ?? 'ladoniso';

  /*
   * Préremplis quand on arrive depuis « Mon dossier » : le parent connecté a
   * déjà ces deux valeurs sous les yeux, les lui faire retaper pour déposer
   * une pièce serait une brimade — et sur un téléphone, un abandon.
   */
  readonly numeroDossier = signal(this.route.snapshot.queryParamMap.get('numeroDossier') ?? '');
  readonly dateNaissance = signal(this.route.snapshot.queryParamMap.get('dateNaissance') ?? '');
  readonly chargement = signal(false);
  readonly erreur = signal<string | null>(null);
  readonly resultat = signal<SuiviDossier | null>(null);

  readonly peutChercher = computed(
    () => this.numeroDossier().trim() !== '' && this.dateNaissance() !== '',
  );

  readonly etat = computed(() => {
    const suivi = this.resultat();
    if (!suivi) return null;
    return (
      ETATS[suivi.statut] ?? {
        titre: suivi.statut,
        explication: "Rapprochez-vous de l'école pour plus de précisions.",
        ton: 'attente',
      }
    );
  });

  /** Pièces encore à fournir : c'est la seule chose sur laquelle la famille peut agir. */
  readonly pieces = computed<PieceSuivi[]>(() => this.resultat()?.pieces ?? []);

  readonly aDesPiecesAFournir = computed(() =>
    this.pieces().some((p) => this.peutDeposerPiece(p)),
  );

  /**
   * Le parent a la main uniquement sur une pièce ATTENDUE.
   *
   * Après dépôt complet elle passe à DEPOSEE : l'école doit alors valider ou
   * refuser. Un refus remet la pièce à ATTENDUE avec `motifRefus`, et le
   * bouton de redépôt réapparaît automatiquement.
   */
  peutDeposerPiece(piece: PieceSuivi): boolean {
    return piece.statut === 'ATTENDUE';
  }

  /** Identifiant de la pièce en cours d'envoi, pour ne bloquer que celle-là. */
  readonly envoiEnCours = signal<string | null>(null);
  readonly messagePiece = signal<string | null>(null);
  readonly erreurPiece = signal<string | null>(null);

  etatPiece(piece: PieceSuivi): { texte: string; ton: string } {
    if (piece.statut === 'ATTENDUE' && piece.motifRefus) {
      return { texte: 'À redéposer', ton: 'action' };
    }
    return ETATS_PIECE[piece.statut] ?? { texte: piece.statut, ton: 'attente' };
  }

  /**
   * Dépôt d'une pièce depuis le téléphone.
   *
   * Le champ est vidé après coup : sans cela, redéposer le même fichier
   * après un refus ne déclenche aucun événement `change` et le parent croit
   * l'écran cassé.
   */
  deposer(piece: PieceSuivi, evenement: Event): void {
    const champ = evenement.target as HTMLInputElement;
    const fichier = champ.files?.[0];
    champ.value = '';
    if (!fichier) return;

    if (!this.peutDeposerPiece(piece)) {
      this.messagePiece.set(null);
      this.erreurPiece.set(
        'Cette pièce a déjà été reçue. Attendez la réponse de la direction avant de la renvoyer.',
      );
      return;
    }

    this.envoiEnCours.set(piece.id);
    this.messagePiece.set(null);
    this.erreurPiece.set(null);

    this.api
      .deposerPiece(
        this.slug,
        piece.id,
        {
          numeroDossier: this.numeroDossier().trim(),
          dateNaissance: this.dateNaissance(),
        },
        fichier,
      )
      .subscribe({
        next: (reponse) => {
          this.messagePiece.set(reponse.message);
          this.envoiEnCours.set(null);
          // On relit l'avancement plutôt que de le deviner : le serveur
          // décide seul si la quantité attendue est atteinte.
          this.chercher();
        },
        error: (reponse: { error?: { message?: string } }) => {
          this.erreurPiece.set(
            reponse?.error?.message ?? "L'envoi n'a pas abouti. Réessayez dans un instant.",
          );
          this.envoiEnCours.set(null);
        },
      });
  }

  constructor() {
    // Le couple est complet dès l'arrivée : chercher tout de suite évite un
    // écran de formulaire déjà rempli qu'il faudrait valider pour rien.
    if (this.peutChercher()) this.chercher();
  }

  chercher(): void {
    if (!this.peutChercher()) return;
    this.chargement.set(true);
    this.erreur.set(null);

    this.api.suivi(this.slug, this.numeroDossier().trim(), this.dateNaissance()).subscribe({
      next: (suivi) => {
        this.resultat.set(suivi);
        this.chargement.set(false);
      },
      error: (reponse: { error?: { message?: string } }) => {
        // Le serveur exige le COUPLE numéro + date de naissance : un
        // message unique pour les deux cas évite de confirmer qu'un
        // numéro existe.
        this.erreur.set(
          reponse?.error?.message ??
            'Aucun dossier ne correspond à ce numéro et à cette date de naissance.',
        );
        // On efface le résultat précédent : afficher l'avancement d'un
        // dossier alors que la recherche vient d'échouer induit en erreur.
        this.resultat.set(null);
        this.chargement.set(false);
      },
    });
  }
}
