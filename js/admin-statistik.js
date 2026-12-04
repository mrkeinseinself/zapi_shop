/* Zapi! – Verwaltung, Tab „Statistik“ (seit 04.12.2026, Tag 50).
   Zeigt Kennzahlen, Trichter und Zahlen je Produkt. Gerechnet wird in der Datenbank (Funktion stats_dashboard,
   nur für Admins, siehe Migration 20261204090000_statistik.sql). Diese Seite stellt nur dar, alles per textContent.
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
  var bereit = false, laeuft = false;
  function lade() {
    if (!bereit || laeuft || !window.ZapiDb) return;
    laeuft = true;
    $("statistik-status").textContent = "Lade Statistik …";
    window.ZapiDb.rpc("stats_dashboard", { p_tage: parseInt($("statistik-zeitraum").value, 10) }).then(function (r) {
      laeuft = false;
      if (r.error) {
        $("statistik-status").textContent = r.error.code === "42501" ? "Keine Berechtigung: Die Statistik sieht nur ein Admin." : "Die Statistik lädt gerade nicht. Bitte gleich noch einmal.";
        return;
      }
      zeige(r.data);
      $("statistik-status").textContent = "Stand " + zeit.format(new Date(r.data.stand)) + ".";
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
      kachel("Bestellungen", zahl.format(k.bestellungen), "Demo-Umsatz " + geld.format(k.umsatz_cents / 100))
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

  document.addEventListener("zapi:admin", function () {
    bereit = true;
    if (location.hash === "#statistik") waehle($("tab-statistik"), false);
    else if ($("tab-statistik").getAttribute("aria-selected") === "true") lade();
  });
  var neu = $("statistik-neu"), zeitraum = $("statistik-zeitraum");
  if (neu) neu.addEventListener("click", lade);
  if (zeitraum) zeitraum.addEventListener("change", lade);
})();
