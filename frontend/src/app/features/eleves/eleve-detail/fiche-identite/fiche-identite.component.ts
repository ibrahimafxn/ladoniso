import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Eleve } from '../../../../core/model/eleve.model';

@Component({
  selector: 'app-fiche-identite',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <fieldset>
      <h3>Identité</h3>
      <div class="form-group">
        <label for="nom">Nom</label>
        <input
          type="text"
          id="nom"
          name="nom"
          [(ngModel)]="eleve.nom"
          (ngModelChange)="onModelChange()"
        />
      </div>
      <div class="form-group">
        <label for="prenom">Prénom</label>
        <input
          type="text"
          id="prenom"
          name="prenom"
          [(ngModel)]="eleve.prenom"
          (ngModelChange)="onModelChange()"
        />
      </div>
      <div class="form-group">
        <label for="dateNaissance">Date de naissance</label>
        <input
          type="date"
          id="dateNaissance"
          name="dateNaissance"
          [(ngModel)]="eleve.dateNaissance"
          (ngModelChange)="onModelChange()"
        />
      </div>
      <div class="form-group">
        <label for="genre">Genre</label>
        <select id="genre" name="genre" [(ngModel)]="eleve.genre" (ngModelChange)="onModelChange()">
          <option value="Garçon">Garçon</option>
          <option value="Fille">Fille</option>
        </select>
      </div>
    </fieldset>
  `,
})
export class FicheIdentiteComponent {
  @Input() eleve!: Eleve;
  @Output() eleveChange = new EventEmitter<Eleve>();

  onModelChange() {
    this.eleveChange.emit(this.eleve);
  }
}
