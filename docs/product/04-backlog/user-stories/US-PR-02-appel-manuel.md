---
id: US-PR-02
titre: Appel manuel
epic: EPIC-PR
priorité: Haute
points: 5
statut: Fait
persona: PERSONA-02
created: 2026-05-27
livré_le: 2026-03-21
référence: Sprint 3 — S3-01
---

# [US-PR-02] Appel manuel ✅

## 📝 Story

**En tant qu'**enseignant,
**Je veux** faire l'appel manuellement,
**Afin de** gérer les cas particuliers (élève sans QR, problème caméra, ATSEM maternelle).

## ✅ Statut : LIVRÉ (Sprint 3, 2026-03-21)

Livré via la story S3-01 « Saisie présences/absences (bulk + stats) ».

### Couvert par le code actuel :

- Backend : `backend/src/presences/` (controller + service + schema)
- Frontend : `frontend/src/app/features/presences/`
- Sessions Matin / Après-midi (S9-01)
- Statuts : Présent / Absent / Retard / Cantine
- Statistiques par classe et par élève (S9-03)
- Niveau session, unique index `ecoleId + classeId + date + session`

## 🧪 Tests existants

- Unit : `presences.service.spec.ts`
- E2E : couvert dans `cross-tenant-matrix.e2e-spec.ts`

## 📌 Notes

Cette story est conservée dans le backlog pour traçabilité et pour servir de base à US-PR-01 (QR) et US-PR-03 (alertes).
