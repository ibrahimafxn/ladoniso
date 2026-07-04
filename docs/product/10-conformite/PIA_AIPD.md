---
id: CONFORM-AIPD
titre: Analyses d'Impact relatives à la Protection des Données (AIPD / PIA)
version: 1.0
date: 2026-05-28
référentiels: [RGPD art. 35, CNIL méthodologie, ARTCI]
owner: DPO
statut: À RÉDIGER pour T-001, T-004, T-008
---

# 🧭 AIPD — Analyses d'Impact Protection Données

> Conformément à l'article 35 du RGPD et à la loi 2013-450, une AIPD est obligatoire pour les traitements **« susceptibles d'engendrer un risque élevé pour les droits et libertés »** — c'est le cas pour les **mineurs** (point 9 CNIL liste obligatoire) et les **données de santé**.

## 1. Traitements faisant l'objet d'une AIPD

| ID AIPD | Traitement | Justification AIPD | Statut |
|---------|-----------|-------------------|--------|
| **AIPD-001** | T-001 — Gestion scolarité mineurs | Mineurs + grande échelle + données scolaires sensibles | 🟡 DRAFT → [aipd/AIPD-001](aipd/AIPD-001-scolarite-mineurs.md) |
| **AIPD-004** | T-004 — Photos & journal de vie | Mineurs + images identifiantes | 🟡 DRAFT → [aipd/AIPD-004](aipd/AIPD-004-images-journal-de-vie.md) |
| **AIPD-008** | T-008 — Données santé PAI | Mineurs + données santé (art. 9 RGPD) | 🟡 DRAFT → [aipd/AIPD-008](aipd/AIPD-008-donnees-sante-pai.md) |

## 2. Méthodologie

Suivant méthodologie **CNIL** (4 étapes) :

```
1. Contexte
   ├── Décrire le traitement (finalité, données, supports)
   └── Évaluer la conformité aux principes RGPD
2. Risques
   ├── Identifier les sources de risque (humaines / non humaines)
   ├── Identifier les menaces (accès illégitime, modif. non désirée, disparition)
   └── Évaluer la gravité et la vraisemblance
3. Mesures
   ├── Mesures existantes
   └── Mesures complémentaires nécessaires
4. Validation
   ├── Avis DPO
   ├── Avis personnes concernées (si possible)
   └── Décision RT
```

## 3. Structure type d'une AIPD

```markdown
# AIPD-XXX — Titre du traitement

## 1. Contexte
- Finalité, base légale, données, supports
- Évaluation principes (licéité, minimisation, conservation, droits, info, sécurité)

## 2. Risques
### Risque 1 : Accès illégitime aux données
- Sources : interne, externe
- Menaces : intrusion serveur, vol compte
- Impacts : … (financier, moral, réputation, légal)
- Gravité (1-4) | Vraisemblance (1-4)

### Risque 2 : Modification non désirée
- …

### Risque 3 : Disparition / perte
- …

## 3. Mesures
| Risque | Mesure existante | Mesure complémentaire | Coût | Échéance |
|--------|-----------------|----------------------|------|----------|
| Accès illégitime | MFA, RBAC, chiffrement | Audit accès auto | … | … |

## 4. Cartographie résiduelle des risques
- Avant mesures complémentaires : heatmap
- Après mesures complémentaires : heatmap

## 5. Validation
- Avis DPO : …
- Avis personnes concernées : …
- Décision RT : ☑ Accepté ☐ Refusé ☐ Mesures supplémentaires
- Date révision : …
```

## 4. AIPD-001 (à rédiger) — Gestion scolarité mineurs

**Risques pressentis** (à analyser en détail) :
- Risque d'accès illégitime aux données scolaires d'élèves
- Risque cross-tenant (école A voit école B) — voir R-007
- Risque d'usage détourné des notes/évaluations (stigmatisation)
- Risque de conservation au-delà de la durée légale

**Mesures déjà en place** :
- TenantGuard NestJS
- Chiffrement AES-256 PII
- RBAC 11 rôles
- Matrice E2E cross-tenant
- Audit logs

**Mesures complémentaires identifiées** :
- À analyser dans l'AIPD

## 5. AIPD-004 (à rédiger) — Photos & journal de vie

**Risques pressentis** :
- Diffusion non consentie d'images d'enfants
- Mauvaise révocation de consentement
- Conservation post-départ enfant
- Captures d'écran par tiers

**Mesures déjà en place** :
- Consentement explicite parent obligatoire avant publication
- Marqueur "consentement image" par enfant
- Diffusion limitée à la classe (parents de la classe)

**Mesures complémentaires identifiées** :
- Filigrane discret (lutte contre rediffusion)
- Anti-screenshot (mobile) — limité technique
- Suppression auto à fin scolarité

## 6. AIPD-008 (à rédiger) — Données santé PAI

**Risques pressentis** :
- Accès illégitime à données santé (sensibles art. 9)
- Stigmatisation enfant si fuite
- Non-respect du consentement explicite

**Mesures déjà en place** :
- Consentement explicite écrit responsable légal
- Chiffrement renforcé (clé dédiée)
- Accès strictement limité (médecin scolaire, direction, ATSEM si besoin)
- Audit accès systématique

**Mesures complémentaires identifiées** :
- À analyser dans l'AIPD

## 7. Méthode d'évaluation gravité × vraisemblance (CNIL)

| Échelle | Niveau 1 | Niveau 2 | Niveau 3 | Niveau 4 |
|---------|---------|---------|---------|---------|
| **Gravité** | Négligeable | Limitée | Importante | Maximale |
| **Vraisemblance** | Négligeable | Limitée | Importante | Maximale |

Matrice de criticité :
- Gravité × Vraisemblance ≤ 4 : acceptable
- 5-8 : mesures recommandées
- 9-12 : mesures obligatoires
- 13-16 : refus traitement ou refonte

## 8. Consultation préalable ARTCI

Si après mesures complémentaires, des risques résiduels persistent à un niveau élevé, **consultation préalable ARTCI** obligatoire avant mise en œuvre du traitement (RGPD art. 36).

## 9. Cycle de vie AIPD

- **Création** : avant mise en œuvre du traitement (ou rétroactivement pour Donisô — récépissé ARTCI 2026-10).
- **Révision** : tous les 3 ans, ou à chaque évolution significative.
- **Archivage** : conservation 5 ans après fin du traitement.

## 10. Plan d'action AIPD

| # | Action | Owner | Échéance | Statut |
|---|--------|-------|----------|--------|
| 1 | Rédiger AIPD-001 (scolarité) | DPO + PO | 2026-08-15 | ⚪ |
| 2 | Rédiger AIPD-004 (images) | DPO + PO | 2026-08-31 | ⚪ |
| 3 | Rédiger AIPD-008 (santé) | DPO + médecin conseil | 2026-09-15 | ⚪ |
| 4 | Faire valider AIPD par DPO formel | DPO | 2026-09-30 | ⚪ |
| 5 | Joindre AIPD au dossier ARTCI | DPO | 2026-10-15 | ⚪ |
| 6 | Mettre à jour AIPD si évolution majeure | DPO | continu | — |

## Liens

- [RGPD](RGPD.md)
- [ARTCI](ARTCI.md)
- [POLITIQUE_SECURITE](POLITIQUE_SECURITE.md)
- [REGISTRE_RISQUES](../00-pilotage-projet/REGISTRE_RISQUES.md)
