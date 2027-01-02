// Erfundener Stand aus SOV im Format sov.einstieg.v3, Schlüssel wie JSON.encoder in der iOS-App (snake_case, ISO-Datum).
export const SOV = {
  format: "sov.einstieg.v3", exportiert_am: "2026-12-30T08:15:00Z", absicht: "alarm", phase: "S", alarm_version: "alarm-1", belastung: 8, coach_freigabe: true,
  geteilte_areas: ["BODY", "WORK"], selbstbild: "Rajas, Belastung 8 von 10", coach_bild: null, anker: ["Morgenrunde"], non_negotiables: ["Abendessen mit Familie"], warnsignale: ["Gereizt"], laeuft_gut: ["WORK"],
  person_profile: { self_description: "GEHEIM Profiltext", life_phase: ["office_fixed"] },
  dosha: { version: "d1", datum: "2026-12-01T00:00:00Z", vollstaendig: true, antworten: { d_haut: "GEHEIM Dosha" } },
  zustand: { energie: 0.8, angenehm: 0.2, zonen: ["GEHEIM Zone"], bestaetigt: "rajas", rule_version: "guna-1" },
  probleme: [{ id: "p1", titel: "Rücken tut weh", area: "BODY", rang: 1, wochenschritt: "Jeden Tag zehn Minuten gehen" }, { id: "p2", titel: "GEHEIM Schulden", area: "FINANCE", rang: 2, wochenschritt: "x" }],
  ziele: [{ id: "A", area: "WORK", titel: "Um 18 Uhr Schluss", warum: "Mehr Abend", horizont: "quartal", minuten_pro_woche: 30, entscheidung: "aktiv", kosten_pro_monat: 99 }],
  zielwege: [{ titel: "Kniebeuge lernen", area: "BODY", beginn: "2026-12-01T00:00:00Z", wochen: 8, erledigt: 12, tests: [{ faehigkeit: "GEHEIM Test", wert: 5, woche: 1, datum: "2026-12-02T00:00:00Z" }] }],
  gesundheitsfragen: { blutdruck: true, herz: false, "GEHEIM_frage": true },
};
