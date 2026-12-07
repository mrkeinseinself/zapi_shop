/* Zapi! – Statistik (seit 04.12.2026, Tag 50). Sendet Ereignisse nach Messplan an die eigene Datenbank (Funktion track_event).
   - Nur nach „Annehmen“ (js/einwilligung.js). Vorher: kein Senden, keine Sitzungsnummer, kein Speicher.
   - Sitzungsnummer: Zufall (crypto.randomUUID), nur in sessionStorage „zapi-statistik“, neu nach 30 Minuten ohne Aktivität.
     Bei Widerruf sofort gelöscht.
   - Nie im Ereignis: Name, E-Mail, Konto-ID, Bestellnummer, Eingaben, IP (die sieht Supabase technisch, gespeichert wird sie nicht).
     Pfad nur location.pathname, ohne ?Query und #Raute.
   - Angemeldete Admins werden nicht gezählt (hier geprüft und noch einmal in der Datenbank).
   - Fehler beim Senden stören den Shop nie; sie werden verschluckt.
   - A/B-Test (seit 07.12.2026): schickt die Testnummer aus js/abtest.js mit (p_ab_token), nie die Variante selbst.
   Schnittstelle: window.ZapiStatistik.melde(name, details) – aufgerufen von warenkorb.js an den Stellen, an denen die Handlung passiert ist. */
(function () {
  "use strict";

  var SITZUNG = "zapi-statistik";
  var PAUSE_MS = 30 * 60 * 1000;
  var NAMEN = ["page_view", "view_item", "add_to_cart", "remove_from_cart", "view_cart", "begin_checkout", "purchase"];

  function erlaubt() { return !!(window.ZapiEinwilligung && window.ZapiEinwilligung.statistik()); }

  function neueId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    var b = new Uint8Array(16); crypto.getRandomValues(b);
    b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
    var x = Array.prototype.map.call(b, function (n) { return (n + 256).toString(16).slice(1); }).join("");
    return x.slice(0, 8) + "-" + x.slice(8, 12) + "-" + x.slice(12, 16) + "-" + x.slice(16, 20) + "-" + x.slice(20);
  }
  function sitzung() {
    var jetzt = Date.now(), s = null;
    try { s = JSON.parse(sessionStorage.getItem(SITZUNG) || "null"); } catch (e) { s = null; }
    if (!s || typeof s.id !== "string" || !(jetzt - s.zuletzt < PAUSE_MS)) s = { id: neueId() };
    s.zuletzt = jetzt;
    try { sessionStorage.setItem(SITZUNG, JSON.stringify(s)); } catch (e) { /* ohne Speicher: Nummer gilt nur für diese Seite */ }
    return s.id;
  }
  function vergiss() { try { sessionStorage.removeItem(SITZUNG); } catch (e) { /* nichts */ } }

  // Nur der Pfad, nur erlaubte Zeichen (die Datenbank prüft dasselbe Muster)
  function pfad() {
    var p = (location.pathname || "/").replace(/[^A-Za-z0-9/_.-]/g, "").replace(/\.\.+/g, ".").slice(0, 200);
    return p.charAt(0) === "/" ? p : "/" + p;
  }

  // Admin? Nur wenn jemand mit Konto angemeldet ist; Ergebnis je Seite und Anmeldung zwischengespeichert (im Arbeitsspeicher)
  var adminPruefung = null;
  function istAdmin() {
    var db = window.ZapiDb;
    if (!db) return Promise.resolve(false);
    if (!adminPruefung) {
      adminPruefung = db.auth.getSession().then(function (r) {
        var s = r && r.data && r.data.session;
        if (!s || s.user.is_anonymous) return false;
        return db.rpc("is_admin").then(function (a) { return a.data === true; });
      }).catch(function () { return false; });
    }
    return adminPruefung;
  }
  if (window.ZapiDb) window.ZapiDb.auth.onAuthStateChange(function () { adminPruefung = null; });

  function melde(name, d) {
    if (!erlaubt() || NAMEN.indexOf(name) === -1 || !window.ZapiDb) return;
    d = d || {};
    var nummer = sitzung();      // erst nach dem Ja
    var weg = pfad();
    var ab = window.ZapiAbtest ? window.ZapiAbtest.bereit() : Promise.resolve(null);   // A/B (Tag 51): Testnummer, falls zugeteilt
    Promise.all([istAdmin(), ab]).then(function (x) {
      var admin = x[0], test = x[1];
      if (admin || !erlaubt()) return;
      return window.ZapiDb.rpc("track_event", {
        p_session_id: nummer,
        p_event_name: name,
        p_page_path: weg,
        p_item_id: d.item_id || null,
        p_quantity: d.quantity === undefined ? null : d.quantity,
        p_value_cents: d.value_cents === undefined ? null : Math.round(d.value_cents),
        p_items_count: d.items_count === undefined ? null : d.items_count,
        p_fulfillment: d.fulfillment || null,
        p_ab_token: test ? test.token : null
      }).then(function (r) {
        // Nummer der Datenbank unbekannt (gelöscht oder gefälscht): vergessen, ab dem nächsten Ereignis neu zuteilen
        if (r && r.error && /Zuteilung unbekannt/.test(r.error.message || "") && window.ZapiAbtest) window.ZapiAbtest.vergiss();
      });
    }).catch(function () { /* Statistik darf den Shop nie stören */ });
  }

  // Seitenaufruf und Produktansicht: beim Laden (falls schon angenommen) oder direkt nach „Annehmen“
  var seiteGezaehlt = false;
  function seite() {
    if (seiteGezaehlt || !erlaubt()) return;
    seiteGezaehlt = true;
    melde("page_view");
    var ps = document.querySelector("[data-produktseite]"), D = window.ZapiDaten;
    var p = ps && D && D.produkt(ps.getAttribute("data-produktseite"));
    if (p) melde("view_item", { item_id: p.id, value_cents: p.cent });
  }

  document.addEventListener("zapi:einwilligung", function (e) {
    if (e.detail && e.detail.statistik) seite();
    else vergiss();                       // Widerruf: Sitzungsnummer weg, ab jetzt nichts mehr
  });

  window.ZapiStatistik = { melde: melde };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", seite);
  else seite();
})();
