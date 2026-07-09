import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Lang, TranslationService } from '../app/core/services/translation.service';

/**
 * Stub de TranslationService adossé au vrai bundle FR.
 *
 * Les specs assertent le texte affiché plutôt que des clés brutes, ce qui
 * vérifie du même coup que chaque clé i18n référencée existe bien.
 */
const BUNDLE: unknown = JSON.parse(
  readFileSync(join(__dirname, '../assets/i18n/fr.json'), 'utf-8'),
);

export function translate(key: string): string {
  const value = key
    .split('.')
    .reduce<unknown>(
      (node, part) =>
        node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined,
      BUNDLE,
    );
  return typeof value === 'string' ? value : key;
}

export function translationStub(lang: Lang = 'fr'): TranslationService {
  return { t: translate, lang: () => lang } as unknown as TranslationService;
}
