import { Component, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

/** Mot de passe démo d'accès à la console (barrière d'affichage, pas de sécurité forte). */
const CONSOLE_PASSWORD = 'dady';
const UNLOCK_KEY = 'doniso-console-unlocked';

function readUnlocked(): boolean {
  try {
    return sessionStorage.getItem(UNLOCK_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Layout premium de la console d'administration plateforme (US-ADM-08).
 * Enveloppe les pages super-admin (supervision, écoles, référentiel, création)
 * d'une barre de contexte cohérente + router-outlet.
 *
 * Ajoute une porte par mot de passe (démo) : l'accès à la console exige de
 * saisir le mot de passe, mémorisé le temps de la session (sessionStorage).
 */
@Component({
  selector: 'app-supervision-layout',
  standalone: true,
  imports: [FormsModule, RouterLink, RouterLinkActive, RouterOutlet],
  templateUrl: './supervision-layout.component.html',
  styleUrls: ['./supervision-layout.component.scss'],
})
export class SupervisionLayoutComponent {
  readonly unlocked = signal(readUnlocked());
  readonly error = signal(false);
  password = '';

  submit(): void {
    if (this.password === CONSOLE_PASSWORD) {
      try {
        sessionStorage.setItem(UNLOCK_KEY, '1');
      } catch {
        /* sessionStorage indisponible : on déverrouille quand même la session courante. */
      }
      this.unlocked.set(true);
      this.error.set(false);
    } else {
      this.error.set(true);
    }
    this.password = '';
  }
}
