---
id: UJ-02
titre: User Journey — Enseignant fait l'appel matinal
persona: PERSONA-02-enseignant (Kouamé N'Dri, CM1 Bouaké 64 élèves)
contexte: Salle de classe, 7h55, 64 élèves arrivent, 3G + WiFi école
version: 1.0
date: 2026-05-28
---

# UJ-02 — Enseignant fait l'appel matinal

## Storyline

> Il est 7h55. Kouamé arrive en classe avant ses élèves. Les premiers entrent en chahutant. Avant Donisô, il consacrait 15 minutes à appeler chaque élève à voix haute et noter sur le registre papier. Aujourd'hui, il sort son téléphone et son scanner QR.

## Étapes du parcours

| # | Phase | Action | Pensée | Système | Friction |
|---|-------|--------|--------|---------|----------|
| 1 | **Préparation** | Ouvre app Donisô + ouvre la session "Appel CM1" | "On y va" | App charge la classe du jour + élèves attendus | Doit charger < 3s même si 3G |
| 2 | **Scan QR (mode A)** | Pointe scanner sur badge élève | "Mahdi, présent" | QR validé → coche présent → vibration | Doit valider < 0,5s par scan |
| 3 | **Scan en série** | Scan plusieurs élèves à la suite | "Vite, ils sont 20 dans le couloir" | File scan + feedback visuel | Pas de lag |
| 4 | **Élève sans QR** | Bascule en mode manuel | "Soumaila a oublié son badge" | UI : recherche par nom OU prénom + photo | Recherche instantanée local |
| 5 | **Absent identifié** | Voit case "Absent" | "Ami n'est pas là" | UI : tap pour marquer absent + raison optionnelle | Action en 1 tap |
| 6 | **Retardataire** | Élève arrive à 8h20 | "Le retard est marqué auto" | Si scan post-08h00, statut auto = "Retard" | Configuration école |
| 7 | **Vérification finale** | Voit synthèse classe | "63 présents, 1 absent, 0 retard. OK" | UI : counters + bouton "Valider l'appel" | Doit afficher counters live |
| 8 | **Validation** | Tape "Valider l'appel" | "Fini, parents prévenus" | Système : déclenche notif parents des absents + remontée DPS | Validation atomique |
| 9 | **Mode hors-ligne (cas dégradé)** | Pas de réseau | "Pas de souci, je continue" | Saisie locale → queue + sync au retour | Indicateur clair "hors-ligne" |
| 10 | **Sync** | Réseau revient | "Synchronisation auto" | Background sync | Notif "X présences synchronisées" |

## Carte d'empathie

| **Voit** | **Entend** | **Pense** | **Fait** |
|---------|-----------|----------|----------|
| Liste classe | Bruit élèves | "64 élèves, faut être rapide" | Scan QR un par un |
| Counter présents | Bavardages | "Plus que 20" | Identifier les absents |
| Photo élève | Sa propre voix appelant | "Cet élève manque souvent" | Marquer absent + note |
| Synthèse | "Maître !" | "Validé, je peux commencer le cours" | Tape "Valider" |

## Critères de succès

| Critère | Mesure | Cible |
|---------|--------|-------|
| Temps total appel | scan first → validation | < 5 min pour 64 élèves |
| Temps par scan QR | scan → confirmation | < 0,5s |
| Taux d'erreur scan | scans à reprendre | < 2% |
| Taux d'usage mode hors-ligne | sessions offline / total | suivi |
| Taux de validation à temps (avant fin H1) | appels validés < 8h30 | ≥ 95% |
| Satisfaction enseignant | enquête trimestrielle | ≥ 4/5 |

## Points critiques

- **Vitesse** : Kouamé doit faire l'appel en < 5 min. Chaque scan doit être < 0,5s.
- **Mode hors-ligne ESSENTIEL** : Bouaké a coupures fréquentes. Indicateur visuel "hors-ligne" + sync transparente.
- **Recherche manuelle rapide** : pour les sans-QR (badge oublié, perdu). Recherche locale (pas de roundtrip serveur).
- **Pas d'erreur destructive** : possibilité d'annuler un scan erroné.
- **Synthèse claire avant validation** : pour éviter erreur (oublier de marquer un absent).
- **Feedback sonore + vibration** : confirme un scan sans regarder.

## Variantes

### Variante A — Petite classe (10-20 élèves)
Mode manuel privilégié. UI doit s'adapter (1 liste compacte, tap simple par statut).

### Variante B — École sans WiFi
Mode hors-ligne par défaut. Sync à la maison ou lors du déplacement vers DREN.

### Variante C — Enseignant remplaçant
Découvre la classe pour la première fois. Photos élèves essentielles. "Mode présentation" pour mémoriser.

### Variante D — Cas dérogation (mode dégradé total : pas de téléphone)
Plan B : papier puis saisie par directeur après. Donisô permet rattrapage J+1 (avec audit).

## Anti-patterns à éviter

- ❌ UI lourde (formulaires complexes)
- ❌ Multi-écrans pour faire 1 saisie
- ❌ Validation côté serveur bloquante (latence)
- ❌ Erreur affichée en rouge sans indication action
- ❌ Synchronisation visible / intrusive
- ❌ Comptage manuel par l'enseignant (laisser le système calculer)
- ❌ Délai pour notifier parents (doit être déclenché à la validation)

## Liens

- [PERSONA-02-enseignant](../personas/PERSONA-02-enseignant.md)
- [US-PR-01 — Appel QR code](../../04-backlog/user-stories/US-PR-01-appel-qr-code.md)
- [US-PR-02 — Appel manuel](../../04-backlog/user-stories/US-PR-02-appel-manuel.md)
- [US-MOB-03 — Mode hors-ligne](../../04-backlog/user-stories/US-MOB-03-mode-hors-ligne.md)
- [DESIGN_PRINCIPLES](../../07-design-ux/DESIGN_PRINCIPLES.md)
