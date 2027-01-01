import { ListSort, SortHeader } from '../../shared/sort/list-sort';
import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { Component, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  EnseignantsImportApiService,
  LigneImportEnseignant,
  ResultatImportEnseignants,
} from '../../core/services/enseignants-import-api.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';
import { PaginationComponent } from '../../shared/pagination/pagination.component';
import { SpreadsheetImport } from '../../shared/spreadsheet-import/spreadsheet-import';

/**
 * Import en masse des enseignants. Chaque ligne crée un compte de
 * connexion (rôle ENSEIGNANT). Les mots de passe — saisis ou générés —
 * sont affichés après import pour distribution sécurisée.
 */
@Component({
  selector: 'app-import-enseignants',
  standalone: true,
  imports: [ListSort, SortHeader, ModuleBarComponent, CommonModule, ActionButtonDirective, PaginationComponent],
  templateUrl: './import-enseignants.component.html',
  styleUrls: ['./import-enseignants.component.scss'],
})
export class ImportEnseignantsComponent extends SpreadsheetImport<LigneImportEnseignant, ResultatImportEnseignants> {
  protected readonly api = inject(EnseignantsImportApiService);
  protected readonly prefix = 'importEnseignants' as const;

  /** Lignes effectivement importées (avec mot de passe) — étape finale. */
  comptesCrees = computed(() => this.etape() === 'termine' ? (this.resultat()?.lignes.filter((l) => l.motDePasse) ?? []) : []);

  /** Copie la liste des accès dans le presse-papiers (pour distribution). */
  copierAcces(): void {
    const lignes = this.comptesCrees()
      .map((l) => `${l.prenom} ${l.nom}\t${l.email}\t${l.motDePasse}`)
      .join('\n');
    void navigator.clipboard.writeText(`Prénom Nom\tEmail\tMot de passe\n${lignes}`);
  }

  versUtilisateurs(): void {
    void this.router.navigate(['/utilisateurs']);
  }
}
