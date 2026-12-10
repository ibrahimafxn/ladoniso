import {
  Component,
  DestroyRef,
  SimpleChanges,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { finalize } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SchoolProfile, SchoolsApiService } from '../../core/services/schools-api.service';
import { ConfirmService } from '../../core/services/confirm.service';

type Kind = 'logo' | 'visual';
const DEFAULT_LOGO = 'assets/icons/doniso-logo.jpg';

@Component({
  selector: 'app-school-branding',
  standalone: true,
  templateUrl: './school-branding.component.html',
  styleUrl: './school-branding.component.scss',
})
export class SchoolBrandingComponent {
  readonly school = input.required<SchoolProfile>();
  readonly updated = output<SchoolProfile>();
  readonly selectionChange = output<boolean>();
  private api = inject(SchoolsApiService);
  private destroyRef = inject(DestroyRef);
  private confirm = inject(ConfirmService);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly success = signal<string | null>(null);
  readonly pending = signal<{ kind: Kind; file: File; url: string } | null>(null);
  readonly failedLogo = signal<string | null>(null);
  readonly failedVisual = signal<string | null>(null);
  readonly logoSrc = computed(() =>
    this.pending()?.kind === 'logo'
      ? this.pending()!.url
      : this.school().logoUrl && this.school().logoUrl !== this.failedLogo()
        ? this.school().logoUrl!
        : DEFAULT_LOGO,
  );
  readonly visualSrc = computed(() =>
    this.pending()?.kind === 'visual'
      ? this.pending()!.url
      : this.school().loginMarketingUrl && this.school().loginMarketingUrl !== this.failedVisual()
        ? this.school().loginMarketingUrl!
        : null,
  );

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['school']?.previousValue?._id !== changes['school']?.currentValue?._id) {
      this.cancelSelection();
      this.error.set(null);
      this.success.set(null);
      this.failedLogo.set(null);
      this.failedVisual.set(null);
    }
  }

  select(event: Event, kind: Kind): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.busy()) return;
    this.error.set(null);
    this.success.set(null);
    const limit = (kind === 'logo' ? 5 : 10) * 1024 * 1024;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      this.error.set('Choisissez une image JPEG, PNG ou WebP.');
      return;
    }
    if (file.size > limit || file.size === 0) {
      this.error.set(`L’image doit contenir entre 1 octet et ${kind === 'logo' ? 5 : 10} Mo.`);
      return;
    }
    this.cancelSelection();
    this.pending.set({ kind, file, url: URL.createObjectURL(file) });
    this.selectionChange.emit(true);
  }

  cancelSelection(): void {
    const pending = this.pending();
    if (pending) {
      URL.revokeObjectURL(pending.url);
      this.selectionChange.emit(false);
    }
    this.pending.set(null);
  }

  save(): void {
    const pending = this.pending();
    if (!pending || this.busy()) return;
    const schoolId = this.school()._id;
    this.busy.set(true);
    this.error.set(null);
    this.success.set(null);
    const request =
      pending.kind === 'logo'
        ? this.api.uploadSchoolLogo(schoolId, pending.file)
        : this.api.uploadSchoolLoginVisual(schoolId, pending.file);
    request
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.busy.set(false)),
      )
      .subscribe({
        next: ({ school }) => {
          if (this.school()._id !== schoolId) return;
          this.updated.emit(school);
          this.cancelSelection();
          this.failedLogo.set(null);
          this.failedVisual.set(null);
          this.success.set('Image enregistrée. Elle est disponible sur le portail de l’école.');
        },
        error: (error) =>
          this.error.set(
            this.errorMessage(
              error,
              'Impossible d’enregistrer l’image. Vous pouvez réessayer sans la sélectionner à nouveau.',
            ),
          ),
      });
  }

  async reset(kind: Kind): Promise<void> {
    if (this.busy()) return;
    const schoolId = this.school()._id;
    const accepted = await this.confirm.confirm({
      title: kind === 'logo' ? 'Rétablir le logo DONISO' : 'Retirer le visuel de connexion',
      message:
        kind === 'logo'
          ? 'Le logo DONISO sera utilisé à la place du logo personnalisé pour cette école.'
          : 'La photo personnalisée sera retirée du portail de connexion.',
      confirmLabel: 'Confirmer',
      type: 'primary',
    });
    if (!accepted || this.busy() || this.school()._id !== schoolId) return;
    this.busy.set(true);
    this.error.set(null);
    this.success.set(null);
    this.api
      .updateSchool(
        schoolId,
        kind === 'logo' ? { logoMinioPath: null } : { loginMarketingMinioPath: null },
      )
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.busy.set(false)),
      )
      .subscribe({
        next: (school) => {
          if (this.school()._id !== schoolId) return;
          this.updated.emit(school);
          this.cancelSelection();
          this.success.set(
            kind === 'logo' ? 'Le logo DONISO est rétabli.' : 'Le visuel personnalisé est retiré.',
          );
        },
        error: (error) =>
          this.error.set(this.errorMessage(error, 'La modification n’a pas été enregistrée.')),
      });
  }

  refresh(): void {
    if (this.busy()) return;
    const schoolId = this.school()._id;
    this.busy.set(true);
    this.error.set(null);
    this.api
      .getSchool(schoolId)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.busy.set(false)),
      )
      .subscribe({
        next: (school) => {
          if (this.school()._id !== schoolId) return;
          this.failedLogo.set(null);
          this.failedVisual.set(null);
          this.updated.emit(school);
        },
        error: () => this.error.set('Impossible d’actualiser les aperçus.'),
      });
  }

  onLogoError(): void {
    this.failedLogo.set(this.school().logoUrl ?? null);
  }
  onVisualError(): void {
    this.failedVisual.set(this.school().loginMarketingUrl ?? null);
  }
  ngOnDestroy(): void {
    const pending = this.pending();
    if (pending) URL.revokeObjectURL(pending.url);
  }
  private errorMessage(error: { error?: { message?: unknown } }, fallback: string): string {
    const message = error?.error?.message;
    return typeof message === 'string'
      ? message
      : Array.isArray(message)
        ? message.join(' · ')
        : fallback;
  }
}
