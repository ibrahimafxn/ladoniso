import { Component, computed, inject, input, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ConfirmService } from '../../core/services/confirm.service';
import { TranslationService } from '../../core/services/translation.service';
import type { SessionPresence } from '../../core/services/presences-api.service';

type SchoolAlert =
  | { kind: 'bulletin'; payload: { eleveId: string; periode: string } }
  | { kind: 'appel'; payload: { sectionId: string; date: string; session: SessionPresence } };

@Component({
  selector: 'app-school-alert',
  standalone: true,
  template: `
    <button
      type="button"
      class="np-btn np-btn--ghost"
      [disabled]="busy() || done()"
      (click)="send()"
    >
      {{ ts.t(done() ? 'schoolAlert.processed' : 'schoolAlert.' + request().kind) }}
    </button>
    @if (error()) {
      <p role="alert">{{ error() }}</p>
    }
  `,
  styles: `
    :host {
      display: block;
      grid-column: 1 / -1;
    }
    button {
      min-height: 44px;
      width: 100%;
      white-space: normal;
    }
    p {
      margin: 0.25rem 0.5rem;
      color: var(--dark-danger, #a32323);
    }
  `,
})
export class SchoolAlertComponent {
  private readonly http = inject(HttpClient);
  private readonly confirm = inject(ConfirmService);
  readonly ts = inject(TranslationService);
  readonly request = input.required<SchoolAlert>();
  readonly subject = input.required<string>();
  readonly busy = signal(false);
  private readonly processed = signal<string | null>(null);
  private readonly failure = signal<{ key: string; message: string } | null>(null);
  private readonly key = computed(() => JSON.stringify(this.request()));
  readonly done = computed(() => this.processed() === this.key());
  readonly error = computed(() =>
    this.failure()?.key === this.key() ? this.failure()?.message : null,
  );

  async send(): Promise<void> {
    if (this.busy() || this.done()) return;
    this.busy.set(true);
    this.failure.set(null);
    const { kind, payload } = this.request();
    const key = this.key();
    try {
      const confirmed = await this.confirm.confirm({
        title: this.ts.t('schoolAlert.' + kind),
        message: this.subject(),
        details: [this.ts.t('schoolAlert.' + kind + 'Detail'), this.ts.t('schoolAlert.preference')],
        confirmLabel: this.ts.t('schoolAlert.send'),
      });
      if (!confirmed || key !== this.key()) return;
      await firstValueFrom(this.http.post(environment.apiUrl + '/notifications/' + kind, payload));
      this.processed.set(key);
    } catch (error) {
      const unavailable =
        error instanceof HttpErrorResponse && [400, 404, 409].includes(error.status);
      this.failure.set({
        key,
        message: this.ts.t('schoolAlert.' + (unavailable ? kind + 'Unavailable' : 'error')),
      });
    } finally {
      this.busy.set(false);
    }
  }
}
