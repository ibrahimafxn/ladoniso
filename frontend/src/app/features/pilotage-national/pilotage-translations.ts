import { inject } from '@angular/core';
import { TranslationService } from '../../core/services/translation.service';
import pilotageNational from './pilotageNational.fr.json';
import carteScolaire from './carte-scolaire/carteScolaire.fr.json';
import inclusionNational from './inclusion-national/inclusionNational.fr.json';

// Conserver les dictionnaires spécialisés dans le module chargé à la demande.
const francais: Record<string, Record<string, string>> = {
  pilotageNational, carteScolaire, inclusionNational,
};

export function injectPilotageTranslations() {
  const translations = inject(TranslationService);
  return {
    t(key: string): string {
      const label = translations.t(key);
      if (label !== key) return label;
      const [module, field] = key.split('.');
      return francais[module]?.[field]?.replaceAll('&amp;', '&') ?? key;
    },
  };
}
