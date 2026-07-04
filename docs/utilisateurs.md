# Utilisateurs finaux du système — ENT Maternelle

## Vue d'ensemble

L'ENT (Espace Numérique de Travail) maternelle est destiné à 5 types d'utilisateurs avec des niveaux d'accès distincts.

---

## 👨‍💼 Directeur / Directrice

Gère l'école au quotidien. Il utilise le tableau de bord, supervise les sections, valide les inscriptions, accède aux dossiers complets élèves. C'est l'administrateur pédagogique.

**Exemple école française :** La directrice de l'école maternelle Pasteur à Lyon.

**Rôle système :** `DIRECTEUR`

---

## 👩‍🏫 Enseignant(e)

Responsable d'une ou plusieurs classes (PS, MS, GS). Saisit les présences, évalue les acquis, alimente le portfolio, publie à l'agenda.

**Exemple :** L'enseignante de la classe MS Tournesol.

**Rôle système :** `ENSEIGNANT`

---

## 🧹 ATSEM (Agent Territorial Spécialisé des Écoles Maternelles)

Assiste l'enseignant en classe. Peut saisir les présences et consulter la liste des élèves de sa section. **Note :** l'accès aux données médicales (Santé/PAI) est réservé aux ENSEIGNANTS/DIRECTEURS/ADMIN dans l'implémentation actuelle ; à élargir si politique d'établissement l'exige.

**Exemple :** L'ATSEM qui accompagne la classe PS le matin.

**Rôle système :** `ATSEM`

---

## 👨‍👩‍👧 Parents / Responsables légaux

Consultent le dossier de leur(s) enfant(s) uniquement : portfolio, acquis, agenda, messages de l'école. Ne voient pas les autres élèves.

**Exemple :** Le père de Kardigué Coulibaly qui veut voir les photos du portfolio et les évaluations du trimestre.

**Rôle système :** `PARENT`

---

## 🔧 Admin système

Crée les comptes, configure l'école, gère les accès. Accès total.

**Exemple :** Le responsable informatique de la mairie ou de la DSI.

**Rôle système :** `ADMIN`

---

## Matrice des accès par rôle

| Fonctionnalité     | Admin | Directeur | Enseignant | ATSEM | Parent       |
|--------------------|:-----:|:---------:|:----------:|:-----:|:------------:|
| Tableau de bord    | ✅    | ✅        | ❌         | ❌    | ❌           |
| Élèves (liste)     | ✅    | ✅        | ✅ section | ✅ section | Ses enfants |
| Sections           | ✅    | ✅        | ❌         | ❌    | ❌           |
| Présences          | ✅    | ✅        | ✅         | ✅    | ❌           |
| Acquis (saisie)    | ✅    | ✅        | ✅         | ❌    | ❌           |
| Acquis (synthèse)  | ✅    | ✅        | ✅         | ✅    | Ses enfants  |
| Portfolio          | ✅    | ✅        | ✅         | ❌    | Ses enfants  |
| Santé              | ✅    | ✅        | ✅         | ❌    | ❌           |
| Messages           | ✅    | ✅        | ✅         | ✅    | ✅           |
| Agenda             | ✅    | ✅        | ✅         | ✅    | ✅           |
| Inscriptions       | ✅    | ✅        | ❌         | ❌    | ❌           |
| Référentiel        | ✅    | ✅        | ❌         | ❌    | ❌           |

> **Source de vérité** : cette matrice reflète les décorateurs `@Roles` du backend NestJS. Les guides utilisateurs et le README en dérivent. Toute évolution se fait d'abord dans le code, puis la matrice est mise à jour.

---

## Notes

- Les parents accèdent uniquement aux données de leurs propres enfants (filtrage par `parentIds` sur le document élève).
- Les fonctionnalités "Présences" et "Santé" sont masquées dans la navigation pour les comptes `PARENT`.
- Le rôle `ENSEIGNANT` et `ATSEM` partagent actuellement les mêmes accès nav pour plusieurs fonctionnalités — un affinage par rôle est possible si besoin.
- Les comptes parents sont créés par le directeur depuis la fiche élève, avec un mot de passe provisoire à changer à la première connexion.
