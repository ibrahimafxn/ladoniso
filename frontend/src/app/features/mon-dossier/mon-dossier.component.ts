import { Component, computed, ElementRef, inject, signal, ViewChild } from '@angular/core';
import { messageErreurApi } from '../../core/http/message-erreur';
import { DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  Completude,
  DossierFamille,
  DossierFamilleResume,
  DossiersApiService,
} from '../../core/services/dossiers-api.service';
import { ToastService } from '../../core/services/toast.service';
import { AuthService } from '../../core/auth/auth.service';
import { libelleStatut, tonStatut } from '../../core/model/dossier-statuts';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';
import { ParentDossierAccessService } from '../../core/services/parent-dossier-access.service';
import { placeholderTelephonePourSlugOuPays } from '../../shared/utils/indicatifs-pays';

/** Circonférence de l'anneau (r = 54) — identique à l'écran de la direction. */
const CIRCONFERENCE = 2 * Math.PI * 54;

/**
 * Le dossier d'inscription, vu par la famille.
 *
 * Même score, même liste « à faire », même ordre que l'écran de la direction :
 * c'est ce partage qui donne son sens au point de paiement. Un indicateur qui
 * changerait selon le lecteur ne serait plus un indicateur.
 *
 * Ce que la famille ne voit PAS est décidé côté serveur, par liste blanche :
 * ni historique d'instruction, ni identité du membre de la direction qui a
 * mené l'entretien.
 */
@Component({
  selector: 'app-mon-dossier',
  standalone: true,
  imports: [FormsModule, RouterLink, DatePipe, DecimalPipe, ActionButtonDirective],
  templateUrl: './mon-dossier.component.html',
  styleUrls: ['./mon-dossier.component.scss'],
})
export class MonDossierComponent {
  private readonly api = inject(DossiersApiService);
  private readonly toast = inject(ToastService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly dossierAccess = inject(ParentDossierAccessService);

  readonly circonference = CIRCONFERENCE;
  readonly libelleStatut = libelleStatut;
  readonly tonStatut = tonStatut;

  readonly chargement = signal(true);
  /** Le dossier existe mais n'a pas pu être chargé : ni liste, ni formulaire. */
  readonly erreurChargement = signal(false);
  readonly mesDossiers = signal<DossierFamilleResume[]>([]);
  readonly dossier = signal<DossierFamille | null>(null);
  readonly completude = signal<Completude | null>(null);

  /**
   * Formulaire « j'ai déjà déposé un dossier », replié par défaut : c'est le
   * cas minoritaire. Le parcours normal part du formulaire d'inscription.
   */
  readonly rattachementOuvert = signal(false);

  /**
   * Lien vers le formulaire de dépôt.
   *
   * Absolu dès que le jeton porte le slug de l'école : un `../inscription`
   * dépend de l'endroit où la route est montée et se casserait en silence si
   * elle bougeait. Le repli relatif ne sert qu'aux jetons anciens, émis avant
   * que le slug n'y figure.
   */
  readonly lienInscription = computed(() => {
    const slug = this.auth.currentUser()?.ecoleSlug;
    return slug ? `/${slug}/logiciel/inscription` : '../inscription';
  });
  readonly placeholderTelephone = computed(() =>
    placeholderTelephonePourSlugOuPays(this.auth.currentUser()?.ecoleSlug),
  );
  readonly numeroSaisi = signal('');
  readonly naissanceSaisie = signal('');
  readonly rattachementEnCours = signal(false);

  readonly edition = signal(false);
  readonly enregistrement = signal(false);
  readonly brouillon = signal<BrouillonFamille | null>(null);

  constructor() {
    this.charger();
  }

  charger(): void {
    this.chargement.set(true);
    this.api.mesDossiersFamille().subscribe({
      next: (liste) => {
        this.mesDossiers.set(liste);
        this.dossierAccess.updateFromDossiers(liste);
        const demande = this.route.snapshot.paramMap.get('id');
        const cible = demande ?? (liste.length === 1 ? liste[0].id : null);
        if (cible) {
          this.ouvrir(cible);
        } else {
          this.chargement.set(false);
        }
      },
      error: () => {
        this.chargement.set(false);
        this.toast.error('Impossible de charger vos dossiers pour le moment.');
      },
    });
  }

  ouvrir(id: string): void {
    this.chargement.set(true);
    this.erreurChargement.set(false);
    this.api.detailFamille(id).subscribe({
      next: (d) => {
        this.dossier.set(d);
        this.brouillon.set(null);
        this.edition.set(false);
        this.chargement.set(false);

        // Une fois l'enfant inscrit, le score bascule sur la fiche élève, qui
        // porte des appréciations internes : le serveur refuse de le servir,
        // et le demander n'aurait de toute façon plus d'objet ici.
        if (d.inscrit) {
          this.completude.set(null);
          return;
        }
        this.api.completudeFamille(id).subscribe({
          next: (c) => this.completude.set(c),
          // Non bloquant : le dossier reste lisible sans son score.
          error: () => this.completude.set(null),
        });
      },
      error: () => {
        this.chargement.set(false);
        // Sans cet état, l'écran retombait sur « aucun dossier rattaché » et
        // invitait à rattacher un dossier que le compte possède déjà.
        this.erreurChargement.set(true);
        this.toast.error('Ce dossier n’a pas pu être ouvert.');
      },
    });
  }

  reessayer(): void {
    this.erreurChargement.set(false);
    this.charger();
  }

  revenirALaListe(): void {
    this.dossier.set(null);
    this.completude.set(null);
  }

  // ── Rattachement ───────────────────────────────────────────────────

  rattacher(): void {
    const numero = this.numeroSaisi().trim();
    const naissance = this.naissanceSaisie().trim();
    if (!numero || !naissance) {
      this.toast.error('Indiquez le numéro du dossier et la date de naissance de votre enfant.');
      return;
    }

    this.rattachementEnCours.set(true);
    this.api.rattacherDossier(numero, naissance).subscribe({
      next: (d) => {
        this.rattachementEnCours.set(false);
        this.numeroSaisi.set('');
        this.naissanceSaisie.set('');
        this.toast.success('Dossier rattaché à votre compte.');
        this.mesDossiers.update((liste) =>
          liste.some((x) => x.id === d.id) ? liste : [...liste, resumerPour(d)],
        );
        this.dossierAccess.updateFromDossiers(this.mesDossiers());
        this.ouvrir(d.id);
      },
      error: (e: { error?: { message?: string } }) => {
        this.rattachementEnCours.set(false);
        this.toast.error(
          messageErreurApi(e, 'Aucun dossier ne correspond à ce numéro et à cette date.'),
        );
      },
    });
  }

  // ── Correction par la famille ──────────────────────────────────────

  readonly modifiable = computed(() => this.dossier()?.modifiable ?? false);
  readonly dossierTerminal = computed(() => {
    const statut = this.dossier()?.statut;
    return statut === 'REFUSE' || statut === 'ANNULE';
  });

  commencerEdition(): void {
    const d = this.dossier();
    if (!d) return;
    this.brouillon.set({
      villeNaissance: d.enfant.villeNaissance ?? '',
      paysNaissance: d.enfant.paysNaissance ?? '',
      nationalite: d.enfant.nationalite ?? '',
      responsables: d.responsables.map((r) => ({
        ...r,
        telephone: r.telephone ?? '',
        email: r.email ?? '',
      })),
      contactsUrgence: d.contactsUrgence.map((c) => ({
        nomComplet: c.nomComplet,
        lien: c.lien ?? '',
        telephone: c.telephone ?? '',
      })),
      personnesAutorisees: d.personnesAutorisees.map((p) => ({
        nomComplet: p.nomComplet,
        lien: p.lien ?? '',
        telephone: p.telephone ?? '',
      })),
    });
    this.edition.set(true);
  }

  annulerEdition(): void {
    this.edition.set(false);
    this.brouillon.set(null);
  }

  /**
   * Déclare un responsable absent du dépôt.
   *
   * Le père est facultatif au formulaire : une famille qui n'avait rempli que
   * la mère n'avait ensuite aucun moyen de le déclarer, et le dossier restait
   * incomplet sans recours. Un responsable déjà enregistré, lui, ne peut être
   * ni renommé ni retiré — il commande le référentiel de pièces d'identité.
   */
  ajouterResponsable(): void {
    this.brouillon.update((b) =>
      b
        ? {
            ...b,
            responsables: [
              ...b.responsables,
              {
                type: 'pere',
                prenom: '',
                nom: '',
                telephone: '',
                email: '',
                nouveau: true,
              },
            ],
          }
        : b,
    );
  }

  retirerResponsable(index: number): void {
    this.brouillon.update((b) =>
      b
        ? {
            ...b,
            // Seules les lignes jamais enregistrées s'enlèvent.
            responsables: b.responsables.filter((r, i) => i !== index || !r.nouveau),
          }
        : b,
    );
  }

  ajouterContact(liste: 'contactsUrgence' | 'personnesAutorisees'): void {
    this.brouillon.update((b) =>
      b ? { ...b, [liste]: [...b[liste], { nomComplet: '', lien: '', telephone: '' }] } : b,
    );
  }

  retirerContact(liste: 'contactsUrgence' | 'personnesAutorisees', index: number): void {
    this.brouillon.update((b) =>
      b ? { ...b, [liste]: b[liste].filter((_, i) => i !== index) } : b,
    );
  }

  enregistrer(): void {
    const d = this.dossier();
    const b = this.brouillon();
    if (!d || !b) return;

    this.enregistrement.set(true);
    this.api
      .majDossierFamille(d.id, {
        enfant: {
          villeNaissance: b.villeNaissance.trim() || null,
          paysNaissance: b.paysNaissance.trim() || null,
          nationalite: b.nationalite.trim() || null,
        },
        // Une ligne neuve sans identité n'est pas une déclaration : elle est
        // un champ ouvert puis abandonné. Le serveur l'écarterait de toute
        // façon, autant ne pas l'envoyer.
        responsables: b.responsables
          .filter((r) => !r.nouveau || (r.prenom.trim() && r.nom.trim()))
          .map((r) => ({
            type: r.type,
            prenom: r.prenom.trim(),
            nom: r.nom.trim(),
            telephone: r.telephone.trim() || null,
            email: r.email.trim() || null,
          })),
        contactsUrgence: b.contactsUrgence
          .filter((c) => c.nomComplet.trim())
          .map((c) => ({
            nomComplet: c.nomComplet.trim(),
            lien: c.lien.trim() || null,
            telephone: c.telephone.trim() || null,
          })),
        personnesAutorisees: b.personnesAutorisees
          .filter((p) => p.nomComplet.trim())
          .map((p) => ({
            nomComplet: p.nomComplet.trim(),
            lien: p.lien.trim() || null,
            telephone: p.telephone.trim() || null,
          })),
      })
      .subscribe({
      next: () => {
        this.enregistrement.set(false);
        this.toast.success('Vos corrections ont été transmises à l’école.');
        this.dossierAccess.invalidate();
        this.ouvrir(d.id);
      },
        error: (e: { error?: { message?: string } }) => {
          this.enregistrement.set(false);
          this.toast.error(messageErreurApi(e, 'Vos corrections n’ont pas pu être enregistrées.'));
        },
      });
  }

  // ── Lecture de l'état ──────────────────────────────────────────────

  readonly arc = computed(() => ((this.completude()?.score ?? 0) / 100) * CIRCONFERENCE);

  /** Rouge réservé à ce qui bloque : un dossier jeune n'est pas alarmant. */
  readonly ton = computed(() => {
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
      return `${c.bloquants} point${c.bloquants > 1 ? 's' : ''} à régler avant l’inscription`;
    }
    return `${c.manquants.length} point${c.manquants.length > 1 ? 's' : ''} à compléter`;
  });

  /** Le versement attendu, mis en avant : c'est le geste le plus utile. */
  readonly versementAttendu = computed(() => !this.dossier()?.financier.premierVersement);

  /** Pièces non terminées : affichées pour informer la famille. */
  readonly piecesAFournir = computed(() =>
    (this.dossier()?.pieces ?? []).filter((p) => p.statut !== 'VALIDEE' && p.statut !== 'REPORTEE'),
  );

  /** Seules les pièces ATTENDUES sont réellement actionnables par le parent. */
  readonly piecesAEnvoyer = computed(() =>
    (this.dossier()?.pieces ?? []).filter((p) => p.statut === 'ATTENDUE'),
  );

  allerAuxPieces(): void {
    const d = this.dossier();
    if (!d) return;
    // Le dépôt de pièces depuis le téléphone existe déjà sur l'écran de suivi
    // public : on y renvoie avec le couple prérempli, plutôt que de le
    // réimplémenter ici. La route est indexée par slug d'école.
    const slug = this.auth.currentUser()?.ecoleSlug;
    if (!slug) {
      this.toast.error('Établissement introuvable dans votre session.');
      return;
    }
    void this.router.navigate(['/suivi-dossier', slug], {
      queryParams: {
        numeroDossier: d.numeroDossier,
        dateNaissance: d.enfant.dateNaissance,
      },
    });
  }

  // ── Upload justificatif de paiement ────────────────────────────────

  @ViewChild('inputJustificatif')
  private readonly inputJustificatif!: ElementRef<HTMLInputElement>;

  /** Vrai pendant l'envoi du justificatif. */
  readonly uploadEnCours = signal(false);
  /** Message de succès après dépôt du justificatif. */
  readonly uploadSucces = signal(false);
  /** Message d'erreur après échec du dépôt. */
  readonly uploadErreur = signal<string | null>(null);

  /** Ouvre le sélecteur de fichier natif. */
  ouvrirSelecteurFichier(): void {
    this.uploadSucces.set(false);
    this.uploadErreur.set(null);
    this.inputJustificatif.nativeElement.click();
  }

  /**
   * Envoie le fichier sélectionné au serveur.
   *
   * Formats acceptés : images (JPEG, PNG, WEBP) et PDF. Le serveur peut
   * renvoyer une erreur 400 si le format n'est pas supporté.
   */
  soumettreJustificatif(event: Event): void {
    const input = event.target as HTMLInputElement;
    const fichier = input.files?.[0];
    if (!fichier) return;

    const d = this.dossier();
    if (!d) return;

    this.uploadEnCours.set(true);
    this.uploadSucces.set(false);
    this.uploadErreur.set(null);

    this.api.uploaderJustificatifVersement(d.id, fichier).subscribe({
      next: () => {
        this.uploadEnCours.set(false);
        this.uploadSucces.set(true);
        input.value = '';
        this.toast.success(
          'Votre justificatif a bien été transmis. La direction le vérifiera et enregistrera le versement.',
        );
      },
      error: (e: { error?: { message?: string } }) => {
        this.uploadEnCours.set(false);
        this.uploadErreur.set(
          messageErreurApi(
            e,
            'Le fichier n’a pas pu être envoyé. Vérifiez sa taille (max 10 Mo) et réessayez.',
          ),
        );
        input.value = '';
      },
    });
  }
}

interface ContactBrouillon {
  nomComplet: string;
  lien: string;
  telephone: string;
}

interface BrouillonFamille {
  villeNaissance: string;
  paysNaissance: string;
  nationalite: string;
  responsables: Array<{
    type: string;
    prenom: string;
    nom: string;
    telephone: string;
    email: string;
    /** Déclaré à l'instant : son identité est saisissable, pas celle des autres. */
    nouveau?: boolean;
  }>;
  contactsUrgence: ContactBrouillon[];
  personnesAutorisees: ContactBrouillon[];
}

/** Résumé dérivé d'un détail — évite un aller-retour après rattachement. */
function resumerPour(d: DossierFamille): DossierFamilleResume {
  return {
    id: d.id,
    numeroDossier: d.numeroDossier,
    anneeScol: d.anneeScol,
    typeDemande: d.typeDemande,
    niveauDemande: d.niveauDemande,
    statut: d.statut,
    motifDecision: d.motifDecision,
    enfantNomComplet: `${d.enfant.prenom} ${d.enfant.nom}`.trim(),
    premierVersementRecu: !!d.financier.premierVersement,
    inscrit: d.inscrit,
    misAJourLe: d.misAJourLe,
  };
}
