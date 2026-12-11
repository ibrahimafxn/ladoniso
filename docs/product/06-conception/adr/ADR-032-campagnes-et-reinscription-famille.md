---
id: ADR-032
titre: Campagnes ciblées et réinscription depuis le compte famille
statut: Accepted
date: 2026-12-11
---

# Campagnes ciblées et réinscription depuis le compte famille

## Problème

La campagne stockait deux types de demandes, mais le formulaire public forçait toute demande en première inscription. Le partage WhatsApp annonçait systématiquement les deux types et invitait toutes les familles à créer un compte. L'écran dupliquait les accès au partage et affichait un succès même si le serveur SMTP refusait l'email. Un ancien endpoint anonyme restait capable de déposer des réinscriptions hors du parcours moderne.

## Décision

Une campagne par école et année conserve `typesDemandeOuverts`. La direction choisit explicitement premières inscriptions, réinscriptions ou les deux. Une sélection nouvellement enregistrée ne peut pas être vide ni contenir de doublons. Les anciennes sélections vides gardent leur interprétation historique « les deux ». Les dates sont modifiables en UTC ; une fermeture antérieure à l'ouverture est refusée, y compris pour une modification partielle. L'ouverture réelle dépend du statut et des dates, pas seulement d'une case cochée.

Un seul panneau de diffusion remplace les invitations et bannières répétées. La direction peut annoncer tous les types actuellement ouverts ou cibler l'un d'eux. Le serveur détermine l'année, les types, les liens et l'école. Une campagne fermée, future ou expirée ne peut pas être diffusée. Les messages ne dépendent jamais d'un formulaire de configuration non enregistré.

WhatsApp reste un partage manuel : DONISO prépare un texte que l'opérateur copie ou ouvre dans WhatsApp. Il n'y a pas d'envoi automatique ni d'API WhatsApp payante. Les familles existantes reçoivent leur connexion habituelle ; la création d'un compte est proposée uniquement pour les premières inscriptions. Une réinscription seule ne génère aucun nouveau code collectif de création de compte.

L'email est une action explicite après confirmation du destinataire et du périmètre. Un compte parent existant de cette école reçoit sa connexion, sans changer ses identifiants. Une nouvelle famille peut recevoir une invitation nominative si les premières inscriptions sont ouvertes. Un compte d'une autre école ou sans rôle parent est refusé. L'échec SMTP n'est jamais présenté comme un envoi réussi : l'opérateur peut copier le lien de secours. L'action est limitée en débit et auditée sans jeton ni contenu du message. Les réponses périmées après changement de cible ou réouverture du panneau sont ignorées.

Le dépôt de réinscription passe exclusivement par le portail famille authentifié, avec un enfant dont `parentIds` contient le compte appelant et dont l'école correspond au compte. Le type vient de la route serveur, jamais du corps public. L'identité est relue depuis la fiche élève. La référence `eleveReinscriptionId` reste distincte de `eleveId`, pour ne pas présenter un dossier soumis comme déjà admis. La direction réutilise la fiche existante lors de l'admission ; les frais de réinscription utilisent le barème de la campagne.

Une clé interne `reinscriptionKey` identifie le triplet école, année et enfant. Un index unique partiel protège les nouveaux dépôts concurrents sans imposer de migration destructive aux anciens dossiers. Les deux parents autorisés retrouvent le même dossier. Un rejeu n'écrase pas le snapshot des responsables et ne renvoie pas une deuxième notification. Un enfant déjà affecté dans l'année cible ne peut pas être réinscrit dans la même année.

L'ancien POST anonyme `/reinscriptions-public/:slug` de réinscription répond désormais 410 avec le chemin du portail famille. Les dossiers historiques et leurs écrans administratifs restent disponibles. Le dépôt public moderne reste réservé aux premières inscriptions. Cette décision complète [ADR-018](ADR-018-dossier-scolarite.md) et [ADR-019](ADR-019-acces-famille-suivi-dossier.md).

La liste des dossiers propose l'année et le type ; ses compteurs proviennent de la réponse filtrée. Les relances manuelles de frais suivent ces mêmes filtres et sont séparées de la configuration de campagne. La tâche hebdomadaire existante conserve son fonctionnement et ses protections contre les relances répétées.

## Validation

Tests des trois modes, du ciblage et des destinataires email, des refus SMTP, des réponses périmées et de l'annulation de confirmation. Intégration MongoDB pour l'appartenance parent/école, la concurrence entre parents, l'unicité du dossier, les dates et la réutilisation de la fiche à l'admission. Régression multi-tenant HTTP et vérifications visuelles mobiles et desktop. Aucun message réel n'est envoyé pendant ces tests.
