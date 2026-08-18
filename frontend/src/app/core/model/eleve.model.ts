export interface Eleve {
  _id: string;
  nom: string;
  prenom: string;
  dateNaissance: string;
  genre: 'Garçon' | 'Fille';
  responsablesLegaux: any[];

  sante?: {
    medecinTraitant?: string;
    allergies?: string[];
    nombreBiberons?: number;
  };

  creche?: {
    dortSurLeVentre?: boolean;
    aUneTetine?: boolean;
    aUnDoudou?: boolean;
  };

  financier?: {
    modeDePaiement?: 'PRELEVEMENT' | 'VIREMENT' | 'CHEQUE' | 'ESPECES';
  };

  consentementImage?: {
    accord: boolean;
  };

  entretienPresentation?: 'OUI' | 'NON' | null;
}
