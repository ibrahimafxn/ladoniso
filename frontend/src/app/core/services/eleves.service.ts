import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { Eleve } from '../model/eleve.model';

@Injectable({
  providedIn: 'root'
})
export class ElevesService {

  private apiUrl = '/api/eleves'; // Assurez-vous que l'URL est correcte

  constructor(private http: HttpClient) { }

  getById(id: string): Observable<Eleve> {
    return this.http.get<Eleve>(`${this.apiUrl}/${id}`);
  }

  update(id: string, eleve: Partial<Eleve>): Observable<Eleve> {
    return this.http.put<Eleve>(`${this.apiUrl}/${id}`, eleve);
  }
}
