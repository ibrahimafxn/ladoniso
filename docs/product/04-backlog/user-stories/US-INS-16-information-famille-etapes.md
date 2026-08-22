---
id: US-INS-16
titre: Information de la famille à chaque étape, et trace opposable
epic: EPIC-INS
priorité: Critique
points: 13
statut: Fait (canal e-mail ; SMS à brancher)
sprint: —
persona: PERSONA-03
created: 2026-08-17
updated: 2026-08-22
---

# [US-INS-16] Information de la famille à chaque étape

## 📝 Story

**En tant que** parent ayant déposé un dossier
**Je veux** être prévenu de ce qui arrive à ma demande
**Afin de** ne pas avoir à téléphoner à l'école ni à rouvrir un écran de suivi au hasard

## 🎯 Contexte & valeur

Avant cette story, **toute la chaîne d'inscription n'émettait qu'une seule notification**, et elle allait à la direction au moment du dépôt. Pièces manquantes, acceptation, refus, mise en liste d'attente, inscription et classe affectée : rien ne partait vers les parents.

Le seul canal était l'écran public de suivi, que la famille devait penser à rouvrir avec son numéro de dossier — numéro qui n'était lui-même **transmis nulle part**, seulement affiché une fois à l'écran de confirmation. Une famille qui fermait l'onglet perdait l'accès au suivi de sa propre demande.

Contrainte structurelle découverte en cours de route : `NotificationRulesService` ne sait viser que des `userId`, et `SmsService` lit le téléphone sur le compte utilisateur. Aux trois moments d'avant l'admission, **la famille n'a pas de compte** (cf. ADR-019). Le canal ne pouvait donc pas être la notification interne : c'est l'adresse portée par le dossier qui est visée.

## ✅ Critères d'acceptation

### Scénario 1 : Accusé de réception au dépôt

```gherkin
Given une campagne ouverte
When une famille dépose un dossier
Then un courriel part à chaque responsable porteur d'une adresse
And il porte le numéro de dossier, l'année visée et le lien de suivi
And il liste les pièces qu'il reste à fournir
```

### Scénario 2 : Un double clic ne produit pas deux accusés

```gherkin
Given un dossier déjà déposé avec une clé d'idempotence
When la même soumission est rejouée
Then le même dossier est rendu
And aucun second accusé de réception n'est envoyé
```

### Scénario 3 : Les trois décisions qui concernent la famille

```gherkin
Given un dossier en cours d'instruction
When il passe en PIECES_MANQUANTES, ACCEPTE_SOUS_RESERVE_PAIEMENT ou REFUSE
Then un courriel part à chaque responsable
And le refus porte le motif tel que la direction l'a écrit
And le passage en EN_INSTRUCTION, lui, n'envoie rien
```

### Scénario 4 : La bascule automatique prévient aussi

```gherkin
Given un dossier dont la direction refuse une pièce
When la complétude fait basculer le dossier en PIECES_MANQUANTES
Then la famille reçoit la liste de ce qui manque
And une seule notification part, même si plusieurs pièces sont refusées ensuite
```

### Scénario 5 : Trace lisible par la direction

```gherkin
Given une décision transmise ou non transmise
When la direction ouvre le dossier
Then elle lit « Information de la famille » avec l'horodatage et le destinataire
And un échec s'affiche « non transmis » avec sa cause
And l'adresse tracée est chiffrée en base, lisible seulement à l'écran d'instruction
```

### Scénario 6 : Une panne d'envoi n'annule pas la décision

```gherkin
Given un serveur de courriel injoignable
When la direction refuse un dossier
Then le refus est bien enregistré
And l'échec est consigné sur le dossier
And l'envoi au second parent n'est pas interrompu par l'échec du premier
```

## 🔗 Dépendances

- [x] US-INS-15 — comptes parents (la notification interne à l'inscription a enfin des destinataires)
- [x] ADR-019 — canal adressé au dossier avant l'admission
- [ ] **Bloquant d'exploitation** : `SMTP_USER`/`SMTP_PASS` sont des valeurs factices. Rien ne part tant qu'ils ne sont pas renseignés.
- [ ] SMS : demande `REDIS_ENABLED=true`, un compte Africa's Talking hors sandbox, et une extension de `SmsService` pour accepter un numéro brut sans compte utilisateur.

## 🛠️ Notes techniques

- Service : `backend/src/inscriptions/notifications-famille.service.ts`
- Messages : `MailService.sendDossierRecu` / `sendDossierPiecesManquantes` / `sendDossierAccepte` / `sendDossierRefuse`. Contrairement au reste du fichier, ils **propagent** l'échec — c'est ce qui permet de tracer « non transmis ».
- Échappement HTML des saisies libres (nom de l'enfant, motif de refus) : le reste de `MailService` interpole en brut, à reprendre.
- Accrochage à **deux** endroits pour `PIECES_MANQUANTES` : `changerStatut` (décision manuelle) et `PiecesService.resynchroniserDossier` (chemin le plus fréquent). N'accrocher que le premier laissait muet le cas courant.
- Notification interne à l'inscription : type dédié `DOSSIER_INSCRIT` visant l'audience `parents`. Réutiliser `VALIDATION_REQUISE` ne ciblait que `directionAdmins` et ne produisait donc **rien**, tout en étant tracé en succès — d'où la garde `requested === 0` qui lève désormais.
- Trace : sous-document `notificationsFamille` sur le dossier, distinct de `historique`. `destinataire` est chiffré au champ, comme `responsables[].email` dont il est la copie (ADR-018).

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Robustesse | Aucune notification ne peut faire échouer une décision déjà enregistrée |
| Sécurité | Adresse chiffrée au repos ; HTML échappé |
| Traçabilité | Succès **et** échecs consignés — utile ARTCI : preuve d'information de la personne concernée |
| Sobriété | Les mouvements internes (mise en instruction) ne génèrent aucun message |

## 🧪 Plan de tests

- [x] Intégration : accusé de réception avec numéro, année, slug et pièces à fournir
- [x] Intégration : soumission rejouée sans second accusé
- [x] Intégration : dépôt non mis en échec quand l'accusé ne part pas
- [x] Intégration : refus motivé transmis, adresse déchiffrée correctement
- [x] Intégration : mutisme sur les mouvements internes
- [x] Intégration : bascule par refus de pièce, avec la liste
- [x] Intégration : repli sur le motif quand le référentiel ne voit rien à réclamer
- [x] Intégration : absence d'adresse consignée au lieu du silence
- [x] Intégration : panne SMTP — décision conservée, échec tracé, second parent servi
- [x] Intégration : notification interne réellement créée (répartiteur **réel**, pas un double)
- [x] Front : affichage de la trace, échec en rouge avec sa cause

## 📌 Notes

Le test de la notification interne utilise le **vrai** `NotificationRulesService`. C'est délibéré : un double complaisant a laissé passer une règle qui ne ciblait personne, tracée en succès. Seul le service réel sait qu'un type d'événement ne vise pas forcément l'audience qu'on lui passe.

## Extension 2026-08-22

La demande métier évolue : la famille doit désormais être informée de
**chaque changement d'état**, y compris `EN_INSTRUCTION`, `LISTE_ATTENTE`,
`ANNULE` et `INSCRIT`. Les rappels d'échéance et la perte du tarif
préférentiel sont spécifiés dans **US-INS-22**.

US-INS-22 remplace donc la règle historique qui maintenait
`EN_INSTRUCTION` silencieux.
