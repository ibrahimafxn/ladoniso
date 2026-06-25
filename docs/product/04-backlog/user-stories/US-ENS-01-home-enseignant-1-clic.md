---
id: US-ENS-01
titre: Home enseignant 1 clic
epic: EPIC-ENS
priorité: Critique
points: 5
statut: En cours
persona: PERSONA-02
created: 2026-06-06
updated: 2026-06-06
---

# [US-ENS-01] Home enseignant 1 clic

## 📝 Story

**En tant qu'**enseignant,
**Je veux** accéder immédiatement à mes cours du jour, présences, notes, messages et notifications,
**Afin de** démarrer mon cours sans chercher dans les menus.

## 🎯 Contexte & valeur

L'accueil enseignant doit concentrer les actions quotidiennes. Si une action essentielle demande plus d'un clic depuis la home, l'expérience n'est pas acceptable pour un usage en classe.

## ✅ Critères d'acceptation

### Scénario 1 : Actions essentielles visibles
```gherkin
Given je suis connecté comme enseignant
When j'ouvre mon espace
Then je vois "Mes cours du jour", "Présences", "Notes", "Messages" et "Notifications"
And chaque entrée est accessible en 1 clic
```

### Scénario 2 : Mobile 360 px
```gherkin
Given je suis sur un téléphone 360 px
When j'ouvre la home enseignant
Then les actions principales restent visibles sans débordement horizontal
And les cibles tactiles font au moins 44 px
```

### Scénario 3 : Cours du jour
```gherkin
Given j'ai des cours aujourd'hui
When j'arrive sur la home
Then le prochain cours est mis en avant
And je peux lancer l'appel de ce cours en 1 clic
```

## 🔗 Dépendances

- US-MOB-02
- US-PR-02
- Module messages existant

## 🛠️ Notes techniques

- Composant cible : dashboard enseignant mobile-first.
- Les cards ne doivent pas être imbriquées.
- Prévoir états vide, chargement, hors-ligne et erreur.

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Mobile | Aucun scroll horizontal dès 360 px |
| Performance | Time-to-interactive < 3 s sur Android moyen |
| Accessibilité | Cibles tactiles ≥ 44 px |

## 🧪 Plan de tests

- [ ] Test composant : présence des 5 actions.
- [ ] Test responsive 360/768/1280 px.
- [ ] Recette : lancer une présence depuis la home en 1 clic.
