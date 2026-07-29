---
id: JUSTIFICATIF-AUDIT-CODEX-2026-07-29
titre: Justificatif d'audit interne assiste par Codex
date: 2026-07-29
version: 1.1
statut: Pret a joindre au dossier ARTCI
---

# Justificatif d'audit interne assiste par Codex

**Projet audite :** Doniso - espace numerique de travail scolaire
**DPO :** Coulibaly Ibrahima
**Type d'audit :** audit interne de securite et de conformite applicative, assiste par Codex
**Methode :** revue statique du code source, verification documentaire et execution de tests automatises cibles
**Revision analysee :** `1b3d3524f5a5411e64a62efbb812bc683054dfb1`
**Date d'execution :** 29 juillet 2026

## Nature du document

Ce justificatif atteste une revue interne de securite et de conformite applicative, assistee par OpenAI Codex, sous la responsabilite du DPO. Il ne remplace pas une certification externe ni un test d'intrusion independant. Le rapport d'audit detaille est joint separement au dossier.

## Resultat executif

| Indicateur | Resultat |
|---|---|
| Domaines controles | 6 |
| Suites de tests executees | 5 |
| Tests passes | 40 |
| Fichiers documentaires verifies | 255 |

Les controles executes n'ont pas releve de blocage technique restant sur les points verifies : cloisonnement multi-tenant, journalisation, sauvegardes, notification des violations, politique de mot de passe et coherence documentaire.

## Controles realises

| Domaine | Verification | Resultat |
|---|---|---|
| Cloisonnement multi-tenant | Routes soumises au perimetre ecole, garde tenant, prevention des acces inter-etablissements | Conforme |
| Journalisation des acces | Audit interceptor, actions sensibles, chaine de hachage des journaux | Conforme |
| Notification des violations | Registre technique d'incident, echeance ARTCI 72h, alerte et escalade | Conforme |
| Sauvegardes et restauration | Sauvegarde applicative, manifeste, controle de restauration et tracabilite | Conforme |
| Politique de mot de passe | Regles de robustesse et tests associes | Conforme |
| Documentation conformite | Liens internes, references ADR, frontmatter et coherence produit | Conforme |

## Preuves d'execution

```bash
node --experimental-strip-types scripts/docs/check-docs-coherence.ts
```

Resultat : 255 fichiers Markdown analyses, aucune incoherence detectee.

```bash
npm test -- tenant-route-coverage audit.interceptor logs.service.audit-chain backup.service breach-notification strong-password
```

Resultat : 5 suites passees, 40 tests passes, 0 snapshot.

## Elements importants pour l'ARTCI

| Exigence attendue | Element Doniso |
|---|---|
| Confidentialite des donnees personnelles | RBAC, TenantGuard, cloisonnement ecole par ecole, acces limites par role et perimetre |
| Tracabilite des acces et actions sensibles | Journal d'audit applicatif, actions sensibles capturees, chaine de hachage |
| Disponibilite et integrite | Sauvegardes, manifeste, test de restauration, journalisation backup |
| Gestion des incidents | Module de notification des violations avec echeance ARTCI 72h et escalade automatique |
| Authentification securisee | Mots de passe haches, politique de robustesse, MFA pour roles sensibles |
| Responsabilite documentaire | Referentiel conformite : ARTCI, RGPD, PSSI, procedure violations, charte donnees |

## Pieces associees

| Piece | Role |
|---|---|
| Rapport d'audit de securite interne | Detail des constats, correctifs et limites |
| Politique de confidentialite | Information des personnes concernees et droits applicables |
| Procedure de notification des violations | Cadre de reaction et notification ARTCI |
| Politique de securite | Mesures techniques et organisationnelles |
| CGU, CGV, fiche de consentement | Encadrement utilisateur, commercial et consentement |

## Reserve

L'audit interne assiste par Codex couvre les elements verifiables depuis le depot et les tests automatises executes localement. Il doit etre complete, lorsque l'environnement de production souverain sera stabilise, par un audit externe ou un test d'intrusion independant portant sur l'infrastructure, le reseau, la configuration serveur et les procedures operationnelles.

## Conclusion

Au vu des controles executes le 29 juillet 2026, les dispositifs de cloisonnement, journalisation, sauvegarde, notification de violation, controle de mot de passe et coherence documentaire sont operationnels et couverts par des tests automatises. Ce justificatif peut etre joint au champ "justificatif(s) pour l'audit realise" du formulaire Certinum APDP.
