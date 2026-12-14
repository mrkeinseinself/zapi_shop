/* Zapi! – Anbindung an die Supabase-Datenbank (seit 02.12.2026).
   Lädt den Katalog (nur aktive Produkte, Extras, Automaten) und setzt Name und Preis in die Seite.
   Die Werte im HTML bleiben als Rückfall (ohne JavaScript, für Suchmaschinen); „In den Warenkorb“
   ist erst freigegeben, wenn die Datenbank geantwortet hat. Antwortet sie nicht: Hinweis und Sperre.
   Alles aus der Datenbank wird nur als Text eingesetzt (textContent), nie als HTML.
   Voraussetzung: js/vendor/supabase.js (supabase-js, lokale Datei), js/supabase-config.js, js/shop-daten.js. */
(function () {
  "use strict";

  var D = window.ZapiDaten;
  var C = window.ZAPI_SUPABASE;
  var gesperrt = true;
  var euro = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
  function betrag(cent) { return euro.format(cent / 100); }

  // Ein Client für alle Seiten; Login (Block 5) nutzt denselben
  var db = null;
  if (window.supabase && C) {
    db = window.supabase.createClient(C.url, C.publishableKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
    });
  }
  window.ZapiDb = db;

  // Menüpunkt „Anmelden“ ↔ „Mein Konto“ (Sitzung liegt lokal, dafür ist keine Anfrage nötig)
  if (db) {
    db.auth.onAuthStateChange(function (_, sitzung) {
      document.querySelectorAll(".konto-link").forEach(function (a) { a.textContent = sitzung ? "Mein Konto" : "Anmelden"; });
    });
  }

  /* ---------- Sperre für „In den Warenkorb“ ---------- */
  function knoepfe() { return document.querySelectorAll(".in-warenkorb"); }
  function sperre(an) {
    gesperrt = an;
    knoepfe().forEach(function (k) {
      if (an) { k.setAttribute("aria-disabled", "true"); k.classList.add("gesperrt"); }
      else { k.removeAttribute("aria-disabled"); k.classList.remove("gesperrt"); }
    });
  }
  // Vor dem Warenkorb-Skript (Erfassungsphase): gesperrte Knöpfe tun nichts
  document.addEventListener("click", function (e) {
    var k = e.target.closest && e.target.closest(".in-warenkorb");
    if (k && (gesperrt || k.getAttribute("aria-disabled") === "true")) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }, true);

  function hinweis(text) {
    var h = document.querySelector(".db-hinweis");
    if (!h) {
      h = document.createElement("p");
      h.className = "db-hinweis";
      h.setAttribute("role", "status");
      var main = document.querySelector("main") || document.body;
      main.insertBefore(h, main.firstChild);
    }
    h.textContent = text;
  }

  /* ---------- Werte in die Seite setzen ---------- */
  function setzeKarte(p, karte) {
    var name = karte.querySelector("h3 a") || karte.querySelector("h3"); // erst der Link, sonst ginge er beim Umbenennen verloren
    var preis = karte.querySelector(".preis");
    if (name) name.textContent = p.name;
    if (preis) preis.textContent = betrag(p.price_cents);
    var knopf = karte.querySelector(".in-warenkorb");
    if (knopf) knopf.setAttribute("aria-label", p.name + " in den Warenkorb");
  }
  function setzeProduktseite(p) {
    var titel = document.getElementById("produkt-titel");
    var preis = document.querySelector(".kauf-preis");
    if (titel) titel.textContent = p.name;
    if (preis) preis.textContent = betrag(p.price_cents);
    if (p.net_weight_g) {
      var grund = betrag(Math.round(p.price_cents * 1000 / p.net_weight_g)) + "/kg";
      document.querySelectorAll("dt").forEach(function (dt) {
        var dd = dt.nextElementSibling;
        if (dd && dt.textContent.trim() === "Grundpreis") dd.textContent = grund;
      });
      // Hinweis unter dem Preis: „… · 220 g (26,82 €/kg)“ – nur der Grundpreis in Klammern wird ersetzt
      var h = preis && preis.nextElementSibling;
      if (h && h.classList.contains("hinweis") && h.children.length === 0) {
        h.textContent = h.textContent.replace(/\([^()]*€\/kg\)/, "(" + grund + ")");
      }
    }
  }
  function nichtErhaeltlich(element) {
    var k = element.querySelector(".in-warenkorb");
    if (k) { k.setAttribute("aria-disabled", "true"); k.classList.add("gesperrt"); k.textContent = "Gerade nicht erhältlich"; }
  }

  function anzeigen(produkte) {
    var nachId = {};
    produkte.forEach(function (p) { nachId[p.id] = p; });
    // Karten der Startseite (data-produkt) und Produktseite (Knopf mit data-id, Seite produkte/<id>.html)
    document.querySelectorAll("[data-produkt]").forEach(function (karte) {
      var p = nachId[karte.getAttribute("data-produkt")];
      if (p) setzeKarte(p, karte); else karte.hidden = true;   // inaktiv: Produkt weg
    });
    var seite = document.querySelector("[data-produktseite]");
    if (seite) {
      var p = nachId[seite.getAttribute("data-produktseite")];
      if (p) setzeProduktseite(p);
      else if (seite.getAttribute("data-produktseite")) {
        nichtErhaeltlich(seite);
        if (!document.querySelector(".db-hinweis")) hinweis("Dieses Produkt gibt es gerade nicht. Schau dir unsere anderen Zapis an!");
      }
    }
  }

  /* ---------- Laden ---------- */
  function mitFrist(promise, ms) {
    return Promise.race([promise, new Promise(function (_, nein) { setTimeout(function () { nein(new Error("Zeitüberschreitung")); }, ms); })]);
  }
  function lade() {
    if (!db) return Promise.reject(new Error("supabase-js fehlt"));
    // Produkte seit 10.12.2026 aus produkt_katalog() (mit Zutaten, Allergenen, Extras, Set-Inhalt);
    // Admin bekommt dort auch Entwürfe (Vorschau), der Shop nimmt nur aktive.
    return mitFrist(Promise.all([
      db.rpc("produkt_katalog"),
      db.from("options").select("id, option_group, name, price_cents, active").eq("active", true),
      db.from("machines").select("id, location_name, spot, status, oven_slots, bake_minutes")
    ]), 8000).then(function (r) {
      r.forEach(function (x) { if (x.error) throw x.error; });
      var katalog = r[0].data || [];
      return { katalog: katalog, products: katalog.filter(function (p) { return p.active; }), options: r[1].data, machines: r[2].data };
    });
  }

  /* ---------- Vorlage produkt.html?id=… und neue Karten der Startseite ---------- */
  var vorlage = document.querySelector("[data-produkt-vorlage]");
  function gewuenschteId() {
    // feste Produktseiten produkt-<id>.html (einrichtbetrieb/vorab-html.mjs) bringen ihre Kennung mit
    var id = vorlage.getAttribute("data-produkt-id") || new URLSearchParams(location.search).get("id") || "";
    return /^[a-z0-9]+(-[a-z0-9]+)*$/.test(id) && id.length <= 40 ? id : "";
  }
  function baueVorlage(k) {
    if (!vorlage || !window.ZapiProduktseite) return;
    var id = gewuenschteId();
    var p = k.katalog.find(function (x) { return x.id === id; });
    if (!p) { vorlage.querySelector(".vorlage-ziel").textContent = "Dieses Produkt gibt es nicht. Schau dir unsere anderen Zapis an!"; return; }
    vorlage.setAttribute("data-produktseite", p.id);
    window.ZapiProduktseite.baue(p, vorlage.querySelector(".vorlage-ziel"));
    var anker = location.hash && document.getElementById(location.hash.slice(1));
    if (anker) anker.scrollIntoView();
    if (!p.active) {
      // Nur der Admin sieht Entwürfe (Zugriffsregel in der Datenbank): Vorschau mit Prüfliste
      var fehlt = p.fehlt || [];
      hinweis("Vorschau: " + (p.released_at ? "nicht im Shop." : "Entwurf, noch nicht im Shop.") +
        (fehlt.length ? " Fehlt noch: " + fehlt.join(", ") + "." : " Alles vollständig, bereit zur Freigabe."));
    }
  }
  function neueKarten(k) {
    var raster = document.querySelector("#produkte .raster");
    if (!raster || !window.ZapiProduktseite) return;
    k.products.forEach(function (p) {
      if (!raster.querySelector('[data-produkt="' + p.id + '"]')) raster.appendChild(window.ZapiProduktseite.karte(p));
    });
  }

  function start() {
    sperre(true);
    lade().then(function (k) {
      D.katalogUebernehmen(k);
      window.ZapiKatalog = k.katalog;
      baueVorlage(k);
      neueKarten(k);
      sperre(false);
      anzeigen(k.products);   // sperrt den Knopf einer inaktiven Produktseite wieder
      document.dispatchEvent(new CustomEvent("zapi:katalog"));
    }).catch(function () {
      sperre(true);
      var laedt = vorlage && vorlage.querySelector(".vorlage-laedt");   // feste Produktseite: Inhalt bleibt stehen
      if (laedt) laedt.textContent = "Die Produktdaten laden gerade nicht.";
      hinweis("Unsere Produktdaten laden gerade nicht. Bitte versuch es gleich noch einmal. Bis dahin ist „In den Warenkorb“ gesperrt.");
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
