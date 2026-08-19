/**
 * Message lisible d'une erreur d'API.
 *
 * NestJS renvoie `message` sous DEUX formes : une chaîne pour les erreurs
 * métier (`BadRequestException('…')`), un TABLEAU pour les refus de
 * validation (`['fraisInscription should not exist', …]`). Les écrans lisaient
 * partout `e?.error?.message ?? 'défaut'` : un tableau passait alors tel quel
 * dans le bandeau, où il s'affichait collé par des virgules — quand il ne
 * disparaissait pas derrière un `[object Object]`.
 *
 * C'est ainsi qu'un enregistrement refusé pouvait passer pour un silence : le
 * serveur disait précisément ce qui n'allait pas, l'écran n'en montrait rien
 * d'exploitable.
 */
export function messageErreurApi(erreur: unknown, defaut: string): string {
  const message = (
    erreur as { error?: { message?: unknown }; message?: unknown } | null
  )?.error?.message;

  if (typeof message === 'string' && message.trim()) return message;

  if (Array.isArray(message)) {
    const lignes = message
      .filter((l): l is string => typeof l === 'string' && l.trim().length > 0)
      .map((l) => l.trim());
    if (lignes.length === 1) return lignes[0];
    // Plusieurs champs fautifs : une phrase par ligne se lit, une phrase
    // collée par des virgules ne se lit pas.
    if (lignes.length > 1) return lignes.join(' · ');
  }

  return defaut;
}
