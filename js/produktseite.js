/* Zapi! – Produktseite aus der Datenbank (seit 10.12.2026, Vorlage produkt.html?id=…) und Produktkarten der Startseite.
   Baut alles mit createElement und textContent aus dem Eintrag von produkt_katalog() (Migration 20261210140000_produktpflege.sql);
   nie innerHTML. Pflichtangaben werden hier erzeugt und nicht gespeichert: Preis-Hinweis aus der Art
   („Abholung am Automaten, inkl. MwSt.“ bzw. „inkl. MwSt., zzgl. Versand“), Grundpreis aus Preis und Gewicht,
   Link „Zutaten & Allergene“ auf jeder Karte, Allergene in der Zutatenliste hervorgehoben (fett und als Wort).
   Aufrufer: js/datenbank.js (nach dem Laden des Katalogs). Basis-Pfad: Seiten liegen im Ordner website/ (keine Unterordner). */
(function () {
  "use strict";

  var euro = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
  function betrag(cent) { return euro.format(cent / 100); }
  function grundpreis(p) { return p.net_weight_g ? betrag(Math.round(p.price_cents * 1000 / p.net_weight_g)) + "/kg" : ""; }
  function gewicht(g) { return g >= 1000 ? "ca. " + String(Math.round(g / 10) / 100).replace(".", ",") + " kg" : "ca. " + g + " g"; }
  function hinweisText(p) {
    var art = p.fulfillment_type === "shipping" ? "inkl. MwSt., zzgl. Versand" : "Abholung am Automaten, inkl. MwSt.";
    return p.net_weight_g ? art + " · " + p.net_weight_g + " g (" + grundpreis(p) + ")" : art;
  }
  function seitenLink(id) { return "produkt.html?id=" + encodeURIComponent(id); }
  function stueck(p) { return (p.set || []).reduce(function (s, x) { return s + x.menge; }, 0) || p.bundle_size || 0; }

  function h(tag, attrs, kinder) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === "text") e.textContent = v;
      else e.setAttribute(k, v === true ? "" : v);
    });
    (kinder || []).forEach(function (c) { if (c) e.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return e;
  }
  function bild(b, attrs) {
    if (!b) return null;
    var a = { src: b.path, alt: b.alt || "", width: String(b.width), height: String(b.height) };
    Object.keys(attrs || {}).forEach(function (k) { a[k] = attrs[k]; });
    return h("img", a);
  }

  /* ---------- Feste Lage der 7 Medaillons in der Explosionsgrafik (wie die bisherigen Seiten, 720 × 600) ---------- */
  var LAGE = [
    { mx: 42.2, my: 3.1, seite: "rechts", hoehe: "oben", linie: "M360 168.5 L360 144", nr: [319.7, 37.7] },
    { mx: 73.9, my: 14.7, seite: "rechts", hoehe: "oben", linie: "M522 198.9 L530.8 193.9", nr: [548, 121.3] },
    { mx: 81.8, my: 40.7, seite: "rechts", hoehe: "unten", linie: "M522 323.8 L580.1 335.9", nr: [604.4, 309.1] },
    { mx: 59.8, my: 61.7, seite: "rechts", hoehe: "unten", linie: "M433.3 411.5 L452.6 443.5", nr: [446.4, 459.7] },
    { mx: 24.6, my: 61.7, seite: "links", hoehe: "unten", linie: "M286.7 411.5 L267.4 443.5", nr: [193, 459.7] },
    { mx: 2.7, my: 40.7, seite: "links", hoehe: "unten", linie: "M198 323.8 L139.9 335.9", nr: [35, 309.1] },
    { mx: 10.5, my: 14.7, seite: "links", hoehe: "oben", linie: "M198 198.9 L189.2 193.9", nr: [91.4, 121.3] }
  ];
  var SVG = "http://www.w3.org/2000/svg";
  function s(tag, attrs) {
    var e = document.createElementNS(SVG, tag);
    Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    return e;
  }
  function explosionMoeglich(p) {
    return p.feature_graphic === "explosion" && p.zutaten.length === LAGE.length &&
      p.zutaten.every(function (z) { return z.medaillon && z.herkunft_bild; });
  }
  function zutatenAufzaehlung(p) {
    return p.zutaten.map(function (z) { return z.position + " " + z.name; }).join(", ");
  }

  function explosion(p) {
    var f = h("div", { class: "flaeche" }, [
      h("img", { src: "img/produkte/explosion-" + p.id + ".svg", width: "720", height: "600",
        alt: "Grafik im Comic-Stil mit sonnengelbem Strahlenkranz, in der Mitte das Foto des fertigen " + p.name +
             ". Ringsum im Kreis " + p.zutaten.length + " runde Fotos seiner Zutaten, im Uhrzeigersinn von oben: " + zutatenAufzaehlung(p) + "." }),
      bild(p.image, { class: "explosion-foto" })
    ]);
    var linien = s("svg", { class: "linien", viewBox: "0 0 720 600", "aria-hidden": "true", focusable: "false" });
    var nummern = s("g", { class: "nummern" });
    p.zutaten.forEach(function (z, i) {
      var l = LAGE[i], st = "--mx: " + l.mx + "%; --my: " + l.my + "%; --b: 15.56%";
      f.appendChild(bild(z.medaillon, { class: "medaillon-bild", alt: "", style: st }));
      linien.appendChild(s("path", { id: "linie-" + z.id, d: l.linie }));
      var g = s("g", { transform: "translate(" + l.nr[0] + " " + l.nr[1] + ")" });
      g.appendChild(s("circle", { r: "14", fill: "#C8102E", stroke: "#222222", "stroke-width": "3" }));
      var t = s("text", { y: "5.5", "text-anchor": "middle", "font-family": "Segoe UI, Arial, sans-serif", "font-size": "16", "font-weight": "900", fill: "#FFF8EE" });
      t.textContent = String(i + 1);
      g.appendChild(t);
      nummern.appendChild(g);
    });
    linien.appendChild(nummern);
    f.appendChild(linien);
    p.zutaten.forEach(function (z, i) {
      var l = LAGE[i];
      f.appendChild(h("button", { class: "medaillon", type: "button", id: "knopf-" + z.id,
        style: "--mx: " + l.mx + "%; --my: " + l.my + "%; --b: 15.56%", "aria-expanded": "false", "aria-controls": "info-" + z.id },
        [h("span", { class: "unsichtbar", text: "Zutat " + (i + 1) + ": " + z.name + ", mehr zeigen" })]));
    });
    return h("figure", { class: "zeichnung" }, [f]);
  }

  function herkunft(z) {
    if (!z.origin_title) return null;
    return h("p", { class: "herkunft" }, [h("strong", { text: z.origin_title + ":" }), " " + z.origin_text]);
  }
  // Zutatenliste mit Medaillon; bei der Explosionsgrafik nur für Screenreader und unter 48rem sichtbar
  function zutatenListe(p, unsichtbar) {
    var zusatz = unsichtbar ? " unsichtbar" : "";
    return [
      h("h2", { class: "zutaten-titel" + zusatz, text: "Was steckt drin?" }),
      h("ol", { class: "zutaten" + zusatz }, p.zutaten.map(function (z) {
        return h("li", { class: "zutat" }, [
          z.medaillon ? bild(z.medaillon, { class: "zutat-bild", alt: "", loading: "lazy" }) : null,
          h("h3", { class: "zutat-name" }, [h("span", { class: "nr", "aria-hidden": "true", text: String(z.position) }), " " + z.name]),
          h("p", { text: z.short_text }),
          herkunft(z)
        ]);
      }))
    ];
  }
  function zutatFenster(p) {
    return p.zutaten.map(function (z, i) {
      var l = LAGE[i];
      return h("div", { class: "zutat-info", id: "info-" + z.id, "data-seite": l.seite, "data-hoehe": l.hoehe, role: "group", "aria-labelledby": "titel-" + z.id }, [
        bild(z.herkunft_bild, { loading: "lazy" }),
        h("div", { class: "info-text" }, [
          h("h3", { id: "titel-" + z.id }, [h("span", { class: "nr", "aria-hidden": "true", text: String(i + 1) }), " " + z.name]),
          h("p", { text: z.short_text }),
          herkunft(z)
        ]),
        h("button", { class: "zu", type: "button", tabindex: "-1", "aria-label": "Schließen", text: "✕" })
      ]);
    });
  }

  function lieferInfo(p) {
    var punkte = p.fulfillment_type === "shipping" ? [
      ["Lieferung:", " tiefgekühlt in der Isolierbox, Versand Montag bis Donnerstag."],
      ["Versandkosten:", " je Lieferung, egal wie viel drin ist. ", h("a", { href: "#platzhalter-info", text: "Versand & Zahlung" })],
      ["Rückgabe:", " frische Lebensmittel, siehe ", h("a", { href: "#platzhalter-info", text: "Widerrufsbelehrung" }), "."]
    ] : [
      ["Abholung:", " am Automaten zu deiner Wunschzeit, mit QR-Code oder PIN. Keine Versandkosten."],
      ["Nicht abgeholt?", " Dann verfällt der Betrag. Ausnahme: Zugverspätung."],
      ["Rückgabe:", " frische Lebensmittel, siehe ", h("a", { href: "#platzhalter-info", text: "Widerrufsbelehrung" }), "."]
    ];
    return h("ul", { class: "liefer-info" }, punkte.map(function (x) {
      return h("li", null, [h("strong", { text: x[0] })].concat(x.slice(1)));
    }));
  }

  // Zutatenliste nach LMIV: Allergene je Zutat fett und als Wort; Sets: Inhalt und Allergene der Sorten
  function zutatenAllergene(p) {
    var inhalt = [h("h2", { id: "zutaten-allergene-titel", text: "Zutaten & Allergene" })];
    if (p.zutaten.length) {
      var satz = h("p", null, [h("strong", { text: "Zutaten: " })]);
      p.zutaten.forEach(function (z, i) {
        if (i) satz.appendChild(document.createTextNode(", "));
        satz.appendChild(document.createTextNode(z.name));
        if (z.allergene.length) {
          satz.appendChild(document.createTextNode(" ("));
          satz.appendChild(h("strong", { text: z.allergene.join(", ") }));
          satz.appendChild(document.createTextNode(")"));
        }
      });
      satz.appendChild(document.createTextNode("."));
      inhalt.push(satz);
    } else if (p.set.length) {
      inhalt.push(h("p", null, [h("strong", { text: "Inhalt: " }), p.set.map(function (x) { return x.menge + " × " + x.name; }).join(", ") +
        ". Die Zutaten stehen auf der Seite jeder Sorte: "].concat(p.set.reduce(function (a, x, i) {
          if (i) a.push(", ");
          a.push(h("a", { href: seitenLink(x.id), text: x.name }));
          return a;
        }, []), ["."])));
    } else if (p.bundle_selectable) {
      inhalt.push(h("p", { text: "Inhalt: " + (p.bundle_size || "") + " Stück, Sorten nach deiner Wahl. Die Zutaten stehen auf der Seite jeder Sorte." }));
    }
    inhalt.push(h("p", null, [h("strong", { text: "Enthält: " }),
      p.allergene.length ? h("strong", { text: p.allergene.map(function (a) { return a.name; }).join(", ") }) : "keine der 14 Hauptallergene",
      p.bundle_selectable ? " (je nach Sorte)" : "", "."]));
    if (p.spuren.length) inhalt.push(h("p", { text: "Kann Spuren enthalten von: " + p.spuren.map(function (a) { return a.name; }).join(", ") + "." }));
    inhalt.push(h("p", { class: "klein", text: "Alle Angaben sind Demo-Werte und erfunden, auch die Höfe." }));
    return h("section", { id: "zutaten-allergene", class: "produkt-daten zutaten-allergene", "aria-labelledby": "zutaten-allergene-titel" }, inhalt);
  }

  function datenBlock(p) {
    var versand = p.fulfillment_type === "shipping";
    var zeilen = [
      [versand ? "Inhalt" : "Größe", p.size_text],
      ["Gewicht", p.net_weight_g ? gewicht(p.net_weight_g) : null],
      [versand ? "Aufbewahrung" : "Genießen", p.storage_text],
      [versand ? "Aufbacken" : "Zubereitung", p.preparation_text],
      ["Grundpreis", grundpreis(p) || null]
    ].filter(function (z) { return z[1]; });
    var dl = h("dl", null, zeilen.map(function (z) { return h("div", null, [h("dt", { text: z[0] }), h("dd", { text: z[1] })]); }));
    dl.appendChild(h("div", null, [h("dt", { text: "Allergene" }), h("dd", null, [
      p.allergene.length ? "enthält " + p.allergene.map(function (a) { return a.name; }).join(", ") + "; " : "",
      "vollständig unter ", h("a", { href: "#zutaten-allergene", text: "Zutaten & Allergene" })])]));
    return h("div", { id: "daten" }, [h("details", { class: "produkt-daten" }, [
      h("summary", { text: "Beschreibung & Daten" }),
      p.long_text ? h("p", { text: p.long_text }) : null,
      dl,
      h("p", { class: "klein", text: "Alle Angaben sind Demo-Werte und erfunden." })
    ])]);
  }

  /* ---------- Ganze Produktseite in <main data-produktseite> ---------- */
  function baue(p, ziel) {
    var mitGrafik = explosionMoeglich(p);
    var badge = p.set.length ? stueck(p) + " Stück · tiefgekühlt" : (p.bundle_selectable ? p.bundle_size + " Stück nach Wahl" : null);
    var figur = mitGrafik ? explosion(p) : h("figure", { class: "zeichnung produktbild" }, [
      badge ? h("span", { class: "badge", text: badge }) : null, bild(p.image)]);
    var info = h("div", { class: "info-standard" }, [
      h("h1", { id: "produkt-titel", text: p.name }),
      p.description ? h("p", { class: "teaser", text: p.description }) : null,
      h("p", { class: "kauf-preis", text: betrag(p.price_cents) }),
      h("p", { class: "hinweis", text: hinweisText(p) }),
      (p.extras.length || p.bundle_selectable) ? h("div", { class: p.bundle_selectable ? null : "extras-wahl", "data-wahl-fuer": p.id }) : null,
      h("a", { class: "button gross in-warenkorb", href: "#bestaetigung", "data-id": p.id, "aria-label": p.name + " in den Warenkorb", text: "In den Warenkorb" }),
      lieferInfo(p),
      h("ul", { class: "info-links" }, [
        h("li", null, [h("a", { href: "#zutaten-allergene", text: "Zutaten & Allergene" })]),
        h("li", null, [h("a", { href: "#daten", text: "Beschreibung & Daten" })]),
        h("li", null, [h("a", { href: "index.html#produkte", text: "Alle Zapis" })])
      ]),
      mitGrafik ? h("p", { class: "tipp", text: "Was steckt drin? Fahr über eine Zutat im Bild oder tipp sie an." }) : null,
      (!p.extras.length && p.fulfillment_type === "shipping") ? h("p", { class: "klein", text: "Ohne Extras: Toppings und Soßen gibt's frisch am Automaten." }) : null
    ]);
    var spalte = h("div", { class: "produkt-info" }, [info]);
    if (p.zutaten.length) zutatenListe(p, mitGrafik).forEach(function (e) { spalte.appendChild(e); });
    if (mitGrafik) zutatFenster(p).forEach(function (e) { spalte.appendChild(e); });

    ziel.textContent = "";
    ziel.appendChild(h("div", { class: "produkt-raster" }, [figur, spalte]));
    ziel.appendChild(zutatenAllergene(p));
    ziel.appendChild(datenBlock(p));

    document.title = p.name + " (Demo-Shop)";
    var beschr = document.querySelector('meta[name="description"]');
    if (beschr) beschr.setAttribute("content", p.name + ": " + (p.description || "") + " (Demo-Shop, alles erfunden).");
    var krume = document.querySelector(".krumen [aria-current]");
    if (krume) { krume.textContent = p.name; krume.setAttribute("href", seitenLink(p.id)); }
    var best = document.querySelector("#bestaetigung p");
    if (best) best.textContent = "Demo: Dein " + p.name + " ist vorgemerkt. Es gibt keine echte Bestellung und keine Zahlung.";
    if (mitGrafik && window.ZapiZutatenFenster) window.ZapiZutatenFenster();
  }

  /* ---------- Karte für die Startseite (nur für Produkte ohne feste Karte im HTML) ---------- */
  function karte(p) {
    var link = seitenLink(p.id), knopf;
    if (p.bundle_selectable) knopf = h("a", { class: "button", href: link, "aria-label": p.name + " zusammenstellen", text: "Zusammenstellen" });
    else knopf = h("a", { class: "button in-warenkorb", href: "#bestaetigung", "data-id": p.id, "aria-label": p.name + " in den Warenkorb", text: "In den Warenkorb" });
    return h("li", { class: "karte", "data-produkt": p.id }, [
      h("div", { class: "bild" }, [h("a", { class: "bild-link", href: link, tabindex: "-1", "aria-hidden": "true" }, [bild(p.image, { loading: "lazy" })])]),
      h("h3", null, [h("a", { href: link, text: p.name })]),
      p.description ? h("p", { text: p.description }) : null,
      h("p", { class: "preis", text: betrag(p.price_cents) }),
      h("p", { class: "hinweis", text: p.fulfillment_type === "shipping" ? "inkl. MwSt., zzgl. Versand" : "Abholung am Automaten, inkl. MwSt." }),
      h("a", { class: "info", href: link + "#zutaten-allergene", text: "Zutaten & Allergene" }),
      knopf
    ]);
  }

  window.ZapiProduktseite = { baue: baue, karte: karte, link: seitenLink, hinweisText: hinweisText };
})();
