import { Injectable, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '../auth/auth.service';
import type { Eleve } from './eleves-api.service';

/** La liste renvoyée par l'école prime toujours sur l'URL et la préférence locale. */
@Injectable({ providedIn: 'root' })
export class ParentChildSelectionService {
  private readonly auth = inject(AuthService);
  private readonly selection = signal<{ key: string; id: string } | null>(null);

  private key(): string | null {
    const user = this.auth.currentUser();
    return user?.ecoleId && user.userId
      ? `parent-selected-child:${user.ecoleId}:${user.userId}`
      : null;
  }

  resolve(children: Eleve[], requested?: string | null): string {
    const valid = (id?: string | null) => children.some((child) => child._id === id);
    if (requested && valid(requested)) return requested;
    const key = this.key();
    const current = this.selection();
    if (key && current?.key === key && valid(current.id)) return current.id;
    try {
      const stored = key && localStorage.getItem(key);
      if (stored && valid(stored)) return stored;
    } catch {
      /* Stockage désactivé sur certains téléphones. */
    }
    return children[0]?._id ?? '';
  }

  remember(id: string): void {
    const key = this.key();
    if (!key || !id) return;
    this.selection.set({ key, id });
    try {
      localStorage.setItem(key, id);
    } catch {
      /* La sélection reste en mémoire. */
    }
  }
}

export function injectParentChildSelection() {
  const selection = inject(ParentChildSelectionService);
  const route = inject(ActivatedRoute, { optional: true });
  return {
    initial(children: Eleve[]) {
      const params = route?.snapshot.queryParamMap;
      return selection.resolve(children, params?.get('eleveId') ?? params?.get('enfant'));
    },
    remember: (id: string) => selection.remember(id),
  };
}
