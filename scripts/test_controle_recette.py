import unittest
from datetime import date

from controle_recette import REGISTRE, lire, verifier


class ControleRecette(unittest.TestCase):
    def setUp(self):
        self.rows = lire(REGISTRE)
        for row in self.rows:
            row.update({
                "Résultat pilote": "Validé", "Décision v1": "Validé",
                "Responsable": "QA", "Date": date.today().isoformat(),
                "Version frontend": "ui1", "Version API": "api1",
                "Preuve anonymisée": "test", "Anomalie": "", "Contre-test": "",
            })

    def test_complet(self):
        self.assertEqual(len(self.rows), 57)
        for cible in ("pilote", "v1"):
            self.assertEqual(verifier(self.rows, cible), [])

    def test_retrait_et_doublon(self):
        self.rows[-1] = self.rows[0]
        self.assertEqual(len(verifier(self.rows, "pilote")), 2)

    def test_preuve_version_et_anomalie(self):
        for champ, valeur in [("Date", "invalide"), ("Preuve anonymisée", ""),
                              ("Version API", "api2"), ("Anomalie", "ouverte"),
                              ("Périmètre", "Complément")]:
            with self.subTest(champ=champ):
                rows = [dict(self.rows[0], **{champ: valeur}), *self.rows[1:]]
                self.assertTrue(verifier(rows, "pilote"))

    def test_report_ne_leve_pas_un_blocage_transversal(self):
        self.rows[-1].update({"Résultat pilote": "Hors pilote", "Décision v1": "Report accepté"})
        self.assertTrue(verifier(self.rows, "v1"))

    def test_hors_pilote_exige_decision_finale(self):
        row = next(r for r in self.rows if r["ID"] == "D09")
        row.update({"Résultat pilote": "Hors pilote", "Décision v1": "Ouverte"})
        self.assertFalse(verifier(self.rows, "pilote"))
        self.assertTrue(verifier(self.rows, "v1"))
        row["Décision v1"] = "Report accepté"
        self.assertFalse(verifier(self.rows, "v1"))


if __name__ == "__main__":
    unittest.main()
