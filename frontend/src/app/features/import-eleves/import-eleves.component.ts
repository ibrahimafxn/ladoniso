import { ListSort, SortHeader } from '../../shared/sort/list-sort';
import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  ElevesImportApiService,
  LigneImport,
  ResultatImport,
} from '../../core/services/eleves-import-api.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';
import { PaginationComponent } from '../../shared/pagination/pagination.component';
import { SpreadsheetImport } from '../../shared/spreadsheet-import/spreadsheet-import';

/**
 * Import en masse des élèves depuis un fichier Excel.
 * Parcours : téléchargement du modèle → upload → aperçu validé
 * (dry-run) → confirmation → insertion.
 */
@Component({
  selector: 'app-import-eleves',
  standalone: true,
  imports: [ListSort, SortHeader, ModuleBarComponent, CommonModule, ActionButtonDirective, PaginationComponent],
  templateUrl: './import-eleves.component.html',
  styleUrls: ['./import-eleves.component.scss'],
})
export class ImportElevesComponent extends SpreadsheetImport<LigneImport, ResultatImport> {
  protected readonly api = inject(ElevesImportApiService);
  protected readonly prefix = 'importEleves' as const;

  versListeEleves(): void {
    void this.router.navigate(['/eleves']);
  }
}
