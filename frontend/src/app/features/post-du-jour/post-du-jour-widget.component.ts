import { Component, inject, signal, Input, OnInit, OnChanges, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/auth/auth.service';
import { PostsDuJourApiService, PostDuJour } from '../../core/services/posts-du-jour-api.service';
import { ToastService } from '../../core/services/toast.service';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

@Component({
  selector: 'app-post-du-jour-widget',
  standalone: true,
  imports: [CommonModule, FormsModule, ActionButtonDirective],
  templateUrl: './post-du-jour-widget.component.html',
  styleUrls: ['./post-du-jour-widget.component.scss'],
})
export class PostDuJourWidgetComponent implements OnInit, OnChanges {
  readonly ts = inject(TranslationService);
  @Input() sectionId!: string;
  @Input() readonly = false; // true = mode parent (lecture seule)

  private auth = inject(AuthService);
  private api = inject(PostsDuJourApiService);
  private toast = inject(ToastService);

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';
  readonly today = new Date().toISOString().slice(0, 10);

  postDuJour = signal<PostDuJour | null>(null);
  loading = signal(true);
  uploading = signal(false);
  legende = signal('');
  preview = signal<string | null>(null);
  selectedFile = signal<File | null>(null);
  confirmDel = signal(false);

  ngOnInit(): void {
    this.charger();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['sectionId'] && !changes['sectionId'].firstChange) this.charger();
  }

  charger(): void {
    if (!this.sectionId) return;
    this.loading.set(true);
    this.api.getBySection(this.ecoleId, this.sectionId, 1).subscribe({
      next: (posts) => {
        const today = posts.find((p) => p.date === this.today) ?? null;
        this.postDuJour.set(today);
        if (today?.legende) this.legende.set(today.legende);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    this.selectedFile.set(file);
    const reader = new FileReader();
    reader.onload = (e) => this.preview.set(e.target?.result as string);
    reader.readAsDataURL(file);
  }

  publier(): void {
    const file = this.selectedFile();
    if (!file && !this.postDuJour()) return;

    const formData = new FormData();
    formData.append('sectionId', this.sectionId);
    formData.append('date', this.today);
    if (file) formData.append('photo', file);
    if (this.legende()) formData.append('legende', this.legende());

    this.uploading.set(true);
    this.api.publier(formData).subscribe({
      next: (post) => {
        this.postDuJour.set(post);
        this.selectedFile.set(null);
        this.preview.set(null);
        this.uploading.set(false);
        this.toast.success(this.ts.t('postDuJour.succesPublie'));
      },
      error: () => {
        this.uploading.set(false);
        this.toast.error(this.ts.t('postDuJour.erreurPublier'));
      },
    });
  }

  supprimer(): void {
    const post = this.postDuJour();
    if (!post) return;
    this.api.supprimer(post._id).subscribe({
      next: () => {
        this.postDuJour.set(null);
        this.legende.set('');
        this.confirmDel.set(false);
        this.toast.success(this.ts.t('postDuJour.succesSupprime'));
      },
      error: () => this.toast.error(this.ts.t('postDuJour.erreurSupprimer')),
    });
  }

  annulerSelection(): void {
    this.selectedFile.set(null);
    this.preview.set(null);
  }
}
