---
id: CONFORM-RGPD
titre: Conformité RGPD / Loi 2013-450 (CI)
version: 1.0
date: 2026-05-28
référentiel: [RGPD (UE), Loi 2013-450 (CI)]
owner: DPO
statut: EN COURS — récépissé ARTCI cible 2026-10-31
---

# 🛡️ Conformité RGPD & Loi 2013-450

> Donisô traite des données personnelles de mineurs, ce qui impose des exigences renforcées (RGPD art. 8, équivalent ivoirien). Ce document est le **registre des traitements** et le **plan de mise en conformité**.

## 1. Cadre légal applicable

| Texte | Portée | Articles clés |
|-------|--------|--------------|
| **RGPD (UE) 2016/679** | Référentiel (CI s'en inspire) | art. 4, 6, 8, 13-14, 25, 30, 32, 33-34, 35-36 |
| **Loi ivoirienne 2013-450** | Loi nationale CI sur protection données | Récépissé ARTCI obligatoire |
| **Décrets d'application ARTCI** | Modalités | Voir site ARTCI |
| **Convention 108+ (CoE)** | Standard international | Adhésion CI |
| **Convention de Malabo (UA)** | Cybersécurité Afrique | Ratification CI |

## 2. Acteurs

| Rôle | Personne / structure |
|------|---------------------|
| **Responsable de traitement** | MENET-FP (in fine) — Donisô opère |
| **Sous-traitant** | Donisô (au sens RGPD art. 28) |
| **Délégué à la Protection des Données (DPO)** | à nommer formellement |
| **Personnes concernées** | Élèves (mineurs ++), parents, personnels (enseignants, ATSEM, directeurs) |
| **Autorité de contrôle** | ARTCI |

## 3. Registre des traitements (RGPD art. 30)

| ID | Finalité | Base légale | Catégories données | Personnes concernées | Durée conservation | Destinataires |
|----|---------|------------|-------------------|---------------------|---------------------|---------------|
| **T-001** | Gestion scolarité (présences, notes, compétences) | Mission d'intérêt public (RGPD art. 6.e) | Identité, scolarité, photos (avec consent.) | Élèves | Durée scolarité + 10 ans (archives) | École, parents, DREN, DECO |
| **T-002** | Communication parent-école | Mission service public + Contrat | Identité, contacts | Parents, enseignants | Durée scolarité | École, parents |
| **T-003** | Authentification & journalisation | Intérêt légitime (sécu) | Login, IP, user-agent, timestamp | Tous utilisateurs | 1 an logs accès | RSSI |
| **T-004** | Photos & journal de vie | Consentement explicite (art. 6.a) | Photos enfants | Élèves | Durée scolarité | École, parents classe |
| **T-005** | Alertes absentéisme | Mission service public | Présences + données contact parent | Élèves, parents | 1 an | Direction école, IEPP |
| **T-006** | Statistiques nationales SIGE | Mission service public | Données agrégées + identifiants élèves | Élèves | Conservation DPS | MENET-FP / DPS |
| **T-007** | Notifications push & SMS | Consentement (opt-in) | Token FCM, n° mobile | Parents | Durée scolarité, suppr. à opt-out | Donisô + opérateurs SMS |
| **T-008** | Health PAI (santé, allergies) | Consentement explicite (art. 9.2.a) — donnée sensible | Données santé | Élèves PAI | Durée scolarité | Médecin scolaire, direction, ATSEM |
| **T-009** | Compte parent de suivi d'inscription | Mesures précontractuelles / intérêt légitime école | Identité parent, email, téléphone WhatsApp, dossier rattaché | Parents candidats | Durée d'instruction ; suppression automatique sous 30 jours si dossier refusé/annulé sans enfant inscrit | École |

## 4. Principes RGPD appliqués

### 4.1 Licéité, loyauté, transparence (art. 5.1.a)
- Mentions d'information affichées à l'inscription et accessibles en permanence (footer).
- CGU/charte des traitements en français simple + déclinaisons audio (parents illettrés).

### 4.2 Limitation des finalités (art. 5.1.b)
- Chaque traitement T-XXX a une finalité unique documentée.
- Pas de réutilisation pour publicité, profilage commercial ou usage tiers.

### 4.3 Minimisation (art. 5.1.c)
- Seules les données strictement nécessaires sont collectées.
- Pas de NIP, pas de NPI, pas de données bancaires sauf module paiement (avec partenaire PCI-DSS).
- Pas de géolocalisation enfant en continu (refus).

### 4.4 Exactitude (art. 5.1.d)
- Procédure de mise à jour parent (changement contact, changement classe).
- Vérification annuelle des données par la direction.

### 4.5 Conservation limitée (art. 5.1.e)
- Politique de purge automatique selon durées T-001 à T-008.
- Archivage intermédiaire (5 ans) puis suppression / anonymisation.
- Un compte parent uniquement lié à un dossier d'inscription refusé ou annulé est limité à la consultation de cette décision, puis supprimé sous 30 jours sauf obligation légale, litige ou demande contraire documentée.

### 4.6 Intégrité & confidentialité (art. 5.1.f)
- Chiffrement AES-256-GCM au repos pour PII et données sensibles.
- TLS 1.3 en transit.
- Bcrypt cost 12 pour mots de passe.
- MFA obligatoire pour rôles sensibles (ADMIN, DIRECTEUR, MINISTRE, DREN, DGPE).

### 4.7 Responsabilité (art. 5.2)
- Registre des traitements maintenu (ce document).
- AIPD réalisée pour traitements à risque (T-001, T-004, T-008).
- Logs accès conservés 1 an.
- Audit annuel RSSI.

## 5. Droits des personnes (art. 12-22)

| Droit | Modalité d'exercice | Délai légal | Délai cible Donisô |
|-------|---------------------|-------------|--------------------|
| **Information** | Mentions à l'inscription + portail dédié | À la collecte | Immédiat |
| **Accès** (art. 15) | Espace utilisateur "Mes données" + export | 1 mois | < 7 jours |
| **Rectification** (art. 16) | Espace utilisateur ou demande | 1 mois | < 48h |
| **Effacement** (art. 17) | Demande DPO via formulaire | 1 mois | < 1 mois |
| **Limitation** (art. 18) | Demande DPO | 1 mois | < 1 mois |
| **Portabilité** (art. 20) | Export JSON / CSV de l'espace utilisateur | 1 mois | < 7 jours |
| **Opposition** (art. 21) | Opt-out notifications + opt-out images | Immédiat | Immédiat (toggle) |
| **Pas de décision automatisée** (art. 22) | Pas de décision IA sans humain dans la boucle | — | Garanti par design |

## 6. Données concernant les mineurs (RGPD art. 8)

- **Consentement parental** requis pour tout traitement basé sur le consentement (T-004, T-007, T-008).
- Vérification du lien parent-enfant à l'inscription (école pilote → vérification manuelle par direction).
- Pas de profilage commercial des mineurs (interdiction stricte).
- Information adaptée à l'âge : version simplifiée pour les élèves > 13 ans (autonomes), version parents pour < 13 ans.

## 7. Données sensibles (RGPD art. 9)

Seules **les données de santé (T-008, PAI)** sont traitées. Mesures :
- Consentement explicite et écrit du responsable légal.
- Accès strictement limité (médecin scolaire, direction, ATSEM le cas échéant).
- Chiffrement au repos renforcé.
- Audit d'accès systématique.
- Pas de transfert hors CI.

## 8. Transferts hors CI / UE

- Donisô est **hébergé en Côte d'Ivoire** (objectif souverainté).
- Pas de transfert hors CI pour les données scolaires nominatives.
- Exceptions tolérées (sous-traitants techniques) : FCM (Google), APNs (Apple) — uniquement tokens de notification, pas de PII rattachée.
- Clauses contractuelles types (CCT) avec tout sous-traitant hors CI.

## 9. Sécurité (RGPD art. 32)

Voir [POLITIQUE_SECURITE](POLITIQUE_SECURITE.md) (à créer) et [ARTCI](ARTCI.md). Mesures clés :
- Chiffrement au repos & en transit
- MFA rôles sensibles
- RBAC strict + TenantGuard
- Audit logs 1 an
- Backups quotidiens + restore test trimestriel
- Tests intrusion annuels par tiers

## 10. Violation de données (art. 33-34)

### Procédure incident
1. **Détection** → log + alerte
2. **Qualification** sous 4h (DPO + RSSI + Lead Dev)
3. **Notification ARTCI** sous 72h si violation confirmée
4. **Notification personnes concernées** si risque élevé (sans délai)
5. **Post-mortem** sous 1 semaine
6. **Plan correction** sous 2 semaines

### Modèles
- Notification ARTCI : voir `templates/notif-violation-ARTCI.md` (à créer)
- Communication aux personnes : voir `templates/notif-personnes.md` (à créer)

## 11. AIPD (RGPD art. 35) — Analyse d'Impact Protection Données

Traitements à risque ayant fait l'objet d'une AIPD :
- T-001 (scolarité mineurs) — AIPD-001
- T-004 (photos mineurs) — AIPD-004
- T-008 (santé mineurs) — AIPD-008

Document détaillé : [PIA_AIPD.md](PIA_AIPD.md) (à créer).

## 12. Plan d'action conformité

| # | Action | Owner | Échéance | Statut |
|---|--------|-------|----------|--------|
| 1 | Désigner DPO formellement | Sponsor | 2026-07-31 | ⚪ |
| 2 | Rédiger AIPD-001, 004, 008 | DPO + PO | 2026-08-31 | ⚪ |
| 3 | Déposer dossier ARTCI | DPO | 2026-09-30 | ⚪ |
| 4 | Obtenir récépissé ARTCI | DPO | 2026-10-31 | ⚪ |
| 5 | Publier mentions légales + charte | PO + DPO | 2026-07-15 | ⚪ |
| 6 | Mettre en place espace "Mes données" utilisateur | Dev | 2026-09-30 | ⚪ |
| 7 | Procédure violation de données documentée | DPO + RSSI | 2026-08-15 | ⚪ |
| 8 | Audit RSSI annuel | RSSI | 2026-12 | ⚪ |
| 9 | Test restore backup trimestriel | OPS | T3 2026 | ⚪ |
| 10 | Formation équipe RGPD | DPO | 2026-09 | ⚪ |

## 13. Liens

- [ARTCI](ARTCI.md) — Conformité ivoirienne spécifique
- [PIA_AIPD](PIA_AIPD.md) — Analyses d'impact détaillées
- [POLITIQUE_SECURITE](POLITIQUE_SECURITE.md) — Mesures techniques & organisationnelles
- [EXIGENCES_NON_FONCTIONNELLES](../02-expression-besoin/EXIGENCES_NON_FONCTIONNELLES.md) — NFR sécurité
- [REGISTRE_RISQUES](../00-pilotage-projet/REGISTRE_RISQUES.md) — Risques R-001 (ARTCI) et R-002 (RGPD)
