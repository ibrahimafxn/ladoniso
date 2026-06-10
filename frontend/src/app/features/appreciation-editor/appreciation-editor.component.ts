import {
  Component,
  Input,
  Output,
  EventEmitter,
  OnChanges,
  SimpleChanges,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  AppreciationsApiService,
  Appreciation,
} from '../../core/services/appreciations-api.service';
import { AideMaisonApiService } from '../../core/services/aide-maison-api.service';

@Component({
  selector: 'app-appreciation-editor',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './appreciation-editor.component.html',
  styleUrls: ['./appreciation-editor.component.scss'],
})
export class AppreciationEditorComponent implements OnChanges {
  @Input({ required: true }) eleveId!: string;
  @Input({ required: true }) ecoleId!: string;
  @Input({ required: true }) periode!: string;
  @Input() existingApprec: Appreciation | null = null;
  @Output() saved = new EventEmitter<Appreciation>();

  private appreciationsApi = inject(AppreciationsApiService);
  private aideMaisonApi = inject(AideMaisonApiService);

  editing = signal(false);
  draft = signal('');
  saving = signal(false);
  aiLoading = signal(false);
  aiSuggestion = signal<string | null>(null);
  aiForces = signal<string[]>([]);
  aiPoints = signal<string[]>([]);
  saveError = signal<string | null>(null);

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['existingApprec'] && !this.editing()) {
      this.draft.set(this.existingApprec?.texte ?? '');
    }
  }

  startEdit(): void {
    this.draft.set(this.existingApprec?.texte ?? '');
    this.aiSuggestion.set(null);
    this.saveError.set(null);
    this.editing.set(true);
  }

  cancel(): void {
    this.editing.set(false);
    this.aiSuggestion.set(null);
    this.saveError.set(null);
  }

  updateDraft(value: string): void {
    this.draft.set(value);
  }

  suggestIa(): void {
    if (this.aiLoading()) return;
    this.aiLoading.set(true);
    this.aiSuggestion.set(null);
    this.aideMaisonApi.assistantIa(this.eleveId, { objectif: 'resume_enseignant' }).subscribe({
      next: (res) => {
        this.aiSuggestion.set(res.reponse.resume);
        this.aiForces.set(res.reponse.forces ?? []);
        this.aiPoints.set(res.reponse.pointsAttention ?? []);
        this.aiLoading.set(false);
      },
      error: () => this.aiLoading.set(false),
    });
  }

  acceptSuggestion(): void {
    const s = this.aiSuggestion();
    if (s) this.draft.set(s);
    this.aiSuggestion.set(null);
  }

  dismissSuggestion(): void {
    this.aiSuggestion.set(null);
  }

  save(): void {
    const texte = this.draft().trim();
    if (!texte) return;
    this.saving.set(true);
    this.saveError.set(null);
    this.appreciationsApi
      .upsert({ eleveId: this.eleveId, ecoleId: this.ecoleId, periode: this.periode, texte })
      .subscribe({
        next: (apprec) => {
          this.saving.set(false);
          this.editing.set(false);
          this.aiSuggestion.set(null);
          this.saved.emit(apprec);
        },
        error: () => {
          this.saving.set(false);
          this.saveError.set("Erreur lors de l'enregistrement.");
        },
      });
  }
}
