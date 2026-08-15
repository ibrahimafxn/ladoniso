import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule, DatePipe, Location } from '@angular/common';
import { finalize } from 'rxjs';
import {
  InscriptionsApiService,
  ReinscriptionStatut,
  ReinscriptionSummary,
  ReinscriptionDetail,
} from '../../core/services/inscriptions-api.service';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import { SectionsApiService, Section } from '../../core/services/sections-api.service';

import { AuthService } from '../../core/auth/auth.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { ToastService } from '../../core/services/toast.service';
import { TranslationService } from '../../core/services/translation.service';
import { currentSchoolYearForContext } from '../../shared/utils/school-year';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';
import { AnneeScolaireActiveService } from '../../core/services/annee-scolaire-active.service';

/** Filtre d'affichage de la liste des dossiers de réinscription. */
type ReinscriptionFiltre = 'toutes' | ReinscriptionStatut;

@Component({
  selector: 'app-inscriptions',
  standalone: true,
  imports: [CommonModule, DatePipe, ActionButtonDirective],
  templateUrl: './inscriptions.component.html',
  styleUrl: './inscriptions.component.scss',
})
export class InscriptionsComponent implements OnInit {
  private inscriptionsApi = inject(InscriptionsApiService);
  readonly auth = inject(AuthService);
  private confirmSvc = inject(ConfirmService);
  private toast = inject(ToastService);
  private elevesApi = inject(ElevesApiService);
  private sectionsApi = inject(SectionsApiService);
  private anneeActive = inject(AnneeScolaireActiveService);
  readonly ts = inject(TranslationService);
  private location = inject(Location);

  /** Retour navigation (appbar mobile-first). */
  goBack(): void {
    this.location.back();
  }

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';

  eleves = signal<Eleve[]>([]);
  sections = signal<Section[]>([]);
  sectionsReady = signal(false);
  private elevesLoadSeq = 0;
  private sectionsLoadSeq = 0;
  private reinscriptionsLoadSeq = 0;
  private dossierLoadSeq = 0;

  // Élèves groupés par section pour le récapitulatif
  elevesBySection = computed(() => {
    const map = new Map<string, { section: Section; eleves: Eleve[] }>();
    for (const s of this.sectionsActivesAnnee()) {
      map.set(s._id, { section: s, eleves: [] });
    }
    for (const e of this.eleves().filter((e) => e.actif && e.sectionId)) {
      const entry = map.get(e.sectionId!);
      if (entry) entry.eleves.push(e);
    }
    return [...map.values()];
  });

  sectionsActivesAnnee = computed(() =>
    this.sections().filter((s) => s.active && s.anneeScol === this.anneeScol()),
  );

  elevesNonInscrits = computed(() => {
    if (!this.sectionsReady()) return [];
    const sectionIdsCourants = new Set(this.sectionsActivesAnnee().map((s) => s._id));
    return this.eleves().filter(
      (e) => e.actif && (!e.sectionId || !sectionIdsCourants.has(e.sectionId)),
    );
  });

  elevesTransferables = computed(() => {
    if (!this.sectionsReady()) return [];
    const sectionIdsCourants = new Set(this.sectionsActivesAnnee().map((s) => s._id));
    return this.eleves().filter(
      (e) => e.actif && !!e.sectionId && sectionIdsCourants.has(e.sectionId),
    );
  });

  sectionsPourTransfert = computed(() => {
    const eleve = this.eleves().find((e) => e._id === this.changerEleveId());
    return this.sectionsActivesAnnee().filter((section) => section._id !== eleve?.sectionId);
  });

  eleveId = signal('');
  sectionId = signal('');
  anneeScol = signal(currentSchoolYearForContext(this.auth.currentUser()));

  changerEleveId = signal('');
  nouvelleSectionId = signal('');

  loading = signal(false);
  error = signal<string | null>(null);
  success = signal<string | null>(null);

  // ── Réinscriptions : instruction administrative ─────────────────────────
  reinscriptions = signal<ReinscriptionSummary[]>([]);
  reinscriptionCompteurs = signal({ soumise: 0, validee: 0, rejetee: 0 });
  reinscriptionsLoading = signal(false);
  reinscriptionFiltre = signal<ReinscriptionFiltre>('soumise');
  /** Id du dossier déplié — le détail s'affiche dès le clic (état chargement). */
  dossierOuvertId = signal<string | null>(null);
  /** Dossier actuellement déplié (détail déchiffré, chargé à la demande). */
  reinscriptionOuverte = signal<ReinscriptionDetail | null>(null);
  reinscriptionDetailLoading = signal(false);
  /** Décision en cours d'envoi (id du dossier) — désactive les boutons. */
  decisionEnCours = signal<string | null>(null);
  /** Surcharges manuelles de la décision (homonymes / classe pleine). */
  decisionEleveId = signal('');
  decisionSectionId = signal('');
  motifRejet = signal('');

  readonly reinscriptionsFiltrees = computed(() => {
    const filtre = this.reinscriptionFiltre();
    const items = this.reinscriptions();
    return filtre === 'toutes' ? items : items.filter((r) => r.statut === filtre);
  });

  /** Classes proposées pour la décision : celles de l'année du dossier ouvert. */
  readonly sectionsPourDecision = computed(() => {
    const dossier = this.reinscriptionOuverte();
    if (!dossier) return [];
    return this.sections().filter((s) => s.anneeScol === dossier.anneeScol && s.active);
  });

  ngOnInit(): void {
    if (!this.ecoleId) {
      this.error.set(this.ts.t('inscriptions.erreurEcole'));
      return;
    }

    this.anneeActive.resolve().subscribe({
      next: (code) => {
        this.anneeScol.set(code);
        this.loadSections(code);
        this.loadReinscriptions(code);
      },
      error: () => {
        this.loadSections(this.anneeScol());
        this.loadReinscriptions(this.anneeScol());
      },
    });
    this.loadEleves();
  }

  loadEleves(): void {
    const requestSeq = ++this.elevesLoadSeq;
    this.elevesApi.getEleves(this.ecoleId).subscribe({
      next: (data) => {
        if (requestSeq !== this.elevesLoadSeq) return;
        this.eleves.set(data);
      },
      error: () => {
        if (requestSeq !== this.elevesLoadSeq) return;
        this.eleves.set([]);
        this.error.set(this.ts.t('inscriptions.erreurChargementEleves'));
      },
    });
  }

  loadSections(anneeScol = this.anneeScol()): void {
    const requestSeq = ++this.sectionsLoadSeq;
    this.sectionsReady.set(false);
    this.sectionsApi.getByEcole(this.ecoleId, anneeScol).subscribe({
      next: (data) => {
        if (requestSeq !== this.sectionsLoadSeq) return;
        this.sections.set(data);
        this.sectionsReady.set(true);
        this.pruneSelections();
      },
      error: () => {
        if (requestSeq !== this.sectionsLoadSeq) return;
        this.sections.set([]);
        this.sectionsReady.set(false);
        this.pruneSelections();
        this.error.set(this.ts.t('inscriptions.erreurChargementSections'));
      },
    });
  }

  setAnneeScol(value: string): void {
    const next = value.trim();
    this.anneeScol.set(next);
    this.sectionId.set('');
    this.nouvelleSectionId.set('');
    if (next) this.loadSections(next);
    else {
      this.sections.set([]);
      this.sectionsReady.set(false);
    }
  }

  setChangerEleveId(value: string): void {
    this.changerEleveId.set(value);
    if (!this.sectionsPourTransfert().some((section) => section._id === this.nouvelleSectionId())) {
      this.nouvelleSectionId.set('');
    }
  }

  // ── Réinscriptions ──────────────────────────────────────────────────────
  loadReinscriptions(anneeScol = this.anneeScol()): void {
    const requestSeq = ++this.reinscriptionsLoadSeq;
    this.reinscriptionsLoading.set(true);
    this.inscriptionsApi
      .getReinscriptions({ anneeScol })
      .pipe(
        finalize(() => {
          if (requestSeq === this.reinscriptionsLoadSeq) {
            this.reinscriptionsLoading.set(false);
          }
        }),
      )
      .subscribe({
        next: (res) => {
          if (requestSeq !== this.reinscriptionsLoadSeq) return;
          this.reinscriptions.set(res.items);
          this.reinscriptionCompteurs.set(res.compteurs);
        },
        error: () => {
          if (requestSeq !== this.reinscriptionsLoadSeq) return;
          this.reinscriptions.set([]);
          this.reinscriptionCompteurs.set({ soumise: 0, validee: 0, rejetee: 0 });
          this.error.set(this.ts.t('inscriptions.erreurChargementReinscriptions'));
        },
      });
  }

  setReinscriptionFiltre(filtre: ReinscriptionFiltre): void {
    this.reinscriptionFiltre.set(filtre);
    this.fermerDossier();
  }

  /** Déplie/replie un dossier ; le détail (déchiffré) est chargé à la demande. */
  toggleDossier(reinscription: ReinscriptionSummary): void {
    if (this.dossierOuvertId() === reinscription._id) {
      this.fermerDossier();
      return;
    }
    this.fermerDossier();
    this.dossierOuvertId.set(reinscription._id);
    this.reinscriptionDetailLoading.set(true);
    const requestSeq = ++this.dossierLoadSeq;
    this.inscriptionsApi
      .getReinscriptionDetail(reinscription._id)
      .pipe(
        finalize(() => {
          if (requestSeq === this.dossierLoadSeq) {
            this.reinscriptionDetailLoading.set(false);
          }
        }),
      )
      .subscribe({
        next: (detail) => {
          // Le dossier peut avoir été refermé pendant le chargement.
          if (requestSeq === this.dossierLoadSeq && this.dossierOuvertId() === detail._id) {
            this.reinscriptionOuverte.set(detail);
          }
        },
        error: () => {
          if (requestSeq !== this.dossierLoadSeq) return;
          this.fermerDossier(); // évite une carte figée sur « Chargement… »
          this.error.set(this.ts.t('inscriptions.erreurChargementDossier'));
        },
      });
  }

  fermerDossier(): void {
    this.dossierLoadSeq++;
    this.reinscriptionDetailLoading.set(false);
    this.dossierOuvertId.set(null);
    this.reinscriptionOuverte.set(null);
    this.decisionEleveId.set('');
    this.decisionSectionId.set('');
    this.motifRejet.set('');
  }

  async valider(reinscription: ReinscriptionSummary): Promise<void> {
    const ok = await this.confirmSvc.confirm({
      title: this.ts.t('inscriptions.confirmValiderTitre'),
      message:
        `${this.ts.t('inscriptions.confirmValiderAvant')} ${reinscription.enfantNomComplet} ` +
        `(${reinscription.niveauDemande} - ${reinscription.anneeScol}) ? ` +
        this.ts.t('inscriptions.confirmValiderApres'),
    });
    if (!ok) return;

    this.decisionEnCours.set(reinscription._id);
    this.error.set(null);
    this.inscriptionsApi
      .validerReinscription(reinscription._id, {
        eleveId: this.decisionEleveId() || undefined,
        sectionId: this.decisionSectionId() || undefined,
      })
      .pipe(finalize(() => this.decisionEnCours.set(null)))
      .subscribe({
        next: (res) => {
          this.toast.success(res.message);
          this.fermerDossier();
          this.loadReinscriptions();
          this.loadEleves(); // reflète l'affectation dans le récapitulatif
        },
        error: (err) => this.error.set(this.messageErreur(err)),
      });
  }

  async rejeter(reinscription: ReinscriptionSummary): Promise<void> {
    const ok = await this.confirmSvc.confirm({
      title: this.ts.t('inscriptions.confirmRejeterTitre'),
      message: `${this.ts.t('inscriptions.confirmRejeterMessage')} ${reinscription.enfantNomComplet} ?`,
      type: 'danger',
    });
    if (!ok) return;

    this.decisionEnCours.set(reinscription._id);
    this.error.set(null);
    this.inscriptionsApi
      .rejeterReinscription(reinscription._id, this.motifRejet() || undefined)
      .pipe(finalize(() => this.decisionEnCours.set(null)))
      .subscribe({
        next: () => {
          this.toast.success(this.ts.t('inscriptions.reinscRejetSucces'));
          this.fermerDossier();
          this.loadReinscriptions();
        },
        error: (err) => this.error.set(this.messageErreur(err)),
      });
  }

  statutLabel(statut: ReinscriptionStatut): string {
    if (statut === 'validee') return this.ts.t('inscriptions.reinscStatutValidee');
    if (statut === 'rejetee') return this.ts.t('inscriptions.reinscStatutRejetee');
    return this.ts.t('inscriptions.reinscStatutSoumise');
  }

  /**
   * Champs lisibles du dossier déchiffré pour l'instruction (le payload
   * complet est celui du formulaire public de réinscription).
   */
  dossierResume(detail: ReinscriptionDetail): { label: string; value: string }[] {
    const d = detail.dossier as {
      enfant?: { dateNaissance?: string; lieuNaissance?: string; nationalite?: string };
      parents?: {
        pere?: { nomComplet?: string; telephone?: string };
        mere?: { nomComplet?: string; telephone?: string };
      };
      formuleHoraire?: string;
      financier?: { responsableNom?: string; modePaiement?: string };
      medical?: { allergies?: string; vaccinationsAJour?: boolean };
    } | null;
    if (!d) return [];
    const rows: { label: string; value: string }[] = [];
    const push = (label: string, value?: string | null) => {
      if (value) rows.push({ label, value });
    };
    push('Naissance', d.enfant?.dateNaissance);
    push('Lieu de naissance', d.enfant?.lieuNaissance);
    push('Nationalité', d.enfant?.nationalite);
    push(
      'Père',
      d.parents?.pere?.nomComplet &&
        `${d.parents.pere.nomComplet}${d.parents.pere.telephone ? ' · ' + d.parents.pere.telephone : ''}`,
    );
    push(
      'Mère',
      d.parents?.mere?.nomComplet &&
        `${d.parents.mere.nomComplet}${d.parents.mere.telephone ? ' · ' + d.parents.mere.telephone : ''}`,
    );
    push('Formule horaire', d.formuleHoraire?.replaceAll('_', ' '));
    push('Responsable financier', d.financier?.responsableNom);
    push('Mode de paiement', d.financier?.modePaiement);
    push('Allergies', d.medical?.allergies);
    if (d.medical?.vaccinationsAJour !== undefined) {
      rows.push({
        label: 'Vaccinations à jour',
        value: d.medical.vaccinationsAJour ? 'Oui' : 'Non',
      });
    }
    return rows;
  }

  private messageErreur(err: unknown): string {
    const msg = (err as { error?: { message?: string | string[] } })?.error?.message;
    if (Array.isArray(msg)) return msg.join(' • ');
    return msg ?? 'Une erreur est survenue. Réessayez.';
  }

  async inscrire(): Promise<void> {
    if (!this.eleveId() || !this.sectionId() || !this.anneeScol()) return;
    const ok = await this.confirmSvc.confirm({
      title: this.ts.t('inscriptions.confirmInscrireTitre'),
      message: this.ts.t('inscriptions.confirmInscrireMessage'),
    });
    if (!ok) return;

    this.loading.set(true);
    this.error.set(null);
    this.success.set(null);

    this.inscriptionsApi
      .inscrire({
        eleveId: this.eleveId(),
        sectionId: this.sectionId(),
        anneeScol: this.anneeScol(),
      })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (res) => {
          this.success.set(res.message);
          this.eleveId.set('');
          this.sectionId.set('');
          this.loadEleves();
        },
        error: (err) => this.error.set(this.messageErreur(err)),
      });
  }

  async changerSection(): Promise<void> {
    if (!this.changerEleveId() || !this.nouvelleSectionId()) return;
    const ok2 = await this.confirmSvc.confirm({
      title: this.ts.t('inscriptions.confirmChangerTitre'),
      message: this.ts.t('inscriptions.confirmChangerMessage'),
    });
    if (!ok2) return;

    this.loading.set(true);
    this.error.set(null);
    this.success.set(null);

    this.inscriptionsApi
      .changerSection({
        eleveId: this.changerEleveId(),
        nouvelleSectionId: this.nouvelleSectionId(),
      })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (res) => {
          this.success.set(res.message);
          this.changerEleveId.set('');
          this.nouvelleSectionId.set('');
          this.loadEleves();
        },
        error: (err) => this.error.set(this.messageErreur(err)),
      });
  }

  private pruneSelections(): void {
    const sectionIds = new Set(this.sectionsActivesAnnee().map((s) => s._id));
    if (this.sectionId() && !sectionIds.has(this.sectionId())) this.sectionId.set('');
    if (this.nouvelleSectionId() && !sectionIds.has(this.nouvelleSectionId())) {
      this.nouvelleSectionId.set('');
    }
    if (
      this.nouvelleSectionId() &&
      !this.sectionsPourTransfert().some((section) => section._id === this.nouvelleSectionId())
    ) {
      this.nouvelleSectionId.set('');
    }
    if (this.decisionSectionId() && !sectionIds.has(this.decisionSectionId())) {
      this.decisionSectionId.set('');
    }
  }
}
