---
id: AUDIT_BOUTONS_ACTIONS
titre: Audit des boutons d'action Donisô
date_generation: 2026-08-20
genere_par: scripts/ux/audit-buttons.ts
statut: AUTO-GENERATED
---

# Audit des boutons d'action Donisô

> Rapport généré depuis les templates Angular de `frontend/src/app`. Ne pas corriger les chiffres à la main : relancer le script.

Commande :

```bash
node --experimental-strip-types scripts/ux/audit-buttons.ts --output=docs/product/07-design-ux/AUDIT_BOUTONS_ACTIONS.md
```

## Synthèse

| Indicateur | Valeur |
|------------|-------:|
| Contrôles métier analysés | 638 |
| Contrôles classés | 507 |
| Contrôles non classés | 131 |
| Contrôles explicitement ignorés | 154 |

## Répartition par intention

| Intention | Code | Nombre |
|-----------|------|-------:|
| Créer / ajouter | `new` | 57 |
| Importer | `import` | 12 |
| Exporter | `export` | 50 |
| Enregistrer | `save` | 39 |
| Modifier | `edit` | 23 |
| Supprimer | `delete` | 54 |
| Valider / accepter | `validate` | 59 |
| Refuser | `reject` | 5 |
| Annuler / fermer | `cancel` | 93 |
| Retour | `back` | 65 |
| Voir / consulter | `view` | 6 |
| Ouvrir / accéder | `open` | 16 |
| Envoyer / transmettre | `send` | 8 |
| Payer / encaisser | `pay` | 1 |
| Filtrer | `filter` | 2 |
| Charger / actualiser | `load` | 41 |

## Recommandations par intention

| Code | Rôle UI | Mobile-first | Garde-fou |
|------|---------|--------------|-----------|
| `new` | Action de création visible, souvent en header ou fin de liste. | Bouton pleine largeur ou FAB selon contexte, icône + obligatoire. | Ne pas utiliser pour une simple sauvegarde. |
| `import` | Action administrative secondaire. | Placer dans un menu ou une zone d’outils si l’espace manque. | Ne pas concurrencer l’action principale de saisie. |
| `export` | Action non destructive de sortie de données. | Autoriser bouton compact ou menu d’actions. | Libellé clair sur le format si plusieurs exports existent. |
| `save` | Action principale de formulaire. | Accessible au pouce, pleine largeur ou centrée en bas de formulaire. | État loading explicite, pas de couleur succès. |
| `edit` | Entrée en modification d’une donnée existante. | Bouton secondaire ou icône crayon avec aria-label. | Ne pas remplacer la sauvegarde finale. |
| `delete` | Action destructive ou irréversible. | Séparer des actions principales et demander confirmation. | Ne jamais utiliser pour un simple retrait annulable. |
| `validate` | Validation métier positive. | Position principale si la validation est l’objectif de l’écran. | Ne pas utiliser pour enregistrer un brouillon. |
| `reject` | Décision négative ou refus métier. | Séparer visuellement de valider/accepter. | Demander un motif si la décision impacte une famille ou un dossier. |
| `cancel` | Abandon, fermeture ou retour d’état. | Secondaire, sous l’action principale ou dans l’appbar. | Ne pas rendre plus dominant que save/validate. |
| `back` | Navigation arrière dans un parcours. | Appbar ou zone haute, cible tactile stable. | Ne pas styliser comme une action métier principale. |
| `view` | Consultation sans mutation. | Bouton discret ou lien de détail selon densité. | Ne doit pas ouvrir un mode édition. |
| `open` | Accès à un module, espace ou document. | Peut être principal si c’est le prochain geste naturel. | Éviter les libellés vagues si plusieurs destinations existent. |
| `send` | Transmission de message, document ou identifiants. | Bouton principal du bloc d’envoi avec état Envoi… | Confirmer si l’envoi est irréversible ou externe. |
| `pay` | Action financière : paiement, encaissement ou versement. | Afficher montant/contexte près du bouton, confirmation explicite. | Ne pas confondre avec validate : paiement a un risque métier propre. |
| `filter` | Réduction ou changement de vue. | Ouvrir un panneau ou bottom sheet si plusieurs filtres. | Marquer onglets et segments simples comme ignorés si non métier. |
| `load` | Chargement, actualisation, vérification ou analyse. | Bouton compact avec spinner ou libellé court. | Désactiver pendant l’opération pour éviter les doubles appels. |

## Libellés fréquents

| Libellé normalisé | Nombre |
|-------------------|-------:|
| {{ ts.t('common.back') }} | 50 |
| × | 21 |
| ✕ | 18 |
| {{ ts.t('common.cancel') }} | 13 |
| retour | 8 |
| retirer | 7 |
| ‹ | 4 |
| {{ s.nom }} {{ s.niveau }} | 4 |
| {{ ts.t('presences.charger') }} | 4 |
| 📥 csv | 4 |
| › | 3 |
| {{ ts.t('common.delete') }} | 3 |
| ✏️ | 3 |
| 🗑️ | 3 |
| {{ exportencours() ? 'export…' : '⬇️ excel' }} | 2 |
| {{ loading() ? ts.t('login.connexionencours') : ts.t('login.seconnecter') }} | 2 |
| {{ p }} | 2 |
| {{ saving() ? 'enregistrement…' : 'enregistrer' }} | 2 |
| {{ saving() ? ts.t('eleves.enregistrement') : ts.t('common.save') }} | 2 |
| {{ ts.t('appreciationeditor.ignorer') }} | 2 |
| {{ ts.t('common.edit') }} | 2 |
| {{ ts.t('eleves.annuler') }} | 2 |
| {{ ts.t('emploidutemps.aujourdhui') }} | 2 |
| {{ ts.t('emploidutemps.creneaulabel') }} | 2 |
| {{ ts.t('messages.supprimer') }} | 2 |
| {{ ts.t('referentiel.annuler') }} | 2 |
| {{ ts.t('sante.liste') }} | 2 |
| {{ ts.t('staffaidemaison.actualiser') }} | 2 |
| {{ ts.t('staffaidemaison.retirer') }} | 2 |
| {{ ts.t('staffaidemaison.valider') }} | 2 |
| {{ ts.t('utilisateurs.annuler') }} | 2 |
| {{ ts.t(option.labelkey) }} | 2 |
| {{ ts.t(option.labelkey) }} @if (option.descriptionkey) { {{ ts.t(option.descriptionkey) } | 2 |
| @if (issectionsaving(sectiongroup.id)) { ⏳ {{ ts.t('presences.enregistrementencours') }} } | 2 |
| ✏️ {{ ts.t('common.edit') }} | 2 |
| ✏️ {{ ts.t('eleves.modifier') }} | 2 |
| ⬇ | 2 |
| 📋 {{ ts.t('presences.tabhistorique') }} | 2 |
| 🗑 | 2 |
| actualiser | 2 |

## Classes bouton fréquentes

| Classe | Nombre |
|--------|-------:|
| `btn-primary` | 73 |
| `btn-sm` | 57 |
| `btn-secondary` | 53 |
| `dos-btn` | 30 |
| `btn` | 26 |
| `np-btn` | 19 |
| `btn-danger` | 18 |
| `dos-btn--sm` | 15 |
| `md-btn` | 15 |
| `btn-ghost` | 14 |
| `tab-btn` | 13 |
| `dos-btn--ghost` | 11 |
| `mini-btn` | 9 |
| `mini-btn--success` | 7 |
| `ae-btn` | 6 |
| `np-btn--ghost` | 6 |
| `pdj-btn` | 6 |
| `btn-export` | 5 |
| `btn-mini` | 5 |
| `icon-btn` | 5 |
| `md-btn--fantome` | 5 |
| `np-btn--primary` | 5 |
| `btn-action--new` | 4 |
| `btn-icon` | 4 |
| `fe-btn-secondaire` | 4 |
| `galerie-delete-btn` | 4 |
| `np-btn--success` | 4 |
| `ops-proof-btn` | 4 |
| `pr-ctrl-btn` | 4 |
| `sj-quick-btn` | 4 |
| `aurore-topbar__icon-btn` | 3 |
| `btn-delete-album` | 3 |
| `btn-soft` | 3 |
| `close-button` | 3 |
| `cs-btn` | 3 |
| `ed-btn` | 3 |
| `fe-btn-retrait` | 3 |
| `md-btn--discret` | 3 |
| `md-btn--primaire` | 3 |
| `pdj-btn--secondary` | 3 |
| `pr-bulk-btn` | 3 |
| `re-qualite-btn` | 3 |
| `ae-btn--ia` | 2 |
| `bs-action-btn` | 2 |
| `btn--ghost` | 2 |
| `btn-full` | 2 |
| `btn-geo` | 2 |
| `btn-icon--danger` | 2 |
| `btn-lien` | 2 |
| `btn-partage` | 2 |
| `btn-recharger` | 2 |
| `btn-save` | 2 |
| `btn-suppr` | 2 |
| `cr-histo-btn` | 2 |
| `cs-btn--ghost` | 2 |
| `dos-btn--primaire` | 2 |
| `dos-btn--whatsapp` | 2 |
| `edt-day-btn` | 2 |
| `edt-week-btn` | 2 |
| `gal-download-btn` | 2 |

## Boutons à intention dynamique

| Fichier | Ligne | Intentions | Libellé |
|---------|------:|------------|---------|
| frontend/src/app/features/agenda/agenda.component.html | 274 | `save`, `new` | {{ editingId() ? ts.t('agenda.enregistrer') : ts.t('agenda.creer') }} |
| frontend/src/app/features/animations/animations.component.html | 20 | `cancel`, `new` | {{ showForm() ? ts.t('common.cancel') : ts.t('animations.creer') }} |
| frontend/src/app/features/dossier-detail/dossier-detail.component.html | 513 | `reject`, `validate` | {{ libelleStatut(cible) }} |
| frontend/src/app/features/dossiers/dossiers.component.html | 599 | `cancel`, `new` | {{ afficherFormulaireIndividuel() ? '▲ Masquer l’invitation individuelle' : '▼ Ou inviter un parent individuel par e-mail' }} |
| frontend/src/app/features/eleves/eleve-detail/eleve-detail.component.html | 332 | `cancel`, `validate` | 🍽 {{ cantineSaving() ? ts.t('eleves.enregistrement') : eleve()!.inscritCantine ? ts.t('eleves.desinscrireCantine') : ts.t('eleves.inscrireCantine') }} |
| frontend/src/app/features/eleves/eleve-detail/eleve-detail.component.html | 379 | `cancel`, `edit`, `new` | {{ showAppreciationForm() ? ts.t('eleves.annuler') : appreciations().length ? ts.t('eleves.modifier') : ts.t('common.add') }} |
| frontend/src/app/features/eleves/eleve-detail/eleve-detail.component.html | 626 | `cancel`, `new` | {{ showResponsableForm() ? ts.t('eleves.annuler') : ts.t('common.add') }} |
| frontend/src/app/features/eleves/eleve-detail/eleve-detail.component.html | 809 | `cancel`, `new` | {{ showParentForm() ? ts.t('eleves.annuler') : ts.t('eleves.ajouterCompte') }} |
| frontend/src/app/features/eleves/eleve-detail/eleve-detail.component.html | 935 | `new`, `validate` | {{ parentLoading() ? ts.t('eleves.enCours') : isNewParent() ? ts.t('eleves.creerEtLier') : ts.t('eleves.lierParent') }} |
| frontend/src/app/features/eleves/eleve-detail/eleve-detail.component.html | 1008 | `cancel`, `new` | {{ showPersonneForm() ? ts.t('common.cancel') : ts.t('common.add') }} |
| frontend/src/app/features/eleves/eleve-detail/eleve-detail.component.html | 1142 | `cancel`, `edit`, `save` | {{ showConsentForm() ? ts.t('common.cancel') : consentement() ? ts.t('common.edit') : ts.t('common.save') }} |
| frontend/src/app/features/emploi-du-temps/emploi-du-temps.component.html | 309 | `save`, `new` | {{ saving() ? ts.t('emploiDuTemps.enregistrement') : editingId() ? ts.t('emploiDuTemps.mettreAJour') : ts.t('emploiDuTemps.ajouter') }} |
| frontend/src/app/features/extra-scolaire/extra-scolaire.component.html | 16 | `cancel`, `new` | {{ showForm() ? 'Fermer' : 'Nouvelle activité' }} |
| frontend/src/app/features/frais/frais.component.html | 28 | `cancel`, `new` | {{ showCreateForm() ? ts.t('common.cancel') : ts.t('frais.nouveauFrais') }} |
| frontend/src/app/features/galerie/galerie.component.html | 7 | `cancel`, `new` | {{ showForm() ? '✕' : '+' }} |
| frontend/src/app/features/messages/messages.component.html | 18 | `cancel`, `new` | {{ showCompose() ? ts.t('messages.annuler') : ts.t('messages.nouveauMessage') }} |
| frontend/src/app/features/presences/presences.component.html | 614 | `cancel`, `validate` | @if (statut === 'present') { ✅ {{ ts.t('presences.present') }} } @if (statut === 'absent') { ❌ {{ ts.t('presences.absent') }} } @if (statut === 'justifie') { 📋 {{ ts.t('presences.justifie') }} } @if (statut === 'cantine') { 🍽️ {{ ts.t('presences.cantine') }} } |
| frontend/src/app/features/referentiel-territorial/referentiel-territorial.component.html | 30 | `cancel`, `new` | {{ showDrenaForm() ? ts.t('common.cancel') : ts.t('referentielTerritorial.nouvelleDrena') }} |
| frontend/src/app/features/sections/sections.component.html | 19 | `cancel`, `new` | {{ showForm() ? ts.t('sections.annuler') : ts.t('sections.nouvelleSection') }} |
| frontend/src/app/features/supervision/supervision.component.html | 841 | `cancel`, `new` | {{ grantFormOpenId() === row.ecoleId ? 'Fermer' : 'Accorder / Prolonger' }} |
| frontend/src/app/features/utilisateurs/utilisateurs.component.html | 20 | `cancel`, `new` | {{ showForm() ? ts.t('utilisateurs.annuler') : ts.t('utilisateurs.nouveauCompte') }} |
| frontend/src/app/shared/confirm-modal/confirm-modal.component.html | 29 | `delete`, `validate` | {{ m.confirmLabel ?? 'Confirmer' }} |

## Contrôles à classifier

| Fichier | Ligne | Tag | Classes | Libellé |
|---------|------:|-----|---------|---------|
| frontend/src/app/features/abonnement-confirmation/abonnement-confirmation.component.html | 19 | `button` | confirm-btn | {{ ts.t('abonnementConfirmation.allerDashboard') }} |
| frontend/src/app/features/acquis/acquis.component.html | 195 | `button` | tab-btn | {{ ts.t('acquis.parEleve') }} |
| frontend/src/app/features/acquis/acquis.component.html | 203 | `button` | tab-btn | {{ ts.t('acquis.synthese') }} |
| frontend/src/app/features/acquis/acquis.component.html | 336 | `button` | tab-btn | {{ ts.t('acquis.tous') }} |
| frontend/src/app/features/acquis/acquis.component.html | 344 | `button` | tab-btn | {{ niveauLabel(n) }} |
| frontend/src/app/features/affectation-classes/affectation-classes.component.html | 3 | `button` | dn-retour | ← Classes |
| frontend/src/app/features/agenda/agenda.component.html | 28 | `a` | btn-secondary | 📅 Congés &amp; vacances |
| frontend/src/app/features/agenda/agenda.component.html | 95 | `button` | agenda-template-card | {{ template.emoji }} {{ template.label }} |
| frontend/src/app/features/agenda/agenda.component.html | 180 | `button` | agenda-snippet | {{ snippet.label }} |
| frontend/src/app/features/agenda/agenda.component.html | 313 | `button` | tab-btn | {{ ts.t('agenda.tous') }} |
| frontend/src/app/features/agenda/agenda.component.html | 322 | `button` | tab-btn | {{ typeLabels[t] }} |
| frontend/src/app/features/animations/animations.component.html | 304 | `button` | anim-arrow anim-arrow-right | › |
| frontend/src/app/features/animations/animations.component.html | 319 | `button` | anim-dot | — |
| frontend/src/app/features/animations/animations.component.html | 340 | `button` | anim-playpause | {{ playerPlaying() ? '⏸' : '▶' }} |
| frontend/src/app/features/annee-en-chiffres/annee-en-chiffres.component.html | 29 | `button` | ac-child-tab | {{ e.prenom }} |
| frontend/src/app/features/aurore-parent-shell/aurore-profile-sheet.component.html | 57 | `button` | aurore-profile-sheet__prefs | ⚙ {{ ts.t('preferences.title') }} |
| frontend/src/app/features/aurore-parent-shell/aurore-topbar.component.html | 11 | `button` | aurore-topbar__icon-btn | {{ preferences.effectiveTheme() === 'dark' ? '☀️' : '🌙' }} |
| frontend/src/app/features/aurore-parent-shell/aurore-topbar.component.html | 20 | `a` | aurore-topbar__icon-btn | 🔔 @if (notifApi.unreadCount() > 0) { } |
| frontend/src/app/features/aurore-parent-shell/aurore-topbar.component.html | 30 | `button` | aurore-topbar__icon-btn | 👤 |
| frontend/src/app/features/auth/access-portal/access-portal.component.html | 9 | `button` | access-choice access-choice--ministry | {{ ts.t('accessPortal.portailOfficiel') }} {{ ts.t('accessPortal.ministerePilotage') }} {{ ts.t('accessPortal.ministereDesc') }} MENA DRENA IEPP SaaS {{ ts.t('accessPortal.ouvrirPortail') }} → |
| frontend/src/app/features/auth/access-portal/access-portal.component.html | 70 | `button` | access-result | {{ school.nom }} {{ school.ville }} • {{ typeLabel(school.typeEtablissement) }} › |
| frontend/src/app/features/auth/invitation/invitation.component.html | 143 | `button` | btn btn-primary btn-block | @if (loading()) { Création en cours... } @else { Créer mon compte } |
| frontend/src/app/features/auth/super-admin-login/super-admin-login.component.html | 85 | `button` | sa-submit | {{ loading() ? 'Verification...' : 'Entrer dans la console' }} |
| frontend/src/app/features/bulletin/bulletin.component.html | 29 | `button` | np-row np-row--centered | {{ printingPdf() ? '⏳ Préparation…' : '🖨 ' + ts.t('bulletin.imprimer') }} |
| frontend/src/app/features/bulletins-parent/bulletins-parent.component.html | 26 | `button` | — | {{ p }} |
| frontend/src/app/features/bulletins-section/bulletins-section.component.html | 60 | `button` | bs-tab | {{ s.nom }} {{ s.niveau }} |
| frontend/src/app/features/bulletins-section/bulletins-section.component.html | 86 | `button` | bs-action-btn | 🖨 {{ ts.t('bulletin.imprimer') }} |
| frontend/src/app/features/cantine-repas/cantine-repas.component.html | 63 | `button` | cr-mode-tab | 🍽️ {{ ts.t('cantineRepas.saisieDuJour') }} |
| frontend/src/app/features/cantine-repas/cantine-repas.component.html | 72 | `button` | cr-mode-tab | 📋 {{ ts.t('cantineRepas.tabHistorique') }} |
| frontend/src/app/features/cantine-repas/cantine-repas.component.html | 86 | `button` | cr-tab | {{ s.nom }} {{ s.niveau }} |
| frontend/src/app/features/cantine-repas/cantine-repas.component.html | 310 | `button` | cr-btn | {{ etatIcon(etat) }} @for (line of etatButtonLines(etat); track $index) { {{ line }} } |
| frontend/src/app/features/cantine/cantine.component.html | 64 | `button` | tab-btn | {{ ts.t('sante.liste') }} |
| frontend/src/app/features/cantine/cantine.component.html | 72 | `button` | tab-btn | {{ ts.t('cantine.editeur') }} |
| frontend/src/app/features/cantine/cantine.component.html | 80 | `button` | tab-btn | {{ ts.t('presences.tabHistorique') }} |
| frontend/src/app/features/carnet-numerique/carnet-numerique.component.html | 96 | `button` | — | {{ ts.t('bulletin.competences') }} |
| frontend/src/app/features/carnet-numerique/carnet-numerique.component.html | 103 | `button` | — | {{ ts.t('carnetNumerique.notes') }} |
| frontend/src/app/features/consentements/consentements.component.html | 132 | `button` | cs-btn cs-btn--ghost | Retirer |
| frontend/src/app/features/consentements/consentements.component.html | 141 | `button` | cs-btn | Accorder |
| frontend/src/app/features/data-residency/data-residency.component.html | 43 | `button` | print | 🖨️ {{ ts.t('dataResidency.attestation') }} |
| frontend/src/app/features/dossier-detail/fiche-edition/fiche-edition.component.html | 226 | `button` | fe-btn-retrait | Retirer |
| frontend/src/app/features/dossier-detail/fiche-edition/fiche-edition.component.html | 290 | `button` | fe-btn-retrait | Retirer |
| frontend/src/app/features/dossier-detail/fiche-edition/fiche-edition.component.html | 345 | `button` | fe-btn-retrait | Retirer |
| frontend/src/app/features/eleves/eleve-detail/eleve-detail.component.html | 200 | `button` | ed-photo-consent | {{ photoConsentCtaLabel() }} |
| frontend/src/app/features/eleves/eleve-detail/eleve-detail.component.html | 828 | `button` | btn-secondary btn-sm | {{ ts.t('eleves.ajouterResponsable') }} |
| frontend/src/app/features/emploi-du-temps/emploi-du-temps.component.html | 29 | `button` | tab-btn | {{ s.niveau }} {{ s.nom }} |
| frontend/src/app/features/emploi-du-temps/emploi-du-temps.component.html | 160 | `button` | edt-week-today edt-day-today | {{ ts.t('emploiDuTemps.aujourdhui') }} |
| frontend/src/app/features/emploi-du-temps/emploi-du-temps.component.html | 165 | `button` | edt-day-btn | › |
| frontend/src/app/features/emploi-du-temps/emploi-du-temps.component.html | 190 | `button` | edt-week-today | {{ ts.t('emploiDuTemps.aujourdhui') }} |
| frontend/src/app/features/emploi-du-temps/emploi-du-temps.component.html | 195 | `button` | edt-week-btn | › |
| frontend/src/app/features/evaluations/evaluations.component.html | 74 | `button` | btn btn-sm | {{ periodeCloturee() ? ts.t('evaluations.rouvrirTrimestre') : ts.t('evaluations.cloturerTrimestre') }} |
| frontend/src/app/features/evaluations/evaluations.component.html | 104 | `button` | eleve-chip | {{ eleveInitiales(e) }} {{ e.prenom }} {{ e.nom }} {{ genreLabel(e) }} @if (isHomonyme(e)) { {{ ts.t('evaluations.homonyme') }} {{ homonymeDetail(e) }} } |
| frontend/src/app/features/file-dsar/file-dsar.component.html | 88 | `button` | ok | ✓ {{ ts.t('fileDsar.cloturer') }} |
| frontend/src/app/features/gestion-sorties/gestion-sorties.component.html | 25 | `button` | gs-tab | {{ s.nom }} {{ s.niveau }} |
| frontend/src/app/features/inscription-ladoniso/inscription-ladoniso.component.html | 98 | `button` | re-jauge-btn-scroll | Compléter ce champ ↓ |
| frontend/src/app/features/inscription-ladoniso/inscription-ladoniso.component.html | 296 | `button` | re-qualite-btn | Père |
| frontend/src/app/features/inscription-ladoniso/inscription-ladoniso.component.html | 305 | `button` | re-qualite-btn | Mère |
| frontend/src/app/features/inscription-ladoniso/inscription-ladoniso.component.html | 314 | `button` | re-qualite-btn | Tuteur ou autre proche |
| frontend/src/app/features/inscription-ladoniso/inscription-ladoniso.component.html | 493 | `button` | re-link-button | Retirer cette personne |
| frontend/src/app/features/journal/journal.component.html | 22 | `button` | journal-tab | {{ ts.t('journal.ongletTableau') }} |
| frontend/src/app/features/journal/journal.component.html | 32 | `button` | journal-tab | {{ ts.t('journal.ongletJournal') }} |
| frontend/src/app/features/journal/journal.component.html | 404 | `button` | — | {{ p }} |
| frontend/src/app/features/journal/journal.component.html | 413 | `button` | — | → |
| frontend/src/app/features/locaux-infrastructures/locaux-infrastructures.component.html | 83 | `button` | chip | {{ ts.t('locaux.tousTypes') }} |
| frontend/src/app/features/locaux-infrastructures/locaux-infrastructures.component.html | 92 | `button` | chip | {{ typeLabel(opt.value) }} |
| frontend/src/app/features/locaux-infrastructures/locaux-infrastructures.component.html | 103 | `button` | chip | {{ ts.t('locaux.tousEtats') }} |
| frontend/src/app/features/locaux-infrastructures/locaux-infrastructures.component.html | 112 | `button` | chip | {{ etatLabel(opt.value) }} |
| frontend/src/app/features/mes-droits/mes-droits.component.html | 44 | `button` | — | {{ busy() === 'json' ? ts.t('mesDroits.exportEnCours') : ts.t('mesDroits.exporterJson') }} |
| frontend/src/app/features/mes-droits/mes-droits.component.html | 84 | `button` | — | {{ busy() === 'rectif' ? ts.t('mesDroits.envoi') : ts.t('mesDroits.demanderRectif') }} |
| frontend/src/app/features/mes-droits/mes-droits.component.html | 117 | `button` | — | {{ busy() === 'oppo' ? ts.t('mesDroits.envoi') : ts.t('mesDroits.declarerOppo') }} |
| frontend/src/app/features/mes-paiements/mes-paiements.component.html | 30 | `button` | pay-chip | {{ eleveLabel(e._id) }} |
| frontend/src/app/features/mon-activite/mon-activite.component.html | 49 | `button` | ma-tab | ✅ Signer la présence |
| frontend/src/app/features/mon-activite/mon-activite.component.html | 56 | `button` | ma-tab | 👥 Élèves inscrits |
| frontend/src/app/features/mon-activite/mon-activite.component.html | 63 | `button` | ma-tab | 📋 Historique |
| frontend/src/app/features/mon-activite/mon-activite.component.html | 70 | `button` | ma-tab | 📊 Statistiques |
| frontend/src/app/features/mon-activite/mon-activite.component.html | 105 | `button` | ma-statut-btn | {{ statut.label }} |
| frontend/src/app/features/notification-settings/notification-settings.component.html | 27 | `button` | push-device__primary | {{ pushLoading() ? ts.t('notificationSettings.activation') : ts.t('notificationSettings.activerTelephone') }} |
| frontend/src/app/features/notification-settings/notification-settings.component.html | 40 | `button` | push-device__secondary | {{ ts.t('notificationSettings.desactiverAppareil') }} |
| frontend/src/app/features/notifications/notifications.component.html | 20 | `button` | notif-markall | {{ marking() ? ts.t('common.loading') : ts.t('notifications.toutMarquerLu') }} |
| frontend/src/app/features/notifications/notifications.component.html | 41 | `button` | np-row notif-item | {{ icon(n.type) }} {{ n.titre }} @if (!n.lue) { } {{ n.corps }} {{ formatDate(n.createdAt) }} @if (n.priorite === 'URGENTE') { {{ priorityLabel(n.priorite) }} } |
| frontend/src/app/features/parent-aide-maison/parent-aide-maison.component.html | 70 | `button` | pam-guide__head | {{ reco.matiere \|\| reco.domaine }} {{ reco.guide.titre }} {{ feedbackLabel(reco.feedback?.statut) }} |

## Règles de migration

- Ajouter `dnActionButton="..."` sur chaque bouton métier lorsque l'intention n'est pas évidente dans le libellé.
- Marquer `data-button-action-ignore` sur pagination, onglets, lecteurs média, interrupteurs, choix segmentés et boutons purement techniques.
- Remplacer progressivement les familles locales (`dos-btn`, `md-btn`, `np-btn`, `ed-btn`) par `.btn` + variants fermés quand l'écran est repris.
- Vérifier mobile en premier : largeur tactile, retour à la ligne, bouton principal visible au pouce.
