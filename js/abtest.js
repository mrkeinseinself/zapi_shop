/* Zapi! – A/B-Test im Browser (seit 07.12.2026, Tag 51). Konzept: tracking/ab-test-konzept.md, Regeln: regeln/tracking.md.
   - Nur mit Haken „A/B-Tests“ im Banner (js/einwilligung.js, eigener Schalter, nur zusammen mit Statistik).
     Vorher, ohne Haken und nach Widerruf: immer Variante A, nichts gespeichert.
   - Die DATENBANK würfelt (Funktion ab_assign) und gibt eine zufällige Testnummer zurück. Seit 10.12.2026 nur mit einer
     Statistik-Sitzung aus der Datenbank (window.ZapiStatistik.sitzung), je Sitzung höchstens eine Zuteilung. Der Browser merkt sich
     Testnummer und Variante in localStorage „zapi-abtest“ = {"test","token","variante","bis"}, längstens bis Testende.
   - Gezählt wird nach der Testnummer (track_event schlägt die Variante selbst nach). Wer „variante“ im Speicher ändert,
     ändert nur die eigene Ansicht, nicht die Zählung.
   - Variante B tauscht nur Texte an Elementen mit data-ab-test="<TEST>" gegen data-ab-b (per textContent).
   Schnittstelle: window.ZapiAbtest.bereit() → Promise mit {test, token, variante} oder null; .vergiss(); Ereignis „zapi:abtest“. */
(function () {
  "use strict";

  var TEST = "versandhinweis-probelauf";   // Probelauf; für einen echten Test neue ID (ab_tests) und hier eintragen
  var SCHLUESSEL = "zapi-abtest";
  var WARTEN_MS = 1500;                    // so lange wartet die Statistik höchstens auf die Zuteilung
  var aktuell = null, laufend = null;

  function erlaubt() { return !!(window.ZapiEinwilligung && window.ZapiEinwilligung.abtest && window.ZapiEinwilligung.abtest()); }

  function lies() {
    try {
      var a = JSON.parse(localStorage.getItem(SCHLUESSEL) || "null");
      if (!a) return null;
      var gueltig = a.test === TEST && /^[0-9a-f-]{36}$/.test(a.token) && (a.variante === "A" || a.variante === "B") && new Date(a.bis) > new Date();
      if (gueltig) return a;
      localStorage.removeItem(SCHLUESSEL);   // anderer oder abgelaufener Test: Nummer weg
    } catch (e) { /* Speicher gesperrt oder kaputt */ }
    return null;
  }

  // Variante zeigen: B tauscht den Text, A stellt den Originaltext wieder her
  function zeige(v) {
    document.querySelectorAll("[data-ab-test]").forEach(function (el) {
      if (el.getAttribute("data-ab-test") !== TEST) return;
      if (!el.hasAttribute("data-ab-a")) el.setAttribute("data-ab-a", el.textContent);
      el.textContent = v === "B" ? el.getAttribute("data-ab-b") : el.getAttribute("data-ab-a");
    });
  }

  function vergiss() {
    try { localStorage.removeItem(SCHLUESSEL); } catch (e) { /* nichts */ }
    aktuell = null; laufend = null;
    zeige("A");
  }

  function zuteilen() {
    if (!erlaubt()) return Promise.resolve(null);
    if (aktuell) return Promise.resolve(aktuell);
    var a = lies();
    if (a) { aktuell = a; zeige(a.variante); return Promise.resolve(a); }
    if (!window.ZapiDb || !window.ZapiStatistik || !window.ZapiStatistik.sitzung) return Promise.resolve(null);
    if (!laufend) {
      laufend = window.ZapiStatistik.sitzung().then(function (sitzung) {
        if (!sitzung) return { data: null };
        return window.ZapiDb.rpc("ab_assign", { p_test_id: TEST, p_sitzung: sitzung });
      }).then(function (r) {
        var d = r && r.data;
        // null = kein laufender Test, Admin oder Bremse: Seite bleibt A, nichts gespeichert
        if (!d || !erlaubt() || (d.variant !== "A" && d.variant !== "B") || d.test !== TEST) { laufend = null; return null; }
        aktuell = { test: d.test, token: d.token, variante: d.variant, bis: d.bis };
        try { localStorage.setItem(SCHLUESSEL, JSON.stringify(aktuell)); } catch (e) { /* ohne Speicher gilt sie bis zum Neuladen */ }
        zeige(aktuell.variante);
        document.dispatchEvent(new CustomEvent("zapi:abtest", { detail: { variante: aktuell.variante } }));
        return aktuell;
      }).catch(function () { laufend = null; return null; });
    }
    return laufend;
  }

  function bereit() {
    return Promise.race([zuteilen(), new Promise(function (ok) { setTimeout(function () { ok(null); }, WARTEN_MS); })]);
  }

  // Einwilligung: Haken A/B-Tests → zuteilen; ohne Haken oder Widerruf → Nummer löschen, A zeigen
  document.addEventListener("zapi:einwilligung", function (e) {
    if (e.detail && e.detail.statistik && e.detail.abtest) zuteilen(); else vergiss();
  });

  window.ZapiAbtest = { bereit: bereit, vergiss: vergiss, TEST: TEST };

  function start() {
    if (erlaubt()) zuteilen();
    else { try { if (localStorage.getItem(SCHLUESSEL)) localStorage.removeItem(SCHLUESSEL); } catch (e) { /* nichts */ } }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
