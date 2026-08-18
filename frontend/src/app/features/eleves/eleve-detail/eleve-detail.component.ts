import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { ElevesService } from '../../../core/services/eleves.service';
import { Eleve } from '../../../core/model/eleve.model';
import { DossierCompletionService } from '../../../core/services/dossier-completion.service';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';

import { FicheIdentiteComponent } from './fiche-identite/fiche-identite.component';
import { FicheSanteComponent } from './fiche-sante/fiche-sante.component';
import { FicheCrecheComponent } from './fiche-creche/fiche-creche.component';
import { FicheConformiteComponent } from './fiche-conformite/fiche-conformite.component';
import { FicheFinancierComponent } from './fiche-financier/fiche-financier.component';

@Component({
  selector: 'app-eleve-detail',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    FicheIdentiteComponent,
    FicheSanteComponent,
    FicheCrecheComponent,
    FicheConformiteComponent,
    FicheFinancierComponent,
  ],
  templateUrl: './eleve-detail.component.html',
  styleUrls: ['./eleve-detail.component.scss'],
})
export class EleveDetailComponent implements OnInit, OnDestroy {
  eleve: Eleve | null = null;
  originalEleve: Eleve | null = null;
  completion = { inscription: 0, conformite: 0 };

  isEditing = false;
  isSaving = false;
  saveSuccess = false;
  saveError: string | null = null;

  private destroy$ = new Subject<void>();

  constructor(
    private route: ActivatedRoute,
    private elevesService: ElevesService,
    private completionService: DossierCompletionService,
  ) {}

  ngOnInit(): void {
    const eleveId = this.route.snapshot.paramMap.get('id');
    if (eleveId) {
      this.elevesService
        .getById(eleveId)
        .pipe(takeUntil(this.destroy$))
        .subscribe((data) => {
          this.eleve = this.initializeMissingData(data);
          this.originalEleve = JSON.parse(JSON.stringify(this.eleve));
          this.updateCompletion();
        });
    }
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  private initializeMissingData(eleve: Eleve): Eleve {
    eleve.sante = eleve.sante ?? { allergies: [], nombreBiberons: 0 };
    eleve.creche = eleve.creche ?? {};
    eleve.financier = eleve.financier ?? {};
    eleve.consentementImage = eleve.consentementImage ?? { accord: false };
    eleve.entretienPresentation = eleve.entretienPresentation ?? null;
    return eleve;
  }

  onEleveChange(updatedEleve: Eleve) {
    this.eleve = updatedEleve;
    this.updateCompletion();
  }

  updateCompletion() {
    this.completion = this.completionService.calculateCompletion(this.eleve);
  }

  toggleEdit(): void {
    this.isEditing = !this.isEditing;
    if (!this.isEditing && this.originalEleve) {
      this.eleve = JSON.parse(JSON.stringify(this.originalEleve));
      this.updateCompletion();
    }
    this.saveSuccess = false;
    this.saveError = null;
  }

  save(): void {
    if (!this.eleve) return;

    this.isSaving = true;
    this.saveSuccess = false;
    this.saveError = null;

    this.elevesService
      .update(this.eleve._id, this.eleve)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (updatedEleve) => {
          this.eleve = this.initializeMissingData(updatedEleve);
          this.originalEleve = JSON.parse(JSON.stringify(this.eleve));
          this.updateCompletion();
          this.isEditing = false;
          this.isSaving = false;
          this.saveSuccess = true;
          setTimeout(() => (this.saveSuccess = false), 3000);
        },
        error: (err) => {
          this.isSaving = false;
          this.saveError = 'Une erreur est survenue lors de la sauvegarde. Veuillez réessayer.';
          console.error(err);
        },
      });
  }
}
