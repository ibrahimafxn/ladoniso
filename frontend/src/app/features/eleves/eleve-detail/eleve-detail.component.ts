import { TransfertClasseComponent } from '../../../shared/transfert-classe/transfert-classe.component';
import { ModuleBarComponent } from '../../../shared/module-bar/module-bar.component';
import { Component, inject, signal, computed, OnInit, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import {
  ElevesApiService,
  Eleve,
  Genre,
  PersonneAutorisee,
  AddPersonneDto,
  Vulnerabilite,
} from '../../../core/services/eleves-api.service';
import { SectionsApiService, Section } from '../../../core/services/sections-api.service';
import {
  FamilleApiService,
  ParentCompte,
  ResponsableLegal,
  TypeResponsable,
} from '../../../core/services/famille-api.service';
import { AuthService } from '../../../core/auth/auth.service';
import { ConfirmService } from '../../../core/services/confirm.service';
import {
  AppreciationsApiService,
  Appreciation,
} from '../../../core/services/appreciations-api.service';
import { TranslationService } from '../../../core/services/translation.service';
import {
  currentSchoolYearForContext,
  schoolYearOptionsForContext,
} from '../../../shared/utils/school-year';
import { ConsentsApiService, Consentement } from '../../../core/services/consentements-api.service';
import { ActionButtonDirective } from '../../../shared/action-button/action-button.directive';
import { AnneeScolaireActiveService } from '../../../core/services/annee-scolaire-active.service';
import {
  DossiersApiService,
  StatutDossier,
  TypeDemande,
} from '../../../core/services/dossiers-api.service';

/** Dossiers dont l'instruction est terminée : la fiche élève fait foi. */
const DOSSIERS_CLOS = ['INSCRIT', 'REFUSE', 'ANNULE'];

interface DossierEleveResume {
  id: string;
  numeroDossier: string;
  statut: StatutDossier;
  anneeScol: string;
  typeDemande: TypeDemande;
}

@Component({
  selector: 'app-eleve-detail',
  standalone: true,
  imports: [TransfertClasseComponent, ModuleBarComponent, CommonModule, RouterLink, ActionButtonDirective],
  templateUrl: './eleve-detail.component.html',
  styleUrls: ['./eleve-detail.component.scss'],
})
export class EleveDetailComponent implements OnInit {
  @Input() id!: string;

  private elevesApi = inject(ElevesApiService);
  private familleApi = inject(FamilleApiService);
  private consentsApi = inject(ConsentsApiService);
  private sectionsApi = inject(SectionsApiService);
  private router = inject(Router);
  private dossiersApi = inject(DossiersApiService);
  readonly auth = inject(AuthService);
  private confirmSvc = inject(ConfirmService);
  private appreciationsApi = inject(AppreciationsApiService);
  private anneeActive = inject(AnneeScolaireActiveService);
  readonly ts = inject(TranslationService);

  eleve = signal<Eleve | null>(null);
  sections = signal<Section[]>([]);
  loading = signal(false);
  saving = signal(false);
  deleting = signal(false);
  cantineSaving = signal(false);
  error = signal<string | null>(null);
  editError = signal<string | null>(null);
  editSuccess = signal<string | null>(null);
  editMode = signal(false);
  dossierEleve = signal<DossierEleveResume | null>(null);

  // Responsables légaux
  responsables = signal<ResponsableLegal[]>([]);
  showResponsableForm = signal(false);
  readonly responsableEdite = signal<ResponsableLegal | null>(null);
  readonly respErreur = signal<string | null>(null);
  readonly respConnexion = computed(() => {
    const r = this.responsableEdite();
    return r?.emailConnexion ?? this.parents().find((p) => p._id === r?.userId)?.email;
  });
  respType = signal<TypeResponsable>('pere');
  respPrenom = signal('');
  respNom = signal('');
  respTelephone = signal('');
  respEmail = signal('');
  respAdresse = signal('');
  respSituation = signal('');
  respAutorite = signal(true);

  readonly situationFamilialeOptions = [
    '',
    'Marié(e)',
    'Célibataire',
    'Divorcé(e)',
    'Séparé(e)',
    'Veuf/Veuve',
    'Union libre',
  ];
  respLoading = signal(false);
  readonly respIndisponibles = signal(false);
  respSuccess = signal<string | null>(null);

  readonly typeResponsableOptions: TypeResponsable[] = ['pere', 'mere', 'tuteur'];

  // Gestion des comptes parents
  parents = signal<ParentCompte[]>([]);
  allParents = signal<ParentCompte[]>([]);
  showParentForm = signal(false);
  parentSearch = signal('');
  selectedParentId = signal<string | null>(null);
  selectedResponsableId = signal<string | null>(null);
  parentEmail = signal('');
  parentPassword = signal('');
  parentPrenom = signal('');
  parentNom = signal('');
  parentLoading = signal(false);
  parentSuccess = signal<string | null>(null);

  // Responsables éligibles à la liaison d'un compte. Identifiés
  // par leur `id` stable (et non leur position dans le tableau) : un ajout
  // ou une suppression concurrente d'un autre responsable ne doit pas
  // risquer de faire pointer la sélection vers le mauvais responsable.
  responsablesLiables = computed(() => this.responsables().filter((r) => !!r.id));

  aucunResponsableLiable = computed(() => this.responsablesLiables().length === 0);

  filteredParents = computed(() => {
    const q = this.parentSearch().toLowerCase();
    const linked = new Set(this.parents().map((p) => p._id));
    return [
      ...this.parents().filter((p) => !p.responsableType),
      ...this.allParents().filter((p) => !linked.has(p._id)),
    ].filter(
      (p) =>
        !q ||
        p.email.toLowerCase().includes(q) ||
        (p.nom ?? '').toLowerCase().includes(q) ||
        (p.prenom ?? '').toLowerCase().includes(q),
    );
  });

  isNewParent = computed(() => this.selectedParentId() === 'new');

  // Champs d'édition
  prenom = signal('');
  nom = signal('');
  dateNaissance = signal('');
  genre = signal<Genre>('Garçon');
  nationalite = signal('CI');
  nationaliteAutre = signal('');

  readonly genreOptions: Genre[] = ['Garçon', 'Fille'];
  readonly nationaliteOptions = [
    'CI',
    'BF',
    'ML',
    'SN',
    'GN',
    'GH',
    'NG',
    'CM',
    'FR',
    'LB',
    'OTHER',
  ];

  /* Les valeurs de `situationFamilialeOptions` et `genreOptions` sont persistées
     telles quelles côté backend : on ne traduit que leur affichage. */
  private readonly situationFamilialeSlugs: Record<string, string> = {
    'Marié(e)': 'marie',
    Célibataire: 'celibataire',
    'Divorcé(e)': 'divorce',
    'Séparé(e)': 'separe',
    'Veuf/Veuve': 'veuf',
    'Union libre': 'unionLibre',
  };

  private readonly genreSlugs: Record<string, string> = {
    Garçon: 'garcon',
    Fille: 'fille',
  };

  /** Traduit `key`, ou retourne `fallback` si la clé est absente du bundle. */
  private tOr(key: string, fallback: string): string {
    const label = this.ts.t(key);
    return label === key ? fallback : label;
  }

  typeResponsableLabel(v: TypeResponsable): string {
    return this.tOr(`eleveDetail.typesResponsable.${v}`, v);
  }

  /** Icône visuelle pour distinguer père/mère/tuteur d'un coup d'œil. */
  typeIcon(v: TypeResponsable): string {
    return v === 'pere' ? '👨' : v === 'mere' ? '👩' : '🧑';
  }

  /** Classe CSS pour la coloration distincte père/mère/tuteur. */
  typeClass(v: TypeResponsable): string {
    return `ed-resp-type--${v}`;
  }

  nationaliteLabel(code: string): string {
    return this.tOr(`eleveDetail.nationalites.${code}`, code);
  }

  handicapLabel(v: string): string {
    return this.tOr(`eleveDetail.handicaps.${v}`, v);
  }

  genreLabel(v: string): string {
    return this.tOr(`eleveDetail.genres.${this.genreSlugs[v] ?? v}`, v);
  }

  situationFamilialeLabel(v: string): string {
    return this.tOr(`eleveDetail.situations.${this.situationFamilialeSlugs[v] ?? v}`, v);
  }

  initiales(e: Eleve): string {
    return `${e.prenom[0] ?? ''}${e.nom[0] ?? ''}`.toUpperCase();
  }

  age(e: Eleve): number | null {
    if (!e.dateNaissance) return null;
    const birth = new Date(e.dateNaissance);
    const today = new Date();
    let a = today.getFullYear() - birth.getFullYear();
    if (today < new Date(today.getFullYear(), birth.getMonth(), birth.getDate())) a--;
    return a;
  }

  respInitiales(r: ResponsableLegal): string {
    return `${r.prenom[0] ?? ''}${r.nom[0] ?? ''}`.toUpperCase();
  }

  parentInitiales(p: ParentCompte): string {
    return (p.prenom?.[0] ?? p.email[0] ?? '').toUpperCase();
  }

  messageParentsQuery(parentId?: string): Record<string, string> {
    const eleve = this.eleve();
    const parentIds = parentId ? [parentId] : this.parents().map((parent) => parent._id);
    return {
      to: parentIds.join(','),
      sujet: eleve ? `À propos de ${eleve.prenom} ${eleve.nom}` : 'Message aux parents',
    };
  }

  // Consentement photo
  consentement = signal<Consentement | null | undefined>(undefined); // undefined = non chargé
  consentSaving = signal(false);
  consentRevoking = signal(false);
  consentError = signal<string | null>(null);
  consentSuccess = signal<string | null>(null);
  showConsentForm = signal(false);
  consentAccord = signal(true);
  consentFichierUrl = signal('');
  photoFile = signal<File | null>(null);
  photoPreviewUrl = signal<string | null>(null);
  photoUploading = signal(false);
  photoError = signal<string | null>(null);
  photoSuccess = signal<string | null>(null);

  /**
   * Vrai pour le personnel de terrain (ENSEIGNANT/ATSEM/SURVEILLANT) sans
   * casquette direction ni parent : cette page bascule alors sur une fiche
   * enfant allégée (identité, section, photo) — pas de contacts parents,
   * pas de santé/vulnérabilité, pas de personnes autorisées, pas d'édition.
   * Reflète exactement la restriction appliquée côté backend dans
   * ElevesService.findOne (isFieldStaffOnly).
   */
  readonly isFieldStaffOnly = computed(() => {
    const isStaffAdmin = this.auth.hasRole('DIRECTEUR') || this.auth.hasRole('ADMIN');
    const isParent = this.auth.hasRole('PARENT');
    const isFieldStaff =
      this.auth.hasRole('ENSEIGNANT') ||
      this.auth.hasRole('ATSEM') ||
      this.auth.hasRole('SURVEILLANT');
    return isFieldStaff && !isStaffAdmin && !isParent;
  });

  readonly canManageConsent = computed(
    () =>
      this.auth.hasRole('ENSEIGNANT') ||
      this.auth.hasRole('DIRECTEUR') ||
      this.auth.hasRole('ADMIN'),
  );
  readonly direction = computed(
    () => this.auth.hasRole('DIRECTEUR') || this.auth.hasRole('ADMIN'),
  );
  readonly canRevokeConsent = this.direction;
  readonly canUploadPhoto = computed(() => {
    const consent = this.consentement();
    return this.canManageConsent() && !!consent?.accord && !consent.dateRetrait;
  });
  readonly photoBlockedReason = computed(() => {
    if (!this.canManageConsent()) return null;
    const consent = this.consentement();
    if (consent === undefined) return 'Chargement du consentement image…';
    if (!consent) return this.ts.t('eleveDetail.photoBloqueeAucunConsentement');
    if (consent.dateRetrait) return this.ts.t('eleveDetail.photoBloqueeRevoque');
    if (!consent.accord) return this.ts.t('eleveDetail.photoBloqueeRefuse');
    return null;
  });
  readonly photoConsentCtaLabel = computed(() => {
    const consent = this.consentement();
    if (consent === undefined) return 'Chargement…';
    if (!consent) return 'Enregistrer droit image';
    if (consent.dateRetrait) return this.ts.t('eleveDetail.reactiverDroitImage');
    if (!consent.accord) return this.ts.t('eleveDetail.changerDecision');
    return 'Droit image requis';
  });
  readonly displayedPhotoUrl = computed(
    () => this.photoPreviewUrl() ?? this.eleve()?.photoUrl ?? null,
  );

  loadConsentement(): void {
    this.consentsApi.getByEleve(this.id).subscribe({
      next: (c) => this.consentement.set(c),
      error: () => this.consentement.set(null),
    });
  }

  async saveConsentement(): Promise<void> {
    const ok = await this.confirmSvc.confirm({
      title: 'Enregistrer le consentement',
      message: `${this.ts.t('eleveDetail.confirmConsentement')} (${
        this.consentAccord() ? this.ts.t('eleveDetail.accorde') : this.ts.t('eleveDetail.refuse')
      }) ?`,
    });
    if (!ok) return;
    this.consentSaving.set(true);
    this.consentError.set(null);
    this.consentsApi
      .create({
        eleveId: this.id,
        accord: this.consentAccord(),
        fichierSigneUrl: this.consentFichierUrl() || undefined,
      })
      .pipe(finalize(() => this.consentSaving.set(false)))
      .subscribe({
        next: (c) => {
          this.consentement.set(c);
          this.showConsentForm.set(false);
          this.consentSuccess.set(this.ts.t('eleveDetail.succesConsentement'));
          setTimeout(() => this.consentSuccess.set(null), 3000);
        },
        error: () => this.consentError.set("Erreur lors de l'enregistrement."),
      });
  }

  async revoquerConsentement(): Promise<void> {
    const e = this.eleve();
    const ok = await this.confirmSvc.confirm({
      title: this.ts.t('eleveDetail.confirmRevoquerTitre'),
      message: `${this.ts.t('eleveDetail.confirmRevoquer1')} ${e?.prenom} ${e?.nom} ? ${this.ts.t('eleveDetail.confirmRevoquer2')}`,
      confirmLabel: this.ts.t('eleveDetail.revoquer'),
      type: 'danger',
    });
    if (!ok) return;
    this.consentRevoking.set(true);
    this.consentError.set(null);
    this.consentsApi
      .revoke(this.id)
      .pipe(finalize(() => this.consentRevoking.set(false)))
      .subscribe({
        next: () => {
          this.consentement.set(null);
          const current = this.eleve();
          if (current) this.eleve.set({ ...current, photoUrl: null });
          this.clearElevePhotoSelection();
          this.consentSuccess.set(this.ts.t('eleveDetail.succesRevoque'));
          setTimeout(() => this.consentSuccess.set(null), 3000);
        },
        error: () => this.consentError.set(this.ts.t('eleveDetail.erreurRevocation')),
      });
  }

  clearElevePhotoSelection(): void {
    this.photoFile.set(null);
    this.photoPreviewUrl.set(null);
  }

  openConsentFromPhoto(): void {
    if (!this.canManageConsent() || this.consentement() === undefined) return;
    this.consentAccord.set(true);
    this.showConsentForm.set(true);
    this.photoError.set(null);
    this.photoSuccess.set(null);
    setTimeout(() => {
      document.getElementById('consentement-image-section')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    });
  }

  onElevePhotoChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    this.photoError.set(null);
    this.photoSuccess.set(null);

    if (!file) {
      this.clearElevePhotoSelection();
      return;
    }

    if (!this.canUploadPhoto()) {
      this.photoError.set(this.photoBlockedReason() ?? this.ts.t('eleveDetail.photoNonAutorisee'));
      input.value = '';
      this.clearElevePhotoSelection();
      return;
    }

    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
      this.photoError.set(this.ts.t('eleveDetail.formatsAcceptes'));
      input.value = '';
      this.clearElevePhotoSelection();
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      this.photoError.set('Photo trop lourde : 5 Mo maximum.');
      input.value = '';
      this.clearElevePhotoSelection();
      return;
    }

    this.photoFile.set(file);
    const reader = new FileReader();
    reader.onload = (e) => this.photoPreviewUrl.set(e.target?.result as string);
    reader.readAsDataURL(file);
  }

  async uploadElevePhoto(): Promise<void> {
    const file = this.photoFile();
    const eleve = this.eleve();
    if (!file || !eleve || !this.canUploadPhoto()) return;

    const ok = await this.confirmSvc.confirm({
      title: eleve.photoUrl
        ? this.ts.t('eleveDetail.changerPhoto')
        : this.ts.t('eleveDetail.ajouterPhoto'),
      message: `Enregistrer cette photo comme photo de profil de ${eleve.prenom} ${eleve.nom} ?`,
    });
    if (!ok) return;

    this.photoUploading.set(true);
    this.photoError.set(null);
    this.elevesApi
      .uploadPhoto(this.id, file)
      .pipe(finalize(() => this.photoUploading.set(false)))
      .subscribe({
        next: (updated) => {
          this.eleve.set(updated);
          this.clearElevePhotoSelection();
          this.photoSuccess.set(this.ts.t('eleveDetail.succesPhoto'));
          setTimeout(() => this.photoSuccess.set(null), 3000);
        },
        error: (err: unknown) => {
          const message = (err as { error?: { message?: string | string[] } }).error?.message;
          this.photoError.set(
            Array.isArray(message)
              ? message.join(', ')
              : (message ?? 'Impossible d’enregistrer la photo.'),
          );
        },
      });
  }

  formatConsentDate(d: string | null | undefined): string {
    if (!d) return '—';
    return new Date(d).toLocaleDateString('fr-FR', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  }

  // Personnes autorisées retrait
  personnesAutorisees = signal<PersonneAutorisee[]>([]);
  showPersonneForm = signal(false);
  personnePrenom = signal('');
  personneNom = signal('');
  personneTelephone = signal('');
  personneLien = signal('');
  personnePhoto = signal<File | null>(null);
  personnePhotoPreview = signal<string | null>(null);
  personneLoading = signal(false);
  personneError = signal<string | null>(null);
  personneSuccess = signal<string | null>(null);

  loadPersonnesAutorisees(): void {
    this.elevesApi.getPersonnesAutorisees(this.id).subscribe({
      next: (list) => this.personnesAutorisees.set(list),
      error: () => {},
    });
  }

  onPersonnePhotoChange(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0] ?? null;
    this.personnePhoto.set(file);
    if (file) {
      const reader = new FileReader();
      reader.onload = (e) => this.personnePhotoPreview.set(e.target?.result as string);
      reader.readAsDataURL(file);
    } else {
      this.personnePhotoPreview.set(null);
    }
  }

  personneInitiales(p: PersonneAutorisee): string {
    return `${p.prenom[0] ?? ''}${p.nom[0] ?? ''}`.toUpperCase();
  }

  async addPersonneAutorisee(): Promise<void> {
    if (!this.personnePrenom() || !this.personneNom() || !this.personneLien()) return;
    const dto: AddPersonneDto = {
      prenom: this.personnePrenom(),
      nom: this.personneNom(),
      lienAvecEnfant: this.personneLien(),
      telephone: this.personneTelephone() || undefined,
    };
    this.personneLoading.set(true);
    this.personneError.set(null);
    this.elevesApi
      .addPersonneAutorisee(this.id, dto, this.personnePhoto() ?? undefined)
      .pipe(finalize(() => this.personneLoading.set(false)))
      .subscribe({
        next: (list) => {
          this.personnesAutorisees.set(list);
          this.personneSuccess.set(this.ts.t('eleveDetail.succesPersonne'));
          this.showPersonneForm.set(false);
          this.personnePrenom.set('');
          this.personneNom.set('');
          this.personneTelephone.set('');
          this.personneLien.set('');
          this.personnePhoto.set(null);
          this.personnePhotoPreview.set(null);
          setTimeout(() => this.personneSuccess.set(null), 3000);
        },
        error: () => this.personneError.set("Impossible d'ajouter la personne."),
      });
  }

  async removePersonneAutorisee(personneId: string, nom: string): Promise<void> {
    const ok = await this.confirmSvc.confirm({
      title: this.ts.t('eleveDetail.confirmSupprPersonneTitre'),
      message: `${this.ts.t('eleveDetail.confirmSupprPersonne1')} ${nom} ${this.ts.t('eleveDetail.confirmSupprPersonne2')}`,
      confirmLabel: 'Supprimer',
      type: 'danger',
    });
    if (!ok) return;
    this.elevesApi.removePersonneAutorisee(this.id, personneId).subscribe({
      next: () => this.loadPersonnesAutorisees(),
      error: () => this.personneError.set('Impossible de supprimer la personne.'),
    });
  }

  // Appréciations
  appreciations = signal<Appreciation[]>([]);
  appreciationPeriode = signal(currentSchoolYearForContext(this.auth.currentUser()));
  readonly appreciationAnnees = schoolYearOptionsForContext(this.auth.currentUser());
  appreciationTexte = signal('');
  appreciationSaving = signal(false);
  showAppreciationForm = signal(false);

  loadAppreciations(): void {
    // Appelée à la fois depuis `loadEleve()` et depuis la résolution de
    // l'année active (ngOnInit) : deux requêtes peuvent être en vol en
    // parallèle sur des périodes différentes (repli, puis corrigée). Si la
    // réponse au repli arrive APRÈS celle de la période corrigée, elle ne
    // doit pas écraser un état déjà à jour pour une autre période.
    const periodeDemandee = this.appreciationPeriode();
    this.appreciationsApi.getByEleve(this.id, periodeDemandee).subscribe({
      next: (list) => {
        if (this.appreciationPeriode() !== periodeDemandee) return;
        this.appreciations.set(list);
        this.appreciationTexte.set(list[0]?.texte ?? '');
      },
    });
  }

  saveAppreciation(): void {
    if (!this.appreciationTexte().trim()) return;
    this.appreciationSaving.set(true);
    this.appreciationsApi
      .upsert({
        eleveId: this.id,
        ecoleId: this.auth.currentUser()?.ecoleId ?? '',
        periode: this.appreciationPeriode(),
        texte: this.appreciationTexte(),
      })
      .subscribe({
        next: (saved) => {
          this.appreciations.set([saved]);
          this.showAppreciationForm.set(false);
          this.appreciationSaving.set(false);
        },
        error: () => this.appreciationSaving.set(false),
      });
  }

  ngOnInit() {
    this.anneeActive.resolve().subscribe((code) => {
      this.appreciationPeriode.set(code);
      this.loadAppreciations();
    });
    this.loadEleve();
  }

  loadEleve() {
    if (!this.id) return;
    this.loading.set(true);
    this.elevesApi.getEleve(this.id).subscribe({
      next: (data) => {
        this.eleve.set(data);
        this.loading.set(false);
        // Avant les chargements annexes : la décision « fiche ou dossier »
        // ne doit dépendre d'aucun d'entre eux.
        this.rediriger_si_dossier_en_cours();
        this.loadSections(data.ecoleId);
        this.loadAppreciations();
        // Contacts parents (responsables légaux, comptes parents) : réservés
        // à la direction et au parent concerné (backend renvoie 403 sinon).
        // Droit à l'image et personnes autorisées au retrait restent
        // visibles (lecture seule) pour le personnel de terrain : ce sont
        // des informations de sécurité utiles à la sortie des classes.
        if (!this.isFieldStaffOnly()) {
          this.loadParents();
          // La direction reçoit déjà les coordonnées déchiffrées dans la fiche.
          if (
            (this.auth.hasRole('DIRECTEUR') || this.auth.hasRole('ADMIN')) &&
            data.responsablesLegaux
          ) {
            this.responsables.set(
              data.responsablesLegaux.map(({ _id, ...r }) => ({ ...r, id: _id })),
            );
            this.respIndisponibles.set(false);
          } else this.loadResponsables();
        }
        this.loadPersonnesAutorisees();
        this.loadConsentement();
      },
      error: () => {
        this.error.set('Impossible de charger le dossier.');
        this.loading.set(false);
      },
    });
  }

  /**
   * Un enfant dont le dossier n'est pas encore instruit a bien une fiche —
   * l'inscription la crée avant la décision — mais cette fiche est presque
   * vide : ni classe, ni bulletin, ni appréciation. Le travail qui reste à
   * faire est dans le dossier (pièces, entretien, décision, versement). On y
   * envoie donc la direction, une fois, plutôt que de lui montrer une coquille.
   *
   * Trois garde-fous, parce que cet aiguillage a déjà bouclé une fois :
   *  - l'écran dossier ne renvoie JAMAIS vers la fiche : le saut est terminal ;
   *  - `replaceUrl` retire la fiche de l'historique, sinon le bouton Retour
   *    du navigateur y reviendrait et relancerait aussitôt la redirection ;
   *  - un dossier clos (INSCRIT, REFUSE, ANNULE) laisse sur place : la fiche
   *    est alors le bon écran, et c'est le cas de l'immense majorité.
   */
  private rediriger_si_dossier_en_cours(): void {
    // Route réservée à la direction ; inutile de la solliciter pour les autres.
    if (!this.auth.hasRole('DIRECTEUR') && !this.auth.hasRole('ADMIN')) {
      this.dossierEleve.set(null);
      return;
    }

    this.dossiersApi.dossierDeLEleve(this.id).subscribe({
      next: (dossier) => {
        this.dossierEleve.set(dossier);
        if (!dossier || DOSSIERS_CLOS.includes(dossier.statut)) return;
        // Une RÉINSCRIPTION porte sur un enfant déjà scolarisé : sa fiche est
        // pleine (classe, bulletins, appréciations) et c'est bien elle qu'on
        // vient consulter. Seule une première inscription en cours justifie
        // d'ouvrir le dossier à la place.
        if (dossier.typeDemande !== 'INSCRIPTION') return;
        void this.router.navigate(['/inscriptions', dossier.id], {
          replaceUrl: true,
        });
      },
      // Import sans dossier, droits insuffisants, réseau : on reste sur la
      // fiche. Elle se suffit à elle-même.
      error: () => this.dossierEleve.set(null),
    });
  }

  loadResponsables() {
    this.respIndisponibles.set(true);
    this.respErreur.set(null);
    this.familleApi.getResponsables(this.id).subscribe({
      next: (data) => {
        this.responsables.set(data);
        this.respIndisponibles.set(false);
        this.respErreur.set(null);
      },
      error: () => this.respErreur.set('Impossible de charger les responsables légaux.'),
    });
  }

  classeModifiee(sectionId: string): void {
    this.eleve.update(eleve => eleve ? { ...eleve, sectionId } : null);
  }

  loadSections(ecoleId: string): void {
    this.sectionsApi.getByEcole(ecoleId).subscribe({
      next: (list) => this.sections.set(list),
      error: () => {},
    });
  }

  sectionNom(sectionId: string | null | undefined): string {
    if (!sectionId) return '—';
    return this.sections().find((s) => s._id === sectionId)?.nom ?? '—';
  }

  typeLabel(type: TypeResponsable): string {
    return this.typeResponsableLabel(type);
  }

  ouvrirResponsable(r?: ResponsableLegal): void {
    this.showParentForm.set(false);
    this.respSuccess.set(null);
    this.respErreur.set(null);
    this.responsableEdite.set(r ?? null);
    this.respType.set(r?.type ?? 'pere');
    this.respPrenom.set(r?.prenom ?? '');
    this.respNom.set(r?.nom ?? '');
    this.respTelephone.set(r?.telephone ?? '');
    this.respEmail.set(r?.email ?? '');
    this.respAdresse.set(r?.adresse ?? '');
    this.respSituation.set(r?.situationFamiliale ?? '');
    this.respAutorite.set(r?.autoriteParentale ?? true);
    this.showResponsableForm.set(true);
    document
      .getElementById('ed-section-responsables')
      ?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  }

  fermerResponsable(): void {
    this.showResponsableForm.set(false);
    this.responsableEdite.set(null);
    this.respErreur.set(null);
  }

  async enregistrerResponsable(): Promise<void> {
    const original = this.responsableEdite();
    const valeur: ResponsableLegal = {
      ...original,
      type: this.respType(),
      prenom: this.respPrenom().trim(),
      nom: this.respNom().trim(),
      telephone: this.respTelephone().trim() || null,
      email: this.respEmail().trim() || null,
      adresse: this.respAdresse().trim() || null,
      situationFamiliale: this.respSituation().trim() || null,
      autoriteParentale: this.respAutorite(),
    };
    if (this.respIndisponibles() || this.respLoading() || !valeur.prenom || !valeur.nom) return;
    const ok = await this.confirmSvc.confirm({
      title: original ? 'Modifier le responsable' : 'Ajouter un responsable',
      message: `${original ? 'Enregistrer les modifications pour' : 'Ajouter'} ${valeur.prenom} ${valeur.nom} (${this.typeLabel(valeur.type)}) ?`,
    });
    if (!ok) return;
    const liste = [...this.responsables()];
    if (original) {
      const index = liste.findIndex((r) => (original.id ? r.id === original.id : r === original));
      if (index < 0 || liste[index].userId !== original.userId) {
        this.respErreur.set('Le lien avec ce responsable a changé. Rechargez la fiche.');
        return;
      }
      liste[index] = valeur;
    } else liste.push(valeur);
    this.sauverResponsables(
      liste,
      original ? 'Responsable modifié.' : this.ts.t('eleveDetail.succesResponsable'),
    );
  }

  private sauverResponsables(liste: ResponsableLegal[], message: string): void {
    this.respErreur.set(null);
    this.respSuccess.set(null);
    this.respLoading.set(true);
    this.familleApi.updateResponsables(this.id, liste).subscribe({
      next: (data) => {
        this.responsables.set(data);
        this.fermerResponsable();
        this.respSuccess.set(message);
        this.respLoading.set(false);
        this.allParents.set([]);
        this.loadParents();
      },
      error: (err: HttpErrorResponse) => {
        const raison = err.error?.message;
        this.respErreur.set(
          (Array.isArray(raison) ? raison.join(' ') : raison) ||
            'Impossible d’enregistrer les responsables.',
        );
        this.respLoading.set(false);
      },
    });
  }

  async removeResponsable(index: number): Promise<void> {
    const r = this.responsables()[index];
    if (!r || this.respIndisponibles() || this.respLoading()) return;
    const ok = await this.confirmSvc.confirm({
      title: 'Supprimer le responsable',
      message: `Supprimer ${this.typeLabel(r.type)} ${r.prenom} ${r.nom} ?${r.userId ? ' Son compte perdra l’accès à cet enfant.' : ''}`,
      confirmLabel: 'Supprimer',
      type: 'danger',
    });
    if (!ok || !this.responsables().includes(r)) return;
    this.sauverResponsables(
      this.responsables().filter((v) => v !== r),
      'Responsable supprimé.',
    );
  }

  loadParents() {
    this.familleApi.getParents(this.id).subscribe({
      next: (data) => this.parents.set(data),
      error: () => this.error.set('Impossible d’actualiser la liste des comptes parents.'),
    });
  }

  openParentForm() {
    this.fermerResponsable();
    this.showParentForm.set(!this.showParentForm());
    if (this.showParentForm() && this.allParents().length === 0) {
      this.familleApi
        .listAllParents()
        .subscribe({ next: (data) => this.allParents.set(data), error: () => {} });
    }
    this.selectedParentId.set(null);
    this.selectedResponsableId.set(null);
    this.parentSearch.set('');
    this.parentEmail.set('');
    this.parentPassword.set('');
    this.parentPrenom.set('');
    this.parentNom.set('');
  }

  /**
   * Choisit "créer un nouveau compte" et pré-remplit nom/prénom depuis le
   * responsable déjà sélectionné : sans ça, les comptes créés ici n'avaient
   * ni nom ni prénom (le formulaire ne demandait que l'email/mot de passe)
   * et apparaissaient "sans nom" dans l'écran Utilisateurs.
   */
  chooseNewParent(): void {
    this.selectedParentId.set('new');
    const responsable = this.responsables().find((r) => r.id === this.selectedResponsableId());
    this.parentPrenom.set(responsable?.prenom ?? '');
    this.parentNom.set(responsable?.nom ?? '');
  }

  async createParent() {
    const sel = this.selectedParentId();
    const responsableId = this.selectedResponsableId();
    if (!sel || !responsableId) return;

    let email: string;
    let label: string;

    if (sel === 'new') {
      if (!this.parentEmail() || !this.parentPassword()) return;
      email = this.parentEmail();
      label = email;
    } else {
      const p = this.filteredParents().find((p) => p._id === sel);
      if (!p) return;
      email = p.email;
      label = `${p.prenom ?? ''} ${p.nom ?? ''} (${p.email})`.trim();
    }

    const responsable = this.responsables().find((r) => r.id === responsableId);
    if (!responsable) return;
    const responsableLabel = `${this.typeLabel(responsable.type)} (${responsable.prenom} ${responsable.nom})`;
    const remplace = !!responsable.userId;
    const precedent = this.parents().find((p) => p._id === responsable.userId);

    const ok = await this.confirmSvc.confirm({
      title:
        sel === 'new'
          ? this.ts.t('eleveDetail.confirmCreerParent')
          : this.ts.t('eleveDetail.confirmLierParent'),
      message: `${
        sel === 'new'
          ? this.ts.t('eleveDetail.creerEtLierVerbe')
          : this.ts.t('eleveDetail.lierVerbe')
      } ${label} ${this.ts.t('eleves.pourResponsable')} ${responsableLabel}.${
        remplace ? ' ' + this.ts.t('eleves.remplaceCompteExistant') : ''
      }`,
      details: precedent ? [`Le compte ${precedent.email} perdra l’accès à cet enfant.`] : [],
      type: remplace ? 'danger' : undefined,
    });
    if (!ok) return;

    this.parentLoading.set(true);
    const dto =
      sel === 'new'
        ? {
            email: this.parentEmail(),
            password: this.parentPassword(),
            prenom: this.parentPrenom() || undefined,
            nom: this.parentNom() || undefined,
            responsableId,
          }
        : { email, responsableId };

    this.familleApi.createParent(this.id, dto).subscribe({
      next: (res) => {
        this.parentSuccess.set(
          res.linked
            ? this.ts.t('eleveDetail.succesCompteLie')
            : this.ts.t('eleveDetail.succesCompteCree'),
        );
        this.showParentForm.set(false);
        this.selectedParentId.set(null);
        this.selectedResponsableId.set(null);
        this.parentEmail.set('');
        this.parentPassword.set('');
        this.parentPrenom.set('');
        this.parentNom.set('');
        this.loadParents();
        this.loadResponsables();
        this.allParents.set([]);
        this.parentLoading.set(false);
      },
      error: (err: HttpErrorResponse) => {
        const apiMessage = Array.isArray(err.error?.message)
          ? err.error.message.join(' ')
          : err.error?.message;
        this.error.set(apiMessage || 'Impossible de lier le compte parent.');
        this.parentLoading.set(false);
        // La liste des responsables affichée peut être périmée (ex: un autre
        // utilisateur a modifié la fiche entre-temps, cf. contrôle backend
        // sur `responsableId`) : on la recharge et on force un nouveau choix
        // pour qu'un simple nouvel essai ne reproduise pas la même erreur en
        // boucle.
        this.selectedResponsableId.set(null);
        this.loadResponsables();
      },
    });
  }

  async unlinkParent(userId: string, email: string) {
    const ok = await this.confirmSvc.confirm({
      title: this.ts.t('eleveDetail.confirmDelierTitre'),
      message: `${this.ts.t('eleveDetail.confirmDelier1')} ${email} ${this.ts.t('eleveDetail.aCetEleve')}`,
      confirmLabel: this.ts.t('eleveDetail.delier'),
      type: 'danger',
    });
    if (!ok) return;
    this.familleApi.unlinkParent(this.id, userId).subscribe({
      next: () => {
        this.fermerResponsable();
        this.allParents.set([]);
        this.loadParents();
        this.loadResponsables();
      },
      error: () => this.error.set(this.ts.t('eleveDetail.erreurDelier')),
    });
  }

  async toggleCantine(): Promise<void> {
    const e = this.eleve();
    if (!e) return;
    const newState = !e.inscritCantine;
    const label = newState
      ? this.ts.t('eleves.inscrireCantine')
      : this.ts.t('eleves.desinscrireCantine');
    const ok = await this.confirmSvc.confirm({
      title: label,
      message: newState
        ? `${this.ts.t('eleveDetail.confirmCantineInscrire')} ${e.prenom} ${e.nom} ?`
        : `${this.ts.t('eleveDetail.confirmCantineDesinscrire')} ${e.prenom} ${e.nom} ?`,
    });
    if (!ok) return;
    this.cantineSaving.set(true);
    this.elevesApi
      .setCantine(this.id, newState)
      .pipe(finalize(() => this.cantineSaving.set(false)))
      .subscribe({
        next: (updated) => this.eleve.set(updated),
        error: () => this.error.set('Impossible de modifier le statut cantine.'),
      });
  }

  // ── Inclusion / vulnérabilité ──────────────────────────────────────────────
  vulnSaving = signal(false);
  vulnEdit = signal<Vulnerabilite | null>(null);

  startVulnEdit(): void {
    const v = this.eleve()?.vulnerabilite;
    this.vulnEdit.set({
      situationHandicap: v?.situationHandicap ?? false,
      typeHandicap: v?.typeHandicap ?? null,
      amenagementRequis: v?.amenagementRequis ?? false,
      orphelin: v?.orphelin ?? 'non',
      deplaceInterne: v?.deplaceInterne ?? false,
      enfantRefugie: v?.enfantRefugie ?? false,
      risqueDecrochage: v?.risqueDecrochage ?? 'aucun',
      priseEnChargeSociale: v?.priseEnChargeSociale ?? false,
      observations: v?.observations ?? null,
      miseAJour: v?.miseAJour ?? null,
    });
  }

  cancelVulnEdit(): void {
    this.vulnEdit.set(null);
  }

  majVuln<K extends keyof Vulnerabilite>(cle: K, valeur: Vulnerabilite[K]): void {
    const cur = this.vulnEdit();
    if (cur) this.vulnEdit.set({ ...cur, [cle]: valeur });
  }

  saveVulnerabilite(): void {
    const patch = this.vulnEdit();
    if (!patch) return;
    // Si pas de handicap, on neutralise le type pour rester cohérent.
    const payload: Partial<Vulnerabilite> = { ...patch };
    if (!payload.situationHandicap) payload.typeHandicap = null;
    this.vulnSaving.set(true);
    this.elevesApi
      .updateVulnerabilite(this.id, payload)
      .pipe(finalize(() => this.vulnSaving.set(false)))
      .subscribe({
        next: (res) => {
          const e = this.eleve();
          if (e) this.eleve.set({ ...e, vulnerabilite: res.vulnerabilite });
          this.vulnEdit.set(null);
        },
        error: () => this.error.set(this.ts.t('eleveDetail.erreurVulnerabilite')),
      });
  }

  /** Nombre de marqueurs de vulnérabilité actifs (pour le badge récap). */
  nbMarqueursVuln(): number {
    const v = this.eleve()?.vulnerabilite;
    if (!v) return 0;
    let n = 0;
    if (v.situationHandicap) n++;
    if (v.orphelin === 'partiel' || v.orphelin === 'total') n++;
    if (v.deplaceInterne) n++;
    if (v.enfantRefugie) n++;
    if (v.risqueDecrochage !== 'aucun') n++;
    if (v.priseEnChargeSociale) n++;
    return n;
  }

  startEdit() {
    const e = this.eleve();
    if (!e) return;
    this.prenom.set(e.prenom);
    this.nom.set(e.nom);
    this.dateNaissance.set(e.dateNaissance.slice(0, 10));
    this.genre.set(e.genre);
    const knownCodes = this.nationaliteOptions;
    const nat = e.nationalite ?? 'CI';
    if (knownCodes.includes(nat)) {
      this.nationalite.set(nat);
      this.nationaliteAutre.set('');
    } else {
      this.nationalite.set('OTHER');
      this.nationaliteAutre.set(nat);
    }
    this.editError.set(null);
    this.editSuccess.set(null);
    this.editMode.set(true);
  }

  async saveEdit(): Promise<void> {
    if (this.saving()) return;

    const prenom = this.prenom().trim();
    const nom = this.nom().trim();
    const dateNaissance = this.dateNaissance();
    const nationalite =
      this.nationalite() === 'OTHER' ? this.nationaliteAutre().trim() : this.nationalite();

    this.editError.set(null);
    this.editSuccess.set(null);

    if (!prenom || !nom || !dateNaissance) {
      this.editError.set(this.ts.t('eleveDetail.errChampsObligatoires'));
      return;
    }
    if (!nationalite || nationalite === 'OTHER') {
      this.editError.set(this.ts.t('eleveDetail.errNationalite'));
      return;
    }

    const ok = await this.confirmSvc.confirm({
      title: 'Sauvegarder les modifications',
      message: `Modifier le dossier de ${prenom} ${nom} ?`,
      confirmLabel: 'Enregistrer',
    });
    if (!ok) return;
    this.saving.set(true);
    this.elevesApi
      .updateEleve(this.id, {
        prenom,
        nom,
        dateNaissance,
        genre: this.genre(),
        nationalite,
      })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (updated) => {
          this.eleve.set(updated);
          this.editMode.set(false);
          this.editSuccess.set(
            `${this.ts.t('eleveDetail.succesDossier1')} ${updated.prenom} ${updated.nom} ${this.ts.t('eleveDetail.succesDossier2')}`,
          );
          setTimeout(() => this.editSuccess.set(null), 4000);
        },
        error: (err: HttpErrorResponse) => {
          const apiMessage = Array.isArray(err.error?.message)
            ? err.error.message.join(' ')
            : err.error?.message;
          this.editError.set(apiMessage || 'Erreur lors de la modification du dossier.');
        },
      });
  }

  async archiver() {
    const e = this.eleve();
    const ok = await this.confirmSvc.confirm({
      title: this.ts.t('eleveDetail.confirmArchiverTitre'),
      message: `${this.ts.t('eleveDetail.confirmArchiver1')} ${e?.prenom} ${e?.nom} ? ${this.ts.t('eleveDetail.confirmArchiver2')}`,
      confirmLabel: this.ts.t('eleves.archiver'),
      type: 'danger',
    });
    if (!ok) return;
    this.deleting.set(true);
    this.elevesApi
      .archiveEleve(this.id)
      .pipe(finalize(() => this.deleting.set(false)))
      .subscribe({
        next: () => void this.router.navigate(['/eleves']),
        error: () => this.error.set("Erreur lors de l'archivage."),
      });
  }
}
