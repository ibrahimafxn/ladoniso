---
id: ACCESSIBILITE
titre: Accessibilité Donisô — WCAG 2.2 AA
version: 1.0
date: 2026-05-28
référentiels: [WCAG 2.2 AA, RGAA 4.1 (France-CI), Section 508 (UD)]
owner: UX Lead + QA A11y
statut: Engagement AA
---

# ♿ Accessibilité — WCAG 2.2 AA

> Donisô s'engage sur le niveau **WCAG 2.2 AA** comme socle. Le AAA est visé sur les pages critiques (alertes parents, infos santé).

## 1. Pourquoi

- Inclusion : 15-20% de la population a un handicap durable ou temporaire.
- Public CI : illettrisme partiel + analphabétisme audio + handicaps.
- Légal : engagement RSE + alignement RGAA / Section 508.
- Qualité globale : un produit accessible est un produit clair pour tous.

## 2. Principes WCAG (POUR)

| Principe | Application Donisô |
|---------|-------------------|
| **P**erceptible | Alternatives textuelles, sous-titres, audio |
| **O**pérable | Navigation clavier complète, pas de timing strict |
| **U**nderstandable | Langage clair, prévisibilité, aide |
| **R**obuste | Code conforme, ARIA correct, tests assistive tech |

## 3. Critères clés à respecter (sélection AA)

### 3.1 Perceptible
- **1.1.1** Alt sur toutes les images informatives
- **1.2.1, 1.2.5** Sous-titres + transcription vidéos (R1.5)
- **1.3.1** Sémantique HTML (heading levels, listes, tables)
- **1.4.3** Contrastes texte ≥ 4.5:1 (3:1 grandes polices)
- **1.4.4** Texte zoomable 200% sans perte de contenu
- **1.4.10** Pas de scroll horizontal sur écrans ≥ 320px
- **1.4.11** Contraste UI ≥ 3:1 (boutons, bordures actives)
- **1.4.12** Espacement texte modifiable (line-height 1.5, etc.)

### 3.2 Opérable
- **2.1.1** Tout est utilisable au clavier (Tab, Enter, Esc, flèches)
- **2.1.4** Pas de raccourcis à 1 caractère sans option de désactivation
- **2.2.1** Délais ajustables / désactivables
- **2.4.1** Saut de navigation (skip-to-main)
- **2.4.3** Focus order logique
- **2.4.6** Headings + labels descriptifs
- **2.4.7** Focus visible toujours
- **2.5.1** Pas de gestes complexes obligatoires (alternative tap)
- **2.5.5** Cible tactile ≥ 44×44 px

### 3.3 Compréhensible
- **3.1.1** `<html lang="fr-CI">` partout
- **3.2.1, 3.2.2** Pas de changement de contexte inattendu (focus / input)
- **3.3.1** Erreurs identifiées + message texte
- **3.3.2** Labels ou instructions sur formulaires
- **3.3.3** Suggestions d'erreur si possible
- **3.3.4** Confirmation pour actions destructives

### 3.4 Robuste
- **4.1.2** Name, Role, Value pour tous composants UI
- **4.1.3** Messages de statut annoncés (`aria-live`)

## 4. Patterns Donisô

### 4.1 Formulaires
```html
<label for="email">Email parent</label>
<input id="email" type="email" required
       aria-describedby="email-help email-error"
       aria-invalid="false">
<span id="email-help">Format : nom@exemple.com</span>
<span id="email-error" role="alert"></span>
```

### 4.2 Boutons d'action
```html
<button type="button" aria-label="Valider la présence">
  <svg aria-hidden="true">...</svg>
  Valider
</button>
```

### 4.3 Modales
```html
<div role="dialog" aria-modal="true" aria-labelledby="modal-title">
  <h2 id="modal-title">Confirmer la suppression</h2>
  ...
</div>
```

### 4.4 Tableaux de données
- `<th scope="col">` / `<th scope="row">` systématique
- `<caption>` descriptif

### 4.5 Annonces dynamiques
```html
<div role="status" aria-live="polite">
  3 nouvelles présences enregistrées
</div>
```

### 4.6 Composants riches
- Tabs : pattern WAI-ARIA Tabs.
- Accordéons : `aria-expanded`.
- Dropdowns : `aria-haspopup` + gestion clavier.

## 5. Spécificités Donisô / contexte CI

- **Lecture audio** : tout message critique disponible en audio (pour parents illettrés).
- **SMS** : canal de secours pour utilisateurs sans smartphone capable.
- **Vidéo onboarding** : sous-titrée + transcription.
- **Langue locale** (R2.0) : audio en dioula / baoulé pour messages clés.
- **Mode "lecture simple"** (envisagé R1.5) : version simplifiée des écrans pour accessibilité cognitive.

## 6. Tests d'accessibilité

### 6.1 Automatisés (CI)
- **axe-core** dans tests unitaires Angular
- **Lighthouse a11y** ≥ 90 sur 5 pages clés (CI)
- **Pa11y CI** sur build (régression)

### 6.2 Manuels
- Tests clavier (sans souris) sur 100% des parcours critiques
- Tests lecteurs d'écran : NVDA (Windows), VoiceOver (macOS/iOS), TalkBack (Android)
- Tests zoom 200% / 400%
- Tests contrastes (Color Contrast Analyser)

### 6.3 Externes
- Audit RGAA par tiers tous les 12 mois
- Tests par utilisateurs en situation de handicap (panel)

## 7. Roadmap accessibilité

| Phase | Action | Échéance |
|-------|--------|---------|
| 1 | Engagement AA documenté | ✅ 2026-05 |
| 2 | Audit a11y baseline | 2026-07 |
| 3 | Corrections AA complète | 2026-09 |
| 4 | Tests utilisateurs handicap | 2026-10 |
| 5 | Certification (engagement publié) | 2026-11 |
| 6 | Mode lecture simple | 2026-12 (R1.5) |
| 7 | Audio messages langues locales | 2027 (R2.0) |
| 8 | Conformité AAA pages critiques | 2027 |

## 8. Déclaration d'accessibilité (à publier R1.0)

Donisô publiera sur son portail :
- Engagement WCAG 2.2 AA
- Niveau de conformité atteint (auditeur tiers)
- Liste des non-conformités connues
- Contact accessibilité (DPO + UX Lead)
- Voie de recours (ARTCI le cas échéant)

## 9. Formation équipe

- Sensibilisation a11y obligatoire à l'onboarding (1h)
- Formation WCAG approfondie pour devs front (2j) — annuelle
- Cas pratiques en code-review

## 10. Outils utilisés

| Outil | Usage |
|-------|-------|
| axe DevTools | Audit pendant dev |
| Lighthouse | Score global a11y |
| WAVE | Audit pendant dev |
| NVDA | Test screen reader Windows |
| VoiceOver | Test screen reader iOS/macOS |
| TalkBack | Test screen reader Android |
| Color Contrast Analyser | Vérif contrastes |
| Pa11y CI | Régression CI |
| Storybook + addon-a11y | Tests par composant |

## Liens

- [DESIGN_PRINCIPLES](DESIGN_PRINCIPLES.md)
- [DESIGN_SYSTEM](DESIGN_SYSTEM.md)
- [EXIGENCES_NON_FONCTIONNELLES](../02-expression-besoin/EXIGENCES_NON_FONCTIONNELLES.md) — NFR-UX
- [STRATEGIE_TESTS](../08-qualite-tests/STRATEGIE_TESTS.md) — §4.5
