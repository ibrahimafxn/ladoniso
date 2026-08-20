import { ChangeDetectionStrategy, Component } from '@angular/core';
import { DossiersComponent } from '../dossiers/dossiers.component';

/**
 * Enveloppe de la route `/inscriptions`.
 *
 * Elle ne fait que rendre l'écran des dossiers : la route historique porte le
 * nom « kanban » alors que l'écran gère aujourd'hui les deux vues, liste et
 * tableau. Retirer l'enveloppe demanderait de changer la route, donc les liens
 * du menu, des courriels et des favoris déjà distribués aux écoles.
 *
 * Le fichier a été vidé une première fois en cours de refonte : le build
 * entier tombait alors sur « is not a module », sans que rien ne désigne la
 * cause. S'il doit disparaître, que ce soit avec sa route.
 */
@Component({
  selector: 'app-dossiers-kanban',
  standalone: true,
  imports: [DossiersComponent],
  template: '<app-dossiers />',
  // Enveloppe sans état : rien à re-vérifier, jamais.
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DossiersKanbanComponent {}
