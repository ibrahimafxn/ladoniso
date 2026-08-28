import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  CreateInscriptionPayload,
  InscriptionNiveau,
  InscriptionsPubliquesApiService,
} from '../../core/services/inscriptions-publiques-api.service';
import {
  NIVEAUX_ORDONNES,
  estNiveauCreche,
  estNiveauPetiteEnfance,
  libelleNiveau,
  niveauDepuisDateNaissance,
} from './inscription-ladoniso.rules';

import {
  LONGUEURS_MAX,
  estDateNaissanceValide,
  estEmailValide,
  estTelephoneValide,
} from '../../core/model/saisie-famille';
import { AuthService } from '../../core/auth/auth.service';

type FormModel = CreateInscriptionPayload;

interface BrouillonFratrie {
  localId: string;
  idempotencyKey: string;
  form: FormModel;
  piece: File | null;
  pieceNom: string | null;
  pieceEnvoyee: boolean | null;
}

interface InscriptionConfirmee {
  prenom: string;
  nom: string;
  niveau: string;
  numeroDossier: string;
  pieceNom: string | null;
  pieceEnvoyee: boolean | null;
}

@Component({
  selector: 'app-inscription-ladoniso',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './inscription-ladoniso.component.html',
  styleUrl: './inscription-ladoniso.component.scss',
})
export class InscriptionLadonisoComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(InscriptionsPubliquesApiService);
  readonly auth = inject(AuthService);

  /**
   * Bornes de saisie, exposées au gabarit : le navigateur empêche le dépassement
   * au lieu de le laisser partir et revenir en 400.
   */
  readonly longueurs = LONGUEURS_MAX;

  /** Pays pré-remplis : Afrique de l'Ouest en priorité, puis courants. */
  readonly listePays: string[] = [
    'Mali',
    'Côte d\'Ivoire',
    'Sénégal',
    'Guinée',
    'Burkina Faso',
    'Niger',
    'Togo',
    'Bénin',
    'Ghana',
    'Mauritanie',
    'Gambie',
    'Sierra Leone',
    'Liberia',
    'Cap-Vert',
    'Guinée-Bissau',
    'Nigeria',
    'Cameroun',
    'Gabon',
    'Congo',
    'RD Congo',
    'Tchad',
    'Centrafrique',
    'Maroc',
    'Algérie',
    'Tunisie',
    'France',
    'Belgique',
    'Canada',
    'Suisse',
    'États-Unis',
    'Autre',
  ];

  /** Nationalités alignées sur la liste des pays. */
  readonly listeNationalites: string[] = [
    'Malienne',
    'Ivoirienne',
    'Sénégalaise',
    'Guinéenne',
    'Burkinabè',
    'Nigérienne',
    'Togolaise',
    'Béninoise',
    'Ghanéenne',
    'Mauritanienne',
    'Gambienne',
    'Sierra-Léonaise',
    'Libérienne',
    'Cap-Verdienne',
    'Bissau-Guinéenne',
    'Nigériane',
    'Camerounaise',
    'Gabonaise',
    'Congolaise',
    'Congolaise (RDC)',
    'Tchadienne',
    'Centrafricaine',
    'Marocaine',
    'Algérienne',
    'Tunisienne',
    'Française',
    'Belge',
    'Canadienne',
    'Suisse',
    'Américaine',
    'Autre',
  ];

  readonly slug =
    this.route.snapshot.paramMap.get('schoolSlug') ??
    this.route.snapshot.paramMap.get('slug') ??
    this.route.parent?.snapshot.paramMap.get('schoolSlug') ??
    this.route.parent?.snapshot.paramMap.get('slug') ??
    'ladoniso';
  readonly loading = signal(false);
  readonly submitted = signal(false);
  readonly error = signal<string | null>(null);
  readonly confirmation = signal<string | null>(null);

  /**
   * Campagne servie par l'école. Elle donne l'année — dont dépend l'âge
   * attendu à chaque niveau — et la liste des niveaux réellement ouverts.
   */
  readonly anneeScol = signal<string | null>(null);
  readonly niveauxOuverts = signal<string[]>([]);
  readonly inscriptionOuverte = signal(true);
  readonly campagneIndisponible = signal(false);
  readonly campagneChargee = computed(() => this.anneeScol() !== null);

  /** Numéro de dossier rendu par le serveur, à conserver par la famille. */
  readonly numeroDossier = signal<string | null>(null);

  readonly form = signal<FormModel>(this.emptyForm());

  private readonly idempotencyFratrieKey = this.genererCleIdempotence();

  readonly limiteEnfantsFratrie = 6;
  readonly enfantActifIndex = signal(0);
  readonly brouillonsFratrie = signal<BrouillonFratrie[]>([]);
  readonly inscriptionsConfirmees = signal<InscriptionConfirmee[]>([]);

  readonly estParentConnecte = computed(() =>
    (this.auth.currentUser()?.roles ?? []).includes('PARENT'),
  );
  readonly nombreEnfants = computed(() => this.brouillonsFratrie().length);
  readonly peutAjouterEnfant = computed(
    () =>
      this.estParentConnecte() &&
      this.nombreEnfants() < this.limiteEnfantsFratrie &&
      !this.submitted(),
  );

  /**
   * Niveaux proposés à la famille : tous ceux de l'école, moins ceux que la
   * campagne ferme. Une liste vide côté campagne signifie « tous ouverts ».
   */
  readonly niveaux = computed<Array<{ value: InscriptionNiveau; label: string }>>(() => {
    const annee = this.anneeScol();
    if (!annee) return [];
    const ouverts = this.niveauxOuverts();
    return NIVEAUX_ORDONNES.filter(
      (niveau) => ouverts.length === 0 || ouverts.includes(niveau),
    ).map((value) => ({ value, label: libelleNiveau(value, annee) }));
  });

  /**
   * Le niveau choisi commande le reste du formulaire : c'est lui, et non un
   * parcours choisi en amont, qui décide si les habitudes de crèche sont
   * demandées ou si la demi-journée sans cantine bébé est proposée.
   */
  readonly niveauChoisi = computed(() => this.form().niveauDemande);
  readonly isCreche = computed(() => estNiveauCreche(this.niveauChoisi()));
  readonly isPetiteEnfance = computed(() => estNiveauPetiteEnfance(this.niveauChoisi()));

  /**
   * Niveau que suggère la date de naissance.
   *
   * Ce n'est qu'un INDICE : un redoublement ou une dérogation le contredisent
   * légitimement, et le dépôt n'est jamais bloqué pour cette raison. La
   * famille est simplement prévenue avant d'envoyer, et la direction tranche
   * à l'instruction.
   */
  readonly niveauSuggere = computed<InscriptionNiveau | null>(() => {
    const annee = this.anneeScol();
    const naissance = this.form().enfant.dateNaissance;
    if (!annee || !naissance) return null;
    return niveauDepuisDateNaissance(naissance, annee);
  });

  readonly ecartNiveauSuggere = computed(() => {
    const suggere = this.niveauSuggere();
    const choisi = this.niveauChoisi();
    if (!suggere || !choisi || suggere === choisi) return null;
    return libelleNiveau(suggere, this.anneeScol() ?? '');
  });

  readonly champsObligatoiresManquants = computed(() =>
    this.getChampsObligatoiresManquants(this.form()),
  );
  readonly formValide = computed(() => this.isValid(this.form()));

  /** Jauge de complétude progressive en % (0 à 100%). */
  readonly scoreCompletude = computed<number>(() => {
    const f = this.form();

    // Une jauge ne doit jamais contredire la vraie règle de validation.
    if (this.isValid(f)) return 100;

    const hasText = (v: unknown) => typeof v === 'string' && v.trim().length > 0;
    let points = 0;

    // 1. Classe demandée (15 pts)
    if (hasText(f.niveauDemande)) points += 15;

    // 2. Enfant (35 pts)
    if (hasText(f.enfant.prenom)) points += 7;
    if (hasText(f.enfant.nom)) points += 7;
    if (hasText(f.enfant.dateNaissance) && estDateNaissanceValide(f.enfant.dateNaissance))
      points += 7;
    if (hasText(f.enfant.villeNaissance)) points += 5;
    if (hasText(f.enfant.paysNaissance)) points += 5;
    if (hasText(f.enfant.nationalite)) points += 4;

    // 3. Parents (25 pts)
    if (hasText(f.parents.mere.prenom) && hasText(f.parents.mere.nom)) points += 12;
    if (hasText(f.parents.mere.telephone) && estTelephoneValide(f.parents.mere.telephone!))
      points += 13;

    // 4. Contacts d'urgence (15 pts)
    const urgenceValide = f.contactsUrgence.some(
      (c) => hasText(c.nomComplet) && hasText(c.telephone) && estTelephoneValide(c.telephone!),
    );
    if (urgenceValide) points += 15;

    // 5. Pièce jointe ou Habitudes (10 pts)
    if (this.pieceIdentiteNom() || (f.creche && Object.values(f.creche).some((v) => hasText(v)))) {
      points += 10;
    }

    return Math.min(99, points);
  });

  /** Défilement doux et ciblé vers le premier champ requis manquant (mobile-first). */
  scrollVersPremierChampManquant(): void {
    const f = this.form();
    const hasText = (v: unknown) => typeof v === 'string' && v.trim().length > 0;

    let targetId = '';
    if (!hasText(f.niveauDemande)) targetId = 'champ-niveauDemande';
    else if (!hasText(f.enfant.prenom)) targetId = 'champ-enfantPrenom';
    else if (!hasText(f.enfant.nom)) targetId = 'champ-enfantNom';
    else if (!hasText(f.enfant.dateNaissance) || !estDateNaissanceValide(f.enfant.dateNaissance))
      targetId = 'champ-dateNaissance';
    else if (!hasText(f.enfant.villeNaissance)) targetId = 'champ-villeNaissance';
    else if (!hasText(f.enfant.paysNaissance)) targetId = 'champ-paysNaissance';
    else if (!hasText(f.enfant.nationalite)) targetId = 'champ-nationalite';
    else if (!this.peutIgnorerPere(f) && !hasText(f.parents.pere.prenom))
      targetId = 'champ-perePrenom';
    else if (!this.peutIgnorerPere(f) && !hasText(f.parents.pere.nom)) targetId = 'champ-pereNom';
    else if (
      !this.peutIgnorerPere(f) &&
      (!hasText(f.parents.pere.telephone) || !estTelephoneValide(f.parents.pere.telephone!))
    )
      targetId = 'champ-pereTelephone';
    else if (!this.peutIgnorerMere(f) && !hasText(f.parents.mere.prenom))
      targetId = 'champ-merePrenom';
    else if (!this.peutIgnorerMere(f) && !hasText(f.parents.mere.nom)) targetId = 'champ-mereNom';
    else if (
      !this.peutIgnorerMere(f) &&
      (!hasText(f.parents.mere.telephone) || !estTelephoneValide(f.parents.mere.telephone!))
    )
      targetId = 'champ-mereTelephone';

    if (targetId) {
      const el = document.getElementById(targetId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.focus();
        el.classList.add('re-input--highlight');
        setTimeout(() => el.classList.remove('re-input--highlight'), 2000);
      }
    }
  }

  constructor() {
    this.brouillonsFratrie.set([this.creerBrouillon(this.form())]);
    this.chargerCampagne();
  }

  /** La campagne conditionne les niveaux proposés : elle vient avant tout. */
  private chargerCampagne(): void {
    this.api.campagne(this.slug).subscribe({
      next: (campagne) => {
        this.anneeScol.set(campagne.anneeScol);
        this.niveauxOuverts.set(campagne.niveauxOuverts ?? []);
        // Une école peut n'ouvrir que les réinscriptions. Le portail ne dépose
        // que des premières inscriptions : autant le dire tout de suite plutôt
        // que de laisser remplir un dossier qui sera refusé.
        const types = campagne.typesDemandeOuverts ?? [];
        this.inscriptionOuverte.set(types.length === 0 || types.includes('INSCRIPTION'));
        this.campagneIndisponible.set(false);
      },
      error: () => {
        this.campagneIndisponible.set(true);
        this.error.set(
          'Les inscriptions ne sont pas ouvertes pour le moment. Merci de contacter l’école.',
        );
      },
    });
  }

  private genererCleIdempotence(): string {
    const c = globalThis.crypto;
    return typeof c?.randomUUID === 'function'
      ? c.randomUUID()
      : `dossier-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  libelleBrouillon(brouillon: BrouillonFratrie, index: number): string {
    const form = index === this.enfantActifIndex() ? this.form() : brouillon.form;
    const nom = `${form.enfant.prenom ?? ''} ${form.enfant.nom ?? ''}`.trim();
    return nom || `Enfant ${index + 1}`;
  }

  classeBrouillon(brouillon: BrouillonFratrie, index: number): string {
    const form = index === this.enfantActifIndex() ? this.form() : brouillon.form;
    return form.niveauDemande
      ? libelleNiveau(form.niveauDemande, this.anneeScol() ?? '')
      : 'Classe à choisir';
  }

  brouillonValide(brouillon: BrouillonFratrie, index: number): boolean {
    const form = index === this.enfantActifIndex() ? this.form() : brouillon.form;
    return this.isValid(form);
  }

  ajouterEnfant(): void {
    if (!this.estParentConnecte()) {
      this.error.set(
        'Pour inscrire plusieurs enfants ensemble, connectez-vous à votre espace parent.',
      );
      return;
    }
    if (!this.peutAjouterEnfant()) return;

    this.sauvegarderEnfantActif();
    const nouveauForm = this.appliquerInfosFamille(this.emptyForm(), this.form());
    const nouveau = this.creerBrouillon(nouveauForm);

    this.brouillonsFratrie.update((liste) => [...liste, nouveau]);
    this.enfantActifIndex.set(this.brouillonsFratrie().length - 1);
    this.chargerBrouillon(nouveau);
    this.error.set(null);
  }

  selectionnerEnfant(index: number): void {
    const liste = this.brouillonsFratrie();
    if (index < 0 || index >= liste.length || index === this.enfantActifIndex()) {
      return;
    }

    this.sauvegarderEnfantActif();
    this.enfantActifIndex.set(index);
    this.chargerBrouillon(this.brouillonsFratrie()[index]);
    this.error.set(null);
  }

  retirerEnfant(index: number): void {
    if (this.brouillonsFratrie().length <= 1) return;
    if (index < 0 || index >= this.brouillonsFratrie().length) return;

    this.sauvegarderEnfantActif();
    const actif = this.enfantActifIndex();
    const restant = this.brouillonsFratrie().filter((_, i) => i !== index);

    let prochain = actif;
    if (index < actif) prochain = actif - 1;
    else if (index === actif) prochain = Math.min(actif, restant.length - 1);

    this.brouillonsFratrie.set(restant);
    this.enfantActifIndex.set(prochain);
    this.chargerBrouillon(restant[prochain]);
    this.error.set(null);
  }

  private creerBrouillon(form: FormModel): BrouillonFratrie {
    return {
      localId: this.genererCleIdempotence(),
      idempotencyKey: this.genererCleIdempotence(),
      form: this.cloneForm(form),
      piece: null,
      pieceNom: null,
      pieceEnvoyee: null,
    };
  }

  private appliquerInfosFamille(cible: FormModel, source: FormModel): FormModel {
    return {
      ...cible,
      parents: this.cloneForm(source.parents),
      pereNonRenseigne: source.pereNonRenseigne,
      mereNonRenseignee: source.mereNonRenseignee,
      contactsUrgence: this.cloneForm(source.contactsUrgence),
    };
  }

  private sauvegarderEnfantActif(): void {
    const index = this.enfantActifIndex();
    const courant = this.cloneForm(this.form());

    this.brouillonsFratrie.update((liste) =>
      liste.map((brouillon, i) => {
        if (i === index) {
          return {
            ...brouillon,
            form: courant,
            piece: this.pieceIdentite,
            pieceNom: this.pieceIdentiteNom(),
            pieceEnvoyee: this.pieceIdentiteEnvoyee(),
          };
        }

        return {
          ...brouillon,
          form: this.appliquerInfosFamille(brouillon.form, courant),
        };
      }),
    );
  }

  private chargerBrouillon(brouillon: BrouillonFratrie): void {
    this.form.set(this.cloneForm(brouillon.form));
    this.pieceIdentite = brouillon.piece;
    this.pieceIdentiteNom.set(brouillon.pieceNom);
    this.pieceIdentiteEnvoyee.set(brouillon.pieceEnvoyee);
    this.pieceIdentiteErreur.set(null);
  }

  private normaliserPayload(formulaire: FormModel, idempotencyKey: string): FormModel {
    return {
      ...this.cloneForm(formulaire),
      pereNonRenseigne: this.peutIgnorerPere(formulaire) ? true : formulaire.pereNonRenseigne,
      mereNonRenseignee: this.peutIgnorerMere(formulaire) ? true : formulaire.mereNonRenseignee,
      idempotencyKey,
    };
  }

  update(path: string, value: unknown): void {
    const next = this.cloneForm(this.form()) as unknown as Record<string, unknown>;
    const keys = path.split('.');
    let cursor = next;
    for (const key of keys.slice(0, -1)) {
      cursor = cursor[key] as Record<string, unknown>;
    }
    cursor[keys[keys.length - 1]] = value;
    this.form.set(next as unknown as FormModel);

    // Un champ corrigé à la main n'appartient plus au préremplissage : il ne
    // doit pas être effacé si la famille change ensuite de qualité.
    this.champsPreremplis.delete(path);

    // Changer de niveau fait apparaître ou disparaître le bloc crèche, et
    // peut invalider la formule horaire réservée aux bébés.
    if (path === 'niveauDemande') this.adapterAuNiveau();
  }

  /**
   * Aligne les champs propres au niveau après un changement.
   *
   * Sans cela, un parent qui corrige « NIDO » en « CP » enverrait encore des
   * habitudes de biberon et une formule « journée sans cantine bébé ».
   */
  private adapterAuNiveau(): void {
    const petiteEnfance = this.isPetiteEnfance();
    const creche = this.isCreche();
    this.form.update((current) => ({
      ...current,
      creche: petiteEnfance ? (current.creche ?? this.crecheParDefaut()) : undefined,
      formuleHoraire:
        !creche && current.formuleHoraire === 'journee_complete_sans_cantine_bebe'
          ? 'journee_complete_cantine'
          : current.formuleHoraire,
    }));
  }

  // ── Préremplissage depuis le compte connecté ───────────────────────

  /**
   * Qualité déclarée par la personne qui remplit le dossier.
   *
   * Le compte ne dit pas QUI il est : un jeton parent porte un prénom, un nom
   * et une adresse, jamais un lien de parenté. Préremplir le bloc « père »
   * sans demander inscrirait une mère comme père dans le registre de l'école,
   * silencieusement — et ce registre sert ensuite à autoriser les retraits.
   */
  readonly qualiteDeclarant = signal<'pere' | 'mere' | 'autre' | null>(null);

  /**
   * Chemins effectivement posés par le préremplissage.
   *
   * Le nettoyage ne peut PAS se faire par comparaison de valeurs : dans une
   * famille, la mère porte très souvent le même nom que le titulaire du
   * compte. Un parent qui avait tapé « Coulibaly » à la main pour la mère, puis
   * cliquait « Père », voyait ce nom effacé parce qu'il ressemblait au sien.
   */
  private champsPreremplis = new Set<string>();

  /** Le préremplissage n'a de sens que si un compte porte les valeurs. */
  readonly peutPreremplir = computed(() => {
    const u = this.auth.currentUser();
    return !!u && (!!u.prenom || !!u.nom || !!u.email);
  });

  readonly afficherBlocPere = computed(
    () => this.qualiteDeclarant() === 'autre' || !this.peutIgnorerPere(this.form()),
  );
  readonly afficherBlocMere = computed(
    () => this.qualiteDeclarant() === 'autre' || !this.peutIgnorerMere(this.form()),
  );

  choisirQualite(qualite: 'pere' | 'mere' | 'autre'): void {
    this.qualiteDeclarant.set(qualite);
    const compte = this.auth.currentUser();
    if (!compte) return;

    const valeurs = {
      prenom: compte.prenom ?? '',
      nom: compte.nom ?? '',
      telephone: compte.telephone ?? '',
      email: compte.email ?? '',
    };

    this.form.update((current) => {
      const parents = {
        pere: { ...current.parents.pere },
        mere: { ...current.parents.mere },
      };
      const champsParent = ['prenom', 'nom', 'telephone', 'email'] as const;
      const contientSaisieManuelle = (bloc: 'pere' | 'mere') =>
        champsParent.some((champ) => {
          const chemin = `parents.${bloc}.${champ}`;
          return !!parents[bloc][champ]?.trim() && !this.champsPreremplis.has(chemin);
        });
      const cibleContientSaisieManuelle =
        (qualite === 'pere' || qualite === 'mere') && contientSaisieManuelle(qualite);
      const autreContientSaisieManuelle =
        qualite === 'pere'
          ? contientSaisieManuelle('mere')
          : qualite === 'mere'
            ? contientSaisieManuelle('pere')
            : contientSaisieManuelle('pere') || contientSaisieManuelle('mere');
      const rendreBlocManuel = (bloc: 'pere' | 'mere') => {
        for (const champ of champsParent) {
          this.champsPreremplis.delete(`parents.${bloc}.${champ}`);
        }
      };
      const effacerBlocPreRempli = (bloc: 'pere' | 'mere') => {
        for (const champ of champsParent) {
          const chemin = `parents.${bloc}.${champ}`;
          if (this.champsPreremplis.has(chemin)) {
            parents[bloc][champ] = '';
            this.champsPreremplis.delete(chemin);
          }
        }
      };

      /*
       * Tant qu'aucun parent n'a été saisi à la main, le bouton Père/Mère sert
       * à corriger la qualité du titulaire du compte. Dès qu'un parent existe,
       * le clic sert surtout à naviguer dans le formulaire : on ne déplace plus
       * les coordonnées d'un parent vers l'autre.
       */
      for (const bloc of ['pere', 'mere'] as const) {
        if (contientSaisieManuelle(bloc)) {
          rendreBlocManuel(bloc);
        } else if (bloc !== qualite) {
          effacerBlocPreRempli(bloc);
        }
      }

      if (
        (qualite === 'pere' || qualite === 'mere') &&
        (cibleContientSaisieManuelle || !autreContientSaisieManuelle)
      ) {
        for (const champ of champsParent) {
          const chemin = `parents.${qualite}.${champ}`;
          if (!parents[qualite][champ] && valeurs[champ]) {
            parents[qualite][champ] = valeurs[champ];
            this.champsPreremplis.add(chemin);
          }
        }
      }

      return { ...current, parents };
    });
  }

  /** Ajoute une ligne de contact d'urgence, à la demande de la famille. */
  ajouterContactUrgence(): void {
    this.form.update((current) => ({
      ...current,
      contactsUrgence: [...current.contactsUrgence, { nomComplet: '', lien: '', telephone: '' }],
    }));
  }

  retirerContactUrgence(index: number): void {
    this.form.update((current) => ({
      ...current,
      contactsUrgence: current.contactsUrgence.filter((_, i) => i !== index),
    }));
  }

  /**
   * Extrait d'acte de naissance de l'enfant, joint au formulaire.
   *
   * Le dépôt d'une pièce exige le numéro de dossier et la date de naissance —
   * autrement dit un dossier qui existe déjà. Le fichier est donc gardé en
   * mémoire et envoyé JUSTE APRÈS la création, de façon invisible pour la
   * famille : pour elle, il fait partie du formulaire.
   */
  private static readonly TAILLE_MAX_PIECE = 8 * 1024 * 1024;
  private static readonly TYPES_PIECE_AUTORISES = new Set([
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/heic',
    'image/heif',
    'application/pdf',
  ]);

  private pieceIdentite: File | null = null;
  readonly pieceIdentiteNom = signal<string | null>(null);
  readonly pieceIdentiteEnvoyee = signal<boolean | null>(null);
  readonly pieceIdentiteErreur = signal<string | null>(null);

  choisirPieceIdentite(evenement: Event): void {
    const champ = evenement.target as HTMLInputElement;
    const fichier = champ.files?.[0] ?? null;

    this.pieceIdentiteErreur.set(null);
    this.pieceIdentiteEnvoyee.set(null);

    if (!fichier) {
      this.pieceIdentite = null;
      this.pieceIdentiteNom.set(null);
      return;
    }

    if (!InscriptionLadonisoComponent.TYPES_PIECE_AUTORISES.has(fichier.type)) {
      this.pieceIdentite = null;
      this.pieceIdentiteNom.set(null);
      this.pieceIdentiteErreur.set(
        'Format non accepté. Utilisez JPEG, PNG, WebP, HEIC/HEIF ou PDF.',
      );
      champ.value = '';
      return;
    }

    if (fichier.size > InscriptionLadonisoComponent.TAILLE_MAX_PIECE) {
      this.pieceIdentite = null;
      this.pieceIdentiteNom.set(null);
      this.pieceIdentiteErreur.set('Le fichier dépasse la taille maximale de 8 Mo.');
      champ.value = '';
      return;
    }

    this.pieceIdentite = fichier;
    this.pieceIdentiteNom.set(fichier.name);
  }

  retirerPieceIdentite(): void {
    this.pieceIdentite = null;
    this.pieceIdentiteNom.set(null);
    this.pieceIdentiteEnvoyee.set(null);
    this.pieceIdentiteErreur.set(null);
  }

  submit(): void {
    this.sauvegarderEnfantActif();
    const brouillons = this.brouillonsFratrie();

    const premierInvalide = brouillons.findIndex((brouillon) => !this.isValid(brouillon.form));
    if (premierInvalide >= 0) {
      if (premierInvalide !== this.enfantActifIndex()) {
        this.enfantActifIndex.set(premierInvalide);
        this.chargerBrouillon(brouillons[premierInvalide]);
      }
      this.error.set(
        `Le dossier de ${this.libelleBrouillon(
          brouillons[premierInvalide],
          premierInvalide,
        )} n'est pas encore complet.`,
      );
      this.scrollVersPremierChampManquant();
      return;
    }

    const payloads = brouillons.map((brouillon) =>
      this.normaliserPayload(brouillon.form, brouillon.idempotencyKey),
    );

    this.loading.set(true);
    this.error.set(null);

    if (payloads.length > 1) {
      if (!this.estParentConnecte()) {
        this.loading.set(false);
        this.error.set('L’inscription groupée est réservée à l’espace parent connecté.');
        return;
      }

      this.api
        .submitFratrieConnecte(this.slug, {
          idempotencyKey: this.idempotencyFratrieKey,
          dossiers: payloads,
        })
        .subscribe({
          next: (reponse) => {
            this.inscriptionsConfirmees.set(
              reponse.dossiers.map((dossier, index) => ({
                prenom: brouillons[index].form.enfant.prenom,
                nom: brouillons[index].form.enfant.nom,
                niveau: brouillons[index].form.niveauDemande,
                numeroDossier: dossier.numeroDossier,
                pieceNom: brouillons[index].pieceNom,
                pieceEnvoyee: null,
              })),
            );
            this.numeroDossier.set(reponse.dossiers[0]?.numeroDossier ?? null);
            this.confirmation.set(
              `${reponse.dossiers.length} dossiers ont bien été transmis à l’école.`,
            );
            this.submitted.set(true);
            this.loading.set(false);

            reponse.dossiers.forEach((dossier, index) => {
              const brouillon = brouillons[index];
              if (!brouillon.piece) return;

              this.envoyerPieceIdentite(dossier.numeroDossier, {
                fichier: brouillon.piece,
                dateNaissance: brouillon.form.enfant.dateNaissance,
                onEtat: (pieceEnvoyee) => {
                  this.inscriptionsConfirmees.update((liste) =>
                    liste.map((confirmation, i) =>
                      i === index ? { ...confirmation, pieceEnvoyee } : confirmation,
                    ),
                  );
                },
              });
            });
          },
          error: (reponse: { error?: { message?: string } }) => {
            this.error.set(
              reponse?.error?.message ??
                "Les dossiers n'ont pas pu être envoyés. Vérifiez les champs puis réessayez.",
            );
            this.loading.set(false);
          },
        });

      return;
    }

    const payload = payloads[0];
    const envoi = this.estParentConnecte()
      ? this.api.submitConnecte(this.slug, payload)
      : this.api.submit(this.slug, payload);

    envoi.subscribe({
      next: (res) => {
        this.numeroDossier.set(res.numeroDossier);
        this.confirmation.set(res.message);
        this.inscriptionsConfirmees.set([
          {
            prenom: brouillons[0].form.enfant.prenom,
            nom: brouillons[0].form.enfant.nom,
            niveau: brouillons[0].form.niveauDemande,
            numeroDossier: res.numeroDossier,
            pieceNom: brouillons[0].pieceNom,
            pieceEnvoyee: null,
          },
        ]);
        this.submitted.set(true);
        this.loading.set(false);
        this.envoyerPieceIdentite(res.numeroDossier);
      },
      error: (reponse: { error?: { message?: string } }) => {
        this.error.set(
          reponse?.error?.message ??
            "Le dossier n'a pas pu être envoyé. Vérifiez les champs puis réessayez.",
        );
        this.loading.set(false);
      },
    });
  }

  /**
   * Envoie la pièce jointe au formulaire, une fois le dossier créé.
   *
   * Volontairement APRÈS la confirmation et sans bloquer : le dossier est
   * enregistré, la famille tient son numéro. Un échec ici ne doit rien
   * remettre en cause — le document reste déposable depuis l'écran de suivi,
   * et c'est ce que dit le message.
   */
  private envoyerPieceIdentite(
    numeroDossier: string,
    options: {
      fichier?: File | null;
      dateNaissance?: string;
      onEtat?: (envoyee: boolean) => void;
    } = {},
  ): void {
    const fichier = options.fichier ?? this.pieceIdentite;
    if (!fichier) return;

    const dateNaissance = options.dateNaissance ?? this.form().enfant.dateNaissance;
    const notifier =
      options.onEtat ?? ((envoyee: boolean) => this.pieceIdentiteEnvoyee.set(envoyee));

    this.api.suivi(this.slug, numeroDossier, dateNaissance).subscribe({
      next: (suivi) => {
        const acte = (suivi.pieces ?? []).find((piece) => piece.code === 'EXTRAIT_NAISSANCE');
        if (!acte) {
          notifier(false);
          return;
        }

        this.api
          .deposerPiece(this.slug, acte.id, { numeroDossier, dateNaissance }, fichier)
          .subscribe({
            next: () => notifier(true),
            error: () => notifier(false),
          });
      },
      error: () => notifier(false),
    });
  }

  private crecheParDefaut(): NonNullable<FormModel['creche']> {
    return {
      nombreBiberons: '',
      quantiteEauMl: '',
      regimesParticuliers: '',
      couches: 'non',
      toilettes: 'accompagne',
    };
  }

  private emptyForm(): FormModel {
    return {
      // Aucun niveau présélectionné : c'est le premier choix de la famille,
      // et un défaut arbitraire serait envoyé tel quel par distraction.
      niveauDemande: '' as InscriptionNiveau,
      formuleHoraire: 'journee_complete_cantine',
      enfant: {
        prenom: '',
        nom: '',
        dateNaissance: '',
        genre: 'Fille',
        villeNaissance: '',
        // Défauts de l'écrasante majorité des dossiers de l'école, tous deux
        // restant modifiables : ce n'est pas une déclaration à la place de la
        // famille, seulement une frappe en moins.
        paysNaissance: 'Mali',
        nationalite: 'Malienne',
      },
      parents: {
        pere: { prenom: '', nom: '', telephone: '', email: '' },
        mere: { prenom: '', nom: '', telephone: '', email: '' },
      },
      pereNonRenseigne: false,
      // Une seule ligne par défaut, désormais facultative.
      // La famille en ajoute autant qu'elle veut.
      contactsUrgence: [{ nomComplet: '', lien: '', telephone: '' }],
    };
  }

  private isValid(payload: FormModel): boolean {
    // Sans l'année de la campagne, aucun niveau n'est proposable : envoyer le
    // dossier ne ferait que provoquer un refus serveur.
    if (!this.campagneChargee() || !this.inscriptionOuverte()) return false;
    return this.getChampsObligatoiresManquants(payload).length === 0;
  }

  private getChampsObligatoiresManquants(payload: FormModel): string[] {
    const missing: string[] = [];
    const hasText = (value: unknown) => typeof value === 'string' && value.trim().length > 0;

    // La classe est le premier champ du formulaire : sans elle, rien d'autre
    // n'a de sens — ni les pièces attendues, ni le tarif, ni l'affectation.
    if (!hasText(payload.niveauDemande)) missing.push('classe demandée');
    if (!hasText(payload.enfant.prenom)) missing.push("prénom de l'enfant");
    if (!hasText(payload.enfant.nom)) missing.push("nom de l'enfant");
    if (!hasText(payload.enfant.dateNaissance)) missing.push('date de naissance');
    if (!hasText(payload.enfant.villeNaissance)) missing.push('ville de naissance');
    if (!hasText(payload.enfant.paysNaissance)) missing.push('pays de naissance');
    if (!hasText(payload.enfant.nationalite)) missing.push('nationalité');
    /*
     * Le père est exigé au même titre que la mère : trop de dossiers
     * arrivaient avec un seul parent joignable, faute d'avoir posé la question.
     * Côté écran, le choix Père/Mère limite la saisie au déclarant quand
     * l'autre bloc est vide ; un tuteur continue de renseigner les deux.
     */
    const pere = payload.parents.pere;
    if (!this.peutIgnorerPere(payload)) {
      if (!hasText(pere.prenom) || !hasText(pere.nom)) {
        missing.push('nom et prénom du père');
      }
      if (!hasText(pere.telephone)) missing.push('téléphone du père');
    }
    const mere = payload.parents.mere;
    if (!this.peutIgnorerMere(payload)) {
      if (!hasText(mere.prenom) || !hasText(mere.nom)) {
        missing.push('nom et prénom de la mère');
      }
      if (!hasText(mere.telephone)) missing.push('téléphone de la mère');
    }

    // ── Contrôles de fond ──────────────────────────────────────────────
    //
    // Le serveur les refait — la route est publique — mais laisser une
    // famille remplir toute la fiche pour se voir renvoyer un 400 sur un
    // numéro mal saisi est la meilleure façon de la faire abandonner.

    if (
      hasText(payload.enfant.dateNaissance) &&
      !estDateNaissanceValide(payload.enfant.dateNaissance)
    ) {
      missing.push('une date de naissance réelle et passée');
    }

    for (const [role, parent] of [
      ['de la mère', payload.parents.mere],
      ['du père', payload.parents.pere],
    ] as const) {
      if (hasText(parent.telephone) && !estTelephoneValide(parent.telephone!)) {
        missing.push(`un téléphone joignable ${role}`);
      }
      if (hasText(parent.email) && !estEmailValide(parent.email!)) {
        missing.push(`une adresse e-mail valide ${role}`);
      }
    }

    payload.contactsUrgence.forEach((c, i) => {
      if (hasText(c.telephone) && !estTelephoneValide(c.telephone!)) {
        missing.push(`un téléphone joignable pour la personne ${i + 1}`);
      }
    });

    return missing;
  }

  private peutIgnorerPere(payload: FormModel): boolean {
    return (
      this.qualiteDeclarant() === 'mere' && !this.responsableContientDonnees(payload.parents.pere)
    );
  }

  private peutIgnorerMere(payload: FormModel): boolean {
    return (
      this.qualiteDeclarant() === 'pere' && !this.responsableContientDonnees(payload.parents.mere)
    );
  }

  private responsableContientDonnees(parent?: Partial<FormModel['parents']['pere']>): boolean {
    return [parent?.prenom, parent?.nom, parent?.telephone, parent?.email].some(
      (value) => typeof value === 'string' && value.trim().length > 0,
    );
  }

  private cloneForm<T>(value: T): T {
    if (typeof structuredClone === 'function') {
      return structuredClone(value);
    }
    return JSON.parse(JSON.stringify(value)) as T;
  }
}
