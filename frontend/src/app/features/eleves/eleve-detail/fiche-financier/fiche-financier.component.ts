import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Eleve } from '../../../../core/model/eleve.model';

@Component({
  selector: 'app-fiche-financier',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <fieldset *ngIf="eleve.financier">
      <h3>Informations Financières</h3>
      <div class="form-group">
        <label for="modeDePaiement">Mode de paiement</label>
        <select
          id="modeDePaiement"
          name="modeDePaiement"
          [(ngModel)]="eleve.financier.modeDePaiement"
          (ngModelChange)="onModelChange()"
        >
          <option value="PRELEVEMENT">Prélèvement</option>
          <option value="VIREMENT">Virement</option>
          <option value="CHEQUE">Chèque</option>
          <option value="ESPECES">Espèces</option>
        </select>
      </div>
    </fieldset>
  `,
})
export class FicheFinancierComponent {
  @Input() eleve!: Eleve;
  @Output() eleveChange = new EventEmitter<Eleve>();

  onModelChange() {
    this.eleveChange.emit(this.eleve);
  }
}
