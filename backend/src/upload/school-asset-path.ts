import { ForbiddenException } from '@nestjs/common';

export type SchoolAssetKind = 'logo' | 'login-marketing' | 'agenda';

/** Un objet doit appartenir à l'école ET au répertoire réservé à son usage. */
export function isSchoolAssetPath(
  path: string,
  schoolId: string,
  kind: SchoolAssetKind,
): boolean {
  const parts = path.split('/');
  if (
    !schoolId ||
    parts.some((p) => !/^[a-zA-Z0-9._-]+$/.test(p) || p === '.' || p === '..')
  )
    return false;
  if (!/\.(?:png|jpe?g|webp|svg)$/i.test(parts.at(-1) ?? '')) return false;
  if (kind === 'agenda') {
    // Le second format est celui des images importées par les seeds historiques.
    return (
      (parts.length >= 4 && parts[0] === 'agenda' && parts[1] === schoolId) ||
      (parts.length === 3 && parts[0] === schoolId && parts[1] === 'agenda')
    );
  }
  const name = kind === 'logo' ? 'logo' : 'login-visual';
  return (
    parts.length === 4 &&
    parts[0] === 'schools' &&
    parts[1] === schoolId &&
    parts[2] === 'branding' &&
    parts[3].startsWith(`${name}.`)
  );
}

export function assertSchoolAssetPath(
  path: string | null | undefined,
  schoolId: string,
  kind: SchoolAssetKind,
): void {
  if (path && !isSchoolAssetPath(path, schoolId, kind)) {
    throw new ForbiddenException(
      'Fichier non autorisé pour cet établissement ou cet usage',
    );
  }
}
