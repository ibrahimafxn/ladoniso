import { createRequestScope } from '../../shared/utils/request-scope';
import { CommonModule } from '@angular/common';
import { Component, Input, OnChanges, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { Eleve } from '../../core/services/eleves-api.service';
import {
  AssistantIaObjectif,
  AssistantIaResponse,
  ParentApiService,
} from '../../core/services/parent-api.service';
import { TranslationService } from '../../core/services/translation.service';

@Component({
  selector: 'app-parent-ai-assistant',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './parent-ai-assistant.component.html',
  styleUrls: ['./parent-ai-assistant.component.scss'],
})
export class ParentAiAssistantComponent implements OnChanges {
  private readonly reads = createRequestScope();
  readonly ts = inject(TranslationService);
  private parentApi = inject(ParentApiService);

  @Input({ required: true }) enfant!: Eleve;

  objectif = signal<AssistantIaObjectif>('aide_parent');
  question = signal('');
  loading = signal(false);
  response = signal<AssistantIaResponse | null>(null);
  error = signal<string | null>(null);

  ngOnChanges(): void {
    this.reads.cancel();
    this.question.set('');
    this.response.set(null);
    this.error.set(null);
    this.objectif.set('aide_parent');
  }

  setObjectif(objectif: AssistantIaObjectif): void {
    if (objectif === this.objectif()) return;
    this.reads.cancel();
    this.response.set(null);
    this.objectif.set(objectif);
    this.error.set(null);
  }

  ask(): void {
    if (this.loading()) return;
    this.response.set(null);
    const question = this.question().trim();
    this.loading.set(true);
    this.error.set(null);
    this.parentApi
      .assistantIa(this.enfant._id, {
        objectif: this.objectif(),
        question: question || undefined,
      })
      .pipe(
        this.reads.untilCancelled(),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (response) => this.response.set(this.normalize(response)),
        error: () => this.error.set(this.ts.t('parentAi.erreur')),
      });
  }

  modeLabel(response: AssistantIaResponse): string {
    return response.externalCall
      ? this.ts.t('parentAi.iaActive')
      : this.ts.t('staffAideMaison.modeSecurise');
  }

  private normalize(response: AssistantIaResponse): AssistantIaResponse {
    return {
      ...response,
      reponse: {
        resume: response.reponse?.resume ?? this.ts.t('parentAi.conseilPret'),
        forces: Array.isArray(response.reponse?.forces) ? response.reponse.forces : [],
        pointsAttention: Array.isArray(response.reponse?.pointsAttention)
          ? response.reponse.pointsAttention
          : [],
        conseilsParent: Array.isArray(response.reponse?.conseilsParent)
          ? response.reponse.conseilsParent
          : [],
        planEtude7Jours: Array.isArray(response.reponse?.planEtude7Jours)
          ? response.reponse.planEtude7Jours
          : [],
        alertes: Array.isArray(response.reponse?.alertes) ? response.reponse.alertes : [],
        limites: Array.isArray(response.reponse?.limites) ? response.reponse.limites : [],
      },
    };
  }
}
