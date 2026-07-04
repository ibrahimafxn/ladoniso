---
id: AIPD-011
titre: AIPD — Alerte précoce du décrochage (EWS, T-011)
version: 0.1 (DRAFT à valider DPO + RT)
date: 2026-06-27
méthodologie: CNIL (4 étapes) — art. 35 RGPD / loi 2013-450 (profilage de mineurs)
owner: DPO
statut: À VALIDER
---

# AIPD-011 — Alerte précoce du décrochage scolaire (EWS)

> AIPD requise : **profilage** d'élèves **mineurs** à partir de signaux pouvant révéler des
> situations sociales sensibles (impayés, vulnérabilités). Traitement d'aide à la décision —
> aucune décision automatisée. Voir traitement `EWS_DECROCHAGE` du [registre IA](../../../../backend/src/registre-ia/registre-ia.service.ts) et [US-IA-11](../../04-backlog/user-stories/US-IA-11-ews-decrochage-dob-connect.md).

## 1. Contexte

**Finalité** : repérer précocement les élèves à risque de décrochage (préscolaire → lycée) pour déclencher un accompagnement humain par la direction. Prolonge le dispositif national DOB Connect (secondaire).

**Base légale** : mission d'intérêt public de lutte contre le décrochage scolaire (MENA) ; intérêt de l'élève.

**Données** : présences/absences (agrégées), moyennes et tendance des résultats (agrégées), nombre de frais impayés (signal socio-économique, agrégé), marqueurs de vulnérabilité déclarés (orphelin, déplacé, réfugié, handicap).

**Personnes concernées** : élèves mineurs scolarisés dans l'établissement.

**Destinataires** : direction de l'établissement (cloisonnement multi-tenant). Transmission DOB Connect **pseudonymisée** (secondaire), subordonnée à une base légale.

**Support** : calcul **déterministe** côté serveur, hébergement souverain CI ; aucun appel externe ; aucune donnée nominative dans le score consolidé national.

### Évaluation de la conformité aux principes

| Principe | État | Commentaire |
|---|---|---|
| Licéité (mission d'intérêt public) | ✅ | Lutte contre le décrochage, mandat MENA |
| Minimisation | ⚠️ | Signaux socio-éco (impayés) et vulnérabilités à justifier ; revue de pertinence requise |
| Limitation des finalités | ✅ | Aide à la décision uniquement ; pas de sanction automatisée |
| Transparence | ✅ | Score 100 % explicable (facteurs contributifs) ; fiche au registre IA |
| Humain dans la boucle | ✅ | La direction valide et décide de l'accompagnement |
| Sécurité / cloisonnement | ✅ | RBAC + TenantGuard + journalisation |
| Transfert (DOB Connect) | ⚠️ | Pseudonymisé ; base légale du transfert nominatif à formaliser |

## 2. Risques

### Risque 1 — Stigmatisation / décision défavorable fondée sur le profilage
- **Sources** : mauvais usage d'une alerte par un acteur ; biais d'interprétation.
- **Menaces** : orientation/sanction d'un élève sur la seule base du score.
- **Impacts** : atteinte aux droits de l'enfant, discrimination.
- **Mesures** : aucune décision automatisée ; score explicable ; formation des directions ; mention « aide à la décision » dans l'UI ; pas d'exposition du score aux familles.

### Risque 2 — Détournement du signal socio-économique (impayés)
- **Sources** : interne.
- **Menaces** : usage du signal impayés à des fins de recouvrement plutôt que d'accompagnement.
- **Impacts** : détournement de finalité.
- **Mesures** : finalité limitée documentée ; revue de minimisation (pondération du signal) ; audit d'accès.

### Risque 3 — Ré-identification via transfert DOB Connect
- **Sources** : externe (interopérabilité).
- **Menaces** : recoupement permettant la ré-identification.
- **Mesures** : payload pseudonymisé (référence technique, pas de nom) ; transfert nominatif subordonné à une base légale ; convention d'échange à signer.

## 3. Mesures retenues (synthèse)

- Traitement **déterministe et explicable** (pas d'apprentissage statistique opaque) — voir `ews-scorer.ts`.
- **Humain décisionnaire** systématique ; pas de mesure individuelle automatique.
- Cloisonnement **multi-tenant** + **RBAC** + **journalisation** des accès.
- **Pseudonymisation** des transferts DOB Connect ; base légale à formaliser avant transmission nominative.
- Inscription au **registre IA** (US-SEC-05) avec finalité, données, logique, opt-out.

## 4. Conclusion

Traitement **proportionné** sous réserve de : (a) revue de minimisation des signaux socio-économiques et de vulnérabilité ; (b) formalisation de la base légale du transfert DOB Connect ; (c) validation DPO + responsable de traitement. Avis favorable conditionné à ces actions.
