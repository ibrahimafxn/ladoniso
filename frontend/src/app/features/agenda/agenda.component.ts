import { ClassLabelPipe } from '../../shared/class-picker/class-label.pipe';
import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { finalize, forkJoin } from 'rxjs';
import { PaginationComponent } from '../../shared/pagination/pagination.component';
import { smartFilter } from '../../shared/utils/smart-filter';
import {
  AgendaApiService,
  Evenement,
  CreateEvenementDto,
  TypeEvenement,
  Destinataires,
  TYPE_LABELS,
  DESTINATAIRES_LABELS,
} from '../../core/services/agenda-api.service';
import { SectionsApiService, Section } from '../../core/services/sections-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { AgendaBadgeService } from '../../core/services/agenda-badge.service';
import { PreferencesService } from '../../core/services/preferences.service';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

type SmartSnippet = {
  label: string;
  value: string;
};

type AgendaTemplate = {
  id: string;
  label: string;
  emoji: string;
  type: TypeEvenement;
  title: string;
  body: string;
};

@Component({
  selector: 'app-agenda',
  standalone: true,
  imports: [ClassLabelPipe, ModuleBarComponent, CommonModule, RouterLink, PaginationComponent, ActionButtonDirective],
  templateUrl: './agenda.component.html',
  styleUrls: ['./agenda.component.scss'],
})
export class AgendaComponent implements OnInit {
  private agendaApi = inject(AgendaApiService);
  private sectionsApi = inject(SectionsApiService);
  readonly auth = inject(AuthService);
  private confirmSvc = inject(ConfirmService);
  private agendaBadge = inject(AgendaBadgeService);
  readonly ts = inject(TranslationService);
  private preferences = inject(PreferencesService);
  /** Mise en page Aurore (topbar/nav déjà affichés par la coque, cf. app.ts) */
  readonly auroreActive = computed(
    () => this.preferences.preferences().palette === 'aurore' && this.auth.hasRole('PARENT'),
  );

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';

  evenements = signal<Evenement[]>([]);
  sections = signal<Section[]>([]);
  showForm = signal(false);
  editingId = signal<string | null>(null);

  titre = signal('');
  description = signal('');
  dateDebut = signal('');
  dateFin = signal('');
  type = signal<TypeEvenement>('ACTIVITE');
  destinataires = signal<Destinataires>('ecole');
  sectionId = signal('');
  visibleParents = signal(true);
  coverMinioPath = signal<string | undefined>(undefined);
  coverPreviewUrl = signal<string | null>(null);
  coverUploading = signal(false);

  loading = signal(false);
  error = signal<string | null>(null);
  success = signal<string | null>(null);

  searchQuery = signal('');
  filterType = signal<TypeEvenement | ''>('');
  agendaPage = signal(1);
  readonly PAGE_SIZE = 8;

  readonly typeOptions: TypeEvenement[] = [
    'ACTIVITE',
    'SORTIE',
    'REUNION',
    'RAPPEL',
    'CONGE',
    'INTERVENANT',
    'RYTHME',
    'AUTRE',
  ];
  // `CONGE` est exclu du choix dans le formulaire de création/modification,
  // y compris pour un événement déjà de ce type : ce type n'est fiable que
  // produit par le calendrier scolaire (`PeriodeFermeture` → `getFermetureDuJour`),
  // qui alimente aussi la météo de l'école. Un événement « Congé / fermeture »
  // créé/modifié ici resterait un simple libellé d'affichage, sans jamais
  // fermer l'école pour la météo/les présences — source de confusion. On
  // garde `CONGE` dans `typeOptions` (filtre + badges) pour que les
  // événements déjà projetés restent visibles et filtrables dans la liste.
  readonly formTypeOptions: TypeEvenement[] = this.typeOptions.filter((t) => t !== 'CONGE');
  readonly destOptions: Destinataires[] = ['ecole', 'section', 'familles'];
  readonly typeLabels = TYPE_LABELS;
  readonly destLabels = DESTINATAIRES_LABELS;
  readonly typeEmojis: Record<TypeEvenement, string> = {
    ACTIVITE: '🎉',
    SORTIE: '🚌',
    REUNION: '🤝',
    RAPPEL: '📌',
    CONGE: '🌴',
    INTERVENANT: '🎙️',
    RYTHME: '⏰',
    AUTRE: '✨',
  };
  readonly smartSnippets: SmartSnippet[] = [
    { label: 'Date', value: '📅 ' },
    { label: 'Lieu', value: '📍 ' },
    { label: 'Programme', value: '🎯 Au programme :\n' },
    { label: 'Récompenses', value: '🏆 Récompenses : ' },
    { label: 'Contact', value: '📞 ' },
    { label: 'Ambiance', value: 'Et surtout… une excellente ambiance !' },
  ];
  readonly agendaTemplates: AgendaTemplate[] = [
    {
      id: 'sport',
      label: 'Fête du sport',
      emoji: '🏅',
      type: 'ACTIVITE',
      title: 'Bientôt notre fête du sport',
      body:
        '📅 Jeudi 21 mai 2026\n' +
        'Les élèves vont vivre une magnifique matinée placée sous le signe du sport, du dépassement de soi et de la cohésion.\n\n' +
        '🎯 Au programme :\n' +
        'Basket - Foot - Natation - Danse - Karaté\n\n' +
        '🏆 Récompenses : Médailles - Coupes\n' +
        'Et surtout… une excellente ambiance !',
    },
    {
      id: 'sortie',
      label: 'Sortie scolaire',
      emoji: '🚌',
      type: 'SORTIE',
      title: 'Sortie pédagogique à venir',
      body:
        '📅 Date à confirmer\n' +
        'Une sortie pensée pour apprendre autrement, observer, expérimenter et partager un moment fort ensemble.\n\n' +
        '🎒 À prévoir : tenue adaptée, gourde, carnet de suivi.\n' +
        '📍 Départ depuis l’école.\n' +
        '📞 Les détails pratiques seront partagés aux familles.',
    },
    {
      id: 'reunion',
      label: 'Réunion familles',
      emoji: '🤝',
      type: 'REUNION',
      title: 'Réunion d’information familles',
      body:
        '📅 Date à confirmer\n' +
        'Nous vous invitons à un temps d’échange pour partager les informations utiles et répondre à vos questions.\n\n' +
        '🎯 Points abordés : organisation, suivi des élèves, calendrier, recommandations.\n' +
        '📍 À l’école\n' +
        '📞 Merci de confirmer votre présence.',
    },
  ];

  get agendaTotal(): number {
    return this.searchQuery() || this.filterType()
      ? this.evenementsFiltres().length
      : this.evenements().length;
  }

  onSearch(q: string): void {
    this.searchQuery.set(q);
    this.agendaPage.set(1);
  }
  onTypeFilter(t: string): void {
    this.filterType.set(t as TypeEvenement | '');
    this.agendaPage.set(1);
  }

  evenementsFiltres = computed(() => {
    const t = this.filterType();
    const byType = t ? this.evenements().filter((e) => e.type === t) : this.evenements();
    return smartFilter(byType, this.searchQuery(), ['titre', 'description']);
  });

  evenementsParSemaine = computed(() => {
    const groups = new Map<string, { label: string; items: Evenement[] }>();
    const items =
      this.searchQuery() || this.filterType() ? this.evenementsFiltres() : this.evenements();
    const start = (this.agendaPage() - 1) * this.PAGE_SIZE;
    const paged = items.slice(start, start + this.PAGE_SIZE);
    for (const ev of paged) {
      const d = new Date(ev.dateDebut);
      const monday = new Date(d);
      monday.setDate(d.getDate() - ((d.getDay() + 6) % 7));
      const key = monday.toISOString().slice(0, 10);
      const label = `Semaine du ${monday.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`;
      if (!groups.has(key)) groups.set(key, { label, items: [] });
      groups.get(key)!.items.push(ev);
    }
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, v]) => v);
  });
  previewLines = computed(() =>
    (this.description() || '')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean),
  );
  previewTitle = computed(() => {
    const title = this.titre().trim();
    return title || 'Titre de votre publication';
  });
  previewEmoji = computed(() => this.typeEmojis[this.type()]);
  previewAudience = computed(() => this.destLabels[this.destinataires()]);
  previewSection = computed(() => this.sectionNom(this.sectionId()) || null);
  previewDateLabel = computed(() => {
    if (!this.dateDebut()) return 'Date à confirmer';
    return new Date(this.dateDebut()).toLocaleString('fr-FR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      hour: '2-digit',
      minute: '2-digit',
    });
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    forkJoin({
      evenements: this.agendaApi.getByEcole(this.ecoleId),
      sections: this.sectionsApi.getByEcole(this.ecoleId),
    })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: ({ evenements, sections }) => {
          this.evenements.set(evenements);
          this.sections.set(sections);
          if (this.auth.hasRole('PARENT')) this.agendaBadge.markAllAsSeen(evenements);
        },
        error: () => this.error.set("Impossible de charger l'agenda."),
      });
  }

  openForm(): void {
    this.editingId.set(null);
    this.resetForm();
    this.showForm.set(true);
  }

  startEdit(ev: Evenement): void {
    this.editingId.set(ev._id);
    this.titre.set(ev.titre);
    this.description.set(ev.description ?? '');
    this.dateDebut.set(ev.dateDebut.slice(0, 16));
    this.dateFin.set(ev.dateFin.slice(0, 16));
    this.type.set(ev.type);
    this.destinataires.set(ev.sectionId ? 'section' : ev.destinataires ?? 'ecole');
    this.sectionId.set(ev.sectionId ?? '');
    this.visibleParents.set(ev.visibleParents);
    this.coverMinioPath.set(ev.coverMinioPath ?? undefined);
    this.coverPreviewUrl.set(ev.coverUrl ?? null);
    this.showForm.set(true);
  }

  resetForm(): void {
    this.titre.set('');
    this.description.set('');
    this.dateDebut.set('');
    this.dateFin.set('');
    this.type.set('ACTIVITE');
    this.destinataires.set('ecole');
    this.sectionId.set('');
    this.visibleParents.set(true);
    this.coverMinioPath.set(undefined);
    this.coverPreviewUrl.set(null);
  }

  buildDto(): CreateEvenementDto {
    return {
      ecoleId: this.ecoleId,
      titre: this.titre(),
      description: this.description() || undefined,
      dateDebut: this.dateDebut(),
      dateFin: this.dateFin(),
      type: this.type(),
      destinataires: this.destinataires(),
      sectionId: this.destinataires() === 'section' ? this.sectionId() || undefined : undefined,
      visibleParents: this.visibleParents(),
      coverMinioPath: this.coverMinioPath(),
    };
  }

  applyTemplate(template: AgendaTemplate): void {
    this.type.set(template.type);
    this.titre.set(template.title);
    this.description.set(template.body);
    if (this.destinataires() === 'section' && !this.sectionId() && this.sections().length === 1) {
      this.sectionId.set(this.sections()[0]._id);
    }
  }

  insertSnippet(snippet: SmartSnippet): void {
    const current = this.description();
    const spacer = current && !current.endsWith('\n') ? '\n' : '';
    this.description.set(`${current}${spacer}${snippet.value}`.trimStart());
  }

  smartDescriptionHtml(description: string | null | undefined): string {
    if (!description) return '';
    return description
      .split('\n')
      .map((line) => {
        const safe = this.escapeHtml(line);
        if (/^[📅📍🎯🏆📞]/.test(line.trim())) {
          return `<p class="ev-post-line ev-post-line--lead">${safe}</p>`;
        }
        return `<p class="ev-post-line">${safe}</p>`;
      })
      .join('');
  }

  onCoverSelected(event: Event): void {
    const input = event.target as HTMLInputElement | null;
    const file = input?.files?.[0];
    if (!file) return;
    if (!file.type.match(/^image\/(jpeg|png|webp)$/)) {
      this.error.set('Format accepté : JPEG, PNG, WebP.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      this.error.set('Image trop volumineuse. Maximum 10 Mo.');
      return;
    }

    this.coverUploading.set(true);
    this.error.set(null);
    this.coverPreviewUrl.set(URL.createObjectURL(file));

    this.agendaApi
      .uploadCover(file)
      .pipe(
        finalize(() => {
          this.coverUploading.set(false);
          if (input) input.value = '';
        }),
      )
      .subscribe({
        next: (result) => {
          this.coverMinioPath.set(result.coverMinioPath);
          this.coverPreviewUrl.set(result.coverUrl ?? this.coverPreviewUrl());
        },
        error: () => {
          this.coverPreviewUrl.set(null);
          this.coverMinioPath.set(undefined);
          this.error.set("Impossible d'envoyer l'image de couverture.");
        },
      });
  }

  removeCover(): void {
    this.coverMinioPath.set(undefined);
    this.coverPreviewUrl.set(null);
  }

  private escapeHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  async saveEvenement(): Promise<void> {
    if (!this.titre() || !this.dateDebut() || !this.dateFin()) return;
    if (this.destinataires() === 'section' && !this.sectionId()) {
      this.error.set(this.ts.t('agenda.choisirClasse'));
      return;
    }
    const isEdit = !!this.editingId();
    const ok = await this.confirmSvc.confirm({
      title: isEdit ? "Modifier l'événement" : "Créer l'événement",
      message: `${isEdit ? 'Modifier' : 'Créer'} "${this.titre()}" ?`,
    });
    if (!ok) return;

    this.loading.set(true);
    this.error.set(null);
    this.success.set(null);

    const obs = isEdit
      ? this.agendaApi.update(this.editingId()!, this.buildDto())
      : this.agendaApi.create(this.buildDto());

    obs.pipe(finalize(() => this.loading.set(false))).subscribe({
      next: () => {
        this.success.set(isEdit ? 'Événement modifié.' : 'Événement créé.');
        this.showForm.set(false);
        this.resetForm();
        this.load();
      },
      error: () => this.error.set("Impossible d'enregistrer l'événement."),
    });
  }

  async removeEvenement(id: string, titre: string): Promise<void> {
    const ok = await this.confirmSvc.confirm({
      title: "Supprimer l'événement",
      message: `Supprimer "${titre}" ?`,
      confirmLabel: 'Supprimer',
      type: 'danger',
    });
    if (!ok) return;
    this.agendaApi.remove(id).subscribe({
      next: () => this.evenements.update((evs) => evs.filter((e) => e._id !== id)),
      error: () => this.error.set("Impossible de supprimer l'événement."),
    });
  }

  sectionNom(id: string | null | undefined): string {
    if (!id) return '';
    return this.sections().find((s) => s._id === id)?.nom ?? '';
  }
}
