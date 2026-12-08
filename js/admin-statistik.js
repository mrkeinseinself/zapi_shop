/* Zapi! – Verwaltung, Reiter „Statistik“ als Dashboard (seit 04.12.2026; neu aufgebaut 08.12.2026, Tag 52, nach freigegebenem Entwurf).
   Oben Filter (Zeitraum, Produkte, Probelauf, Live), dann Kennzahlen mit Veränderung zur Vorperiode, Verlauf je Tag
   (Säulen gesamt oder gestapelt nach Produkt), Trichter, Sortiment, alle Zahlen als Tabellen und die A/B-Analyse.
   Gerechnet wird nur in der Datenbank: stats_uebersicht (Migration 20261208090000), stats_abtest, stats_abtest_verlauf; alle nur für Admins.
   Grün/Rot bedeuten besser/schlechter und stehen immer mit ▲/▼ (Freigabe Projektinhaber 08.12.2026).
   Reiter nach dem ARIA-Muster „Tabs“: Pfeiltasten wechseln, Pos1/Ende springen; #statistik in der Adresse öffnet den Reiter.
   Alles per textContent/createElement, kein innerHTML. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var zahl = new Intl.NumberFormat("de-DE");
  var prozent = new Intl.NumberFormat("de-DE", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });
  var pr0 = new Intl.NumberFormat("de-DE", { style: "percent", maximumFractionDigits: 0 });
  var geld = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
  var zeit = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short" });
  var uhr = new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit" });
  var tagF = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit" });
  var tagL = new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "2-digit", month: "2-digit" });
  var datumF = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium" });
  var ppF = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  var pw = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  var MIN = 20;   // Quoten erst ab 20 im Nenner
  var FARBE = { champignon: "#8C6D46", salami: "#B0413E", box: "#4F6D7A", party: "#6B5B95" };
  var A = "#2E6DB4", B = "#C8102E", GRAU = "#9E9183";
  var KENNZAHL = { warenkorb_quote: "Warenkorb-Quote", bestellquote: "Bestellquote", topping_quote: "Topping-Quote" };
  var STATUS = { entwurf: "Entwurf", laeuft: "läuft", beendet: "beendet" };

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
  function svgEl(tag, attrs) { var e = document.createElementNS("http://www.w3.org/2000/svg", tag); Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); }); return e; }
  function quote(q) { return q === null || q === undefined ? "–" : prozent.format(Number(q)); }
  function pp(x) { return x === null || x === undefined || isNaN(x) ? "–" : (x > 0.00049 ? "+" : x < -0.00049 ? "−" : "±") + ppF.format(Math.abs(x * 100)) + " Pp."; }
  function teil(a, b) { return b >= MIN ? a / b : null; }
  function iso(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function heute() { return iso(new Date()); }
  function minus(tage) { var d = new Date(); d.setDate(d.getDate() - tage); return iso(d); }
  function dat(t) { return new Date(t + "T12:00:00"); }
  function pwert(p) { return p === null || p === undefined ? "–" : (p < 0.001 ? "< 0,001" : pw.format(p)); }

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

  /* ---------- Filter ---------- */
  // Haken „Probelauf-Daten einbeziehen“ (07.12.2026): aus = Ereignisse und Tests aus ab_probelaeufe bleiben außen vor; gelöscht wird nichts
  function mitProbelauf() { var k = $("statistik-probelauf"); return !k || k.checked; }
  function probelaeufe() {
    if (mitProbelauf()) return Promise.resolve([]);
    return window.ZapiDb.from("ab_probelaeufe").select("test_id").then(function (r) {
      return r.error ? [] : r.data.map(function (x) { return x.test_id; });
    }, function () { return []; });
  }
  window.ZapiStatistikFilter = { probelaeufe: probelaeufe, mitProbelauf: mitProbelauf };

  var st = { stapel: false, auswahl: null, produkte: [], daten: null, abWahl: null };
  function setzeZeitraum(tage) {
    $("db-bis").value = heute();
    $("db-von").value = minus(tage - 1);
    Array.prototype.forEach.call(document.querySelectorAll("#db-zeit [data-tage]"), function (b) { b.setAttribute("aria-pressed", String(+b.dataset.tage === tage)); });
  }
  function eigenerZeitraum() { Array.prototype.forEach.call(document.querySelectorAll("#db-zeit [data-tage]"), function (b) { b.setAttribute("aria-pressed", "false"); }); lade(); }
  function produktKnoepfe(liste) {
    var ziel = $("db-produkte");
    if (st.produkte.length) return;
    st.produkte = liste.map(function (p) { return { id: p.item_id, name: String(p.name).replace(/^Zapi!\s*/, "") }; });
    st.produkte.forEach(function (p) {
      var b = h("button", { type: "button", class: "db-chip", "aria-pressed": "true", "data-p": p.id, text: p.name });
      b.addEventListener("click", function () {
        var alle = st.produkte.map(function (x) { return x.id; }), an = st.auswahl ? st.auswahl.slice() : alle.slice();
        var i = an.indexOf(p.id);
        if (i >= 0) { if (an.length === 1) return; an.splice(i, 1); } else an.push(p.id);   // mindestens ein Produkt bleibt gewählt
        st.auswahl = an.length === alle.length ? null : an;
        Array.prototype.forEach.call(ziel.querySelectorAll("[data-p]"), function (k) { k.setAttribute("aria-pressed", String(!st.auswahl || st.auswahl.indexOf(k.dataset.p) >= 0)); });
        lade();
      });
      ziel.appendChild(b);
    });
  }

  /* ---------- Laden ---------- */
  var bereit = false, laeuft = false, liveUhr = null;
  function lade() {
    if (!bereit || laeuft || !window.ZapiDb) return;
    if (!$("db-von").value || !$("db-bis").value) setzeZeitraum(7);
    laeuft = true;
    $("statistik-status").textContent = "Lade Statistik …";
    window.ZapiDb.rpc("stats_uebersicht", { p_von: $("db-von").value, p_bis: $("db-bis").value, p_produkte: st.auswahl, p_ohne_probelauf: !mitProbelauf() }).then(function (r) {
      laeuft = false;
      if (r.error) {
        $("statistik-status").textContent = r.error.code === "42501" ? "Keine Berechtigung: Die Statistik sieht nur ein Admin."
          : r.error.code === "22023" ? r.error.message + "." : "Die Statistik lädt gerade nicht. Bitte gleich noch einmal.";
        return;
      }
      st.daten = r.data;
      produktKnoepfe(r.data.aktuell.produkte);
      [kennzahlen, verlauf, trichter, sortiment, tabellen].forEach(function (f) { try { f(r.data); } catch (x) { /* ein Teil darf die anderen nicht mitreißen */ } });
      $("statistik-status").textContent = ($("db-live").checked ? "Live · " : "") + "Stand " + uhr.format(new Date(r.data.stand)) + " Uhr · " +
        datumF.format(dat(r.data.von)) + " bis " + datumF.format(dat(r.data.bis)) + ".";
      ladeAb();
    }, function () {
      laeuft = false;
      $("statistik-status").textContent = "Die Statistik lädt gerade nicht. Bitte gleich noch einmal.";
    });
  }

  /* ---------- Kennzahlen mit Veränderung ---------- */
  function tageReihe(d) {   // alle Tage von–bis, fehlende Tage mit 0
    var je = {}, liste = [];
    d.aktuell.pro_tag.forEach(function (t) { je[t.tag] = t; });
    for (var x = dat(d.von); iso(x) <= d.bis; x.setDate(x.getDate() + 1)) {
      var k = iso(x);
      liste.push(je[k] || { tag: k, sitzungen: 0, mit_warenkorb: 0, mit_bestellung: 0, ansichten: {} });
    }
    return liste;
  }
  function pfeil(akt, vor, hoch, istQuote) {
    if (vor === null || vor === undefined || akt === null || akt === undefined) return h("p", { class: "db-delta gleich", text: "– kein Vergleich" });
    var d = Number(akt) - Number(vor);
    if (Math.abs(d) < (istQuote ? 0.0005 : 0.5)) return h("p", { class: "db-delta gleich", text: "● gleich" });
    var gut = hoch ? d > 0 : d < 0;
    return h("p", { class: "db-delta " + (gut ? "gut" : "schlecht") }, [
      h("span", { "aria-hidden": "true", text: d > 0 ? "▲ " : "▼ " }),
      h("span", { class: "unsichtbar", text: (gut ? "besser" : "schlechter") + ": " }),
      istQuote ? pp(d) : (d > 0 ? "+" : "−") + zahl.format(Math.abs(Math.round(d)))
    ]);
  }
  function spark(werte) {
    var w = werte.filter(function (v) { return v !== null; });
    if (w.length < 2) return null;
    var max = Math.max.apply(null, w), min = Math.min.apply(null, w), W = 160, H = 28, pkt = [];
    werte.forEach(function (v, i) { if (v !== null) pkt.push((i / (werte.length - 1) * W).toFixed(1) + "," + (H - 3 - (v - min) / ((max - min) || 1) * (H - 6)).toFixed(1)); });
    var s = svgEl("svg", { viewBox: "0 0 " + W + " " + H, preserveAspectRatio: "none", class: "db-spark", "aria-hidden": "true" });
    s.appendChild(svgEl("polyline", { points: pkt.join(" "), fill: "none", stroke: "#222222", "stroke-width": "1.5", "vector-effect": "non-scaling-stroke" }));
    return s;
  }
  function kennzahlen(d) {
    var a = d.aktuell.kennzahlen, v = d.vorher.vollstaendig ? d.vorher.kennzahlen : null, T = tageReihe(d);
    var vk = function (f) { return v ? v[f] : null; };
    $("db-vergleich").textContent = v ? "Pfeile: Veränderung zu den gleich vielen Tagen davor" : "Kein Vergleich: Die Vorperiode liegt nicht ganz in den letzten 30 Tagen (Rohdaten werden gelöscht).";
    var K = [
      ["Sitzungen", zahl.format(a.sitzungen), pfeil(a.sitzungen, vk("sitzungen"), true, false), "mit „Annehmen“", T.map(function (t) { return t.sitzungen; })],
      ["Warenkorb-Quote", quote(a.warenkorb_quote), pfeil(a.warenkorb_quote, vk("warenkorb_quote"), true, true), zahl.format(a.mit_warenkorb) + " von " + zahl.format(a.sitzungen) + " Sitzungen" + (st.auswahl ? " (Auswahl)" : ""), T.map(function (t) { return teil(t.mit_warenkorb, t.sitzungen); })],
      ["Bestellquote", quote(a.bestellquote), pfeil(a.bestellquote, vk("bestellquote"), true, true), zahl.format(a.mit_bestellung) + " von " + zahl.format(a.sitzungen) + " Sitzungen", T.map(function (t) { return teil(t.mit_bestellung, t.sitzungen); })],
      ["Abbruch im Warenkorb", quote(a.abbruch_warenkorb), pfeil(a.abbruch_warenkorb, vk("abbruch_warenkorb"), false, true), "weniger ist besser", T.map(function (t) { return t.mit_warenkorb >= MIN ? 1 - t.mit_bestellung / t.mit_warenkorb : null; })],
      ["Abbruch an der Kasse", quote(a.abbruch_kasse), pfeil(a.abbruch_kasse, vk("abbruch_kasse"), false, true), "von " + zahl.format(a.mit_kasse) + " Sitzungen an der Kasse", null],
      ["Demo-Umsatz", geld.format(a.umsatz_cents / 100), pfeil(a.umsatz_cents / 100, v ? v.umsatz_cents / 100 : null, true, false), zahl.format(a.umsatz_bestellungen) + " Bestellungen · Abholung " + zahl.format(d.aktuell.erfuellungsart.pickup) + " · Lieferung " + zahl.format(d.aktuell.erfuellungsart.shipping), null]
    ];
    var ul = $("db-kpis"); ul.textContent = "";
    K.forEach(function (k) {
      ul.appendChild(h("li", { class: "db-kpi" }, [h("p", { class: "db-kpi-name", text: k[0] }), h("p", { class: "db-kpi-wert", text: k[1] }), k[2], h("p", { class: "db-kpi-grund", text: k[3] }), k[4] ? spark(k[4]) : null]));
    });
  }

  /* ---------- Verlauf je Tag ---------- */
  function verlauf(d) {
    var T = tageReihe(d), ziel = $("db-verlauf");
    var prod = st.produkte.filter(function (p) { return !st.auswahl || st.auswahl.indexOf(p.id) >= 0; });
    var balken = st.stapel
      ? prod.map(function (p) { return { name: "Ansichten " + p.name, farbe: FARBE[p.id] || GRAU, werte: T.map(function (t) { return t.ansichten[p.id] || 0; }) }; })
      : [{ name: "Sitzungen", farbe: GRAU, werte: T.map(function (t) { return t.sitzungen; }) }];
    var qW = T.map(function (t) { return teil(t.mit_warenkorb, t.sitzungen); }), qB = T.map(function (t) { return teil(t.mit_bestellung, t.sitzungen); });
    var cfg = {
      titel: st.stapel ? "Produktansichten je Tag, gestapelt" : "Sitzungen je Tag", beschreibung: "Quoten erst ab " + MIN + " Sitzungen am Tag",
      x: T.map(function (t) { return tagL.format(dat(t.tag)); }), xKurz: T.map(function (t) { return tagF.format(dat(t.tag)); }),
      balken: balken, gestapelt: st.stapel,
      linien: [{ name: "Warenkorb-Quote", farbe: B, werte: qW }, { name: "Bestellquote", farbe: A, werte: qB, gestrichelt: true }],
      links: { titel: st.stapel ? "Ansichten" : "Sitzungen", format: function (x) { return zahl.format(x); } }, rechts: { titel: "Quote", format: function (x) { return pr0.format(x); } },
      tipp: function (i) {
        var z = [["Sitzungen", zahl.format(T[i].sitzungen)]];
        if (st.stapel) balken.forEach(function (b) { z.push([b.name, zahl.format(b.werte[i]), b.farbe]); });
        z.push(["Warenkorb-Quote", qW[i] === null ? "– (unter " + MIN + ")" : quote(qW[i]), B], ["Bestellquote", qB[i] === null ? "– (unter " + MIN + ")" : quote(qB[i]), A]);
        return z;
      }
    };
    window.ZapiDiagramm.kombi(ziel, cfg);
    st.verlaufCfg = cfg;
  }

  /* ---------- Trichter ---------- */
  function trichter(d) {
    var t = d.aktuell.trichter, basis = t[0].sitzungen, ziel = $("db-trichter");
    ziel.textContent = "";
    t.forEach(function (s, i) {
      var q = basis ? s.sitzungen / basis : 0;
      ziel.appendChild(h("div", { class: "db-zeile" }, [
        h("span", { class: "db-zeile-name", text: s.schritt }),
        h("span", { class: "db-balken", "aria-hidden": "true" }, [h("span", { class: i === t.length - 1 ? "db-balken-ende" : "", style: "width:" + (q * 100).toFixed(1) + "%" })]),
        h("span", { class: "db-zahl", text: basis ? prozent.format(q) : "–" })
      ]));
      if (i < t.length - 1 && s.sitzungen) {
        var weg = 1 - t[i + 1].sitzungen / s.sitzungen;
        ziel.appendChild(h("p", { class: "db-verlust", text: "↓ " + prozent.format(Math.max(0, weg)) + " gehen verloren" }));
      }
    });
    if (st.auswahl) ziel.appendChild(h("p", { class: "klein", text: "Auswahl: Schritte zählen nur mit einem gewählten Produkt." }));
  }

  /* ---------- Sortiment ---------- */
  function sortiment(d) {
    var ziel = $("db-sortiment"); ziel.textContent = "";
    var P = d.aktuell.produkte.filter(function (p) { return p.gewaehlt; }).map(function (p) {
      return { id: p.item_id, name: String(p.name).replace(/^Zapi!\s*/, ""), ans: p.ansichten, wk: p.sitzungen_warenkorb, q: teil(p.sitzungen_warenkorb, p.ansichten) };
    }).sort(function (x, y) { return (y.q === null ? -1 : y.q) - (x.q === null ? -1 : x.q); });
    var gut = P.filter(function (p) { return p.q !== null; });
    var schnitt = gut.length ? gut.reduce(function (s, p) { return s + p.wk; }, 0) / gut.reduce(function (s, p) { return s + p.ans; }, 0) : null;
    var max = Math.max.apply(null, gut.map(function (p) { return p.q; }).concat([schnitt || 0, 0.1])) * 1.1;
    P.forEach(function (p) {
      var balken = h("span", { class: "db-balken", "aria-hidden": "true" }, [h("span", { style: "width:" + ((p.q || 0) / max * 100).toFixed(1) + "%;background:" + (FARBE[p.id] || GRAU) })]);
      if (schnitt !== null) balken.appendChild(h("i", { class: "db-schnitt", style: "left:" + (schnitt / max * 100).toFixed(1) + "%" }));
      var wert = h("span", { class: "db-zahl" }, [p.q === null ? "– (unter " + MIN + ")" : prozent.format(p.q)]);
      if (p.q !== null && schnitt !== null) wert.appendChild(h("span", { class: p.q >= schnitt ? "gut" : "schlecht", text: p.q >= schnitt ? " ▲" : " ▼", title: p.q >= schnitt ? "über dem Schnitt" : "unter dem Schnitt" }));
      ziel.appendChild(h("div", { class: "db-zeile db-zeile-sort" }, [h("b", { class: "db-zeile-name", text: p.name }), balken, wert, h("span", { class: "db-zahl klein", text: zahl.format(p.ans) + " Ansichten" })]));
    });
    $("db-sort-hinweis").textContent = "Warenkorb je Ansicht, erst ab " + MIN + " Ansichten · Strich = Schnitt" + (schnitt === null ? "" : " (" + prozent.format(schnitt) + ")") + ".";
  }

  /* ---------- alle Zahlen als Tabellen (aufklappbar) ---------- */
  function tabelle(kopf, zeilen, titel) {
    return h("div", { class: "tabelle-rahmen" }, [h("table", { class: "admin-tabelle karten" }, [
      h("caption", { class: "klein dia-caption", text: titel }),
      h("thead", null, [h("tr", null, kopf.map(function (s) { return h("th", { scope: "col", text: s }); }))]),
      h("tbody", null, zeilen.map(function (z) { return h("tr", null, z.map(function (w, i) { return i ? h("td", { class: "zahl", "data-l": kopf[i], text: w }) : h("th", { scope: "row", text: w }); })); }))
    ])]);
  }
  function tabellen(d) {
    var ziel = $("statistik-inhalt"), a = d.aktuell, basis = a.trichter[0].sitzungen;
    ziel.textContent = "";
    ziel.appendChild(tabelle(["Schritt", "Sitzungen", "Anteil"], a.trichter.map(function (s) { return [s.schritt, zahl.format(s.sitzungen), basis ? prozent.format(s.sitzungen / basis) : "–"]; }), "Trichter"));
    ziel.appendChild(tabelle(["Produkt", "Ansichten", "In den Warenkorb (Stück)", "Entfernt (Stück)", "Sitzungen mit Warenkorb"],
      a.produkte.filter(function (p) { return p.gewaehlt; }).map(function (p) { return [p.name, zahl.format(p.ansichten), zahl.format(p.in_warenkorb_stueck), zahl.format(p.entfernt_stueck), zahl.format(p.sitzungen_warenkorb)]; }), "Je Produkt"));
    ziel.appendChild(tabelle(["Tag", "Sitzungen", "mit Warenkorb", "mit Bestellung"], tageReihe(d).map(function (t) { return [tagL.format(dat(t.tag)), zahl.format(t.sitzungen), zahl.format(t.mit_warenkorb), zahl.format(t.mit_bestellung)]; }), "Je Tag"));
    ziel.appendChild(h("ul", { class: "klein" }, [
      h("li", { text: "Es fehlen alle, die ablehnen, einen Blocker nutzen oder das Banner nur schließen. Die Zahlen zeigen Trends, keine Personen." }),
      h("li", { text: "Eine Sitzung endet nach 30 Minuten Pause oder mit dem Tab. Neuer Tab = neue Sitzung." }),
      h("li", { text: "Produktauswahl: Quoten beziehen sich auf alle Sitzungen; ein Schritt zählt nur, wenn ein gewähltes Produkt beteiligt war. Demo-Umsatz nur aus diesen Positionen." }),
      h("li", { text: "Eintragen kann jeder mit dem öffentlichen Schlüssel. Auffällige Sitzungen (mehr als 100 Ereignisse) im Zeitraum: " + zahl.format(a.kennzahlen.auffaellige_sitzungen) + "." }),
      h("li", { text: "Vergleich Abbruch im Warenkorb: Baymard Institute nennt im Mittel 70,22 % (andere Definition, nur grober Anhalt)." })
    ]));
  }

  /* ---------- A/B-Analyse ---------- */
  var abLauf = 0;
  function abLeer(text) {
    $("db-ab-inhalt").hidden = true;
    $("db-ab-pille").textContent = "";
    $("db-ab-leer").hidden = false; $("db-ab-leer").textContent = text;
  }
  function ladeAb() {
    var meinLauf = ++abLauf, wahl = $("statistik-abtest");
    Promise.all([window.ZapiDb.from("ab_tests").select("id,status,starts_at").order("starts_at", { ascending: false }).limit(10), probelaeufe()]).then(function (y) {
      if (meinLauf !== abLauf) return;
      var r = y[0], aus = y[1];
      if (r.error) { wahl.disabled = true; return abLeer("Die A/B-Tests laden gerade nicht."); }
      var liste = r.data.filter(function (t) { return t.status !== "entwurf" && aus.indexOf(t.id) < 0; });
      wahl.textContent = "";
      if (!liste.length) { wahl.appendChild(h("option", { text: "kein Test" })); wahl.disabled = true; return abLeer(aus.length ? "Ohne Probelauf gibt es noch keinen A/B-Test." : "Es läuft noch kein A/B-Test. Planen im Reiter „A/B-Tests“."); }
      return Promise.all(liste.map(function (t) { return window.ZapiDb.rpc("stats_abtest_verlauf", { p_test_id: t.id }); })).then(function (vl) {
        if (meinLauf !== abLauf) return;
        var info = liste.map(function (t, i) {
          var v = vl[i].error ? null : vl[i].data, n = v ? v.tage.reduce(function (s, x) { return s + x.sitzungen; }, 0) : 0;
          return { id: t.id, v: v, n: n, text: t.id + " (" + STATUS[t.status] + ", " + zahl.format(n) + " Sitzungen)" };
        });
        info.forEach(function (t) { wahl.appendChild(h("option", { value: t.id, text: t.text })); });
        wahl.disabled = false;
        var mitDaten = info.filter(function (t) { return t.n > 0; })[0];
        var gewaehlt = info.filter(function (t) { return t.id === st.abWahl; })[0] || mitDaten || info[0];
        wahl.value = gewaehlt.id;
        st.abInfo = info;
        zeigeAb(gewaehlt);
      });
    }).catch(function () { abLeer("Die A/B-Tests laden gerade nicht."); });
  }
  function zeigeAb(t) {
    var meinLauf = abLauf;
    window.ZapiDb.rpc("stats_abtest", { p_test_id: t.id }).then(function (r) {
      if (meinLauf !== abLauf) return;
      if (r.error || !r.data) return abLeer("Dieser Test lädt gerade nicht.");
      $("db-ab-leer").hidden = true; $("db-ab-inhalt").hidden = false;
      try { abKopf(r.data); abTabelle(r.data); abVerlauf(r.data, t.v); } catch (x) { abLeer("Dieser Test lässt sich gerade nicht darstellen."); }
    }, function () { abLeer("Dieser Test lädt gerade nicht."); });
  }
  function abKopf(d) {
    var t = d.test, hk = d.hauptkennzahl, lauf = d.laufzeit_tage || [0, 0], ende = t.status === "beendet" || lauf[0] >= lauf[1];
    var tagNr = Math.min(Math.floor(lauf[0]) + 1, lauf[1]);
    $("db-ab-pille").textContent = ende ? "Beendet · " + datumF.format(new Date(t.start)) + " bis " + datumF.format(new Date(t.ende))
      : "● Live · Tag " + tagNr + " von " + lauf[1] + " · Ende fest " + datumF.format(new Date(t.ende));
    $("db-ab-pille").className = "db-pille" + (ende ? "" : " live");
    $("db-ab-hyp").textContent = "Hypothese: " + t.hypothese + " Variante B: „" + t.variante_b + "“.";
    var iv = hk.intervall_95 || [null, null], klar = iv[0] !== null && iv[0] > 0, schlechter = iv[1] !== null && iv[1] < 0;
    var art = !ende ? "gelb" : d.leitplanke_verletzt ? "rot" : klar ? "gruen" : schlechter ? "rot" : "grau";
    $("db-ab-ampel").className = "db-ampel " + art;
    $("db-ab-symbol").textContent = { gelb: "⏸", gruen: "✓", rot: "✕", grau: "=" }[art];
    $("db-ab-urteil").textContent = !ende ? "Noch nicht entscheiden: Zwischenstand." : d.leitplanke_verletzt ? "B nicht übernehmen: Die Leitplanke bricht ein."
      : klar ? "Entscheiden: B wirkt besser." : schlechter ? "B nicht übernehmen: B ist schlechter." : "Kein klarer Unterschied: A behalten oder neu planen.";
    $("db-ab-urteil2").textContent = (!ende ? "Die Zahlen schwanken noch. Laufzeit und Stichprobe sind vorher festgelegt; erst danach auswerten. " : "") +
      "Vorschlag der Datenbank: " + d.vorschlag + " Entscheiden tust du.";
    var sp = d.stichprobe || { a: d.aufteilung_sitzungen.a, b: d.aufteilung_sitzungen.b, einheit: "Sitzungen" }; // seit 08.12.: Einheit der Hauptkennzahl
    var n = Math.min(sp.a, sp.b), plan = t.geplant_je_variante || 1;
    $("db-ab-stich").textContent = zahl.format(n) + " von " + zahl.format(plan) + " " + sp.einheit + " je Variante (" + prozent.format(n / plan) + ")";
    $("db-ab-fort").style.width = Math.min(100, n / plan * 100).toFixed(1) + "%";
    $("db-ab-fortschritt").setAttribute("aria-valuenow", String(Math.round(Math.min(100, n / plan * 100))));
  }
  function abTabelle(d) {
    var t = d.test, tb = $("db-ab-zeilen"); tb.textContent = "";
    function zeile(name, unter, v) {
      var iv = v.intervall_95 || [null, null], u = v.unterschied, gut = u > 0.0005, schlecht = u < -0.0005;
      var delta = h("td", { class: "zahl", "data-l": "B − A in Pp." }, [
        h("span", { class: "db-z" }, [h("span", { class: gut ? "gut" : schlecht ? "schlecht" : "gleich", "aria-hidden": "true", text: gut ? "▲ " : schlecht ? "▼ " : "● " }), pp(u).replace(" Pp.", "")]),
        h("span", { class: "db-z klein", text: iv[0] === null ? "–" : "95 %: " + pp(iv[0]).replace(" Pp.", "") + " bis " + pp(iv[1]).replace(" Pp.", "") }),
        h("span", { class: "db-z klein", text: pwert(v.p_wert).charAt(0) === "<" ? "p " + pwert(v.p_wert) : "p = " + pwert(v.p_wert) })]);
      tb.appendChild(h("tr", null, [h("th", { scope: "row" }, [name, h("br"), h("span", { class: "klein", text: unter })]),
        h("td", { class: "zahl", "data-l": "A (wie bisher)", text: quote(v.quote_a) }), h("td", { class: "zahl", "data-l": "B", text: quote(v.quote_b) }), delta]));
    }
    zeile(KENNZAHL[t.hauptkennzahl], "Hauptkennzahl", d.hauptkennzahl);
    zeile(KENNZAHL[t.leitplanke], "Leitplanke", d.leitplanke);
    var a = d.aufteilung_sitzungen;
    tb.appendChild(h("tr", null, [h("th", { scope: "row", text: "Sitzungen" }), h("td", { class: "zahl", "data-l": "A (wie bisher)", text: zahl.format(a.a) }), h("td", { class: "zahl", "data-l": "B", text: zahl.format(a.b) }),
      h("td", { class: "zahl", "data-l": "Aufteilung" }, [h("span", { class: "db-z " + (a.auffaellig ? "schlecht" : "gut"), text: a.auffaellig ? "✕ auffällig" : "✓ in Ordnung" }), h("span", { class: "db-z klein", text: "Chi-Quadrat p = " + pwert(a.p_wert) })])]));
    $("db-ab-ziel").textContent = "Ziel: " + KENNZAHL[t.hauptkennzahl] + " von " + quote(t.ausgang) + " auf " + quote(t.ziel) + " (vorher festgelegt).";
  }
  function abVerlauf(d, v) {
    var ziel = $("db-ab-verlauf"), t = d.test;
    if (!v || !v.tage.length) { ziel.textContent = ""; ziel.appendChild(h("p", { class: "klein", text: "Noch keine Sitzungen in diesem Test." })); return; }
    var f = t.hauptkennzahl === "bestellquote" ? "bestellt" : t.hauptkennzahl === "topping_quote" ? "topping" : "warenkorb";
    var nf = t.hauptkennzahl === "topping_quote" ? "abholung" : "sitzungen"; // Nenner: Topping-Quote je Abhol-Bestellung
    var start = dat(String(t.start).slice(0, 10)), lauf = (d.laufzeit_tage || [0, 14])[1], je = {};
    v.tage.forEach(function (r) { je[r.tag + r.variant] = r; });
    var X = [], heuteI = -1, sA = 0, nA = 0, sB = 0, nB = 0, qA = [], qB = [], bo = [], bu = [], heuteIso = heute();
    for (var i = 0; i < lauf; i++) {
      var d0 = new Date(start); d0.setDate(d0.getDate() + i); var k = iso(d0);
      X.push(k);
      if (k > heuteIso || (t.status === "beendet" && k > String(t.ende).slice(0, 10))) { qA.push(null); qB.push(null); bo.push(null); bu.push(null); continue; }
      heuteI = i;
      var ra = je[k + "A"], rb = je[k + "B"];
      if (ra) { nA += ra[nf] || 0; sA += ra[f] || 0; } if (rb) { nB += rb[nf] || 0; sB += rb[f] || 0; }
      var pa = teil(sA, nA), pb = teil(sB, nB);
      qA.push(pa); qB.push(pb);
      var se = pb === null ? null : Math.sqrt(pb * (1 - pb) / nB);
      bo.push(se === null ? null : pb + 1.96 * se); bu.push(se === null ? null : pb - 1.96 * se);
    }
    var cfg = {
      titel: KENNZAHL[t.hauptkennzahl] + " kumuliert", beschreibung: "ab " + MIN + (nf === "abholung" ? " Abhol-Bestellungen" : " Sitzungen") + " je Variante",
      x: X.map(function (k, i) { return "Tag " + (i + 1); }), xKurz: X.map(function (k, i) { return String(i + 1); }),
      balken: [], linien: [{ name: "A (wie bisher)", farbe: A, werte: qA }, { name: "B", farbe: B, werte: qB }],
      baender: [{ name: "95-%-Band von B", farbe: B, oben: bo, unten: bu }], referenz: [{ name: "Ziel " + pr0.format(Number(t.ziel)), wert: Number(t.ziel) }],
      heute: heuteI, links: { titel: "", format: String }, rechts: { titel: "Quote", format: function (x) { return pr0.format(x); } },
      tipp: function (i) { return [["Datum", tagL.format(dat(X[i]))], ["A", qA[i] === null ? "–" : quote(qA[i]), A], ["B", qB[i] === null ? "–" : quote(qB[i]), B], ["B − A", qA[i] === null || qB[i] === null ? "–" : pp(qB[i] - qA[i])]]; }
    };
    window.ZapiDiagramm.kombi(ziel, cfg);
    st.abCfg = cfg;
  }

  /* ---------- „Groß“: Diagramm im Dialog ---------- */
  function gross(titel, cfg) {
    var dlg = $("dia-gross"); if (!dlg || typeof dlg.showModal !== "function" || !cfg) return;
    var von = document.activeElement;
    $("dia-gross-titel").textContent = titel;
    var box = $("dia-gross-inhalt"); box.textContent = "";
    dlg.showModal();
    window.ZapiDiagramm.kombi(box, Object.assign({}, cfg, { hoehe: function (B) { return Math.max(280, Math.min(Math.round(window.innerHeight * 0.6), Math.round(B * 0.5))); } }));
    dlg.addEventListener("close", function zu() { dlg.removeEventListener("close", zu); box.textContent = ""; if (von && document.contains(von)) von.focus(); });
    $("dia-gross-titel").focus();
  }

  /* ---------- Ereignisse ---------- */
  document.addEventListener("zapi:admin", function () {
    bereit = true;
    if (location.hash === "#statistik") waehle($("tab-statistik"), false);
    else if ($("tab-statistik").getAttribute("aria-selected") === "true") lade();
  });
  if ($("db-zeit")) {
    setzeZeitraum(7);
    Array.prototype.forEach.call(document.querySelectorAll("#db-zeit [data-tage]"), function (b) { b.addEventListener("click", function () { setzeZeitraum(+b.dataset.tage); lade(); }); });
    $("db-von").addEventListener("change", eigenerZeitraum);
    $("db-bis").addEventListener("change", eigenerZeitraum);
    $("statistik-neu").addEventListener("click", lade);
    $("statistik-probelauf").addEventListener("change", lade);
    $("db-live").addEventListener("change", function () {
      clearInterval(liveUhr);
      $("db-live-marke").className = "db-live-punkt" + (this.checked ? " an" : "");
      if (this.checked) { if (+$("db-bis").value.slice(0, 4) && $("db-bis").value !== heute()) setzeZeitraum(7); liveUhr = setInterval(lade, 60000); lade(); }
      else lade();
    });
    [["db-s-ges", false], ["db-s-stap", true]].forEach(function (x) {
      $(x[0]).addEventListener("click", function () {
        st.stapel = x[1];
        $("db-s-ges").setAttribute("aria-pressed", String(!x[1])); $("db-s-stap").setAttribute("aria-pressed", String(x[1]));
        if (st.daten) verlauf(st.daten);
      });
    });
    $("statistik-abtest").addEventListener("change", function () {
      st.abWahl = this.value;
      var t = (st.abInfo || []).filter(function (x) { return x.id === st.abWahl; })[0];
      if (t) zeigeAb(t);
    });
    $("db-verlauf-gross").addEventListener("click", function () { gross("Besuche und Quoten je Tag", st.verlaufCfg); });
    $("db-ab-gross").addEventListener("click", function () { gross("A/B-Analyse: Quote kumuliert", st.abCfg); });
    $("dia-gross-zu").addEventListener("click", function () { $("dia-gross").close(); });
    $("dia-gross").addEventListener("click", function (e) { if (e.target === this) this.close(); });
  }
})();
