# ADR 0003 — Hébergement souverain en Côte d'Ivoire

Statut : proposé (décision finale en attente d'arbitrage DSI/PO).
Date : 2026-05-31.
Sprint : V2-S1 (V2-S1-05, volet documentaire uniquement).
Ticket lié : V2-52 (sécurité renforcée bout-à-bout — validation hébergement souverain CI).

> Cet ADR ne déclenche **aucune action d'infrastructure** dans V2-S1. Il documente les options et émet une recommandation. La mise en œuvre fera l'objet d'un ticket dédié (V2-S8 ou ultérieur).

## Contexte

Le MENET-FP et l'ARTCI (loi 2013-450 sur la protection des données à caractère personnel) exigent que les données personnelles des citoyens ivoiriens — a fortiori des données d'enfants mineurs — soient hébergées dans des conditions garantissant la souveraineté nationale. Pour une plateforme à vocation nationale comme Donisô, l'hébergement souverain en Côte d'Ivoire est un prérequis institutionnel pour répondre à un marché public ou conventionner avec le Ministère.

Donisô doit donc trancher sa cible d'hébergement de production.

## Critères de décision

| Critère | Poids | Justification |
|---------|-------|---------------|
| Conformité ARTCI / souveraineté | Élevé | Prérequis légal et institutionnel non négociable. |
| Latence depuis Abidjan / intérieur | Élevé | UX mobile-first sur réseau parfois faible. |
| SLA / disponibilité | Élevé | Plateforme nationale, usage quotidien des écoles. |
| Coût total (CAPEX + OPEX) | Moyen | Modèle économique SaaS à préserver. |
| Maturité opérationnelle (support, astreinte) | Moyen | Capacité à exploiter en production 24/7. |
| Réversibilité / portabilité | Moyen | Éviter le verrouillage fournisseur. |

## Options évaluées

### Option A — Data center souverain national (VITIB / opérateur agréé CI)

- ✅ Souveraineté maximale, données physiquement en CI.
- ✅ Argument institutionnel fort pour le Ministère.
- ⚠️ Maturité cloud variable (IaaS parfois limité, automatisation à vérifier).
- ⚠️ SLA et astreinte à contractualiser précisément.
- ⚠️ Coût et délai de provisionnement potentiellement élevés.

### Option B — Cloud international avec région/zone africaine + clauses de localisation

- ✅ Maturité opérationnelle élevée (automatisation, SLA standardisés).
- ✅ Provisionnement rapide.
- ❌ Souveraineté juridique discutable (droit extraterritorial du fournisseur).
- ❌ Risque institutionnel : peut ne pas satisfaire l'exigence ARTCI de souveraineté stricte.

### Option C — Hybride : production souveraine CI (Option A) + sauvegardes chiffrées hors-site

- ✅ Concilie souveraineté (production en CI) et résilience (backup externe chiffré).
- ✅ Réversibilité améliorée.
- ⚠️ Complexité opérationnelle accrue (deux environnements à gérer).
- ⚠️ Les sauvegardes hors-site doivent rester chiffrées et conformes (clés détenues en CI).

## Recommandation

**Option C (hybride) à terme, avec démarrage sur Option A** si la maturité de l'opérateur souverain est confirmée par un POC.

Justification :

- L'Option A seule satisfait la souveraineté mais expose à un risque de résilience si l'opérateur national a un SLA insuffisant.
- L'Option B seule est disqualifiée par l'exigence de souveraineté stricte attendue par le Ministère/ARTCI.
- L'Option C protège les données en production sur le sol ivoirien tout en garantissant un plan de reprise, à condition que les clés de chiffrement des sauvegardes restent sous contrôle national.

## Prochaines étapes (hors V2-S1)

1. POC technique sur un opérateur souverain CI : provisionnement, automatisation, mesure de latence Abidjan + intérieur.
2. Contractualisation SLA et astreinte.
3. Définir la stratégie de sauvegarde chiffrée hors-site (clés en CI, rotation, test de restauration).
4. Validation juridique ARTCI de l'architecture retenue.
5. Plan de migration depuis l'environnement de développement actuel.

## Conséquences

- Tant que cette décision n'est pas exécutée, Donisô ne doit pas se prévaloir d'une conformité hébergement souverain auprès du Ministère.
- L'architecture applicative (Docker Compose, Vault, MongoDB, MinIO) reste portable et ne préjuge pas du choix d'hébergeur — la réversibilité est préservée au niveau code.

## Liens

- Plan V2-S1 : `docs/PLAN_EXECUTION_V2_S1.md`
- Audit hashing : `docs/SECURITE_HASHING_MDP.md`
- ADR immuabilité audit : `docs/adr/0001-audit-immuabilite.md`
