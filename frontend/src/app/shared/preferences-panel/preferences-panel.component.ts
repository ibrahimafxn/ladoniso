import { CommonModule } from '@angular/common';
import { Component, HostListener, computed, inject } from '@angular/core';
import {
  DensityPreference,
  FontSizePreference,
  PalettePreference,
  PreferencesService,
  ThemePreference,
} from '../../core/services/preferences.service';
import { AuthService } from '../../core/auth/auth.service';
import { TranslationService } from '../../core/services/translation.service';

interface PreferenceOption<T extends string | number> {
  value: T;
  labelKey: string;
  descriptionKey?: string;
}

/** Rôles ayant accès aux réglages « bulletins » (direction d'établissement). */
const STAFF_ROLES = ['DIRECTEUR', 'ADMIN', 'ENSEIGNANT'];

@Component({
  selector: 'app-preferences-panel',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './preferences-panel.component.html',
  styleUrl: './preferences-panel.component.scss',
})
export class PreferencesPanelComponent {
  readonly preferences = inject(PreferencesService);
  readonly ts = inject(TranslationService);
  private readonly auth = inject(AuthService);

  /** Section « Bulletins » réservée à la direction / aux enseignants. */
  readonly showBulletinSettings = computed(() =>
    (this.auth.currentUser()?.roles ?? []).some((r) => STAFF_ROLES.includes(r)),
  );

  readonly themeOptions: ReadonlyArray<PreferenceOption<ThemePreference>> = [
    {
      value: 'system',
      labelKey: 'preferences.themeSystem',
      descriptionKey: 'preferences.themeSystemDesc',
    },
    {
      value: 'light',
      labelKey: 'preferences.themeLight',
      descriptionKey: 'preferences.themeLightDesc',
    },
    {
      value: 'dark',
      labelKey: 'preferences.themeDark',
      descriptionKey: 'preferences.themeDarkDesc',
    },
    {
      value: 'contrast',
      labelKey: 'preferences.themeContrast',
      descriptionKey: 'preferences.themeContrastDesc',
    },
  ];

  readonly paletteOptions: ReadonlyArray<PreferenceOption<PalettePreference>> = [
    {
      value: 'ivoire',
      labelKey: 'preferences.paletteIvoire',
      descriptionKey: 'preferences.paletteIvoireDesc',
    },
    {
      value: 'aurore',
      labelKey: 'preferences.paletteAurore',
      descriptionKey: 'preferences.paletteAuroreDesc',
    },
  ];

  readonly densityOptions: ReadonlyArray<PreferenceOption<DensityPreference>> = [
    { value: 'comfortable', labelKey: 'preferences.densityComfortable' },
    { value: 'standard', labelKey: 'preferences.densityStandard' },
    { value: 'compact', labelKey: 'preferences.densityCompact' },
  ];

  readonly fontSizeOptions: ReadonlyArray<PreferenceOption<FontSizePreference>> = [
    { value: 'small', labelKey: 'preferences.fontSmall' },
    { value: 'normal', labelKey: 'preferences.fontNormal' },
    { value: 'large', labelKey: 'preferences.fontLarge' },
    { value: 'xlarge', labelKey: 'preferences.fontXLarge' },
  ];

  setTheme(value: ThemePreference): void {
    this.preferences.update('theme', value);
  }

  setPalette(value: PalettePreference): void {
    this.preferences.update('palette', value);
  }

  setDensity(value: DensityPreference): void {
    this.preferences.update('density', value);
  }

  setFontSize(value: FontSizePreference): void {
    this.preferences.update('fontSize', value);
  }

  setReduceMotion(value: boolean): void {
    this.preferences.update('reduceMotion', value);
  }

  setBulletinDecision(value: boolean): void {
    this.preferences.update('bulletinDecision', value);
  }

  @HostListener('document:keydown.escape')
  closeOnEscape(): void {
    this.preferences.closePanel();
  }
}
