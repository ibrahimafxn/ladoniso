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
import { currentSchoolYear } from '../../../shared/utils/school-year';
import { ConsentsApiService, Consentement } from '../../../core/services/consentements-api.service';

@Component({
  selector: 'app-eleve-detail',
  standalone: true,
  imports: [CommonModule, RouterLink],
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
  readonly auth = inject(AuthService);
  private confirmSvc = inject(ConfirmService);
  private appreciationsApi = inject(AppreciationsApiService);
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

  // Responsables légaux
  responsables = signal<ResponsableLegal[]>([]);
  showResponsableForm = signal(false);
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
  respSuccess = signal<string | null>(null);

  readonly typeResponsableOptions: { value: TypeResponsable; label: string }[] = [
    { value: 'pere', label: 'Père' },
    { value: 'mere', label: 'Mère' },
    { value: 'tuteur', label: 'Tuteur / Tutrice' },
  ];

  // Gestion des comptes parents
  parents = signal<ParentCompte[]>([]);
  allParents = signal<ParentCompte[]>([]);
  showParentForm = signal(false);
  parentSearch = signal('');
  selectedParentId = signal<string | null>(null);
  parentEmail = signal('');
  parentPassword = signal('');
  parentLoading = signal(false);
  parentSuccess = signal<string | null>(null);

  filteredParents = computed(() => {
    const q = this.parentSearch().toLowerCase();
    const linked = new Set(this.parents().map((p) => p._id));
    return this.allParents()
      .filter((p) => !linked.has(p._id))
      .filter(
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
    { code: 'CI', label: 'Ivoirien(ne)' },
    { code: 'BF', label: 'Burkinabè' },
    { code: 'ML', label: 'Malien(ne)' },
    { code: 'SN', label: 'Sénégalais(e)' },
    { code: 'GN', label: 'Guinéen(ne)' },
    { code: 'GH', label: 'Ghanéen(ne)' },
    { code: 'NG', label: 'Nigérian(e)' },
    { code: 'CM', label: 'Camerounais(e)' },
    { code: 'FR', label: 'Français(e)' },
    { code: 'LB', label: 'Libanais(e)' },
    { code: 'OTHER', label: 'Autre' },
  ];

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

  readonly canManageConsent = computed(
    () =>
      this.auth.hasRole('ENSEIGNANT') ||
      this.auth.hasRole('DIRECTEUR') ||
      this.auth.hasRole('ADMIN'),
  );
  readonly canRevokeConsent = computed(
    () => this.auth.hasRole('DIRECTEUR') || this.auth.hasRole('ADMIN'),
  );
  readonly canUploadPhoto = computed(() => {
    const consent = this.consentement();
    return this.canManageConsent() && !!consent?.accord && !consent.dateRetrait;
  });
  readonly photoBlockedReason = computed(() => {
    if (!this.canManageConsent()) return null;
    const consent = this.consentement();
    if (consent === undefined) return 'Chargement du consentement image…';
    if (!consent) return 'Enregistrez le droit à l’image avant d’ajouter une photo.';
    if (consent.dateRetrait) return 'Consentement révoqué : aucune photo ne peut être affichée.';
    if (!consent.accord) return 'Consentement refusé : aucune photo ne peut être affichée.';
    return null;
  });
  readonly photoConsentCtaLabel = computed(() => {
    const consent = this.consentement();
    if (consent === undefined) return 'Chargement…';
    if (!consent) return 'Enregistrer droit image';
    if (consent.dateRetrait) return 'Réactiver droit image';
    if (!consent.accord) return 'Changer décision';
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
      message: `Enregistrer le droit à l'image (${this.consentAccord() ? 'accordé' : 'refusé'}) ?`,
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
          this.consentSuccess.set('Consentement enregistré.');
          setTimeout(() => this.consentSuccess.set(null), 3000);
        },
        error: () => this.consentError.set("Erreur lors de l'enregistrement."),
      });
  }

  async revoquerConsentement(): Promise<void> {
    const e = this.eleve();
    const ok = await this.confirmSvc.confirm({
      title: 'Révoquer le consentement',
      message: `Retirer le droit à l'image de ${e?.prenom} ${e?.nom} ? Les photos seront supprimées.`,
      confirmLabel: 'Révoquer',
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
          this.consentSuccess.set('Consentement révoqué.');
          setTimeout(() => this.consentSuccess.set(null), 3000);
        },
        error: () => this.consentError.set('Erreur lors de la révocation.'),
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
      this.photoError.set(this.photoBlockedReason() ?? 'Photo non autorisée.');
      input.value = '';
      this.clearElevePhotoSelection();
      return;
    }

    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
      this.photoError.set('Formats acceptés : JPEG, PNG ou WebP.');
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
      title: eleve.photoUrl ? 'Changer la photo élève' : 'Ajouter la photo élève',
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
          this.photoSuccess.set('Photo de profil enregistrée.');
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
          this.personneSuccess.set('Personne ajoutée.');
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
      title: 'Supprimer la personne autorisée',
      message: `Supprimer ${nom} de la liste des retraits autorisés ?`,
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
  appreciationPeriode = signal(currentSchoolYear());
  appreciationTexte = signal('');
  appreciationSaving = signal(false);
  showAppreciationForm = signal(false);

  loadAppreciations(): void {
    this.appreciationsApi.getByEleve(this.id, this.appreciationPeriode()).subscribe({
      next: (list) => {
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
    this.loadEleve();
  }

  loadEleve() {
    if (!this.id) return;
    this.loading.set(true);
    this.elevesApi.getEleve(this.id).subscribe({
      next: (data) => {
        this.eleve.set(data);
        this.loading.set(false);
        this.loadSections(data.ecoleId);
        this.loadParents();
        this.loadResponsables();
        this.loadAppreciations();
        this.loadConsentement();
        this.loadPersonnesAutorisees();
      },
      error: () => {
        this.error.set('Impossible de charger le dossier.');
        this.loading.set(false);
      },
    });
  }

  loadResponsables() {
    this.familleApi.getResponsables(this.id).subscribe({
      next: (data) => this.responsables.set(data),
      error: () => {},
    });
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
    return this.typeResponsableOptions.find((o) => o.value === type)?.label ?? type;
  }

  async addResponsable(): Promise<void> {
    if (!this.respPrenom() || !this.respNom()) return;
    const ok = await this.confirmSvc.confirm({
      title: 'Ajouter un responsable',
      message: `Ajouter ${this.typeLabel(this.respType())} ${this.respPrenom()} ${this.respNom()} ?`,
    });
    if (!ok) return;

    const liste = [
      ...this.responsables(),
      {
        type: this.respType(),
        prenom: this.respPrenom(),
        nom: this.respNom(),
        telephone: this.respTelephone() || null,
        email: this.respEmail() || null,
        adresse: this.respAdresse() || null,
        situationFamiliale: this.respSituation() || null,
        autoriteParentale: this.respAutorite(),
      } as ResponsableLegal,
    ];

    this.respLoading.set(true);
    this.familleApi.updateResponsables(this.id, liste).subscribe({
      next: (data) => {
        this.responsables.set(data);
        this.respSuccess.set('Responsable ajouté.');
        this.showResponsableForm.set(false);
        this.respPrenom.set('');
        this.respNom.set('');
        this.respTelephone.set('');
        this.respEmail.set('');
        this.respAdresse.set('');
        this.respSituation.set('');
        this.respAutorite.set(true);
        this.respLoading.set(false);
      },
      error: () => {
        this.error.set("Impossible d'ajouter le responsable.");
        this.respLoading.set(false);
      },
    });
  }

  async removeResponsable(index: number): Promise<void> {
    const r = this.responsables()[index];
    const ok = await this.confirmSvc.confirm({
      title: 'Supprimer le responsable',
      message: `Supprimer ${this.typeLabel(r.type)} ${r.prenom} ${r.nom} ?`,
      confirmLabel: 'Supprimer',
      type: 'danger',
    });
    if (!ok) return;
    const liste = this.responsables().filter((_, i) => i !== index);
    this.familleApi.updateResponsables(this.id, liste).subscribe({
      next: (data) => this.responsables.set(data),
      error: () => this.error.set('Impossible de supprimer le responsable.'),
    });
  }

  loadParents() {
    this.familleApi.getParents(this.id).subscribe({
      next: (data) => this.parents.set(data),
      error: () => {},
    });
  }

  openParentForm() {
    this.showParentForm.set(!this.showParentForm());
    if (this.showParentForm() && this.allParents().length === 0) {
      this.familleApi
        .listAllParents()
        .subscribe({ next: (data) => this.allParents.set(data), error: () => {} });
    }
    this.selectedParentId.set(null);
    this.parentSearch.set('');
    this.parentEmail.set('');
    this.parentPassword.set('');
  }

  async createParent() {
    const sel = this.selectedParentId();
    if (!sel) return;

    let email: string;
    let label: string;

    if (sel === 'new') {
      if (!this.parentEmail() || !this.parentPassword()) return;
      email = this.parentEmail();
      label = email;
    } else {
      const p = this.allParents().find((p) => p._id === sel);
      if (!p) return;
      email = p.email;
      label = `${p.prenom ?? ''} ${p.nom ?? ''} (${p.email})`.trim();
    }

    const ok = await this.confirmSvc.confirm({
      title: sel === 'new' ? 'Créer un compte parent' : 'Lier le compte parent',
      message: `${sel === 'new' ? 'Créer et lier' : 'Lier'} ${label} à cet élève ?`,
    });
    if (!ok) return;

    this.parentLoading.set(true);
    const dto =
      sel === 'new' ? { email: this.parentEmail(), password: this.parentPassword() } : { email };

    this.familleApi.createParent(this.id, dto).subscribe({
      next: (res) => {
        this.parentSuccess.set(res.linked ? 'Compte existant lié.' : 'Compte créé et lié.');
        this.showParentForm.set(false);
        this.selectedParentId.set(null);
        this.parentEmail.set('');
        this.parentPassword.set('');
        this.loadParents();
        this.allParents.set([]);
        this.parentLoading.set(false);
      },
      error: () => {
        this.error.set('Impossible de lier le compte parent.');
        this.parentLoading.set(false);
      },
    });
  }

  async unlinkParent(userId: string, email: string) {
    const ok = await this.confirmSvc.confirm({
      title: 'Délier le compte parent',
      message: `Supprimer l'accès de ${email} à cet élève ?`,
      confirmLabel: 'Délier',
      type: 'danger',
    });
    if (!ok) return;
    this.familleApi.unlinkParent(this.id, userId).subscribe({
      next: () => this.loadParents(),
      error: () => this.error.set('Impossible de délier le compte.'),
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
        ? `Inscrire ${e.prenom} ${e.nom} à la cantine ?`
        : `Désinscrire ${e.prenom} ${e.nom} de la cantine ?`,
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
        error: () => this.error.set("Impossible d'enregistrer les marqueurs de vulnérabilité."),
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
    const knownCodes = this.nationaliteOptions.map((n) => n.code);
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
      this.editError.set('Le prénom, le nom et la date de naissance sont obligatoires.');
      return;
    }
    if (!nationalite || nationalite === 'OTHER') {
      this.editError.set('Veuillez préciser la nationalité.');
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
          this.editSuccess.set(`Le dossier de ${updated.prenom} ${updated.nom} a été enregistré.`);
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
      title: "Archiver l'élève",
      message: `Archiver le dossier de ${e?.prenom} ${e?.nom} ? Cette action est irréversible.`,
      confirmLabel: 'Archiver',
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
