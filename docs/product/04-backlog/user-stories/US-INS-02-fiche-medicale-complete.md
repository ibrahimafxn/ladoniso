---
id: US-INS-02
titre: Fiche médicale complète (vaccinations, Doliprane, assurance)
epic: EPIC-INS
priorité: Critique
points: 5
statut: Fait
sprint: —
persona: PERSONA-04
created: 2026-08-15
updated: 2026-08-15
---

# [US-INS-02] Fiche médicale complète (vaccinations, Doliprane, assurance)

## 📝 Story

**En tant qu'** éducatrice de la petite enfance
**Je veux** savoir immédiatement si un enfant est à jour de ses vaccins et si ses parents m'autorisent à lui donner du Doliprane au-delà de 38,5 °C
**Afin de** décider en sécurité quand l'enfant a de la fièvre, sans appeler la direction ni fouiller un dossier

## 🎯 Contexte & valeur

Le parent saisit et **signe** ces deux informations sur la fiche médicale du dossier. Elles ne sont écrites nulle part : `buildSante()` ne reprend que les allergies, l'asthme, l'eczéma, les autres problèmes, les antécédents, les traitements et le médecin.

Deux défauts s'ajoutent :

1. `SanteSubdoc` n'a que quatre champs. `buildSante()` **concatène** asthme, eczéma, autres problèmes et antécédents dans une seule chaîne `pathologies`, ce qui les rend non requêtables et non modifiables séparément.
2. Le poids, la taille, la date de mesure et le numéro d'assurance maladie sont collectés puis abandonnés.

Le seuil de 38,5 °C figure sur le document signé : il doit être **stocké avec l'autorisation**, pas codé en dur, pour rester opposable si l'école le fait évoluer.

## ✅ Critères d'acceptation

### Scénario 1 : Statut vaccinal exploitable

```gherkin
Given un dossier où le parent déclare les vaccinations obligatoires à jour
When la directrice valide le dossier
Then la fiche élève porte vaccinationsAJour = true avec la date de déclaration
And la directrice peut lister les élèves dont le statut vaccinal n'est pas à jour
```

### Scénario 2 : Autorisation Doliprane avec son seuil

```gherkin
Given un dossier où le parent autorise l'administration de Doliprane au-delà de 38,5 °C
When la directrice valide le dossier
Then la fiche élève porte l'autorisation, le seuil de 38.5 et la date de signature
And l'obligation de contacter le parent au préalable est conservée avec l'autorisation
```

### Scénario 3 : Fin de la concaténation des pathologies

```gherkin
Given un dossier déclarant asthme = true, eczéma = false et "intolérance au lactose" en autres
When la directrice valide le dossier
Then asthme et eczéma sont stockés comme des indicateurs distincts
And "intolérance au lactose" est stocké dans un champ libre séparé
And aucune de ces valeurs n'est fusionnée dans une chaîne unique
```

### Scénario 4 : Données sensibles chiffrées au champ

```gherkin
Given une fiche médicale renseignée
When elle est écrite en base
Then allergies, antécédents, traitements et contact médecin sont chiffrés individuellement
And les indicateurs catégoriels (asthme, eczéma, vaccinations) restent en clair pour être requêtables
```

### Scénario 5 : Mesures et assurance conservées

```gherkin
Given un dossier renseignant poids, taille et numéro d'assurance maladie
When la directrice valide le dossier
Then ces valeurs sont portées par la fiche médicale avec leur date de relevé
```

## 🔗 Dépendances

- [ ] Validation DPO sur la durée de conservation des données de santé (n'empêche pas la livraison)

## 🛠️ Notes techniques

- Schémas Mongoose : `eleves/eleve.schema.ts` — extension de `SanteSubdoc`.
- Service : `inscriptions/inscriptions.service.ts` — `buildSante()`.
- Chiffrement : `CryptoService.encryptIfPresent` par champ, comme l'existant. Les indicateurs booléens restent en clair (même raisonnement que `VulnerabiliteSubdoc` : seuls des comptages agrégés en sortent).
- Rétrocompatibilité : les fiches existantes conservent leur `pathologies` concaténé ; les nouveaux champs sont optionnels.

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Sécurité | AES-256 au champ pour les données de santé nominatives ; RBAC inchangé |
| Conformité | Minimisation ARTCI : aucun champ de santé exposé aux rôles non habilités |
| Compatibilité | Champs optionnels, aucune migration bloquante |

## 🧪 Plan de tests

- [x] Tests unitaires : construction de la fiche médicale depuis un dossier complet, puis vide
- [x] Chiffrement : vérifier qu'allergies/antécédents/traitements ne sont pas lisibles en clair en base
- [x] Non-régression : les fiches sans les nouveaux champs restent chargeables
- [ ] Recette manuelle : contrôle de l'affichage de la fiche santé côté directrice

## 📌 Notes

Perte de données à caractère **sécuritaire** : le parent croit avoir donné l'information, l'équipe ne l'a pas. Priorité critique.
