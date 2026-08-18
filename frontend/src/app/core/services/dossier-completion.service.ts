import { Injectable } from '@angular/core';
import { Eleve } from '../model/eleve.model';

@Injectable({
  providedIn: 'root'
})
export class DossierCompletionService {

  constructor() { }

  calculateCompletion(eleve: Eleve | null): { inscription: number, conformite: number } {
    if (!eleve) {
      return { inscription: 0, conformite: 0 };
    }

    // Calcul du pourcentage du dossier d'inscription
    const inscriptionFields = [
      eleve.nom,
      eleve.prenom,
      eleve.dateNaissance,
      eleve.genre,
      eleve.responsablesLegaux && eleve.responsablesLegaux.length > 0,
    ];
    const inscriptionFilled = inscriptionFields.filter(Boolean).length;
    const inscriptionPercentage = Math.round((inscriptionFilled / inscriptionFields.length) * 100);

    // Calcul du pourcentage du dossier de conformité
    const conformiteFields = [
      eleve.sante?.medecinTraitant,
      eleve.sante?.allergies?.length,
      eleve.consentementImage?.accord,
    ];
    const conformiteFilled = conformiteFields.filter(f => f !== undefined && f !== null && f !== false).length;
    const conformitePercentage = Math.round((conformiteFilled / conformiteFields.length) * 100);

    return {
      inscription: inscriptionPercentage,
      conformite: conformitePercentage,
    };
  }
}
