/* Zapi! – Verwaltung, Tab „Statistik“ (seit 04.12.2026, Tag 50).
   Zeigt Kennzahlen, Trichter und Zahlen je Produkt. Gerechnet wird in der Datenbank (Funktion stats_dashboard,
   nur für Admins, siehe Migration 20261204090000_statistik.sql). Diese Seite stellt nur dar, alles per textContent.
   Seit 07.12.2026 (Tag 51): oben vier Diagramme (admin-diagramme.js), unten Abschnitt „A/B-Tests“ aus stats_abtest (Migration 20261207100000_abtest.sql), A gegen B.
   Reiter nach dem ARIA-Muster „Tabs“: Pfeiltasten wechseln, Pos1/Ende springen; #statistik in der Adresse öffnet den Reiter. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var zahl = new Intl.NumberFormat("de-DE");
  var prozent = new Intl.NumberFormat("de-DE", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });
  var geld = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
  var zeit = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short" });
  var tag = new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "2-digit", month: "2-digit" });

  function h(tag, attrs, kinder) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else e.setAttribute(k, v === true ? "" : String(v));
    });
    (kinder || []).forEach(function (c) { if (c !== null && c !== undefined && c !== false) e.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return e;
  }
  function quote(q) { return q === null || q === undefined ? "–" : prozent.format(q); }

  /* ---------- Reiter ---------- */
  var reiter = Array.prototype.slice.call(document.querySelectorAll('.reiter [role="tab"]'));
  function waehle(knopf, fokus) {
    reiter.forEach(function (r) {
      var an = r === knopf;
      r.setAttribute("aria-selected", an ? "true" : "false");
      r.tabIndex = an ? 0 : -1;
      $(r.getAttribute("aria-controls")).hidden = !an;
    });
    if (fokus) knopf.focus();
    if (knopf.id === "tab-statistik") lade();
  }
  reiter.forEach(function (r, i) {
    r.addEventListener("click", function () { waehle(r, false); });
    r.addEventListener("keydown", function (e) {
      var n = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: reiter.length - 1 }[e.key];
      if (n === undefined) return;
      e.preventDefault();
      waehle(reiter[(n + reiter.length) % reiter.length], true);
    });
  });

  /* ---------- Laden ---------- */
  // Haken „Probelauf-Daten einbeziehen“ (07.12.2026): aus = Ereignisse und Tests aus ab_probelaeufe bleiben außen vor; gelöscht wird nichts
  function mitProbelauf() { var k = $("statistik-probelauf"); return !k || k.checked; }
  // Liste der Probelauf-Tests (nur Admin lesbar); ohne Tabelle (Migration fehlt) leer
  function probelaeufe() {
    if (mitProbelauf()) return Promise.resolve([]);
    return window.ZapiDb.from("ab_probelaeufe").select("test_id").then(function (r) {
      return r.error ? [] : r.data.map(function (x) { return x.test_id; });
    }, function () { return []; });
  }
  window.ZapiStatistikFilter = { probelaeufe: probelaeufe, mitProbelauf: mitProbelauf };
  var bereit = false, laeuft = false;
  function lade() {
    if (!bereit || laeuft || !window.ZapiDb) return;
    laeuft = true;
    $("statistik-status").textContent = "Lade Statistik …";
    window.ZapiDb.rpc("stats_dashboard", { p_tage: parseInt($("statistik-zeitraum").value, 10), p_ohne_probelauf: !mitProbelauf() }).then(function (r) {
      laeuft = false;
      if (r.error) {
        $("statistik-status").textContent = r.error.code === "42501" ? "Keine Berechtigung: Die Statistik sieht nur ein Admin." : "Die Statistik lädt gerade nicht. Bitte gleich noch einmal.";
        return;
      }
      zeige(r.data);
      try { if (window.ZapiAdminDiagramme) window.ZapiAdminDiagramme.zeige(r.data); } catch (x) { /* Diagramme sind Zugabe: Tabellen bleiben */ }   // Tag 51: vier Diagramme oben
      $("statistik-status").textContent = "Stand " + zeit.format(new Date(r.data.stand)) + ".";
      ladeAb();
    }, function () {
      laeuft = false;
      $("statistik-status").textContent = "Die Statistik lädt gerade nicht. Bitte gleich noch einmal.";
    });
  }

  /* ---------- Darstellung ---------- */
  function kachel(name, wert, grundlage) {
    return h("li", { class: "kachel" }, [
      h("p", { class: "kachel-wert", text: wert }),
      h("p", { class: "kachel-name", text: name }),
      grundlage ? h("p", { class: "kachel-grundlage klein", text: grundlage }) : null
    ]);
  }

  function zeige(d) {
    var k = d.kennzahlen, t = d.trichter, ziel = $("statistik-inhalt");
    var besuch = t[0].sitzungen, mitWk = t[2].sitzungen, mitKasse = t[4].sitzungen, bestellt = t[5].sitzungen;
    ziel.textContent = "";

    if (!d.ereignisse) {
      ziel.appendChild(h("p", { class: "statistik-leer", text: "Im Zeitraum gibt es noch keine Ereignisse. Besuche den Shop in einem anderen Browser ohne Admin-Anmeldung und nimm im Banner an." }));
      return;
    }

    // Kennzahlen
    ziel.appendChild(h("h3", { text: "Kennzahlen" }));
    ziel.appendChild(h("ul", { class: "kacheln" }, [
      kachel("Sitzungen", zahl.format(k.sitzungen), "mit mindestens einem Seitenaufruf"),
      kachel("Warenkorb-Quote", quote(k.warenkorb_quote), zahl.format(mitWk) + " von " + zahl.format(besuch) + " Sitzungen legen etwas in den Warenkorb"),
      kachel("Bestellquote", quote(k.bestellquote), zahl.format(bestellt) + " von " + zahl.format(besuch) + " Sitzungen bestellen"),
      kachel("Abbruch im Warenkorb", quote(k.abbruch_warenkorb), zahl.format(mitWk - Math.min(mitWk, bestellt)) + " von " + zahl.format(mitWk) + " Sitzungen mit Warenkorb bestellen nicht"),
      kachel("Abbruch an der Kasse", quote(k.abbruch_kasse), "von " + zahl.format(mitKasse) + " Sitzungen, die die Kasse beginnen"),
      kachel("Bestellungen", zahl.format(k.bestellungen), k.umsatz_bestellungen === undefined
        ? "Demo-Umsatz " + geld.format(k.umsatz_cents / 100)
        : "Demo-Umsatz " + geld.format(k.umsatz_cents / 100) + " aus allen " + zahl.format(k.umsatz_bestellungen) + " Bestellungen im Zeitraum (auch ohne Einwilligung, aus den Bestellungen selbst)")
    ]));

    // Trichter: Tabelle mit Balken (Balken nur zur Anschauung, die Zahlen stehen daneben)
    ziel.appendChild(h("h3", { text: "Trichter: vom Besuch bis zur Bestellung" }));
    var tb = h("tbody");
    t.forEach(function (s) {
      var anteil = besuch ? s.sitzungen / besuch : 0;
      tb.appendChild(h("tr", null, [
        h("th", { scope: "row", text: s.schritt }),
        h("td", { class: "zahl", text: zahl.format(s.sitzungen) }),
        h("td", { class: "zahl", text: besuch ? prozent.format(anteil) : "–" }),
        h("td", { class: "balken-zelle", "aria-hidden": "true" }, [
          h("span", { class: "balken", style: "width:" + Math.max(anteil * 100, s.sitzungen ? 1 : 0).toFixed(1) + "%", title: s.schritt + ": " + zahl.format(s.sitzungen) + " Sitzungen" })
        ])
      ]));
    });
    ziel.appendChild(h("div", { class: "tabelle-rahmen" }, [h("table", { class: "admin-tabelle trichter" }, [
      h("caption", { class: "unsichtbar", text: "Sitzungen je Schritt; Anteil bezogen auf alle Sitzungen" }),
      h("thead", null, [h("tr", null, [h("th", { scope: "col", text: "Schritt" }), h("th", { scope: "col", text: "Sitzungen" }),
        h("th", { scope: "col", text: "Anteil" }), h("th", { scope: "col" }, [h("span", { class: "unsichtbar", text: "Balken" })])])]),
      tb
    ])]));
    ziel.appendChild(h("p", { class: "klein", text: "Jeder Schritt zählt Sitzungen, in denen er vorkam. Wer direkt von der Startseite in den Warenkorb legt, fehlt bei „Produkt angesehen“." }));

    // Je Produkt
    ziel.appendChild(h("h3", { text: "Je Produkt" }));
    var tp = h("tbody");
    d.produkte.forEach(function (p) {
      tp.appendChild(h("tr", null, [
        h("th", { scope: "row", text: p.name }),
        h("td", { class: "zahl", text: zahl.format(p.ansichten) }),
        h("td", { class: "zahl", text: zahl.format(p.in_warenkorb_stueck) }),
        h("td", { class: "zahl", text: zahl.format(p.entfernt_stueck) }),
        h("td", { class: "zahl", text: zahl.format(p.sitzungen_warenkorb) })
      ]));
    });
    ziel.appendChild(h("div", { class: "tabelle-rahmen" }, [h("table", { class: "admin-tabelle" }, [
      h("thead", null, [h("tr", null, ["Produkt", "Ansichten", "In den Warenkorb (Stück)", "Entfernt (Stück)", "Sitzungen mit Warenkorb"].map(function (s) {
        return h("th", { scope: "col", text: s });
      }))]),
      tp
    ])]));

    // Erfüllungsart und Verlauf
    ziel.appendChild(h("h3", { text: "Abholung oder Lieferung" }));
    ziel.appendChild(h("ul", { class: "kacheln" }, [
      kachel("Abholung am Automaten", zahl.format(d.erfuellungsart.pickup), "Bestellungen"),
      kachel("Lieferung", zahl.format(d.erfuellungsart.shipping), "Bestellungen")
    ]));
    if (d.pro_tag.length) {
      ziel.appendChild(h("h3", { text: "Sitzungen je Tag" }));
      ziel.appendChild(h("div", { class: "tabelle-rahmen" }, [h("table", { class: "admin-tabelle" }, [
        h("thead", null, [h("tr", null, [h("th", { scope: "col", text: "Tag" }), h("th", { scope: "col", text: "Sitzungen" })])]),
        h("tbody", null, d.pro_tag.map(function (x) {
          return h("tr", null, [h("th", { scope: "row", text: tag.format(new Date(x.tag + "T12:00:00")) }), h("td", { class: "zahl", text: zahl.format(x.sitzungen) })]);
        }))
      ])]));
    }

    // Grenzen der Zahlen
    ziel.appendChild(h("h3", { text: "So sind die Zahlen zu lesen" }));
    ziel.appendChild(h("ul", { class: "klein" }, [
      h("li", { text: "Es fehlen alle, die ablehnen, einen Blocker nutzen oder das Banner nur schließen. Die Zahlen zeigen Trends, keine Personen." }),
      h("li", { text: "Eine Sitzung endet nach 30 Minuten Pause oder mit dem Tab. Neuer Tab = neue Sitzung." }),
      h("li", { text: "Eintragen kann jeder mit dem öffentlichen Schlüssel. Auffällige Sitzungen (mehr als 100 Ereignisse) im Zeitraum: " + zahl.format(k.auffaellige_sitzungen) + "." }),
      h("li", { text: "Vergleich Abbruch im Warenkorb: Baymard Institute nennt im Mittel 70,22 % (andere Definition, nur grober Anhalt)." })
    ]));
  }

  /* ---------- A/B-Tests (Tag 51): die Datenbank rechnet, hier nur Darstellung ---------- */
  var STATUS = { entwurf: "Entwurf", laeuft: "läuft", beendet: "beendet" };
  var KENNZAHL = { warenkorb_quote: "Warenkorb-Quote", bestellquote: "Bestellquote" };
  var pp = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: "exceptZero" });
  var pw = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  function punkte(x) { return x === null || x === undefined ? "–" : pp.format(x * 100) + " Pp."; }
  function pwert(p) { return p === null || p === undefined ? "–" : (p < 0.001 ? "< 0,001" : pw.format(p)); }

  function ladeAb() {
    var ziel = $("statistik-inhalt");
    var bereich = h("section", { class: "abtest-bereich", "aria-labelledby": "titel-abtest" }, [
      h("h3", { id: "titel-abtest", text: "A/B-Tests" }),
      h("p", { class: "klein", text: "Lade A/B-Tests …" })
    ]);
    ziel.appendChild(bereich);
    Promise.all([window.ZapiDb.from("ab_tests").select("id").order("starts_at", { ascending: false }).limit(10), probelaeufe()]).then(function (x) {
      var r = x[0], aus = x[1];
      if (r.error) { bereich.lastChild.textContent = "Die A/B-Tests laden gerade nicht."; return; }
      r.data = r.data.filter(function (t) { return aus.indexOf(t.id) < 0; }).slice(0, 3);
      if (!r.data.length) { bereich.lastChild.textContent = aus.length ? "Ohne Probelauf gibt es noch keinen A/B-Test." : "Es ist noch kein A/B-Test angelegt (nur im SQL Editor)."; return; }
      return Promise.all(r.data.map(function (t) { return window.ZapiDb.rpc("stats_abtest", { p_test_id: t.id }); })).then(function (liste) {
        bereich.removeChild(bereich.lastChild);
        liste.forEach(function (x) {
          if (x.error) bereich.appendChild(h("p", { class: "klein", text: "Ein Test lädt gerade nicht." }));
          else bereich.appendChild(abKarte(x.data));
        });
      });
    }).catch(function () { bereich.lastChild.textContent = "Die A/B-Tests laden gerade nicht."; });
  }

  function abZeile(name, v) {
    var iv = v.intervall_95 || [null, null];
    return h("tr", null, [
      h("th", { scope: "row", text: name }),
      h("td", { class: "zahl", text: quote(v.quote_a) }),
      h("td", { class: "zahl", text: quote(v.quote_b) }),
      h("td", { class: "zahl", text: punkte(v.unterschied) }),
      h("td", { class: "zahl", text: iv[0] === null ? "–" : punkte(iv[0]) + " bis " + punkte(iv[1]) }),
      h("td", { class: "zahl", text: pwert(v.p_wert) })
    ]);
  }

  function abKarte(d) {
    var t = d.test, a = d.aufteilung_sitzungen, z = d.aufteilung_zuteilungen, ende = t.status === "beendet" || new Date(t.ende) <= new Date(d.stand);
    return h("article", { class: "abtest" }, [
      h("h4", { text: t.id + " (" + STATUS[t.status] + ")" }),
      h("p", { class: "klein", text: "Hypothese: " + t.hypothese }),
      h("p", { class: "klein", text: "Variante B: „" + t.variante_b + "“ · Laufzeit " + zeit.format(new Date(t.start)) + " bis " + zeit.format(new Date(t.ende)) +
        " (" + String(d.laufzeit_tage[0]).replace(".", ",") + " von " + String(d.laufzeit_tage[1]).replace(".", ",") + " Tagen)" + (t.stop_grund ? " · vorzeitig beendet: " + t.stop_grund : "") }),
      h("ul", { class: "kacheln" }, [
        kachel("Sitzungen A : B", zahl.format(a.a) + " : " + zahl.format(a.b), "geplant je Variante: " + zahl.format(t.geplant_je_variante)),
        kachel("Aufteilung", a.auffaellig ? "auffällig" : "in Ordnung", "Chi-Quadrat p = " + pwert(a.p_wert) + " (auffällig unter 0,01) · Zuteilungen " + zahl.format(z.a) + " : " + zahl.format(z.b)),
        kachel("Ausgang → Ziel", quote(Number(t.ausgang)) + " → " + quote(Number(t.ziel)), KENNZAHL[t.hauptkennzahl] + " (vorher festgelegt)")
      ]),
      h("div", { class: "tabelle-rahmen" }, [h("table", { class: "admin-tabelle" }, [
        h("caption", { class: "unsichtbar", text: "Kennzahlen je Variante, Unterschied B minus A in Prozentpunkten mit 95-%-Intervall und p-Wert" }),
        h("thead", null, [h("tr", null, ["Kennzahl", "A", "B", "B − A", "95-%-Intervall", "p-Wert"].map(function (s) { return h("th", { scope: "col", text: s }); }))]),
        h("tbody", null, [
          abZeile("Hauptkennzahl: " + KENNZAHL[t.hauptkennzahl], d.hauptkennzahl),
          abZeile("Leitplanke: " + KENNZAHL[t.leitplanke], d.leitplanke)
        ])
      ])]),
      h("p", { class: ende ? "abtest-vorschlag" : "abtest-vorschlag zwischenstand", text: d.vorschlag }),
      h("p", { class: "klein", text: d.hinweis + " Auffällige Sitzungen (mehr als 100 Ereignisse): " + zahl.format(d.auffaellige_sitzungen) + "." })
    ]);
  }

  document.addEventListener("zapi:admin", function () {
    bereit = true;
    if (location.hash === "#statistik") waehle($("tab-statistik"), false);
    else if ($("tab-statistik").getAttribute("aria-selected") === "true") lade();
  });
  var neu = $("statistik-neu"), zeitraum = $("statistik-zeitraum");
  if (neu) neu.addEventListener("click", lade);
  if (zeitraum) zeitraum.addEventListener("change", lade);
  var probe = $("statistik-probelauf");
  if (probe) probe.addEventListener("change", lade);
})();
