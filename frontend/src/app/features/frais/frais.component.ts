import { SortMenu } from '../../shared/sort/sort-menu';
import { ListSort, SortHeader, Order, orderRows } from '../../shared/sort/list-sort';
import { ModuleBannerComponent } from '../../shared/module-banner/module-banner.component';
import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { messageErreurApi } from '../../core/http/message-erreur';
import { switchMap } from 'rxjs';
import { RouterLink } from '@angular/router';
import { Component, ElementRef, inject, signal, computed, OnInit, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  FraisApiService,
  Frais,
  Paiement,
  DashboardFrais,
  FiltresRecouvrement,
  ImpayeFamille,
  TypeFrais,
  StatutFrais,
  ModePaiement,
  EleveFraisOption,
} from '../../core/services/frais-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { ConfirmService } from '../../core/services/confirm.service';
import {
  schoolYearOptionsForContext,
  currentSchoolYearForContext,
} from '../../shared/utils/school-year';
import { AnneeScolaireActiveService } from '../../core/services/annee-scolaire-active.service';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

type Tab = 'dashboard' | 'frais' | 'impayes';

@Component({
  selector: 'app-frais',
  standalone: true,
  imports: [SortMenu, ListSort, SortHeader,
    ModuleBarComponent,
    ModuleBannerComponent,
    CommonModule,
    FormsModule,
    RouterLink,
    ActionButtonDirective,
  ],
  templateUrl: './frais.component.html',
  styleUrl: './frais.component.scss',
})
export class FraisComponent implements OnInit {
  readonly impayesTries = computed(() => orderRows(this.impayes(), this.triListe()));
  readonly triListe = signal<Order | null>(null);
  readonly triFraisValeurs = { nature: (f: Frais) => this.typeLabel(f.type), etat: (f: Frais) => this.statutLabel(f.statut) };

  private fraisApi = inject(FraisApiService);
  private auth = inject(AuthService);
  private toast = inject(ToastService);
  private confirm = inject(ConfirmService);
  private anneeActive = inject(AnneeScolaireActiveService);
  readonly ts = inject(TranslationService);
  private dashboardRequestId = 0;
  private fraisRequestId = 0;
  private impayesRequestId = 0;
  private elevesRequestId = 0;
  private paiementsRequestId = 0;

  readonly ANNEES = schoolYearOptionsForContext(this.auth.currentUser());
  readonly TYPES: TypeFrais[] = [
    'INSCRIPTION',
    'MENSUALITE',
    'SORTIE',
    'MATERIEL',
    'CANTINE',
    'AUTRE',
  ];
  readonly MODES: ModePaiement[] = ['ESPECES', 'MOBILE_MONEY', 'VIREMENT', 'CHEQUE'];
  /** '' = aucun filtre (tous les statuts). */
  readonly STATUT_FILTERS: ('' | StatutFrais)[] = ['', 'IMPAYE', 'PARTIEL', 'SOLDE'];

  activeTab = signal<Tab>('dashboard');
  /* Valeur initiale = repli contexte, corrigée dans ngOnInit() par
     AnneeScolaireActiveService.resolve() vers l'année réellement active
     en base (School.anneeScolaireActive) avant le premier chargement. */
  anneeScol = signal(currentSchoolYearForContext(this.auth.currentUser()));
  filterStatut = signal<'' | StatutFrais>('');

  readonly filtres = signal<FiltresRecouvrement>({});
  readonly nbFiltres = computed(() => Object.values(this.filtres()).filter(Boolean).length);
  readonly classes = computed(() => {
    const classes = new Map<string, string>();
    for (const eleve of this.eleves()) {
      if (eleve.actif && eleve.sectionId && eleve.classe)
        classes.set(eleve.sectionId, eleve.classe);
    }
    return [...classes].sort((a, b) => a[1].localeCompare(b[1], this.ts.lang(), { numeric: true }));
  });

  private readonly zoneFinances = viewChild<ElementRef<HTMLElement>>('zoneFinances');
  readonly hauteurVisible = signal<number | null>(null);

  private stabiliserVue(): void {
    const zone = this.zoneFinances()?.nativeElement;
    if (!zone) return;
    // Si les résultats raccourcissent, préserver seulement la hauteur nécessaire
    // au défilement actuel. Aucune restauration tardive après un geste manuel.
    const { top, height } = zone.getBoundingClientRect();
    const visible = Math.max(0, window.innerHeight - top);
    this.hauteurVisible.set(Math.ceil(Math.min(height, visible)));
  }

  appliquerFiltres(choix: FiltresRecouvrement | null): void {
    this.stabiliserVue();
    this.filtres.set(choix ? { ...this.filtres(), ...choix } : {});
    this.loadDashboard();
  }

  formatTaux(taux: number | null): string {
    if (taux == null || !Number.isFinite(taux)) return '—';
    return (
      taux.toLocaleString(this.ts.lang(), {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }) + ' %'
    );
  }

  dashboard = signal<DashboardFrais | null>(null);
  dashboardLoading = signal(false);
  dashboardError = signal<string | null>(null);
  impayes = signal<ImpayeFamille[]>([]);
  impayesLoading = signal(false);
  impayesError = signal<string | null>(null);
  fraisList = signal<Frais[]>([]);
  fraisError = signal<string | null>(null);
  eleves = signal<EleveFraisOption[]>([]);
  elevesLoading = signal(false);
  elevesError = signal<string | null>(null);
  eleveSearch = signal('');

  loading = signal(false);
  errorMsg = signal<string | null>(null);

  // ── Formulaire création frais ─────────────────────────────────────────
  showCreateForm = signal(false);
  fEleveId = signal('');
  fLibelle = signal('');
  fType = signal<TypeFrais>('MENSUALITE');
  fMontant = signal<number | null>(null);
  fEcheance = signal('');
  fSaving = signal(false);

  // ── Formulaire paiement ───────────────────────────────────────────────
  selectedFrais = signal<Frais | null>(null);
  paiements = signal<Paiement[]>([]);
  paiementsLoading = signal(false);
  paiementsError = signal<string | null>(null);
  pMontant = signal<number | null>(null);
  pMode = signal<ModePaiement>('ESPECES');
  pReference = signal('');
  pSaving = signal(false);
  downloadingId = signal<string | null>(null);
  sendingRappels = signal(false);

  readonly restantDu = computed(() => {
    const f = this.selectedFrais();
    return f ? Math.max(0, f.montantDu - f.montantPaye) : 0;
  });

  readonly montantFraisValide = computed(() => this.isPositiveAmount(this.fMontant()));

  readonly montantPaiementValide = computed(() => {
    const montant = this.pMontant();
    return !!this.selectedFrais() && this.isPositiveAmount(montant) && montant <= this.restantDu();
  });

  // Les trois compteurs et les lignes proviennent de la même lecture annuelle.
  readonly effectifsFrais = computed(() => {
    const totaux = { '': this.fraisList().length, IMPAYE: 0, PARTIEL: 0, SOLDE: 0 };
    for (const frais of this.fraisList()) totaux[frais.statut]++;
    return totaux;
  });

  readonly dernierRecu = signal<Paiement | null>(null);
  readonly dernierFrais = computed(() => {
    const recu = this.dernierRecu();
    return recu ? this.fraisList().find((f) => f._id === recu.fraisId) : undefined;
  });

  readonly filteredFrais = computed(() => {
    const s = this.filterStatut();
    return s ? this.fraisList().filter((f) => f.statut === s) : this.fraisList();
  });

  readonly selectedEleve = computed(
    () => this.eleves().find((eleve) => eleve._id === this.fEleveId()) ?? null,
  );

  readonly filteredElevesForCreate = computed(() => {
    const query = this.normalizeSearch(this.eleveSearch());
    const eleves = [...this.eleves()]
      .filter((eleve) => eleve.actif)
      .sort((a, b) => this.eleveNameLabel(a).localeCompare(this.eleveNameLabel(b), this.ts.lang()));

    if (!query) return eleves;

    return eleves.filter((eleve) => {
      const label = `${this.eleveNameLabel(eleve)} ${this.eleveClasseLabel(eleve)}`;
      return this.normalizeSearch(label).includes(query);
    });
  });

  get ecoleId() {
    return this.auth.currentUser()?.ecoleId ?? '';
  }

  ngOnInit(): void {
    if (!this.ecoleId) {
      this.clearMainData();
      this.errorMsg.set(this.tOr('frais.erreurEcole', 'Aucune école associée à ce compte.'));
      return;
    }

    this.anneeActive.resolve().subscribe({
      next: (code) => {
        if (code) this.anneeScol.set(code);
        this.loadAll();
      },
      error: () => this.loadAll(),
    });
  }

  setTab(t: Tab): void {
    this.stabiliserVue();
    this.activeTab.set(t);
    if (!this.hasLoadContext()) return;
    if (t === 'dashboard') this.loadDashboard();
    if (t === 'frais') this.loadFrais();
    if (t === 'impayes') this.loadImpayes();
    if (!this.eleves().length && !this.elevesLoading()) this.loadEleves();
  }

  loadAll(): void {
    if (!this.hasLoadContext()) return;
    this.errorMsg.set(null);
    this.loadDashboard();
    this.loadFrais();
    this.loadImpayes();
    if (!this.eleves().length && !this.elevesLoading()) this.loadEleves();
  }

  loadDashboard(recontroler = false): void {
    const anneeScol = this.anneeScol().trim();
    if (!anneeScol) return;

    const requestId = ++this.dashboardRequestId;
    this.dashboardLoading.set(true);
    this.dashboardError.set(null);
    const filtres = this.filtres();
    if (filtres.debut && filtres.fin && filtres.debut > filtres.fin) {
      this.dashboard.set(null);
      this.dashboardError.set(this.ts.t('frais.periodeInvalide'));
      this.dashboardLoading.set(false);
      return;
    }
    if (this.dashboard()?.anneeScol !== anneeScol) this.dashboard.set(null);
    const lecture = this.fraisApi.getDashboard(anneeScol, filtres);
    const requete = recontroler
      ? this.fraisApi.verifierIntegrite(anneeScol).pipe(switchMap(() => lecture))
      : lecture;
    requete.subscribe({
      next: (d) => {
        if (requestId !== this.dashboardRequestId || anneeScol !== this.anneeScol().trim()) {
          return;
        }
        this.dashboard.set(d);
        this.dashboardLoading.set(false);
      },
      error: () => {
        if (requestId !== this.dashboardRequestId) return;
        const msg = this.tOr('frais.erreurChargement', 'Impossible de charger les frais.');
        this.dashboard.set(null);
        this.dashboardError.set(msg);
        this.dashboardLoading.set(false);
      },
    });
  }

  loadFrais(): void {
    const anneeScol = this.anneeScol().trim();
    if (!anneeScol) return;

    const requestId = ++this.fraisRequestId;
    this.loading.set(true);
    this.fraisError.set(null);
    this.fraisApi.listEcole(anneeScol).subscribe({
      next: (list) => {
        if (
          requestId !== this.fraisRequestId ||
          anneeScol !== this.anneeScol().trim()
        ) {
          return;
        }
        this.fraisList.set(list);
        this.loading.set(false);
      },
      error: () => {
        if (requestId !== this.fraisRequestId) return;
        const msg = this.tOr('frais.erreurChargement', 'Impossible de charger les frais.');
        this.fraisList.set([]);
        this.fraisError.set(msg);
        this.loading.set(false);
      },
    });
  }

  loadImpayes(): void {
    const anneeScol = this.anneeScol().trim();
    if (!anneeScol) return;

    const requestId = ++this.impayesRequestId;
    this.impayesLoading.set(true);
    this.impayesError.set(null);
    this.fraisApi.getImpayes(anneeScol).subscribe({
      next: (list) => {
        if (requestId !== this.impayesRequestId || anneeScol !== this.anneeScol().trim()) {
          return;
        }
        this.impayes.set(list);
        this.impayesLoading.set(false);
      },
      error: () => {
        if (requestId !== this.impayesRequestId) return;
        const msg = this.tOr('frais.erreurChargement', 'Impossible de charger les frais.');
        this.impayes.set([]);
        this.impayesError.set(msg);
        this.impayesLoading.set(false);
      },
    });
  }

  loadEleves(): void {
    if (!this.ecoleId) {
      this.eleves.set([]);
      this.elevesError.set(
        this.tOr('frais.elevesChargementErreur', 'Impossible de charger les élèves.'),
      );
      return;
    }

    const requestId = ++this.elevesRequestId;
    this.elevesLoading.set(true);
    this.elevesError.set(null);
    this.fraisApi.listElevesPourFrais().subscribe({
      next: (list) => {
        if (requestId !== this.elevesRequestId) return;
        this.eleves.set(list.filter((eleve) => eleve.actif));
        this.elevesLoading.set(false);
      },
      error: () => {
        if (requestId !== this.elevesRequestId) return;
        this.eleves.set([]);
        this.elevesLoading.set(false);
        this.elevesError.set(
          this.tOr('frais.elevesChargementErreur', 'Impossible de charger les élèves.'),
        );
      },
    });
  }

  onAnneeChange(a: string): void {
    if (this.pSaving()) return;

    const nextAnnee = a.trim();
    if (!nextAnnee || nextAnnee === this.anneeScol()) return;
    this.stabiliserVue();
    this.filtres.set({});
    this.dernierRecu.set(null);
    this.anneeScol.set(nextAnnee);
    this.closePaiement();
    this.loadAll();
  }

  setFiltreStatut(statut: '' | StatutFrais): void {
    this.stabiliserVue();
    this.filterStatut.set(statut);
  }

  toggleCreateForm(): void {
    const next = !this.showCreateForm();
    this.showCreateForm.set(next);
    if (!next) {
      this.resetCreateForm();
      return;
    }
    if (!this.eleves().length && !this.elevesLoading()) this.loadEleves();
  }

  setMontantFrais(value: string | number | null): void {
    this.fMontant.set(this.parseMontantInput(value));
  }

  setMontantPaiement(value: string | number | null): void {
    this.pMontant.set(this.parseMontantInput(value));
  }

  // ── Création frais ────────────────────────────────────────────────────
  submitCreateFrais(): void {
    const montantDu = this.fMontant();
    const libelle = this.fLibelle().trim();
    const anneeScol = this.anneeScol().trim();
    if (
      !this.fEleveId() ||
      !libelle ||
      !this.isPositiveAmount(montantDu) ||
      !anneeScol ||
      this.fSaving()
    ) {
      return;
    }

    this.fSaving.set(true);
    this.errorMsg.set(null);
    this.fraisApi
      .createFrais({
        eleveId: this.fEleveId(),
        libelle,
        type: this.fType(),
        montantDu,
        anneeScol,
        dateEcheance: this.fEcheance() || undefined,
      })
      .subscribe({
        next: () => {
          this.fSaving.set(false);
          this.showCreateForm.set(false);
          this.resetCreateForm();
          this.toast.show(this.ts.t('frais.toastCree'), 'success');
          this.loadAll();
        },
        error: () => {
          const msg = this.ts.t('frais.toastErreurCreation');
          this.fSaving.set(false);
          this.errorMsg.set(msg);
          this.toast.show(msg, 'error');
        },
      });
  }

  resetCreateForm() {
    this.fEleveId.set('');
    this.eleveSearch.set('');
    this.fLibelle.set('');
    this.fType.set('MENSUALITE');
    this.fMontant.set(null);
    this.fEcheance.set('');
  }

  async deleteFrais(f: Frais) {
    const ok = await this.confirm.confirm({
      title: this.ts.t('common.delete'),
      message: `${this.ts.t('frais.confirmSupprimer')} "${f.libelle}" ?`,
    });
    if (!ok) return;
    this.fraisApi.deleteFrais(f._id).subscribe({
      next: () => {
        this.toast.show(this.ts.t('frais.toastSupprime'), 'success');
        this.loadAll();
      },
      error: () => this.toast.show(this.ts.t('frais.toastErreurSuppression'), 'error'),
    });
  }

  // ── Paiement ──────────────────────────────────────────────────────────
  openPaiement(f: Frais): void {
    this.selectedFrais.set(f);
    this.paiements.set([]);
    this.paiementsError.set(null);
    this.paiementsLoading.set(true);
    this.pMontant.set(null);
    this.pMode.set('ESPECES');
    this.pReference.set('');

    const fraisId = f._id;
    const requestId = ++this.paiementsRequestId;
    this.fraisApi.listPaiements(fraisId).subscribe({
      next: (p) => {
        if (requestId !== this.paiementsRequestId || this.selectedFrais()?._id !== fraisId) {
          return;
        }
        this.paiements.set(p);
        this.paiementsLoading.set(false);
      },
      error: () => {
        if (requestId !== this.paiementsRequestId) return;
        this.paiements.set([]);
        this.paiementsError.set(
          this.tOr('frais.erreurHistorique', "Impossible de charger l'historique."),
        );
        this.paiementsLoading.set(false);
      },
    });
  }

  closePaiement(): void {
    if (this.pSaving()) return;

    this.paiementsRequestId++;
    this.selectedFrais.set(null);
    this.paiements.set([]);
    this.paiementsLoading.set(false);
    this.paiementsError.set(null);
    this.pMontant.set(null);
    this.pMode.set('ESPECES');
    this.pReference.set('');
  }

  submitPaiement(): void {
    const selected = this.selectedFrais();
    const montant = this.pMontant();
    if (
      !selected ||
      !this.isPositiveAmount(montant) ||
      montant > this.restantDu() ||
      this.pSaving()
    ) {
      return;
    }

    const reference = this.pReference().trim();
    this.pSaving.set(true);
    this.fraisApi
      .enregistrerPaiement({
        fraisId: selected._id,
        montant,
        modePaiement: this.pMode(),
        reference: reference || undefined,
      })
      .subscribe({
        next: (recu) => {
          this.dernierRecu.set(recu);
          this.pSaving.set(false);
          this.toast.show(this.ts.t('frais.toastPaiement'), 'success');
          this.closePaiement();
          this.loadAll();
        },
        error: (err) => {
          this.pSaving.set(false);
          const msg = messageErreurApi(err, this.ts.t('frais.toastErreurPaiement'));
          this.toast.show(msg, 'error');
        },
      });
  }

  downloadRecu(paiement: Paiement): void {
    const paiementId = paiement._id;
    this.downloadingId.set(paiementId);
    this.fraisApi.downloadRecu(paiementId).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `recu-${paiement.numeroRecu}.pdf`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 0);
        if (this.downloadingId() === paiementId) this.downloadingId.set(null);
      },
      error: () => {
        if (this.downloadingId() === paiementId) this.downloadingId.set(null);
        this.toast.show(this.ts.t('frais.toastErreurTelechargement'), 'error');
      },
    });
  }

  // ── Utilitaires ───────────────────────────────────────────────────────
  /** Traduit `key`, ou retourne `fallback` si la clé est absente du bundle. */
  private tOr(key: string, fallback: string): string {
    const label = this.ts.t(key);
    return label === key ? fallback : label;
  }

  private hasLoadContext(): boolean {
    if (!this.ecoleId) {
      this.clearMainData();
      this.errorMsg.set(this.tOr('frais.erreurEcole', 'Aucune école associée à ce compte.'));
      return false;
    }

    if (!this.anneeScol().trim()) {
      this.clearMainData();
      this.errorMsg.set(this.tOr('frais.erreurChargement', 'Impossible de charger les frais.'));
      return false;
    }

    return true;
  }

  private clearMainData(): void {
    this.dashboardRequestId++;
    this.fraisRequestId++;
    this.impayesRequestId++;
    this.dashboard.set(null);
    this.dernierRecu.set(null);
    this.fraisList.set([]);
    this.impayes.set([]);
    this.dashboardError.set(null);
    this.fraisError.set(null);
    this.impayesError.set(null);
    this.dashboardLoading.set(false);
    this.loading.set(false);
    this.impayesLoading.set(false);
  }

  statutLabel(s: StatutFrais): string {
    return this.tOr(`frais.statuts.${s}`, s);
  }

  selectEleve(eleve: EleveFraisOption): void {
    this.fEleveId.set(eleve._id);
    this.eleveSearch.set('');
  }

  clearSelectedEleve(): void {
    this.fEleveId.set('');
    this.eleveSearch.set('');
  }

  eleveNameLabel(eleve: Pick<EleveFraisOption, 'prenom' | 'nom'>): string {
    return `${eleve.nom.toLocaleUpperCase()} ${eleve.prenom}`.trim();
  }

  eleveClasseLabel(eleve: Pick<EleveFraisOption, 'classe'>): string {
    return eleve.classe ?? this.tOr('frais.classeNonAffectee', 'Sans classe');
  }

  eleveInitiales(eleve: Pick<EleveFraisOption, 'prenom' | 'nom'>): string {
    return `${eleve.prenom[0] ?? ''}${eleve.nom[0] ?? ''}`.toLocaleUpperCase();
  }

  eleveLabel(eleve: Pick<EleveFraisOption, 'prenom' | 'nom' | 'classe'>): string {
    return `${this.eleveNameLabel(eleve)} · ${this.eleveClasseLabel(eleve)}`;
  }

  private normalizeSearch(value: string): string {
    return value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLocaleLowerCase()
      .trim();
  }

  typeLabel(t: TypeFrais): string {
    return this.tOr(`frais.types.${t}`, t);
  }

  modeLabel(m: string): string {
    return this.tOr(`frais.modes.${m}`, m);
  }

  filtreLabel(s: '' | StatutFrais): string {
    return s === '' ? this.ts.t('frais.filtreTous') : this.ts.t(`frais.statutsPluriel.${s}`);
  }

  formatFCFA(n: number): string {
    const locale = { fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA' }[this.ts.lang()];
    const amount = Number.isFinite(n) ? n : 0;
    return amount.toLocaleString(locale) + ' FCFA';
  }

  pct(encaisse: number, du: number): number {
    if (du <= 0 || !Number.isFinite(encaisse) || !Number.isFinite(du)) return 0;
    return Math.max(0, Math.min(100, Math.round((encaisse / du) * 100)));
  }

  private parseMontantInput(value: string | number | null): number | null {
    if (value === null || value === '') return null;
    const montant = Number(value);
    return Number.isFinite(montant) ? montant : null;
  }

  private isPositiveAmount(value: number | null): value is number {
    return typeof value === 'number' && Number.isFinite(value) && value > 0;
  }

  async sendRappels(): Promise<void> {
    const anneeScol = this.anneeScol().trim();
    if (this.sendingRappels() || this.impayes().length === 0 || !anneeScol) return;
    const ok = await this.confirm.confirm({
      title: this.ts.t('frais.envoyerRappels'),
      message: this.ts.t('frais.confirmerRelance') + ' ' + anneeScol,
    });
    if (!ok || this.sendingRappels() || this.anneeScol().trim() !== anneeScol) return;
    this.sendingRappels.set(true);
    this.fraisApi.sendRappels(anneeScol).subscribe({
      next: (res) => {
        this.sendingRappels.set(false);
        this.toast.show(`${res.envoyes} ${this.ts.t('frais.toastRappels')}`, 'success');
      },
      error: () => {
        this.sendingRappels.set(false);
        this.toast.show(this.ts.t('frais.toastErreurRappels'), 'error');
      },
    });
  }
}
