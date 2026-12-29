import { niveauxCampagne } from '../../shared/utils/niveaux-inscription';
import { finalize, timeout, TimeoutError } from 'rxjs';
import { DossiersApiService } from '../../core/services/dossiers-api.service';
import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  CreateInscriptionPayload,
  EnfantReinscription,
  InscriptionNiveau,
  InscriptionsPubliquesApiService,
} from '../../core/services/inscriptions-publiques-api.service';
import {
  FamilleApiService,
  ParentProfile,
  TypeResponsable,
} from '../../core/services/famille-api.service';
import {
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
import { placeholderTelephonePourSlugOuPays } from '../../shared/utils/indicatifs-pays';

type FormModel = CreateInscriptionPayload;
type ParentForm = FormModel['parents']['pere'];

interface BrouillonFratrie {
  localId: string;
  idempotencyKey: string;
  form: FormModel;
  qualiteDeclarant: TypeResponsable | null;
  piece: File | null;
  preuve: File | null;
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
  private readonly familleApi = inject(FamilleApiService);
  private readonly dossiersApi = inject(DossiersApiService);
  readonly preuve = signal<File | null>(null);
  readonly erreurPreuve = signal('');
  readonly envoisPreuves = signal<Record<string, 'envoi' | 'recu' | 'erreur'>>({});
  readonly auth = inject(AuthService);

  readonly longueurs = LONGUEURS_MAX;

  readonly listePays: string[] = [
    'Mali',
    "Côte d'Ivoire",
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
    '';
  readonly loading = signal(false);
  readonly submitted = signal(false);
  readonly error = signal<string | null>(null);
  readonly confirmation = signal<string | null>(null);

  readonly anneeScol = signal<string | null>(null);
  readonly paysEcole = signal<string | null>(null);
  readonly niveauxOuverts = signal<string[]>([]);
  readonly cursusDeuxAns = signal<boolean | undefined>(undefined);
  readonly inscriptionOuverte = signal(true);
  readonly typesOuverts = signal<Array<'INSCRIPTION' | 'REINSCRIPTION'>>(['INSCRIPTION']);
  readonly typeDemande = signal<'INSCRIPTION' | 'REINSCRIPTION'>('INSCRIPTION');
  readonly enfantsReinscription = signal<EnfantReinscription[]>([]);
  readonly enfantReinscriptionId = signal('');
  readonly enfantsChargement = signal(false);
  private demandeEnfants = 0;
  readonly parcoursOuvert = computed(() => this.typesOuverts().includes(this.typeDemande()));

  choisirType(type: 'INSCRIPTION' | 'REINSCRIPTION'): void {
    if (!this.typesOuverts().includes(type) || this.loading()) return;
    if (this.brouillonsFratrie().length > 1) {
      this.error.set('Terminez les dossiers en cours avant de changer de démarche.');
      return;
    }
    this.typeDemande.set(type);
    this.enfantReinscriptionId.set('');
    this.error.set(null);
    if (type !== 'REINSCRIPTION') {
      this.demandeEnfants++;
      return;
    }
    if (!this.estParentConnecte()) {
      this.error.set('Connectez-vous avec votre compte parent pour réinscrire un enfant.');
      return;
    }
    const request = ++this.demandeEnfants;
    this.enfantsChargement.set(true);
    this.api.enfantsReinscription(this.slug).subscribe({
      next: (result) => {
        if (request !== this.demandeEnfants) return;
        this.enfantsReinscription.set(result.enfants);
        this.enfantsChargement.set(false);
      },
      error: () => {
        if (request !== this.demandeEnfants) return;
        this.enfantsChargement.set(false);
        this.error.set(
          'Impossible de charger les enfants rattachés à votre compte. Réessayez ou contactez l’école.',
        );
      },
    });
  }

  choisirEnfantReinscription(id: string): void {
    const enfant = this.enfantsReinscription().find((item) => item._id === id);
    this.enfantReinscriptionId.set(enfant?._id ?? '');
    if (!enfant) return;
    this.form.update((current) => ({
      ...current,
      enfant: {
        ...current.enfant,
        prenom: enfant.prenom,
        nom: enfant.nom,
        dateNaissance: enfant.dateNaissance,
        genre: enfant.genre,
        nationalite: enfant.nationalite || current.enfant.nationalite,
      },
    }));
  }
  readonly campagneIndisponible = signal(false);
  readonly campagneChargee = computed(() => this.anneeScol() !== null);
  readonly numeroDossier = signal<string | null>(null);
  readonly form = signal<FormModel>(this.emptyForm());

  /** Profil courant : source de valeur par défaut, jamais historique du dossier. */
  readonly profilParent = signal<ParentProfile | null>(null);
  readonly profilParentCharge = signal(false);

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

  readonly niveaux = computed<Array<{ value: InscriptionNiveau; label: string }>>(() => {
    const annee = this.anneeScol();
    if (!annee) return [];
    const ouverts = this.niveauxOuverts();
    return niveauxCampagne(ouverts).map(value => ({ value, label: libelleNiveau(value, annee, ouverts, this.cursusDeuxAns()) }));
  });

  readonly niveauChoisi = computed(() => this.form().niveauDemande);
  readonly isCreche = computed(() => estNiveauCreche(this.niveauChoisi()));
  readonly isPetiteEnfance = computed(() => estNiveauPetiteEnfance(this.niveauChoisi()));

  readonly niveauSuggere = computed<InscriptionNiveau | null>(() => {
    const annee = this.anneeScol();
    const naissance = this.form().enfant.dateNaissance;
    if (!annee || !naissance) return null;
    return niveauDepuisDateNaissance(naissance, annee, this.niveauxOuverts(), this.cursusDeuxAns());
  });

  readonly ecartNiveauSuggere = computed(() => {
    const suggere = this.niveauSuggere();
    const choisi = this.niveauChoisi();
    if (!suggere || !choisi || suggere === choisi) return null;
    return libelleNiveau(suggere, this.anneeScol() ?? '', this.niveauxOuverts(), this.cursusDeuxAns());
  });

  readonly champsObligatoiresManquants = computed(() =>
    this.getChampsObligatoiresManquants(this.form()),
  );
  readonly formValide = computed(() => this.isValid(this.form()));
  readonly placeholderTelephone = computed(() =>
    placeholderTelephonePourSlugOuPays(this.slug, this.paysEcole()),
  );

  readonly scoreCompletude = computed<number>(() => {
    const f = this.form();
    if (this.isValid(f)) return 100;

    const hasText = (v: unknown) => typeof v === 'string' && v.trim().length > 0;
    let points = 0;
    if (hasText(f.niveauDemande)) points += 15;
    if (hasText(f.enfant.prenom)) points += 7;
    if (hasText(f.enfant.nom)) points += 7;
    if (hasText(f.enfant.dateNaissance) && estDateNaissanceValide(f.enfant.dateNaissance))
      points += 7;
    if (hasText(f.enfant.villeNaissance)) points += 5;
    if (hasText(f.enfant.paysNaissance)) points += 5;
    if (hasText(f.enfant.nationalite)) points += 4;
    if (hasText(f.parents.mere.prenom) && hasText(f.parents.mere.nom)) points += 12;
    if (hasText(f.parents.mere.telephone) && estTelephoneValide(f.parents.mere.telephone!))
      points += 13;

    const urgenceValide = f.contactsUrgence.some(
      (c) => hasText(c.nomComplet) && hasText(c.telephone) && estTelephoneValide(c.telephone!),
    );
    if (urgenceValide) points += 15;
    if (this.pieceIdentiteNom() || (f.creche && Object.values(f.creche).some((v) => hasText(v)))) {
      points += 10;
    }
    return Math.min(99, points);
  });

  /**
   * Relation du compte pour L'ENFANT ACTIF. Elle est stockée dans chaque
   * brouillon : modifier « Père » en « Tuteur » pour un enfant ne change pas
   * les autres dossiers de la fratrie ni le profil permanent.
   */
  readonly qualiteDeclarant = signal<TypeResponsable | null>(null);
  readonly modifierLien = signal(false);
  private champsPreremplis = new Set<string>();

  readonly peutPreremplir = computed(() => {
    const profil = this.profilParent();
    if (profil?.prenom || profil?.nom || profil?.email || profil?.telephone) return true;
    const u = this.auth.currentUser();
    return !!u && (!!u.prenom || !!u.nom || !!u.email);
  });

  readonly afficherBlocPere = computed(
    () => this.qualiteDeclarant() === 'tuteur' || !this.peutIgnorerPere(this.form()),
  );
  readonly afficherBlocMere = computed(
    () => this.qualiteDeclarant() === 'tuteur' || !this.peutIgnorerMere(this.form()),
  );

  constructor() {
    this.brouillonsFratrie.set([this.creerBrouillon(this.form(), null)]);
    if (!this.slug) {
      this.campagneIndisponible.set(true);
      this.error.set('Ouvrez le portail de votre école pour vous inscrire.');
      return;
    }
    this.chargerCampagne();
    this.chargerProfilParent();
  }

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
    else if (this.estParentConnecte() && !f.qualiteDeclarant) targetId = 'champ-relation';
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

  private chargerCampagne(): void {
    this.api.campagne(this.slug).subscribe({
      next: (campagne) => {
        this.anneeScol.set(campagne.anneeScol);
        this.paysEcole.set(campagne.pays ?? null);
        this.niveauxOuverts.set(campagne.niveauxOuverts ?? []);
        this.cursusDeuxAns.set(campagne.cpEnDeuxAns);
        const types = campagne.typesDemandeOuverts ?? [];
        this.inscriptionOuverte.set(types.length === 0 || types.includes('INSCRIPTION'));
        this.typesOuverts.set(types.length ? types : ['INSCRIPTION', 'REINSCRIPTION']);
        const requested = this.route.snapshot.queryParamMap?.get('demande');
        if (
          this.estParentConnecte() &&
          (!this.inscriptionOuverte() || requested === 'REINSCRIPTION')
        )
          this.choisirType('REINSCRIPTION');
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

  /**
   * Charge le profil une fois. Une erreur (notamment ancien compte sans profil)
   * ne bloque jamais l'inscription : le formulaire manuel reste le repli.
   */
  private chargerProfilParent(): void {
    if (!this.estParentConnecte()) {
      this.profilParentCharge.set(true);
      return;
    }

    this.familleApi.getMyParentProfile().subscribe({
      next: (profil) => {
        this.profilParent.set(profil);
        this.profilParentCharge.set(true);
        if (profil.qualite && this.qualiteDeclarant() === null) {
          this.choisirQualite(profil.qualite);
          // Le premier brouillon est déjà créé dans le constructeur : on y
          // mémorise immédiatement la relation préremplie.
          this.brouillonsFratrie.update((liste) =>
            liste.map((brouillon, index) =>
              index === this.enfantActifIndex()
                ? {
                    ...brouillon,
                    form: this.cloneForm(this.form()),
                    qualiteDeclarant: profil.qualite,
                  }
                : brouillon,
            ),
          );
        }
      },
      error: () => this.profilParentCharge.set(true),
    });
  }

  libelleQualite(qualite: TypeResponsable | null | undefined): string {
    if (qualite === 'pere') return 'Père';
    if (qualite === 'mere') return 'Mère';
    if (qualite === 'tuteur') return 'Tuteur ou tutrice';
    return 'Responsable';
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
      ? libelleNiveau(form.niveauDemande, this.anneeScol() ?? '', this.niveauxOuverts(), this.cursusDeuxAns())
      : 'Classe à choisir';
  }

  brouillonValide(brouillon: BrouillonFratrie, index: number): boolean {
    const form = index === this.enfantActifIndex() ? this.form() : brouillon.form;
    return this.isValid(form);
  }

  ajouterEnfant(): void {
    if (this.typeDemande() === 'REINSCRIPTION') return;
    if (!this.estParentConnecte()) {
      this.error.set(
        'Pour inscrire plusieurs enfants ensemble, connectez-vous à votre espace parent.',
      );
      return;
    }
    if (!this.peutAjouterEnfant()) return;

    this.sauvegarderEnfantActif();
    const nouveauForm = this.appliquerInfosFamille(this.emptyForm(), this.form());
    // Chaque nouvel enfant repart de la relation HABITUELLE du profil. Une
    // correction faite uniquement pour l'enfant précédent ne se propage pas.
    const relationParDefaut = this.profilParent()?.qualite ?? this.qualiteDeclarant();
    const nouveau = this.creerBrouillon(nouveauForm, relationParDefaut);

    this.brouillonsFratrie.update((liste) => [...liste, nouveau]);
    this.enfantActifIndex.set(this.brouillonsFratrie().length - 1);
    this.chargerBrouillon(nouveau);
    if (relationParDefaut) this.choisirQualite(relationParDefaut);
    this.error.set(null);
  }

  selectionnerEnfant(index: number): void {
    const liste = this.brouillonsFratrie();
    if (index < 0 || index >= liste.length || index === this.enfantActifIndex()) return;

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

  private creerBrouillon(
    form: FormModel,
    qualiteDeclarant: TypeResponsable | null,
  ): BrouillonFratrie {
    return {
      localId: this.genererCleIdempotence(),
      idempotencyKey: this.genererCleIdempotence(),
      form: this.cloneForm(form),
      qualiteDeclarant,
      piece: null,
      preuve: null,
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
    const qualite = this.qualiteDeclarant();

    this.brouillonsFratrie.update((liste) =>
      liste.map((brouillon, i) => {
        if (i === index) {
          return {
            ...brouillon,
            form: courant,
            qualiteDeclarant: qualite,
            piece: this.pieceIdentite,
            preuve: this.preuve(),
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
    this.qualiteDeclarant.set(brouillon.qualiteDeclarant);
    this.modifierLien.set(false);
    this.preuve.set(brouillon.preuve);
    this.erreurPreuve.set('');
    this.pieceIdentite = brouillon.piece;
    this.pieceIdentiteNom.set(brouillon.pieceNom);
    this.pieceIdentiteEnvoyee.set(brouillon.pieceEnvoyee);
    this.pieceIdentiteErreur.set(null);
  }

  private normaliserPayload(
    formulaire: FormModel,
    idempotencyKey: string,
    qualiteDeclarant: TypeResponsable | null,
  ): FormModel {
    return {
      ...this.cloneForm(formulaire),
      qualiteDeclarant: qualiteDeclarant ?? undefined,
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
    this.champsPreremplis.delete(path);
    if (path === 'niveauDemande') this.adapterAuNiveau();
  }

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

  /**
   * Applique le profil à la relation choisie sans écraser une valeur saisie à
   * la main. Père, mère et tuteur suivent exactement le même contrat.
   */
  choisirQualite(qualite: TypeResponsable): void {
    this.qualiteDeclarant.set(qualite);
    this.modifierLien.set(false);
    const compte = this.auth.currentUser();
    const profil = this.profilParent();
    if (!compte && !profil) return;

    const valeurs: ParentForm = {
      prenom: profil?.prenom ?? compte?.prenom ?? '',
      nom: profil?.nom ?? compte?.nom ?? '',
      telephone: profil?.telephone ?? compte?.telephone ?? '',
      email: profil?.email ?? compte?.email ?? '',
      adresse: profil?.adresse ?? '',
      situationFamiliale: profil?.situationFamiliale ?? '',
      autoriteParentale: profil?.autoriteParentale ?? undefined,
    };

    this.form.update((current) => {
      const parents: FormModel['parents'] = {
        pere: { ...current.parents.pere },
        mere: { ...current.parents.mere },
        tuteur: { ...(current.parents.tuteur ?? this.parentVide()) },
      };
      const blocs: TypeResponsable[] = ['pere', 'mere', 'tuteur'];
      const champsParent: Array<keyof ParentForm> = [
        'prenom',
        'nom',
        'telephone',
        'email',
        'adresse',
        'situationFamiliale',
        'autoriteParentale',
      ];

      const bloc = (type: TypeResponsable): ParentForm =>
        (parents[type] ?? this.parentVide()) as ParentForm;
      const contientSaisieManuelle = (type: TypeResponsable) =>
        champsParent.some((champ) => {
          const chemin = `parents.${type}.${String(champ)}`;
          const valeur = bloc(type)[champ];
          const renseigne =
            typeof valeur === 'boolean'
              ? true
              : typeof valeur === 'string'
                ? valeur.trim().length > 0
                : valeur !== undefined && valeur !== null;
          return renseigne && !this.champsPreremplis.has(chemin);
        });

      const cibleContientSaisieManuelle = contientSaisieManuelle(qualite);
      const autreContientSaisieManuelle = blocs
        .filter((type) => type !== qualite)
        .some((type) => contientSaisieManuelle(type));

      for (const type of blocs) {
        if (contientSaisieManuelle(type)) {
          for (const champ of champsParent) {
            this.champsPreremplis.delete(`parents.${type}.${String(champ)}`);
          }
          continue;
        }
        if (type === qualite) continue;

        const cible = bloc(type);
        for (const champ of champsParent) {
          const chemin = `parents.${type}.${String(champ)}`;
          if (!this.champsPreremplis.has(chemin)) continue;
          if (champ === 'autoriteParentale') cible.autoriteParentale = undefined;
          else cible[champ] = '' as never;
          this.champsPreremplis.delete(chemin);
        }
        parents[type] = cible;
      }

      if (cibleContientSaisieManuelle || !autreContientSaisieManuelle) {
        const cible = bloc(qualite);
        for (const champ of champsParent) {
          const chemin = `parents.${qualite}.${String(champ)}`;
          const actuel = cible[champ];
          const source = valeurs[champ];
          const vide =
            actuel === undefined ||
            actuel === null ||
            (typeof actuel === 'string' && actuel.trim() === '');
          const sourcePresente =
            typeof source === 'boolean'
              ? true
              : typeof source === 'string'
                ? source.trim().length > 0
                : source !== undefined && source !== null;
          if (vide && sourcePresente) {
            (cible as unknown as Record<string, unknown>)[champ] = source;
            this.champsPreremplis.add(chemin);
          }
        }
        parents[qualite] = cible;
      }

      return { ...current, parents, qualiteDeclarant: qualite };
    });
  }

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

  private verifierFichier(fichier: File): string {
    if (!fichier.size) return 'Le fichier est vide.';
    if (!InscriptionLadonisoComponent.TYPES_PIECE_AUTORISES.has(fichier.type))
      return 'Format non accepté. Utilisez JPEG, PNG, WebP, HEIC/HEIF ou PDF.';
    if (fichier.size > InscriptionLadonisoComponent.TAILLE_MAX_PIECE)
      return 'Le fichier dépasse la taille maximale de 8 Mo.';
    return '';
  }

  choisirPieceIdentite(evenement: Event): void {
    const champ = evenement.target as HTMLInputElement;
    const fichier = champ.files?.[0];
    this.retirerPieceIdentite();
    if (!fichier) return;
    const erreur = this.verifierFichier(fichier);
    if (erreur) {
      this.pieceIdentiteErreur.set(erreur);
      champ.value = '';
      return;
    }
    this.pieceIdentite = fichier;
    this.pieceIdentiteNom.set(fichier.name);
  }

  choisirPreuve(champ: HTMLInputElement): void {
    const fichier = champ.files?.[0];
    if (!fichier) return;
    champ.value = '';
    const erreur = this.verifierFichier(fichier);
    this.erreurPreuve.set(erreur);
    this.preuve.set(erreur ? null : fichier);
  }

  private envoyerPreuve(
    dossier: { id: string; numeroDossier: string },
    fichier: File | null,
  ): void {
    if (!fichier || !this.estParentConnecte()) return;
    const etat = (valeur: 'envoi' | 'recu' | 'erreur') =>
      this.envoisPreuves.update((liste) => ({ ...liste, [dossier.numeroDossier]: valeur }));
    etat('envoi');
    this.dossiersApi
      .uploaderJustificatifVersement(dossier.id, fichier)
      .pipe(timeout(90000))
      .subscribe({
        next: () => etat('recu'),
        error: () => etat('erreur'),
      });
  }

  retirerPieceIdentite(): void {
    this.pieceIdentite = null;
    this.pieceIdentiteNom.set(null);
    this.pieceIdentiteEnvoyee.set(null);
    this.pieceIdentiteErreur.set(null);
  }

  private messageDepot(erreur: unknown, defaut: string): string {
    const reponse = erreur as { status?: number; error?: { message?: unknown } };
    if (erreur instanceof TimeoutError || reponse?.status === 0 || (reponse?.status ?? 0) >= 500) {
      return 'Enregistrement à vérifier. Consultez le suivi avant de réessayer depuis ce formulaire, sans recharger la page.';
    }
    const message = reponse?.error?.message;
    return typeof message === 'string' ? message : defaut;
  }

  submit(): void {
    if (!this.slug || this.campagneIndisponible()) return;
    if (this.loading() || this.submitted()) return;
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
      this.normaliserPayload(brouillon.form, brouillon.idempotencyKey, brouillon.qualiteDeclarant),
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
        .pipe(
          timeout(45000),
          finalize(() => this.loading.set(false)),
        )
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

            reponse.dossiers.forEach((dossier, index) => {
              const brouillon = brouillons[index];
              this.envoyerPreuve(dossier, brouillon.preuve);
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
              this.messageDepot(
                reponse,
                "Les dossiers n'ont pas pu être envoyés. Vérifiez les champs puis réessayez.",
              ),
            );
          },
        });
      return;
    }

    const payload = payloads[0];
    const envoi =
      this.typeDemande() === 'REINSCRIPTION'
        ? this.api.submitReinscription(this.slug, this.enfantReinscriptionId(), payload)
        : this.estParentConnecte()
          ? this.api.submitConnecte(this.slug, payload)
          : this.api.submit(this.slug, payload);

    envoi
      .pipe(
        timeout(45000),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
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

          this.envoyerPreuve(res, brouillons[0].preuve);
          this.envoyerPieceIdentite(res.numeroDossier);
        },
        error: (reponse: { error?: { message?: string } }) => {
          this.error.set(
            this.messageDepot(
              reponse,
              "Le dossier n'a pas pu être envoyé. Vérifiez les champs puis réessayez.",
            ),
          );
        },
      });
  }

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

    this.api
      .suivi(this.slug, numeroDossier, dateNaissance)
      .pipe(timeout(30000))
      .subscribe({
        next: (suivi) => {
          const acte = (suivi.pieces ?? []).find((piece) => piece.code === 'EXTRAIT_NAISSANCE');
          if (!acte) {
            notifier(false);
            return;
          }

          this.api
            .deposerPiece(this.slug, acte.id, { numeroDossier, dateNaissance }, fichier)
            .pipe(timeout(90000))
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

  private parentVide(): ParentForm {
    return {
      prenom: '',
      nom: '',
      telephone: '',
      email: '',
      adresse: '',
      situationFamiliale: '',
      autoriteParentale: undefined,
    };
  }

  private emptyForm(): FormModel {
    return {
      niveauDemande: '' as InscriptionNiveau,
      formuleHoraire: 'journee_complete_cantine',
      enfant: {
        prenom: '',
        nom: '',
        dateNaissance: '',
        genre: 'Fille',
        villeNaissance: '',
        paysNaissance: 'Mali',
        nationalite: 'Malienne',
      },
      parents: {
        pere: this.parentVide(),
        mere: this.parentVide(),
        tuteur: this.parentVide(),
      },
      pereNonRenseigne: false,
      mereNonRenseignee: false,
      contactsUrgence: [{ nomComplet: '', lien: '', telephone: '' }],
    };
  }

  private isValid(payload: FormModel): boolean {
    if (!this.campagneChargee() || !this.parcoursOuvert()) return false;
    if (
      this.typeDemande() === 'REINSCRIPTION' &&
      (!this.estParentConnecte() || !this.enfantReinscriptionId())
    )
      return false;
    return this.getChampsObligatoiresManquants(payload).length === 0;
  }

  private getChampsObligatoiresManquants(payload: FormModel): string[] {
    const missing: string[] = [];
    const hasText = (value: unknown) => typeof value === 'string' && value.trim().length > 0;

    if (!hasText(payload.niveauDemande)) missing.push('classe demandée');
    if (!hasText(payload.enfant.prenom)) missing.push("prénom de l'enfant");
    if (!hasText(payload.enfant.nom)) missing.push("nom de l'enfant");
    if (!hasText(payload.enfant.dateNaissance)) missing.push('date de naissance');
    if (!hasText(payload.enfant.villeNaissance)) missing.push('ville de naissance');
    if (!hasText(payload.enfant.paysNaissance)) missing.push('pays de naissance');
    if (!hasText(payload.enfant.nationalite)) missing.push('nationalité');

    if (this.estParentConnecte() && !payload.qualiteDeclarant) {
      missing.push('votre lien avec cet enfant');
    }
    const pere = payload.parents.pere;
    if (!this.peutIgnorerPere(payload)) {
      if (!hasText(pere.prenom) || !hasText(pere.nom)) missing.push('nom et prénom du père');
      if (!hasText(pere.telephone)) missing.push('téléphone du père');
    }
    const mere = payload.parents.mere;
    if (!this.peutIgnorerMere(payload)) {
      if (!hasText(mere.prenom) || !hasText(mere.nom)) missing.push('nom et prénom de la mère');
      if (!hasText(mere.telephone)) missing.push('téléphone de la mère');
    }

    if (
      hasText(payload.enfant.dateNaissance) &&
      !estDateNaissanceValide(payload.enfant.dateNaissance)
    ) {
      missing.push('une date de naissance réelle et passée');
    }

    const responsablesAValider: Array<[string, ParentForm | undefined]> = [
      ['de la mère', payload.parents.mere],
      ['du père', payload.parents.pere],
      ['du tuteur', payload.parents.tuteur],
    ];
    for (const [role, parent] of responsablesAValider) {
      if (!parent) continue;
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
      payload.qualiteDeclarant === 'mere' && !this.responsableContientDonnees(payload.parents.pere)
    );
  }

  private peutIgnorerMere(payload: FormModel): boolean {
    return (
      payload.qualiteDeclarant === 'pere' && !this.responsableContientDonnees(payload.parents.mere)
    );
  }

  private responsableContientDonnees(parent?: Partial<ParentForm>): boolean {
    return [
      parent?.prenom,
      parent?.nom,
      parent?.telephone,
      parent?.email,
      parent?.adresse,
      parent?.situationFamiliale,
    ].some((value) => typeof value === 'string' && value.trim().length > 0);
  }

  private cloneForm<T>(value: T): T {
    if (typeof structuredClone === 'function') return structuredClone(value);
    return JSON.parse(JSON.stringify(value)) as T;
  }
}
