import {
  Component,
  Input,
  Output,
  EventEmitter,
  OnChanges,
  OnInit,
  OnDestroy,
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
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

type AiTone = 'bienveillant' | 'factuel' | 'encourageant';

interface SpeechRecognitionEvent {
  resultIndex: number;
  results: Array<{ isFinal: boolean; 0: { transcript: string } }> & { length: number };
}

type SpeechRecognitionInstance = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  onstart: (() => void) | null;
  onresult: ((e: SpeechRecognitionEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
};

const TONE_QUESTIONS: Record<AiTone, string> = {
  bienveillant: 'Adopte un ton bienveillant, positif et rassurant pour les parents.',
  factuel: 'Adopte un ton factuel, précis et objectif.',
  encourageant: "Adopte un ton encourageant et motivant, mets en avant les efforts de l'élève.",
};

@Component({
  selector: 'app-appreciation-editor',
  standalone: true,
  imports: [CommonModule, ActionButtonDirective],
  templateUrl: './appreciation-editor.component.html',
  styleUrls: ['./appreciation-editor.component.scss'],
})
export class AppreciationEditorComponent implements OnChanges, OnInit, OnDestroy {
  @Input({ required: true }) eleveId!: string;
  @Input({ required: true }) ecoleId!: string;
  @Input({ required: true }) periode!: string;
  @Input() existingApprec: Appreciation | null = null;
  @Output() saved = new EventEmitter<Appreciation>();

  readonly ts = inject(TranslationService);
  private appreciationsApi = inject(AppreciationsApiService);
  private aideMaisonApi = inject(AideMaisonApiService);

  // Edition
  editing = signal(false);
  draft = signal('');
  saving = signal(false);
  saveError = signal<string | null>(null);

  // Voice
  voiceSupported = signal(false);
  recording = signal(false);
  interimText = signal('');
  private recognition: SpeechRecognitionInstance | null = null;

  // AI
  aiLoading = signal(false);
  aiSuggestion = signal<string | null>(null);
  aiForces = signal<string[]>([]);
  aiPoints = signal<string[]>([]);
  aiTone = signal<AiTone>('bienveillant');

  readonly tones: { key: AiTone; emoji: string }[] = [
    { key: 'bienveillant', emoji: '🤗' },
    { key: 'factuel', emoji: '📋' },
    { key: 'encourageant', emoji: '💪' },
  ];

  ngOnInit(): void {
    const win = window as unknown as Record<string, unknown>;
    this.voiceSupported.set(!!(win['SpeechRecognition'] ?? win['webkitSpeechRecognition']));
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['existingApprec'] && !this.editing()) {
      this.draft.set(this.existingApprec?.texte ?? '');
    }
  }

  ngOnDestroy(): void {
    this.stopVoice();
  }

  startEdit(): void {
    this.draft.set(this.existingApprec?.texte ?? '');
    this.aiSuggestion.set(null);
    this.saveError.set(null);
    this.editing.set(true);
  }

  cancel(): void {
    this.stopVoice();
    this.editing.set(false);
    this.aiSuggestion.set(null);
    this.saveError.set(null);
  }

  updateDraft(value: string): void {
    this.draft.set(value);
  }

  // ── Voice ──────────────────────────────────────────────────────────

  toggleVoice(): void {
    if (this.recording()) {
      this.stopVoice();
    } else {
      this.startVoice();
    }
  }

  private startVoice(): void {
    const win = window as unknown as Record<string, unknown>;
    const SR = (win['SpeechRecognition'] ?? win['webkitSpeechRecognition']) as
      | (new () => SpeechRecognitionInstance)
      | undefined;
    if (!SR) return;

    const rec = new SR();
    rec.lang = { fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA' }[this.ts.lang()];
    rec.continuous = true;
    rec.interimResults = true;

    rec.onstart = () => this.recording.set(true);

    rec.onresult = (event: SpeechRecognitionEvent) => {
      let finalPart = '';
      let interimPart = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const r = event.results[i];
        if (r.isFinal) {
          finalPart += r[0].transcript;
        } else {
          interimPart += r[0].transcript;
        }
      }
      this.interimText.set(interimPart);
      if (finalPart) {
        const current = this.draft().trimEnd();
        const sep = current && !current.endsWith(' ') ? ' ' : '';
        this.draft.set(current + sep + finalPart.trim());
      }
    };

    rec.onerror = () => {
      this.recording.set(false);
      this.interimText.set('');
    };

    rec.onend = () => {
      this.recording.set(false);
      this.interimText.set('');
    };

    rec.start();
    this.recognition = rec;
  }

  private stopVoice(): void {
    this.recognition?.stop();
    this.recognition = null;
    this.recording.set(false);
    this.interimText.set('');
  }

  // ── AI ─────────────────────────────────────────────────────────────

  /**
   * Les prompts de ton sont rédigés en français ; on impose au modèle la langue
   * de réponse attendue, sinon la suggestion revient toujours en français.
   */
  private promptAvecLangue(prompt: string): string {
    const consigne = {
      fr: '',
      en: ' Réponds exclusivement en anglais.',
      ar: ' Réponds exclusivement en arabe.',
    }[this.ts.lang()];
    return prompt + consigne;
  }

  suggestIa(): void {
    if (this.aiLoading()) return;
    this.aiLoading.set(true);
    this.aideMaisonApi
      .assistantIa(this.eleveId, {
        objectif: 'resume_enseignant',
        question: this.promptAvecLangue(TONE_QUESTIONS[this.aiTone()]),
      })
      .subscribe({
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

  toneLabelFor(key: AiTone): string {
    const k = `appreciationEditor.tons.${key}`;
    const label = this.ts.t(k);
    return label === k ? key : label;
  }

  // ── Save ───────────────────────────────────────────────────────────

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
          this.saveError.set(this.ts.t('appreciationEditor.erreurEnregistrement'));
        },
      });
  }
}
