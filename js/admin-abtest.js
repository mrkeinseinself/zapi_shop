/* Zapi! – Verwaltung, Reiter „A/B-Tests“: Tests ansehen und Entwürfe planen (seit 07.12.2026, Tag 51).
   Entscheidung Projektinhaber 07.12.2026: nur ansehen und Entwürfe speichern; Starten und Beenden bleiben im SQL Editor.
   Der Reiter zeigt dafür den fertigen SQL-Befehl zum Kopieren. Ablauf: tracking/ab-test-ablauf.md.
   Links die Tests (ab_tests, nur Admin lesbar), rechts fünf Schritte: Hypothese, Varianten, Kennzahlen, Stichprobe und Laufzeit, Prüfen.
   Speichern nur über die Datenbankfunktion ab_test_speichern (Migration 20261207130000): nur Admin, nur Status „entwurf“,
   die Stichprobe rechnet die Datenbank. Laufende und beendete Tests sind hier nur zu lesen (Plan-Sperre in der Datenbank).
   Alles per textContent, kein innerHTML. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var zahl = new Intl.NumberFormat("de-DE");
  var datum = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium" });
  var NAMEN = { laeuft: "läuft", beendet: "beendet", entwurf: "Entwurf" };
  var KENNZAHL = { warenkorb_quote: "Warenkorb-Quote", bestellquote: "Bestellquote", topping_quote: "Topping-Quote" };
  var TITEL = ["Hypothese", "Varianten", "Kennzahlen", "Stichprobe und Laufzeit", "Prüfen und starten"];
  var PRUEF = [
    "Beide Fassungen nennen die Pflichthinweise (Preis, „inkl. MwSt.“ bzw. „zzgl. Versand“).",
    "B behauptet nur, was stimmt.",
    "Banner fragt „A/B-Tests“ getrennt ab, die Datenschutzseite beschreibt den Test.",
    "Im Code: Element mit data-ab-test=\"Test-ID\" und data-ab-b=\"B-Text\"; TEST in js/abtest.js ist die Test-ID.",
    "Probelauf mit zwei Browsern ohne Admin-Anmeldung: A und B sichtbar, getrennt gezählt.",
    "Nur ein Test gleichzeitig auf derselben Seite."
  ];
  // Beispielprojekt aus dem Konzept (tracking/ab-test-konzept.md): als Entwurf speicherbar
  var BEISPIEL = {
    id: "versandhinweis",
    hypothesis: "Wenn wir bei den Automaten-Zapis auf der Startseite „keine Versandkosten“ ergänzen, steigt die Warenkorb-Quote von 24 % auf mindestens 28 %, weil unerwartete Zusatzkosten abschrecken.",
    variant_b_text: "Abholung am Automaten, inkl. MwSt. · keine Versandkosten",
    primary_metric: "warenkorb_quote", guardrail_metric: "bestellquote", baseline_rate: 0.24, target_rate: 0.28,
    max_assign_per_minute: 30, max_sessions_per_token: 50
  };
  var tests = [], probe = [], akt = null, schritt = 1, sitzungenJeTag = null, bereit = false, geladen = false;

  function h(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function heute() { var d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function tagVon(iso) { var d = new Date(iso); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function tage(t) { return Math.round((new Date(t.ends_at) - new Date(t.starts_at)) / 864e5); }
  function prozent(x) { return Math.round(Number(x) * 1000) / 10; }   // 0.24 → 24
  // gleiche Formel wie ab_stichprobe in der Datenbank (nur Vorschau; gespeichert wird der Wert der Datenbank)
  function stichprobe(p1, p2) {
    if (!(p2 > p1) || p1 <= 0 || p2 >= 1) return null;
    var pm = (p1 + p2) / 2;
    return Math.ceil(Math.pow(1.959964 * Math.sqrt(2 * pm * (1 - pm)) + 0.841621 * Math.sqrt(p1 * (1 - p1) + p2 * (1 - p2)), 2) / Math.pow(p2 - p1, 2));
  }

  /* ---------- Laden ---------- */
  function lade() {
    if (!bereit || !window.ZapiDb) return;
    $("ab-status").textContent = "Lade A/B-Tests …";
    Promise.all([
      window.ZapiDb.from("ab_tests").select("*").order("starts_at", { ascending: false }),
      window.ZapiDb.from("ab_probelaeufe").select("test_id"),
      window.ZapiDb.rpc("stats_dashboard", { p_tage: 30 })
    ]).then(function (r) {
      if (r[0].error) { $("ab-status").textContent = r[0].error.code === "42501" ? "Keine Berechtigung." : "Die A/B-Tests laden gerade nicht."; return; }
      tests = r[0].data;
      probe = r[1].error ? [] : r[1].data.map(function (x) { return x.test_id; });
      sitzungenJeTag = r[2].error || !r[2].data ? null : Math.round((r[2].data.kennzahlen.sitzungen || 0) / Math.max(1, r[2].data.zeitraum_tage || 30));
      $("ab-status").textContent = "";
      geladen = true;
      if (akt) akt = tests.filter(function (t) { return t.id === akt.id; })[0] || null;
      if (!akt) akt = tests.filter(function (t) { return t.status === "entwurf"; })[0] || tests[0] || null;
      zeige();
    }, function () { $("ab-status").textContent = "Die A/B-Tests laden gerade nicht."; });
  }

  /* ---------- Liste ---------- */
  function liste() {
    var ul = $("ab-liste"); ul.textContent = "";
    if (!tests.length) ul.appendChild(h("li", "klein", "Noch kein Test angelegt."));
    tests.forEach(function (t) {
      var li = h("li"), b = h("button", "ab-test-wahl"), st = h("span", "ab-status-marke " + t.status, NAMEN[t.status] + (probe.indexOf(t.id) >= 0 ? " · Probelauf" : ""));
      b.type = "button"; b.setAttribute("aria-current", akt && t.id === akt.id ? "true" : "false");
      b.appendChild(h("b", null, t.id)); b.appendChild(st);
      b.addEventListener("click", function () { akt = t; schritt = 1; meldung(""); zeige(); $("ab-titel-maske").focus(); });
      li.appendChild(b); ul.appendChild(li);
    });
  }

  /* ---------- Maske ---------- */
  function entwurf() { return akt && akt.status === "entwurf"; }
  function setze(id, wert) { $(id).value = wert === null || wert === undefined ? "" : wert; $(id).disabled = !entwurf(); }
  function zeige() {
    liste();
    $("ab-beispiel").hidden = tests.some(function (t) { return t.id === BEISPIEL.id; });
    var leer = !akt;
    $("ab-maske-bereich").hidden = leer;
    if (leer) return;
    $("ab-titel-maske").textContent = akt.id + " (" + NAMEN[akt.status] + ")";
    setze("ab-f-id", akt.id); $("ab-f-id").disabled = !entwurf() || !akt.neu;
    setze("ab-f-hyp", akt.hypothesis);
    setze("ab-f-b", akt.variant_b_text);
    setze("ab-f-haupt", akt.primary_metric);
    setze("ab-f-leit", akt.guardrail_metric);
    setze("ab-f-aus", akt.baseline_rate === undefined ? "" : prozent(akt.baseline_rate));
    setze("ab-f-ziel", akt.target_rate === undefined ? "" : prozent(akt.target_rate));
    setze("ab-f-start", akt.starts_at ? tagVon(akt.starts_at) : heute());
    setze("ab-f-tage", akt.ends_at ? tage(akt) : 14);
    setze("ab-f-tag", akt.tagSchaetzung || sitzungenJeTag || 100);
    setze("ab-f-b1", akt.max_assign_per_minute || 30);
    setze("ab-f-b2", akt.max_sessions_per_token || 50);
    $("ab-f-probe").checked = akt.neu ? !!akt.probe : probe.indexOf(akt.id) >= 0;
    $("ab-f-probe").disabled = !entwurf();
    $("ab-f-tag-hilfe").textContent = sitzungenJeTag === null ? "Schätzung." : "Schätzung. Alle Sitzungen der letzten 30 Tage: Ø " + zahl.format(sitzungenJeTag) + " je Tag (davon nur ein Teil mit Haken).";
    var s = $("ab-sperre");
    s.hidden = entwurf();
    s.textContent = akt.status === "laeuft"
      ? "Läuft vom " + datum.format(new Date(akt.starts_at)) + " bis " + datum.format(new Date(akt.ends_at)) + ". Der Plan ist gesperrt (vorher festlegen, nicht eingreifen). Auswertung im Reiter „Statistik“."
      : akt.status === "beendet" ? "Beendet" + (akt.stop_reason ? " (vorzeitig: " + akt.stop_reason + ")" : "") + ". Nur noch lesen; Auswertung im Reiter „Statistik“." : "";
    rechne();
    geheZu(schritt, false);
  }

  function werte() {
    return {
      id: $("ab-f-id").value.trim(), hyp: $("ab-f-hyp").value.trim(), b: $("ab-f-b").value.trim(),
      haupt: $("ab-f-haupt").value, leit: $("ab-f-leit").value,
      aus: Number(String($("ab-f-aus").value).replace(",", ".")) / 100, ziel: Number(String($("ab-f-ziel").value).replace(",", ".")) / 100,
      start: $("ab-f-start").value, tage: parseInt($("ab-f-tage").value, 10), tag: parseInt($("ab-f-tag").value, 10),
      b1: parseInt($("ab-f-b1").value, 10), b2: parseInt($("ab-f-b2").value, 10), probe: $("ab-f-probe").checked
    };
  }
  function fehler(w) {
    var f = [];
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(w.id) || w.id.length > 50) f.push("Test-ID: Kleinbuchstaben, Ziffern, Bindestrich");
    if (w.hyp.length < 20) f.push("Hypothese zu kurz (mindestens 20 Zeichen)");
    if (!w.b) f.push("Text für B fehlt");
    if (w.haupt === w.leit) f.push("Leitplanke muss eine andere Kennzahl sein");
    if (!(w.ziel > w.aus) || !(w.aus > 0) || !(w.ziel < 1)) f.push("Zielwert muss über dem Ausgangswert liegen");
    if (!(w.tage >= 7 && w.tage <= 28)) f.push("Laufzeit 7 bis 28 Tage");
    if (!w.start) f.push("Start fehlt");
    return f;
  }
  function rechne() {
    var w = werte(), n = stichprobe(w.aus, w.ziel), bis = n && w.tag > 0 ? Math.ceil(2 * n / w.tag) : null;
    $("ab-r-n").textContent = n ? zahl.format(n) : "–";
    $("ab-r-bis").textContent = bis ? zahl.format(bis) : "–";
    $("ab-r-bis-text").textContent = bis && bis > 28 ? "Mehr als 28 Tage: Zielwert größer wählen oder mehr Verkehr abwarten."
      : "bei " + zahl.format(w.tag || 0) + " Sitzungen je Tag mit Haken, beide Varianten zusammen";
    $("ab-r-lauf").textContent = w.tage ? w.tage + " Tage" : "–";
    $("ab-vorschau-b").textContent = w.b;
    $("ab-code").textContent = 'data-ab-test="' + w.id + '" data-ab-b="' + w.b + '" · TEST = "' + w.id + '" in js/abtest.js';
    pruefListe(w, bis);
  }
  function pruefListe(w, bis) {
    // Haken bleiben nur beim selben Test erhalten (nicht von einem gesperrten Test übernehmen)
    var ul = $("ab-pruef"), alt = ul.dataset.test === w.id && !akt.neu === (ul.dataset.neu !== "1") ? Array.prototype.map.call(ul.querySelectorAll("input"), function (i) { return i.checked; }) : [];
    ul.dataset.test = w.id; ul.dataset.neu = akt.neu ? "1" : "0";
    ul.textContent = "";
    PRUEF.forEach(function (t, i) {
      var li = h("li"), l = h("label"), c = h("input");
      c.type = "checkbox"; c.checked = !entwurf() || !!alt[i]; c.disabled = !entwurf();
      c.addEventListener("change", sqlZeigen);
      l.appendChild(c); l.appendChild(document.createTextNode(t)); li.appendChild(l); ul.appendChild(li);
    });
    var f = fehler(w);
    if (bis && bis > 28) f.push("Stichprobe in 28 Tagen nicht erreichbar (nur Hinweis)");
    $("ab-offen").textContent = entwurf() ? (f.length ? "Noch offen: " + f.join(" · ") + "." : "Formular vollständig.") : "";
    sqlZeigen();
  }
  // SQL zum Kopieren: Starten (Entwurf, alles geprüft) oder vorzeitig beenden (läuft)
  function sqlZeigen() {
    var box = $("ab-sql"), w = werte(), q = "'" + w.id.replace(/'/g, "''") + "'";
    var alle = Array.prototype.every.call($("ab-pruef").querySelectorAll("input"), function (i) { return i.checked; });
    var text = "";
    if (entwurf() && !akt.neu && alle && !fehler(w).length) {
      text = "-- " + akt.id + " starten (im Supabase SQL Editor). Vorher Code mit data-ab-test und TEST veröffentlichen.\n" +
        "update public.ab_tests set status = 'laeuft', starts_at = now(), ends_at = now() + interval '" + tage(akt) + " days'\n where id = " + q + " and status = 'entwurf';";
    } else if (akt.status === "laeuft") {
      text = "-- " + akt.id + " vorzeitig beenden (nur mit Begründung, mindestens 10 Zeichen)\n" +
        "update public.ab_tests set status = 'beendet', stop_reason = 'Begründung hier eintragen'\n where id = " + q + " and status = 'laeuft';";
    }
    $("ab-sql-bereich").hidden = !text;
    box.textContent = text;
    $("ab-sql-titel").textContent = akt.status === "laeuft" ? "Vorzeitig beenden im SQL Editor" : "Starten im SQL Editor";
    $("ab-sql-fehlt").hidden = !(entwurf() && !text);
    $("ab-sql-fehlt").textContent = akt.neu ? "Erst als Entwurf speichern, dann alle Punkte abhaken: dann erscheint hier der Befehl zum Starten." : "Alle Punkte abhaken und das Formular vollständig ausfüllen: dann erscheint hier der Befehl zum Starten.";
    knoepfe();
  }
  function knoepfe() {
    $("ab-speichern").hidden = !entwurf();
    $("ab-kopie").hidden = !akt || entwurf();
    $("ab-zurueck").disabled = schritt === 1;
    $("ab-weiter").disabled = schritt === 5;
  }
  function geheZu(n, fokus) {
    schritt = n;
    for (var i = 1; i <= 5; i++) $("ab-s" + i).hidden = i !== n;
    var ol = $("ab-schritte"); ol.textContent = "";
    TITEL.forEach(function (t, i) {
      var li = h("li"), b = h("button", "ab-schritt-knopf", (i + 1) + " " + t);
      b.type = "button"; if (i + 1 === n) b.setAttribute("aria-current", "step");
      b.addEventListener("click", function () { geheZu(i + 1, true); });
      li.appendChild(b); ol.appendChild(li);
    });
    if (fokus) ol.querySelector('[aria-current="step"]').focus();
    knoepfe();
  }
  function meldung(t) { $("ab-meldung").textContent = t; }

  /* ---------- Speichern (nur Entwurf, über die Datenbank) ---------- */
  function speichern() {
    var w = werte(), f = fehler(w);
    if (f.length) { meldung("Nicht gespeichert: " + f.join(" · ") + "."); return; }
    meldung("Speichere …");
    window.ZapiDb.rpc("ab_test_speichern", {
      p_id: w.id, p_hypothese: w.hyp, p_variante_b: w.b, p_hauptkennzahl: w.haupt, p_leitplanke: w.leit,
      p_ausgang: w.aus, p_ziel: w.ziel, p_start: new Date(w.start + "T00:00:00").toISOString(), p_tage: w.tage,
      p_bremse_minute: w.b1, p_bremse_nummer: w.b2, p_probelauf: w.probe
    }).then(function (r) {
      if (r.error) { meldung("Nicht gespeichert: " + (r.error.message || "Fehler der Datenbank") + "."); return; }
      akt = r.data; schritt = Math.min(schritt, 5);
      meldung("Gespeichert als Entwurf. Stichprobe laut Datenbank: " + zahl.format(r.data.planned_sessions_per_variant) + " Sitzungen je Variante.");
      lade();
    }, function () { meldung("Nicht gespeichert: keine Verbindung."); });
  }
  function neuerEntwurf(vorlage, beispiel) {
    var v = vorlage || {};
    akt = {
      neu: true, id: beispiel ? v.id : v.id ? v.id.replace(/-(probelauf|simulation)$/, "") + "-2" : "neuer-test", status: "entwurf",
      hypothesis: v.hypothesis ? v.hypothesis.replace(/\s*\((Probelauf[^)]*|Simulation)\)\s*$/, "") : "", variant_b_text: v.variant_b_text || "",
      primary_metric: v.primary_metric || "warenkorb_quote", guardrail_metric: v.guardrail_metric || "bestellquote",
      baseline_rate: v.baseline_rate || 0.25, target_rate: v.target_rate || 0.29, starts_at: null, ends_at: null,
      max_assign_per_minute: v.max_assign_per_minute || 30, max_sessions_per_token: v.max_sessions_per_token || 50, probe: false
    };
    schritt = 1; zeige(); $("ab-f-id").focus();
    meldung(beispiel ? "Beispielprojekt geladen. Prüfen, dann als Entwurf speichern." : vorlage ? "Kopie als neuer Entwurf. Test-ID und Werte prüfen, dann speichern." : "Neuer Entwurf. Ausfüllen und speichern.");
  }

  /* ---------- Ereignisse ---------- */
  function start() {
    if (!$("panel-abtest")) return;
    $("ab-maske").addEventListener("input", rechne);
    $("ab-maske").addEventListener("submit", function (e) { e.preventDefault(); });
    $("ab-zurueck").addEventListener("click", function () { geheZu(Math.max(1, schritt - 1), true); });
    $("ab-weiter").addEventListener("click", function () { geheZu(Math.min(5, schritt + 1), true); });
    $("ab-speichern").addEventListener("click", speichern);
    $("ab-kopie").addEventListener("click", function () { neuerEntwurf(akt); });
    $("ab-neu").addEventListener("click", function () { neuerEntwurf(null); });
    $("ab-beispiel").addEventListener("click", function () { neuerEntwurf(BEISPIEL, true); });
    $("ab-titel-maske").tabIndex = -1;
    $("ab-sql-kopieren").addEventListener("click", function () {
      var t = $("ab-sql").textContent;
      (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { $("ab-sql-kopiert").textContent = "Kopiert."; },
        function () { $("ab-sql-kopiert").textContent = "Kopieren ging nicht: Text markieren und mit Strg+C kopieren."; });
    });
    $("tab-abtest").addEventListener("click", function () { if (!geladen) lade(); });
    $("tab-abtest").addEventListener("focus", function () { if ($("tab-abtest").getAttribute("aria-selected") === "true" && !geladen) lade(); });
  }
  document.addEventListener("zapi:admin", function () {
    bereit = true;
    if (location.hash === "#abtest") $("tab-abtest").click();
    else if ($("tab-abtest") && $("tab-abtest").getAttribute("aria-selected") === "true") lade();
  });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
