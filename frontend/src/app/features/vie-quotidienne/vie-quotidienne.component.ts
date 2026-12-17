import { DestroyRef } from '@angular/core';
import { onVisibleRefresh } from '../../shared/utils/visible-refresh';
import { localDateKey } from '../../shared/utils/date-format';
import { MealDayComponent } from '../../shared/meal-day/meal-day.component';
import { mealLabel } from '../../shared/utils/parent-meal';
import { Component, inject, signal, Input, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/auth/auth.service';
import { TranslationService } from '../../core/services/translation.service';
import {
  VieQuotidienneApiService,
  VieQuotidienne,
  Sieste,
  Humeur,
} from '../../core/services/vie-quotidienne-api.service';
import { ToastService } from '../../core/services/toast.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

@Component({
  selector: 'app-vie-quotidienne',
  standalone: true,
  imports: [MealDayComponent, CommonModule, FormsModule, ActionButtonDirective],
  templateUrl: './vie-quotidienne.component.html',
  styleUrls: ['./vie-quotidienne.component.scss'],
})
export class VieQuotidienneComponent implements OnInit {
  @Input() eleveId!: string;
  @Input() elevePrenom = '';

  private auth = inject(AuthService);
  readonly ts = inject(TranslationService);
  private api = inject(VieQuotidienneApiService);
  private toast = inject(ToastService);

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';
  readonly today = localDateKey(new Date());

  vq = signal<VieQuotidienne | null>(null);
  loading = signal(true);
  saving = signal(false);

  readonly closed = signal(false);
  readonly dirty = signal(false);
  readonly destroy = inject(DestroyRef);
  readonly showMeals = !this.auth.hasRole('ENSEIGNANT');
  readonly mealLabel = mealLabel;
  sieste = signal<Sieste | null>(null);
  humeur = signal<Humeur | null>(null);
  commentaire = signal('');

  readonly SIESTE_OPTIONS: { value: Sieste; icon: string }[] = [
    { value: 'aucune', icon: '😵' },
    { value: 'courte', icon: '😴' },
    { value: 'normale', icon: '😌' },
    { value: 'longue', icon: '💤' },
  ];
  readonly HUMEUR_OPTIONS: { value: Humeur; icon: string }[] = [
    { value: 'triste', icon: '😢' },
    { value: 'neutre', icon: '😐' },
    { value: 'heureux', icon: '😊' },
    { value: 'excite', icon: '🤩' },
    { value: 'fatigue', icon: '😪' },
  ];

  ngOnInit(): void {
    onVisibleRefresh(this.destroy, () => {
      if (!this.showMeals || this.loading() || this.saving()) return;
      const child = this.eleveId;
      this.api.getByEleveDate(child, this.today).subscribe({
        next: (row) => {
          if (child === this.eleveId) this.vq.set(row);
        },
        error: () => this.vq.set(null),
      });
    });
    this.api.getByEleveDate(this.eleveId, this.today).subscribe({
      next: (data) => {
        if (data) {
          this.vq.set(data);

          this.sieste.set(data.sieste ?? null);
          this.humeur.set(data.humeur ?? null);
          this.commentaire.set(data.commentaire ?? '');
        }
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  save(): void {
    if (this.closed() || this.saving()) return;
    this.saving.set(true);
    this.api
      .upsert({
        ecoleId: this.ecoleId,
        eleveId: this.eleveId,
        date: this.today,

        sieste: this.sieste(),
        humeur: this.humeur(),
        commentaire: this.commentaire() || null,
      })
      .subscribe({
        next: (saved) => {
          this.dirty.set(false);
          this.vq.set({ ...saved, cantineEtat: this.vq()?.cantineEtat });
          this.saving.set(false);
          this.toast.success(this.ts.t('vieQuotidienne.succes'));
        },
        error: () => {
          this.saving.set(false);
          this.toast.error(this.ts.t('vieQuotidienne.erreur'));
        },
      });
  }
}
