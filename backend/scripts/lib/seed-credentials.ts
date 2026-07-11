/**
 * Identifiants de seed / démonstration — lecture depuis l'environnement.
 *
 * CONTEXTE SÉCURITÉ (SEC-FIX 2026-07) : les scripts de seed contenaient des
 * mots de passe codés en dur, versionnés dans un dépôt Git. Tout identifiant
 * présent dans l'historique Git doit être considéré comme compromis.
 * Règle DONISO : aucun secret dans le code source — uniquement des variables
 * d'environnement.
 */

const MIN_PASSWORD_LENGTH = 12;

/**
 * Retourne le mot de passe de seed depuis la variable d'environnement
 * indiquée, ou interrompt le script avec un message actionnable.
 */
export function requireSeedPassword(envVar = 'DEMO_SEED_PASSWORD'): string {
  const value = process.env[envVar]?.trim();

  if (!value) {
    console.error(
      `\n[seed-credentials] Variable ${envVar} absente ou vide.\n` +
        `Lancez le script ainsi :\n` +
        `  ${envVar}='VotreMotDePasseFort' npx ts-node -r tsconfig-paths/register scripts/<script>.ts\n` +
        `Aucun mot de passe par défaut n'est fourni (règle : aucun secret dans le code).\n`,
    );
    process.exit(1);
  }

  if (value.length < MIN_PASSWORD_LENGTH) {
    console.error(
      `\n[seed-credentials] ${envVar} trop court (${value.length} caractères, minimum ${MIN_PASSWORD_LENGTH}).\n`,
    );
    process.exit(1);
  }

  return value;
}
