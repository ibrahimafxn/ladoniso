---
id: DESIGN_PRINCIPLES
titre: Principes de design Donisô
version: 1.0
date: 2026-05-28
références: [Nielsen heuristiques, Material 3, Apple HIG, WCAG 2.2]
owner: UX Lead + PO
---

# 🎨 Principes de design Donisô

## 1. Manifeste UX

> **Donisô est utilisé par des parents commerçants sur smartphone bas-de-gamme, en 3G, parfois illettrés, qui veulent juste savoir si leur enfant est bien à l'école.**
> Le design doit servir cette personne avant tout.

## 2. Principes directeurs (à appliquer par ordre)

### P1 — Mobile-first, vrai
Pas mobile-responsive après desktop : **mobile pensé d'abord**, le desktop est l'adaptation. Cible : Tecno SPARK / Itel S17 / Infinix Hot avec connexion 3G dégradée.

### P2 — Comprendre sans lire
- Icônes systématiques + textes courts (≤ 5 mots).
- Messages audio possibles partout où c'est pertinent.
- Couleurs sémantiques fortes (rouge = problème, vert = OK).
- Pictogrammes éducatifs reconnus (présences, devoirs, alertes).

### P3 — Action minimale
- **3 taps maximum** pour les actions courantes (lire alerte, valider présence, écrire message).
- Pas de menus profonds : flat navigation.
- Boutons primaires visibles sans scroll sur les écrans clés.

### P4 — Confiance & respect
- Pas de manipulation, pas de dark pattern.
- Consentement explicite et révocable (image, notifs).
- Transparence sur ce que voit qui.
- Pas d'émoji frivole sur sujets graves (absence, santé).

### P5 — Performance perçue
- Squelettes plutôt que spinners.
- Optimistic UI partout où c'est possible.
- < 100ms feedback visuel à toute action utilisateur.

### P6 — Tolérance à l'erreur
- Confirmations sur actions destructives.
- Annulation possible (toast undo) sur 5s.
- Pas d'effet de bord caché.
- Messages d'erreur compréhensibles, jamais codes techniques.

### P7 — Accessibilité par défaut
- WCAG 2.2 AA respecté.
- Lecteurs d'écran (TalkBack/VoiceOver).
- Taille minimum cible tactile 44×44 px.
- Contrastes ≥ 4.5:1 (texte) / 3:1 (UI).
- Pas de couleur seule pour véhiculer l'info.

## 3. Heuristiques de Nielsen — application Donisô

| Heuristique | Application |
|------------|------------|
| 1. Visibilité statut système | Badges présences, statut envoi message |
| 2. Adéquation système ↔ monde réel | Vocabulaire école local (matricule, classe…) |
| 3. Contrôle utilisateur | Annuler, modifier facilement |
| 4. Cohérence et normes | Material 3 + spec interne |
| 5. Prévention des erreurs | Champs validés en temps réel |
| 6. Reconnaître plutôt que rappeler | Auto-complétion, suggestions |
| 7. Flexibilité et efficacité | Raccourcis (favoris, recents) |
| 8. Design esthétique et minimaliste | Densité info adaptée, pas d'éléments superflus |
| 9. Aider l'utilisateur à corriger les erreurs | Messages d'erreur actionnables |
| 10. Aide et documentation | Bulles d'aide contextuelles, onboarding |

## 4. Hiérarchie typographique

| Style | Taille mobile | Usage |
|-------|--------------|-------|
| Display | 32px / 700 | Titre page principal |
| Headline | 24px / 600 | Section |
| Title | 18px / 600 | Sous-section, card title |
| Body | 16px / 400 | Corps texte |
| Caption | 14px / 400 | Métadonnées, dates |
| Overline | 12px / 500 uppercase | Étiquettes |

Police : **Inter** (Google Fonts, free, lisible CI).

## 5. Palette couleurs (à finaliser dans DESIGN_SYSTEM)

| Couleur | Usage | Token |
|---------|-------|-------|
| **Bleu Donisô** | Primary | `--color-primary` |
| **Vert succès** | OK, présent, validé | `--color-success` |
| **Orange attention** | Retard, attention | `--color-warning` |
| **Rouge alerte** | Absent, danger | `--color-danger` |
| **Gris neutre** | Texte secondaire, bordures | `--color-neutral-*` |
| **Blanc / fond** | Backgrounds | `--color-bg-*` |

Mode sombre prévu R1.5.

## 6. Iconographie

- Bibliothèque : **Material Symbols** (Outlined par défaut).
- Style cohérent : trait 2px, coins légèrement arrondis.
- Icônes éducatives sur mesure pour modules spécifiques (présence, carnet, bulletin).

## 7. Composants UI clés

| Composant | Rôle | Spec |
|-----------|------|------|
| AppBar mobile | Navigation principale | Bottom bar 4 onglets max |
| Card | Conteneur info | Élévation 1, padding 16 |
| Button primary | Action principale | Bleu Donisô, 48px hauteur |
| Toast | Feedback non bloquant | 3s default, action Undo |
| Modal | Action bloquante | Couvre 80% écran mobile |
| Skeleton | Loading state | Animation shimmer |
| EmptyState | Vide | Illustration + CTA |
| BadgeStatut | Présent/Absent/Retard | Couleur + icône + label |

## 8. Patterns spécifiques mobile

- **Pull-to-refresh** : sur listes (présences, messages).
- **Swipe to action** : sur messages (archiver / supprimer).
- **Long press** : sur élément liste pour options avancées.
- **Bottom sheet** : pour formulaires courts.
- **FAB** (Floating Action Button) : sur 1 action primaire par écran.

## 9. Patterns spécifiques web/desktop

- **Sidebar** rétractable pour rôles institutionnels (DREN, ministère).
- **Tableaux** denses avec filtres avancés.
- **Drill-down** progressif (national → DREN → IEPP → école).
- **Export** systématique (PDF, Excel) sur dashboards.

## 10. Onboarding

| Étape | Contenu | Durée cible |
|-------|---------|------------|
| 1. Bienvenue + valeur | "Suivez votre enfant en temps réel" | 10s |
| 2. Tour des fonctions clés | 3 écrans illustrés | 30s |
| 3. Configuration notifs | Opt-in détaillé | 30s |
| 4. Premier usage guidé | Bulles contextuelles | au fil |

Tunnel < 2 min total.

## 11. Anti-patterns interdits

- ❌ Pages avec > 3 niveaux de navigation
- ❌ Formulaires > 7 champs sans découpe en étapes
- ❌ Pop-ups marketing / promotion
- ❌ Notifs en dehors des heures 06h-21h
- ❌ Texte > 60 caractères / ligne (lisibilité)
- ❌ Animations > 500ms sur actions courantes
- ❌ Couleurs informatives sans label texte

## 12. Tests UX

- Tests utilisateurs : 5 parents par cycle de release (Nielsen)
- A/B tests : sur flow critiques (onboarding, lecture alerte)
- SUS : ≥ 70 cible
- NPS : ≥ +30 cible
- Heatmaps : sur 3 écrans principaux

## Liens

- [DESIGN_SYSTEM](DESIGN_SYSTEM.md)
- [REGLES_UX_UI_PAR_ROLE](REGLES_UX_UI_PAR_ROLE.md)
- [ACCESSIBILITE_WCAG](ACCESSIBILITE_WCAG.md)
- [Personas](../03-personas-parcours/INDEX.md)
- [KPI_PRODUIT](../09-kpi-pilotage/KPI_PRODUIT.md)
