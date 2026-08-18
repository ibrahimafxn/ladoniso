import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Eleve } from '../../../../core/model/eleve.model';

@Component({
  selector: 'app-fiche-creche',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <fieldset *ngIf="eleve.creche">
      <h3>Habitudes de crèche</h3>
      <div class="form-group">
        <label
          ><input
            type="checkbox"
            name="dortSurLeVentre"
            [(ngModel)]="eleve.creche.dortSurLeVentre"
            (ngModelChange)="onModelChange()"
          />
          Dort sur le ventre</label
        >
      </div>
      <div class="form-group">
        <label
          ><input
            type="checkbox"
            name="aUneTetine"
            [(ngModel)]="eleve.creche.aUneTetine"
            (ngModelChange)="onModelChange()"
          />
          A une tétine</label
        >
      </div>
      <div class="form-group">
        <label
          ><input
            type="checkbox"
            name="aUnDoudou"
            [(ngModel)]="eleve.creche.aUnDoudou"
            (ngModelChange)="onModelChange()"
          />
          A un doudou</label
        >
      </div>
    </fieldset>
  `,
})
export class FicheCrecheComponent {
  @Input() eleve!: Eleve;
  @Output() eleveChange = new EventEmitter<Eleve>();

  onModelChange() {
    this.eleveChange.emit(this.eleve);
  }
}
