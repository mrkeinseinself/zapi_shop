/* Zapi! – Verwaltung, Tab „Statistik“: vier Diagramme oben (seit 07.12.2026, Tag 51).
   Raster 2×2 (ab 60rem, darunter eine Spalte): 1 Verlauf gesamt, 2 A gegen B im Verlauf, 3 Trichter A gegen B, 4 Sortiment je Produkt.
   Balken = Anzahl (linke Achse), Linien = Quote (rechte Achse), beide ab 0; klein unter der x-Achse das Delta.
   Klick auf ein Diagramm, Eingabetaste oder „Groß“ öffnet es im modalen Dialog über die volle Fläche
   (Kennzahlen, Diagramm, dieselben Werte als Tabelle). Schließen: Esc, „Schließen“ oder Klick auf den Rand; der Fokus geht zurück.
   Daten: stats_dashboard (pro_tag, produkte) und für den neuesten A/B-Test stats_abtest_verlauf + stats_abtest
   (Migrationen 20261207100000_abtest.sql, 20261207110000_dashboard.sql). Gerechnet wird in der Datenbank; hier nur Darstellung,
   alles per textContent. Die bisherigen Kacheln und Tabellen darunter bleiben unverändert. */
(function () {
  "use strict";

  var FA = "#2A7AB0", FB = "#C8102E", FM = "#9A8F82", FS = "#222222";   // A blau, B rot, Menge grau (geprüft: Farbsehschwäche, Kontrast)
  var zahl = new Intl.NumberFormat("de-DE");
  var pr = new Intl.NumberFormat("de-DE", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });
  var pr0 = new Intl.NumberFormat("de-DE", { style: "percent", maximumFractionDigits: 0 });
  var tagF = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit" });
  var wtF = new Intl.DateTimeFormat("de-DE", { weekday: "short" });
  var pw = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  var KENNZAHL = { warenkorb_quote: "Warenkorb-Quote", bestellquote: "Bestellquote" };
  var FELD = { warenkorb_quote: "warenkorb", bestellquote: "bestellt" };

  function q(x) { return x === null || x === undefined || isNaN(x) ? "–" : pr.format(x); }
  function pp(x) {
    if (x === null || x === undefined || isNaN(x)) return "–";
    return (x > 0.00049 ? "+" : x < -0.00049 ? "−" : "±") + Math.abs(x * 100).toFixed(1).replace(".", ",") + " Pp.";
  }
  function pwert(p) { return p === null || p === undefined ? "–" : (p < 0.001 ? "< 0,001" : pw.format(p)); }
  function pGleich(p) { var t = pwert(p); return t.charAt(0) === "<" ? "p " + t : "p = " + t; }
  function teil(a, b) { return b ? a / b : null; }
  // Quoten in Diagrammen erst ab MIN im Nenner (07.12.2026): sonst springen sie bei 1–2 Sitzungen auf 0 % oder Tausende Prozent
  var MIN = 20;
  function quoteMin(a, b) { return b >= MIN ? a / b : null; }
  function qm(x, nenner) { return x === null && nenner > 0 && nenner < MIN ? "– (unter " + MIN + ")" : q(x); }
  function diff(a, b) { return a === null || b === null ? null : a - b; }
  function summe(liste) { return liste.reduce(function (s, x) { return s + x; }, 0); }
  function h(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function dat(t) { return new Date(t + "T12:00:00"); }
  function lang(t) { return wtF.format(dat(t)) + " " + tagF.format(dat(t)); }
  function kurz(t) { return tagF.format(dat(t)); }
  function ohneMarke(name) { return String(name).replace(/^Zapi!\s*/, ""); }

  /* ---------- Ansicht 1: Verlauf gesamt (pro_tag) ---------- */
  function ansichtVerlauf(d) {
    var P = d.pro_tag || [];
    if (!P.length) return leer("verlauf", "Verlauf gesamt", "Im Zeitraum gibt es noch keine Sitzungen.");
    var n = P.map(function (x) { return x.sitzungen; }), wk = P.map(function (x) { return x.mit_warenkorb; }), be = P.map(function (x) { return x.mit_bestellung; });
    var qW = n.map(function (x, i) { return quoteMin(wk[i], x); }), qB = n.map(function (x, i) { return quoteMin(be[i], x); });
    var N = summe(n), W = summe(wk), BE = summe(be), xL = P.map(function (x) { return lang(x.tag); });
    var dW = qW.map(function (x, i) { return i ? diff(x, qW[i - 1]) : null; });
    var gueltig = qW.filter(function (x) { return x !== null; });
    return {
      id: "verlauf", titel: "Verlauf gesamt",
      kurz: [["Sitzungen", zahl.format(N)], ["Warenkorb", q(teil(W, N))], ["Bestellung", q(teil(BE, N))]],
      kennzahlen: [["Sitzungen", zahl.format(N), "Ø " + zahl.format(Math.round(N / P.length)) + " je Tag"],
        ["Warenkorb-Quote", q(teil(W, N)), zahl.format(W) + " Sitzungen"],
        ["Bestellquote", q(teil(BE, N)), zahl.format(BE) + " Sitzungen"],
        ["Bester Tag", gueltig.length ? q(Math.max.apply(null, gueltig)) : "–", "höchste Warenkorb-Quote"]],
      cfg: {
        titel: "Sitzungen und Quoten je Tag", beschreibung: "Δ = Warenkorb-Quote zum Vortag", deltaTitel: true,
        x: xL, xKurz: P.map(function (x) { return kurz(x.tag); }),
        delta: dW.map(function (x, i) { return i ? pp(x) : ""; }),
        balken: [{ name: "Sitzungen", farbe: FM, werte: n }],
        linien: [{ name: "Warenkorb-Quote", farbe: FB, werte: qW }, { name: "Bestellquote", farbe: FA, werte: qB, gestrichelt: true }],
        links: { titel: "Sitzungen", format: function (v) { return zahl.format(v); } }, rechts: { titel: "Quote", format: function (v) { return pr0.format(v); } },
        tipp: function (i) {
          return [["Sitzungen", zahl.format(n[i]), FM], ["Warenkorb-Quote", qm(qW[i], n[i]) + " (" + zahl.format(wk[i]) + ")", FB],
            ["Bestellquote", qm(qB[i], n[i]) + " (" + zahl.format(be[i]) + ")", FA], ["Δ zum Vortag", i ? pp(dW[i]) : "–"]];
        }
      },
      tabelle: [["Tag", "Sitzungen", "Warenkorb", "Quote", "Bestellt", "Quote", "Δ Warenkorb"],
        P.map(function (x, i) { return [xL[i], zahl.format(n[i]), zahl.format(wk[i]), q(qW[i]), zahl.format(be[i]), q(qB[i]), i ? pp(dW[i]) : "–"]; })],
      bewertung: ["Tag = erster Tag der Sitzung (Zeitzone Berlin). Quoten erst ab " + MIN + " Sitzungen am Tag, sonst Lücke in der Linie.", "Tagesquoten schwanken bei wenig Verkehr; das Δ zum Vortag macht das sichtbar."]
    };
  }

  /* ---------- A/B: Tage und Varianten aus stats_abtest_verlauf ---------- */
  function abReihen(v) {
    var tage = [], je = {};
    (v.tage || []).forEach(function (r) {
      if (!je[r.tag]) { je[r.tag] = {}; tage.push(r.tag); }
      je[r.tag][r.variant] = r;
    });
    tage.sort();
    var null0 = { sitzungen: 0, produkt: 0, warenkorb: 0, bestellt: 0 };
    return { tage: tage, g: function (t, x) { return je[t][x] || null0; } };
  }

  /* ---------- Ansicht 2: A gegen B im Verlauf (kumuliert) ---------- */
  function ansichtAbVerlauf(v, a) {
    var t = a.test, feld = FELD[t.hauptkennzahl], name = KENNZAHL[t.hauptkennzahl], R = abReihen(v), T = R.tage;
    var titel = "A gegen B im Verlauf";
    if (!T.length) return leer("ab-verlauf", titel, "Test „" + t.id + "“ hat noch keine Sitzungen.");
    var nA = T.map(function (x) { return R.g(x, "A").sitzungen; }), nB = T.map(function (x) { return R.g(x, "B").sitzungen; });
    function kum(x, f) { var s = 0; return T.map(function (tg) { return (s += R.g(tg, x)[f]); }); }
    var cNA = kum("A", "sitzungen"), cNB = kum("B", "sitzungen"), cZA = kum("A", feld), cZB = kum("B", feld);
    var qA = cNA.map(function (x, i) { return quoteMin(cZA[i], x); }), qB = cNB.map(function (x, i) { return quoteMin(cZB[i], x); });
    var dAB = qA.map(function (x, i) { return diff(qB[i], x); }), L = T.length - 1, xL = T.map(lang);
    var hk = a.hauptkennzahl, iv = hk.intervall_95 || [null, null];
    return {
      id: "ab-verlauf", titel: titel, untertitel: t.id + (t.status === "beendet" ? " (beendet)" : " (läuft)"),
      kurz: [["A", q(qA[L])], ["B", q(qB[L])], ["B − A", pp(dAB[L])]],
      kennzahlen: [["Sitzungen A : B", zahl.format(cNA[L]) + " : " + zahl.format(cNB[L]), q(teil(cNB[L], cNA[L] + cNB[L])) + " in B"],
        [name + " A", q(qA[L]), "bisherige Fassung"], [name + " B", q(qB[L]), "„" + t.variante_b + "“"],
        ["Unterschied B − A", pp(hk.unterschied), pGleich(hk.p_wert) + " · 95 %: " + pp(iv[0]) + " bis " + pp(iv[1])]],
      cfg: {
        titel: "Kumulierte " + name + " A und B, Sitzungen je Tag", beschreibung: "Δ = B − A (kumuliert)", deltaTitel: true,
        x: xL, xKurz: T.map(kurz), delta: dAB.map(pp),
        balken: [{ name: "Sitzungen A", farbe: FA, werte: nA }, { name: "Sitzungen B", farbe: FB, werte: nB }],
        linien: [{ name: name + " A", farbe: FA, werte: qA }, { name: name + " B", farbe: FB, werte: qB, gestrichelt: true }],
        links: { titel: "Sitzungen je Tag", format: function (x) { return zahl.format(x); } }, rechts: { titel: "Quote kumuliert", format: function (x) { return pr0.format(x); } },
        tipp: function (i) {
          return [["Sitzungen A / B", zahl.format(nA[i]) + " / " + zahl.format(nB[i])], [name + " A bis hier", q(qA[i]), FA],
            [name + " B bis hier", q(qB[i]), FB], ["Δ B − A", pp(dAB[i])]];
        }
      },
      tabelle: [["Tag", "Sitzungen A", "Sitzungen B", "Quote A kum.", "Quote B kum.", "Δ B − A"],
        T.map(function (x, i) { return [xL[i], zahl.format(nA[i]), zahl.format(nB[i]), q(qA[i]), q(qB[i]), pp(dAB[i])]; })],
      bewertung: ["Test „" + t.id + "“, Hauptkennzahl " + name + ". " + a.vorschlag,
        "Vor Testende gilt: Zwischenstand, nicht entscheiden. " + a.hinweis]
    };
  }

  /* ---------- Ansicht 3: Trichter A gegen B ---------- */
  function ansichtTrichter(v, a) {
    var t = a.test, R = abReihen(v), T = R.tage, titel = "Trichter A gegen B";
    if (!T.length) return leer("trichter", titel, "Test „" + t.id + "“ hat noch keine Sitzungen.");
    var schritte = ["Besuch", "Produkt angesehen", "In den Warenkorb", "Bestellt"], f = ["sitzungen", "produkt", "warenkorb", "bestellt"];
    function sum(x, k) { return summe(T.map(function (tg) { return R.g(tg, x)[k]; })); }
    var A = f.map(function (k) { return sum("A", k); }), B = f.map(function (k) { return sum("B", k); });
    var qA = A.map(function (x) { return teil(x, A[0]); }), qB = B.map(function (x) { return teil(x, B[0]); });
    var dAB = qA.map(function (x, i) { return diff(qB[i], x); }), lp = a.leitplanke, hk = a.hauptkennzahl;
    return {
      id: "trichter", titel: titel, untertitel: t.id,
      kurz: [["Warenkorb B − A", pp(dAB[2])], ["Bestellung B − A", pp(dAB[3])]],
      kennzahlen: [["Besuche A : B", zahl.format(A[0]) + " : " + zahl.format(B[0]), "Grundlage der Anteile"],
        ["Hauptkennzahl B − A", pp(hk.unterschied), KENNZAHL[t.hauptkennzahl] + ", p = " + pwert(hk.p_wert)],
        ["Leitplanke B − A", pp(lp.unterschied), KENNZAHL[t.leitplanke] + ", p = " + pwert(lp.p_wert) + (a.leitplanke_verletzt ? " · verletzt" : " · hält")],
        ["Aufteilung", a.aufteilung_sitzungen.auffaellig ? "auffällig" : "in Ordnung", "Chi-Quadrat p = " + pwert(a.aufteilung_sitzungen.p_wert)]],
      cfg: {
        titel: "Sitzungen je Schritt und Anteil an den Besuchen", beschreibung: "Δ = Anteil B − A je Schritt", deltaTitel: true,
        x: schritte, xKurz: ["Besuch", "Produkt", "Warenkorb", "Bestellt"], delta: dAB.map(function (x, i) { return i ? pp(x) : ""; }),
        balken: [{ name: "Sitzungen A", farbe: FA, werte: A }, { name: "Sitzungen B", farbe: FB, werte: B }],
        linien: [{ name: "Anteil A", farbe: FA, werte: qA }, { name: "Anteil B", farbe: FB, werte: qB, gestrichelt: true }],
        links: { titel: "Sitzungen", format: function (x) { return zahl.format(x); } }, rechts: { titel: "Anteil", format: function (x) { return pr0.format(x); } },
        tipp: function (i) {
          return [["A", zahl.format(A[i]) + " · " + q(qA[i]), FA], ["B", zahl.format(B[i]) + " · " + q(qB[i]), FB], ["Δ B − A", i ? pp(dAB[i]) : "–"]];
        }
      },
      tabelle: [["Schritt", "A", "Anteil A", "B", "Anteil B", "Δ B − A"],
        schritte.map(function (s, i) { return [s, zahl.format(A[i]), q(qA[i]), zahl.format(B[i]), q(qB[i]), i ? pp(dAB[i]) : "–"]; })],
      bewertung: ["An welchem Schritt gewinnt oder verliert B, mit Leitplanke.", "Jeder Schritt zählt Sitzungen, in denen er vorkam."]
    };
  }

  /* ---------- Ansicht 4: Sortiment je Produkt (produkte) ---------- */
  function ansichtSortiment(d) {
    var P = d.produkte || [], titel = "Sortiment je Produkt";
    if (!P.length) return leer("sortiment", titel, "Im Shop sind keine Produkte.");
    var qv = P.map(function (p) { return quoteMin(p.sitzungen_warenkorb, p.ansichten); });
    var ent = P.map(function (p) { return quoteMin(p.entfernt_stueck, p.in_warenkorb_stueck); });
    // Schnitt nur über Produkte mit genug Ansichten (wer ohne Ansicht direkt von der Startseite legt, verzerrt sonst)
    var gute = P.filter(function (p, i) { return qv[i] !== null; });
    var SA = summe(gute.map(function (p) { return p.ansichten; })), SW = summe(gute.map(function (p) { return p.sitzungen_warenkorb; }));
    var SR = summe(P.map(function (p) { return p.in_warenkorb_stueck; })), SE = summe(P.map(function (p) { return p.entfernt_stueck; }));
    var schnitt = teil(SW, SA), dq = qv.map(function (x) { return diff(x, schnitt); });
    var mit = P.map(function (p, i) { return i; }).filter(function (i) { return qv[i] !== null; });
    mit.sort(function (i, j) { return qv[j] - qv[i]; });
    var best = mit.length ? P[mit[0]] : null, schwach = mit.length > 1 ? P[mit[mit.length - 1]] : null;
    return {
      id: "sortiment", titel: titel,
      kurz: [["Stärkstes", best ? ohneMarke(best.name) : "–"], ["Schwächstes", schwach ? ohneMarke(schwach.name) : "–"], ["Ø Warenkorb/Ansicht", q(schnitt)]],
      kennzahlen: [["Stärkstes Produkt", best ? ohneMarke(best.name) : "–", best ? q(qv[mit[0]]) + " Warenkorb je Ansicht" : "noch keine Ansichten"],
        ["Schwächstes Produkt", schwach ? ohneMarke(schwach.name) : "–", schwach ? q(qv[mit[mit.length - 1]]) + " Warenkorb je Ansicht" : "zu wenig Ansichten"],
        ["Sortimentsschnitt", q(schnitt), "Sitzungen mit Warenkorb je Ansicht"], ["Wieder entfernt", q(teil(SE, SR)), "der Stück im Warenkorb"]],
      cfg: {
        titel: "Ansichten und Warenkorb je Produkt", beschreibung: "Δ = Warenkorb je Ansicht gegenüber dem Sortimentsschnitt", deltaTitel: true,
        x: P.map(function (p) { return ohneMarke(p.name); }), delta: dq.map(pp),
        balken: [{ name: "Ansichten", farbe: FM, werte: P.map(function (p) { return p.ansichten; }) },
          { name: "Sitzungen mit Warenkorb", farbe: FB, werte: P.map(function (p) { return p.sitzungen_warenkorb; }) }],
        linien: [{ name: "Warenkorb je Ansicht", farbe: FA, werte: qv }, { name: "Wieder entfernt", farbe: FS, werte: ent, gestrichelt: true }],
        links: { titel: "Anzahl", format: function (x) { return zahl.format(x); } }, rechts: { titel: "Quote", format: function (x) { return pr0.format(x); } },
        tipp: function (i) {
          return [["Ansichten", zahl.format(P[i].ansichten), FM], ["Sitzungen mit Warenkorb", zahl.format(P[i].sitzungen_warenkorb), FB],
            ["Warenkorb je Ansicht", qm(qv[i], P[i].ansichten), FA], ["Stück rein / entfernt", zahl.format(P[i].in_warenkorb_stueck) + " / " + zahl.format(P[i].entfernt_stueck), FS],
            ["Δ zum Schnitt", pp(dq[i])]];
        }
      },
      tabelle: [["Produkt", "Ansichten", "Sitzungen mit Warenkorb", "je Ansicht", "Stück rein", "entfernt", "Δ zum Schnitt"],
        P.map(function (p, i) { return [p.name, zahl.format(p.ansichten), zahl.format(p.sitzungen_warenkorb), qm(qv[i], p.ansichten), zahl.format(p.in_warenkorb_stueck), zahl.format(p.entfernt_stueck), pp(dq[i])]; })],
      bewertung: ["Welches Produkt zieht, welches wird angesehen, aber selten genommen (Kandidat für den nächsten A/B-Test).",
        "Quoten erst ab " + MIN + " Ansichten. Wer von der Startseite direkt in den Warenkorb legt, hat keine Ansicht: „je Ansicht“ kann dann über 100 % liegen.",
        "Extras (Toppings, Soßen) werden nicht gemessen; dafür bräuchte add_to_cart ein neues Feld und einen neuen Bannertext."]
    };
  }

  function leer(id, titel, text) { return { id: id, titel: titel, leer: text }; }

  /* ---------- Dialog „groß“ ---------- */
  var dlg, dlgTitel, dlgInhalt, ausloeser = null;
  function dialogVorbereiten() {
    dlg = document.getElementById("dia-gross");
    if (!dlg || dlg.dataset.bereit) return;
    dlg.dataset.bereit = "1";
    dlgTitel = document.getElementById("dia-gross-titel");
    dlgInhalt = document.getElementById("dia-gross-inhalt");
    dlg.addEventListener("close", function () {
      dlgInhalt.textContent = "";
      if (ausloeser && document.contains(ausloeser)) ausloeser.focus();
    });
    document.getElementById("dia-gross-zu").addEventListener("click", function () { if (dlg.open) dlg.close(); });
    dlg.addEventListener("click", function (e) { if (e.target === dlg) dlg.close(); });   // Klick auf den abgedunkelten Rand
  }

  function oeffne(a, von) {
    if (!dlg || typeof dlg.showModal !== "function") return;
    ausloeser = von || document.activeElement;
    dlgTitel.textContent = a.titel + (a.untertitel ? " · " + a.untertitel : "");
    dlgInhalt.textContent = "";
    var ul = h("ul", "kacheln");
    a.kennzahlen.forEach(function (k) {
      var li = h("li", "kachel");
      li.appendChild(h("p", "kachel-wert", k[1])); li.appendChild(h("p", "kachel-name", k[0])); li.appendChild(h("p", "kachel-grundlage klein", k[2]));
      ul.appendChild(li);
    });
    var box = h("div");
    dlgInhalt.appendChild(ul); dlgInhalt.appendChild(box);
    dlg.showModal();
    window.ZapiDiagramm.kombi(box, Object.assign({}, a.cfg, {
      hoehe: function (B) { return Math.max(260, Math.min(Math.round(window.innerHeight * 0.5), Math.round(B * 0.45))); }
    }));
    // dieselben Werte als Tabelle
    var t = h("table", "admin-tabelle"), kopf = h("tr"), thead = h("thead"), tb = h("tbody");
    t.appendChild(h("caption", "klein dia-caption", "Tabelle: " + a.titel));
    a.tabelle[0].forEach(function (s) { var th = h("th", null, s); th.scope = "col"; kopf.appendChild(th); });
    thead.appendChild(kopf); t.appendChild(thead);
    a.tabelle[1].forEach(function (z) {
      var tr = h("tr");
      z.forEach(function (w, i) { var c = h(i ? "td" : "th", i ? "zahl" : null, w); if (!i) c.scope = "row"; tr.appendChild(c); });
      tb.appendChild(tr);
    });
    t.appendChild(tb);
    var rahmen = h("div", "tabelle-rahmen"); rahmen.appendChild(t);
    var bw = h("ul", "klein"); a.bewertung.forEach(function (b) { bw.appendChild(h("li", null, b)); });
    dlgInhalt.appendChild(rahmen); dlgInhalt.appendChild(bw);
    dlgTitel.focus();
  }

  /* ---------- Kachel ---------- */
  function kachel(platz, a) {
    platz.textContent = "";
    platz.setAttribute("aria-labelledby", "dia-k-" + a.id);
    var kopf = h("div", "dia-kopf"), t = h("h3", null, a.titel);
    t.id = "dia-k-" + a.id;
    kopf.appendChild(t);
    if (typeof a.leer === "string") {
      platz.appendChild(kopf);
      platz.appendChild(h("p", "klein", a.leer));
      return;
    }
    var knopf = h("button", "button dia-knopf", "Groß");
    knopf.type = "button";
    knopf.setAttribute("aria-label", a.titel + " groß anzeigen");
    knopf.setAttribute("aria-haspopup", "dialog");
    knopf.addEventListener("click", function () { oeffne(a, knopf); });
    kopf.appendChild(knopf);
    platz.appendChild(kopf);
    if (a.untertitel) platz.appendChild(h("p", "klein dia-unter", a.untertitel));
    var werte = h("ul", "dia-werte");
    a.kurz.forEach(function (w) { var li = h("li"); li.appendChild(document.createTextNode(w[0] + " ")); li.appendChild(h("b", null, w[1])); werte.appendChild(li); });
    platz.appendChild(werte);
    var box = h("div");
    platz.appendChild(box);
    window.ZapiDiagramm.kombi(box, Object.assign({}, a.cfg, {
      hoehe: function (B) { return B < 520 ? 240 : 260; },
      aktion: function () { oeffne(a, knopf); }, aktionText: "groß anzeigen"
    }));
  }

  function platzhalter(ziel, id, titel, text) {
    var k = h("section", "dia-kachel");
    k.dataset.ansicht = id;
    kachel(k, leer(id, titel, text));
    ziel.appendChild(k);
    return k;
  }

  /* ---------- Einstieg: zeige(d) mit dem Ergebnis von stats_dashboard ---------- */
  var lauf = 0;
  function zeige(d) {
    var ziel = document.getElementById("statistik-diagramme");
    if (!ziel || !window.ZapiDiagramm) return;
    dialogVorbereiten();
    var meinLauf = ++lauf;
    letzteDaten = d;
    ziel.textContent = "";
    if (!d || !d.ereignisse) { ziel.hidden = true; return; }
    ziel.hidden = false;
    var k1 = platzhalter(ziel, "verlauf", "Verlauf gesamt", "Lade …");
    var k2 = platzhalter(ziel, "ab-verlauf", "A gegen B im Verlauf", "Lade A/B-Test …");
    var k3 = platzhalter(ziel, "trichter", "Trichter A gegen B", "Lade A/B-Test …");
    var k4 = platzhalter(ziel, "sortiment", "Sortiment je Produkt", "Lade …");
    kachel(k1, ansichtVerlauf(d));
    kachel(k4, ansichtSortiment(d));

    function abLeer(text) {
      if (meinLauf !== lauf) return;
      kachel(k2, leer("ab-verlauf", "A gegen B im Verlauf", text));
      kachel(k3, leer("trichter", "Trichter A gegen B", text));
    }
    if (!window.ZapiDb) { abLeer("Die A/B-Tests laden gerade nicht."); return; }
    // Auswahl „A/B-Test in den Diagrammen“ (07.12.2026): alle Tests (ohne Haken „Probelauf-Daten einbeziehen“ ohne Probelauf-Tests).
    // Voreinstellung: die eigene Wahl, sonst der neueste Test, der schon Sitzungen hat, sonst der neueste.
    var wahl = document.getElementById("statistik-abtest");
    function auswahl(liste, text) {
      if (!wahl) return;
      wahl.textContent = "";
      if (!liste) { wahl.appendChild(h("option", null, text)); wahl.disabled = true; return; }
      liste.forEach(function (t) { var o = h("option", null, t.text); o.value = t.id; wahl.appendChild(o); });
      wahl.disabled = false;
    }
    var filter = window.ZapiStatistikFilter ? window.ZapiStatistikFilter.probelaeufe() : Promise.resolve([]);
    Promise.all([window.ZapiDb.from("ab_tests").select("id,status").order("starts_at", { ascending: false }).limit(10), filter]).then(function (y) {
      var r = y[0], aus = y[1];
      if (r.error) { auswahl(null, "–"); return abLeer("Die A/B-Tests laden gerade nicht."); }
      var liste = r.data.filter(function (t) { return aus.indexOf(t.id) < 0; });
      if (!liste.length) { auswahl(null, "kein Test"); return abLeer(aus.length ? "Ohne Probelauf gibt es noch keinen A/B-Test." : "Es ist noch kein A/B-Test angelegt (nur im SQL Editor)."); }
      return Promise.all(liste.map(function (t) { return window.ZapiDb.rpc("stats_abtest_verlauf", { p_test_id: t.id }); })).then(function (verlaeufe) {
        if (meinLauf !== lauf) return;
        var info = liste.map(function (t, i) {
          var v = verlaeufe[i].error ? null : verlaeufe[i].data;
          var n = v ? summe((v.tage || []).map(function (x) { return x.sitzungen; })) : 0;
          return { id: t.id, v: v, n: n, text: t.id + " (" + (t.status === "beendet" ? "beendet" : t.status === "laeuft" ? "läuft" : "Entwurf") + ", " + zahl.format(n) + " Sitzungen)" };
        });
        var gewaehlt = info.filter(function (t) { return t.id === abWahl; })[0] ||
                       info.filter(function (t) { return t.n > 0; })[0] || info[0];
        auswahl(info);
        if (wahl) wahl.value = gewaehlt.id;
        if (!gewaehlt.v) return abLeer("Der A/B-Test „" + gewaehlt.id + "“ lädt gerade nicht.");
        return window.ZapiDb.rpc("stats_abtest", { p_test_id: gewaehlt.id }).then(function (x) {
          if (meinLauf !== lauf) return;
          if (x.error) return abLeer("Der A/B-Test „" + gewaehlt.id + "“ lädt gerade nicht.");
          kachel(k2, ansichtAbVerlauf(gewaehlt.v, x.data));
          kachel(k3, ansichtTrichter(gewaehlt.v, x.data));
        });
      });
    }).catch(function () { abLeer("Die A/B-Tests laden gerade nicht."); });
  }

  // eigene Wahl merken (nur für diese Seite) und die Diagramme neu zeichnen
  var abWahl = null, letzteDaten = null;
  document.addEventListener("change", function (e) {
    if (!e.target || e.target.id !== "statistik-abtest") return;
    abWahl = e.target.value;
    if (letzteDaten) zeige(letzteDaten);
  });

  window.ZapiAdminDiagramme = { zeige: zeige };
})();
