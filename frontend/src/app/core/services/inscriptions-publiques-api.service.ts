import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpContext } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { SKIP_GLOBAL_LOADING } from '../interceptors/loading.interceptor';
import { TypeResponsable } from './famille-api.service';

export type InscriptionNiveau =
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

/** Snapshot d'un responsable dans le dossier d'un enfant. */
export interface InscriptionIdentite {
  prenom: string;
  nom: string;
  telephone?: string;
  email?: string;
  adresse?: string;
  situationFamiliale?: string;
  autoriteParentale?: boolean;
}

export interface InscriptionContactUrgence {
  nomComplet: string;
  lien?: string;
  telephone?: string;
  email?: string;
}

export type TypeDemande = 'INSCRIPTION' | 'REINSCRIPTION';

export interface CampagnePublique {
  slug: string;
  pays?: string | null;
  anneeScol: string;
  typesDemandeOuverts: TypeDemande[];
  niveauxOuverts: string[];
  dateFermeture: string | null;
}

export interface DepotDossierReponse {
  id: string;
  numeroDossier: string;
  anneeScol: string;
  typeDemande: TypeDemande;
  statut: string;
  message: string;
}

export interface DepotFratrieReponse {
  groupeFratrieId: string;
  dossiers: DepotDossierReponse[];
}

export interface DepotFratriePayload {
  idempotencyKey: string;
  dossiers: CreateInscriptionPayload[];
}

export interface PieceSuivi {
  id: string;
  code: string;
  libelle: string;
  obligatoire: boolean;
  statut: 'ATTENDUE' | 'DEPOSEE' | 'VALIDEE' | 'REPORTEE';
  motifRefus: string | null;
  deposes: number;
  attendus: number;
}

export interface SuiviDossierReponse {
  numeroDossier: string;
  statut: string;
  motifDecision: string | null;
  pieces?: PieceSuivi[];
}

/**
 * Une seule fiche couvre tous les niveaux. Le compte famille peut fournir la
 * valeur par défaut du responsable ; le serveur complète encore les champs
 * absents afin que le comportement ne dépende pas de la version du frontend.
 */
export interface CreateInscriptionPayload {
  niveauDemande: InscriptionNiveau;
  idempotencyKey?: string;
  formuleHoraire:
    | 'journee_complete_cantine'
    | 'demi_journee_sans_cantine'
    | 'journee_complete_sans_cantine_bebe';
  enfant: {
    prenom: string;
    nom: string;
    dateNaissance: string;
    genre: 'Fille' | 'Garçon';
    villeNaissance: string;
    paysNaissance: string;
    nationalite: string;
  };
  parents: {
    pere: InscriptionIdentite;
    mere: InscriptionIdentite;
    tuteur?: InscriptionIdentite;
  };
  /** Relation du compte pour cet enfant ; modifiable sans changer le profil. */
  qualiteDeclarant?: TypeResponsable;
  pereNonRenseigne?: boolean;
  mereNonRenseignee?: boolean;
  contactsUrgence: InscriptionContactUrgence[];
  creche?: {
    nombreBiberons?: string;
    quantiteEauMl?: string;
    regimesParticuliers?: string;
    couches?: 'journee' | 'sieste' | 'non';
    toilettes?: 'seul' | 'accompagne' | 'sollicite';
  };
}

export interface EnfantReinscription {
  _id: string;
  prenom: string;
  nom: string;
  dateNaissance: string;
  genre: 'Fille' | 'Garçon';
  nationalite: string;
}

@Injectable({ providedIn: 'root' })
export class InscriptionsPubliquesApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/dossiers-public`;

  campagne(slug: string) {
    return this.http.get<CampagnePublique>(`${this.base}/${encodeURIComponent(slug)}/campagne`);
  }

  submit(slug: string, payload: CreateInscriptionPayload) {
    return this.http.post<DepotDossierReponse>(`${this.base}/${encodeURIComponent(slug)}`, payload);
  }

  enfantsReinscription(slug: string) {
    return this.http.get<{ anneeScol: string; enfants: EnfantReinscription[] }>(
      `${environment.apiUrl}/portail-famille/reinscription/${encodeURIComponent(slug)}/enfants`,
    );
  }

  submitReinscription(slug: string, eleveId: string, payload: CreateInscriptionPayload) {
    return this.http.post<DepotDossierReponse>(
      `${environment.apiUrl}/portail-famille/reinscription/${encodeURIComponent(slug)}/${encodeURIComponent(eleveId)}`,
      payload,
    );
  }

  submitConnecte(slug: string, payload: CreateInscriptionPayload) {
    return this.http.post<DepotDossierReponse>(
      `${environment.apiUrl}/portail-famille/dossiers/${encodeURIComponent(slug)}`,
      payload,
    );
  }

  submitFratrieConnecte(slug: string, payload: DepotFratriePayload) {
    return this.http.post<DepotFratrieReponse>(
      `${environment.apiUrl}/portail-famille/dossiers/${encodeURIComponent(slug)}/fratrie`,
      payload,
    );
  }

  suivi(slug: string, numeroDossier: string, dateNaissance: string) {
    return this.http.get<SuiviDossierReponse>(`${this.base}/${encodeURIComponent(slug)}/suivi`, {
      params: { numeroDossier, dateNaissance },
      context: new HttpContext().set(SKIP_GLOBAL_LOADING, true),
    });
  }

  deposerPiece(
    slug: string,
    pieceId: string,
    identifiants: { numeroDossier: string; dateNaissance: string },
    fichier: File,
  ) {
    const corps = new FormData();
    corps.append('fichier', fichier);
    corps.append('numeroDossier', identifiants.numeroDossier);
    corps.append('dateNaissance', identifiants.dateNaissance);
    return this.http.post<{ message: string; piece: { statut: string } }>(
      `${this.base}/${encodeURIComponent(slug)}/pieces/${encodeURIComponent(pieceId)}`,
      corps,
      { context: new HttpContext().set(SKIP_GLOBAL_LOADING, true) },
    );
  }
}
