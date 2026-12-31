import { Component, computed, inject, signal, HostListener, OnInit } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ConfirmService } from '../../core/services/confirm.service';
import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

type Eleve = { _id: string; prenom: string };
type Groupe = { nom: string; type: 'fixe' | 'besoin'; membres: string[] };
type Etat = { eleves: Eleve[]; groupes: Groupe[]; revision: number; anneeScol: string };
type Classe = { _id: string; nom: string; effectif?: number; demo?: boolean };
const normaliser = (s: string) => s.trim().replace(/\s+/g, ' ').normalize('NFC').toLowerCase();

@Component({
  selector: 'app-groupes',
  standalone: true,
  imports: [FormsModule, ModuleBarComponent, ActionButtonDirective],
  templateUrl: './groupes.component.html',
  styleUrl: './groupes.component.scss',
})
export class GroupesComponent implements OnInit {
  private http = inject(HttpClient);
  private confirm = inject(ConfirmService);
  private base = environment.apiUrl + '/groupes';
  readonly types = [
    {
      code: 'fixe',
      titre: 'Groupes fixes',
      aide: 'Un seul groupe par élève.',
      exemple: 'Ex. Groupe bleu',
    },
    {
      code: 'besoin',
      titre: 'Groupes de besoins',
      aide: 'Plusieurs ateliers possibles par élève.',
      exemple: 'Ex. Atelier lecture',
    },
  ] as const;
  readonly classes = signal<Classe[]>([]);
  readonly classe = signal('');
  readonly annee = signal('');
  readonly initial = signal<Etat | null>(null);
  readonly groupes = signal<Groupe[]>([]);
  readonly eleves = computed(() => this.initial()?.eleves ?? []);
  readonly modifie = computed(
    () =>
      !!this.initial() &&
      JSON.stringify(this.initial()?.groupes) !== JSON.stringify(this.groupes()),
  );
  readonly attente = signal(false);
  readonly erreur = signal('');
  readonly info = signal('');
  readonly recherche = signal('');
  readonly filtre = signal(-1);
  readonly conflit = signal(false);
  readonly listes = computed(() => this.groupes().map((g, index) => ({ ...g, index })));
  readonly fixes = computed(() => this.listes().filter((g) => g.type === 'fixe'));
  readonly besoins = computed(() => this.listes().filter((g) => g.type === 'besoin'));
  readonly affectations = computed(() => {
    const map = new Map<string, number>();
    for (const g of this.fixes()) for (const id of g.membres) map.set(id, g.index);
    return map;
  });
  readonly restants = computed(() => this.eleves().filter((e) => !this.affectations().has(e._id)));
  readonly lignes = computed(() => {
    const total = new Map<string, number>();
    for (const e of this.eleves())
      total.set(normaliser(e.prenom), (total.get(normaliser(e.prenom)) ?? 0) + 1);
    return this.eleves().map((e) => ({
      ...e,
      libelle: total.get(normaliser(e.prenom))! > 1 ? e.prenom + ' · ' + e._id.slice(-6) : e.prenom,
    }));
  });
  readonly visibles = computed(() => {
    const f = this.filtre(),
      q = normaliser(this.recherche());
    return this.lignes().filter(
      (e) =>
        normaliser(e.libelle).includes(q) &&
        (f === -1 ||
          (f === -2
            ? !this.affectations().has(e._id)
            : this.groupes()[f]?.membres.includes(e._id))),
    );
  });
  readonly invalide = computed(() => {
    const noms = this.groupes().map((g) => normaliser(g.nom));
    return noms.includes('') || new Set(noms).size !== noms.length;
  });

  libelleClasse(c: Classe): string {
    const demo = c.demo && !/démo/i.test(c.nom) ? ' · Démo' : '';
    const n = c._id === this.classe() && this.initial() ? this.eleves().length : c.effectif;
    return c.nom + demo + (n == null ? '' : ' — ' + n + (n === 1 ? ' élève' : ' élèves'));
  }

  ngOnInit() {
    this.actualiser();
  }
  actualiser() {
    this.initial.set(null);
    this.groupes.set([]);
    this.erreur.set('');
    this.conflit.set(false);
    this.attente.set(true);
    this.http.get<{ classes: Classe[]; anneeScol: string }>(this.base).subscribe({
      next: (r) => {
        this.classes.set(r.classes);
        this.annee.set(r.anneeScol);
        if (r.classes.length)
          this.charger(r.classes.find((c) => c._id === this.classe())?._id ?? r.classes[0]._id);
        else this.attente.set(false);
      },
      error: () => {
        this.attente.set(false);
        this.erreur.set('Impossible de charger les classes.');
      },
    });
  }
  @HostListener('window:beforeunload', ['$event'])
  avantFermeture(event: BeforeUnloadEvent) {
    if (this.modifie()) event.preventDefault();
  }
  async peutQuitter() {
    if (this.attente() && this.modifie()) return false;
    return (
      !this.modifie() ||
      this.confirm.confirm({
        title: 'Quitter sans enregistrer ?',
        message: 'Les modifications de cette classe seront perdues.',
        type: 'danger',
      })
    );
  }
  async changer(select: HTMLSelectElement) {
    const id = select.value;
    select.value = this.classe();
    if (id !== this.classe() && (await this.peutQuitter())) this.charger(id);
  }
  async recharger() {
    if (!(await this.peutQuitter())) return;
    if (this.classe() && !this.conflit()) this.charger(this.classe());
    else this.actualiser();
  }
  private charger(id: string) {
    this.classe.set(id);
    this.initial.set(null);
    this.groupes.set([]);
    this.attente.set(true);
    this.recherche.set('');
    this.filtre.set(-1);
    this.erreur.set('');
    this.info.set('');
    this.conflit.set(false);
    this.http
      .get<Etat>(this.base + '/' + id)
      .pipe(finalize(() => this.attente.set(false)))
      .subscribe({
        next: (r) => {
          this.initial.set(r);
          this.annee.set(r.anneeScol);
          this.groupes.set(r.groupes);
        },
        error: () =>
          this.erreur.set('Cette classe est indisponible. Actualisez la liste des classes.'),
      });
  }
  private modifier(groupes: Groupe[]) {
    this.info.set('');
    if (!this.conflit()) this.erreur.set('');
    this.groupes.set(groupes);
  }
  ajouter(type: Groupe['type'], champ: HTMLInputElement) {
    const nom = champ.value.trim().replace(/\s+/g, ' ');
    if (!nom || this.groupes().some((g) => normaliser(g.nom) === normaliser(nom))) {
      this.erreur.set('Choisissez un nom non vide et différent des autres groupes.');
      return;
    }
    if (this.groupes().length >= 60) return;
    this.modifier([...this.groupes(), { type, nom, membres: [] }]);
    champ.value = '';
    champ.focus();
  }
  renommer(i: number, nom: string) {
    this.modifier(this.groupes().map((g, j) => (i === j ? { ...g, nom } : g)));
  }
  async supprimer(i: number) {
    const g = this.groupes()[i];
    if (
      await this.confirm.confirm({
        title: 'Supprimer ce groupe ?',
        message:
          g.nom + ' sera retiré de la répartition. Les élèves resteront inscrits dans la classe.',
        type: 'danger',
      })
    ) {
      this.filtre.set(-1);
      this.modifier(this.groupes().filter((_, j) => i !== j));
    }
  }
  affecter(id: string, index: number) {
    this.modifier(
      this.groupes().map((g, i) => {
        if (g.type !== 'fixe') return g;
        const membres = g.membres.filter((m) => m !== id);
        if (i === index) membres.push(id);
        return { ...g, membres };
      }),
    );
  }
  basculer(id: string, index: number) {
    this.modifier(
      this.groupes().map((g, i) =>
        i !== index
          ? g
          : {
              ...g,
              membres: g.membres.includes(id)
                ? g.membres.filter((m) => m !== id)
                : [...g.membres, id],
            },
      ),
    );
  }
  repartir() {
    const copie = this.groupes().map((g) => ({ ...g, membres: [...g.membres] }));
    const fixes = copie.filter((g) => g.type === 'fixe');
    if (!fixes.length) return;
    for (const e of this.restants())
      fixes.reduce((a, b) => (a.membres.length <= b.membres.length ? a : b)).membres.push(e._id);
    this.modifier(copie);
    this.filtre.set(-1);
    this.recherche.set('');
  }
  sauver() {
    const etat = this.initial();
    if (!etat || !this.modifie() || this.attente() || this.invalide() || this.conflit()) return;
    const groupes = this.groupes().map((g) => ({ ...g, nom: g.nom.trim().replace(/\s+/g, ' ') }));
    this.attente.set(true);
    this.erreur.set('');
    this.http
      .put<{ revision: number }>(this.base + '/' + this.classe(), {
        groupes,
        revision: etat.revision,
        anneeScol: etat.anneeScol,
      })
      .pipe(finalize(() => this.attente.set(false)))
      .subscribe({
        next: (r) => {
          this.initial.set({ ...etat, groupes, revision: r.revision });
          this.groupes.set(groupes);
          this.info.set('Répartition enregistrée.');
        },
        error: (err) => {
          this.conflit.set(err.status === 409);
          this.erreur.set(
            this.conflit()
              ? 'Répartition modifiée ailleurs. Rechargez pour obtenir la dernière version.'
              : err.status === 400
                ? 'Vérifiez les groupes et actualisez les effectifs.'
                : 'Enregistrement impossible. Vos modifications restent à l’écran.',
          );
        },
      });
  }
}
