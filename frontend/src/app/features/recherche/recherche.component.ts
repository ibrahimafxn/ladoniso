import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { RouterLink, ActivatedRoute, Router } from '@angular/router';
import { forkJoin } from 'rxjs';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import { SectionsApiService, Section } from '../../core/services/sections-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { TranslationService } from '../../core/services/translation.service';

@Component({
  selector: 'app-recherche',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './recherche.component.html',
  styleUrl: './recherche.component.scss',
})
export class RechercheComponent implements OnInit {
  private elevesApi = inject(ElevesApiService);
  private sectionsApi = inject(SectionsApiService);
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
  loading = signal(false);

  elevesMatches = computed(() => {
    const q = this.query().toLowerCase().trim();
    if (!q) return [];
    return this.eleves().filter(
      (e) => e.actif && (e.prenom.toLowerCase().includes(q) || e.nom.toLowerCase().includes(q)),
    );
  });

  sectionsMatches = computed(() => {
    const q = this.query().toLowerCase().trim();
    if (!q) return [];
    return this.sections().filter(
      (s) => s.nom.toLowerCase().includes(q) || s.niveau.toLowerCase().includes(q),
    );
  });

  totalResults = computed(() => this.elevesMatches().length + this.sectionsMatches().length);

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
      eleves: this.elevesApi.getEleves(this.ecoleId),
      sections: this.sectionsApi.getByEcole(this.ecoleId),
    }).subscribe({
      next: ({ eleves, sections }) => {
        this.eleves.set(eleves);
        this.sections.set(sections);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }
}
