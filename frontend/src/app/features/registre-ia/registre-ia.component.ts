import { ModuleBannerComponent } from '../../shared/module-banner/module-banner.component';
import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { finalize } from 'rxjs';
import { RegistreIaApiService, RegistreIa } from '../../core/services/registre-ia-api.service';
import { TranslationService } from '../../core/services/translation.service';

/**
 * Registre IA & transparence algorithmique (US-SEC-05).
 * Vue DPO / administrateur : fiche de transparence par traitement IA
 * (finalité, données, logique, explicabilité, humain dans la boucle, opt-out).
 */
@Component({
  selector: 'app-registre-ia',
  standalone: true,
  imports: [ModuleBarComponent, ModuleBannerComponent, CommonModule],
  templateUrl: './registre-ia.component.html',
  styleUrls: ['./registre-ia.component.scss'],
})
export class RegistreIaComponent implements OnInit {
  readonly ts = inject(TranslationService);

  private api = inject(RegistreIaApiService);

  registre = signal<RegistreIa | null>(null);
  loading = signal(false);
  error = signal<string | null>(null);

  ngOnInit(): void {
    this.loading.set(true);
    this.api
      .getRegistre()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (r) => this.registre.set(r),
        error: () => this.error.set(this.ts.t('registreIa.erreur')),
      });
  }
}
