import copy
import json
import sys
import tempfile
import unittest
from pathlib import Path

BASIS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BASIS))
import export  # noqa: E402
import pflanzen as W  # noqa: E402
from bestand import Bestand, lade  # noqa: E402

FREI = {"status": "geprueft", "geprueft_von": "Testperson", "geprueft_am": "2027-01-02", "fachfreigabe_von": "Fachperson", "fachfreigabe_am": "2027-01-02"}


class PflanzenTest(unittest.TestCase):
    """Saison, Region, Verwechslung, Tradition: KDB-C30 und KDB-NEU-01."""

    @classmethod
    def setUpClass(cls):
        cls.katalog = Bestand(BASIS / "quelle").katalog
        cls.quelle = W.lies(BASIS / "quelle/pflanzen.json")

    def fehler(self, aendere, kennung="baerlauch"):
        daten = copy.deepcopy(self.quelle)
        aendere(next(e for e in W.alle(daten) if e["id"] == kennung))
        return " ".join(W.pruefe_pflanzen(self.katalog, daten))

    def test_quelle_hat_dieselbe_form_wie_am_protokoll(self):
        self.assertEqual(*(lade(BASIS / "schema" / f"{n}.schema.json")["$defs"]["quelle"] for n in ("pflanzen.v1", "protokolle.v1_1")))

    def test_regeln(self):
        self.assertEqual(self.fehler(lambda e: None), "")
        self.assertIn("braucht verwechslung", self.fehler(lambda e: e.update(verwechslung=[])))
        self.assertIn("braucht fundort", self.fehler(lambda e: e.update(fundort=None)))
        self.assertIn("braucht vorsicht", self.fehler(lambda e: e.update(vorsicht=[])))
        self.assertIn("Giftnotruf", self.fehler(lambda e: e.update(hinweis="Kein Ersatz für ärztlichen Rat. Ersetzt keine Beratung durch eine Fachperson.")))
        self.assertIn("Kein Ersatz für ärztlichen Rat", self.fehler(lambda e: e.update(hinweis="Giftnotruf.")))
        self.assertIn("keine Lagerware", self.fehler(lambda e: e["saison"][0].update(art="lager")))
        self.assertIn("keine gültige Quelle", self.fehler(lambda e: e["saison"][0].update(quelle_id="fehlt")))
        self.assertIn("Monate in Reihenfolge", self.fehler(lambda e: e["saison"][0].update(monate=[5, 3])))
        self.assertIn("ist doppelt", self.fehler(lambda e: e["saison"].append(e["saison"][0])))
        self.assertIn("höchstens 12", self.fehler(lambda e: e["saison"][0].update(monate=[13])))
        self.assertIn("darf nicht leer sein", self.fehler(lambda e: e.update(offen=" ")))
        self.assertIn("Lehre fehlt gibt es nicht", self.fehler(lambda e: e["tradition"][0].update(lehre="fehlt"), "ingwer"))
        self.assertIn("tradition", self.fehler(lambda e: e["aussagen"][0].update(herkunft="forschung"), "tcm-warm-kalt"))  # Eine Lehre gibt sich nie als Forschung aus.
        self.assertIn("Feld fehlt: grenze", self.fehler(lambda e: e.pop("grenze"), "tcm-warm-kalt"))

    def test_giftige_doppelgaenger_bleiben_giftig(self):
        soll = {"baerlauch": {"Convallaria majalis", "Colchicum autumnale", "Arum maculatum", "Tulipa", "Polygonatum multiflorum"}, "holunder": {"Sambucus ebulus", "Sambucus racemosa"}, "brennnessel": set()}
        wild = {p["id"]: {v["botanisch"] for v in p["verwechslung"] if v["giftig"]} for p in self.quelle["pflanzen"] if p["art"] == "wildpflanze"}
        self.assertEqual(wild, soll)
        kochen = next(p for p in self.quelle["pflanzen"] if p["id"] == "holunder")
        self.assertTrue(all(any("20 Minuten" in x["text"] for x in kochen[f]) for f in ("zubereitung", "vorsicht")))

    def test_keine_wirkung_keine_menge_kein_rat(self):
        for satz in ("Hilft gegen Husten.", "Die Pflanze lindert Schmerz.", "Stärkt das Immunsystem.", "Gilt als Heilpflanze.", "Ist sehr gesund."):
            self.assertIn("verspricht eine Wirkung", self.fehler(lambda e, s=satz: e["zubereitung"][0].update(text=s)), satz)
        for satz in ("Nimm 500 mg davon.", "Drei Blätter täglich essen.", "2 Tassen trinken."):
            self.assertIn("Menge zum Einnehmen", self.fehler(lambda e, s=satz: e["zubereitung"][0].update(text=s)), satz)
        for satz in ("Du solltest mehr davon essen.", "Das passt für dich.", "Dir fehlt Wärme."):
            self.assertIn("einem einzelnen Menschen", self.fehler(lambda e, s=satz: e["aussagen"][0].update(text=s), "tcm-warm-kalt"), satz)

    def test_freigabe_braucht_zwei_menschen(self):
        self.assertEqual(self.fehler(lambda e: e.update(FREI)), "")
        self.assertIn("fachfreigabe_von", self.fehler(lambda e: e.update(FREI, fachfreigabe_von=None)))
        self.assertIn("zwei verschiedene", self.fehler(lambda e: e.update(FREI, fachfreigabe_von="Testperson")))
        self.assertIn("Nur ein Mensch", self.fehler(lambda e: e.update(FREI, geprueft_von="Claude")))

    def test_export(self):
        echt = W.export_datei(self.quelle)
        self.assertEqual((echt["pflanzen"], echt["lehren"], len(echt["ungeprueft"])), ([], [], len(W.alle(self.quelle))))
        daten = copy.deepcopy(self.quelle)
        ingwer = next(p for p in daten["pflanzen"] if p["id"] == "ingwer")
        ingwer.update(FREI)
        self.assertEqual(W.export_datei(daten)["pflanzen"][0]["tradition"], [])  # Ohne die Lehre fehlt ihre Grenze.
        next(x for x in daten["lehren"] if x["lehre"] == "tcm").update(FREI)
        self.assertEqual([t["lehre"] for t in W.export_datei(daten)["pflanzen"][0]["tradition"]], ["tcm-warm-kalt"])
        with tempfile.TemporaryDirectory() as ordner:
            export.exportiere(ausgabe=Path(ordner) / "a", mit_entwuerfen=True)
            self.assertEqual(len(lade(Path(ordner) / "a/pflanzen.json")["pflanzen"]), len(self.quelle["pflanzen"]))

    def test_jeder_monat_hat_etwas(self):
        for monat in range(1, 13):
            r = W.saisonal(self.quelle["pflanzen"], monat)
            self.assertGreater(len(r["saison"]), 1, monat)
            self.assertFalse({"baerlauch", "holunder", "brennnessel"} & {x["id"] for x in r["saison"] + r["lager"]})

    def test_gemeinsame_faelle(self):
        f = json.loads((BASIS.parent / "leser/pflanzen-faelle.json").read_text("utf-8"))
        for fall in f["faelle"]:
            with self.subTest(fall["name"]):
                self.assertEqual(W.saisonal(f["pflanzen"], fall["monat"], fall["region"], fall["gesperrt"]), fall["ergebnis"])


if __name__ == "__main__":
    unittest.main()
