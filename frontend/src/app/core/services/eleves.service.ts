import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { Eleve } from '../model/eleve.model';
import { environment } from '../../../environments/environment';

@Injectable({
  providedIn: 'root',
})
export class ElevesService {
  // L'API est versionnée : `/api/eleves` n'existe pas, toutes les requêtes
  // partaient en 404. L'URL se déduit de l'environnement, comme partout
  // ailleurs — la coder en dur la ferait diverger de la préproduction.
  private apiUrl = `${environment.apiUrl}/eleves`;

  constructor(private http: HttpClient) {}

  getById(id: string): Observable<Eleve> {
    return this.http.get<Eleve>(`${this.apiUrl}/${id}`);
  }

  update(id: string, eleve: Partial<Eleve>): Observable<Eleve> {
    return this.http.put<Eleve>(`${this.apiUrl}/${id}`, eleve);
  }
}
