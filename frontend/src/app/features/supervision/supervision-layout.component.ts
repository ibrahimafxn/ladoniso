import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

/**
 * Layout premium de la console d'administration plateforme (US-ADM-08).
 * Enveloppe les pages super-admin (supervision, écoles, référentiel, création)
 * d'une barre de contexte cohérente + router-outlet.
 */
@Component({
  selector: 'app-supervision-layout',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  templateUrl: './supervision-layout.component.html',
  styleUrls: ['./supervision-layout.component.scss'],
})
export class SupervisionLayoutComponent {}
