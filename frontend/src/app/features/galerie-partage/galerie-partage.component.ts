import { Component, inject, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { GalerieApiService, GaleriePhoto } from '../../core/services/galerie-api.service';

@Component({
  selector: 'app-galerie-partage',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="gp-page">
      @if (loading()) {
        <div class="gp-loading">
          <div class="gp-spinner"></div>
          <p>Chargement de l'album partagé…</p>
        </div>
      } @else if (error()) {
        <div class="gp-error">
          <div class="gp-error-icon">🔒</div>
          <h2>Lien invalide ou expiré</h2>
          <p>
            Ce lien de partage n'est plus valide (7 jours maximum).<br />Demandez un nouveau lien au
            parent.
          </p>
        </div>
      } @else {
        <div class="gp-header">
          <div class="gp-brand">DONISO</div>
          <h1 class="gp-album-title">📁 {{ albumName() }}</h1>
          <p class="gp-count">{{ photos().length }} photo{{ photos().length > 1 ? 's' : '' }}</p>
          <div class="gp-badge">🔗 Album partagé — consultation temporaire</div>
        </div>

        <div class="gp-grid">
          @for (p of photos(); track p._id) {
            <div class="gp-item" (click)="openLightbox(p)">
              <img [src]="p.url" [alt]="p.legende ?? p.album" class="gp-thumb" loading="lazy" />
              @if (p.legende) {
                <div class="gp-legende">{{ p.legende }}</div>
              }
            </div>
          }
        </div>

        @if (lightboxPhoto()) {
          <div class="lightbox-overlay" (click)="closeLightbox()">
            @if (photos().length > 1) {
              <button
                class="lightbox-nav lightbox-prev"
                (click)="$event.stopPropagation(); prevPhoto()"
              >
                ‹
              </button>
            }
            <div class="lightbox-content" (click)="$event.stopPropagation()">
              <button class="lightbox-close" (click)="closeLightbox()">×</button>
              <img
                [src]="lightboxPhoto()!.url"
                [alt]="lightboxPhoto()!.legende ?? ''"
                class="lightbox-img"
              />
              @if (lightboxPhoto()!.legende) {
                <p class="lightbox-legende">{{ lightboxPhoto()!.legende }}</p>
              }
              <p class="lightbox-meta">
                <span class="lightbox-counter"
                  >{{ lightboxIdx() + 1 }} / {{ photos().length }}</span
                >
              </p>
            </div>
            @if (photos().length > 1) {
              <button
                class="lightbox-nav lightbox-next"
                (click)="$event.stopPropagation(); nextPhoto()"
              >
                ›
              </button>
            }
          </div>
        }
      }
    </div>
  `,
})
export class GaleriePartageComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private galerieApi = inject(GalerieApiService);

  loading = signal(true);
  error = signal(false);
  photos = signal<GaleriePhoto[]>([]);
  albumName = signal('');
  lightboxIdx = signal(-1);

  readonly lightboxPhoto = () => {
    const idx = this.lightboxIdx();
    return idx >= 0 ? (this.photos()[idx] ?? null) : null;
  };

  ngOnInit(): void {
    const token = this.route.snapshot.paramMap.get('token') ?? '';
    this.galerieApi.getAlbumPartage(token).subscribe({
      next: (photos) => {
        this.photos.set(photos);
        this.albumName.set(photos[0]?.album ?? 'Album partagé');
        this.loading.set(false);
      },
      error: () => {
        this.error.set(true);
        this.loading.set(false);
      },
    });
  }

  openLightbox(p: GaleriePhoto): void {
    const idx = this.photos().findIndex((x) => x._id === p._id);
    this.lightboxIdx.set(idx >= 0 ? idx : 0);
  }

  closeLightbox(): void {
    this.lightboxIdx.set(-1);
  }

  prevPhoto(): void {
    const n = this.photos().length;
    this.lightboxIdx.update((i) => (i - 1 + n) % n);
  }

  nextPhoto(): void {
    const n = this.photos().length;
    this.lightboxIdx.update((i) => (i + 1) % n);
  }
}
