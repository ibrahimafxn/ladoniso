---
id: NOTE_CADRAGE_MENA_ARTCI
titre: Note de cadrage — Partenariat MENA & ARTCI
version: 0.1 (à valider PO/Sponsor avant diffusion externe)
date: 2026-06-25
owner: PO / CdP — ADAMA SYSTEMS
statut: draft interne
référentiels: [Wardley Map, Jobs-to-be-Done, Loi n°2013-450, EMIS/UNESCO, PSE 2016-2025]
liens: [STRATEGIE_PRODUIT.md, ../../artci/00-DOSSIER-AUTORISATION-ARTCI.md, ../09-kpi-pilotage]
---

# Note de cadrage — Partenariat MENA & ARTCI

> **Objet.** Cadrer le positionnement de Doniso en vue d'un partenariat institutionnel
> avec le **Ministère de l'Éducation Nationale et de l'Alphabétisation (MENA)** et
> l'**ARTCI** (Autorité de Protection des données), à la suite de l'appel ARTCI du 24/06/2026.
> **Décision attendue.** Valider la posture « couche opérationnelle complémentaire » et la
> liste priorisée d'enrichissements produit avant tout pitch externe.

---

## 1. Contexte et déclencheur

L'ARTCI a appelé pour confirmer la réception de notre demande sur les modalités d'usage
des données personnelles et a évoqué un partenariat autour de Doniso. Ce signal ouvre **deux
portes institutionnelles simultanées** — régulateur (ARTCI) et donneur d'ordre métier (MENA) —
qu'il faut traiter comme un système : le label de conformité ARTCI devient l'argument
d'adoption auprès du MENA, et l'utilité métier MENA justifie l'intérêt souverain de l'ARTCI.

## 2. Analyse de l'existant institutionnel (état des lieux)

Le MENA **n'est pas vierge d'outils** ; il a engagé sa crédibilité et des financements
bailleurs sur deux dispositifs. Toute posture concurrente serait rejetée.

| Dispositif | Périmètre | Financement / partenaire | Statut | Faiblesse documentée |
|---|---|---|---|---|
| **SIGE** — Système d'Information et de Gestion de l'Éducation | EMIS national : effectifs, planification, carte des infrastructures, analyse | **MCC** / coopération US (Skills for Employability) | Réceptionné 10/07/2025 ; pilote Bouaké & San Pedro ; généralisation en cours | Coût humain/technique de généralisation ; **qualité et fraîcheur de la donnée source** (saisie terrain, enquêtes) ; connectivité |
| **DOB Connect** | Détection précoce du décrochage, **secondaire général**, suivi parental | **Banque mondiale** / PAGDS, appui Ediata | Pilote 2024-2025 sur 21 DRENA, bilan engagé | Engagement terrain, connectivité, fraîcheur des signaux ; **primaire non couvert** |

**Lecture Wardley :** le SIGE est un composant de *commodité institutionnelle* (entrepôt/EMIS) en
phase de produit ; la **capture de donnée terrain temps réel** reste, elle, en zone *custom/genesis*
non servie. C'est là que Doniso crée de la valeur défendable.

## 3. Positionnement retenu — « le dernier kilomètre de la donnée »

> Doniso **n'est pas un EMIS concurrent du SIGE**. C'est la **couche opérationnelle de
> l'établissement** où la donnée naît dans le geste métier quotidien (appel, note, paiement,
> cantine, santé), donc *authentique et temps réel*, qui **alimente le SIGE** et **prolonge
> DOB Connect**.

- **Pour le MENA** : Doniso résout la faiblesse n°1 du SIGE — la qualité/fraîcheur de la donnée
  source — sans rejouer l'investissement MCC.
- **Pour l'ARTCI** : Doniso devient le **cas d'usage vitrine « privacy by design »** sur des
  données de mineurs, aligné sur la feuille de route RAPDP 2026-2030 (souveraineté, données des
  enfants, gouvernance de l'IA).
- **Qualification des responsabilités** (rappel dossier ARTCI) : MENA = responsable de
  traitement, ADAMA = sous-traitant ; hébergement souverain CEDEAO, sans transfert hors-zone.

## 4. Cartographie besoins MENA → leviers Doniso

| Problème de mission MENA | Module Doniso existant | Enrichissement proposé | Cible |
|---|---|---|---|
| SIGE alimenté par données lentes/erronées | `connecteur-sige`, `pilotage-national` | **Connecteur SIGE certifié bidirectionnel + score de qualité de donnée** (complétude, fraîcheur, cohérence) | MENA |
| Décrochage scolaire (DOB Connect = secondaire, détection) | `presences`, `pointage`, `suivi-journalier`, `evaluations`, `frais`, `cantine` | **Système d'alerte précoce (EWS)** prédictif, primaire+secondaire, interopérable DOB Connect ; signaux multi-sources | MENA |
| Inclusion handicap (braille/LSF), « espace fille » obligatoire | `inclusion-national`, `sante` (PAI) | **Tableau équité genre & handicap** : taggage braille/LSF, suivi « espace fille », parité par DRENA | MENA |
| Carte scolaire révisée (désert/sureffectif) | `carte-scolaire` (alertes DESERT/SUREFFECTIF) | **Carte scolaire prédictive** : projection d'effectifs, simulation d'implantation/ouverture de classe | MENA |
| Programme national de cantines scolaires | `cantine`, `parent-cantine-history` | **Observatoire nutrition/cantines** consolidé au national | MENA |
| Connectivité rurale (frein de généralisation SIGE) | App Angular mobile-first | **Mode hors-ligne / PWA offline-first** : saisie en zone blanche, synchro différée | MENA + terrain |
| Données de mineurs / conformité loi 2013-450 | `consentements`, `politique-confidentialite` | **Portail des droits des personnes** (accès, rectification, portabilité, effacement, opposition + journalisation) | ARTCI |
| Gouvernance de l'IA (feuille de route 2026-2030) | moteur de recommandation `aide-maison` | **Registre IA & transparence algorithmique** : fiche modèle, explicabilité, opt-out parental | ARTCI |
| Souveraineté des données | hébergement CEDEAO (docs/artci) | **Tableau de bord résidence des données** : preuve d'hébergement, zéro transfert hors-zone | ARTCI |

## 5. Priorisation (séquence de valeur)

1. **Connecteur SIGE certifié + score qualité de donnée** — le « pourquoi le MENA a besoin de
   Doniso » sans menacer le SIGE. *(valeur MENA, risque faible — base `connecteur-sige` existante)*
2. **Système d'alerte précoce décrochage (EWS)** — prolonge DOB Connect, KPI tangible
   (élèves repérés/accompagnés). *(valeur MENA, différenciation)*
3. **Portail des droits + registre IA + résidence des données** — la pièce qui déclenche le
   « oui » ARTCI et produit le label réutilisable en argument MENA. *(valeur ARTCI, conformité)*

> Lots 1-2 = adoption métier MENA ; lot 3 = conformité ARTCI. Le récit unifié :
> *« la couche terrain souveraine et conforme qui rend le SIGE réellement exploitable »*.

## 6. Risques & points de vigilance

| Risque | Sévérité | Parade |
|---|---|---|
| Perçu comme concurrent du SIGE | Élevée | Discours « complément/dernier kilomètre » + connecteur certifié ; ne jamais parler de remplacement |
| Interopérabilité SIGE : specs non publiques | Moyenne | Demander les specs d'échange au MENA en réunion de cadrage ; prévoir un mode export normalisé (EMIS/UNESCO) en repli |
| Confidentialité géoloc écoles (vue DREN) | Moyenne | Voir note [cartographie-confidentialite-dren] : figer le cloisonnement avant ouverture |
| Sur-promesse IA face à l'ARTCI | Moyenne | Registre IA + explicabilité + opt-out documentés avant toute démo |
| Régime d'autorisation préalable non clos | Élevée | Suivre dossier `docs/artci/` ; RDV de cadrage ARTCI prioritaire |

## 7. Prochaines actions

- [ ] Validation PO/Sponsor de la posture et de la priorisation (cette note).
- [ ] RDV de cadrage ARTCI (cf. `docs/artci/01-courrier-reponse-artci.md`).
- [ ] Demande des specs d'interopérabilité SIGE au MENA.
- [ ] Élaboration des US/specs détaillées du lot 1 (connecteur + score qualité) dans `04-backlog`.

---

## Sources (recherche du 25/06/2026)

- Réception du SIGE (10/07/2025) — [Abidjan.net](https://news.abidjan.net/articles/743141/systeme-dinformation-et-de-gestion-de-leducation-la-ministre-mariatou-kone-receptionne-loutil-dedie-a-une-gouvernance-educative-efficace-et-transparente), [7info](https://www.7info.ci/sige-nouveau-systeme-education-nationale-cote-divoire/)
- Appel d'offres SIGE / financement MCC — [MCA Côte d'Ivoire](https://www.mcacotedivoire.ci/), [AFD — SIIGE](https://www.afd.fr/en/carte-des-projets/midterm-evaluation-public-policy-middle-schools-and-current-status-integrated-education-management-information-system-siige-cote-divoire)
- DOB Connect (pilote, bilan Yamoussoukro) — [AIP](https://www.aip.ci/234318/), [plateforme](https://connect.mendob.ci/)
- Orientations rentrée 2025-2026 (carte scolaire, inclusion, « espace fille », digitalisation) — [7info](https://www.7info.ci/carte-scolaire-2025-2026-reformes-inclusion-digitalisation-cote-divoire/), [AIP](https://www.aip.ci/242199/)
- ARTCI — protection des données / Autorité de Protection — [ARTCI](https://www.artci.ci/index.php/secteurs-regules/protection-des-donnees.html), [autoritedeprotection.ci](https://www.autoritedeprotection.ci/)
- Feuille de route RAPDP 2026-2030 (souveraineté, IA, données enfants) — [Agence Ecofin](https://www.agenceecofin.com/actualites-numerique/2105-138682-securite-numerique-les-regulateurs-africains-adoptent-une-feuille-de-route-2026-2030), [Financial Afrik](https://www.financialafrik.com/2026/05/21/numerique-lafrique-veut-faire-de-la-gouvernance-des-donnees-un-levier-de-souverainete-et-dattractivite/)
- Sensibilisation jeunesse ARTCI (INJS, 28/01/2026) — [FratMat](https://www.fratmat.info/article/2639677/economie/protection-des-donnees-a-caractere-personnel-lartci-rappelle-leurs-droits-et-devoirs-a-des-milliers-de-jeunes)
