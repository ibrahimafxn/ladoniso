import { Component, DestroyRef, inject, signal, OnInit } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription, Observable, finalize, timeout } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../core/auth/auth.service';
import { SectionsApiService, Section } from '../../core/services/sections-api.service';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import { injectParentChildSelection } from '../../core/services/parent-child-selection.service';
import { ModuleBannerComponent } from '../../shared/module-banner/module-banner.component';
import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { onSchoolUpdate } from '../../shared/utils/school-updates';
import { downloadBlob } from '../../shared/utils/download-blob';

interface Copie {
  _id: string;
  eleveId: string;
  remise: string;
  reponse: string;
  correction: string;
}
interface Lecon {
  id: string;
  titre: string;
  matiere: string;
  date: string;
  objectif: string;
  contenu: string;
  devoir: string;
  echeance: string;
  support: boolean;
  copies: Copie[];
}
interface Page {
  primaire: boolean;
  notes: boolean;
  suivant: string | null;
  cours: Lecon[];
}
function nouvelleLecon() {
  return {
    titre: '',
    matiere: '',
    date: new Date().toISOString().slice(0, 10),
    objectif: '',
    contenu: '',
    devoir: '',
    echeance: '',
  };
}

@Component({
  standalone: true,
  selector: 'app-cahier',
  imports: [FormsModule, DatePipe, RouterLink, ModuleBarComponent, ModuleBannerComponent],
  templateUrl: './cahier.component.html',
  styleUrl: './cahier.component.scss',
})
export class CahierComponent implements OnInit {
  private auth = inject(AuthService);
  private selection = injectParentChildSelection();
  private http = inject(HttpClient);
  private sectionsApi = inject(SectionsApiService);
  private elevesApi = inject(ElevesApiService);
  private destroy = inject(DestroyRef);
  private base = environment.apiUrl + '/cahier';
  private lecture?: Subscription;
  readonly parent = this.auth.hasRole('PARENT');
  readonly direction = this.auth.hasRole('DIRECTEUR') || this.auth.hasRole('ADMIN');
  readonly classes = signal<Section[]>([]);
  readonly eleves = signal<Eleve[]>([]);
  readonly classe = signal('');
  readonly enfant = signal('');
  readonly page = signal<Page | null>(null);
  readonly attente = signal(false);
  readonly ecriture = signal(false);
  readonly erreur = signal('');
  readonly succes = signal('');
  readonly compose = signal(false);
  readonly historique = signal<string[]>([]);
  brouillon = nouvelleLecon();
  textes: Record<string, string> = {};
  fichier?: File;
  private params(): Record<string, string> {
    return this.parent ? { eleveId: this.enfant() } : {};
  }
  ngOnInit() {
    onSchoolUpdate(this.destroy, () => {
      if (
        this.classe() &&
        !this.attente() &&
        !this.ecriture() &&
        !this.compose() &&
        !Object.values(this.textes).some((t) => t.trim())
      )
        this.lire(true);
    });
    this.initialiser();
  }
  initialiser() {
    if (this.attente()) return;
    this.erreur.set('');
    const id = this.auth.currentUser()?.ecoleId ?? '';
    this.attente.set(true);
    const fin = () => this.attente.set(false);
    const echec = () => {
      fin();
      this.erreur.set('Impossible de charger la classe. Réessayez.');
    };
    this.elevesApi
      .getEleves(id)
      .pipe(timeout(15000), takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (list) => {
          const actifs = list.filter((e) => e.actif && e.sectionId);
          this.eleves.set(actifs);
          if (this.parent) {
            fin();
            this.choisir(this.selection.initial(actifs));
          } else
            this.sectionsApi
              .getByEcole(id)
              .pipe(timeout(15000), takeUntilDestroyed(this.destroy))
              .subscribe({
                next: (rows) => {
                  const classes = rows.filter(
                    (c) =>
                      c.active &&
                      (this.direction || c.enseignantId === this.auth.currentUser()?.userId),
                  );
                  this.classes.set(classes);
                  fin();
                  this.choisir(classes[0]?._id ?? '');
                },
                error: echec,
              });
        },
        error: echec,
      });
  }
  choisir(id: string) {
    if (this.ecriture()) return;
    this.lecture?.unsubscribe();
    this.page.set(null);
    this.succes.set('');
    this.erreur.set('');
    this.historique.set([]);
    this.compose.set(false);
    this.textes = {};
    this.brouillon = nouvelleLecon();
    this.fichier = undefined;
    if (this.parent) {
      const enfant = this.eleves().find((e) => e._id === id);
      this.enfant.set(enfant?._id ?? '');
      this.classe.set(enfant?.sectionId ?? '');
      if (enfant) this.selection.remember(id);
    } else this.classe.set(id);
    if (this.classe()) this.lire();
  }
  lire(discret = false) {
    if (!this.classe() || this.ecriture()) return;
    this.lecture?.unsubscribe();
    this.attente.set(!discret);
    const params = this.params(),
      avant = this.historique().at(-1);
    if (avant) params['avant'] = avant;
    this.lecture = this.http
      .get<Page>(this.base + '/classe/' + this.classe(), { params })
      .pipe(
        timeout(15000),
        takeUntilDestroyed(this.destroy),
        finalize(() => this.attente.set(false)),
      )
      .subscribe({
        next: (data) => {
          this.page.set(data);
          this.erreur.set('');
        },
        error: (err: HttpErrorResponse) => {
          if ([401, 403, 404].includes(err.status)) this.page.set(null);
          this.erreur.set('Lecture impossible. Actualisez le cahier.');
        },
      });
  }
  tourner(avant?: string) {
    this.historique.update((h) => (avant ? [...h, avant] : h.slice(0, -1)));
    this.page.set(null);
    this.lire();
  }
  nom(id: string) {
    const e = this.eleves().find((e) => e._id === id);
    return e ? e.prenom + ' ' + e.nom : 'Élève de la classe';
  }
  private envoyer(req: Observable<unknown>, message: string, fin: () => void) {
    if (this.ecriture()) return;
    this.lecture?.unsubscribe();
    this.ecriture.set(true);
    this.erreur.set('');
    this.succes.set('');
    req
      .pipe(
        timeout(45000),
        takeUntilDestroyed(this.destroy),
        finalize(() => this.ecriture.set(false)),
      )
      .subscribe({
        next: () => {
          this.ecriture.set(false);
          fin();
          this.succes.set(message);
          this.lire();
        },
        error: (err: HttpErrorResponse) =>
          this.erreur.set(
            err.status === 403
              ? 'Action refusée. Vérifiez vos droits et la clôture du trimestre.'
              : err.status === 409
                ? 'Échéance passée ou copie déjà modifiée. Actualisez le cahier.'
                : err.status === 400
                  ? 'Vérifiez les champs et le document PDF.'
                  : 'Enregistrement à vérifier. Actualisez avant de réessayer.',
          ),
      });
  }
  publier() {
    const data = new FormData();
    for (const [k, v] of Object.entries(this.brouillon)) data.set(k, v);
    data.set('sectionId', this.classe());
    if (this.fichier) data.set('support', this.fichier);
    this.envoyer(this.http.post(this.base + '/cours', data), 'Cours publié.', () => {
      this.compose.set(false);
      this.brouillon = nouvelleLecon();
      this.fichier = undefined;
      this.historique.set([]);
    });
  }
  enregistrer(c: Lecon, copie?: Copie) {
    const cle = copie ? copie._id : c.id;
    const texte = this.textes[cle]?.trim();
    if (!texte) return;
    const path = copie ? 'correction/' + copie._id : 'remise/' + this.enfant();
    this.envoyer(
      this.http.put(this.base + '/cours/' + c.id + '/' + path, { texte }),
      copie ? 'Correction enregistrée.' : 'Devoir remis.',
      () => {
        delete this.textes[cle];
      },
    );
  }
  format(notes: boolean) {
    if (
      !window.confirm('Changer le format du bulletin pour cette classe et cette année scolaire ?')
    )
      return;
    this.envoyer(
      this.http.put(this.base + '/classe/' + this.classe() + '/format', { notes }),
      'Format de bulletin enregistré.',
      () => {},
    );
  }
  support(c: Lecon) {
    this.http
      .get(this.base + '/cours/' + c.id + '/support', {
        params: this.params(),
        responseType: 'blob',
      })
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (blob) => downloadBlob(blob, 'cours.pdf'),
        error: () => this.erreur.set('Document indisponible.'),
      });
  }
}
