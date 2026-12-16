import type { Subscription } from 'rxjs';
import { Injectable, inject, signal } from '@angular/core';
import { MessagesApiService } from './messages-api.service';

@Injectable({ providedIn: 'root' })
export class UnreadMessagesService {
  private messagesApi = inject(MessagesApiService);

  readonly count = signal(0);
  readonly voiceCount = signal(0);

  private pendingCount?: Subscription;

  refresh(ecoleId: string): void {
    this.pendingCount?.unsubscribe();
    if (!ecoleId) {
      this.count.set(0);
      this.voiceCount.set(0);
      return;
    }
    this.pendingCount = this.messagesApi.countUnread(ecoleId).subscribe({
      next: ({ nonLus, nonLusVocaux }) => {
        this.count.set(nonLus);
        this.voiceCount.set(nonLusVocaux);
      },
      error: () => {},
    });
  }

  increment(isVoice = false): void {
    this.count.update((n) => n + 1);
    if (isVoice) this.voiceCount.update((n) => n + 1);
  }

  decrement(isVoice = false): void {
    this.count.update((n) => Math.max(0, n - 1));
    if (isVoice) this.voiceCount.update((n) => Math.max(0, n - 1));
  }
}
