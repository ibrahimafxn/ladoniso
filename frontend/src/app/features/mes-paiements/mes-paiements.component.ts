import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { finalize, forkJoin } from 'rxjs';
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
import { formatDateNumerique } from '../../shared/utils/date-format';
import { placeholderTelephonePourSlugOuPays } from '../../shared/utils/indicatifs-pays';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-mes-paiements',
  standalone: true,
  imports: [CommonModule, FormsModule, ActionButtonDirective],
  templateUrl: './mes-paiements.component.html',
  styleUrls: ['./mes-paiements.component.scss'],
})
export class MesPaiementsComponent implements OnInit {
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
  tarification = signal<PaiementMobileTarification>({
    fraisSupportesParParents: true,
    tauxCommission: 1.5,
    arrondiMultiple: 5,
  });

  loading = signal(false);
  initLoading = signal(false);
  error = signal<string | null>(null);

  /** Frais payables = IMPAYE ou PARTIEL. */
  fraisAPayer = computed(() => this.fraisList().filter((f) => f.statut !== 'SOLDE'));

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
        totalParent: this.roundUpToMultiple(montantEcole, tarification.arrondiMultiple),
      };
    }
    const totalBrut = montantEcole / (1 - tarification.tauxCommission / 100);
    const totalParent = this.roundUpToMultiple(totalBrut, tarification.arrondiMultiple);
    return { montantEcole, fraisPaiement: totalParent - montantEcole, totalParent };
  });

  ngOnInit(): void {
    this.elevesApi.getEleves(this.ecoleId).subscribe({
      next: (list) => {
        // Le backend filtre déjà au parent connecté
        this.eleves.set(list);
        if (list.length === 1) {
          this.selectedEleve.set(list[0]._id);
          this.loadFrais();
        }
      },
    });
    this.sectionsApi
      .getByEcole(this.ecoleId)
      .subscribe({ next: (sections) => this.sections.set(sections) });
    this.loadHistorique();
    if (environment.paiementMobileTarificationEndpoint) {
      this.paiementsMobile.getTarification().subscribe({
        next: (tarification) => this.tarification.set(tarification),
        error: () => {},
      });
    }
  }

  onSelectEleve(eleveId: string): void {
    this.selectedEleve.set(eleveId);
    this.fraisList.set([]);
    this.selectedFraisIds.set(new Set());
    this.loadFrais();
  }

  private loadFrais(): void {
    const eid = this.selectedEleve();
    if (!eid) return;
    this.loading.set(true);
    this.error.set(null);
    forkJoin({
      frais: this.fraisApi.listEleve(eid),
    })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: ({ frais }) => this.fraisList.set(frais),
        error: () => this.error.set(this.ts.t('mesPaiements.erreurChargement')),
      });
  }

  private loadHistorique(): void {
    this.paiementsMobile.listForParent(this.userId).subscribe({
      next: (h) => this.historique.set(h),
      error: () => {},
    });
  }

  toggleFrais(id: string): void {
    this.selectedFraisIds.update((set) => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async payerMobile(): Promise<void> {
    const set = this.selectedFraisIds();
    if (set.size === 0) {
      this.error.set(this.ts.t('mesPaiements.errSelection'));
      return;
    }
    const tel = this.telephone().trim();
    if (!tel || tel.length < 8) {
      this.error.set(this.ts.t('mesPaiements.errNumero'));
      return;
    }

    const ok = await this.confirm.confirm({
      title: this.ts.t('mesPaiements.confirmTitre'),
      message:
        `${this.ts.t('mesPaiements.confirmMsg1')} ${this.devisPaiement().totalParent.toLocaleString(this.locale())} FCFA. ` +
        `${this.ts.t('mesPaiements.confirmMsg2')} ${tel}. ` +
        this.ts.t('mesPaiements.confirmSecurite'),
      confirmLabel: this.ts.t('mesPaiements.payer'),
    });
    if (!ok) return;

    this.initLoading.set(true);
    this.error.set(null);
    this.paiementsMobile
      .initier({
        eleveId: this.selectedEleve(),
        fraisIds: Array.from(set),
        telephone: tel,
      })
      .pipe(finalize(() => this.initLoading.set(false)))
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
    const naissance = formatDateNumerique(e.dateNaissance);
    const nom = `${naissance} - ${e.prenom} ${e.nom}`;
    return section ? `${nom} · ${section.nom} (${section.niveau})` : nom;
  }

  private roundUpToMultiple(amount: number, multiple: number): number {
    return Math.ceil(amount / multiple) * multiple;
  }
}
