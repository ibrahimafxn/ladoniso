import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { environment } from '../../../environments/environment';

/** Détail de la période de fermeture couvrant le jour (ADR-013). */
export interface FermetureJour {
  libelle: string;
  dateDebut: string;
  dateFin: string;
}

export interface PresenceJour {
  couvertureAppel?: number | null;
  date: string;
  present: number;
  absent: number;
  justifie: number;
  cantine: number;
  total: number;
  tauxPresence: number;
  /** Jour de congé/vacances déclaré au calendrier scolaire (ADR-013). */
  jourFerme: boolean;
  /** Renseigné uniquement sur `presencesAujourdhui` quand `jourFerme` est vrai. */
  fermeture?: FermetureJour | null;
}

export interface SectionStat {
  sectionId: string;
  nom: string;
  niveau: string;
  capacite: number;
  nbEleves: number;
  tauxRemplissage: number;
}

export interface EvenementResume {
  _id: string;
  titre: string;
  type: string;
  dateDebut: string;
  dateFin: string;
  destinataires: string;
}

export interface EleveResume {
  _id: string;
  prenom: string;
  nom: string;
  genre: string;
  createdAt: string;
  sectionId?: string;
}

export interface VueEnsemble {
  compteurs: { elevesActifs: number; messagesNonLus: number };
  presencesAujourdhui: PresenceJour;
  acquis: { periode: string; total: number; parNiveau: Record<string, number>; tauxAcquis: number };
  presences7jours: PresenceJour[];
  elevesParSection: SectionStat[];
  elevesArchives: number;
  prochainsEvenements: EvenementResume[];
  inscriptionsRecentes: EleveResume[];
  pointageJour: { nbPointes: number; nbPresents: number; nbPartis: number };
  alertesSecurite: { avecAllergie: number; avecTraitement: number; sansSortieAutorisee: number };
  /** Élèves actifs sans classe — typiquement en attente après une clôture d'année. */
  elevesSansClasse: number;
  dossiers?: {
    anneeScol: string;
    ouverts: number;
    aTraiter: number;
    enAttentePlace: number;
  };
  /** Ancien compteur des deux types de demande à traiter. */
  reinscriptionsEnAttente: number;
}

@Injectable({ providedIn: 'root' })
export class DashboardApiService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/dashboard`;

  getVueEnsemble(ecoleId: string, periode?: string) {
    let params = new HttpParams().set('ecoleId', ecoleId);
    if (periode) params = params.set('periode', periode);
    return this.http.get<VueEnsemble>(`${this.base}/vue-ensemble`, { params });
  }
}
