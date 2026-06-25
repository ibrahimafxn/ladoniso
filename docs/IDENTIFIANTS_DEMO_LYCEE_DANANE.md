# Identifiants demo - Lycee moderne zingbe Mathias danane

## Ecole

- Nom : Lycee moderne zingbe Mathias danane
- ecoleId : `6a0e40f957e4ac57814a4d8f`
- Ville : Danane

## Compte direction existant

| Role | Email | Mot de passe | Notes |
|---|---|---|---|
| ADMIN | `directeur@lyceedan.ci` | Mot de passe defini lors de la creation du compte | Compte conserve par le seed |

## Comptes enseignants de demo

Mot de passe commun : `Doniso2026!`

| Role | Email |
|---|---|
| ENSEIGNANT | `ens.2nde-a@demo-doniso.ci` |
| ENSEIGNANT | `ens.2nde-b@demo-doniso.ci` |
| ENSEIGNANT | `ens.1ere-a2-a@demo-doniso.ci` |

## Comptes parents de demo

Mot de passe commun : `Doniso2026!`

| Role | Email |
|---|---|
| PARENT | `parent.e0f53513@demo-doniso.ci` |
| PARENT | `parent.e0f53515@demo-doniso.ci` |
| PARENT | `parent.e0f53517@demo-doniso.ci` |

## Donnees disponibles

- 176 eleves
- 3 520 pointages de presence
- 272 absences non justifiees
- 213 absences justifiees
- 66 fiches sante / PAI
- 140 messages parent-ecole
- 5 programmes de cours
- 180 creneaux d'emploi du temps

## Regeneration

Depuis `backend` :

```bash
npx ts-node -r tsconfig-paths/register scripts/seed-school-demo.ts 6a0e40f957e4ac57814a4d8f
```

Le script regenere uniquement les donnees rattachees a cette ecole et conserve le compte direction existant.
