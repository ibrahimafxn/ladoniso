import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';

export type ReinscriptionParcours = 'creche' | 'maternelle-elementaire';
export type ReinscriptionNiveau =
  | 'NIDO'
  | 'NIDO_PLUS'
  | 'TPS'
  | 'PS'
  | 'MS'
  | 'GS'
  | 'CP'
  | 'CE1'
  | 'CE2'
  | 'CM1'
  | 'CM2';

export interface ReinscriptionPersonne {
  nomComplet: string;
  telephone?: string;
  email?: string;
  lien?: string;
}

export interface CreateReinscriptionPayload {
  parcours: ReinscriptionParcours;
  redoublant?: boolean;
  niveauDemande: ReinscriptionNiveau;
  formuleHoraire:
    | 'journee_complete_cantine'
    | 'demi_journee_sans_cantine'
    | 'journee_complete_sans_cantine_bebe';
  enfant: {
    nomComplet: string;
    dateNaissance: string;
    genre: 'Fille' | 'Garçon';
    lieuNaissance: string;
    nationalite: string;
    ageEntree?: string;
    nombreFreresSoeurs?: number;
  };
  parents: {
    pere: ReinscriptionPersonne;
    mere: ReinscriptionPersonne;
  };
  urgences: ReinscriptionPersonne[];
  personnesAutorisees: ReinscriptionPersonne[];
  attentesObjectifs?: string;
  medical: {
    poids?: string;
    taille?: string;
    numeroAssuranceMaladie?: string;
    medecinTraitant?: ReinscriptionPersonne;
    adresseMedecin?: string;
    allergies?: string;
    asthme?: boolean;
    eczema?: boolean;
    autresProblemes?: string;
    antecedentsMedicaux?: string;
    traitementsEnCours?: string;
    vaccinationsAJour: boolean;
    autorisationUrgenceDoliprane: boolean;
  };
  autorisations: {
    initiationIslamique: boolean;
    activitesSorties: boolean;
    droitImage: boolean;
    retraitParPersonnesAutorisees: boolean;
    reglementInterieurAccepte: boolean;
  };
  financier: {
    responsableNom: string;
    modePaiement: 'mensuel' | 'trimestriel' | 'annuel';
    engagementAccepte: boolean;
  };
  creche?: {
    nombreBiberons?: string;
    quantiteEauMl?: string;
    temperatureBiberon?: string;
    textureRepas?: 'mixe' | 'morceaux' | 'non_concerne';
    mangeDeTout?: boolean;
    alimentsNonIntroduits?: string;
    regimesParticuliers?: string;
    couches?: 'journee' | 'sieste' | 'non';
    cremeFesses?: string;
    toilettes?: 'seul' | 'accompagne' | 'sollicite';
  };
}

@Injectable({ providedIn: 'root' })
export class ReinscriptionsApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/reinscriptions-public`;

  submit(slug: string, payload: CreateReinscriptionPayload) {
    return this.http.post<{ id: string; anneeScol: string; statut: string; message: string }>(
      `${this.base}/${encodeURIComponent(slug)}`,
      payload,
    );
  }
}
