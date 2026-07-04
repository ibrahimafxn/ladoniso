# Audit de sécurité — hachage des mots de passe

Date de référence : 2026-05-31.
Sprint : V2-S1 (V2-S1-04).
Ticket lié : V2-52 (sécurité renforcée bout-à-bout).

## Constat (état au 2026-05-31)

| Critère | Valeur observée | Source | Évaluation |
|---------|-----------------|--------|------------|
| Algorithme | `bcryptjs` (`hash` / `compare`) | `auth/auth.service.ts:12` | ✅ Standard éprouvé |
| Cost factor (salt rounds) | `12` | `auth/auth.service.ts:24` (`SALT_ROUNDS = 12`) | ✅ Conforme (≥ 12 recommandé) |
| Sel | Généré automatiquement par bcrypt (par hash) | bcryptjs interne | ✅ Sel unique par mot de passe |
| Vérification | `compare(plain, hash)` (temps constant) | `auth/auth.service.ts:77` | ✅ Résistant au timing |
| Longueur minimale | 8 caractères | `auth/dto/register.dto.ts:9` (`@MinLength(8)`) | ⚠️ Acceptable, perfectible |
| Règles de complexité | Aucune (pas de majuscule/chiffre/spécial imposé) | `register.dto.ts` | ⚠️ Écart mineur |
| Stockage | `passwordHash` uniquement (jamais le clair) | `auth/auth.service.ts:58-61` | ✅ Aucun stockage réversible |
| Rotation | Aucune politique de rotation | — | ⚠️ À cadrer |
| Pepper (poivre serveur) | Absent | — | ℹ️ Optionnel, non bloquant |

## Conclusion

Le socle de hachage est **conforme aux bonnes pratiques** : bcrypt cost 12, sel unique automatique, aucun stockage réversible, comparaison à temps constant. **Aucune remédiation bloquante.**

Trois écarts mineurs sont identifiés, à traiter hors V2-S1 (non bloquants pour le socle) :

## Recommandations (tickets de remédiation — hors V2-S1)

### REM-01 — Renforcer la politique de mot de passe (priorité moyenne)

Ajouter dans `RegisterDto` (et un éventuel `ChangePasswordDto`) une validation de complexité :

- Longueur minimale portée à 10-12 caractères.
- Au moins une lettre et un chiffre (regex `class-validator` `@Matches`).
- Liste de mots de passe interdits (top 100 fréquents) optionnelle.

Veiller à rester compatible avec le terrain (écoles en zone rurale, comptes partagés). Ne pas imposer une complexité décourageante côté ATSEM/enseignant.

### REM-02 — Politique de rotation et comptes inactifs (priorité basse)

- Définir une durée de vie maximale optionnelle pour les comptes sensibles (ADMIN, SUPER_ADMIN, rôles État).
- Forcer le changement du mot de passe initial communiqué par la direction au premier login.
- Désactiver automatiquement les comptes inactifs au-delà d'un seuil (ex. 12 mois) — recoupe la politique de rétention.

### REM-03 — Pepper serveur (priorité basse, optionnel)

Ajouter un secret serveur (pepper) injecté via Vault avant hachage, pour qu'une fuite de la base seule ne suffise pas à attaquer les hash hors-ligne. À évaluer selon le coût de mise en place vs le gain (bcrypt cost 12 offre déjà une bonne résistance).

## Vérification anti-régression

- Le `SALT_ROUNDS = 12` est figé dans `auth.service.ts`. Toute baisse en dessous de 12 doit être refusée en revue.
- Aucun mot de passe en clair ne doit jamais apparaître dans les logs, l'audit, ou les exports DISI/RGPD (vérifié manuellement au 2026-05-31).

## Liens

- Service auth : `backend/src/auth/auth.service.ts`
- DTO register : `backend/src/auth/dto/register.dto.ts`
- Plan V2-S1 : `docs/PLAN_EXECUTION_V2_S1.md`
- ADR immuabilité audit : `docs/adr/0001-audit-immuabilite.md`
