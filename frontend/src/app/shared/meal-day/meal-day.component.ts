import { Component, DestroyRef, inject, input, model, OnInit, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { CantineRepasApiService, MealJournal } from '../../core/services/cantine-repas-api.service';
import { TranslationService } from '../../core/services/translation.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { onVisibleRefresh } from '../utils/visible-refresh';

@Component({
  selector: 'app-meal-day',
  standalone: true,
  imports: [DatePipe],
  templateUrl: './meal-day.component.html',
  styleUrl: './meal-day.component.scss',
})
export class MealDayComponent implements OnInit {
  private readonly api = inject(CantineRepasApiService);
  private readonly auth = inject(AuthService);
  private readonly confirm = inject(ConfirmService);
  private readonly destroy = inject(DestroyRef);
  readonly ts = inject(TranslationService);
  readonly date = input.required<string>();
  readonly blocked = input(false);
  readonly closed = model(false);
  readonly manager = this.auth.hasRole('DIRECTEUR') || this.auth.hasRole('ADMIN');
  readonly busy = signal(false);
  readonly unavailable = signal(false);
  readonly failed = signal(false);
  readonly expanded = signal(false);
  readonly journal = signal<MealJournal | null>(null);
  readonly journalDate = signal('');
  readonly journalFailed = signal(false);
  readonly count = signal(10);
  private seq = 0;
  private journalSeq = 0;

  ngOnInit() {
    this.journalDate.set(this.date());
    this.refresh();
    onVisibleRefresh(this.destroy, () => this.refresh());
  }

  refresh() {
    if (this.busy()) return;
    const seq = ++this.seq;
    this.api
      .status(this.date())
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (day) => {
          if (seq === this.seq) {
            this.closed.set(day.closed);
            this.unavailable.set(false);
          }
        },
        error: () => {
          if (seq === this.seq) this.unavailable.set(true);
        },
      });
    if (this.expanded()) this.readJournal();
  }

  async change() {
    if (!this.manager || this.busy() || (!this.closed() && this.blocked())) return;
    const close = !this.closed();
    const ok = await this.confirm.confirm({
      title: this.ts.t(close ? 'cantineRepas.close' : 'cantineRepas.reopen'),
      message:
        this.date() +
        ' · ' +
        this.ts.t(close ? 'cantineRepas.confirmClose' : 'cantineRepas.confirmReopen'),
      type: 'primary',
    });
    if (!ok || this.destroy.destroyed || close === this.closed() || (close && this.blocked()))
      return;
    this.seq++;
    this.busy.set(true);
    this.failed.set(false);
    this.api
      .changeDay(this.date(), close)
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.busy.set(false)),
      )
      .subscribe({
        next: (day) => {
          this.closed.set(day.closed);
          if (this.expanded()) this.readJournal();
        },
        error: () => this.failed.set(true),
      });
  }

  readJournal(date?: string) {
    if (!this.manager) return;
    if (date !== undefined) {
      this.journalDate.set(date);
      this.count.set(10);
      this.journal.set(null);
    }
    const seq = ++this.journalSeq;
    if (!this.journalDate()) return;
    this.journalFailed.set(false);
    this.api
      .journal(this.journalDate())
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (journal) => {
          if (seq === this.journalSeq) this.journal.set(journal);
        },
        error: () => {
          if (seq === this.journalSeq) this.journalFailed.set(true);
        },
      });
  }
}
