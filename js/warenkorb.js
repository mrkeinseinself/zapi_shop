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
  function text(s) { var d = document.createElement("span"); d.textContent = s; return d.innerHTML; } // Texte sicher einsetzen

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
    var html = '<details class="extras-details"><summary>Extras wählen <span class="klein">Toppings, Soßen, Ketchup</span></summary><div class="extras-felder">';
    GRUPPEN_OPTION.forEach(function (g) {
      var liste = opts.filter(function (o) { return o.gruppe === g.gruppe; });
      if (!liste.length) return;
      html += '<fieldset><legend>' + g.titel + ' je +' + euro(liste[0].cent) + '</legend>' + liste.map(function (o) {
        return '<label class="wahl-zeile"><input type="checkbox" name="option" value="' + text(o.id) + '"> ' + text(o.name) + '</label>';
      }).join("") + '</fieldset>';
    });
    if (opts.some(function (o) { return o.id === "ohne-ketchup"; })) {
      html += '<fieldset><legend>Ketchup</legend><label class="wahl-zeile"><input type="checkbox" name="option" value="ketchup" checked> Mit Ketchup (inklusive)</label></fieldset>';
    }
    html += '</div></details><p class="wahl-preis" aria-live="polite"></p>';
    wahl.innerHTML = html;
  }
  function baueSorten(wahl) {
    var p = D.produkt(wahl.dataset.wahlFuer), sorten = D.setBestandteile();
    if (!p || !p.setWaehlbar || sorten.length !== 2) return;
    var halb = Math.floor(p.setGroesse / 2);
    wahl.classList.add("sorten-wahl");
    wahl.innerHTML = '<fieldset><legend>Deine ' + p.setGroesse + ' Zapis</legend>' + sorten.map(function (s, i) {
      var name = s.name.replace("Zapi! ", "");
      return '<div class="sorte"><span class="sorte-zahl" data-teil="' + s.id + '">' + (i === 0 ? halb : p.setGroesse - halb) + '</span> ' +
        '<span class="sorte-name">' + text(name) + '</span> ' +
        '<button type="button" class="wk-knopf" data-mehr="' + s.id + '" aria-label="Ein ' + text(name) + ' mehr">+</button></div>';
    }).join("") + '<p class="klein">Mit + tauschst du eine Sorte gegen die andere. Zusammen immer ' + p.setGroesse + '.</p>' +
      '<p class="unsichtbar sorten-ansage" aria-live="polite"></p></fieldset>';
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

  var GRUPPEN = {
    pickup: { titel: "Abholung am Automaten", hinweis: "inkl. MwSt. · keine Versandkosten" },
    shipping: { titel: "Lieferung nach Hause", hinweis: "inkl. MwSt., zzgl. Versand · Versand Montag bis Donnerstag" }
  };

  function zeile(pos) {
    var p = D.produkt(pos.id), name = text(p.name), b = D.beschreibung(pos), k = text(D.schluessel(pos));
    return '<li class="wk-zeile" data-key="' + k + '">' +
      '<div class="wk-name"><a href="produkte/' + p.id + '.html">' + name + '</a>' +
        (b ? '<span class="wk-details">' + text(b) + '</span>' : '') +
        '<span class="klein">' + euro(D.stueckpreis(pos)) + ' je Stück</span></div>' +
      '<div class="wk-menge" role="group" aria-label="Menge ' + name + '">' +
        '<button type="button" class="wk-knopf" data-aktion="minus" aria-label="Menge von ' + name + ' verringern"' + (pos.menge <= 1 ? " disabled" : "") + '>−</button>' +
        '<span class="wk-zahl-zeile">' + pos.menge + '</span>' +
        '<button type="button" class="wk-knopf" data-aktion="plus" aria-label="Menge von ' + name + ' erhöhen"' + (pos.menge >= MAX_MENGE ? " disabled" : "") + '>+</button>' +
      '</div>' +
      '<p class="wk-zeilensumme">' + euro(D.stueckpreis(pos) * pos.menge) + '</p>' +
      '<button type="button" class="wk-entfernen" data-aktion="entfernen" aria-label="' + name + ' entfernen">Entfernen</button>' +
      '</li>';
  }

  function zeigeWarenkorb() {
    if (!inhalt) return;
    var liste = lies();
    inhalt.setAttribute("aria-busy", "false");
    if (!liste.length) {
      inhalt.innerHTML = '<div class="wk-leer"><p>Dein Warenkorb ist leer. Hunger?</p>' +
        '<a class="button gross" href="index.html#produkte">Zu den Zapis</a></div>';
      zeigeKasse({ pickup: [], shipping: [] });
      return;
    }
    var g = D.teileAuf(liste), arten = ["pickup", "shipping"].filter(function (a) { return g[a].length; });
    var gesamt = 0, html = "";
    arten.forEach(function (art, i) {
      var s = D.summen(art, g[art]);
      gesamt += s.gesamt;
      html += '<section class="wk-gruppe" aria-labelledby="wk-titel-' + art + '">' +
        '<h2 id="wk-titel-' + art + '">' + GRUPPEN[art].titel + '</h2>' +
        '<p class="hinweis">' + (arten.length > 1 ? "Bestellung " + (i + 1) + " von 2 · " : "") + GRUPPEN[art].hinweis + '</p>' +
        '<ul class="wk-liste">' + g[art].map(zeile).join("") + '</ul>' +
        '<dl class="wk-rechnung">' +
          '<div><dt>Warenwert</dt><dd>' + euro(s.waren) + '</dd></div>' +
          (art === "shipping" ? '<div><dt>Versand (je Lieferung)</dt><dd>' + euro(s.versand) + '</dd></div>' : '') +
          '<div class="wk-teilsumme"><dt>Summe ' + GRUPPEN[art].titel + '</dt><dd>' + euro(s.gesamt) + '</dd></div>' +
        '</dl>' +
      '</section>';
    });
    html += '<div class="wk-summe">' +
      '<p><span>Gesamt</span> <strong>' + euro(gesamt) + '</strong></p>' +
      '<p class="hinweis">' + (g.shipping.length ? "inkl. MwSt. und Versand" : "inkl. MwSt.") + '</p>' +
      (arten.length > 1 ? '<p class="klein">Abholung und Lieferung gehen als zwei getrennte Bestellungen raus.</p>' : '') +
      '<p><a href="index.html#produkte">Weiter einkaufen</a></p>' +
      '</div>';
    inhalt.innerHTML = html;
    zeigeKasse(g);
  }

  if (inhalt) {
    inhalt.addEventListener("click", function (e) {
      var k = e.target.closest("[data-aktion]");
      if (!k) return;
      var aktion = k.dataset.aktion, z = k.closest(".wk-zeile"), key = z && z.dataset.key;
      var liste = lies();
      var pos = liste.find(function (x) { return D.schluessel(x) === key; });
      if (!pos) return;
      var name = anzeigeName(pos), t = "";
      if (aktion === "plus" && pos.menge < MAX_MENGE) { pos.menge++; t = name + ": " + pos.menge + " Stück."; }
      if (aktion === "minus" && pos.menge > 1) { pos.menge--; t = name + ": " + pos.menge + " Stück."; }
      if (aktion === "entfernen") { liste = liste.filter(function (x) { return x !== pos; }); t = name + " entfernt."; }
      schreib(liste);
      zeigeZaehler();
      zeigeWarenkorb();
      melde(t + " Warenkorb: " + anzahl(liste) + " Artikel.");
      // Fokus an sinnvoller Stelle halten, damit Tastaturnutzer nicht am Seitenanfang landen
      var gleicherKnopf = inhalt.querySelector('.wk-zeile[data-key="' + CSS.escape(key) + '"] [data-aktion="' + aktion + '"]:not([disabled])');
      (gleicherKnopf || inhalt.querySelector("[data-aktion], .wk-leer a")).focus();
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
    ziel.innerHTML = automaten.map(function (a, i) {
      return '<label class="wahl-zeile"><input type="radio" name="automat" value="' + text(a.id) + '"' + (i === 0 ? " checked" : "") + (a.status !== "online" ? " disabled" : "") + '> ' +
        '<span><strong>' + text(a.ort) + '</strong>, ' + text(a.platz) + (a.status !== "online" ? " (gerade außer Betrieb)" : "") + '</span></label>';
    }).join("");
    var tage = kasse.querySelector("#versandtag");
    tage.innerHTML = D.versandtage().map(function (t) {
      return '<option value="' + t + '">' + tagFormat.format(new Date(t + "T12:00:00")) + '</option>';
    }).join("");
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
    fuelleKasse();
    var leer = !g.pickup.length && !g.shipping.length;
    kasse.hidden = leer;
    [["pickup", ".kasse-abholung"], ["shipping", ".kasse-versand"]].forEach(function (x) {
      var fs = kasse.querySelector(x[1]), aktiv = g[x[0]].length > 0;
      fs.hidden = !aktiv;
      fs.disabled = !aktiv;
    });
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

  function bestaetigungHtml(b) {
    var zeilen = '<ul class="best-liste">' + b.items.map(function (i) {
      return '<li>' + i.quantity + ' × ' + text(i.product_name) + (i.beschreibung ? ' <span class="klein">(' + text(i.beschreibung) + ')</span>' : '') + '</li>';
    }).join("") + '</ul>';
    if (b.fulfillment_type === "pickup") {
      var p = b.pickup, zeit = new Date(p.pickup_at);
      return '<section class="best-bestellung"><h3>Nr. ' + b.id + ' · Abholung am Automaten</h3>' + zeilen +
        '<p><strong>Wo:</strong> ' + text(p.location_name) + '<br><strong>Wann:</strong> ' + zeitFormat.format(zeit) + ' Uhr' +
        '<br><strong>Demo-PIN:</strong> <span class="pin">' + p.pickup_code + '</span></p>' +
        '<p class="klein">Abholen bis ' + uhrFormat.format(new Date(p.frist_bis)) + ' Uhr (' + D.ABHOLFRIST_MIN + ' Minuten nach deiner Zeit).</p>' +
        '<p><strong>Summe ' + euro(b.total_cents) + '</strong> <span class="klein">inkl. MwSt.</span></p></section>';
    }
    var s = b.shipment;
    return '<section class="best-bestellung"><h3>Nr. ' + b.id + ' · Lieferung nach Hause</h3>' + zeilen +
      '<p><strong>An:</strong> ' + text(s.recipient_first_name + " " + s.recipient_last_name) + ', ' + text(s.street) + ', ' + text(s.postal_code + " " + s.city) +
      '<br><strong>Versand am:</strong> ' + tagFormat.format(new Date(s.ship_on + "T12:00:00")) + '</p>' +
      '<p>Warenwert ' + euro(b.items_cents) + ' + Versand ' + euro(b.shipping_cents) + ' = <strong>' + euro(b.total_cents) + '</strong> <span class="klein">inkl. MwSt.</span></p></section>';
  }

  if (kasse) {
    kasse.addEventListener("change", function (e) { if (e.target.name === "automat") aktualisiereZeit(); });
    kasse.addEventListener("submit", function (e) {
      e.preventDefault();
      var fehlerBox = kasse.querySelector(".wk-fehler");
      D.bestellungenAufgeben(lies(), angaben()).then(function (erg) {
        if (!erg.ok) {
          fehlerBox.innerHTML = '<h3>Da fehlt noch was</h3><ul>' + erg.fehler.map(function (f) { return "<li>" + text(f) + "</li>"; }).join("") + "</ul>";
          fehlerBox.hidden = false;
          fehlerBox.focus();
          return;
        }
        fehlerBox.hidden = true;
        fehlerBox.innerHTML = "";
        var ziel = document.querySelector("#bestaetigung .best-inhalt");
        if (ziel) {
          ziel.innerHTML = (erg.bestellungen.length > 1 ? "<p>Zwei Bestellungen: eine zum Abholen, eine zum Liefern.</p>" : "") +
            erg.bestellungen.map(bestaetigungHtml).join("");
        }
        schreib([]);
        kasse.reset();
        delete kasse.dataset.gefuellt;
        zeigeZaehler();
        zeigeWarenkorb();
        location.hash = "bestaetigung"; // Bestätigung anzeigen (:target)
        var dialog = document.getElementById("bestaetigung");
        if (dialog) dialog.focus();
        melde("Demo-Bestellung abgeschickt. Dein Warenkorb ist leer.");
      });
    });
  }

  /* ---------- Aktuell halten: Laden, Zurück-Taste (bfcache), anderer Tab ---------- */
  function aktualisiere() { zeigeZaehler(); zeigeWarenkorb(); }
  aktualisiere();
  window.addEventListener("pageshow", aktualisiere);
  document.addEventListener("zapi:katalog", aktualisiere); // Preise aus der Datenbank sind da
  window.addEventListener("storage", function (e) { if (e.key === SCHLUESSEL || e.key === null) aktualisiere(); });
})();
