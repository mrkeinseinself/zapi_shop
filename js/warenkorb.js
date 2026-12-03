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
  var istGast = false; // anonym angemeldet: nur Abholung (setzt onAuthStateChange unten)
  var letzteGruppen = null;

  var weiter = document.querySelector(".wk-weiter");

  /* Eine Artikelzeile: kleines Foto, Name, Details mit Entfernen, Menge, Zeilensumme (keine Karte, nur Trennlinie) */
  function zeile(pos) {
    var p = D.produkt(pos.id), name = text(p.name), b = D.beschreibung(pos), k = text(D.schluessel(pos));
    return '<li class="wk-zeile" data-key="' + k + '">' +
      '<img src="bilder/zapi-' + text(p.id) + '.webp" alt="" width="64" height="64" loading="lazy">' +
      '<p class="a-name"><a href="produkte/' + text(p.id) + '.html">' + name + '</a></p>' +
      '<p class="a-mehr">' + (b ? '<span class="wk-details">' + text(b) + '</span> · ' : '') + euro(D.stueckpreis(pos)) + ' je Stück ' +
        '<button type="button" class="entfernen" data-aktion="entfernen" aria-label="' + name + ' entfernen">Entfernen</button></p>' +
      '<div class="a-menge" role="group" aria-label="Menge ' + name + '">' +
        '<button type="button" class="wk-knopf" data-aktion="minus" aria-label="Menge von ' + name + ' verringern"' + (pos.menge <= 1 ? " disabled" : "") + '>−</button>' +
        '<span class="wk-zahl-zeile">' + pos.menge + '</span>' +
        '<button type="button" class="wk-knopf" data-aktion="plus" aria-label="Menge von ' + name + ' erhöhen"' + (pos.menge >= MAX_MENGE ? " disabled" : "") + '>+</button>' +
      '</div>' +
      '<p class="a-summe">' + euro(D.stueckpreis(pos) * pos.menge) + '</p>' +
      '</li>';
  }

  function zeigeWarenkorb() {
    if (!inhalt) return;
    var liste = lies();
    inhalt.setAttribute("aria-busy", "false");
    if (weiter) weiter.hidden = !liste.length;
    if (!liste.length) {
      inhalt.innerHTML = '<div class="wk-leer"><p>Dein Warenkorb ist leer. Hunger?</p>' +
        '<a class="button gross" href="index.html#produkte">Zu den Zapis</a></div>';
      zeigeKasse({ pickup: [], shipping: [] });
      return;
    }
    inhalt.innerHTML = "";
    var g = D.teileAuf(liste);
    // Artikel in den Abschnitt ihrer Erfüllungsart; sichtbare Abschnitte fortlaufend nummerieren
    var nr = 0;
    ["pickup", "shipping"].forEach(function (art) {
      var teil = kasse && kasse.querySelector('.schritt[data-art="' + art + '"]');
      if (!teil) return;
      teil.hidden = !g[art].length;
      teil.querySelector(".artikel").innerHTML = g[art].map(zeile).join("");
      if (g[art].length) teil.querySelector(".nr").textContent = String(++nr);
    });
    zeigeKasse(g);
  }

  /* Übersicht: Summen je Erfüllungsart und Gesamt. Gast: nur was wirklich abgeschickt wird. */
  function zeigeUebersicht(g, gastSperre) {
    var ziel = kasse.querySelector(".wk-rechnung"), hinweis = kasse.querySelector(".wk-rechnung-hinweis");
    if (!ziel) return;
    var zeilen = "", gesamt = 0, mitVersand = false;
    var abholung = g.pickup.length ? D.summen("pickup", g.pickup) : null;
    var lieferung = g.shipping.length ? D.summen("shipping", g.shipping) : null;
    var lieferungZaehlt = lieferung && !(gastSperre && abholung); // Gast mit Abholung: Lieferung bleibt liegen
    if (abholung) { zeilen += '<div><dt>Abholung</dt><dd>' + euro(abholung.gesamt) + '</dd></div>'; gesamt += abholung.gesamt; }
    if (lieferungZaehlt) {
      zeilen += '<div><dt>Lieferung</dt><dd>' + euro(lieferung.waren) + '</dd></div>' +
        '<div><dt>Versand</dt><dd>' + euro(lieferung.versand) + '</dd></div>';
      gesamt += lieferung.gesamt;
      mitVersand = true;
    }
    ziel.innerHTML = zeilen + '<div class="gesamt"><dt>Gesamt</dt><dd>' + euro(gesamt) + '</dd></div>';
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
      var name = anzeigeName(pos), t = "";
      if (aktion === "plus" && pos.menge < MAX_MENGE) { pos.menge++; t = name + ": " + pos.menge + " Stück."; }
      if (aktion === "minus" && pos.menge > 1) { pos.menge--; t = name + ": " + pos.menge + " Stück."; }
      if (aktion === "entfernen") { liste = liste.filter(function (x) { return x !== pos; }); t = name + " entfernt."; }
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
    var absenden = kasse.querySelector('button[type="submit"]');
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
      D.bestellungenAufgeben(auswahl, angaben()).then(function (erg) {
        absenden.disabled = false;
        absenden.textContent = knopfText;
        // Angekommene Bestellungen aus dem Warenkorb nehmen (bei Teilerfolg bleibt der Rest liegen)
        var erledigt = erg.erledigt || [];
        if (erledigt.length) {
          schreib(lies().filter(function (pos) { var p = D.produkt(pos.id); return !p || erledigt.indexOf(p.art) === -1; }));
          zeigeZaehler();
          zeigeWarenkorb();
        }
        if (!erg.ok) {
          fehlerBox.innerHTML = '<h3>' + (erg.login ? (erg.gastMoeglich ? "Wie möchtest du bestellen?" : "Bitte anmelden") : "Da fehlt noch was") + '</h3><ul>' +
            erg.fehler.map(function (f) { return "<li>" + text(f) + "</li>"; }).join("") + "</ul>" +
            (erg.login ? '<p class="knopf-reihe"><a class="button" href="konto.html?zurueck=warenkorb">Anmelden oder registrieren</a>' +
              (erg.gastMoeglich ? ' <button type="button" class="button gast-knopf">Als Gast am Automaten abholen</button>' : "") + '</p>' : "") +
            (erg.bestellungen.length ? erg.bestellungen.map(bestaetigungHtml).join("") : "");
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
        if (!rest) schreib([]);
        kasse.reset();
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
          var box = kasse.querySelector(".wk-fehler");
          box.innerHTML = "<h3>Als Gast geht es gerade nicht</h3><ul><li>" + text(/rate|limit/i.test(r.error.message || "") ?
            "Zu viele Gast-Bestellungen von deinem Anschluss. Bitte später noch einmal oder mit Kundenkonto." :
            "Bitte versuch es gleich noch einmal oder melde dich an.") + "</li></ul>";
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
          if (!sitzung) return; // Anmelden oder als Gast: erscheint beim Absenden im Hinweiskasten
          if (sitzung.user.is_anonymous) {
            kontoHinweis.textContent = "Du bestellst als Gast: nur Abholung am Automaten. Deine Bestellung siehst du in diesem Browser unter „Mein Konto“, solange du dich nicht abmeldest.";
            return;
          }
          window.ZapiDb.from("profiles").select("first_name, last_name, street, postal_code, city").eq("id", sitzung.user.id).maybeSingle().then(function (r) {
            var p = r.data || {};
            kontoHinweis.textContent = "Du bestellst als " + ([p.first_name, p.last_name].filter(Boolean).join(" ") || sitzung.user.email) + ". Deine Bestellung siehst du danach unter „Mein Konto“.";
            if (kasse.dataset.vorbefuellt) return;
            var f = kasse.elements;
            [["vorname", p.first_name], ["nachname", p.last_name], ["strasse", p.street], ["plz", p.postal_code], ["ort", p.city]].forEach(function (x) {
              if (x[1] && !f[x[0]].value) f[x[0]].value = x[1];
            });
            kasse.dataset.vorbefuellt = "1";
          });
        }, 0);
      });
    }
  }

  /* ---------- Aktuell halten: Laden, Zurück-Taste (bfcache), anderer Tab ---------- */
  function aktualisiere() { zeigeZaehler(); zeigeWarenkorb(); }
  aktualisiere();
  window.addEventListener("pageshow", aktualisiere);
  document.addEventListener("zapi:katalog", aktualisiere); // Preise aus der Datenbank sind da
  window.addEventListener("storage", function (e) { if (e.key === SCHLUESSEL || e.key === null) aktualisiere(); });
})();
