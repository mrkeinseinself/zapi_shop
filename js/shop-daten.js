/* Zapi! – Datenschicht des Webshops (Demo, keine echte Bestellung).
   Bildet das Webshop-Datenmodell der Tageslösung vom 01.12.2026 im Browser nach:
   products, options, product_allowed_options, bundle_components, shipping_rates
   sowie orders mit order_items, order_item_options, order_item_parts und genau einem
   Zusatz je Erfüllungsart (order_pickups bei Abholung, order_shipments bei Versand).

   Seit 02.12.2026: Der Katalog kommt aus Supabase (js/datenbank.js ruft katalogUebernehmen auf);
   die Werte in dieser Datei sind nur der Rückfall, bis die Datenbank geantwortet hat.
   Bestellung: noch Demo im Browser (place_order folgt mit dem Login). Getauscht werden nur die
   Stellen mit „ANBINDUNG“; die Seiten rufen weiter dieselben Funktionen auf.

   Schnittstellen nach außen sind Platzhalter: Login-Dienst, Automaten, Warenwirtschaft,
   Versanddienst, Zahlung (gibt es im Demo-Shop nicht), Statistik (erst mit Einwilligung, ab 03.12.2026).
   Gerechnet wird in Cent (ganze Zahlen). Festwerte (Namen, Preise, Summen) setzt immer die
   Datenschicht aus dem Katalog, nie die Seite und nie der Warenkorb. */
(function () {
  "use strict";

  /* ---------- Katalog (Rückfall; ANBINDUNG: katalogUebernehmen() setzt die Werte aus products, options, machines) ---------- */
  var PRODUKTE = [
    { id: "champignon", name: "Zapi! Champignon", art: "pickup", cent: 590, gramm: 220, setGroesse: null, setWaehlbar: false },
    { id: "salami", name: "Zapi! Salami", art: "pickup", cent: 640, gramm: 230, setGroesse: null, setWaehlbar: false },
    { id: "box", name: "Zapi! Box", art: "shipping", cent: 1790, gramm: 900, setGroesse: 4, setWaehlbar: false },
    { id: "party", name: "Zapi! Party", art: "shipping", cent: 3990, gramm: 2250, setGroesse: 10, setWaehlbar: true }
  ];
  var OPTIONEN = [
    { id: "roestzwiebeln", gruppe: "topping", name: "Röstzwiebeln", cent: 80 },
    { id: "jalapenos", gruppe: "topping", name: "Jalapeños", cent: 80 },
    { id: "extra-kaese", gruppe: "topping", name: "Extra-Käse", cent: 80 },
    { id: "knoblauch", gruppe: "sauce", name: "Knoblauch-Soße", cent: 50 },
    { id: "chili", gruppe: "sauce", name: "Chili-Soße", cent: 50 },
    { id: "bbq", gruppe: "sauce", name: "BBQ-Soße", cent: 50 },
    { id: "ohne-ketchup", gruppe: "ketchup", name: "ohne Ketchup", cent: 0 }
  ];
  // product_allowed_options: alle Optionen nur für Champignon und Salami (Box/Party ohne Extras)
  var ERLAUBT = {
    champignon: OPTIONEN.map(function (o) { return o.id; }),
    salami: OPTIONEN.map(function (o) { return o.id; })
  };
  // bundle_components: fester Inhalt der Box
  var SET_INHALT = { box: [{ id: "champignon", menge: 2 }, { id: "salami", menge: 2 }] };
  // shipping_rates: Satz mit Gültigkeitsdatum, kein versandkostenfreier Mindestwert
  var VERSANDSAETZE = [{ gueltigAb: "2026-01-01", cent: 760 }];

  var MAX_MENGE = 10;                 // order_items.quantity 1 bis 10
  var VERSANDTAGE = [1, 2, 3, 4];     // order_shipments.ship_on nur Montag bis Donnerstag
  var ABHOLFRIST_MIN = 10;            // settings.pickup_grace_minutes: „nicht abgeholt“ 10 Minuten nach der Abholzeit

  /* ---------- Schnittstellen nach außen (Platzhalter) ---------- */
  var schnittstellen = {
    // Login-Dienst (Supabase Auth, ab 02.12.2026): profiles.id = Konto-ID. Heute: niemand angemeldet.
    login: {
      platzhalter: true,
      aktuellesKonto: function () { return null; }
    },
    // Automaten (Simulation später): Standort, Status, freie Ofenplätze. Heute: zwei erfundene Automaten, immer online.
    automaten: {
      platzhalter: true,
      liste: function () { return AUTOMATEN.slice(); },
      // Freie Ofenplätze im Backfenster der Abholzeit; heute ohne andere Buchungen = alle Plätze
      freieOfenplaetze: function (automatId /*, zeit */) {
        var a = schnittstellen.automaten.liste().find(function (x) { return x.id === automatId; });
        return a ? a.ofenplaetze : 0;
      }
    },
    // Warenwirtschaft (später): Verfügbarkeit und Versandauftrag. Heute: alles verfügbar.
    warenwirtschaft: {
      platzhalter: true,
      verfuegbar: function (/* produktId, stueck */) { return true; }
    },
    // Versanddienst (später): Sendungsnummer, Zustellung. Heute: nichts.
    versanddienst: { platzhalter: true },
    // Zahlung: gibt es im Demo-Shop nicht (Kaufen zeigt nur eine Bestätigung).
    zahlung: null,
    // Statistik (ab 03.12.2026, nur mit Einwilligung, eigene Tabelle events). Heute: schreibt nichts.
    statistik: {
      platzhalter: true,
      ereignis: function () { /* bewusst leer: kein Tracking ohne Einwilligung */ }
    }
  };

  /* ---------- Lesen ---------- */
  // Rückfall-Automaten (ANBINDUNG: aus machines)
  var AUTOMATEN = [
    { id: "beispielstadt-hbf-1", ort: "Hauptbahnhof Beispielstadt", platz: "Gleis 3", art: "station", status: "online", ofenplaetze: 6, backMinuten: 5 },
    { id: "musterhoehe-1", ort: "Raststätte Musterhöhe", platz: "Eingang Nord", art: "rest_area", status: "online", ofenplaetze: 6, backMinuten: 5 }
  ];

  // Nur aktive Produkte und Optionen sind bestellbar (inaktiv = in der Datenbank active = false oder nicht geliefert)
  function produkt(id) { return PRODUKTE.find(function (p) { return p.id === id && p.aktiv !== false; }) || null; }
  function option(id) { return OPTIONEN.find(function (o) { return o.id === id && o.aktiv !== false; }) || null; }

  /* Werte aus der Datenbank übernehmen (ANBINDUNG). Struktur (Sets, erlaubte Extras) bleibt aus dieser Datei;
     Name, Preis, Gewicht, Art und Aktiv-Status kommen aus products, Name und Preis der Extras aus options,
     Automaten aus machines. Was die Datenbank nicht liefert, ist nicht bestellbar. */
  function katalogUebernehmen(k) {
    // Seit 10.12.2026 (Produktpflege): neue Produkte, erlaubte Extras und Set-Inhalt kommen aus produkt_katalog()
    (k.katalog || []).forEach(function (d) {
      if (!d.active) return;
      var p = PRODUKTE.find(function (x) { return x.id === d.id; });
      var setGroesse = d.bundle_selectable ? d.bundle_size
        : ((d.set || []).reduce(function (s, x) { return s + x.menge; }, 0) || null);
      if (!p) {
        PRODUKTE.push({ id: d.id, name: d.name, art: d.fulfillment_type, cent: d.price_cents, gramm: d.net_weight_g,
                        setGroesse: setGroesse, setWaehlbar: !!d.bundle_selectable });
      } else if (setGroesse) p.setGroesse = setGroesse;
      ERLAUBT[d.id] = (d.extras || []).map(function (o) { return o.id; });
      if ((d.set || []).length) SET_INHALT[d.id] = d.set.map(function (x) { return { id: x.id, menge: x.menge }; });
      else delete SET_INHALT[d.id];
    });
    PRODUKTE.forEach(function (p) {
      var d = (k.products || []).find(function (x) { return x.id === p.id; });
      if (!d) { p.aktiv = false; return; }
      p.aktiv = d.active !== false; p.name = d.name; p.cent = d.price_cents; p.art = d.fulfillment_type;
      if (d.net_weight_g) p.gramm = d.net_weight_g;
    });
    OPTIONEN.forEach(function (o) {
      var d = (k.options || []).find(function (x) { return x.id === o.id; });
      if (!d) { o.aktiv = false; return; }
      o.aktiv = d.active !== false; o.name = d.name; o.cent = d.price_cents;
    });
    if (k.machines && k.machines.length) {
      AUTOMATEN = k.machines.map(function (m) {
        return { id: m.id, ort: m.location_name, platz: m.spot, status: m.status, ofenplaetze: m.oven_slots, backMinuten: m.bake_minutes };
      });
    }
  }
  function optionenFuer(produktId) {
    var ids = ERLAUBT[produktId] || [];
    return OPTIONEN.filter(function (o) { return ids.indexOf(o.id) !== -1 && o.aktiv !== false; });
  }
  function setBestandteile() { return PRODUKTE.filter(function (p) { return !p.setGroesse && p.aktiv !== false; }); } // keine Sets im Set
  function versandCent(datum) {
    var tag = isoDatum(datum || new Date());
    var satz = VERSANDSAETZE.filter(function (s) { return s.gueltigAb <= tag; })
      .sort(function (a, b) { return a.gueltigAb < b.gueltigAb ? 1 : -1; })[0];
    return satz ? satz.cent : 0;
  }
  // Website-Wörter ↔ Datenbank-Werte
  function artDerWebsite(art) { return art === "shipping" ? "versand" : "abholung"; }

  /* ---------- Hilfen ---------- */
  function zwei(n) { return (n < 10 ? "0" : "") + n; }
  function isoDatum(d) { return d.getFullYear() + "-" + zwei(d.getMonth() + 1) + "-" + zwei(d.getDate()); }
  function zufallsPin() {
    var z = new Uint32Array(1);
    (window.crypto || window.msCrypto).getRandomValues(z);
    return String(z[0] % 1000000).padStart(6, "0"); // Demo-PIN, im echten Betrieb nur als Hash gespeichert
  }

  /* ---------- Warenkorb-Position: bereinigen, Schlüssel, Preis ---------- */
  // Position im Warenkorb: { id, menge, optionen: [optionId], teile: { produktId: stück } }
  function bereinige(pos) {
    var p = pos && produkt(pos.id);
    if (!p || !Number.isInteger(pos.menge) || pos.menge < 1) return null;
    var erlaubt = ERLAUBT[p.id] || [];
    var optionen = (Array.isArray(pos.optionen) ? pos.optionen : [])
      .filter(function (o, i, alle) { return erlaubt.indexOf(o) !== -1 && alle.indexOf(o) === i; })
      .sort();
    var teile = {};
    if (p.setWaehlbar) {
      var roh = pos.teile && typeof pos.teile === "object" ? pos.teile : {};
      setBestandteile().forEach(function (b) {
        var n = parseInt(roh[b.id], 10);
        if (Number.isInteger(n) && n > 0) teile[b.id] = n;
      });
    }
    return { id: p.id, menge: Math.min(pos.menge, MAX_MENGE), optionen: optionen, teile: teile };
  }
  function schluessel(pos) { // gleiche Sorte mit anderen Extras = eigene Position (kein unique(order_id, product_id))
    return pos.id + "|" + pos.optionen.join(",") + "|" + Object.keys(pos.teile).sort().map(function (k) { return k + ":" + pos.teile[k]; }).join(",");
  }
  function stueckpreis(pos) { // Produktpreis + Optionen je Stück
    var p = produkt(pos.id);
    return (p ? p.cent : 0) + pos.optionen.reduce(function (s, id) { var o = option(id); return s + (o ? o.cent : 0); }, 0);
  }
  function beschreibung(pos) { // kurze Zeile für Warenkorb und Bestätigung
    var teile = [];
    if (SET_INHALT[pos.id]) teile.push(SET_INHALT[pos.id].map(function (t) { return t.menge + " × " + produkt(t.id).name.replace("Zapi! ", ""); }).join(", "));
    var t = Object.keys(pos.teile);
    if (t.length) teile.push(t.map(function (k) { return pos.teile[k] + " × " + produkt(k).name.replace("Zapi! ", ""); }).join(", "));
    var opt = pos.optionen.map(function (id) { return option(id).name; });
    if (opt.length) teile.push(opt.join(", "));
    return teile.join(" · ");
  }

  // Prüfregeln einer Position wie in der Datenbank (Trigger order_items_fill, order_item_options_fill, order_item_parts_check)
  function pruefePosition(pos) {
    var p = produkt(pos.id), f = [];
    if (!p) return ["Produkt " + pos.id + " ist nicht bestellbar."];
    if (pos.menge < 1 || pos.menge > MAX_MENGE) f.push(p.name + ": Menge 1 bis " + MAX_MENGE + ".");
    if (p.setWaehlbar) {
      var summe = Object.keys(pos.teile).reduce(function (s, k) { return s + pos.teile[k]; }, 0);
      if (summe !== p.setGroesse) f.push(p.name + ": genau " + p.setGroesse + " Stück auswählen (gerade " + summe + ").");
    }
    return f;
  }

  /* ---------- Aufteilen: gemischter Warenkorb → je Erfüllungsart eine Bestellung ---------- */
  function teileAuf(positionen) {
    var gruppen = { pickup: [], shipping: [] };
    positionen.forEach(function (pos) { var p = produkt(pos.id); if (p) gruppen[p.art].push(pos); });
    return gruppen;
  }
  function summen(art, positionen, datum) {
    var waren = positionen.reduce(function (s, pos) { return s + stueckpreis(pos) * pos.menge; }, 0);
    var versand = art === "shipping" && positionen.length ? versandCent(datum) : 0;
    return { waren: waren, versand: versand, gesamt: waren + versand };
  }

  /* ---------- Angaben zur Erfüllung prüfen ---------- */
  function versandtage(ab, anzahl) { // nächste Versandtage Mo–Do, frühestens morgen
    var d = new Date(ab || new Date()), liste = [];
    d.setHours(12, 0, 0, 0);
    while (liste.length < (anzahl || 8)) {
      d.setDate(d.getDate() + 1);
      var wt = d.getDay(); // 0 = Sonntag
      if (VERSANDTAGE.indexOf(wt) !== -1) liste.push(isoDatum(d));
    }
    return liste;
  }
  function fruehesteAbholung(automat, jetzt) { // Vorlauf beliebig, aber mindestens eine Backzeit; auf 5 Minuten aufgerundet
    var t = new Date((jetzt || new Date()).getTime() + automat.backMinuten * 60000);
    t.setSeconds(0, 0);
    t.setMinutes(Math.ceil(t.getMinutes() / 5) * 5);
    return t;
  }
  function pruefeAbholung(a, positionen, jetzt) {
    var f = [];
    var automat = schnittstellen.automaten.liste().find(function (x) { return x.id === (a && a.automat); });
    if (!automat) { f.push("Wähl einen Automaten."); return f; }
    if (automat.status !== "online") f.push("Der Automat " + automat.ort + " ist gerade nicht bestellbar.");
    var zeit = a.wunschzeit ? new Date(a.wunschzeit) : null;
    if (!zeit || isNaN(zeit.getTime())) f.push("Wähl deine Wunschzeit.");
    else if (zeit < fruehesteAbholung(automat, jetzt)) f.push("Deine Wunschzeit muss mindestens " + automat.backMinuten + " Minuten in der Zukunft liegen.");
    var stueck = positionen.reduce(function (s, pos) { return s + pos.menge; }, 0);
    var frei = schnittstellen.automaten.freieOfenplaetze(automat.id, zeit);
    if (stueck > frei) f.push("Der Automat backt höchstens " + frei + " Zapis gleichzeitig. Du hast " + stueck + " zur Abholung im Warenkorb.");
    return f;
  }
  function pruefeVersand(v) {
    var f = [];
    function txt(s) { return typeof s === "string" ? s.trim() : ""; }
    if (!v) return ["Lieferangaben fehlen."];
    if (txt(v.vorname).length < 1 || txt(v.vorname).length > 100) f.push("Vorname fehlt.");
    if (txt(v.nachname).length < 1 || txt(v.nachname).length > 100) f.push("Nachname fehlt.");
    if (!txt(v.strasse)) f.push("Straße und Hausnummer fehlen.");
    if (!/^[0-9]{5}$/.test(txt(v.plz))) f.push("Postleitzahl: genau 5 Ziffern.");
    if (!txt(v.ort)) f.push("Ort fehlt.");
    if (versandtage().indexOf(v.versandtag) === -1) f.push("Wähl einen Versandtag (Montag bis Donnerstag).");
    return f;
  }

  /* ---------- Bestellung aufgeben ----------
     Eingabe: Warenkorb-Positionen und Angaben { abholung: { automat, wunschzeit }, versand: { vorname, … , versandtag } }.
     Baut je Erfüllungsart eine Anfrage im Format der Datenbank (später eine Funktion place_order),
     prüft alles wie die Datenbank und liefert die Bestellungen mit Festwerten zurück.
     ANBINDUNG: statt demoAntwort() je Anfrage supabase.rpc("place_order", anfrage). */
  var naechsteDemoNummer = 1001; // orders.id fortlaufend ab 1001 (Demo: nur in dieser Seite)

  function anfrage(art, positionen, angaben) {
    var a = {
      orders: { fulfillment_type: art }, // Kunde setzt die Datenbank selbst (auth.uid()), nie der Browser
      order_items: positionen.map(function (pos) {
        return {
          product_id: pos.id,
          quantity: pos.menge,
          options: pos.optionen.slice(),
          parts: Object.keys(pos.teile).map(function (k) { return { product_id: k, quantity: pos.teile[k] }; })
        };
      })
    };
    if (art === "pickup") {
      a.order_pickups = { machine_id: angaben.abholung.automat, requested_at: new Date(angaben.abholung.wunschzeit).toISOString() };
    } else {
      var v = angaben.versand;
      a.order_shipments = {
        recipient_first_name: v.vorname.trim(), recipient_last_name: v.nachname.trim(),
        street: v.strasse.trim(), postal_code: v.plz.trim(), city: v.ort.trim(), ship_on: v.versandtag
      };
    }
    return a;
  }

  function demoAntwort(anf, positionen) { // was die Datenbank zurückgäbe: Festwerte aus dem Katalog
    var art = anf.orders.fulfillment_type, s = summen(art, positionen);
    var b = {
      id: naechsteDemoNummer++,
      fulfillment_type: art,
      status: "received",
      items_cents: s.waren, shipping_cents: s.versand, total_cents: s.gesamt,
      items: positionen.map(function (pos) {
        var p = produkt(pos.id);
        return {
          product_id: p.id, product_name: p.name, quantity: pos.menge, unit_price_cents: p.cent,
          options: pos.optionen.map(function (id) { var o = option(id); return { option_id: o.id, option_name: o.name, unit_price_cents: o.cent }; }),
          parts: Object.keys(pos.teile).map(function (k) { return { product_id: k, quantity: pos.teile[k] }; }),
          beschreibung: beschreibung(pos), zeilen_cents: stueckpreis(pos) * pos.menge
        };
      })
    };
    if (art === "pickup") {
      var m = schnittstellen.automaten.liste().find(function (x) { return x.id === anf.order_pickups.machine_id; });
      b.pickup = {
        machine_id: m.id, location_name: m.ort + ", " + m.platz,
        requested_at: anf.order_pickups.requested_at, delay_minutes: 0,
        pickup_at: anf.order_pickups.requested_at, pickup_code: zufallsPin(), pickup_status: "reserved",
        frist_bis: new Date(new Date(anf.order_pickups.requested_at).getTime() + ABHOLFRIST_MIN * 60000).toISOString()
      };
    } else {
      b.shipment = Object.assign({}, anf.order_shipments, { shipment_status: "pending" });
    }
    return b;
  }

  /* Antwort von place_order → Format der Bestätigung (wie demoAntwort). Namen und Preise kommen aus der Datenbank. */
  function kurzName(id) { var p = produkt(id); return p ? p.name.replace("Zapi! ", "") : id; }
  function dbAntwort(r) {
    var b = {
      id: r.id, fulfillment_type: r.fulfillment_type, status: r.status,
      kaufbeleg: r.kaufbeleg || null,   // nur für das Statistik-Ereignis purchase (seit 10.12.2026)
      items_cents: r.items_cents, shipping_cents: r.shipping_cents, total_cents: r.total_cents,
      items: (r.items || []).map(function (i) {
        var teile = [];
        if (SET_INHALT[i.product_id]) teile.push(SET_INHALT[i.product_id].map(function (t) { return t.menge + " × " + kurzName(t.id); }).join(", "));
        if (i.parts.length) teile.push(i.parts.map(function (t) { return t.quantity + " × " + kurzName(t.product_id); }).join(", "));
        if (i.options.length) teile.push(i.options.map(function (o) { return o.option_name; }).join(", "));
        return { product_id: i.product_id, product_name: i.product_name, quantity: i.quantity, beschreibung: teile.join(" · ") };
      })
    };
    if (r.fulfillment_type === "pickup") {
      b.pickup = {
        machine_id: r.machine_id, location_name: r.pickup_location, pickup_at: r.pickup_at, pickup_code: r.pickup_code,
        frist_bis: new Date(new Date(r.pickup_at).getTime() + ABHOLFRIST_MIN * 60000).toISOString()
      };
    } else {
      b.shipment = {
        recipient_first_name: r.recipient_first_name, recipient_last_name: r.recipient_last_name,
        street: r.street, postal_code: r.postal_code, city: r.city, ship_on: r.ship_on
      };
    }
    return b;
  }
  function dbFehler(e) {
    if (!e) return "Die Bestellung hat nicht geklappt. Bitte versuch es noch einmal.";
    if (e.code === "42501") return "Bitte melde dich an, um zu bestellen.";
    if (e.code === "P0001" && e.message) return e.message;   // Prüfregel aus place_order, schon auf Deutsch
    if (/fetch|network/i.test(e.message || "")) return "Keine Verbindung zum Shop. Prüf dein Internet und versuch es gleich noch einmal.";
    return "Die Bestellung hat nicht geklappt. Bitte versuch es noch einmal.";
  }

  function bestellungenAufgeben(warenkorb, angaben, jetzt) {
    var positionen = warenkorb.map(bereinige).filter(Boolean);
    var fehler = [];
    if (!positionen.length) fehler.push("Dein Warenkorb ist leer.");
    positionen.forEach(function (pos) {
      fehler = fehler.concat(pruefePosition(pos));
      if (!schnittstellen.warenwirtschaft.verfuegbar(pos.id, pos.menge)) fehler.push(produkt(pos.id).name + " ist gerade nicht verfügbar.");
    });
    var g = teileAuf(positionen);
    if (g.pickup.length) fehler = fehler.concat(pruefeAbholung(angaben && angaben.abholung, g.pickup, jetzt));
    if (g.shipping.length) fehler = fehler.concat(pruefeVersand(angaben && angaben.versand));
    if (fehler.length) return Promise.resolve({ ok: false, fehler: fehler, bestellungen: [] });

    var arten = ["pickup", "shipping"].filter(function (art) { return g[art].length; });
    var db = window.ZapiDb;
    if (!db) { // ohne Datenbank (Skript fehlt): nur lokale Demo-Antwort
      return Promise.resolve({ ok: true, fehler: [], erledigt: arten, bestellungen: arten.map(function (art) {
        return demoAntwort(anfrage(art, g[art], angaben), g[art]);
      }) });
    }
    // Mit Datenbank: nur angemeldet; je Art ein Aufruf von place_order (eine Transaktion je Bestellung).
    // Scheitert die zweite, bleibt die erste bestehen: erledigt nennt die Arten, die angekommen sind.
    return db.auth.getSession().then(function (s) {
      if (!s.data || !s.data.session) {
        return { ok: false, login: true, gastMoeglich: !g.shipping.length, erledigt: [], bestellungen: [],
          fehler: [g.shipping.length ? "Zum Bestellen melde dich an oder registriere dich. Lieferung gibt es nur mit Kundenkonto." : "Melde dich an, registriere dich oder bestell als Gast. Dein Warenkorb bleibt erhalten."] };
      }
      if (s.data.session.user.is_anonymous && g.shipping.length) { // Gast: nur Abholung (prüft auch die Datenbank)
        return { ok: false, erledigt: [], bestellungen: [], fehler: ["Als Gast kannst du nur am Automaten abholen. Für die Lieferung melde dich mit Kundenkonto an oder nimm Box und Party aus dem Warenkorb."] };
      }
      var fertig = [], erledigt = [];
      return arten.reduce(function (kette, art) {
        return kette.then(function () {
          return db.rpc("place_order", { anfrage: anfrage(art, g[art], angaben) }).then(function (r) {
            if (r.error) throw r.error;
            fertig.push(dbAntwort(r.data));
            erledigt.push(art);
          });
        });
      }, Promise.resolve()).then(function () {
        return { ok: true, fehler: [], erledigt: erledigt, bestellungen: fertig };
      }, function (e) {
        var text = dbFehler(e);
        if (erledigt.length) text = "Deine Abholung ist bestellt (siehe unten), die Lieferung aber nicht: " + text;
        return { ok: false, fehler: [text], erledigt: erledigt, bestellungen: fertig };
      });
    });
  }

  window.ZapiDaten = {
    MAX_MENGE: MAX_MENGE,
    ABHOLFRIST_MIN: ABHOLFRIST_MIN,
    schnittstellen: schnittstellen,
    produkt: produkt,
    option: option,
    katalogUebernehmen: katalogUebernehmen,
    optionenFuer: optionenFuer,
    setInhalt: function (id) { return (SET_INHALT[id] || []).slice(); },
    setBestandteile: setBestandteile,
    versandCent: versandCent,
    artDerWebsite: artDerWebsite,
    bereinige: bereinige,
    schluessel: schluessel,
    stueckpreis: stueckpreis,
    beschreibung: beschreibung,
    pruefePosition: pruefePosition,
    teileAuf: teileAuf,
    summen: summen,
    versandtage: versandtage,
    fruehesteAbholung: fruehesteAbholung,
    bestellungenAufgeben: bestellungenAufgeben
  };
})();
