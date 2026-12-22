import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import {
  Component,
  inject,
  signal,
  computed,
  OnInit,
  OnDestroy,
  HostListener,
} from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { firstValueFrom, finalize } from 'rxjs';
import {
  AnimationsApiService,
  Animation,
  AnimationMedia,
} from '../../core/services/animations-api.service';
import { SectionsApiService, Section } from '../../core/services/sections-api.service';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';
import { ImmersiveViewService } from '../../core/services/immersive-view.service';

interface FilePreview {
  file: File;
  preview: string;
}

// Directions Ken Burns : zoom + déplacement aléatoire
const KB_CLASSES = ['kb-1', 'kb-2', 'kb-3', 'kb-4'];

@Component({
  selector: 'app-animations',
  standalone: true,
  imports: [ModuleBarComponent, CommonModule, ActionButtonDirective],
  templateUrl: './animations.component.html',
  styleUrl: './animations.component.scss',
})
export class AnimationsComponent implements OnInit, OnDestroy {
  private animApi = inject(AnimationsApiService);
  private sectionsApi = inject(SectionsApiService);
  private elevesApi = inject(ElevesApiService);
  readonly auth = inject(AuthService);
  private confirmSvc = inject(ConfirmService);
  readonly ts = inject(TranslationService);
  private location = inject(Location);
  private immersiveView = inject(ImmersiveViewService);

  /** Retour navigation (appbar mobile-first). */
  goBack(): void {
    this.location.back();
  }

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';

  readonly isEditor = computed(() => this.auth.hasRole('DIRECTEUR') || this.auth.hasRole('ADMIN'));

  // ── Données ──────────────────────────────────────────────────────────
  animations = signal<Animation[]>([]);
  sections = signal<Section[]>([]);
  eleves = signal<Eleve[]>([]);
  loading = signal(false);
  uploading = signal(false);
  error = signal<string | null>(null);

  // ── Player immersif ──────────────────────────────────────────────────
  playerActive = signal(false);
  playerAnim = signal<Animation | null>(null);
  playerIndex = signal(0);
  playerPlaying = signal(false);
  playerKbClass = signal('kb-1');
  private playerTimer: ReturnType<typeof setInterval> | null = null;

  readonly playerMedia = computed<AnimationMedia | null>(() => {
    const a = this.playerAnim();
    if (!a) return null;
    return a.medias[this.playerIndex()] ?? null;
  });

  readonly playerProgress = computed(() => {
    const a = this.playerAnim();
    if (!a || !a.medias.length) return 0;
    return Math.round(((this.playerIndex() + 1) / a.medias.length) * 100);
  });

  // ── Formulaire ───────────────────────────────────────────────────────
  showForm = signal(false);
  formTitre = signal('');
  formDesc = signal('');
  formSection = signal('');
  formEleve = signal('');
  selectedFiles = signal<FilePreview[]>([]);
  uploadProgress = signal<{ done: number; total: number } | null>(null);

  // ── Cycle de vie ─────────────────────────────────────────────────────

  ngOnInit(): void {
    this.loadData();
  }

  ngOnDestroy(): void {
    this.stopPlayer();
    this.immersiveView.exit();
    this.selectedFiles().forEach((f) => URL.revokeObjectURL(f.preview));
  }

  loadData(): void {
    this.loading.set(true);
    this.sectionsApi.getByEcole(this.ecoleId).subscribe({ next: (s) => this.sections.set(s) });
    if (this.isEditor()) {
      this.elevesApi.getEleves(this.ecoleId).subscribe({ next: (e) => this.eleves.set(e) });
    }
    this.animApi
      .getByEcole(this.ecoleId)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (list) => this.animations.set(list),
        error: () => this.error.set(this.ts.t('animations.erreurChargement')),
      });
  }

  // ── Player ───────────────────────────────────────────────────────────

  openPlayer(anim: Animation): void {
    if (!anim.medias.length) return;
    this.playerAnim.set(anim);
    this.playerIndex.set(0);
    this.playerActive.set(true);
    this.immersiveView.enter();
    this.pickKbClass();
    this.startPlayer();
  }

  closePlayer(): void {
    this.playerActive.set(false);
    this.stopPlayer();
    this.playerAnim.set(null);
    this.immersiveView.exit();
  }

  startPlayer(): void {
    this.stopPlayer();
    this.playerPlaying.set(true);
    const media = this.playerMedia();
    if (!media || media.type === 'video') return; // vidéo : avance via (ended)
    this.playerTimer = setInterval(() => this.nextMedia(), 5000);
  }

  stopPlayer(): void {
    if (this.playerTimer) {
      clearInterval(this.playerTimer);
      this.playerTimer = null;
    }
    this.playerPlaying.set(false);
  }

  nextMedia(): void {
    const a = this.playerAnim();
    if (!a) return;
    const n = a.medias.length;
    if (this.playerIndex() >= n - 1) {
      this.stopPlayer();
      return;
    }
    this.playerIndex.update((i) => i + 1);
    this.pickKbClass();
    // relancer le timer si la prochaine diapo est une photo
    const next = this.playerMedia();
    if (next?.type !== 'video') this.startPlayer();
  }

  prevMedia(): void {
    if (this.playerIndex() > 0) {
      this.playerIndex.update((i) => i - 1);
      this.pickKbClass();
      this.startPlayer();
    }
  }

  goToMedia(i: number): void {
    this.playerIndex.set(i);
    this.pickKbClass();
    const next = this.playerMedia();
    if (next?.type !== 'video') this.startPlayer();
  }

  onVideoEnded(): void {
    this.nextMedia();
  }

  togglePlayPause(): void {
    if (this.playerPlaying()) {
      this.stopPlayer();
    } else {
      this.startPlayer();
    }
  }

  private pickKbClass(): void {
    this.playerKbClass.set(KB_CLASSES[Math.floor(Math.random() * KB_CLASSES.length)]);
  }

  // ── Upload ───────────────────────────────────────────────────────────

  onFileSelect(event: Event): void {
    const files = Array.from((event.target as HTMLInputElement).files ?? []);
    const items: FilePreview[] = files.map((file) => ({
      file,
      preview: file.type.startsWith('video/') ? '' : URL.createObjectURL(file),
    }));
    this.selectedFiles.update((existing) => [...existing, ...items]);
    (event.target as HTMLInputElement).value = '';
  }

  removeFile(index: number): void {
    this.selectedFiles.update((list) => {
      if (list[index].preview) URL.revokeObjectURL(list[index].preview);
      return list.filter((_, i) => i !== index);
    });
  }

  async createAnimation(): Promise<void> {
    const files = this.selectedFiles();
    if (!files.length || !this.formTitre().trim()) return;

    this.uploading.set(true);
    this.uploadProgress.set({ done: 0, total: files.length });

    const fd = new FormData();
    fd.append('ecoleId', this.ecoleId);
    fd.append('titre', this.formTitre().trim());
    if (this.formDesc().trim()) fd.append('description', this.formDesc().trim());
    if (this.formSection()) fd.append('sectionId', this.formSection());
    if (this.formEleve()) fd.append('eleveId', this.formEleve());

    files.forEach(({ file }, i) => {
      fd.append('medias', file);
      this.uploadProgress.set({ done: i + 1, total: files.length });
    });

    try {
      const anim = await firstValueFrom(this.animApi.create(fd));
      this.animations.update((list) => [anim, ...list]);
      this.resetForm();
    } catch {
      this.error.set(this.ts.t('animations.erreurCreation'));
    }

    this.uploading.set(false);
    this.uploadProgress.set(null);
  }

  private resetForm(): void {
    this.selectedFiles().forEach((f) => f.preview && URL.revokeObjectURL(f.preview));
    this.showForm.set(false);
    this.formTitre.set('');
    this.formDesc.set('');
    this.formSection.set('');
    this.formEleve.set('');
    this.selectedFiles.set([]);
  }

  // ── Suppression ──────────────────────────────────────────────────────

  async deleteAnimation(anim: Animation): Promise<void> {
    const ok = await this.confirmSvc.confirm({
      title: this.ts.t('animations.supprimerTitre'),
      message: `${this.ts.t('animations.supprimerConfirm')} "${anim.titre}" ?`,
      confirmLabel: this.ts.t('common.delete'),
      type: 'danger',
    });
    if (!ok) return;
    this.animApi.delete(anim._id).subscribe({
      next: () => this.animations.update((list) => list.filter((a) => a._id !== anim._id)),
    });
  }

  // ── Utilitaires ──────────────────────────────────────────────────────

  sectionNom(id: string | null): string {
    if (!id) return '';
    return this.sections().find((s) => s._id === id)?.nom ?? '';
  }

  eleveNom(id: string | null): string {
    if (!id) return '';
    const e = this.eleves().find((e) => e._id === id);
    return e ? `${e.prenom} ${e.nom}` : '';
  }

  coverUrl(anim: Animation): string {
    const photo = anim.medias.find((m) => m.type === 'photo');
    return photo?.url ?? anim.medias[0]?.url ?? '';
  }

  isPhoto(m: AnimationMedia | null): boolean {
    return m?.type === 'photo';
  }

  formatDate(iso: string): string {
    return new Date(iso).toLocaleDateString('fr-FR', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  }

  @HostListener('document:keydown', ['$event'])
  onKeyDown(e: KeyboardEvent): void {
    if (!this.playerActive()) return;
    if (e.key === 'ArrowRight') this.nextMedia();
    if (e.key === 'ArrowLeft') this.prevMedia();
    if (e.key === 'Escape') this.closePlayer();
    if (e.key === ' ') {
      e.preventDefault();
      this.togglePlayPause();
    }
  }
}
