---
id: CONTRAINTES
titre: Contraintes projet, techniques, métier
version: 1.0
date: 2026-05-28
owner: PO + CdP
---

# 🚧 Contraintes

> Identifiant : `C-<TYPE>-<NN>`. Chaque contrainte est non-négociable sauf décision explicite COPIL.

## C-LEG — Contraintes légales / réglementaires

| ID | Contrainte | Source | Impact |
|----|-----------|--------|--------|
| C-LEG-01 | Récépissé ARTCI obligatoire avant mise en production publique | Loi 2013-450 CI | Bloque go-live R1.0 sans dépôt |
| C-LEG-02 | Hébergement données scolaires nominatives en Côte d'Ivoire | Souveraineté nationale | Choix hébergeur CI |
| C-LEG-03 | Conservation logs : 1 an min, données scolaires 10 ans | Réglementation éducative | Backup + archivage |
| C-LEG-04 | Consentement parental pour mineurs (art. 8 RGPD-like) | Loi 2013-450 | UI consentement obligatoire |
| C-LEG-05 | Mentions légales en français accessibles | Loi 2013-450 | Footer obligatoire |
| C-LEG-06 | Notification ARTCI sous 72h en cas violation | Loi 2013-450 | Procédure incident |
| C-LEG-07 | Bulletins reconnus officiellement uniquement si format DECO | DECO | Module bulletins respecte spec |
| C-LEG-08 | Données SIGE : format DPS imposé | MENET-FP / DPS | Export conforme spec |
| C-LEG-09 | Pas de profilage commercial des mineurs | RGPD art. 22 + Loi 2013-450 | Interdit par design |
| C-LEG-10 | Audit conformité annuel | ARTCI | Budget + planning |

## C-TEC — Contraintes techniques

| ID | Contrainte | Source | Impact |
|----|-----------|--------|--------|
| C-TEC-01 | Stack imposée : NestJS (back) + Angular (front) | Décision D-002 | Voir [ADR-002](../06-conception/adr/) |
| C-TEC-02 | MongoDB + `ecoleId` multi-tenant | Décision D-001 | Voir [ADR-001](../06-conception/adr/ADR-001-mongodb-multitenant.md) |
| C-TEC-03 | JWT natif (pas Keycloak) | Décision D-003 | Voir ADR-003 (à rédiger) |
| C-TEC-04 | TenantGuard NestJS systématique | R-007 + EF-MT-02 | Code review obligatoire |
| C-TEC-05 | Tests E2E cross-tenant bloquants CI | R-007 | Suite `cross-tenant-matrix` |
| C-TEC-06 | Stockage objet : MinIO (souverain) ou R2 | Décision D-004 | Voir ADR-004 (à rédiger) |
| C-TEC-07 | PWA-first, Capacitor en option | Mobile-first user (mémoire) | Pas de natif pur prioritaire |
| C-TEC-08 | TLS 1.3 obligatoire | Sécurité | Cert Let's Encrypt + auto-renew |
| C-TEC-09 | Conteneurisation Docker | OPS | Tous services en image |
| C-TEC-10 | OpenAPI 3.0 pour toutes API publiques (SIGE inclus) | Interop | Génération swagger |

## C-PERF — Contraintes performance

| ID | Contrainte | Source | Impact |
|----|-----------|--------|--------|
| C-PERF-01 | p95 < 500ms API | NFR-PERF | k6 + Grafana |
| C-PERF-02 | TTI mobile 3G < 3s | Mobile-first | Lighthouse |
| C-PERF-03 | Bundle initial < 250 KB gzip | Mobile 3G | Webpack budgets |
| C-PERF-04 | Capacité : 5 000 RPS pic rentrée | Réalisme national | Load testing |
| C-PERF-05 | 16 000 écoles à terme | Vision MENET | Sharding préparé |

## C-DISP — Contraintes disponibilité

| ID | Contrainte | Source | Impact |
|----|-----------|--------|--------|
| C-DISP-01 | SLO 99,5% sur 30 jours | NFR-DISP | Monitoring + redondance |
| C-DISP-02 | RTO < 4h | PRA | Backup + procédure |
| C-DISP-03 | RPO < 24h | Backup nightly | Pas plus de 1j de perte |
| C-DISP-04 | Maintenance planifiée : fenêtre nuit (00h-04h CI) | Usage école | Communication 7j avant |
| C-DISP-05 | Pas d'arrêt en période rentrée/fin année | Cycle scolaire | Roadmap respecte cycles |

## C-CI — Contraintes contexte CI / Afrique

| ID | Contrainte | Source | Impact |
|----|-----------|--------|--------|
| C-CI-01 | Connexion 3G dominante (4G urbaine, 2G rural) | Réalité réseau CI | Mode offline-first |
| C-CI-02 | Smartphones Android entrée de gamme (Tecno, Itel, Infinix) | Parc parents | Tests devices low-end |
| C-CI-03 | Parents partiellement illettrés | Démographie | Audio + icônes + 2 langues |
| C-CI-04 | Multiples langues : français + langues locales | CI | i18n + audio (R2.0) |
| C-CI-05 | Mobile Money dominant (CB rare) | Réalité financière | Wave / Orange / MTN |
| C-CI-06 | Coût data parent élevé | Pouvoir achat | App légère + WiFi école |
| C-CI-07 | Coupures électricité fréquentes | Infra | Mode offline + sync |
| C-CI-08 | Calendrier scolaire CI strict | MENET | Sync calendrier officiel |
| C-CI-09 | Sensibilité culturelle (image enfants) | Société CI | Consentement renforcé |

## C-PROJ — Contraintes projet

| ID | Contrainte | Source | Impact |
|----|-----------|--------|--------|
| C-PROJ-01 | Budget initial limité (pré-pilote) | Sponsor | Choix open-source + perso |
| C-PROJ-02 | Équipe réduite (< 10 ETP) | Réalité ressources | Priorisation rigoureuse |
| C-PROJ-03 | Délai pilote : rentrée scolaire 2026-2027 | Politique | R1.0 livré 2026-09 |
| C-PROJ-04 | Validation MENET-FP requise pour officialisation | Politique | Co-construction sponsor |
| C-PROJ-05 | École pilote unique en 2026 (Yamoussoukro) | Mandat | Tests focus |
| C-PROJ-06 | Pas de marketing grand public avant officialisation | Politique | Communication maîtrisée |
| C-PROJ-07 | Open-source possible (à arbitrer Sponsor) | Stratégie | Licence à choisir |

## C-INTEROP — Contraintes interopérabilité

| ID | Contrainte | Source | Impact |
|----|-----------|--------|--------|
| C-INTEROP-01 | API SIGE conforme spec DPS | DPS | Schéma imposé |
| C-INTEROP-02 | Format bulletin DECO | DECO | Maquette validée |
| C-INTEROP-03 | Code école = code MENET officiel | DPS | Référentiel obligatoire |
| C-INTEROP-04 | Matricule élève unique national | DECO | Génération conforme |
| C-INTEROP-05 | Calendrier sync officiel | MENET | API ou ICS officiel |

## C-ETH — Contraintes éthiques

| ID | Contrainte | Source | Impact |
|----|-----------|--------|--------|
| C-ETH-01 | Pas de surveillance abusive des enfants | RGPD + éthique | Pas de géoloc continue |
| C-ETH-02 | Humain dans la boucle pour décisions IA | RGPD art. 22 + éthique | Pas de décision auto sur enfant |
| C-ETH-03 | Égalité d'accès (handicap, illettrisme) | Inclusion | WCAG AA + audio + SMS |
| C-ETH-04 | Pas de monétisation des données | Éthique éducative | Modèle financier transparent |
| C-ETH-05 | Pas de notification intrusive nocturne | Bien-être | Heures envoi 06h-21h |
| C-ETH-06 | Pas de stigmatisation absentéisme | Éducation | Alertes mesurées + accompagnement |

## C-ECO — Contraintes économiques

| ID | Contrainte | Source | Impact |
|----|-----------|--------|--------|
| C-ECO-01 | Coût SMS supporté par école (pas parent) | Équité | Budget école inclut SMS |
| C-ECO-02 | Coût data parent minimisé (app légère) | Pouvoir achat | Bundle optim. |
| C-ECO-03 | Pas de coût caché parent | Équité | Transparence |
| C-ECO-04 | Modèle économique pérenne (post-pilote) | Viabilité | À définir avec Sponsor |

## Traçabilité

Toute contrainte se traduit par :
- Une exigence (EF ou NFR)
- Un test
- Un suivi (KPI)

| Contrainte | EF/NFR | Test |
|-----------|--------|------|
| C-LEG-01 | EF-AUTH + EF-SEC | Audit ARTCI |
| C-PERF-01 | NFR-PERF-01 | TC-NFR-PERF-01 |
| C-CI-01 | NFR-DISP + EF-MOB-04 | TC-MOB-02, TC-MOB-03 |

## Liens

- [EXIGENCES_FONCTIONNELLES](EXIGENCES_FONCTIONNELLES.md)
- [EXIGENCES_NON_FONCTIONNELLES](EXIGENCES_NON_FONCTIONNELLES.md)
- [REGLES_DE_GESTION](REGLES_DE_GESTION.md)
- [CHARTE_PROJET](../00-pilotage-projet/CHARTE_PROJET.md)
- [REGISTRE_DECISIONS](../00-pilotage-projet/REGISTRE_DECISIONS.md)
- [REGISTRE_RISQUES](../00-pilotage-projet/REGISTRE_RISQUES.md)
