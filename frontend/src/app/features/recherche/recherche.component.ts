import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { RouterLink, ActivatedRoute, Router } from '@angular/router';
import { catchError, forkJoin, of } from 'rxjs';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import { SectionsApiService, Section } from '../../core/services/sections-api.service';
import { FamilleApiService, ParentCompte } from '../../core/services/famille-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { TranslationService } from '../../core/services/translation.service';

export function normalizeSearch(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function matchesSearch(query: string, values: Array<string | null | undefined>): boolean {
  const tokens = normalizeSearch(query).split(' ').filter(Boolean);
  if (tokens.length === 0) return false;

  const haystack = normalizeSearch(values.filter(Boolean).join(' '));
  return tokens.every((token) => haystack.includes(token));
}

@Component({
  selector: 'app-recherche',
  standalone: true,
  imports: [ModuleBarComponent, CommonModule, RouterLink],
  templateUrl: './recherche.component.html',
  styleUrl: './recherche.component.scss',
})
export class RechercheComponent implements OnInit {
  private elevesApi = inject(ElevesApiService);
  private sectionsApi = inject(SectionsApiService);
  private familleApi = inject(FamilleApiService);
  readonly auth = inject(AuthService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  readonly ts = inject(TranslationService);
  private location = inject(Location);

  /** Retour navigation (appbar mobile-first). */
  goBack(): void {
    this.location.back();
  }

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';

  query = signal('');
  eleves = signal<Eleve[]>([]);
  sections = signal<Section[]>([]);
  parents = signal<ParentCompte[]>([]);
  loading = signal(false);

  elevesMatches = computed(() => {
    const q = this.query();
    if (!normalizeSearch(q)) return [];
    return this.eleves().filter((e) => e.actif && matchesSearch(q, [e.prenom, e.nom]));
  });

  sectionsMatches = computed(() => {
    const q = this.query();
    if (!normalizeSearch(q)) return [];
    return this.sections().filter((s) => matchesSearch(q, [s.nom, s.niveau]));
  });

  parentsMatches = computed(() => {
    const q = this.query();
    if (!normalizeSearch(q)) return [];
    return this.parents().filter((p) => matchesSearch(q, [p.prenom, p.nom, p.email]));
  });

  totalResults = computed(
    () =>
      this.elevesMatches().length + this.sectionsMatches().length + this.parentsMatches().length,
  );

  ngOnInit(): void {
    const q = this.route.snapshot.queryParamMap.get('q') ?? '';
    this.query.set(q);
    this.loadData();
    this.route.queryParamMap.subscribe((params) => {
      this.query.set(params.get('q') ?? '');
    });
  }

  onSearch(q: string): void {
    this.query.set(q);
    this.router.navigate([], { queryParams: { q }, replaceUrl: true });
  }

  private loadData(): void {
    this.loading.set(true);
    forkJoin({
      eleves: this.elevesApi.getEleves(this.ecoleId).pipe(catchError(() => of([] as Eleve[]))),
      sections: this.sectionsApi
        .getByEcole(this.ecoleId)
        .pipe(catchError(() => of([] as Section[]))),
      parents: this.familleApi.listAllParents().pipe(catchError(() => of([] as ParentCompte[]))),
    }).subscribe({
      next: ({ eleves, sections, parents }) => {
        this.eleves.set(eleves);
        this.sections.set(sections);
        this.parents.set(parents);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }
}
