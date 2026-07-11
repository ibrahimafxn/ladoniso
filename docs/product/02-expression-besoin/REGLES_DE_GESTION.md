---
id: RG
titre: Règles de gestion Donisô
version: 1.0
date: 2026-05-28
owner: PO + Pédagogue conseil
statut: REVIEW
---

# 📜 Règles de gestion

> Identifiant : `RG-<DOMAINE>-<NN>`. Les règles de gestion sont des contraintes métier persistantes qui s'imposent au logiciel.

## RG-EDU — Règles éducatives & calendaires

| ID | Règle | Source |
|----|------|--------|
| RG-EDU-01 | Année scolaire = "YYYY-YYYY+1" (ex: "2025-2026") | MENET-FP |
| RG-EDU-02 | Année scolaire CI commence en septembre, finit en juillet | MENET-FP arrêté annuel |
| RG-EDU-03 | Chaque école possède une année scolaire active configurée (`anneeScolaireActive`) qui sert de valeur par défaut applicative | Produit |
| RG-EDU-04 | Une année scolaire peut être en statut `preparation`, `active`, `cloturee` ou `archivee` | Produit |
| RG-EDU-05 | Une seule année scolaire peut être `active` par école | Produit |
| RG-EDU-06 | Les années `cloturee` et `archivee` restent consultables mais sont verrouillées en écriture hors action direction/admin explicitement auditée | Produit + conformité |
| RG-EDU-07 | Les modules métier conservent `anneeScol` comme clé de filtrage et d'historique | Architecture Donisô |
| RG-EDU-08 | Cycles : Préscolaire, Primaire (6 ans), Collège (4 ans), Lycée (3 ans) | Loi orientation 2015-635 |
| RG-EDU-09 | Niveaux Préscolaire : TPS, PS, MS, GS | MENA-CI |
| RG-EDU-10 | Niveaux Primaire : CP1, CP2, CE1, CE2, CM1, CM2 | MENA-CI |
| RG-EDU-11 | Niveaux Collège : 6ème, 5ème, 4ème, 3ème | MENA-CI |
| RG-EDU-12 | Niveaux Lycée : 2nde, 1ère, Tle | MENA-CI |
| RG-EDU-13 | Notes scolaires : barème /20 (sauf maternelle) | MENA-CI |
| RG-EDU-14 | Bulletins trimestriels (3 trimestres / an) | DECO |
| RG-EDU-15 | Examens : CEPE (CM2), BEPC (3ème), BAC (Terminale) | DECO |
| RG-EDU-16 | Calendrier vacances : Toussaint, Noël, Pâques + grandes vacances | MENET-FP |

## RG-ELV — Règles élèves

| ID | Règle |
|----|------|
| RG-ELV-01 | Un élève appartient à une et une seule classe à un instant T |
| RG-ELV-02 | Un élève a au moins un responsable légal (parent) déclaré |
| RG-ELV-03 | Un élève peut avoir 2 responsables légaux maximum (avec droits égaux par défaut) |
| RG-ELV-04 | L'identifiant scolaire élève (matricule) est unique national |
| RG-ELV-05 | Un élève quittant l'école garde son historique consultable 10 ans |
| RG-ELV-06 | Pas d'inscription multi-écoles simultanée (sauf cas dérogatoire DREN) |
| RG-ELV-07 | Inscription mineur : consentement parent obligatoire (RGPD art. 8) |
| RG-ELV-08 | Élèves > 13 ans : peuvent avoir leur propre compte (consentement éclairé) |

## RG-ENS — Règles enseignants

| ID | Règle |
|----|------|
| RG-ENS-01 | Un enseignant est rattaché à une école principale (ecoleId) |
| RG-ENS-02 | Un enseignant peut intervenir dans plusieurs classes de son école |
| RG-ENS-03 | Cloisonnement : un enseignant ne voit QUE ses classes (cf. mémoire RBAC enseignant) |
| RG-ENS-04 | Un enseignant principal par classe (lien fort) |
| RG-ENS-05 | Affectation matières × classes obligatoire pour calculs bulletins |
| RG-ENS-06 | Désactivation enseignant : ses publications restent visibles (audit) |

## RG-PAR — Règles parents

| ID | Règle |
|----|------|
| RG-PAR-01 | Un parent peut avoir N enfants dans 1 ou plusieurs écoles |
| RG-PAR-02 | Un parent voit UNIQUEMENT les données de SES enfants |
| RG-PAR-03 | Vérification du lien parent-enfant : à l'inscription par direction |
| RG-PAR-04 | Notifications : opt-in par défaut sur alertes critiques (absence) |
| RG-PAR-05 | Notifications : opt-out facile et révocable à tout moment |
| RG-PAR-06 | Consentement image enfant : explicite et révocable |

## RG-DIR — Règles direction

| ID | Règle |
|----|------|
| RG-DIR-01 | Un directeur dirige une école (ecoleId) |
| RG-DIR-02 | Un directeur valide toute publication du journal de vie |
| RG-DIR-03 | Un directeur peut désigner un adjoint (rôle ADMIN_ECOLE) |
| RG-DIR-04 | Un directeur accède à tous les comptes de son école (admin local) |
| RG-DIR-05 | Mutation directeur : transfert formel des droits requis |

## RG-RBAC — Règles d'accès

| ID | Règle |
|----|------|
| RG-RBAC-01 | Principe du moindre privilège systématique |
| RG-RBAC-02 | DREN voit toutes les écoles de SA région |
| RG-RBAC-03 | DGPE voit nationale + restriction "lecture seule" |
| RG-RBAC-04 | DPS voit données SIGE agrégées + bruts (sur demande) |
| RG-RBAC-05 | DISI voit l'infrastructure (pas les données scolaires nominatives) |
| RG-RBAC-06 | MINISTRE voit KPI globaux + drill-down (avec audit log) |
| RG-RBAC-07 | Cloisonnement par section et classe pour les rôles école |

## RG-PRES — Règles présences

| ID | Règle |
|----|------|
| RG-PRES-01 | L'appel est obligatoire chaque demi-journée (M et A-M) |
| RG-PRES-02 | Statuts : P (présent), A (absent), R (retard), J (justifié) |
| RG-PRES-03 | Alerte absence parent : envoyée H+30min après début cours |
| RG-PRES-04 | Justification possible H+24h par le parent (sinon absence non justifiée) |
| RG-PRES-05 | Cumul de 3 absences non justifiées consécutives → alerte direction + IEPP |
| RG-PRES-06 | Présence consolidée par classe → remontée hebdo DPS via API SIGE |
| RG-PRES-07 | QR code élève valable 24h (rotation quotidienne anti-fraude) |
| RG-PRES-08 | Mode hors-ligne : saisie autorisée, sync au retour réseau (last-write-wins par horodatage) |

## RG-NOT — Règles notes & évaluations

| ID | Règle |
|----|------|
| RG-NOT-01 | Notes /20 avec coefficient par matière (selon MENA-CI) |
| RG-NOT-02 | Moyenne trimestrielle = somme(note × coef) / somme(coef) |
| RG-NOT-03 | Maternelle : pas de notes, statuts compétences (Atteint / En cours / Non) |
| RG-NOT-04 | Validation enseignant avant publication parent |
| RG-NOT-05 | Modification post-publication possible par enseignant avec trace audit |
| RG-NOT-06 | Verrouillage notes après validation conseil de classe |
| RG-NOT-07 | Rang : calculé à la classe, optionnel à la section |

## RG-PUB — Règles publications (journal de vie, messages)

| ID | Règle |
|----|------|
| RG-PUB-01 | Toute publication enseignant → workflow validation direction |
| RG-PUB-02 | Publication photo enfant nécessite consentement image vérifié |
| RG-PUB-03 | Diffusion : limitée à la classe (parents de la classe uniquement) |
| RG-PUB-04 | Modération a posteriori possible par direction (retrait) |
| RG-PUB-05 | Délai SLA validation direction : 24h ouvré |
| RG-PUB-06 | Pas de contenu commercial / publicité |

## RG-BULL — Règles bulletins

| ID | Règle |
|----|------|
| RG-BULL-01 | Bulletin = trimestriel (3 / an) ou semestriel (selon cycle) |
| RG-BULL-02 | Génération automatique après validation conseil classe |
| RG-BULL-03 | Format DECO obligatoire pour bulletins officiels |
| RG-BULL-04 | QR code authenticité sur chaque bulletin |
| RG-BULL-05 | Archivage 10 ans minimum |
| RG-BULL-06 | Publication parent : notification envoyée |

## RG-PAY — Règles paiement & cantine

| ID | Règle |
|----|------|
| RG-PAY-01 | Échéancier scolarité fixé par direction école |
| RG-PAY-02 | Devise : XOF (FCFA) exclusivement |
| RG-PAY-03 | Reçu PDF systématique avec QR |
| RG-PAY-04 | Pas de stockage CB côté Donisô (PCI-DSS via prestataire) |
| RG-PAY-05 | Mobile Money : intégration directe Wave / Orange Money / MTN |
| RG-PAY-06 | Impayé > 30j : alerte direction + parent |
| RG-PAY-07 | Pas de blocage automatique d'accès enfant en cas d'impayé |

## RG-DATA — Règles de gestion des données

| ID | Règle |
|----|------|
| RG-DATA-01 | Toute donnée multi-tenant porte `ecoleId` indexé |
| RG-DATA-02 | Soft delete par défaut (champ `deletedAt`) sauf RGPD effacement |
| RG-DATA-03 | Conservation : voir [RGPD](../10-conformite/RGPD.md) §3 |
| RG-DATA-04 | Purge automatique nightly job |
| RG-DATA-05 | Anonymisation possible à la demande |
| RG-DATA-06 | Backups chiffrés rétention 30j/12mois/7ans |

## RG-NOTIF — Règles notifications

| ID | Règle |
|----|------|
| RG-NOTIF-01 | Canal de prédilection parent : push > SMS > email |
| RG-NOTIF-02 | Fallback automatique SMS si push non délivré dans 5 min |
| RG-NOTIF-03 | Heure d'envoi : 06h00 - 21h00 (hors urgences) |
| RG-NOTIF-04 | Tarif SMS pris en charge par l'école (pas par parent) |
| RG-NOTIF-05 | Anti-spam : max 10 notifs / parent / jour |
| RG-NOTIF-06 | Trace de chaque envoi (audit + facturation) |

## Liens

- [EXIGENCES_FONCTIONNELLES](EXIGENCES_FONCTIONNELLES.md)
- [EXIGENCES_NON_FONCTIONNELLES](EXIGENCES_NON_FONCTIONNELLES.md)
- [CONTRAINTES](CONTRAINTES.md)
- [GLOSSAIRE](../GLOSSAIRE.md)
- [DECO_MENA](../10-conformite/DECO_MENA.md)
