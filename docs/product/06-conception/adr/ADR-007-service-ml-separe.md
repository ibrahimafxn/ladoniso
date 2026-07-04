---
id: ADR-007
titre: Service ML/IA séparé (Python/FastAPI) plutôt qu'intégré dans NestJS
date: 2026-05-10
statut: Accepted
décideurs: [CdP, Lead Dev, Data Lead pressenti]
consultés: [RSSI, DPO]
informés: [Équipe]
---

# ADR-007 — Service ML séparé

## Contexte

Le backlog prévoit des fonctionnalités IA (EPIC-IA, US-IA-01/02) :
- Détection d'absences anormales (US-IA-01, livraison R1.5)
- Analyse prédictive de décrochage (US-IA-02, R2.0)
- Suggestions pédagogiques aux enseignants (R2.5+)
- Possibles transcriptions audio / TTS pour parents illettrés (R2.0+)

Contraintes :
- **Humain dans la boucle obligatoire** (RGPD art. 22 + C-ETH-02) : pas de décision auto sur enfant.
- Performance : pas de blocage des routes synchrones par calculs ML.
- Souveraineté : pas d'envoi de données scolaires vers API externes (OpenAI, Google etc.) sans cadre.
- Évolutivité : possibilité de scaler ML indépendamment.

Trois options ont été évaluées.

## Options envisagées

### Option 1 : Service Python/FastAPI séparé (microservice)
- ✅ Écosystème Python = standard ML/IA (scikit-learn, transformers, pandas, numpy).
- ✅ Découplé du backend principal — scaling indépendant.
- ✅ Maintenance équipe Data dédiée possible.
- ✅ Communication via HTTP/REST (async possible).
- ❌ Stack supplémentaire à opérer (Python runtime, deps).
- ❌ Inter-service latency.

### Option 2 : Intégré dans NestJS (TensorFlow.js / ONNX Runtime Node)
- ✅ Stack unique TypeScript.
- ✅ Pas d'inter-service latency.
- ❌ Écosystème ML Node.js bien moins riche que Python.
- ❌ Inférence performante mais entraînement / data science limité.
- ❌ Couplage perfo : un calcul ML lourd bloque les autres routes.

### Option 3 : API externes (OpenAI, Anthropic, etc.)
- ✅ Pas d'infrastructure ML à opérer.
- ✅ État de l'art LLM accessible.
- ❌ ⚠️ Données sortent de CI (incompatible souveraineté pour données enfants nominatives).
- ❌ Coût récurrent par appel.
- ❌ Lock-in fournisseur.
- ❌ Pas d'humain dans la boucle natif.

## Décision

> **Option 1 retenue** : **Service ML séparé en Python/FastAPI**, déployé à partir de R1.5, communiquant avec NestJS via HTTP interne sécurisé.

## Justification

- Les usages ML (détection anomalies, prédictions) sont **statistiques classiques** (séries temporelles, classification) — adaptés à Python + scikit-learn / lightGBM avant tout LLM.
- La séparation permet de **scaler ML indépendamment** et d'isoler les latences (calculs lourds ne bloquent pas les routes utilisateurs).
- L'**humain dans la boucle** est gardé côté NestJS : le service ML produit des *suggestions* taguées, le backend les enregistre dans la BD comme alertes à valider par direction/IEPP.
- La **souveraineté** est préservée : données restent en CI, modèles entraînés sur infra CI.
- Évite la dépendance à des API externes.

## Conséquences

### Positives
- Stack Python = écosystème ML complet (entraînement + inférence).
- Découplage = pas d'impact perfo sur API publique.
- Scaling et déploiement indépendants.
- Réutilisable comme service interne (transcription, TTS futurs).

### Négatives / Trade-offs acceptés
- Stack supplémentaire à opérer (Python + image Docker).
- Compétence ML/Python à acquérir dans l'équipe.
- Inter-service latency (acceptable car async).

## Architecture cible

```
┌──────────────────────────────────────────────────────┐
│  NestJS API                                          │
│  └─ AlerteService                                    │
│     └─ HttpClient → http://ml-service:8000/predict   │
│        (async, timeout 5s, fallback : alert manuel)  │
└──────────────────────────────────────────────────────┘
                    ↓
┌──────────────────────────────────────────────────────┐
│  ml-service (Python FastAPI)                         │
│  ├─ POST /predict/anomaly-absence                    │
│  │   { eleveId, historique } → { score, raison }     │
│  ├─ POST /predict/dropout-risk                       │
│  │   { eleveId, features } → { risk, top_factors }   │
│  └─ POST /transcribe-audio (R2.0)                    │
│      { audio_url } → { text, confidence }            │
│  └─ Stockage features Redis cache + MongoDB read-only│
└──────────────────────────────────────────────────────┘
```

## Plan de mitigation

- **Cache des features** (Redis) pour ne pas recalculer en continu.
- **Fallback gracieux** : si ml-service down, NestJS fonctionne sans alerte IA (dégradation acceptable).
- **Audit log des prédictions** : tout score IA stocké pour traçabilité et débias.
- **Humain dans la boucle obligatoire** : aucune action automatique sur un enfant, seulement notification direction/IEPP avec contexte.
- **Réversibilité** : les modèles peuvent être réentraînés si biais détecté.
- **Tests adversariaux** : vérifier que le service ne produit pas de stigmatisation systématique (genre, origine, école…).

## Métriques de succès

- Latence service ML p95 < 1s pour 90% des prédictions.
- Disponibilité ml-service ≥ 99% (non bloquant).
- Taux de faux positifs alertes IA < 15%.
- Taux d'acceptation par direction des suggestions ≥ 50%.
- 0 incident éthique (stigmatisation, biais avéré).

## Évolution prévisible

- **R1.5** : MVP détection absences anormales (modèle simple : seuil + saisonnalité).
- **R2.0** : prédiction décrochage (gradient boosting sur historique multi-année).
- **R2.5** : transcription audio FR-CI pour parents illettrés (modèle Whisper local possible).
- **R3.0+** : LLM local (Llama, Mistral) pour assistance enseignants (avec garde-fous).

## Liens

- [ADR-002 — NestJS](ADR-002-nestjs-angular-stack.md)
- [US-IA-01 — Absences anormales](../../04-backlog/user-stories/US-IA-01-absences-anormales.md)
- [US-IA-02 — Analyse prédictive](../../04-backlog/user-stories/US-IA-02-analyse-predictive.md)
- [EPIC-IA](../../04-backlog/epics/EPIC-IA-analyses-avancees.md)
- [RGPD §10 — décision automatisée art. 22](../../10-conformite/RGPD.md)
- [CONTRAINTES §C-ETH-02](../../02-expression-besoin/CONTRAINTES.md)

## Historique

| Date | Action | Auteur |
|------|--------|--------|
| 2026-05-10 | Création + Accepted | CdP + Lead Dev |
