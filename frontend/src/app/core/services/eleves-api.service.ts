import { sharedRead } from '../interceptors/shared-read.interceptor';
import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { environment } from '../../../environments/environment';

export type Genre = 'Garçon' | 'Fille';

export interface Vulnerabilite {
  situationHandicap: boolean;
  typeHandicap: string | null;
  amenagementRequis: boolean;
  orphelin: 'non' | 'partiel' | 'total';
  deplaceInterne: boolean;
  enfantRefugie: boolean;
  risqueDecrochage: 'aucun' | 'surveille' | 'eleve';
  priseEnChargeSociale: boolean;
  observations: string | null;
  miseAJour: string | null;
}

export interface Eleve {
  _id: string;
  ecoleId: string;
  prenom: string;
  nom: string;
  dateNaissance: string;
  genre: Genre;
  sectionId?: string;
  photoUrl?: string | null;
  actif: boolean;
  inscritCantine: boolean;
  nationalite: string;
  vulnerabilite?: Vulnerabilite | null;
  /**
   * Booléen dérivé, toujours présent (y compris sur la fiche allégée du
   * personnel de terrain) : true si l'enfant nécessite un aménagement
   * pédagogique. Ne pas déduire depuis `vulnerabilite`, absent pour ce rôle.
   */
  amenagementRequis?: boolean;
}

/** Responsable légal, tel que la fiche le porte. */
export interface ResponsableLegal {
  emailConnexion?: string | null;
  versionCompte?: string;
  _id?: string;
  type: 'pere' | 'mere' | 'tuteur';
  prenom: string;
  nom: string;
  telephone: string | null;
  email: string | null;
  adresse: string | null;
  situationFamiliale: string | null;
  autoriteParentale: boolean;
  /** Compte famille rattaché — jamais saisi, jamais renvoyé en écriture. */
  userId?: string | null;
}

export interface ContactUrgence {
  _id?: string;
  nomComplet: string;
  telephone: string | null;
  email: string | null;
  lien: string | null;
}

/** Autorisations diverses — `null` = question jamais posée. */
export interface AutorisationsFiche {
  initiationIslamique: boolean | null;
  activitesSorties: boolean | null;
  retraitParPersonnesAutorisees: boolean | null;
  reglementInterieurAccepte: boolean | null;
  dateSignature?: string | null;
}

/**
 * Fiche élève complète, telle que la direction la tient.
 *
 * Distincte de `Eleve`, qui n'en expose que la partie affichée dans les
 * listes : ici figure tout ce que la page d'instruction doit pouvoir
 * relire et corriger.
 */
export interface FicheEleve extends Eleve {
  lieuNaissance: string | null;
  paysNaissance: string | null;
  nombreFreresSoeurs: number | null;
  attentesObjectifs: string | null;
  responsablesLegaux: ResponsableLegal[];
  contactsUrgence: ContactUrgence[];
  personnesAutorisees: PersonneAutorisee[];
  creche: Record<string, string | null> | null;
  autorisations: AutorisationsFiche | null;
  parentIds?: string[];
}

/**
 * Ce que la direction envoie pour corriger la fiche.
 *
 * Toutes les clés sont facultatives : le serveur n'écrit que ce qu'il reçoit,
 * de sorte qu'un enregistrement partiel n'efface jamais le reste.
 */
export interface FichePatch {
  prenom?: string;
  nom?: string;
  genre?: Genre;
  lieuNaissance?: string | null;
  paysNaissance?: string | null;
  nationalite?: string | null;
  nombreFreresSoeurs?: number | null;
  attentesObjectifs?: string | null;
  inscritCantine?: boolean;
  responsablesLegaux?: Array<Omit<ResponsableLegal, 'userId' | 'emailConnexion'>>;
  contactsUrgence?: ContactUrgence[];
  personnesAutorisees?: Array<{
    _id?: string;
    prenom: string;
    nom: string;
    lienAvecEnfant: string;
    telephone: string | null;
  }>;
  creche?: Record<string, string | null>;
  autorisations?: Omit<AutorisationsFiche, 'dateSignature'>;
}

export interface PersonneAutorisee {
  _id: string;
  prenom: string;
  nom: string;
  telephone: string | null;
  lienAvecEnfant: string;
  photoMinioPath: string | null;
  photoUrl: string | null;
}

export interface AddPersonneDto {
  prenom: string;
  nom: string;
  telephone?: string;
  lienAvecEnfant: string;
}

export interface CreateElevePayload {
  ecoleId: string;
  prenom: string;
  nom: string;
  dateNaissance: string;
  genre: Genre;
  sectionId?: string;
  nationalite?: string;
}

@Injectable({ providedIn: 'root' })
export class ElevesApiService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/eleves`;

  getEleves(ecoleId: string) {
    const params = new HttpParams().set('ecoleId', ecoleId);
    return this.http.get<Eleve[]>(this.base, { params, context: sharedRead() });
  }

  getEleve(id: string) {
    return this.http.get<Eleve & { responsablesLegaux?: ResponsableLegal[] }>(`${this.base}/${id}`);
  }

  createEleve(payload: CreateElevePayload) {
    return this.http.post<Eleve>(this.base, payload);
  }

  updateEleve(id: string, payload: Partial<CreateElevePayload>) {
    return this.http.put<Eleve>(`${this.base}/${id}`, payload);
  }

  /** Fiche complète : entourage, crèche, autorisations — pas seulement l'identité. */
  getFiche(id: string) {
    return this.http.get<FicheEleve>(`${this.base}/${id}`);
  }

  /**
   * Tenue de la fiche par la direction. Seules les clés transmises sont
   * écrites : corriger un téléphone n'efface pas les habitudes de crèche.
   */
  mettreAJourFiche(id: string, patch: FichePatch) {
    return this.http.patch<FicheEleve>(`${this.base}/${id}/fiche`, patch);
  }

  setCantine(id: string, inscrit: boolean) {
    return this.http.patch<Eleve>(`${this.base}/${id}/cantine`, { inscrit });
  }

  uploadPhoto(id: string, photo: File) {
    const formData = new FormData();
    formData.append('photo', photo);
    return this.http.post<Eleve>(`${this.base}/${id}/photo`, formData);
  }

  updateVulnerabilite(id: string, patch: Partial<Vulnerabilite>) {
    return this.http.patch<{ vulnerabilite: Vulnerabilite }>(
      `${this.base}/${id}/vulnerabilite`,
      patch,
    );
  }

  archiveEleve(id: string) {
    return this.http.delete(`${this.base}/${id}`);
  }

  exportDossierPdf(id: string) {
    return this.http.get(`${this.base}/${id}/export`, { responseType: 'blob' });
  }

  exportAcquisPdf(id: string, periode?: string, appreciation?: string, periodeLabel?: string) {
    let params = new HttpParams();
    if (periode) params = params.set('periode', periode);
    if (appreciation) params = params.set('appreciation', appreciation);
    if (periodeLabel) params = params.set('periodeLabel', periodeLabel);
    return this.http.get(`${this.base}/${id}/export-acquis`, { responseType: 'blob', params });
  }

  // ── Personnes autorisées retrait ───────────────────────────────────────────

  getPersonnesAutorisees(eleveId: string) {
    return this.http.get<PersonneAutorisee[]>(`${this.base}/${eleveId}/personnes-autorisees`);
  }

  addPersonneAutorisee(eleveId: string, dto: AddPersonneDto, photo?: File) {
    const formData = new FormData();
    formData.append('prenom', dto.prenom);
    formData.append('nom', dto.nom);
    formData.append('lienAvecEnfant', dto.lienAvecEnfant);
    if (dto.telephone) formData.append('telephone', dto.telephone);
    if (photo) formData.append('photo', photo);
    return this.http.post<PersonneAutorisee[]>(
      `${this.base}/${eleveId}/personnes-autorisees`,
      formData,
    );
  }

  uploadPhotoPersonne(eleveId: string, personneId: string, photo: File) {
    const formData = new FormData();
    formData.append('photo', photo);
    return this.http.post<PersonneAutorisee>(
      `${this.base}/${eleveId}/personnes-autorisees/${personneId}/photo`,
      formData,
    );
  }

  removePersonneAutorisee(eleveId: string, personneId: string) {
    return this.http.delete(`${this.base}/${eleveId}/personnes-autorisees/${personneId}`);
  }
}
