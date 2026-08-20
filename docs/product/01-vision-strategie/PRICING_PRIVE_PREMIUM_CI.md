---
id: PRICING_PRIVE_PREMIUM_CI
titre: Analyse de tarification par élève — segment écoles privées premium (Côte d'Ivoire)
version: 1.0
date: 2026-07-19
owner: PO
statut: Proposition — à valider Sponsor + COPIL (décision n°4 du registre)
référentiels: [BUSINESS_MODEL.md, BENCHMARK_CONCURRENCE.md]
---

# 💎 Tarification par élève — écoles privées premium (CI)

## TL;DR

Au vu du périmètre fonctionnel réel du produit (7 blocs de valeur, dont trois qu'aucun
concurrent local ne combine : recouvrement Mobile Money, carnet numérique TPS→Tle et
conformité ARTCI native), une école privée premium ivoirienne peut soutenir un tarif de
**10 000 à 15 000 FCFA par élève et par an**, avec un plancher de viabilité vers
6 000 FCFA et un plafond vers 25 000 FCFA pour les écoles internationales. C'est environ
**1 % des frais de scolarité** du segment — un niveau que les directions refacturent
classiquement aux parents en « frais numériques ».

À titre de comparaison, la tarification actuellement codée
(`backend/src/subscriptions/subscription.schema.ts` : plans Standard 15 000 /
Premium 25 000 XOF **par mois et par école**, durée mensuelle confirmée dans
`subscriptions.service.ts`) valorise une école premium de 600 élèves à
300 000 FCFA/an, soit **500 FCFA/élève/an** — un ordre de grandeur en dessous de la
valeur livrée sur ce segment.

---

## 1. Ce que le produit livre réellement (inventaire des modules)

Balayage des ~60 modules backend et ~80 features frontend, regroupés en blocs de
valeur, avec le consentement à payer qu'ils déclenchent chez un directeur d'école
premium :

| Bloc de valeur | Modules constatés | Pourquoi ça paie |
|---|---|---|
| **Recouvrement & finance** | frais, paiements Mobile Money (CinetPay), factures PDF, relances, cantine + historique parent | ROI directement mesurable : +1 point de recouvrement sur une scolarité de 1,5 M = 15 000 FCFA/élève, soit le prix de l'abonnement à lui seul |
| **Expérience parent premium** | parent-dashboard, timeline, messages, galerie partagée, post du jour, aide à la maison, assistant IA parent, notifications/SMS | Argument de standing : le parent qui paie 1–2,5 M attend ce niveau de service ; un élève retenu = 100 à 150 abonnements financés |
| **Pédagogie & évaluation** | évaluations, acquis/compétences, bulletins (trimestre, export PDF officiel), carnet numérique TPS→Tle, portfolio, passeport élève, radar de classe | Continuité de cursus = rétention inter-cycles, l'obsession des groupes scolaires privés |
| **Vie scolaire quotidienne** | présences/pointage, emploi du temps, agenda, suivi journalier, météo école, gestion sorties, santé | Économise l'équivalent d'un poste administratif (150–250 K FCFA/mois en CI) |
| **Pilotage direction** | dashboard, EWS (alertes précoces), pilotage, stats, connecteur SIGE | Décharge la direction du reporting MENA |
| **Conformité & souveraineté** | consentements, DSAR, data-residency, registre IA, MFA, purge, mes-droits | Les écoles premium traitant des données d'enfants sont en régime d'**autorisation** ARTCI : la plateforme porte la conformité à leur place — différenciateur quasi impossible à répliquer localement |
| **Onboarding & administration** | inscriptions/réinscriptions, imports élèves/enseignants, annuaire, multi-sections, config école | Réduit le coût de bascule, donc la friction commerciale |

Aucun acteur du marché ivoirien ne couvre l'ensemble — cohérent avec le constat du
BENCHMARK_CONCURRENCE (« aucun concurrent ne combine souveraineté + adaptation CI +
couverture complète »).

---

## 2. Construction de la fourchette de prix

### 2.1 Ancrage par la scolarité (approche % du panier)

Le segment « privé premium » ivoirien (Cours Sévigné, La Farandole, groupes
confessionnels haut de gamme, bilingues d'Abidjan) facture grosso modo
**800 K – 2,5 M FCFA/an** ; les internationales (Blaise Pascal, ICS) **2,5 – 7 M**.
La norme empirique pour un outil numérique refacturable aux parents est
**0,5 à 1,5 % de la scolarité**, soit **5 000 – 25 000 FCFA/élève/an** selon la
sous-gamme.

> ⚠️ Ces montants de scolarité sont des ordres de grandeur (connaissance marché),
> à confirmer en entretien — c'est le paramètre le plus sensible du modèle.

### 2.2 Ancrage concurrentiel

| Référence | Prix indicatif / élève / an | Périmètre |
|---|---|---|
| Pronote (établissements FR, homologués AEFE en CI) | ~1–3 € (650–2 000 FCFA) | Vie scolaire, notes — ni Mobile Money, ni SMS, ni ARTCI |
| Apps communication parentale premium (Klassroom, Toddle) | 5–20 USD | Communication parents uniquement |
| Solutions locales SMS-notes | 1 000–5 000 FCFA | Périmètre très étroit |
| **Doniso (positionnement)** | **au-dessus du local, bas de l'international** | 7 blocs de valeur |

### 2.3 Plancher de coût

Coût marginal par élève et par an :

- SMS : ~10–15 FCFA/message ; scénario SMS-intensif (8 SMS/mois × 9 mois) ≈ **1 000 FCFA/an**
- Hébergement souverain + support : ≈ **500–1 000 FCFA/an** à l'échelle

→ Sous **~3 000 FCFA/élève/an**, la marge ne finance plus le support premium.
→ À **10 000 FCFA**, la marge brute dépasse **75 %**.

### 2.4 Test d'acceptabilité côté parent (si refacturation)

12 000 FCFA/an = **1 000 FCFA/mois**, soit deux forfaits data journaliers Orange.
Invisible dans un panier de scolarité premium.

---

## 3. Grille recommandée — segment privé premium

| Palier | Prix / élève / an | Cible |
|---|---|---|
| Plancher (négociation, gros volumes) | 6 000 FCFA | Groupes scolaires > 1 500 élèves |
| **Cible** | **10 000 – 12 000 FCFA** | École premium type, 300–800 élèves |
| Haut de gamme | 15 000 FCFA | Écoles bilingues, forte demande parents |
| Plafond | 20 000 – 25 000 FCFA | Internationales (avec SLA et support dédiés) |

**Modalités :**

- **Minimum de facturation par école** (ex. 1,5 M FCFA/an, soit ~150 élèves au tarif
  cible) pour protéger le coût de service.
- **Facturation annuelle à la rentrée** — cycle de trésorerie des écoles privées,
  à cheval sur l'encaissement des inscriptions de septembre.

**Impact vs pricing actuel :** école de 600 élèves au tarif cible = **6 M FCFA/an**,
contre 300 K/an dans le pricing codé — un **multiple de 20**.

**Cohérence avec le modèle D (BUSINESS_MODEL.md) :** cela ne remet pas en cause le
modèle mixte — l'objection éthique du freemium vise les écoles *publiques*. Il s'agit
d'ajouter une référence commerciale « privé premium par élève » à côté de la cotisation
par école, alimentant la ligne « cotisation écoles privées pleine, proportionnelle à la
taille » déjà prévue au modèle D.

**Impact technique :** le schéma `Subscription` actuel (montant fixe mensuel par école)
devra évoluer vers `montant = effectif × tarif` avec période annuelle.

---

## 4. Comment fiabiliser le chiffre

La fourchette repose sur des ancrages de marché, pas encore sur de la donnée primaire.
Avant d'acter la décision n°4 du registre (« tarification cotisation écoles », owner
Sponsor + COPIL) :

1. **Van Westendorp auprès de 12–15 directeurs/fondateurs** du segment à Abidjan
   (Cocody, Riviera, Marcory), démo à l'appui sur les trois blocs à ROI direct :
   recouvrement, expérience parent, carnet numérique. Objectif : trancher entre
   8 000 et 15 000 FCFA.
2. **Pilote payant rentrée 2026-2027** avec 2–3 écoles à tarif fondateur
   (–50 % la première année contre étude de cas).

---

## 5. Liens

- [BUSINESS_MODEL](BUSINESS_MODEL.md) — modèles économiques candidats, structure de coûts
- [BENCHMARK_CONCURRENCE](BENCHMARK_CONCURRENCE.md) — paysage concurrentiel
- [REGISTRE_DECISIONS](../00-pilotage-projet/REGISTRE_DECISIONS.md) — décision n°4
