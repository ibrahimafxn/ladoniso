import { Component, inject, signal, Input, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/auth/auth.service';
import { TranslationService } from '../../core/services/translation.service';
import {
  VieQuotidienneApiService,
  VieQuotidienne,
  Repas,
  Sieste,
  Humeur,
} from '../../core/services/vie-quotidienne-api.service';
import { ToastService } from '../../core/services/toast.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

@Component({
  selector: 'app-vie-quotidienne',
  standalone: true,
  imports: [CommonModule, FormsModule, ActionButtonDirective],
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
  readonly today = new Date().toISOString().slice(0, 10);

  vq = signal<VieQuotidienne | null>(null);
  loading = signal(true);
  saving = signal(false);

  repas = signal<Repas | null>(null);
  sieste = signal<Sieste | null>(null);
  humeur = signal<Humeur | null>(null);
  commentaire = signal('');

  readonly REPAS_OPTIONS: { value: Repas; icon: string }[] = [
    { value: 'rien', icon: '😞' },
    { value: 'peu', icon: '😐' },
    { value: 'bien', icon: '😊' },
    { value: 'tout', icon: '😄' },
  ];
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
    this.api.getByEleveDate(this.eleveId, this.today).subscribe({
      next: (data) => {
        if (data) {
          this.vq.set(data);
          this.repas.set(data.repas);
          this.sieste.set(data.sieste);
          this.humeur.set(data.humeur);
          this.commentaire.set(data.commentaire ?? '');
        }
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  save(): void {
    this.saving.set(true);
    this.api
      .upsert({
        ecoleId: this.ecoleId,
        eleveId: this.eleveId,
        date: this.today,
        repas: this.repas(),
        sieste: this.sieste(),
        humeur: this.humeur(),
        commentaire: this.commentaire() || null,
      })
      .subscribe({
        next: (saved) => {
          this.vq.set(saved);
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
