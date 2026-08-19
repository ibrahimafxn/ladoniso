import { Injectable, signal } from '@angular/core';

export interface ConfirmOptions {
  title: string;
  message: string;
  /**
   * Conséquences de l'action, une par ligne.
   *
   * Une confirmation qui répète la question ne protège de rien : ce qui
   * retient la main, c'est de lire « un courriel part à la famille » ou
   * « la fiche élève sera créée ». Les écrans d'inscription s'en servent
   * pour dire ce qui est irréversible.
   */
  details?: string[];
  confirmLabel?: string;
  cancelLabel?: string;
  type?: 'danger' | 'primary';
}

interface ModalState extends ConfirmOptions {
  resolve: (value: boolean) => void;
}

@Injectable({ providedIn: 'root' })
export class ConfirmService {
  readonly modal = signal<ModalState | null>(null);

  confirm(options: ConfirmOptions): Promise<boolean> {
    return new Promise((resolve) => {
      // Une seconde demande pendant qu'une première attend laisserait une
      // promesse pendante à jamais : on referme la précédente sur un refus.
      const enCours = this.modal();
      if (enCours) enCours.resolve(false);
      this.modal.set({ ...options, resolve });
    });
  }

  accept(): void {
    this.modal()?.resolve(true);
    this.modal.set(null);
  }

  cancel(): void {
    this.modal()?.resolve(false);
    this.modal.set(null);
  }
}
