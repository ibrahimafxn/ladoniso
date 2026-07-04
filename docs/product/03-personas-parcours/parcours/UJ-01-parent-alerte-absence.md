---
id: UJ-01
titre: User Journey — Parent reçoit une alerte d'absence
persona: PERSONA-01-parent (Aminata Koné, commerçante Treichville)
contexte: Smartphone Tecno SPARK 10C, 3G dégradée, marché de Treichville à 8h45
version: 1.0
date: 2026-05-28
---

# UJ-01 — Parent reçoit une alerte d'absence

## Storyline

> Il est 8h45. Aminata est en train d'installer son étal au marché de Treichville. Son téléphone vibre dans la poche de son boubou. C'est une notification Donisô : "Kouassi (CM1) n'est pas arrivé à l'école ce matin." Le cœur d'Aminata s'arrête. Elle a vu Kouassi partir avec son grand frère vers 7h30…

## Étapes du parcours

| # | Phase | Action utilisateur | Pensée / émotion | Système Donisô | Friction |
|---|-------|--------------------|--------------------|----------------|----------|
| 1 | **Réception** | Vibration mobile | "Notification école — important" | Push FCM envoyé 8h30 (30 min après début cours) | Aucune si push reçu |
| 2 | **Vue rapide** | Voit la notif sur écran verrouillé | "Absent ?! Mais il est parti !" → inquiétude | Notif : titre + 1 ligne + bouton "Ouvrir" | Notif doit être lisible sans déverrouiller |
| 3 | **Ouverture** | Déverrouille téléphone, ouvre app | Stressée, tape le code PIN | App Donisô s'ouvre directement sur l'alerte (deep link) | App doit s'ouvrir < 3s en 3G |
| 4 | **Lecture détaillée** | Lit l'écran alerte | "Que faire maintenant ?" | Écran : message + photo enfant + boutons d'action | Doit être clair en 5s |
| 5 | **Action 1 : Appeler école** | Tape "Appeler l'école" | Veut comprendre vite | Bouton lance numéro école préprogrammé | Numéro doit être à jour |
| 6 | **Action 2 : Justifier (si reason known)** | Tape "Justifier l'absence" | Si elle sait pourquoi (RDV médecin) | Formulaire court (motif + détail libre) | Formulaire ≤ 3 champs |
| 7 | **Action 3 : Envoyer message école** | Tape "Envoyer un message" | "Je veux savoir immédiatement" | Compose message à direction (vocal possible) | Vocal pour parents pressés |
| 8 | **Retour** | Reçoit accusé école | "Ouf, école a vu, ils cherchent" | Push + statut "Lu par école 8h47" | Boucle de réassurance |
| 9 | **Résolution** | Reçoit message direction | "Kouassi est arrivé, oubli QR" | Notif update : statut → "Présent" | Update temps réel |

## Carte d'empathie

| **Voit** | **Entend** | **Pense / Ressent** | **Fait** |
|---------|------------|---------------------|----------|
| Écran téléphone | Vibreur | "Mon enfant !" | Saisit téléphone |
| Notif claire | Bruit marché | Inquiétude → stress | Ouvre app |
| Photo enfant | Voix vendeurs | "Il faut faire vite" | Tape boutons |
| Boutons d'action | Klaxons | Soulagement quand résolu | Communique avec école |

## Critères de succès du parcours

| Critère | Mesure | Cible |
|---------|--------|-------|
| Délai réception alerte après détection | timestamp système → réception téléphone | < 30s |
| Temps de lecture alerte | open notif → action | < 30s |
| Taux de boucle fermée (parent acquitte) | acquittement / alertes envoyées | ≥ 80% |
| Délai réponse école après contact parent | message parent → réponse école | < 15 min ouvré |
| Taux de fausses alertes (faux positifs) | alertes non justifiées | < 5% |
| Satisfaction parent post-alerte | enquête | ≥ 4/5 |

## Points critiques

- **Lisibilité notif sur écran verrouillé** : Aminata travaille, doit voir l'essentiel sans déverrouiller.
- **Vitesse d'ouverture** : 3G, smartphone bas de gamme → bundle léger + cache.
- **Hiérarchie info écran alerte** : info principale en haut + boutons d'action visibles sans scroll.
- **Vocal possible** : Aminata maîtrise mieux l'oral que l'écrit.
- **Numéro école accessible** : 1 tap (pas de menu).
- **Boucle fermée** : Aminata DOIT recevoir un acquit école rapidement, sinon angoisse.

## Variantes du parcours

### Variante A — Parent illettré
Étape 4 modifiée : l'app lit le message à haute voix (TTS).
Étapes 6-7 : formulaire vocal uniquement.

### Variante B — Parent sans data (SMS fallback)
Étape 1 : SMS reçu (push échec après 5 min).
Étape 5 : appel téléphone direct.
Étapes 6-7 : SMS retour (avec mots-clés simples).

### Variante C — Plusieurs enfants
Étape 4 : multiple alertes ? Groupage par parent (1 notif "2 enfants concernés" → drill-down).

### Variante D — Erreur (enfant en réalité présent, QR raté)
Étapes 7-9 résolution rapide. Important : message rassurant, pas culpabilisation école.

## Anti-patterns à éviter

- ❌ Notif vague ("Information école") sans contexte
- ❌ App ouvre sur home générique (au lieu de l'alerte)
- ❌ Texte technique ("ID élève 12345 non scanné à 08:30:00")
- ❌ Multiple écrans pour comprendre situation
- ❌ Pas de bouton action principal visible
- ❌ Pas de feedback à l'école (boucle ouverte)
- ❌ Alerte tardive (> 1h après début cours)

## Liens

- [PERSONA-01-parent](../personas/PERSONA-01-parent.md)
- [US-PR-03 — Alertes parents](../../04-backlog/user-stories/US-PR-03-alertes-parents.md)
- [EF-PR-04, EF-PR-05](../../02-expression-besoin/EXIGENCES_FONCTIONNELLES.md)
- [DESIGN_PRINCIPLES](../../07-design-ux/DESIGN_PRINCIPLES.md)
