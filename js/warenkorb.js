/* Zapi! – Warenkorb und Demo-Bestellung im Browser (keine echte Bestellung, keine Zahlung).
   - Rechnet und prüft über die Datenschicht js/shop-daten.js (muss vorher eingebunden sein).
   - Liegt im lokalen Speicher (localStorage, Schlüssel „zapi-warenkorb“) und übersteht Seitenwechsel und Neuladen.
     Gespeichert wird erst beim ersten Hinzufügen und nur je Position: Produkt, Menge, gewählte Extras,
     bei der Party die gewählten Sorten. Keine Preise (die setzt der Katalog), keine persönlichen Daten.
     Ist der Warenkorb leer, wird der Eintrag gelöscht.
   - Gleiches Produkt mit anderen Extras = eigene Position.
   - Gemischter Warenkorb: Abholung am Automaten und Lieferung werden getrennt gezeigt und als
     zwei Bestellungen abgeschickt. Versandkosten je Lieferbestellung aus dem Katalog.
   - Angaben im Bestellformular (Automat, Wunschzeit, Adresse) werden nicht gespeichert und nicht gesendet.
   Ohne JavaScript zeigt „In den Warenkorb“ weiter nur die Demo-Bestätigung. */
(function () {
  "use strict";

  var D = window.ZapiDaten;
  if (!D) return;
  var SCHLUESSEL = "zapi-warenkorb";
  var MAX_MENGE = D.MAX_MENGE;
  var geld = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
  function euro(cent) { return geld.format(cent / 100); }
  // Elemente bauen statt HTML-Text: alle Inhalte nur als Text (textContent), nie als HTML (seit 04.12.2026)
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
  function leere(el) { el.textContent = ""; return el; }
  // Statistik (nur nach Einwilligung, siehe js/statistik.js); ohne das Skript passiert nichts
  function zaehle(name, d) { if (window.ZapiStatistik) window.ZapiStatistik.melde(name, d); }

  /* ---------- A/B-Test „Toppings im Warenkorb“ (Variante B, seit 08.12.2026; Arbeitspaket tracking/ab-test-topping.md) ----------
     Nur wenn js/abtest.js für den Test TOPPING_TEST Variante B zugeteilt hat (also nur mit Haken „A/B-Tests“ im Banner).
     Sonst (A, kein Haken, Widerruf, anderer Test) bleibt der Warenkorb wie bisher. Box und Party haben keine Toppings.
     Das kleine Explosionsbild hat keine eigenen Klickziele (Medaillons wären unter 24 px, WCAG 2.5.8);
     „Zutaten groß ansehen“ öffnet es im Dialog mit Medaillons wie auf der Produktseite. */
  var TOPPING_TEST = "topping-warenkorb";
  var toppingB = false;
  var tpOffen = {};   // welche Topping-Felder offen sind (je Produkt), damit Neuzeichnen sie nicht schließt
  var MEDAILLONS = {
    champignon: ["schnittlauch:Schnittlauch", "champignons:Champignons", "parmesan:Parmesan", "bergkaese:Bergkäse", "weizen:Baguette aus Weizen", "tomatensosse:Tomatensoße", "thymian:Thymian"],
    salami: ["schnittlauch:Schnittlauch", "salami:Salami vom Weiderind", "parmesan:Parmesan", "bergkaese:Bergkäse", "weizen:Baguette aus Weizen", "tomatensosse:Tomatensoße", "thymian:Thymian"]
  };
  var LAGE = [[42.2, 3.1], [73.9, 14.7], [81.8, 40.7], [59.8, 61.7], [24.6, 61.7], [2.7, 40.7], [10.5, 14.7]]; // wie produkte/*.html
  function toppings(id) { return D.optionenFuer(id).filter(function (o) { return o.gruppe === "topping"; }); }
  function explosion(id, mitKnoepfen, waehle) {
    var f = h("div", { class: "flaeche" }, [
      h("img", { src: "img/produkte/explosion-" + id + ".svg", alt: "", width: "720", height: "600" }),
      h("img", { class: "explosion-foto", src: "bilder/zapi-" + id + ".webp", alt: "", width: "1200", height: "900" })
    ]);
    (MEDAILLONS[id] || []).forEach(function (z, i) {
      var t = z.split(":"), st = "--mx: " + LAGE[i][0] + "%; --my: " + LAGE[i][1] + "%; --b: 15.56%";
      f.appendChild(h("img", { class: "medaillon-bild", src: "bilder/medaillon-" + t[0] + ".webp", alt: "", width: "320", height: "320", style: st }));
      if (mitKnoepfen) {
        var k = h("button", { type: "button", class: "tp-medaillon", style: st, "aria-pressed": "false", "aria-label": "Zutat " + (i + 1) + ": " + t[1] });
        k.addEventListener("click", function () { waehle(k, i + 1, t[1]); });
        k.addEventListener("focus", function () { if (k.matches(":focus-visible")) waehle(k, i + 1, t[1]); });
        f.appendChild(k);
      }
    });
    return f;
  }
  var tpDialog = null, tpVon = null;
  function zutatenGross(p, knopf) {
    if (!tpDialog) {
      tpDialog = h("dialog", { class: "tp-dialog", "aria-labelledby": "tp-dialog-titel" }, [
        h("h2", { id: "tp-dialog-titel" }),
        h("button", { type: "button", class: "tp-zu", "aria-label": "Großansicht schließen", text: "✕" }),
        h("div", { class: "tp-dialog-bild" }),
        h("p", { class: "tp-dialog-info", "aria-live": "polite" })
      ]);
      document.body.appendChild(tpDialog);
      tpDialog.querySelector(".tp-zu").addEventListener("click", function () { tpDialog.close(); });
      tpDialog.addEventListener("click", function (e) { if (e.target === tpDialog) tpDialog.close(); });
      tpDialog.addEventListener("close", function () { if (tpVon && document.contains(tpVon)) tpVon.focus(); });
    }
    if (typeof tpDialog.showModal !== "function") { location.href = "produkte/" + p.id + ".html"; return; } // sehr alte Browser: Produktseite
    tpVon = knopf;
    var info = tpDialog.querySelector(".tp-dialog-info");
    tpDialog.querySelector("h2").textContent = p.name + ": Was steckt drin?";
    info.textContent = "Tipp eine Zutat an oder geh mit Tab durch.";
    var ziel = leere(tpDialog.querySelector(".tp-dialog-bild"));
    ziel.appendChild(explosion(p.id, true, function (k, nr, name) {
      ziel.querySelectorAll(".tp-medaillon").forEach(function (m) { m.setAttribute("aria-pressed", m === k ? "true" : "false"); });
      info.textContent = nr + " " + name + ". Mehr dazu auf der Produktseite.";
    }));
    tpDialog.showModal();
  }
  function toppingFeld(pos, p) {
    var liste = toppings(p.id);
    if (!toppingB || !liste.length) return null;
    var key = D.schluessel(pos), name = p.name;
    var chips = h("div", { class: "chips" }, liste.map(function (o) {
      return h("label", { class: "chip" }, [
        h("input", { type: "checkbox", class: "tp-wahl", value: o.id, checked: pos.optionen.indexOf(o.id) !== -1, "data-key": key }),
        h("span", { class: "haken", "aria-hidden": "true" }), o.name
      ]);
    }));
    var gross = h("button", { type: "button", class: "tp-gross", text: "Zutaten groß ansehen" });
    gross.addEventListener("click", function () { zutatenGross(p, gross); });
    var bild = explosion(p.id, false);
    bild.setAttribute("role", "img");
    bild.setAttribute("aria-label", name + " mit seinen 7 Zutaten");
    var feld = h("details", { class: "tp", "data-produkt": p.id, open: !!tpOffen[p.id] }, [
      h("summary", null, ["Toppings wählen ", h("span", { class: "klein", text: liste.map(function (o) { return o.name; }).join(", ") })]),
      h("div", { class: "tp-innen" }, [
        h("figure", { class: "tp-bild" }, [bild, h("figcaption", null, [gross])]),
        h("fieldset", null, [h("legend", { text: "Toppings je Stück +" + euro(liste[0].cent) }), chips])
      ])
    ]);
    feld.addEventListener("toggle", function () { tpOffen[p.id] = feld.open; });
    return feld;
  }

  /* ---------- Speicher ---------- */
  function lies() {
    try {
      var daten = JSON.parse(localStorage.getItem(SCHLUESSEL) || "[]");
      if (!Array.isArray(daten)) return [];
      // Bereinigen über den Katalog; alte Einträge (mit Name/Preis) bleiben so lesbar
      var liste = [];
      daten.map(D.bereinige).filter(Boolean).forEach(function (pos) {
        var gleich = liste.find(function (x) { return D.schluessel(x) === D.schluessel(pos); });
        if (gleich) gleich.menge = Math.min(MAX_MENGE, gleich.menge + pos.menge);
        else liste.push(pos);
      });
      return liste;
    } catch (e) { return []; } // Speicher gesperrt oder Inhalt kaputt: leerer Warenkorb
  }
  function schreib(liste) {
    try {
      if (liste.length) localStorage.setItem(SCHLUESSEL, JSON.stringify(liste));
      else localStorage.removeItem(SCHLUESSEL); // leer: nichts mehr gespeichert
    } catch (e) { /* z. B. privater Modus ohne Speicher: Warenkorb gilt dann nur bis zum Neuladen */ }
  }
  function anzahl(liste) { return liste.reduce(function (s, p) { return s + p.menge; }, 0); }

  /* ---------- Zähler im Kopf (alle Seiten) ---------- */
  function zeigeZaehler() {
    var n = anzahl(lies());
    document.querySelectorAll(".wk-zahl").forEach(function (el) { el.textContent = String(n); });
    document.querySelectorAll(".warenkorb, .warenkorb-mini").forEach(function (el) {
      el.setAttribute("aria-label", "Warenkorb, " + n + " Artikel");
    });
  }

  /* ---------- Meldung: sichtbar und für Screenreader (role="status" steht schon beim Laden in der Seite) ---------- */
  var meldung = document.querySelector(".wk-meldung"), meldungZeit = null;
  function melde(t) {
    if (!meldung) return;
    meldung.textContent = "";           // leeren, damit dieselbe Meldung erneut angesagt wird
    setTimeout(function () {
      meldung.textContent = t;
      meldung.classList.add("sichtbar");
      clearTimeout(meldungZeit);
      meldungZeit = setTimeout(function () { meldung.classList.remove("sichtbar"); }, 4000);
    }, 50);
  }

  /* ---------- Auswahl auf der Produktseite: Extras (Champignon, Salami) und Sorten (Party) ----------
     Die Felder baut die Seite aus dem Katalog (product_allowed_options, bundle_size), damit Preise nur an einer Stelle stehen. */
  var GRUPPEN_OPTION = [
    { gruppe: "topping", titel: "Toppings" },
    { gruppe: "sauce", titel: "Soßen" }
  ];
  function baueExtras(wahl) {
    var opts = D.optionenFuer(wahl.dataset.wahlFuer);
    if (!opts.length) return;
    var felder = h("div", { class: "extras-felder" });
    GRUPPEN_OPTION.forEach(function (g) {
      var liste = opts.filter(function (o) { return o.gruppe === g.gruppe; });
      if (!liste.length) return;
      felder.appendChild(h("fieldset", null, [h("legend", { text: g.titel + " je +" + euro(liste[0].cent) })].concat(liste.map(function (o) {
        return h("label", { class: "wahl-zeile" }, [h("input", { type: "checkbox", name: "option", value: o.id }), " " + o.name]);
      }))));
    });
    if (opts.some(function (o) { return o.id === "ohne-ketchup"; })) {
      felder.appendChild(h("fieldset", null, [h("legend", { text: "Ketchup" }),
        h("label", { class: "wahl-zeile" }, [h("input", { type: "checkbox", name: "option", value: "ketchup", checked: true }), " Mit Ketchup (inklusive)"])]));
    }
    leere(wahl);
    wahl.appendChild(h("details", { class: "extras-details" }, [h("summary", null, ["Extras wählen ", h("span", { class: "klein", text: "Toppings, Soßen, Ketchup" })]), felder]));
    wahl.appendChild(h("p", { class: "wahl-preis", "aria-live": "polite" }));
  }
  function baueSorten(wahl) {
    var p = D.produkt(wahl.dataset.wahlFuer), sorten = D.setBestandteile();
    if (!p || !p.setWaehlbar || sorten.length !== 2) return;
    var halb = Math.floor(p.setGroesse / 2);
    wahl.classList.add("sorten-wahl");
    var fs = h("fieldset", null, [h("legend", { text: "Deine " + p.setGroesse + " Zapis" })]);
    sorten.forEach(function (s, i) {
      var name = s.name.replace("Zapi! ", "");
      fs.appendChild(h("div", { class: "sorte" }, [
        h("span", { class: "sorte-zahl", "data-teil": s.id, text: String(i === 0 ? halb : p.setGroesse - halb) }), " ",
        h("span", { class: "sorte-name", text: name }), " ",
        h("button", { type: "button", class: "wk-knopf", "data-mehr": s.id, "aria-label": "Ein " + name + " mehr", text: "+" })
      ]));
    });
    fs.appendChild(h("p", { class: "klein", text: "Mit + tauschst du eine Sorte gegen die andere. Zusammen immer " + p.setGroesse + "." }));
    fs.appendChild(h("p", { class: "unsichtbar sorten-ansage", "aria-live": "polite" }));
    leere(wahl).appendChild(fs);
    wahl.addEventListener("click", function (e) {
      var k = e.target.closest("[data-mehr]");
      if (!k || k.disabled) return;
      var zahlen = Array.prototype.slice.call(wahl.querySelectorAll("[data-teil]"));
      var mehr = zahlen.filter(function (z) { return z.dataset.teil === k.dataset.mehr; })[0];
      var andere = zahlen.filter(function (z) { return z !== mehr; })[0];
      if (parseInt(andere.textContent, 10) <= 0) return;
      mehr.textContent = String(parseInt(mehr.textContent, 10) + 1);
      andere.textContent = String(parseInt(andere.textContent, 10) - 1);
      wahl.querySelectorAll("[data-mehr]").forEach(function (knopf) {
        var gegen = zahlen.filter(function (z) { return z.dataset.teil !== knopf.dataset.mehr; })[0];
        knopf.disabled = parseInt(gegen.textContent, 10) <= 0;
      });
      wahl.querySelector(".sorten-ansage").textContent = zahlen.map(function (z) {
        return z.textContent + " " + D.produkt(z.dataset.teil).name.replace("Zapi! ", "");
      }).join(" und ") + ".";
    });
  }

  function auswahl(id) {
    var pos = { id: id, menge: 1, optionen: [], teile: {} };
    var wahl = document.querySelector('[data-wahl-fuer="' + id + '"]');
    if (wahl) {
      wahl.querySelectorAll('input[name="option"]').forEach(function (c) {
        // Ketchup ist inklusive: angehakt = mit Ketchup, abgehakt = Option „ohne-ketchup“
        if (c.value === "ketchup") { if (!c.checked) pos.optionen.push("ohne-ketchup"); }
        else if (c.checked) pos.optionen.push(c.value);
      });
      wahl.querySelectorAll("[data-teil]").forEach(function (el) { pos.teile[el.dataset.teil] = parseInt(el.textContent, 10); });
    }
    return D.bereinige(pos);
  }
  function anzeigeName(pos) { var b = D.beschreibung(pos); return D.produkt(pos.id).name + (b ? " (" + b + ")" : ""); }

  // Preis mit Extras live auf der Produktseite (nur wenn Extras gewählt sind)
  function zeigeWahlPreis(wahl) {
    var ziel = wahl.querySelector(".wahl-preis"), pos = auswahl(wahl.dataset.wahlFuer);
    if (ziel && pos) ziel.textContent = pos.optionen.length ? "Mit deinen Extras: " + euro(D.stueckpreis(pos)) : "";
  }
  document.querySelectorAll("[data-wahl-fuer]").forEach(function (wahl) {
    var p = D.produkt(wahl.dataset.wahlFuer);
    if (!p) return;
    if (p.setWaehlbar) baueSorten(wahl); else baueExtras(wahl);
    wahl.addEventListener("change", function () { zeigeWahlPreis(wahl); });
    zeigeWahlPreis(wahl);
  });
  // Katalog aus der Datenbank da: Extras mit den echten Preisen neu bauen, Häkchen bleiben erhalten
  document.addEventListener("zapi:katalog", function () {
    document.querySelectorAll("[data-wahl-fuer]").forEach(function (wahl) {
      var p = D.produkt(wahl.dataset.wahlFuer);
      if (!p || p.setWaehlbar) return;
      var an = {}, offen = !!wahl.querySelector("details[open]");
      wahl.querySelectorAll('input[name="option"]').forEach(function (c) { an[c.value] = c.checked; });
      baueExtras(wahl);
      wahl.querySelectorAll('input[name="option"]').forEach(function (c) { if (c.value in an) c.checked = an[c.value]; });
      var d = wahl.querySelector("details"); if (d && offen) d.open = true;
      zeigeWahlPreis(wahl);
    });
  });

  /* ---------- Hinzufügen (Startseite und Produktseiten) ---------- */
  function fuegeHinzu(knopf) {
    var neu = auswahl(knopf.dataset.id);
    if (!neu) return;
    var fehler = D.pruefePosition(neu);
    if (fehler.length) { melde(fehler.join(" ")); return; }
    var liste = lies();
    var gleich = liste.find(function (x) { return D.schluessel(x) === D.schluessel(neu); });
    if (gleich) {
      if (gleich.menge >= MAX_MENGE) { melde("Mehr als " + MAX_MENGE + " Stück " + anzeigeName(gleich) + " gehen nicht in den Warenkorb."); return; }
      gleich.menge++;
    } else {
      liste.push(neu);
    }
    schreib(liste);
    zeigeZaehler();
    zaehle("add_to_cart", { item_id: neu.id, quantity: 1, value_cents: D.stueckpreis(neu) });
    melde(anzeigeName(neu) + " liegt im Warenkorb. Insgesamt " + anzahl(liste) + " Artikel.");
  }
  document.addEventListener("click", function (e) {
    var knopf = e.target.closest(".in-warenkorb");
    if (!knopf) return;
    e.preventDefault(); // statt der Demo-Bestätigung ohne JavaScript
    fuegeHinzu(knopf);
  });

  /* ---------- Warenkorb-Seite ---------- */
  var inhalt = document.querySelector(".wk-inhalt");
  var kasse = document.querySelector(".wk-kasse");
  var istGast = false; // anonym angemeldet: nur Abholung (setzt onAuthStateChange unten)
  var letzteGruppen = null;

  var weiter = document.querySelector(".wk-weiter");

  /* Eine Artikelzeile: kleines Foto, Name, Details mit Entfernen, Menge, Zeilensumme (keine Karte, nur Trennlinie) */
  function zeile(pos) {
    var p = D.produkt(pos.id), name = p.name, b = D.beschreibung(pos), stueck = D.stueckpreis(pos);
    return h("li", { class: "wk-zeile", "data-key": D.schluessel(pos) }, [
      h("img", { src: "bilder/zapi-" + p.id + ".webp", alt: "", width: "64", height: "64", loading: "lazy" }),
      h("p", { class: "a-name" }, [h("a", { href: "produkte/" + p.id + ".html", text: name })]),
      h("p", { class: "a-mehr" }, (b ? [h("span", { class: "wk-details", text: b }), " · "] : []).concat([
        euro(stueck) + " je Stück ",
        h("button", { type: "button", class: "entfernen", "data-aktion": "entfernen", "aria-label": name + " entfernen", text: "Entfernen" })
      ])),
      h("div", { class: "a-menge", role: "group", "aria-label": "Menge " + name }, [
        h("button", { type: "button", class: "wk-knopf", "data-aktion": "minus", "aria-label": "Menge von " + name + " verringern", disabled: pos.menge <= 1, text: "−" }),
        h("span", { class: "wk-zahl-zeile", text: String(pos.menge) }),
        h("button", { type: "button", class: "wk-knopf", "data-aktion": "plus", "aria-label": "Menge von " + name + " erhöhen", disabled: pos.menge >= MAX_MENGE, text: "+" })
      ]),
      h("p", { class: "a-summe", text: euro(stueck * pos.menge) }),
      toppingFeld(pos, p)
    ]);
  }

  function zeigeWarenkorb() {
    if (!inhalt) return;
    var liste = lies();
    inhalt.setAttribute("aria-busy", "false");
    if (weiter) weiter.hidden = !liste.length;
    if (!liste.length) {
      leere(inhalt).appendChild(h("div", { class: "wk-leer" }, [
        h("p", { text: "Dein Warenkorb ist leer. Hunger?" }),
        h("a", { class: "button gross", href: "index.html#produkte", text: "Zu den Zapis" })
      ]));
      zeigeKasse({ pickup: [], shipping: [] });
      return;
    }
    leere(inhalt);
    var g = D.teileAuf(liste);
    // Artikel in den Abschnitt ihrer Erfüllungsart; sichtbare Abschnitte fortlaufend nummerieren
    var nr = 0;
    ["pickup", "shipping"].forEach(function (art) {
      var teil = kasse && kasse.querySelector('.schritt[data-art="' + art + '"]');
      if (!teil) return;
      teil.hidden = !g[art].length;
      var artikel = leere(teil.querySelector(".artikel"));
      g[art].forEach(function (pos) { artikel.appendChild(zeile(pos)); });
      if (g[art].length) teil.querySelector(".nr").textContent = String(++nr);
    });
    zeigeKasse(g);
  }

  /* Übersicht: Summen je Erfüllungsart und Gesamt. Gast: nur was wirklich abgeschickt wird. */
  function zeigeUebersicht(g, gastSperre) {
    var ziel = kasse.querySelector(".wk-rechnung"), hinweis = kasse.querySelector(".wk-rechnung-hinweis");
    if (!ziel) return;
    var zeilen = [], gesamt = 0, mitVersand = false;
    function paar(dt, dd, klasse) { zeilen.push(h("div", { class: klasse }, [h("dt", { text: dt }), h("dd", { text: dd })])); }
    var abholung = g.pickup.length ? D.summen("pickup", g.pickup) : null;
    var lieferung = g.shipping.length ? D.summen("shipping", g.shipping) : null;
    var lieferungZaehlt = lieferung && !(gastSperre && abholung); // Gast mit Abholung: Lieferung bleibt liegen
    if (abholung) { paar("Abholung", euro(abholung.gesamt)); gesamt += abholung.gesamt; }
    if (lieferungZaehlt) {
      paar("Lieferung", euro(lieferung.waren));
      paar("Versand", euro(lieferung.versand));
      gesamt += lieferung.gesamt;
      mitVersand = true;
    }
    paar("Gesamt", euro(gesamt), "gesamt");
    leere(ziel);
    zeilen.forEach(function (z) { ziel.appendChild(z); });
    hinweis.textContent = (mitVersand ? "inkl. MwSt. und Versand." : "inkl. MwSt.") +
      (abholung && lieferungZaehlt ? " Abholung und Lieferung gehen als zwei Bestellungen raus." : "") +
      (gastSperre && abholung ? " Die Lieferung bleibt im Warenkorb." : "");
  }

  // Menge ändern und entfernen (Knöpfe in den Artikelzeilen)
  if (kasse) {
    kasse.addEventListener("click", function (e) {
      var k = e.target.closest("[data-aktion]");
      if (!k) return;
      var aktion = k.dataset.aktion, z = k.closest(".wk-zeile"), key = z && z.dataset.key;
      var liste = lies();
      var pos = liste.find(function (x) { return D.schluessel(x) === key; });
      if (!pos) return;
      var name = anzeigeName(pos), t = "", stueck = D.stueckpreis(pos);
      if (aktion === "plus" && pos.menge < MAX_MENGE) {
        pos.menge++; t = name + ": " + pos.menge + " Stück.";
        zaehle("add_to_cart", { item_id: pos.id, quantity: 1, value_cents: stueck });
      }
      if (aktion === "minus" && pos.menge > 1) {
        pos.menge--; t = name + ": " + pos.menge + " Stück.";
        zaehle("remove_from_cart", { item_id: pos.id, quantity: 1, value_cents: stueck });
      }
      if (aktion === "entfernen") {
        liste = liste.filter(function (x) { return x !== pos; }); t = name + " entfernt.";
        zaehle("remove_from_cart", { item_id: pos.id, quantity: pos.menge, value_cents: stueck * pos.menge });
      }
      schreib(liste);
      zeigeZaehler();
      zeigeWarenkorb();
      melde(t + " Warenkorb: " + anzahl(liste) + " Artikel.");
      // Fokus an sinnvoller Stelle halten, damit Tastaturnutzer nicht am Seitenanfang landen
      var gleicherKnopf = kasse.querySelector('.wk-zeile[data-key="' + CSS.escape(key) + '"] [data-aktion="' + aktion + '"]:not([disabled])');
      var ersatz = kasse.hidden ? document.querySelector(".wk-leer a") : kasse.querySelector(".schritt:not([hidden]) [data-aktion]");
      if (gleicherKnopf || ersatz) (gleicherKnopf || ersatz).focus();
    });
  }

  /* ---------- Bestellformular (Kasse) ---------- */
  function lokal(d) { // für input type=datetime-local
    function z(n) { return (n < 10 ? "0" : "") + n; }
    return d.getFullYear() + "-" + z(d.getMonth() + 1) + "-" + z(d.getDate()) + "T" + z(d.getHours()) + ":" + z(d.getMinutes());
  }
  var tagFormat = new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" });
  var zeitFormat = new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  var uhrFormat = new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit" });

  function fuelleKasse() { // Automaten und Versandtage kommen aus der Datenschicht
    if (!kasse || kasse.dataset.gefuellt) return;
    var automaten = D.schnittstellen.automaten.liste();
    var ziel = kasse.querySelector(".automaten-wahl");
    leere(ziel);
    automaten.forEach(function (a, i) {
      var aus = a.status !== "online";
      ziel.appendChild(h("label", { class: "wahl-zeile" }, [
        h("input", { type: "radio", name: "automat", value: a.id, checked: i === 0, disabled: aus }), " ",
        h("span", null, [h("strong", { text: a.ort }), ", " + a.platz + (aus ? " (gerade außer Betrieb)" : "")])
      ]));
    });
    var tage = leere(kasse.querySelector("#versandtag"));
    D.versandtage().forEach(function (t) {
      tage.appendChild(h("option", { value: t, text: tagFormat.format(new Date(t + "T12:00:00")) }));
    });
    kasse.dataset.gefuellt = "1";
  }
  function aktualisiereZeit() { // frühestmögliche Wunschzeit nachführen
    var feld = kasse.querySelector("#wunschzeit");
    var automat = D.schnittstellen.automaten.liste().find(function (a) { var r = kasse.querySelector('input[name="automat"]:checked'); return r && a.id === r.value; });
    if (!automat) return;
    var frueh = D.fruehesteAbholung(automat);
    feld.min = lokal(frueh);
    if (!feld.value || new Date(feld.value) < frueh) feld.value = lokal(frueh);
  }
  function zeigeKasse(g) {
    if (!kasse) return;
    letzteGruppen = g;
    fuelleKasse();
    var leer = !g.pickup.length && !g.shipping.length;
    kasse.hidden = leer;
    // Gast: Lieferung gar nicht erst anbieten, sondern gleich sperren (die Datenbank verbietet sie ohnehin)
    var gastSperre = istGast && g.shipping.length > 0;
    var nurLieferung = gastSperre && !g.pickup.length;
    var box = kasse.querySelector(".kasse-gast-lieferung");
    box.hidden = !gastSperre;
    if (gastSperre) {
      var namen = g.shipping.map(function (pos) { var p = D.produkt(pos.id); return p ? p.name : pos.id; })
        .filter(function (n, i, a) { return a.indexOf(n) === i; });
      kasse.querySelector("#gast-lieferung-text").textContent = (nurLieferung
        ? "Als Gast kannst du " + namen.join(" und ") + " nicht bestellen: Lieferung gibt es nur mit Kundenkonto. Entferne die Lieferung oder melde dich an."
        : namen.join(" und ") + " liefern wir nur mit Kundenkonto. Als Gast schickst du jetzt nur die Abholung ab, die Lieferung bleibt im Warenkorb – oder du entfernst sie.");
      kasse.querySelector(".lieferung-entfernen").textContent = namen.join(" und ") + " aus dem Warenkorb entfernen";
    }
    // Nichts absendbar: Knopf bleibt fokussierbar, ist aber als gesperrt markiert und nennt den Grund (aria-describedby)
    var absendenKnopf = kasse.querySelector('button[type="submit"]');
    if (nurLieferung) {
      absendenKnopf.setAttribute("aria-disabled", "true");
      absendenKnopf.setAttribute("aria-describedby", "gast-lieferung-text");
      absendenKnopf.classList.add("gesperrt");
    } else {
      absendenKnopf.removeAttribute("aria-disabled");
      absendenKnopf.removeAttribute("aria-describedby");
      absendenKnopf.classList.remove("gesperrt");
    }
    absendenKnopf.textContent = gastSperre && g.pickup.length ? "Abholung als Gast absenden" : "Demo-Bestellung absenden";
    [["pickup", ".kasse-abholung"], ["shipping", ".kasse-versand"]].forEach(function (x) {
      var fs = kasse.querySelector(x[1]), aktiv = g[x[0]].length > 0 && !(x[0] === "shipping" && istGast);
      fs.hidden = !aktiv;
      fs.disabled = !aktiv;
    });
    if (!leer) zeigeUebersicht(g, gastSperre);
    if (g.pickup.length) aktualisiereZeit();
  }

  function angaben() {
    var f = kasse.elements;
    var r = kasse.querySelector('input[name="automat"]:checked');
    return {
      abholung: { automat: r ? r.value : "", wunschzeit: f.wunschzeit.value },
      versand: { vorname: f.vorname.value, nachname: f.nachname.value, strasse: f.strasse.value, plz: f.plz.value, ort: f.ort.value, versandtag: f.versandtag.value }
    };
  }

  function bestaetigung(b) {
    var zeilen = h("ul", { class: "best-liste" }, b.items.map(function (i) {
      return h("li", null, [i.quantity + " × " + i.product_name, i.beschreibung ? " " : null,
        i.beschreibung ? h("span", { class: "klein", text: "(" + i.beschreibung + ")" }) : null]);
    }));
    if (b.fulfillment_type === "pickup") {
      var p = b.pickup, zeit = new Date(p.pickup_at);
      return h("section", { class: "best-bestellung" }, [
        h("h3", { text: "Nr. " + b.id + " · Abholung am Automaten" }), zeilen,
        h("p", null, [h("strong", { text: "Wo:" }), " " + p.location_name, h("br"),
          h("strong", { text: "Wann:" }), " " + zeitFormat.format(zeit) + " Uhr", h("br"),
          h("strong", { text: "Demo-PIN:" }), " ", h("span", { class: "pin", text: String(p.pickup_code) })]),
        h("p", { class: "klein", text: "Abholen bis " + uhrFormat.format(new Date(p.frist_bis)) + " Uhr (" + D.ABHOLFRIST_MIN + " Minuten nach deiner Zeit)." }),
        h("p", null, [h("strong", { text: "Summe " + euro(b.total_cents) }), " ", h("span", { class: "klein", text: "inkl. MwSt." })])
      ]);
    }
    var s = b.shipment;
    return h("section", { class: "best-bestellung" }, [
      h("h3", { text: "Nr. " + b.id + " · Lieferung nach Hause" }), zeilen,
      h("p", null, [h("strong", { text: "An:" }), " " + s.recipient_first_name + " " + s.recipient_last_name + ", " + s.street + ", " + s.postal_code + " " + s.city, h("br"),
        h("strong", { text: "Versand am:" }), " " + tagFormat.format(new Date(s.ship_on + "T12:00:00"))]),
      h("p", null, ["Warenwert " + euro(b.items_cents) + " + Versand " + euro(b.shipping_cents) + " = ", h("strong", { text: euro(b.total_cents) }), " ",
        h("span", { class: "klein", text: "inkl. MwSt." })])
    ]);
  }
  // purchase erst, wenn die Datenbank die Bestellung bestätigt hat; je Bestellung ein Ereignis, ohne Bestellnummer
  // und seit 07.12.2026 ohne Betrag (die Datenbank würde ihn ohnehin verwerfen, Migration 20261207120000).
  // Seit 08.12.2026: quantity = Anzahl Zapis mit mindestens einem Topping (leer = keins), keine Topping-Namen (Migration 20261208100000)
  // Topping-Anzahl aus den abgeschickten Positionen (die Antwort der Datenbank enthält keine Extras)
  function zaehleKaeufe(bestellungen, positionen) {
    (bestellungen || []).forEach(function (b) {
      var mitTopping = (positionen || []).reduce(function (s, pos) {
        var p = D.produkt(pos.id), tp = toppings(pos.id).map(function (o) { return o.id; });
        var hat = p && p.art === b.fulfillment_type && pos.optionen.some(function (o) { return tp.indexOf(o) !== -1; });
        return s + (hat ? pos.menge : 0);
      }, 0);
      zaehle("purchase", {
        items_count: (b.items || []).reduce(function (s, i) { return s + (i.quantity || 0); }, 0),
        quantity: mitTopping > 0 && b.fulfillment_type === "pickup" ? Math.min(99, mitTopping) : undefined,
        fulfillment: b.fulfillment_type
      });
    });
  }

  /* Lieferadresse: Adresse aus „Mein Konto“ oder eine andere (Checkbox). Die Felder bleiben im Formular,
     sind aber ausgeblendet und mit der Konto-Adresse gefüllt, solange die Checkbox aus ist. */
  var ADRESSE = [["vorname", "first_name"], ["nachname", "last_name"], ["strasse", "street"], ["plz", "postal_code"], ["ort", "city"]];
  var kontoAdresse = null;
  function adresseAnwenden() {
    if (!kasse) return;
    var box = kasse.querySelector(".konto-adresse"), felder = kasse.querySelector(".adress-felder"), cb = kasse.querySelector("#andere-adresse");
    if (!box || !felder || !cb) return;
    if (!kontoAdresse) { box.hidden = true; felder.hidden = false; cb.checked = false; return; }
    var a = kontoAdresse;
    box.querySelector(".konto-adresse-text").textContent = a.first_name + " " + a.last_name + ", " + a.street + ", " + a.postal_code + " " + a.city;
    box.hidden = false;
    felder.hidden = !cb.checked;
    if (!cb.checked) {
      var f = kasse.elements;
      ADRESSE.forEach(function (x) { f[x[0]].value = a[x[1]]; f[x[0]].removeAttribute("aria-invalid"); });
    }
  }
  // Nach einem Fehler: leere oder falsche Pflichtfelder markieren (rote Umrandung, aria-invalid), versteckte Adresse aufklappen
  function markiereFelder() {
    var erstes = null;
    kasse.querySelectorAll("fieldset:not([disabled]) input[required], fieldset:not([disabled]) select[required]").forEach(function (el) {
      var falsch = !el.value.trim() || !el.checkValidity();
      if (falsch) el.setAttribute("aria-invalid", "true"); else el.removeAttribute("aria-invalid");
      if (falsch && !erstes) erstes = el;
    });
    var felder = kasse.querySelector(".adress-felder");
    if (erstes && felder && felder.hidden && felder.contains(erstes)) {
      kasse.querySelector("#andere-adresse").checked = true;
      felder.hidden = false;
    }
    return erstes;
  }

  var kasseGezaehlt = false;
  function kasseBegonnen() {
    if (kasseGezaehlt) return;
    var liste = lies();
    if (!liste.length) return;
    kasseGezaehlt = true;
    zaehle("begin_checkout", { items_count: anzahl(liste), value_cents: liste.reduce(function (s, p) { return s + D.stueckpreis(p) * p.menge; }, 0) });
  }
  if (kasse) {
    kasse.addEventListener("change", function (e) { if (e.target.name === "automat") aktualisiereZeit(); });
    kasse.addEventListener("input", function (e) { if (e.target.closest("fieldset.kasse-abholung, fieldset.kasse-versand")) kasseBegonnen(); });
    kasse.addEventListener("change", function (e) { if (e.target.closest("fieldset.kasse-abholung, fieldset.kasse-versand")) kasseBegonnen(); });
    var absenden = kasse.querySelector('button[type="submit"]');
    var andere = kasse.querySelector("#andere-adresse");
    if (andere) andere.addEventListener("change", function () {
      if (andere.checked) {
        var f = kasse.elements;
        ADRESSE.forEach(function (x) { f[x[0]].value = ""; });
        kasse.querySelector(".adress-felder").hidden = false;
        f.vorname.focus();
      } else adresseAnwenden();
    });
    kasse.addEventListener("input", function (e) { if (e.target.getAttribute("aria-invalid") === "true" && e.target.checkValidity() && e.target.value.trim()) e.target.removeAttribute("aria-invalid"); });
    kasse.addEventListener("submit", function (e) {
      e.preventDefault();
      if (absenden.disabled) return;
      if (absenden.getAttribute("aria-disabled") === "true") { // gesperrt: zum Grund springen
        var grund = kasse.querySelector(".kasse-gast-lieferung");
        if (grund && !grund.hidden) grund.focus();
        return;
      }
      var fehlerBox = kasse.querySelector(".wk-fehler");
      absenden.disabled = true;
      var knopfText = absenden.textContent;
      absenden.textContent = "Wird gesendet …";
      // Gast: nur die Abholung geht raus, die Lieferung bleibt im Warenkorb
      var auswahl = istGast ? lies().filter(function (pos) { var p = D.produkt(pos.id); return p && p.art === "pickup"; }) : lies();
      var rest = lies().length - auswahl.length;
      kasseBegonnen();
      D.bestellungenAufgeben(auswahl, angaben()).then(function (erg) {
        absenden.disabled = false;
        zaehleKaeufe(erg.bestellungen, auswahl);
        absenden.textContent = knopfText;
        // Angekommene Bestellungen aus dem Warenkorb nehmen (bei Teilerfolg bleibt der Rest liegen)
        var erledigt = erg.erledigt || [];
        if (erledigt.length) {
          schreib(lies().filter(function (pos) { var p = D.produkt(pos.id); return !p || erledigt.indexOf(p.art) === -1; }));
          zeigeZaehler();
          zeigeWarenkorb();
        }
        if (!erg.ok) {
          leere(fehlerBox);
          fehlerBox.appendChild(h("h3", { text: erg.login ? (erg.gastMoeglich ? "Wie möchtest du bestellen?" : "Bitte anmelden") : "Da fehlt noch was" }));
          fehlerBox.appendChild(h("ul", null, erg.fehler.map(function (f) { return h("li", { text: f }); })));
          if (erg.login) {
            fehlerBox.appendChild(h("p", { class: "knopf-reihe" }, [
              h("a", { class: "button", href: "konto.html?zurueck=warenkorb", text: "Anmelden oder registrieren" }),
              erg.gastMoeglich ? " " : null,
              erg.gastMoeglich ? h("button", { type: "button", class: "button gast-knopf", text: "Als Gast am Automaten abholen" }) : null
            ]));
          }
          (erg.bestellungen || []).forEach(function (b) { fehlerBox.appendChild(bestaetigung(b)); });
          if (!erg.login) markiereFelder();
          fehlerBox.hidden = false;
          fehlerBox.focus();
          return;
        }
        fehlerBox.hidden = true;
        leere(fehlerBox);
        var ziel = document.querySelector("#bestaetigung .best-inhalt");
        if (ziel) {
          leere(ziel);
          if (erg.bestellungen.length > 1) ziel.appendChild(h("p", { text: "Zwei Bestellungen: eine zum Abholen, eine zum Liefern." }));
          erg.bestellungen.forEach(function (b) { ziel.appendChild(bestaetigung(b)); });
        }
        if (!rest) schreib([]);
        kasse.reset();
        adresseAnwenden();
        delete kasse.dataset.gefuellt;
        delete kasse.dataset.vorbefuellt;
        zeigeZaehler();
        zeigeWarenkorb();
        location.hash = "bestaetigung"; // Bestätigung anzeigen (:target)
        var dialog = document.getElementById("bestaetigung");
        if (dialog) dialog.focus();
        melde(rest ? "Abholung bestellt. Die Lieferung liegt noch im Warenkorb." : "Demo-Bestellung abgeschickt. Dein Warenkorb ist leer.");
      });
    });

    // Gast: Lieferartikel mit einem Klick entfernen, danach Fokus auf den Absenden-Knopf (oder den leeren Warenkorb)
    kasse.addEventListener("click", function (e) {
      if (!e.target.closest(".lieferung-entfernen")) return;
      var vorher = lies();
      var bleibt = vorher.filter(function (pos) { var p = D.produkt(pos.id); return p && p.art === "pickup"; });
      vorher.filter(function (pos) { return bleibt.indexOf(pos) === -1 && D.produkt(pos.id); }).forEach(function (pos) {
        zaehle("remove_from_cart", { item_id: pos.id, quantity: pos.menge, value_cents: D.stueckpreis(pos) * pos.menge });
      });
      schreib(bleibt);
      zeigeZaehler();
      zeigeWarenkorb();
      var weg = vorher.filter(function (pos) { return bleibt.indexOf(pos) === -1; })
        .map(function (pos) { var p = D.produkt(pos.id); return p ? p.name : pos.id; })
        .filter(function (n, i, a) { return a.indexOf(n) === i; });
      melde(weg.join(" und ") + " entfernt. Warenkorb: " + anzahl(bleibt) + " Artikel.");
      var ziel = bleibt.length ? kasse.querySelector('button[type="submit"]') : (document.querySelector(".wk-leer a") || document.querySelector("#inhalt h1"));
      if (ziel) { if (ziel.tagName === "H1" && !ziel.hasAttribute("tabindex")) ziel.setAttribute("tabindex", "-1"); ziel.focus(); }
    });

    // Als Gast bestellen: anonyme Anmeldung bei Supabase, danach dieselbe Bestellung noch einmal absenden
    kasse.addEventListener("click", function (e) {
      var k = e.target.closest(".gast-knopf");
      if (!k || !window.ZapiDb) return;
      k.disabled = true;
      k.textContent = "Moment …";
      window.ZapiDb.auth.signInAnonymously().then(function (r) {
        if (r.error) {
          k.disabled = false;
          k.textContent = "Als Gast am Automaten abholen";
          var box = leere(kasse.querySelector(".wk-fehler"));
          box.appendChild(h("h3", { text: "Als Gast geht es gerade nicht" }));
          box.appendChild(h("ul", null, [h("li", { text: /rate|limit/i.test(r.error.message || "") ?
            "Zu viele Gast-Bestellungen von deinem Anschluss. Bitte später noch einmal oder mit Kundenkonto." :
            "Bitte versuch es gleich noch einmal oder melde dich an." })]));
          box.focus();
          return;
        }
        kasse.requestSubmit();
      });
    });

    // Anmeldung: Hinweis über dem Knopf, Lieferadresse aus „Mein Konto“ vorausfüllen (nur leere Felder)
    var kontoHinweis = kasse.querySelector(".kasse-konto");
    if (window.ZapiDb && kontoHinweis) {
      window.ZapiDb.auth.onAuthStateChange(function (_, sitzung) {
        var warGast = istGast;
        istGast = !!(sitzung && sitzung.user.is_anonymous);
        if (warGast !== istGast && letzteGruppen) zeigeKasse(letzteGruppen);
        setTimeout(function () {
          kontoHinweis.textContent = "";
          if (!sitzung || sitzung.user.is_anonymous) { kontoAdresse = null; adresseAnwenden(); }
          if (!sitzung) return; // Anmelden oder als Gast: erscheint beim Absenden im Hinweiskasten
          if (sitzung.user.is_anonymous) {
            kontoHinweis.textContent = "Du bestellst als Gast: nur Abholung am Automaten. Deine Bestellung siehst du in diesem Browser unter „Mein Konto“, solange du dich nicht abmeldest.";
            return;
          }
          window.ZapiDb.from("profiles").select("first_name, last_name, street, postal_code, city").eq("id", sitzung.user.id).maybeSingle().then(function (r) {
            var p = r.data || {};
            kontoHinweis.textContent = "Du bestellst als " + ([p.first_name, p.last_name].filter(Boolean).join(" ") || sitzung.user.email) + ". Deine Bestellung siehst du danach unter „Mein Konto“.";
            // Vollständige Adresse im Konto: zeigen statt Felder; sonst Felder (mit dem, was schon da ist) direkt anzeigen
            var komplett = [p.first_name, p.last_name, p.street, p.postal_code, p.city].every(function (x) { return x && String(x).trim(); });
            kontoAdresse = komplett ? p : null;
            if (!komplett && !kasse.dataset.vorbefuellt) {
              var f = kasse.elements;
              ADRESSE.forEach(function (x) { if (p[x[1]] && !f[x[0]].value) f[x[0]].value = p[x[1]]; });
            }
            kasse.dataset.vorbefuellt = "1";
            adresseAnwenden();
          });
        }, 0);
      });
    }
  }

  /* ---------- Aktuell halten: Laden, Zurück-Taste (bfcache), anderer Tab ---------- */
  function aktualisiere() { zeigeZaehler(); zeigeWarenkorb(); }

  // Variante B: Toppings in der Zeile ändern = Extras der Position ändern (gleiche Regeln wie auf der Produktseite)
  if (kasse) {
    kasse.addEventListener("change", function (e) {
      var c = e.target.closest && e.target.closest("input.tp-wahl");
      if (!c) return;
      var liste = lies(), key = c.dataset.key;
      var pos = liste.find(function (x) { return D.schluessel(x) === key; });
      if (!pos) return;
      var stelle = liste.indexOf(pos);
      var rest = liste.filter(function (x) { return x !== pos; });   // alte Position heraus, bevor sich ihr Schlüssel ändert
      pos.optionen = c.checked ? pos.optionen.concat([c.value]) : pos.optionen.filter(function (o) { return o !== c.value; });
      pos = D.bereinige(pos) || pos;
      rest.splice(stelle, 0, pos);   // Zeile bleibt an ihrer Stelle
      schreib(rest);
      var neu = D.schluessel(lies().find(function (x) { return x.id === pos.id && D.schluessel(x) === D.schluessel(pos); }) || pos);
      zeigeWarenkorb();
      var o = D.optionenFuer(pos.id).find(function (x) { return x.id === c.value; });
      melde(D.produkt(pos.id).name + ": " + (o ? o.name : "Topping") + (c.checked ? " dazu" : " entfernt") + ". Je Stück " + euro(D.stueckpreis(pos)) + ".");
      var wieder = kasse.querySelector('input.tp-wahl[data-key="' + CSS.escape(neu) + '"][value="' + CSS.escape(c.value) + '"]');
      if (wieder) wieder.focus();
    });
  }
  function pruefeTopping(a) {
    var b = !!(a && a.test === TOPPING_TEST && a.variante === "B");
    if (b !== toppingB) { toppingB = b; zeigeWarenkorb(); }
  }
  if (window.ZapiAbtest) {
    window.ZapiAbtest.bereit().then(pruefeTopping);
    document.addEventListener("zapi:abtest", function () { window.ZapiAbtest.bereit().then(pruefeTopping); });
    document.addEventListener("zapi:einwilligung", function (e) { if (!(e.detail && e.detail.abtest)) pruefeTopping(null); });
  }
  aktualisiere();
  if (inhalt) {
    var start = lies();
    zaehle("view_cart", { items_count: anzahl(start), value_cents: start.reduce(function (s, p) { return s + D.stueckpreis(p) * p.menge; }, 0) });
  }
  window.addEventListener("pageshow", aktualisiere);
  document.addEventListener("zapi:katalog", aktualisiere); // Preise aus der Datenbank sind da
  window.addEventListener("storage", function (e) { if (e.key === SCHLUESSEL || e.key === null) aktualisiere(); });
})();
