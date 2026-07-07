---
id: US-ADM-08
titre: Design premium & console UI system
epic: EPIC-ADM
priorité: Haute
points: 5
statut: À démarrer
sprint: S6
persona: PERSONA-08
created: 2026-07-07
updated: 2026-07-07
---

# [US-ADM-08] Design premium & console UI system

## 📝 Story

**En tant que** super-admin / concepteur Doniso,
**Je veux** une console à l'identité visuelle premium, cohérente et moderne,
**Afin de** disposer d'un cockpit agréable, lisible et professionnel.

## 🎯 Contexte & valeur

La console est la vitrine « éditeur » de Doniso. Elle doit se distinguer des espaces école tout en réutilisant le **design system** existant (tokens, primitives `shared/ui`). Layout dédié (rail de navigation, en-tête plateforme), thème sombre/premium, densité d'information maîtrisée.

## ✅ Critères d'acceptation

### Scénario 1 : Layout console cohérent
```gherkin
Given je navigue dans la console (/supervision, utilisateurs, analytique, audit)
When je passe d'une page à l'autre
Then je retrouve un layout premium constant (rail, en-tête, tuiles)
And les composants réutilisent les tokens du design system
```

### Scénario 2 : Responsive & accessible
```gherkin
Given un écran mobile ou desktop
When j'affiche une page console
Then la mise en page reste lisible et navigable au clavier
```

## 🔗 Dépendances

- [ ] EPIC-UX (`US-UX-01` tokens, `US-UX-05` primitives shared-ui)
- [ ] `RoleUiService` (audience `platform`), `DESIGN_SYSTEM.md`

## 🛠️ Notes techniques

- Composant layout : `SupervisionLayoutComponent` (rail + header plateforme) enveloppant les pages console.
- Réutiliser tokens/primitives ; éviter les styles inline (cf. `US-UX-08`).
- Classe d'audience `platform` déjà gérée par `RoleUiService`.

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Performance | LCP console < 2,5 s |
| Accessibilité | WCAG 2.2 AA, focus visible, contrastes |
| Cohérence | 0 style inline nouveau, 100 % tokens |
| Mobile | Responsive ≥ 360px |

## 🧪 Plan de tests

- [ ] Composant : rendu layout + états
- [ ] Revue design system + `ng build` (templates)

## 📌 Notes
