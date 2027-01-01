import { ListSort, SortHeader } from '../../shared/sort/list-sort';
import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { SchoolAlertComponent } from '../../shared/school-alert/school-alert.component';
import { downloadBlob } from '../../shared/utils/download-blob';
import { acquisAnnee } from '../../shared/utils/acquis-periode';
import { Component, DestroyRef, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { forkJoin, fromEvent, takeUntil } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import {
  SectionsApiService,
  Section,
  NIVEAU_TO_CYCLE,
} from '../../core/services/sections-api.service';
import { SchoolsApiService, SchoolProfileLeger } from '../../core/services/schools-api.service';
import { AcquisApiService, Acquis } from '../../core/services/acquis-api.service';
import { PresencesApiService, PresenceStats } from '../../core/services/presences-api.service';
import {
  AppreciationsApiService,
  Appreciation,
} from '../../core/services/appreciations-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { TranslationService } from '../../core/services/translation.service';
import { schoolYearBounds } from '../../shared/utils/school-year';
import { AnneeScolaireActiveService } from '../../core/services/annee-scolaire-active.service';
import { enteteOfficiellePourEcole } from '../../shared/utils/entete-officielle';
import { openPrintWindow } from '../../shared/utils/print-window';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

interface DomaineBlock {
  domaine: string;
  items: Acquis[];
  acquis: number;
  enCours: number;
  nonEvalue: number;
}

@Component({
  selector: 'app-bulletin',
  standalone: true,
  imports: [ListSort, SortHeader, ModuleBarComponent, CommonModule, FormsModule, ActionButtonDirective, SchoolAlertComponent],
  templateUrl: './bulletin.component.html',
  styleUrls: ['./bulletin.component.scss'],
})
export class BulletinComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private elevesApi = inject(ElevesApiService);
  private sectionsApi = inject(SectionsApiService);
  private schoolsApi = inject(SchoolsApiService);
  private acquisApi = inject(AcquisApiService);
  private presencesApi = inject(PresencesApiService);
  private appreciationsApi = inject(AppreciationsApiService);
  readonly auth = inject(AuthService);
  private anneeActive = inject(AnneeScolaireActiveService);
  readonly ts = inject(TranslationService);

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';
  readonly today = new Date().toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  eleveId = signal('');
  periode = signal(this.anneeActive.fallback());

  eleve = signal<Eleve | null>(null);
  section = signal<Section | null>(null);
  ecole = signal<SchoolProfileLeger | null>(null);
  /**
   * En-tête officiel selon le pays de l'école (ex. Ladonisô → Mali) ;
   * `null` = en-tête par défaut de l'application (i18n, Côte d'Ivoire).
   */
  readonly entete = computed(() =>
    enteteOfficiellePourEcole({
      ...this.auth.currentUser(),
      pays: this.ecole()?.pays,
      nom: this.ecole()?.nom,
    }),
  );
  acquisList = signal<Acquis[]>([]);
  stats = signal<PresenceStats | null>(null);
  appreciation = signal<Appreciation | null>(null);
  loading = signal(false);
  error = signal<string | null>(null);
  savingApprec = signal(false);
  appreciationTexte = signal('');
  private readonly destroyRef = inject(DestroyRef);
  readonly exportFailed = signal(false);
  exportingPdf = signal(false);
  modalApprec = signal('');

  readonly canEdit =
    this.auth.hasRole('DIRECTEUR') || this.auth.hasRole('ADMIN') || this.auth.hasRole('ENSEIGNANT');

  // Acquis regroupés par domaine
  parDomaine = computed((): DomaineBlock[] => {
    const map = new Map<string, Acquis[]>();
    for (const a of this.acquisList()) {
      const d = a.domaine ?? this.ts.t('bulletin.domaineGeneral');
      if (!map.has(d)) map.set(d, []);
      map.get(d)!.push(a);
    }
    return [...map.entries()].map(([domaine, items]) => ({
      domaine,
      items,
      acquis: items.filter((i) => i.niveau === 'acquis').length,
      enCours: items.filter((i) => i.niveau === 'en_cours').length,
      nonEvalue: items.filter((i) => i.niveau === 'non_evalue').length,
    }));
  });

  totalAcquis = computed(() => this.parDomaine().reduce((s, d) => s + d.acquis, 0));
  totalItems = computed(() => this.acquisList().length);
  pct = computed(() =>
    this.totalItems() > 0 ? Math.round((this.totalAcquis() / this.totalItems()) * 100) : 0,
  );

  // ── Identité école / synthèse (en-tête officiel) ──
  readonly logoFallback = 'assets/icons/doniso-logo.jpg';
  logoUrl = computed(() => this.ecole()?.logoUrl || this.logoFallback);

  ecoleInitiales = computed(() => {
    const nom = this.ecole()?.nom ?? '';
    return (
      nom
        .split(/\s+/)
        .filter((w) => w.length > 2)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() ?? '')
        .join('') || 'É'
    );
  });

  ecoleLieu = computed(() => {
    const e = this.ecole();
    if (!e) return '';
    return [e.quartier, e.commune ?? e.ville].filter(Boolean).join(', ');
  });

  eleveInitiales = computed(() => {
    const e = this.eleve();
    return `${e?.prenom?.[0] ?? ''}${e?.nom?.[0] ?? ''}`.toUpperCase();
  });

  /** Mention synthétique dérivée du taux d'acquis (indicatif, APC). */
  mention = computed(() => {
    if (this.totalItems() === 0) return this.ts.t('bulletin.mentions.nonEvalue');
    const p = this.pct();
    if (p >= 90) return this.ts.t('bulletin.mentions.excellent');
    if (p >= 75) return this.ts.t('bulletin.mentions.tresBien');
    if (p >= 60) return this.ts.t('bulletin.mentions.bien');
    if (p >= 50) return this.ts.t('bulletin.mentions.assezBien');
    if (p >= 35) return this.ts.t('bulletin.mentions.enProgres');
    return this.ts.t('bulletin.mentions.aConsolider');
  });

  niveauLabel(n: string): string {
    const key = `bulletin.niveaux.${n}`;
    const label = this.ts.t(key);
    return label === key ? n : label;
  }

  niveauClass(n: string): string {
    const m: Record<string, string> = {
      acquis: 'niveau-acquis',
      en_cours: 'niveau-encours',
      non_evalue: 'niveau-non',
    };
    return m[n] ?? '';
  }

  readonly canAnnounce = computed(() => {
    const section = this.section();
    return (
      (this.auth.hasRole('ADMIN') || this.auth.hasRole('DIRECTEUR')) &&
      !!this.eleve()?.actif &&
      !!section?.active &&
      section.anneeScol === this.periode() &&
      ['maternelle', 'primaire'].includes(NIVEAU_TO_CYCLE[section.niveau]) &&
      !this.loading() &&
      !this.error() &&
      (this.acquisList().length > 0 || !!this.appreciation()?.texte?.trim())
    );
  });

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('eleveId') ?? '';
    this.eleveId.set(id);
    // Le paramètre d'URL (navigation depuis une liste) garde la priorité ;
    // sinon on résout l'année scolaire ACTIVE configurée pour l'école —
    // c'est l'année courante affichée et utilisée pour assiduité/appréciations.
    const periodeParam = this.route.snapshot.queryParamMap.get('periode');
    if (periodeParam) {
      this.periode.set(periodeParam);
      this.load();
      return;
    }
    this.anneeActive.resolve().subscribe((annee) => {
      this.periode.set(annee);
      this.load();
    });
  }

  load(): void {
    const id = this.eleveId();
    const periode = this.periode();
    if (!id) return;

    this.loading.set(true);
    this.error.set(null);

    const { dateDebut, dateFin } = schoolYearBounds(periode);

    forkJoin({
      eleves: this.elevesApi.getEleves(this.ecoleId),
      sections: this.sectionsApi.getByEcole(this.ecoleId),
      ecole: this.schoolsApi.getMonEcoleProfil(),
      // Les acquis sont saisis par trimestre : on les agrège sur l'année
      // (dernier niveau par compétence) au lieu d'interroger une période annuelle
      // inexistante côté données.
      acquis: this.acquisApi.getByEleve(id),
      stats: this.presencesApi.getStats(this.ecoleId, dateDebut, dateFin, [id]),
      appreciations: this.appreciationsApi.getByEleve(id, periode),
    }).subscribe({
      next: ({ eleves, sections, ecole, acquis, stats, appreciations }) => {
        if (this.periode() !== periode) return;
        const e = eleves.find((x) => x._id === id) ?? null;
        this.eleve.set(e);
        this.ecole.set(ecole ?? null);
        this.section.set(
          e?.sectionId ? (sections.find((s) => s._id === e.sectionId) ?? null) : null,
        );
        this.acquisList.set(acquisAnnee(acquis, periode));
        this.stats.set(stats);
        this.appreciation.set(appreciations[0] ?? null);
        this.appreciationTexte.set(appreciations[0]?.texte ?? '');
        this.loading.set(false);
      },
      error: () => {
        if (this.periode() !== periode) return;
        this.error.set(this.ts.t('bulletin.erreurChargement'));
        this.loading.set(false);
      },
    });
  }

  saveApprec(): void {
    const texte = this.appreciationTexte().trim();
    if (!texte) return;
    this.savingApprec.set(true);
    this.appreciationsApi
      .upsert({
        eleveId: this.eleveId(),
        ecoleId: this.ecoleId,
        periode: this.periode(),
        texte,
      })
      .subscribe({
        next: (a) => {
          this.appreciation.set(a);
          this.savingApprec.set(false);
        },
        error: () => this.savingApprec.set(false),
      });
  }

  openExportModal(dialog: HTMLDialogElement): void {
    if (dialog.open || this.exportingPdf()) return;
    this.exportFailed.set(false);
    this.modalApprec.set(this.appreciationTexte());
    dialog.showModal();
  }

  confirmExportPdf(dialog: HTMLDialogElement): void {
    if (!dialog.open || this.exportingPdf()) return;
    this.exportFailed.set(false);
    this.exportingPdf.set(true);
    this.elevesApi
      .exportAcquisPdf(this.eleveId(), this.periode(), this.modalApprec().trim() || undefined)
      .pipe(
        takeUntil(fromEvent(dialog, 'close')),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.exportingPdf.set(false)),
      )
      .subscribe({
        next: (blob) => {
          if (!dialog.open) return;
          downloadBlob(
            blob as Blob,
            `bulletin-${this.eleve()?.prenom?.toLowerCase() ?? this.eleveId()}-${this.periode()}.pdf`,
          );
          dialog.close();
        },
        error: () => this.exportFailed.set(true),
      });
  }

  printingPdf = signal(false);

  print(): void {
    const content = document.querySelector('.bulletin-page');
    if (!content) return;
    const ok = openPrintWindow(
      `<div class="bulletin-page">${content.innerHTML}</div>`,
      `.bulletin-page { box-shadow: none !important; margin: 0 !important; padding: 0 !important; max-width: none !important; width: 100% !important; border-radius: 0 !important; }`,
    );
    if (!ok) this.error.set(this.ts.t('bulletin.erreurImpression'));
  }
}
