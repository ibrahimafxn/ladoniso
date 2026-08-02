import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  FraisApiService,
  Frais,
  Paiement,
  DashboardFrais,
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
  imports: [CommonModule, FormsModule, ActionButtonDirective],
  templateUrl: './frais.component.html',
  styleUrl: './frais.component.scss',
})
export class FraisComponent implements OnInit {
  private fraisApi = inject(FraisApiService);
  private auth = inject(AuthService);
  private toast = inject(ToastService);
  private confirm = inject(ConfirmService);
  private anneeActive = inject(AnneeScolaireActiveService);
  readonly ts = inject(TranslationService);
  private location = inject(Location);

  /** Retour navigation (appbar mobile-first). */
  goBack(): void {
    this.location.back();
  }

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
  filterStatut = signal('');

  dashboard = signal<DashboardFrais | null>(null);
  impayes = signal<ImpayeFamille[]>([]);
  fraisList = signal<Frais[]>([]);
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
  pMontant = signal<number | null>(null);
  pMode = signal<ModePaiement>('ESPECES');
  pReference = signal('');
  pSaving = signal(false);
  downloadingId = signal<string | null>(null);
  sendingRappels = signal(false);

  readonly restantDu = computed(() => {
    const f = this.selectedFrais();
    return f ? f.montantDu - f.montantPaye : 0;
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

  ngOnInit() {
    this.anneeActive.resolve().subscribe((code) => {
      this.anneeScol.set(code);
      this.loadAll();
    });
  }

  setTab(t: Tab) {
    this.activeTab.set(t);
    this.loadAll();
  }

  loadAll() {
    this.loadDashboard();
    this.loadFrais();
    this.loadImpayes();
    if (!this.eleves().length) this.loadEleves();
  }

  loadDashboard() {
    this.fraisApi.getDashboard(this.anneeScol()).subscribe({
      next: (d) => this.dashboard.set(d),
      error: () => {},
    });
  }

  loadFrais() {
    this.loading.set(true);
    this.fraisApi.listEcole(this.anneeScol(), this.filterStatut() || undefined).subscribe({
      next: (list) => {
        this.fraisList.set(list);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
      },
    });
  }

  loadImpayes() {
    this.fraisApi.getImpayes(this.anneeScol()).subscribe({
      next: (list) => this.impayes.set(list),
      error: () => {},
    });
  }

  loadEleves() {
    if (!this.ecoleId) {
      this.eleves.set([]);
      this.elevesError.set(
        this.tOr('frais.elevesChargementErreur', 'Impossible de charger les élèves.'),
      );
      return;
    }

    this.elevesLoading.set(true);
    this.elevesError.set(null);
    this.fraisApi.listElevesPourFrais().subscribe({
      next: (list) => {
        this.eleves.set(list.filter((eleve) => eleve.actif));
        this.elevesLoading.set(false);
      },
      error: () => {
        this.eleves.set([]);
        this.elevesLoading.set(false);
        this.elevesError.set(
          this.tOr('frais.elevesChargementErreur', 'Impossible de charger les élèves.'),
        );
      },
    });
  }

  onAnneeChange(a: string) {
    this.anneeScol.set(a);
    this.loadAll();
  }

  // ── Création frais ────────────────────────────────────────────────────
  submitCreateFrais() {
    if (!this.fEleveId() || !this.fLibelle() || !this.fMontant() || this.fSaving()) return;
    this.fSaving.set(true);
    this.fraisApi
      .createFrais({
        eleveId: this.fEleveId(),
        libelle: this.fLibelle(),
        type: this.fType(),
        montantDu: this.fMontant()!,
        anneeScol: this.anneeScol(),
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
          this.fSaving.set(false);
          this.toast.show(this.ts.t('frais.toastErreurCreation'), 'error');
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
  openPaiement(f: Frais) {
    this.selectedFrais.set(f);
    this.pMontant.set(null);
    this.pMode.set('ESPECES');
    this.pReference.set('');
    this.fraisApi.listPaiements(f._id).subscribe({ next: (p) => this.paiements.set(p) });
  }

  closePaiement() {
    this.selectedFrais.set(null);
    this.paiements.set([]);
  }

  submitPaiement() {
    if (!this.pMontant() || this.pSaving()) return;
    this.pSaving.set(true);
    this.fraisApi
      .enregistrerPaiement({
        fraisId: this.selectedFrais()!._id,
        montant: this.pMontant()!,
        modePaiement: this.pMode(),
        reference: this.pReference() || undefined,
      })
      .subscribe({
        next: () => {
          this.pSaving.set(false);
          this.toast.show(this.ts.t('frais.toastPaiement'), 'success');
          this.closePaiement();
          this.loadAll();
        },
        error: (err) => {
          this.pSaving.set(false);
          const msg = err?.error?.message ?? this.ts.t('frais.toastErreurPaiement');
          this.toast.show(msg, 'error');
        },
      });
  }

  downloadRecu(paiement: Paiement) {
    this.downloadingId.set(paiement._id);
    this.fraisApi.downloadRecu(paiement._id).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `recu-${paiement.numeroRecu}.pdf`;
        a.click();
        URL.revokeObjectURL(url);
        this.downloadingId.set(null);
      },
      error: () => {
        this.downloadingId.set(null);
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

  modeLabel(m: ModePaiement): string {
    return this.tOr(`frais.modes.${m}`, m);
  }

  filtreLabel(s: '' | StatutFrais): string {
    return s === '' ? this.ts.t('frais.filtreTous') : this.ts.t(`frais.statutsPluriel.${s}`);
  }

  formatFCFA(n: number): string {
    const locale = { fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA' }[this.ts.lang()];
    return n.toLocaleString(locale) + ' FCFA';
  }

  pct(encaisse: number, du: number): number {
    return du > 0 ? Math.round((encaisse / du) * 100) : 0;
  }

  sendRappels() {
    if (this.sendingRappels()) return;
    this.sendingRappels.set(true);
    this.fraisApi.sendRappels(this.anneeScol()).subscribe({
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
