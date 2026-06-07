import { CommonModule } from '@angular/common';
import { Component, HostListener, inject } from '@angular/core';
import {
  DatasetModePreference,
  DefaultScopePreference,
  DensityPreference,
  FontSizePreference,
  PreferencesService,
  TableRowsPreference,
  ThemePreference,
} from '../../core/services/preferences.service';
import { TranslationService } from '../../core/services/translation.service';

interface PreferenceOption<T extends string | number> {
  value: T;
  labelKey: string;
  descriptionKey?: string;
}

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

  readonly datasetOptions: ReadonlyArray<PreferenceOption<DatasetModePreference>> = [
    {
      value: 'live',
      labelKey: 'preferences.datasetLive',
      descriptionKey: 'preferences.datasetLiveDesc',
    },
    {
      value: 'demo-ministere',
      labelKey: 'preferences.datasetDemo',
      descriptionKey: 'preferences.datasetDemoDesc',
    },
    {
      value: 'pilot',
      labelKey: 'preferences.datasetPilot',
      descriptionKey: 'preferences.datasetPilotDesc',
    },
  ];

  readonly scopeOptions: ReadonlyArray<PreferenceOption<DefaultScopePreference>> = [
    { value: 'auto', labelKey: 'preferences.scopeAuto' },
    { value: 'national', labelKey: 'preferences.scopeNational' },
    { value: 'territorial', labelKey: 'preferences.scopeTerritorial' },
    { value: 'school', labelKey: 'preferences.scopeSchool' },
  ];

  readonly tableRowOptions: readonly TableRowsPreference[] = [10, 25, 50, 100];

  setTheme(value: ThemePreference): void {
    this.preferences.update('theme', value);
  }

  setDensity(value: DensityPreference): void {
    this.preferences.update('density', value);
  }

  setFontSize(value: FontSizePreference): void {
    this.preferences.update('fontSize', value);
  }

  setDatasetMode(value: DatasetModePreference): void {
    this.preferences.update('datasetMode', value);
  }

  setDefaultScope(value: DefaultScopePreference): void {
    this.preferences.update('defaultScope', value);
  }

  setTableRows(value: TableRowsPreference): void {
    this.preferences.update('tableRows', value);
  }

  setReduceMotion(value: boolean): void {
    this.preferences.update('reduceMotion', value);
  }

  setHideResolved(value: boolean): void {
    this.preferences.update('hideResolved', value);
  }

  setSchoolYear(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.preferences.update('schoolYear', input.value);
  }

  @HostListener('document:keydown.escape')
  closeOnEscape(): void {
    this.preferences.closePanel();
  }
}
