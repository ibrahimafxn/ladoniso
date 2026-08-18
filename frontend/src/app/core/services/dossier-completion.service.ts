import { Injectable } from '@angular/core';
import { Eleve } from '../model/eleve.model';

@Injectable({
  providedIn: 'root',
})
export class DossierCompletionService {
  constructor() {}

  private isFilled(value: any): boolean {
    if (value === null || value === undefined) return false;
    if (typeof value === 'string') return value.trim() !== '';
    if (typeof value === 'boolean') return value === true; // Un consentement doit être "true" pour compter.
    if (Array.isArray(value)) return value.length > 0;
    return true;
  }

  calculateCompletion(eleve: Eleve | null): { inscription: number; conformite: number } {
    if (!eleve) {
      return { inscription: 0, conformite: 0 };
    }

    // --- Dossier d'inscription ---
    const inscriptionChecks = [
      this.isFilled(eleve.nom),
      this.isFilled(eleve.prenom),
      this.isFilled(eleve.dateNaissance),
      this.isFilled(eleve.genre),
      // Au moins un responsable légal doit être présent
      eleve.responsablesLegaux && eleve.responsablesLegaux.length > 0,
    ];
    const filledInscription = inscriptionChecks.filter((v) => v).length;
    const inscriptionPercentage = Math.round((filledInscription / inscriptionChecks.length) * 100);

    // --- Dossier de conformité ---
    const conformiteChecks = [
      this.isFilled(eleve.sante?.medecinTraitant),
      // La section "allergies" est considérée comme remplie même si le tableau est vide (signifie "aucune allergie")
      eleve.sante?.hasOwnProperty('allergies'),
      this.isFilled(eleve.consentementImage?.accord),
      // L'entretien de présentation doit avoir une réponse (Oui ou Non)
      eleve.entretienPresentation === 'OUI' || eleve.entretienPresentation === 'NON',
    ];
    const filledConformite = conformiteChecks.filter((v) => v).length;
    const conformitePercentage = Math.round((filledConformite / conformiteChecks.length) * 100);

    return {
      inscription: inscriptionPercentage,
      conformite: conformitePercentage,
    };
  }
}
