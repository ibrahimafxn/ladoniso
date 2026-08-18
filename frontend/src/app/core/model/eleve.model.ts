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
  consentementImage?: {
    accord: boolean;
  };
}
