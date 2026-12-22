import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { injectParentChildSelection } from '../../core/services/parent-child-selection.service';
import { createRequestScope } from '../../shared/utils/request-scope';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule, Location } from '@angular/common';

import { finalize } from 'rxjs';
import { FraisApiService, Frais } from '../../core/services/frais-api.service';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import { Section, SectionsApiService } from '../../core/services/sections-api.service';
import {
  PaiementsMobileApiService,
  PaiementMobileHistorique,
  PaiementMobileTarification,
} from '../../core/services/paiements-mobile-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';
import { placeholderTelephonePourSlugOuPays } from '../../shared/utils/indicatifs-pays';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-mes-paiements',
  standalone: true,
  imports: [ModuleBarComponent, CommonModule, ActionButtonDirective],
  templateUrl: './mes-paiements.component.html',
  styleUrls: ['./mes-paiements.component.scss'],
})
export class MesPaiementsComponent implements OnInit {
  private readonly selection = injectParentChildSelection();
  private readonly childReads = createRequestScope();
  private readonly destroyRef = inject(DestroyRef);
  private readonly page = createRequestScope();
  readonly childrenLoading = signal(true);
  readonly feesFailed = signal(false);
  readonly historyFailed = signal(false);
  readonly historyLoading = signal(true);
  readonly tariffFailed = signal(false);
  readonly confirming = signal(false);
  readonly busy = computed(() => this.initLoading() || this.confirming());
  readonly ts = inject(TranslationService);
  private fraisApi = inject(FraisApiService);
  private elevesApi = inject(ElevesApiService);
  private sectionsApi = inject(SectionsApiService);
  private paiementsMobile = inject(PaiementsMobileApiService);
  private auth = inject(AuthService);
  private location = inject(Location);

  goBack(): void {
    this.location.back();
  }
  private confirm = inject(ConfirmService);

  private locale(): string {
    return { fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA' }[this.ts.lang()];
  }

  typeLabel(t: string): string {
    return this.tOr(`frais.types.${t}`, t);
  }

  statutFraisLabel(s: string): string {
    return this.tOr(`frais.statuts.${s}`, s);
  }

  statutTxLabel(s: string): string {
    return this.tOr(`mesPaiements.statutsTx.${s}`, s);
  }

  private tOr(key: string, fallback: string): string {
    const label = this.ts.t(key);
    return label === key ? fallback : label;
  }
  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';
  readonly userId = this.auth.currentUser()?.userId ?? '';

  eleves = signal<Eleve[]>([]);
  sections = signal<Section[]>([]);
  selectedEleve = signal<string>('');

  fraisList = signal<Frais[]>([]);
  selectedFraisIds = signal<Set<string>>(new Set());
  telephone = signal('');
  readonly placeholderTelephone = computed(() =>
    placeholderTelephonePourSlugOuPays(this.auth.currentUser()?.ecoleSlug),
  );

  historique = signal<PaiementMobileHistorique[]>([]);
  tarification = signal<PaiementMobileTarification | null>(
    environment.paiementMobileTarificationEndpoint
      ? null
      : { fraisSupportesParParents: true, tauxCommission: 1.5, arrondiMultiple: 5 },
  );

  loading = signal(false);
  initLoading = signal(false);
  error = signal<string | null>(null);

  /** Frais payables = IMPAYE ou PARTIEL. */
  fraisAPayer = computed(() =>
    this.fraisList().filter((f) => f.statut !== 'SOLDE' && f.montantDu > f.montantPaye),
  );

  /** Montant total des frais cochés. */
  totalSelectionne = computed(() => {
    const set = this.selectedFraisIds();
    return this.fraisAPayer()
      .filter((f) => set.has(f._id))
      .reduce((s, f) => s + (f.montantDu - f.montantPaye), 0);
  });

  devisPaiement = computed(() => {
    const montantEcole = this.totalSelectionne();
    const tarification = this.tarification();
    if (montantEcole <= 0 || !tarification) {
      return { montantEcole, fraisPaiement: 0, totalParent: montantEcole };
    }
    if (!tarification.fraisSupportesParParents || tarification.tauxCommission === 0) {
      return {
        montantEcole,
        fraisPaiement: 0,
        totalParent: montantEcole,
      };
    }
    const totalBrut = montantEcole / (1 - tarification.tauxCommission / 100);
    const totalParent = this.roundUpToMultiple(totalBrut, tarification.arrondiMultiple);
    return { montantEcole, fraisPaiement: totalParent - montantEcole, totalParent };
  });

  ngOnInit(): void {
    this.loadChildren();
    this.sectionsApi
      .getByEcole(this.ecoleId)
      .pipe(this.page.untilCancelled())
      .subscribe({
        next: (sections) => this.sections.set(sections),
        error: () => this.sections.set([]),
      });
    this.loadHistorique();
    if (environment.paiementMobileTarificationEndpoint) this.loadTariff();
  }

  loadChildren(): void {
    this.childrenLoading.set(true);
    this.error.set(null);
    this.elevesApi
      .getEleves(this.ecoleId)
      .pipe(
        this.page.untilCancelled(),
        finalize(() => this.childrenLoading.set(false)),
      )
      .subscribe({
        next: (list) => {
          this.eleves.set(list);
          if (list.length) this.onSelectEleve(this.selection.initial(list));
        },
        error: () => this.error.set(this.ts.t('parentAideMaison.erreurEnfants')),
      });
  }

  loadTariff(): void {
    this.tariffFailed.set(false);
    this.paiementsMobile
      .getTarification()
      .pipe(this.page.untilCancelled())
      .subscribe({
        next: (tariff) => {
          if (
            typeof tariff?.fraisSupportesParParents !== 'boolean' ||
            !Number.isFinite(tariff.tauxCommission) ||
            tariff.tauxCommission < 0 ||
            tariff.tauxCommission >= 100 ||
            tariff.arrondiMultiple !== 5
          ) {
            this.tariffFailed.set(true);
            return;
          }
          this.tarification.set(tariff);
        },
        error: () => this.tariffFailed.set(true),
      });
  }

  onSelectEleve(eleveId: string): void {
    if (
      this.busy() ||
      this.selectedEleve() === eleveId ||
      !this.eleves().some((e) => e._id === eleveId)
    )
      return;
    this.selectedEleve.set(eleveId);
    this.selection.remember(eleveId);
    this.loadFrais();
  }

  loadFrais(): void {
    const eid = this.selectedEleve();
    if (!eid || this.busy()) return;
    this.childReads.cancel();
    this.fraisList.set([]);
    this.selectedFraisIds.set(new Set());
    this.loading.set(true);
    this.feesFailed.set(false);
    this.error.set(null);
    this.fraisApi
      .listEleve(eid)
      .pipe(
        this.childReads.untilCancelled(),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (frais) => this.fraisList.set(frais),
        error: () => this.feesFailed.set(true),
      });
  }

  loadHistorique(): void {
    this.historyFailed.set(false);
    this.historyLoading.set(true);
    this.paiementsMobile
      .listForParent(this.userId)
      .pipe(
        this.page.untilCancelled(),
        finalize(() => this.historyLoading.set(false)),
      )
      .subscribe({
        next: (h) => this.historique.set(h),
        error: () => this.historyFailed.set(true),
      });
  }

  toggleFrais(id: string): void {
    if (this.busy()) return;
    this.selectedFraisIds.update((set) => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async payerMobile(): Promise<void> {
    if (this.busy() || !this.tarification() || this.loading()) return;
    const eleveId = this.selectedEleve();
    const set = this.selectedFraisIds();
    if (
      !eleveId ||
      !set.size ||
      this.totalSelectionne() <= 0 ||
      this.fraisAPayer().filter((f) => set.has(f._id) && f.eleveId === eleveId).length !== set.size
    ) {
      this.error.set(this.ts.t('mesPaiements.errSelection'));
      return;
    }
    const tel = this.telephone().trim();
    if (!tel || tel.length < 8) {
      this.error.set(this.ts.t('mesPaiements.errNumero'));
      return;
    }

    this.confirming.set(true);
    const total = this.devisPaiement().totalParent;
    let ok: boolean;
    try {
      ok = await this.confirm.confirm({
        title: this.ts.t('mesPaiements.confirmTitre'),
        message:
          `${this.ts.t('mesPaiements.confirmMsg1')} ${this.devisPaiement().totalParent.toLocaleString(this.locale())} FCFA. ` +
          `${this.ts.t('mesPaiements.confirmMsg2')} ${tel}. ` +
          this.ts.t('mesPaiements.confirmSecurite'),
        confirmLabel: this.ts.t('mesPaiements.payer'),
      });
    } finally {
      this.confirming.set(false);
    }
    if (
      !ok ||
      this.destroyRef.destroyed ||
      eleveId !== this.selectedEleve() ||
      this.selectedFraisIds() !== set ||
      this.devisPaiement().totalParent !== total
    )
      return;

    this.initLoading.set(true);
    this.error.set(null);
    this.paiementsMobile
      .initier({
        eleveId,
        fraisIds: Array.from(set),
        telephone: tel,
      })
      .pipe(
        this.page.untilCancelled(),
        finalize(() => this.initLoading.set(false)),
      )
      .subscribe({
        next: (res) => {
          // Redirection vers le fournisseur (Paystack, CinetPay ou PayDunya)
          window.location.assign(res.paymentUrl);
        },
        error: (err) => {
          const msg = err?.error?.message ?? this.ts.t('mesPaiements.erreurInitiation');
          this.error.set(msg);
        },
      });
  }

  statutBadge(s: string): string {
    return s === 'success'
      ? 'np-badge--green'
      : s === 'pending'
        ? 'np-badge--orange'
        : 'np-badge--red';
  }

  /** "JJ-MM-AAAA - Prénom Nom · Classe (Niveau)" — classe omise si l'élève n'en a pas. */
  eleveLabel(eleveId: string): string {
    const e = this.eleves().find((x) => x._id === eleveId);
    if (!e) return '—';
    const section = e.sectionId ? this.sections().find((s) => s._id === e.sectionId) : undefined;
    const nom = `${e.prenom} ${e.nom}`;
    return section ? `${nom} · ${section.nom} (${section.niveau})` : nom;
  }

  private roundUpToMultiple(amount: number, multiple: number): number {
    return Math.ceil(amount / multiple) * multiple;
  }
}
