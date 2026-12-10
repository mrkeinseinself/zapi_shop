/* Zapi! – Statistik (seit 04.12.2026, Tag 50). Sendet Ereignisse nach Messplan an die eigene Datenbank (Funktion track_event).
   - Nur nach „Annehmen“ (js/einwilligung.js). Vorher: kein Senden, keine Sitzungsnummer, kein Speicher.
   - Sitzungsnummer: vergibt seit 10.12.2026 die Datenbank (Funktion track_sitzung, gedeckelt für den ganzen Shop), erst nach dem Ja;
     nur in sessionStorage „zapi-statistik“, neu nach 30 Minuten ohne Aktivität oder nach 23 Stunden. Bei Widerruf sofort gelöscht.
   - Kauf (purchase) nur mit dem Kaufbeleg, den place_order zurückgibt (Zufallsnummer ohne Bezug zur Bestellung).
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

  var HOECHSTENS_MS = 23 * 60 * 60 * 1000;   // die Datenbank nimmt Sitzungen höchstens 24 Stunden an
  var gemerkt = null, laufend = null;        // ohne sessionStorage gilt die Nummer bis zum Neuladen
  function lese() {
    try { return JSON.parse(sessionStorage.getItem(SITZUNG) || "null") || gemerkt; } catch (e) { return gemerkt; }
  }
  function merke(s) {
    gemerkt = s;
    try { sessionStorage.setItem(SITZUNG, JSON.stringify(s)); } catch (e) { /* nur im Arbeitsspeicher */ }
  }
  // Promise mit der Sitzungsnummer oder null (Deckel erreicht, keine Datenbank, kein Ja)
  function sitzung() {
    if (!erlaubt() || !window.ZapiDb) return Promise.resolve(null);
    var jetzt = Date.now(), s = lese();
    if (s && /^[0-9a-f-]{36}$/.test(s.id) && jetzt - s.zuletzt < PAUSE_MS && jetzt - s.seit < HOECHSTENS_MS) {
      s.zuletzt = jetzt; merke(s);
      return Promise.resolve(s.id);
    }
    if (!laufend) {
      laufend = window.ZapiDb.rpc("track_sitzung").then(function (r) {
        laufend = null;
        var id = r && !r.error && r.data;
        if (typeof id !== "string" || !erlaubt()) return null;
        merke({ id: id, seit: Date.now(), zuletzt: Date.now() });
        return id;
      }).catch(function () { laufend = null; return null; });
    }
    return laufend;
  }
  function vergiss() { gemerkt = null; try { sessionStorage.removeItem(SITZUNG); } catch (e) { /* nichts */ } }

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
    var weg = pfad();
    istAdmin().then(function (admin) {
      if (admin || !erlaubt()) return null;
      // Sitzung (Datenbank, erst nach dem Ja), dann A/B-Testnummer, falls zugeteilt (Tag 51)
      return sitzung().then(function (nummer) {
        if (!nummer) return null;
        var ab = window.ZapiAbtest ? window.ZapiAbtest.bereit() : Promise.resolve(null);
        return ab.then(function (test) { return [nummer, test]; });
      });
    }).then(function (x) {
      if (!x || !erlaubt()) return;
      var nummer = x[0], test = x[1];
      return window.ZapiDb.rpc("track_event", {
        p_session_id: nummer,
        p_event_name: name,
        p_page_path: weg,
        p_item_id: d.item_id || null,
        p_quantity: d.quantity === undefined ? null : d.quantity,
        p_value_cents: d.value_cents === undefined ? null : Math.round(d.value_cents),
        p_items_count: d.items_count === undefined ? null : d.items_count,
        p_fulfillment: d.fulfillment || null,
        p_ab_token: test ? test.token : null,
        p_beleg: d.beleg || null
      }).then(function (r) {
        // Sitzung der Datenbank unbekannt (abgelaufen oder gelöscht): vergessen, beim nächsten Ereignis neu
        if (r && r.error && /Sitzung unbekannt/.test(r.error.message || "")) vergiss();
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
    produktansicht();
  }
  // Produktansicht einmal je Seite; die Vorlage produkt.html kennt ihr Produkt erst nach dem Katalog (zapi:katalog)
  var ansichtGezaehlt = false;
  function produktansicht() {
    if (ansichtGezaehlt || !seiteGezaehlt || !erlaubt()) return;
    var ps = document.querySelector("[data-produktseite]"), D = window.ZapiDaten;
    var p = ps && D && D.produkt(ps.getAttribute("data-produktseite"));
    if (!p) return;
    ansichtGezaehlt = true;
    melde("view_item", { item_id: p.id, value_cents: p.cent });
  }
  document.addEventListener("zapi:katalog", produktansicht);

  document.addEventListener("zapi:einwilligung", function (e) {
    if (e.detail && e.detail.statistik) seite();
    else vergiss();                       // Widerruf: Sitzungsnummer weg, ab jetzt nichts mehr
  });

  window.ZapiStatistik = { melde: melde, sitzung: sitzung };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", seite);
  else seite();
})();
