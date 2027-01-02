// Ort, Tageslicht und Mond, alles hier berechnet (Doc 103, P14). Kein Dienst erfährt den Namen des Ortes.
// Koordinaten stehen auf eine Nachkommastelle gerundet, das sind rund zehn Kilometer. Genauer fragt die App nicht.

export type Ort = { name: string; lat: number; lon: number };
const ORTE: Ort[] = `Aachen 50.8 6.1|Aschaffenburg 50.0 9.1|Augsburg 48.4 10.9|Bamberg 49.9 10.9|Basel 47.6 7.6|Bayreuth 49.9 11.6|Berlin 52.5 13.4|Bern 46.9 7.4|Bielefeld 52.0 8.5|Bochum 51.5 7.2|Bonn 50.7 7.1|Braunschweig 52.3 10.5|Bremen 53.1 8.8|Bremerhaven 53.5 8.6|Chemnitz 50.8 12.9|Cottbus 51.8 14.3|Darmstadt 49.9 8.7|Dortmund 51.5 7.5|Dresden 51.1 13.7|Duisburg 51.4 6.8|Düsseldorf 51.2 6.8|Erfurt 51.0 11.0|Erlangen 49.6 11.0|Essen 51.5 7.0|Flensburg 54.8 9.4|Frankfurt 50.1 8.7|Freiburg 48.0 7.8|Fulda 50.6 9.7|Gelsenkirchen 51.5 7.1|Gera 50.9 12.1|Gießen 50.6 8.7|Görlitz 51.2 15.0|Göttingen 51.5 9.9|Graz 47.1 15.4|Greifswald 54.1 13.4|Hagen 51.4 7.5|Halle 51.5 12.0|Hamburg 53.6 10.0|Hamm 51.7 7.8|Hannover 52.4 9.7|Heidelberg 49.4 8.7|Heilbronn 49.1 9.2|Hildesheim 52.2 10.0|Ingolstadt 48.8 11.4|Innsbruck 47.3 11.4|Jena 50.9 11.6|Kaiserslautern 49.4 7.8|Karlsruhe 49.0 8.4|Kassel 51.3 9.5|Kempten 47.7 10.3|Kiel 54.3 10.1|Klagenfurt 46.6 14.3|Koblenz 50.4 7.6|Köln 50.9 7.0|Konstanz 47.7 9.2|Krefeld 51.3 6.6|Landshut 48.5 12.2|Leipzig 51.3 12.4|Leverkusen 51.0 7.0|Linz 48.3 14.3|Lübeck 53.9 10.7|Ludwigshafen 49.5 8.4|Lüneburg 53.2 10.4|Luzern 47.1 8.3|Magdeburg 52.1 11.6|Mainz 50.0 8.3|Mannheim 49.5 8.5|Marburg 50.8 8.8|Mönchengladbach 51.2 6.4|München 48.1 11.6|Münster 52.0 7.6|Neubrandenburg 53.6 13.3|Nürnberg 49.5 11.1|Offenbach 50.1 8.8|Offenburg 48.5 7.9|Oldenburg 53.1 8.2|Osnabrück 52.3 8.0|Paderborn 51.7 8.8|Passau 48.6 13.5|Pforzheim 48.9 8.7|Plauen 50.5 12.1|Potsdam 52.4 13.1|Ravensburg 47.8 9.6|Regensburg 49.0 12.1|Reutlingen 48.5 9.2|Rosenheim 47.9 12.1|Rostock 54.1 12.1|Saarbrücken 49.2 7.0|Salzburg 47.8 13.0|Schwerin 53.6 11.4|Siegen 50.9 8.0|Solingen 51.2 7.1|St. Gallen 47.4 9.4|Stralsund 54.3 13.1|Stuttgart 48.8 9.2|Trier 49.8 6.6|Tübingen 48.5 9.1|Ulm 48.4 10.0|Weimar 51.0 11.3|Wien 48.2 16.4|Wiesbaden 50.1 8.2|Wilhelmshaven 53.5 8.1|Wolfsburg 52.4 10.8|Wuppertal 51.3 7.2|Würzburg 49.8 9.9|Zürich 47.4 8.5|Zwickau 50.7 12.5`
  .split("|").map(z => { const t = z.split(" "); const [lat, lon] = t.splice(-2).map(Number); return { name: t.join(" "), lat, lon }; });
export const ORTSNAMEN = ORTE.map(o => o.name);

const glatt = (t: string) => " " + t.toLowerCase().replaceAll("ä", "ae").replaceAll("ö", "oe").replaceAll("ü", "ue").replaceAll("ß", "ss").replace(/[^a-z]+/g, " ").trim() + " ";
/** Findet die Stadt im frei geschriebenen Wohnort, auch in „Köln-Ehrenfeld“. null, wenn keine bekannte dabei ist. */
export function ortFuer(wohnort: string | null | undefined): Ort | null {
  const t = glatt(wohnort ?? "");
  // „Frankfurt (Oder)“ und „Halle (Westfalen)“ liegen woanders als die großen Namensvettern. Lieber kein Wetter als das falsche.
  if (/ frankfurt (an der )?oder | halle westf/.test(t)) return null;
  return ORTE.find(o => t.includes(glatt(o.name))) ?? null;
}

const rad = Math.PI / 180, TAG = 86_400_000, J2000 = Date.UTC(2000, 0, 1, 12);

/** Auf- und Untergang an einem Kalendertag, auf wenige Minuten genau. null, wenn die Sonne dort an dem Tag nicht auf- oder untergeht. */
export function sonne(tag: string, { lat, lon }: Pick<Ort, "lat" | "lon">): { auf: Date; unter: Date } | null {
  const n = Math.round((Date.parse(tag + "T12:00:00Z") - J2000) / TAG) - lon / 360;
  const M = (357.5291 + 0.98560028 * n) % 360;
  const C = 1.9148 * Math.sin(M * rad) + 0.02 * Math.sin(2 * M * rad) + 0.0003 * Math.sin(3 * M * rad);
  const L = (M + C + 180 + 102.9372) % 360;
  const mittag = J2000 + (n + 0.0053 * Math.sin(M * rad) - 0.0069 * Math.sin(2 * L * rad)) * TAG;
  const dek = Math.asin(Math.sin(L * rad) * Math.sin(23.44 * rad));
  const cos = (Math.sin(-0.833 * rad) - Math.sin(lat * rad) * Math.sin(dek)) / (Math.cos(lat * rad) * Math.cos(dek));
  if (Math.abs(cos) > 1) return null;
  const halb = (Math.acos(cos) / rad / 360) * TAG;
  return { auf: new Date(mittag - halb), unter: new Date(mittag + halb) };
}

const SYNODISCH = 29.530588853, NEUMOND = Date.UTC(2000, 0, 6, 18, 14);
/** Mondphase als Wort. Nur Anzeige, daraus folgt nichts. */
export function mond(jetzt: Date): string {
  const alter = ((((jetzt.getTime() - NEUMOND) / TAG) % SYNODISCH) + SYNODISCH) % SYNODISCH;
  const nah = (x: number) => Math.abs(alter - x) <= 1;
  if (alter <= 1 || alter >= SYNODISCH - 1) return "Neumond";
  if (nah(SYNODISCH / 2)) return "Vollmond";
  if (nah(SYNODISCH / 4)) return "Halbmond, zunehmend";
  if (nah((SYNODISCH * 3) / 4)) return "Halbmond, abnehmend";
  return alter < SYNODISCH / 2 ? "zunehmender Mond" : "abnehmender Mond";
}
