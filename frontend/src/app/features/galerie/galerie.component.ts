import { ClassLabelPipe } from '../../shared/class-picker/class-label.pipe';
import { messageErreurApi } from '../../core/http/message-erreur';
import { ModuleBannerComponent } from '../../shared/module-banner/module-banner.component';
import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { createRequestScope } from '../../shared/utils/request-scope';
import {
  Component,
  inject,
  signal,
  computed,
  effect,
  OnInit,
  OnDestroy,
  HostListener,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { firstValueFrom, finalize } from 'rxjs';
import { GalerieApiService, GaleriePhoto } from '../../core/services/galerie-api.service';
import {
  NIVEAU_TO_CYCLE,
  SectionsApiService,
  Section,
} from '../../core/services/sections-api.service';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { TranslationService } from '../../core/services/translation.service';
import { NotificationsApiService } from '../../core/services/notifications-api.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';
import { AppendToBodyDirective } from '../../shared/append-to-body/append-to-body.directive';

interface FileItem {
  file: File;
  legende: string;
  preview: string;
}

const POLAROID_ANGLES = [-6, -4, -2, 0, 2, 4, 6, -5, 3, -3, 5, -1, 1];

interface Saison {
  key: string;
  label: string;
  icon: string;
  grad: string; // gradient CSS
  months: number[]; // numéros de mois (1-12)
}

interface NiveauPhotoGroup {
  key: string;
  label: string;
  cycle: string;
  tone: string;
  photos: GaleriePhoto[];
}

const SAISONS: Saison[] = [
  {
    key: 'rentree',
    label: 'Rentrée & Automne',
    icon: '🍂',
    grad: 'linear-gradient(135deg,#d4611a 0%,#e8a45a 50%,#f5d89a 100%)',
    months: [9, 10, 11],
  },
  {
    key: 'hiver',
    label: 'Hiver',
    icon: '❄️',
    grad: 'linear-gradient(135deg,#1a4a7a 0%,#4a90c8 50%,#c0dff5 100%)',
    months: [12, 1, 2],
  },
  {
    key: 'printemps',
    label: 'Printemps',
    icon: '🌸',
    grad: 'linear-gradient(135deg,#9b2d6e 0%,#e86fa8 50%,#fce4f0 100%)',
    months: [3, 4],
  },
  {
    key: 'finannee',
    label: "Fin d'année",
    icon: '☀️',
    grad: 'linear-gradient(135deg,#c8a400 0%,#f5d020 50%,#fff7a0 100%)',
    months: [5, 6, 7, 8],
  },
];

const NIVEAU_ORDER = [
  'ecole',
  'TPS',
  'PS',
  'MS',
  'GS',
  'CP1',
  'CP2',
  'CE1',
  'CE2',
  'CM1',
  'CM2',
  '6e',
  '5e',
  '4e',
  '3e',
  '2nde',
  '1ere',
  'Tle',
];
const CYCLE_LABELS: Record<string, string> = {
  ecole: 'Toute ecole',
  maternelle: 'Maternelle',
  primaire: 'Primaire',
  college: 'College',
  lycee: 'Lycee',
};

@Component({
  selector: 'app-galerie',
  standalone: true,
  imports: [ClassLabelPipe, ModuleBarComponent, ModuleBannerComponent, CommonModule, ActionButtonDirective, AppendToBodyDirective],
  templateUrl: './galerie.component.html',
  styleUrls: ['./galerie.component.scss', './galerie.views.scss'],
})
export class GalerieComponent implements OnInit, OnDestroy {
  private galerieApi = inject(GalerieApiService);
  private sectionsApi = inject(SectionsApiService);
  private elevesApi = inject(ElevesApiService);
  readonly auth = inject(AuthService);
  private confirmSvc = inject(ConfirmService);
  readonly ts = inject(TranslationService);
  private notifApi = inject(NotificationsApiService);
  private route = inject(ActivatedRoute);

  constructor() {
    // La photo affichée en plein écran sort immédiatement du décompte
    // "nouveautés", sans attendre la prochaine visite.
    effect(() => {
      const photo = this.lightboxPhoto();
      if (photo) this.markPhotoAsViewed(photo);
    });
  }

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';
  readonly isEditor = computed(
    () =>
      this.auth.hasRole('DIRECTEUR') ||
      this.auth.hasRole('ADMIN') ||
      this.auth.hasRole('ENSEIGNANT'),
  );
  canDeletePhoto(photo: GaleriePhoto): boolean {
    const user = this.auth.currentUser();
    if (!user?.userId || !user.ecoleId || user.ecoleId !== photo.ecoleId) return false;
    return this.auth.hasRole('DIRECTEUR') || this.auth.hasRole('ADMIN') ||
      (this.auth.hasRole('ENSEIGNANT') && photo.uploadedBy === user.userId);
  }

  private readonly deletableAlbums = computed(() => {
    const permissions = new Map<string, boolean>();
    for (const photo of this.photos()) {
      if (permissions.get(photo.album) !== false) {
        permissions.set(photo.album, this.canDeletePhoto(photo));
      }
    }
    return permissions;
  });

  canDeleteAlbum(album: string | null): boolean {
    return !!album && this.deletableAlbums().get(album) === true;
  }
  readonly isParent = computed(() => this.auth.hasRole('PARENT'));

  photos = signal<GaleriePhoto[]>([]);
  sections = signal<Section[]>([]);
  eleves = signal<Eleve[]>([]);
  loading = signal(false);
  uploading = signal(false);
  error = signal<string | null>(null);
  deletingAlbum = signal<string | null>(null);

  // Vue : 'grille', 'blog', 'polaroid' ou 'saisons'
  viewMode = signal<'grille' | 'blog' | 'polaroid' | 'saisons'>('grille');

  // Saisons
  readonly saisons = SAISONS;

  readonly photosBySaison = computed(() => {
    return SAISONS.map((s) => ({
      ...s,
      photos: this.filteredPhotos().filter((p) => {
        const m = new Date(p.createdAt).getMonth() + 1;
        return s.months.includes(m);
      }),
    })).filter((s) => s.photos.length > 0);
  });

  // Polaroid : favoris persistés côté serveur (par utilisateur)
  favorites = signal<Set<string>>(new Set());
  favoritesSyncing = signal<Set<string>>(new Set());

  // Blog : album ouvert en détail
  selectedAlbum = signal<string | null>(null);

  // Diaporama
  slideshowIndex = signal<number>(0);
  private slideshowTimer: ReturnType<typeof setInterval> | null = null;
  private notificationReadPhotoIds = new Set<string>();

  // Lightbox
  lightboxIndex = signal<number>(-1);

  // Form
  showForm = signal(false);
  formAlbum = signal('');
  formSection = signal('');
  formEleve = signal('');

  // Sélection multiple de fichiers
  selectedFiles = signal<FileItem[]>([]);
  uploadProgress = signal<{ done: number; total: number } | null>(null);

  // Filtres
  filterAlbum = signal('');
  filterSection = signal('');
  filterEleve = signal('');

  albums = computed(() => [...new Set(this.photos().map((p) => p.album))].sort());

  filteredPhotos = computed(() => {
    let list = this.photos();
    if (this.filterAlbum()) list = list.filter((p) => p.album === this.filterAlbum());
    if (this.filterSection()) list = list.filter((p) => p.sectionId === this.filterSection());
    if (this.filterEleve()) list = list.filter((p) => p.eleveId === this.filterEleve());
    return list;
  });

  photosByAlbum = computed(() => {
    const map = new Map<string, GaleriePhoto[]>();
    for (const p of this.filteredPhotos()) {
      if (!map.has(p.album)) map.set(p.album, []);
      map.get(p.album)!.push(p);
    }
    return [...map.entries()].map(([album, photos]) => ({ album, photos }));
  });

  photosByNiveau = computed<NiveauPhotoGroup[]>(() => {
    const map = new Map<string, GaleriePhoto[]>();
    for (const photo of this.filteredPhotos()) {
      const key = this.photoNiveau(photo) || 'ecole';
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(photo);
    }
    return [...map.entries()]
      .sort(([a], [b]) => this.niveauRank(a) - this.niveauRank(b))
      .map(([key, photos]) => ({
        key,
        label: key === 'ecole' ? 'Toute ecole' : key,
        cycle: this.photoCycleFromNiveau(key),
        tone: this.niveauTone(key),
        photos,
      }));
  });

  // Blog : album vedette (le plus récent)
  blogFeatured = computed(() => this.photosByAlbum()[0] ?? null);

  // Blog : reste des albums (après le premier)
  blogAlbums = computed(() =>
    this.photosByAlbum()
      .slice(1)
      .map((g) => ({
        album: g.album,
        cover: g.photos[0],
        count: g.photos.length,
      })),
  );

  // Blog : photos de l'album sélectionné
  albumDetailPhotos = computed(() => {
    const album = this.selectedAlbum();
    if (!album) return [];
    return this.filteredPhotos().filter((p) => p.album === album);
  });

  // Contexte de navigation lightbox
  lightboxContext = computed(() => {
    const album = this.selectedAlbum();
    return album ? this.filteredPhotos().filter((p) => p.album === album) : this.filteredPhotos();
  });

  lightboxPhoto = computed(() => {
    const idx = this.lightboxIndex();
    if (idx < 0) return null;
    return this.lightboxContext()[idx] ?? null;
  });

  // Polaroid : angle rotatoire déterministe par photo (évite le recalcul)
  polaroidAngle(photoId: string): number {
    let hash = 0;
    for (let i = 0; i < photoId.length; i++) hash = (hash * 31 + photoId.charCodeAt(i)) & 0xffff;
    return POLAROID_ANGLES[hash % POLAROID_ANGLES.length];
  }

  isFavorite(photoId: string): boolean {
    return this.favorites().has(photoId);
  }

  toggleFavorite(photoId: string): void {
    if (this.favoritesSyncing().has(photoId)) return;
    const wasFavorite = this.favorites().has(photoId);

    // Optimiste : on reflète le changement immédiatement…
    this.favorites.update((set) => {
      const next = new Set(set);
      wasFavorite ? next.delete(photoId) : next.add(photoId);
      return next;
    });
    this.favoritesSyncing.update((set) => new Set(set).add(photoId));

    const request = wasFavorite
      ? this.galerieApi.removeFavori(photoId)
      : this.galerieApi.addFavori(photoId);

    request
      .pipe(
        finalize(() => {
          this.favoritesSyncing.update((set) => {
            const next = new Set(set);
            next.delete(photoId);
            return next;
          });
        }),
      )
      .subscribe({
        error: () => {
          // …et on revient en arrière si le serveur refuse.
          this.favorites.update((set) => {
            const next = new Set(set);
            wasFavorite ? next.add(photoId) : next.delete(photoId);
            return next;
          });
        },
      });
  }

  readonly favoritePhotos = computed(() =>
    this.filteredPhotos().filter((p) => this.favorites().has(p._id)),
  );

  // ── Rewind de l'année ─────────────────────────────────────────────────────
  rewindActive = signal(false);
  rewindIndex = signal(0);
  rewindPlaying = signal(false);
  rewindAlbumFilter = signal<string | null>(null);
  private rewindTimer: ReturnType<typeof setInterval> | null = null;

  // Photos triées chrono pour le rewind (filtrées par album si demandé)
  readonly rewindPhotos = computed(() => {
    let list = [...this.photos()];
    const album = this.rewindAlbumFilter();
    if (album) list = list.filter((p) => p.album === album);
    return list.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  });

  // Mois courant dans le rewind
  readonly rewindCurrentMonth = computed(() => {
    const p = this.rewindPhotos()[this.rewindIndex()];
    if (!p) return '';
    return new Date(p.createdAt).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  });

  // Détecte le changement de mois (transition de chapitre)
  readonly rewindIsNewChapter = computed(() => {
    const idx = this.rewindIndex();
    if (idx === 0) return true;
    const cur = new Date(this.rewindPhotos()[idx]?.createdAt ?? '');
    const prev = new Date(this.rewindPhotos()[idx - 1]?.createdAt ?? '');
    return cur.getMonth() !== prev.getMonth() || cur.getFullYear() !== prev.getFullYear();
  });

  // Compteur de photos dans le mois courant
  readonly rewindMonthCount = computed(() => {
    const p = this.rewindPhotos()[this.rewindIndex()];
    if (!p) return 0;
    const m = new Date(p.createdAt).getMonth();
    const y = new Date(p.createdAt).getFullYear();
    return this.rewindPhotos().filter((x) => {
      const d = new Date(x.createdAt);
      return d.getMonth() === m && d.getFullYear() === y;
    }).length;
  });

  // ── Partage sécurisé ─────────────────────────────────────────────────────
  partageModal = signal(false);
  partageLink = signal('');
  partageExpiry = signal('');
  partageAlbum = signal('');
  partageLoading = signal(false);
  partagecopied = signal(false);

  openPartageModal(album: string): void {
    if (this.partageLoading()) return;
    this.partageAlbum.set(album);
    this.partageLoading.set(true);
    this.galerieApi.createPartageToken(this.ecoleId, album).subscribe({
      next: ({ token, expiresAt }) => {
        const base = window.location.origin;
        this.partageLink.set(`${base}/partage-album/${token}`);
        this.partageExpiry.set(
          new Date(expiresAt).toLocaleDateString('fr-FR', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          }),
        );
        this.partageLoading.set(false);
        this.partageModal.set(true);
      },
      error: () => this.partageLoading.set(false),
    });
  }

  closePartageModal(): void {
    this.partageModal.set(false);
    this.partagecopied.set(false);
  }

  copyPartageLink(): void {
    navigator.clipboard
      .writeText(this.partageLink())
      .then(() => {
        this.partagecopied.set(true);
        setTimeout(() => this.partagecopied.set(false), 2500);
      })
      .catch(() => {});
  }

  openRewind(): void {
    if (this.rewindPhotos().length === 0) return;
    this.rewindActive.set(true);
    this.rewindIndex.set(0);
    this.startRewind();
  }

  openAlbumRewind(album: string): void {
    this.rewindAlbumFilter.set(album);
    this.openRewind();
  }

  closeRewind(): void {
    this.rewindActive.set(false);
    this.rewindPlaying.set(false);
    this.rewindAlbumFilter.set(null);
    this.stopRewind();
  }

  startRewind(): void {
    this.stopRewind();
    this.rewindPlaying.set(true);
    this.rewindTimer = setInterval(() => {
      const n = this.rewindPhotos().length;
      if (this.rewindIndex() >= n - 1) {
        this.stopRewind();
        return;
      }
      this.rewindIndex.update((i) => i + 1);
    }, 3200);
  }

  stopRewind(): void {
    if (this.rewindTimer) {
      clearInterval(this.rewindTimer);
      this.rewindTimer = null;
    }
    this.rewindPlaying.set(false);
  }

  rewindNext(): void {
    const n = this.rewindPhotos().length;
    if (this.rewindIndex() < n - 1) this.rewindIndex.update((i) => i + 1);
    this.startRewind();
  }

  rewindPrev(): void {
    if (this.rewindIndex() > 0) this.rewindIndex.update((i) => i - 1);
    this.startRewind();
  }

  ngOnInit(): void {
    if (this.isParent()) this.viewMode.set('polaroid');
    this.loadData();
    this.loadFavoris();
    this.loadDerniereVisite();
  }

  ngOnDestroy(): void {
    this.stopSlideshow();
    this.stopRewind();
  }

  loadData(): void {
    this.loading.set(true);
    this.sectionsApi.getByEcole(this.ecoleId).subscribe({ next: (s) => this.sections.set(s) });
    if (this.isEditor() || this.isParent()) {
      this.elevesApi.getEleves(this.ecoleId).subscribe({
        next: (e) => {
          this.eleves.set(e);
          if (this.isParent()) {
            const requestedEleveId = this.route.snapshot.queryParamMap.get('eleveId') ?? '';
            const selectedEleveId = e.some((eleve) => eleve._id === requestedEleveId)
              ? requestedEleveId
              : '';
            this.filterEleve.set(selectedEleveId);
            this.loadPhotos(selectedEleveId || undefined);
          }
        },
        error: () => {
          if (this.isParent()) this.loadPhotos();
        },
      });
    }
    if (this.isParent()) return;

    this.loadPhotos();
  }

  private readonly photoReads = createRequestScope();

  private loadPhotos(eleveId?: string): void {
    this.photoReads.cancel();
    this.error.set(null);
    if (this.isParent()) {
      this.closeLightbox();
      this.closeRewind();
      this.photos.set([]);
    }
    this.loading.set(true);
    this.galerieApi
      .getByEcole(this.ecoleId, undefined, eleveId)
      .pipe(this.photoReads.untilCancelled(), finalize(() => this.loading.set(false)))
      .subscribe({
        next: (photos) => this.photos.set(photos),
        error: () => this.error.set('Impossible de charger la galerie.'),
      });
  }

  onEleveFilterChange(eleveId: string): void {
    this.filterEleve.set(eleveId);
    this.closeAlbum();
    if (this.isParent()) {
      this.loadPhotos(eleveId || undefined);
    }
  }

  private loadFavoris(): void {
    this.galerieApi.listFavoris().subscribe({
      next: (ids) => this.favorites.set(new Set(ids)),
      error: () => {
        /* les favoris ne sont pas bloquants pour l'affichage de la galerie */
      },
    });
  }

  // ── Badge nouveauté ─────────────────────────────────────────────────────

  private previousVisitAt = signal<Date | null>(null);
  // Photos "nouvelles" déjà consultées pendant cette session : elles sortent
  // immédiatement du décompte, sans attendre la prochaine visite.
  private viewedNewPhotoIds = signal<Set<string>>(new Set());

  private loadDerniereVisite(): void {
    this.galerieApi.getDerniereVisite().subscribe({
      next: ({ lastVisitAt }) => {
        this.previousVisitAt.set(lastVisitAt ? new Date(lastVisitAt) : null);
        // On marque la visite maintenant : au prochain chargement, ces photos
        // ne seront plus comptées comme nouvelles.
        this.galerieApi.marquerVisite().subscribe();
      },
      error: () => {
        /* le badge de nouveauté n'est pas bloquant */
      },
    });
  }

  private markPhotoAsViewed(photo: GaleriePhoto): void {
    if (this.isNewPhoto(photo)) {
      this.viewedNewPhotoIds.update((set) => new Set(set).add(photo._id));
    }
    if (this.isParent()) {
      const ids = this.filteredPhotos()
        .filter((p) => p.album === photo.album)
        .map((p) => p._id)
        .filter((id) => !this.notificationReadPhotoIds.has(id));
      if (ids.length === 0) return;
      ids.forEach((id) => this.notificationReadPhotoIds.add(id));
      this.notifApi.markResourcesAsRead(ids).subscribe({
        next: ({ updated }) => {
          if (updated > 0) {
            this.notifApi.unreadCount.update((count) => Math.max(0, count - updated));
          }
        },
        error: () => {
          ids.forEach((id) => this.notificationReadPhotoIds.delete(id));
        },
      });
    }
  }

  isNewPhoto(photo: GaleriePhoto): boolean {
    const since = this.previousVisitAt();
    if (!since) return false;
    if (this.viewedNewPhotoIds().has(photo._id)) return false;
    return new Date(photo.createdAt) > since;
  }

  readonly nouveautesCount = computed(() => {
    const since = this.previousVisitAt();
    if (!since) return 0;
    const viewed = this.viewedNewPhotoIds();
    return this.photos().filter((p) => new Date(p.createdAt) > since && !viewed.has(p._id)).length;
  });

  // ── Vidéo ────────────────────────────────────────────────────────────

  isVideo(photo: GaleriePhoto): boolean {
    return photo.type === 'video';
  }

  mediaSrc(photo: GaleriePhoto): string {
    return photo.thumbnailUrl ?? photo.url;
  }

  // ── Téléchargement ───────────────────────────────────────────────────

  downloadPhoto(photo: GaleriePhoto): void {
    this.galerieApi.downloadPhoto(photo._id).subscribe({
      next: (res) => this.triggerDownload(res.body, this.suggestedFilename(photo)),
      error: () => this.error.set('Impossible de télécharger ce média.'),
    });
  }

  downloadingAlbum = signal<string | null>(null);

  downloadAlbum(album: string): void {
    if (this.downloadingAlbum()) return;
    this.downloadingAlbum.set(album);
    this.galerieApi
      .downloadAlbum(album)
      .pipe(finalize(() => this.downloadingAlbum.set(null)))
      .subscribe({
        next: (res) => this.triggerDownload(res.body, `${album}.zip`),
        error: () => this.error.set("Impossible de télécharger l'album."),
      });
  }

  private triggerDownload(blob: Blob | null, filename: string): void {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // Révocation différée : certains navigateurs (Safari, mobile) démarrent
    // le téléchargement de façon asynchrone après click() — révoquer trop tôt
    // fait échouer le téléchargement silencieusement.
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  private suggestedFilename(photo: GaleriePhoto): string {
    const ext = this.extensionFor(photo);
    const base = (photo.legende || photo.album || 'media').replace(/[^\w\-]+/g, '-');
    return `${base}.${ext}`;
  }

  private extensionFor(photo: GaleriePhoto): string {
    const mime = photo.mimeType;
    if (!mime) return photo.type === 'video' ? 'mp4' : 'jpg';
    if (mime === 'video/quicktime') return 'mov';
    return mime.split('/')[1] ?? (photo.type === 'video' ? 'mp4' : 'jpg');
  }

  // ── Diaporama ────────────────────────────────────────────────────────

  startSlideshow(): void {
    this.stopSlideshow();
    this.slideshowTimer = setInterval(() => {
      const n = this.albumDetailPhotos().length;
      if (n > 1) this.slideshowIndex.update((i) => (i + 1) % n);
    }, 4000);
  }

  stopSlideshow(): void {
    if (this.slideshowTimer) {
      clearInterval(this.slideshowTimer);
      this.slideshowTimer = null;
    }
  }

  goToSlide(i: number): void {
    this.slideshowIndex.set(i);
    this.startSlideshow();
  }

  nextSlide(): void {
    const n = this.albumDetailPhotos().length;
    this.slideshowIndex.update((i) => (i + 1) % n);
    this.startSlideshow();
  }

  prevSlide(): void {
    const n = this.albumDetailPhotos().length;
    this.slideshowIndex.update((i) => (i - 1 + n) % n);
    this.startSlideshow();
  }

  // ── Album ─────────────────────────────────────────────────────────────

  openAlbum(album: string): void {
    this.selectedAlbum.set(album);
    this.slideshowIndex.set(0);
    this.startSlideshow();
  }

  closeAlbum(): void {
    this.selectedAlbum.set(null);
    this.stopSlideshow();
  }

  // ── Upload ───────────────────────────────────────────────────────────

  onFileSelect(event: Event): void {
    const files = Array.from((event.target as HTMLInputElement).files ?? []);
    const items: FileItem[] = files.map((file) => ({
      file,
      legende: '',
      preview: URL.createObjectURL(file),
    }));
    this.selectedFiles.update((existing) => [...existing, ...items]);
    (event.target as HTMLInputElement).value = '';
  }

  updateLegende(index: number, value: string): void {
    this.selectedFiles.update((list) => {
      const copy = [...list];
      copy[index] = { ...copy[index], legende: value };
      return copy;
    });
  }

  removeFile(index: number): void {
    this.selectedFiles.update((list) => {
      URL.revokeObjectURL(list[index].preview);
      return list.filter((_, i) => i !== index);
    });
  }

  async uploadPhotos(): Promise<void> {
    const files = this.selectedFiles();
    if (this.uploading() || !this.isEditor() || !files.length || !this.formAlbum().trim()) return;
    this.error.set(null);

    this.uploading.set(true);
    this.uploadProgress.set({ done: 0, total: files.length });
    const added: GaleriePhoto[] = [];
    const remaining: FileItem[] = [];

    const album = this.formAlbum().trim();
    const section = this.formSection();
    const secNom = this.sectionNom(section || null);

    for (let i = 0; i < files.length; i++) {
      const { file, legende } = files[i];
      const legendeFinale =
        legende.trim() || [album, secNom, `Photo ${i + 1}`].filter(Boolean).join(' · ');

      const fd = new FormData();
      fd.append('photo', file);
      fd.append('ecoleId', this.ecoleId);
      fd.append('album', album);
      fd.append('legende', legendeFinale);
      if (section) fd.append('sectionId', section);
      if (this.formEleve()) fd.append('eleveId', this.formEleve());

      try {
        const photo = await firstValueFrom(this.galerieApi.addPhoto(fd));
        added.push(photo);
        URL.revokeObjectURL(files[i].preview);
      } catch (error) {
        const status = (error as { status?: number })?.status;
        if (status === 401 || (error instanceof Error && error.message === 'No refresh token')) {
          this.error.set('Session non valide. Reconnectez-vous pour publier dans la galerie.');
          remaining.push(...files.slice(i));
          break;
        }
        remaining.push(files[i]);
        this.error.set(messageErreurApi(error, `Échec de l’envoi de « ${file.name} ».`));
      }
      this.uploadProgress.set({ done: i + 1, total: files.length });
    }

    if (added.length) this.photos.update((list) => [...added.reverse(), ...list]);
    this.selectedFiles.set(remaining);
    if (!remaining.length) {
      this.showForm.set(false);
      this.formAlbum.set('');
      this.formSection.set('');
      this.formEleve.set('');
    }
    this.uploadProgress.set(null);
    this.uploading.set(false);
  }

  // ── Photo ────────────────────────────────────────────────────────────

  async deletePhoto(p: GaleriePhoto): Promise<void> {
    if (!this.canDeletePhoto(p)) return;
    const media = this.isVideo(p) ? 'vidéo' : 'photo';
    const ok = await this.confirmSvc.confirm({
      title: `Supprimer la ${media}`,
      message: `Supprimer cette ${media} de l'album "${p.album}" ?`,
      confirmLabel: 'Supprimer',
      type: 'danger',
    });
    if (!ok || !this.canDeletePhoto(p)) return;
    this.galerieApi.delete(p._id).subscribe({
      next: () => {
        this.photos.update((list) => list.filter((x) => x._id !== p._id));
        if (this.lightboxPhoto()?._id === p._id) this.lightboxIndex.set(-1);
      },
      error: () => this.error.set('Impossible de supprimer ce média.'),
    });
  }

  async deleteAlbum(album: string): Promise<void> {
    if (!this.canDeleteAlbum(album) || this.deletingAlbum()) return;
    const count = this.photos().filter((p) => p.album === album).length;
    const ok = await this.confirmSvc.confirm({
      title: "Supprimer l'album",
      message: `Supprimer définitivement l'album "${album}" et ses ${count} média(s) ?`,
      confirmLabel: 'Supprimer',
      type: 'danger',
    });
    if (!ok || !this.canDeleteAlbum(album) || this.deletingAlbum()) return;

    this.deletingAlbum.set(album);
    this.error.set(null);
    this.galerieApi
      .deleteAlbum(album)
      .pipe(finalize(() => this.deletingAlbum.set(null)))
      .subscribe({
        next: () => {
          this.photos.update((list) => list.filter((p) => p.album !== album));
          if (this.selectedAlbum() === album) this.closeAlbum();
          if (this.lightboxPhoto()?.album === album) this.lightboxIndex.set(-1);
          if (this.filterAlbum() === album) this.filterAlbum.set('');
          if (this.rewindAlbumFilter() === album) this.closeRewind();
        },
        error: (err) => this.error.set(err.status === 403
          ? 'Cet album contient des médias que vous ne pouvez pas supprimer.'
          : "Impossible de supprimer l'album."),
      });
  }

  openLightbox(p: GaleriePhoto): void {
    const idx = this.lightboxContext().findIndex((x) => x._id === p._id);
    this.lightboxIndex.set(idx >= 0 ? idx : 0);
  }

  closeLightbox(): void {
    this.lightboxIndex.set(-1);
  }

  prevPhoto(): void {
    const n = this.lightboxContext().length;
    if (n === 0) return;
    this.lightboxIndex.update((i) => (i - 1 + n) % n);
  }

  nextPhoto(): void {
    const n = this.lightboxContext().length;
    if (n === 0) return;
    this.lightboxIndex.update((i) => (i + 1) % n);
  }

  @HostListener('document:keydown', ['$event'])
  onKeyDown(e: KeyboardEvent): void {
    if (this.lightboxIndex() >= 0) {
      if (e.key === 'ArrowRight') this.nextPhoto();
      if (e.key === 'ArrowLeft') this.prevPhoto();
      if (e.key === 'Escape') this.closeLightbox();
      return;
    }
    if (this.selectedAlbum()) {
      if (e.key === 'ArrowRight') this.nextSlide();
      if (e.key === 'ArrowLeft') this.prevSlide();
      if (e.key === 'Escape') this.closeAlbum();
    }
  }

  sectionNom(id: string | null): string {
    if (!id) return '';
    return this.sections().find((s) => s._id === id)?.nom ?? '';
  }

  sectionNiveau(id: string | null): string {
    if (!id) return '';
    return this.sections().find((s) => s._id === id)?.niveau ?? '';
  }

  photoNiveau(photo: GaleriePhoto): string {
    return this.sectionNiveau(photo.sectionId);
  }

  photoCycle(photo: GaleriePhoto): string {
    const niveau = this.photoNiveau(photo);
    return this.photoCycleFromNiveau(niveau);
  }

  photoCycleLabel(photo: GaleriePhoto): string {
    return CYCLE_LABELS[this.photoCycle(photo)] ?? 'Classe';
  }

  photoSectionLabel(photo: GaleriePhoto): string {
    const section = this.sectionNom(photo.sectionId);
    const niveau = this.photoNiveau(photo);
    return section && niveau ? `${section} - ${niveau}` : section || 'Toute ecole';
  }

  niveauTone(niveau: string): string {
    const cycle = this.photoCycleFromNiveau(niveau);
    if (cycle === 'maternelle') return 'maternelle';
    if (cycle === 'primaire') return 'primaire';
    if (cycle === 'college') return 'college';
    if (cycle === 'lycee') return 'lycee';
    return 'ecole';
  }

  private photoCycleFromNiveau(niveau: string): string {
    if (!niveau || niveau === 'ecole') return 'ecole';
    return NIVEAU_TO_CYCLE[niveau as keyof typeof NIVEAU_TO_CYCLE] ?? 'ecole';
  }

  private niveauRank(niveau: string): number {
    const rank = NIVEAU_ORDER.indexOf(niveau);
    return rank >= 0 ? rank : NIVEAU_ORDER.length;
  }
}
