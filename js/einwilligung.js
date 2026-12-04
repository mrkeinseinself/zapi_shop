/* Zapi! – Einwilligung zur Statistik (seit 04.12.2026, Tag 50). Regeln: regeln/tracking.md, Plan: tracking/implementierungsplan.md.
   - Banner beim ersten Besuch: „Ablehnen“ und „Annehmen“ gleich groß und gleich gestaltet, nichts vorausgewählt.
   - Vor der Entscheidung wird nichts gesendet und nichts gespeichert (Ausnahme: Warenkorb nach Hineinlegen, Anmeldung).
   - Gespeichert wird nur die Entscheidung selbst, ohne Kennung: localStorage „zapi-einwilligung“
     = {"statistik": true|false, "version": "2026-12-04", "zeit": "…"}. Neue Bannerversion → neu fragen.
   - Escape blendet das Banner nur für diese Seite aus: keine Entscheidung, es wird nichts gezählt.
   - Widerruf: „Datenschutz-Einstellungen“ im Fuß jeder Seite öffnet dasselbe Banner mit dem aktuellen Stand.
   - Text wird nur per textContent gesetzt. Bannertext ändern = neue VERSION + Eintrag in tracking/bannertexte.md.
   Schnittstelle: window.ZapiEinwilligung.statistik() → true nur nach „Annehmen“; Ereignis „zapi:einwilligung“ auf document. */
(function () {
  "use strict";

  var SCHLUESSEL = "zapi-einwilligung";
  var VERSION = "2026-12-04";
  var eigenesSkript = document.currentScript && document.currentScript.getAttribute("src");
  var basis = eigenesSkript ? eigenesSkript.replace(/js\/einwilligung\.js(\?.*)?$/, "") : "";
  var datum = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short" });

  function lies() {
    try {
      var e = JSON.parse(localStorage.getItem(SCHLUESSEL) || "null");
      if (e && e.version === VERSION && typeof e.statistik === "boolean") return e;
    } catch (x) { /* Speicher gesperrt oder kaputt: wie keine Entscheidung */ }
    return null;
  }
  function schreib(ja) {
    var e = { statistik: ja, version: VERSION, zeit: new Date().toISOString() };
    try { localStorage.setItem(SCHLUESSEL, JSON.stringify(e)); } catch (x) { /* ohne Speicher gilt die Wahl bis zum Neuladen */ }
    entscheidung = e;
    return e;
  }
  var entscheidung = lies();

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

  var banner = null, stand = null, vorherFokus = null;

  function baue() {
    var titel = h("h2", { id: "einwilligung-titel", tabindex: "-1", text: "Dürfen wir mitzählen?" });
    stand = h("p", { class: "einwilligung-stand", "aria-live": "polite" });
    var nein = h("button", { type: "button", class: "button", "data-wahl": "nein", text: "Ablehnen" });
    var ja = h("button", { type: "button", class: "button", "data-wahl": "ja", text: "Annehmen" });
    banner = h("section", { class: "einwilligung", "aria-labelledby": "einwilligung-titel", hidden: true }, [
      h("div", { class: "rahmen" }, [
        titel,
        h("p", { text: "Wir möchten zählen, welche Seiten und Zapis angeschaut, in den Warenkorb gelegt und bestellt werden. " +
          "Dafür bekommt dein Besuch eine Zufallsnummer, die nur in diesem Tab liegt. Wir speichern nur den Seitenpfad, das Produkt, Menge und Betrag – " +
          "nie Name, E-Mail, Konto oder IP-Adresse." }),
        h("p", null, [
          "Die Daten liegen in unserer Datenbank bei Supabase in Frankfurt, nur der Admin sieht sie, nach 30 Tagen werden sie gelöscht. Keine Weitergabe. " +
          "Du kannst jederzeit im Fuß unter „Datenschutz-Einstellungen“ widerrufen. ",
          h("a", { href: basis + "datenschutz.html#statistik", text: "Mehr in der Datenschutzerklärung" })
        ]),
        stand,
        h("div", { class: "einwilligung-knoepfe" }, [nein, ja])
      ])
    ]);
    banner.addEventListener("click", function (e) {
      var k = e.target.closest("[data-wahl]");
      if (!k) return;
      var neu = schreib(k.getAttribute("data-wahl") === "ja");
      schliesse();
      document.dispatchEvent(new CustomEvent("zapi:einwilligung", { detail: { statistik: neu.statistik } }));
    });
    banner.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { e.preventDefault(); schliesse(); } // keine Entscheidung
    });
    // Früh in der Seite (nach „Zum Inhalt springen“), damit Tastatur- und Screenreader-Nutzer es gleich erreichen
    var springen = document.querySelector(".springen");
    if (springen && springen.parentNode === document.body) document.body.insertBefore(banner, springen.nextSibling);
    else document.body.insertBefore(banner, document.body.firstChild);
    // Platz unten freihalten, damit das Banner den Fußbereich nicht verdeckt
    if (window.ResizeObserver) {
      new ResizeObserver(function () { platz(); }).observe(banner);
    }
  }
  function platz() {
    document.body.style.paddingBottom = banner && !banner.hidden ? banner.offsetHeight + "px" : "";
  }

  function zeige(mitFokus) {
    if (!banner) baue();
    stand.textContent = entscheidung
      ? "Deine Wahl vom " + datum.format(new Date(entscheidung.zeit)) + ": " + (entscheidung.statistik ? "angenommen" : "abgelehnt") + "."
      : "";
    banner.hidden = false;
    platz();
    if (mitFokus) {
      vorherFokus = document.activeElement;
      banner.querySelector("#einwilligung-titel").focus();
    }
  }
  function schliesse() {
    if (!banner) return;
    var hatteFokus = banner.contains(document.activeElement);
    banner.hidden = true;
    platz();
    if (hatteFokus) {
      var ziel = vorherFokus && document.contains(vorherFokus) ? vorherFokus : document.getElementById("inhalt");
      if (ziel) { if (ziel.id === "inhalt" && !ziel.hasAttribute("tabindex")) ziel.setAttribute("tabindex", "-1"); ziel.focus(); }
    }
    vorherFokus = null;
  }

  // Link „Datenschutz-Einstellungen“ im Fuß jeder Seite (braucht JavaScript, ohne JavaScript wird ohnehin nichts gezählt)
  function fussLink() {
    var liste = document.querySelector(".fuss nav ul");
    if (!liste || liste.querySelector(".datenschutz-einstellungen")) return;
    var knopf = h("button", { type: "button", class: "link-knopf datenschutz-einstellungen", text: "Datenschutz-Einstellungen" });
    knopf.addEventListener("click", function () { zeige(true); });
    liste.appendChild(h("li", null, [knopf]));
  }

  function start() {
    fussLink();
    document.querySelectorAll("[data-einstellungen]").forEach(function (k) { k.addEventListener("click", function () { zeige(true); }); });
    if (!entscheidung) zeige(false);
  }

  // Wahl in einem anderen Tab geändert (z. B. Widerruf): hier sofort übernehmen
  window.addEventListener("storage", function (e) {
    if (e.key !== SCHLUESSEL && e.key !== null) return;
    entscheidung = lies();
    if (entscheidung && banner && !banner.hidden) schliesse();
    document.dispatchEvent(new CustomEvent("zapi:einwilligung", { detail: { statistik: !!(entscheidung && entscheidung.statistik) } }));
  });

  window.ZapiEinwilligung = {
    statistik: function () { return !!(entscheidung && entscheidung.statistik); },
    entschieden: function () { return !!entscheidung; },
    oeffnen: function () { zeige(true); },
    VERSION: VERSION
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
