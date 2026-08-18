import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Eleve } from '../../../../core/model/eleve.model';

@Component({
  selector: 'app-fiche-sante',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <fieldset *ngIf="eleve.sante">
      <h3>Santé</h3>
      <div class="form-group">
        <label for="medecinTraitant">Médecin traitant</label>
        <input
          type="text"
          id="medecinTraitant"
          name="medecinTraitant"
          [(ngModel)]="eleve.sante.medecinTraitant"
          (ngModelChange)="onModelChange()"
        />
      </div>
      <div class="form-group">
        <label for="nombreBiberons">Nombre de biberons</label>
        <input
          type="number"
          id="nombreBiberons"
          name="nombreBiberons"
          [(ngModel)]="eleve.sante.nombreBiberons"
          (ngModelChange)="onModelChange()"
        />
      </div>
    </fieldset>
  `,
})
export class FicheSanteComponent {
  @Input() eleve!: Eleve;
  @Output() eleveChange = new EventEmitter<Eleve>();

  onModelChange() {
    this.eleveChange.emit(this.eleve);
  }
}
