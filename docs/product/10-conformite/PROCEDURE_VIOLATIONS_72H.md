---
id: CONFORM-VIOL-001
titre: Procédure de réaction aux violations de données (72h)
version: 0.1
date: 2026-06-25
référence: loi n°2013-450 ; ARTCI formulaire section 9 (Q36-Q37)
owner: DPO
statut: À VALIDER
---

# Procédure de réaction aux violations de données à caractère personnel

> Comble le seul vrai trou de la section 9 du formulaire ARTCI (Q36 « procédure de réaction » et
> Q37 « inventaire des violations »). Objectif : détecter, qualifier, contenir, notifier et tracer
> toute violation (accès illégitime, altération, perte/destruction de DCP).

## 1. Définition

Constitue une **violation** toute atteinte à la **confidentialité**, l'**intégrité** ou la **disponibilité**
de données à caractère personnel : intrusion, fuite, accès non autorisé (y compris cross-tenant),
altération non désirée, perte, destruction, indisponibilité prolongée.

## 2. Chaîne d'alerte

| Rôle | Responsabilité |
|---|---|
| Découvreur (équipe, support, utilisateur) | Signale immédiatement au DPO + RSSI |
| RSSI / OPS | Confinement technique, préservation des journaux |
| DPO | Qualification, décision de notification, registre |
| RT (MENA en pilote / gérant ADAMA en SaaS) | Décision finale de notification ARTCI / personnes |

Canal d'alerte : `<< email/numéro d'astreinte dédié >>` — disponible en continu.

## 3. Procédure (T0 = détection)

1. **Détecter & confiner (T0 → T0+4h)** : isoler le service/compte concerné, couper l'accès compromis, **préserver les logs** (audit immuable, ne rien écraser).
2. **Qualifier (T0+4h → T0+24h)** : nature de la violation, catégories et **volume** de DCP touchées, **caractère sensible** (santé, mineurs), personnes concernées, conséquences probables (gravité × vraisemblance, méthode AIPD).
3. **Décider de la notification (avant T0+72h)** :
   - Notifier l'**ARTCI** si la violation est susceptible d'engendrer un risque pour les droits et libertés.
   - **Informer les personnes concernées** (familles/personnels) si risque élevé, en langage clair.
   - En pilote MENA : notifier d'abord le **point focal MENA (RT)** qui porte la notification ARTCI.
4. **Corriger** : éliminer la cause racine (correctif, rotation de secrets, révocation de tokens — blocklist Redis), vérifier l'absence de persistance de l'accès.
5. **Documenter** : consigner au **registre des violations** (cf. §5).
6. **Retour d'expérience** : mesures correctives durables, mise à jour AIPD si nécessaire.

## 4. Contenu d'une notification

- Nature de la violation ; catégories et nombre approximatif de personnes et d'enregistrements.
- Coordonnées du DPO.
- Conséquences probables.
- Mesures prises ou proposées pour y remédier et en atténuer les effets.

## 5. Registre des violations (inventaire — Q37)

Tableau tenu par le DPO (un enregistrement par violation) :

| ID | Date détection | Nature | DCP & volume | Sensible (O/N) | Gravité | Notifiée ARTCI | Notifiées personnes | Mesures | Clôture |
|----|----------------|--------|--------------|----------------|---------|----------------|---------------------|---------|---------|
| V-001 | | | | | | | | | |

Conservation du registre : `<< durée — recommandé 5 ans >>`.

## 6. Test de la procédure

- Exercice de simulation (table-top) au moins **annuel**.
- Mise à jour après chaque incident réel ou évolution majeure de l'architecture.

> Lien : [ARTCI.md](ARTCI.md) · [POLITIQUE_SECURITE.md](POLITIQUE_SECURITE.md) · [DESIGNATION_DPO.md](DESIGNATION_DPO.md)
