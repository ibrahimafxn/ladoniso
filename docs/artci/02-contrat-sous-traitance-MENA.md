---
id: ARTCI-SOUSTRAITANCE-001
titre: Contrat de sous-traitance — protection des données (MENA ↔ ADAMA SYSTEMS)
version: 0.1 (trame à valider par les conseils juridiques des parties)
date: 2026-06-25
référence: loi n°2013-450 du 19 juin 2013
scénario: Pilote MENA — RT = MENA ; Sous-traitant = ADAMA SYSTEMS
---

# Contrat de sous-traitance relatif à la protection des données — Doniso

> Trame d'annexe « protection des données » à la convention de pilote MENA. Encadre les obligations
> d'ADAMA SYSTEMS (sous-traitant) agissant pour le compte du MENA (responsable de traitement).
> À faire viser par les conseils juridiques des deux parties.

## 1. Parties

- **Responsable de traitement (RT)** : Ministère de l'Éducation Nationale et de l'Alphabétisation (MENA).
- **Sous-traitant (ST)** : ADAMA SYSTEMS, éditeur de la solution Doniso.

## 2. Objet

Définir les conditions dans lesquelles le ST traite, pour le compte et sur instructions documentées du RT,
les données à caractère personnel nécessaires au pilote Doniso (gestion scolaire, communication école-famille,
production de données de pilotage).

## 3. Périmètre du traitement

- **Finalités** : strictement celles définies par le RT (cf. convention de pilote). Aucune réutilisation à d'autres fins.
- **Catégories de personnes** : élèves (mineurs), responsables légaux, personnels, inspecteurs.
- **Catégories de données** : identité, scolarité, présences, évaluations, communication ; données sensibles (santé/PAI, n° identification national) sous mesures renforcées.
- **Durée** : durée du pilote, puis réversibilité (cf. §9).

## 4. Obligations du sous-traitant

Le ST s'engage à :

1. **Traiter sur instructions** documentées du RT uniquement ; alerter le RT si une instruction lui paraît contraire à la loi 2013-450.
2. **Confidentialité** : astreindre toute personne habilitée à un engagement de confidentialité.
3. **Sécurité** (mesures techniques) : chiffrement AES-256-GCM des données sensibles au repos, TLS en transit, RBAC, MFA pour rôles privilégiés, cloisonnement multi-tenant (TenantGuard), journalisation des accès, sauvegardes chiffrées et testées (cf. dossier section 9).
4. **Hébergement souverain** : héberger les données en Côte d'Ivoire / zone CEDEAO, sans transfert hors CEDEAO sans autorisation préalable écrite du RT et de l'ARTCI.
5. **Sous-traitance ultérieure** : ne recourir à un autre sous-traitant (ex. hébergeur) qu'avec autorisation écrite préalable du RT et en lui imposant les mêmes obligations.
6. **Assistance au RT** : aider à répondre aux demandes d'exercice des droits, aux AIPD et aux notifications de violations.
7. **Violations** : notifier le RT **sans délai** après avoir eu connaissance d'une violation (procédure 72h — cf. `docs/product/10-conformite/PROCEDURE_VIOLATIONS_72H.md`).
8. **Registre** : tenir le registre des catégories de traitements effectués pour le compte du RT.
9. **Auditabilité** : mettre à disposition du RT (ou d'un auditeur mandaté) les informations nécessaires au contrôle de conformité.

## 5. Obligations du responsable de traitement

- Fournir des instructions licites et documentées.
- Réaliser/valider l'autorisation préalable ARTCI et porter le dépôt.
- Informer les personnes concernées et recueillir les consentements requis (mineurs, santé, image).

## 6. Droits des personnes concernées

Le ST met à disposition les fonctionnalités techniques (accès, rectification, opposition, effacement, export)
permettant au RT de répondre dans les délais légaux.

## 7. Localisation et transfert

Données et sauvegardes localisées en Côte d'Ivoire / zone CEDEAO. **Aucun transfert hors CEDEAO** sans cadre juridique approprié et accord préalable.

## 8. Sécurité et violations

Le ST applique la procédure de violations 72h, tient le registre des violations et coopère à toute notification ARTCI / personnes.

## 9. Réversibilité et fin de contrat

Au terme du pilote, au choix du RT : **restitution** de l'intégralité des données dans un format exploitable,
puis **suppression ou anonymisation** de toutes les copies (y compris sauvegardes), avec **attestation de destruction**.

## 10. Responsabilité et durée

- Durée alignée sur la convention de pilote.
- Responsabilités selon la loi 2013-450 ; clauses de pénalité et d'assurance `<< à cadrer >>`.

## 11. Signatures

Pour le MENA (RT) : `<< nom, qualité, date, signature >>`
Pour ADAMA SYSTEMS (ST) : `<< nom, qualité, date, signature >>`

> Lien : [00-DOSSIER-AUTORISATION-ARTCI.md](00-DOSSIER-AUTORISATION-ARTCI.md) · [dossier-conformite-artci](../../ministere/dossier-conformite-artci.md)
