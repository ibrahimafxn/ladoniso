import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { SchoolModulesService } from '../../core/services/school-modules.service';
import { CommonModule, Location } from '@angular/common';
import { Component, computed, inject, signal, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { PointageApiService, PointageEntry } from '../../core/services/pointage-api.service';
import { SectionsApiService } from '../../core/services/sections-api.service';
import { TranslationService } from '../../core/services/translation.service';

@Component({
  selector: 'app-surveillance-dashboard',
  standalone: true,
  imports: [ModuleBarComponent, CommonModule, RouterLink],
  templateUrl: './surveillance-dashboard.component.html',
  styleUrl: './surveillance-dashboard.component.scss',
})
export class SurveillanceDashboardComponent implements OnInit {
  readonly schoolModules = inject(SchoolModulesService);
  private readonly auth = inject(AuthService);
  private readonly pointageApi = inject(PointageApiService);
  private readonly sectionsApi = inject(SectionsApiService);
  readonly ts = inject(TranslationService);
  private location = inject(Location);

  goBack(): void {
    this.location.back();
  }

  readonly today = signal(this.todayStr());
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly entries = signal<PointageEntry[]>([]);
  readonly sectionsCount = signal(0);
  readonly savingIds = signal<Set<string>>(new Set());

  readonly userName = computed(() => {
    const user = this.auth.currentUser();
    return [user?.prenom, user?.nom].filter(Boolean).join(' ') || user?.email || 'Surveillant';
  });
  readonly arrivedCount = computed(
    () => this.entries().filter((entry) => entry.heureArrivee).length,
  );
  readonly departedCount = computed(
    () => this.entries().filter((entry) => entry.heureDepart).length,
  );
  readonly pendingCount = computed(
    () => this.entries().filter((entry) => !entry.heureArrivee).length,
  );
  readonly presentCount = computed(
    () => this.entries().filter((entry) => entry.heureArrivee && !entry.heureDepart).length,
  );
  readonly nextStudents = computed(() =>
    this.entries()
      .filter((entry) => !entry.heureArrivee)
      .slice(0, 6),
  );

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    if (!this.schoolModules.pointage()) return;
    this.today.set(this.todayStr());
    const ecoleId = this.auth.currentUser()?.ecoleId;
    if (!ecoleId) {
      this.error.set('Aucune école associée à ce compte.');
      this.loading.set(false);
      return;
    }

    this.loading.set(true);
    this.error.set(null);
    this.sectionsApi.getByEcole(ecoleId).subscribe({
      next: (sections) =>
        this.sectionsCount.set(sections.filter((section) => section.active).length),
      error: () => this.sectionsCount.set(0),
    });
    this.pointageApi.getBySection(null, this.today()).subscribe({
      next: (entries) => {
        this.entries.set(entries);
        this.loading.set(false);
      },
      error: () => {
        this.error.set('Impossible de charger les pointages du jour.');
        this.loading.set(false);
      },
    });
  }

  pointerArrivee(eleveId: string): void {
    if (!this.schoolModules.pointage() || this.isSaving(eleveId)) return;
    this.setSaving(eleveId, true);
    this.pointageApi.pointerArrivee(eleveId, this.today()).subscribe({
      next: () => {
        this.entries.update((entries) =>
          entries.map((entry) =>
            entry.eleveId === eleveId
              ? { ...entry, heureArrivee: entry.heureArrivee ?? this.currentTime() }
              : entry,
          ),
        );
        this.setSaving(eleveId, false);
      },
      error: () => {
        this.error.set("Impossible d'enregistrer l'arrivée de cet élève.");
        this.setSaving(eleveId, false);
      },
    });
  }

  isSaving(eleveId: string): boolean {
    return this.savingIds().has(eleveId);
  }

  initiales(entry: PointageEntry): string {
    return `${entry.prenom?.[0] ?? ''}${entry.nom?.[0] ?? ''}`.toUpperCase();
  }

  private setSaving(eleveId: string, saving: boolean): void {
    const next = new Set(this.savingIds());
    if (saving) {
      next.add(eleveId);
    } else {
      next.delete(eleveId);
    }
    this.savingIds.set(next);
  }

  private todayStr(date = new Date()): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private currentTime(): string {
    const date = new Date();
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    return `${hours}:${minutes}`;
  }
}
