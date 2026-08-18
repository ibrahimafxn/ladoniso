import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Eleve } from '../../../../core/model/eleve.model';

@Component({
  selector: 'app-fiche-conformite',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <fieldset>
      <h3>Conformité</h3>
      <div class="form-group" *ngIf="eleve.consentementImage">
        <label>
          <input
            type="checkbox"
            name="consentementImage"
            [(ngModel)]="eleve.consentementImage.accord"
            (ngModelChange)="onModelChange()"
          />
          Consentement au droit à l'image
        </label>
      </div>
      <div class="form-group">
        <label>Entretien de présentation</label>
        <div>
          <label
            ><input
              type="radio"
              name="entretien"
              [value]="'OUI'"
              [(ngModel)]="eleve.entretienPresentation"
              (ngModelChange)="onModelChange()"
            />
            Oui</label
          >
          <label
            ><input
              type="radio"
              name="entretien"
              [value]="'NON'"
              [(ngModel)]="eleve.entretienPresentation"
              (ngModelChange)="onModelChange()"
            />
            Non</label
          >
          <label
            ><input
              type="radio"
              name="entretien"
              [value]="null"
              [(ngModel)]="eleve.entretienPresentation"
              (ngModelChange)="onModelChange()"
            />
            Non renseigné</label
          >
        </div>
      </div>
    </fieldset>
  `,
})
export class FicheConformiteComponent {
  @Input() eleve!: Eleve;
  @Output() eleveChange = new EventEmitter<Eleve>();

  onModelChange() {
    this.eleveChange.emit(this.eleve);
  }
}
