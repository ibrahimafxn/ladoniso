"""Contrôle documentaire COSSEF. Ne modifie jamais le registre ni la production."""
import argparse
import csv
from datetime import date
from pathlib import Path

REGISTRE = Path(__file__).resolve().parents[1] / "docs/mali/SUIVI_RECETTE_V1_0_0.csv"
PERIMETRES = {
    "Pilote": "P01 P02 P03 P04 P06 P07 P16 P17 D05 D06 D07 D08 D12 D14 T01 T02 T03 T04 T05 T11",
    "Écart": "P08 D01 D02 D09",
    "Conditionnel": "P14 D10 D17 T12",
    "Complément": "P05 P09 P10 P11 P12 P13 P15 P18 P19 D03 D04 D11 D13 D15 D16 T06 T07 T08 T09 T10",
    "Bloquant": "C01 C02 C03 C04 C05 C06 C07 C08 C09",
}
ATTENDUS = {code: groupe for groupe, codes in PERIMETRES.items() for code in codes.split()}
PREUVES = ("Responsable", "Date", "Version frontend", "Version API", "Preuve anonymisée")


def lire(path):
    with path.open(encoding="utf-8-sig", newline="") as fichier:
        return list(csv.DictReader(fichier, delimiter=";", strict=True))


def verifier(lignes, cible):
    erreurs, vus, versions = [], set(), set()
    for ligne in lignes:
        if None in ligne or None in ligne.values():
            erreurs.append("Ligne CSV mal formée")
            continue
        row = {k: v.strip() for k, v in ligne.items()}
        code = row["ID"]
        if code in vus or code not in ATTENDUS:
            erreurs.append(f"{code} inconnu ou dupliqué")
            continue
        vus.add(code)
        groupe = ATTENDUS[code]
        if row["Périmètre"] != groupe:
            erreurs.append(f"{code} périmètre modifié")
        if cible == "pilote" and groupe in ("Complément", "Conditionnel"):
            continue
        resultat = row["Résultat pilote"]
        decision = row["Décision v1"]
        motifs = []
        if groupe == "Bloquant" or cible == "pilote":
            if resultat != "Validé" and not (
                code in ("D02", "D09") and resultat == "Hors pilote"
            ):
                motifs.append("validation pilote attendue")
        elif decision not in ("Validé", "Report accepté"):
            motifs.append("décision v1 attendue")
        if any(not row[k] for k in PREUVES):
            motifs.append("preuve incomplète")
        else:
            try:
                if date.fromisoformat(row["Date"]) > date.today():
                    motifs.append("date future")
            except ValueError:
                motifs.append("date incorrecte")
            if cible == "pilote" or groupe == "Bloquant" or decision == "Validé":
                versions.add((row["Version frontend"], row["Version API"]))
        if row["Anomalie"] and not row["Contre-test"]:
            motifs.append("contre-test manquant")
        if motifs:
            erreurs.append(f"{code} — {', '.join(motifs)}")
    erreurs.extend(f"{code} absent" for code in sorted(ATTENDUS.keys() - vus))
    if len(versions) > 1:
        erreurs.append("Les validations portent sur plusieurs versions")
    return erreurs


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cible", choices=("pilote", "v1"))
    parser.add_argument("--registre", type=Path, default=REGISTRE)
    args = parser.parse_args()
    try:
        erreurs = verifier(lire(args.registre), args.cible)
    except (OSError, KeyError, csv.Error, UnicodeError) as exc:
        parser.error(str(exc))
    for erreur in erreurs:
        print(erreur)
    print(f"{args.cible} — {len(erreurs)} blocage(s) documentaire(s). Décision humaine requise.")
    raise SystemExit(int(bool(erreurs)))
