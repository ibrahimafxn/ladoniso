import type { EtatRepas } from './cantine-repas-api.service';
import { sharedRead } from '../interceptors/shared-read.interceptor';
import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { Eleve } from './eleves-api.service';
import { Acquis } from './acquis-api.service';
import { PresenceRecord } from './presences-api.service';
import { ResponsableLegal } from './famille-api.service';
import { Evenement } from './agenda-api.service';
import { Message } from './messages-api.service';
import { GaleriePhoto } from './galerie-api.service';

export interface BilanSemaineData {
  eleve: { prenom: string; nom: string };
  semaine: { debut: string; fin: string };
  presences: { present: number; absent: number; total: number };
  acquisNouveaux: Array<{ competence: string; domaine: string | null }>;
  photosCount: number;
  nextEvent: { titre: string; dateDebut: string; type: string } | null;
}

export type TodayPresenceStatus = 'present' | 'absent' | 'justifie' | 'cantine' | 'unknown';

export interface ParentAlert {
  type: string;
  priority: 'normal' | 'important' | 'urgent';
  message: string;
}

export interface CantineHistoryItem {
  date: string;
  repas: EtatRepas | 'rien' | 'peu' | 'bien' | 'tout' | null;
  menuCantine: string[] | string | null;
  platPrincipal: string | null;
  accompagnement: string | null;
  dessert: string | null;
  boisson: string | null;
  commentaire: string | null;
}

export interface ParentSummary {
  indisponibles?: string[];
  eleve: Eleve;
  child: Eleve;
  responsables: ResponsableLegal[];
  acquis: Acquis[];
  presences: PresenceRecord[];
  presenceStats: {
    present: number;
    absent: number;
    justifie: number;
    cantine: number;
    total: number;
    tauxPresent: number;
  };
  acquisSummary: {
    total: number;
    acquis: number;
    enCours: number;
    nonEvalue: number;
  };
  todayPresence: {
    status: TodayPresenceStatus;
    records: PresenceRecord[];
    updatedAt: string | null;
  };
  latestPhotos: GaleriePhoto[];
  latestMessages: Message[];
  nextEvent: Evenement | null;
  upcomingEvents?: Evenement[];
  todayActivities: Evenement[];
  cantineHistory: CantineHistoryItem[];
  alerts: ParentAlert[];
  unreadMessages: number;
  notificationCount: number;
  generatedAt: string;
}

export type AssistantIaObjectif =
  'aide_parent' | 'analyse_bulletin' | 'plan_etude' | 'resume_enseignant' | 'priorites_direction';

export interface AssistantIaResponseBody {
  resume: string;
  forces: string[];
  pointsAttention: string[];
  conseilsParent: Array<{
    titre: string;
    action: string;
    dureeMinutes: number;
    frequence: string;
    materiel: string[];
  }>;
  planEtude7Jours: Array<{
    jour: string;
    activite: string;
    dureeMinutes: number;
  }>;
  alertes: Array<{
    niveau: string;
    message: string;
    actionRecommandee: string;
  }>;
  prochainsPas?: Array<{
    acteur: 'enseignant' | 'direction' | 'parent' | string;
    action: string;
    echeance: string;
    critereReussite: string;
  }>;
  preuvesUtilisees?: string[];
  messageParentPret?: string;
  limites: string[];
}

export interface AssistantIaResponse {
  eleveId: string;
  objectif: AssistantIaObjectif;
  generatedAt: string;
  provider: string;
  externalCall: boolean;
  configured: boolean;
  dataPolicy: {
    minimisation: boolean;
    profilBackendControle: boolean;
    appelExterneAutorise: boolean;
    donneesDirectesIa: boolean;
  };
  reponse: AssistantIaResponseBody;
}

@Injectable({ providedIn: 'root' })
export class ParentApiService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/parent`;
  private aideMaisonBase = `${environment.apiUrl}/aide-maison`;

  getBilanSemaine(eleveId: string, dateDebut: string, dateFin: string) {
    const params = new HttpParams().set('dateDebut', dateDebut).set('dateFin', dateFin);
    return this.http.get<BilanSemaineData>(`${this.base}/bilan-semaine/${eleveId}`, { params });
  }

  getSummary(eleveId: string, annee: number, mois: number, background = false) {
    const params = new HttpParams().set('annee', annee).set('mois', mois);
    return this.http.get<ParentSummary>(`${this.base}/summary/${eleveId}`, {
      params,
      context: sharedRead(background),
    });
  }

  assistantIa(eleveId: string, payload: { objectif: AssistantIaObjectif; question?: string }) {
    return this.http.post<AssistantIaResponse>(
      `${this.aideMaisonBase}/assistant-ia/${eleveId}`,
      payload,
    );
  }
}
