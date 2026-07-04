---
id: UX_ENSEIGNANT_2026_2027
titre: UX Enseignant Doniso 2026-2027
version: 1.0
date: 2026-06-06
owner: UX Lead + PO Doniso
statut: DRAFT
références: [EPIC-ENS, PERSONA-02, REGLES_UX_UI_PAR_ROLE]
---

# UX Enseignant Doniso 2026-2027

## Objectif général

Créer une expérience enseignant ultra-simple, rapide et mobile-first, permettant de réaliser toutes les tâches quotidiennes en moins de 2 minutes par cours.

## 1. Écran d'accueil enseignant

Objectif : donner un accès immédiat aux actions essentielles.

Contenu obligatoire :
- Mes cours du jour ;
- Présences ;
- Notes ;
- Messages ;
- Notifications.

Règle UX : tout doit être accessible en 1 clic depuis la page d'accueil.

## 2. Présences : 2 clics maximum

Interface obligatoire :
- liste des élèves ;
- boutons Présent, Absent, Retard ;
- bouton Tout présent ;
- bouton Valider.

Automatisations :
- enregistrement automatique de l'heure ;
- alerte automatique aux parents en cas d'absence ;
- remontée des données vers les tableaux de bord direction, DREN et ministère.

## 3. Notes : saisie fluide

Interface :
- tableau simple ;
- une colonne par évaluation sur desktop ;
- une évaluation active à la fois sur mobile si le tableau devient trop large ;
- saisie clavier ou tactile ;
- auto-sauvegarde ;
- calcul automatique des moyennes ;
- couleurs et libellés pour repérer les extrêmes.

Règle : la couleur ne doit jamais être le seul signal d'information.

## 4. Bulletins : automatique, sans effort

L'enseignant ne doit jamais :
- générer un PDF manuellement ;
- faire des calculs ;
- vérifier les moyennes à la main.

Doniso doit :
- générer automatiquement les bulletins ;
- proposer des appréciations automatiques optionnelles ;
- permettre la validation en un clic lorsque le bulletin est complet.

## 5. Communication : WhatsApp-like

Caractéristiques :
- interface simple et familière ;
- conversations par classe, parents et direction ;
- notifications push ;
- envoi de fichiers images et PDF ;
- états d'envoi visibles : en attente, envoyé, échec.

## 6. Mobile : téléphone d'abord

Exigences :
- mobile-first ;
- interface légère ;
- navigation simplifiée ;
- fonctionnement sur Android bas/moyen de gamme ;
- cibles tactiles de 44 px minimum ;
- aucune action essentielle cachée dans un sous-menu profond.

## 7. Hors-ligne

Fonctionnalités :
- présences hors-ligne ;
- notes hors-ligne ;
- messages en file d'attente ;
- synchronisation automatique dès retour réseau ;
- cache local chiffré ;
- état de synchronisation toujours visible.

## 8. Règles d'or

- 1 écran = 1 action principale.
- 2 clics maximum pour les tâches quotidiennes.
- Mobile-first strict.
- Auto-sauvegarde partout.
- Aucune surcharge cognitive.
- États système visibles : chargement, sauvegardé, en attente, erreur, hors-ligne.

## Synthèse produit

L'UX enseignant doit rendre Doniso rapide, simple, agréable, fiable et utilisable même sans réseau. Si les enseignants adoptent Doniso, le terrain suit ; si le terrain suit, le ministère suit.

## Backlog lié

- [EPIC-ENS](../04-backlog/epics/EPIC-ENS-ux-enseignant.md)
- [US-ENS-01 Home enseignant 1 clic](../04-backlog/user-stories/US-ENS-01-home-enseignant-1-clic.md)
- [US-ENS-02 Présences en 2 clics](../04-backlog/user-stories/US-ENS-02-presences-2-clics.md)
- [US-ENS-03 Notes fluides autosave](../04-backlog/user-stories/US-ENS-03-notes-fluides-autosave.md)
- [US-ENS-04 Bulletins automatiques](../04-backlog/user-stories/US-ENS-04-bulletins-automatiques.md)
- [US-ENS-05 Communication WhatsApp-like](../04-backlog/user-stories/US-ENS-05-communication-whatsapp-like.md)
- [US-ENS-06 Hors-ligne enseignant](../04-backlog/user-stories/US-ENS-06-hors-ligne-enseignant.md)
