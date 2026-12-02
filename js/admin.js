/* Zapi! – Verwaltung (admin.html, seit 02.12.2026). Nicht im Menü, noindex.
   „Versteckt ist nicht geschützt“: Diese Seite ist nur Komfort. Was ein Konto sehen und ändern darf,
   entscheidet die Datenbank (Rechte und RLS, is_admin()). Wer kein Admin ist, bekäme ohnehin keine fremden Daten.
   Nach jedem Speichern wird geprüft, ob die Datenbank wirklich genau eine Zeile geändert hat.
   Alles aus der Datenbank wird nur als Text eingesetzt (textContent). */
(function () {
  "use strict";

  var db = window.ZapiDb;
  var $ = function (id) { return document.getElementById(id); };
  var euro = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  var datum = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium" });
  var ART = { pickup: "Abholung", shipping: "Lieferung" };
  var ROLLE = { customer: "Kunde", admin: "Admin" };

  function el(tag, text, klasse) {
    var e = document.createElement(tag);
    if (text !== undefined && text !== null) e.textContent = text;
    if (klasse) e.className = klasse;
    return e;
  }
  function meldung(text) { $("admin-meldung").textContent = text; }

  // „5,90“ / „5.90“ / „5“ → 590; sonst null
  function zuCent(text) {
    var t = String(text).trim().replace(/\s/g, "").replace("€", "").replace(",", ".");
    if (!/^\d{1,5}(\.\d{1,2})?$/.test(t)) return null;
    return Math.round(parseFloat(t) * 100);
  }

  function zeige(zustand) {
    $("admin-laden").hidden = true;
    $("kein-zugriff").hidden = zustand !== "kein";
    $("admin-bereich").hidden = zustand !== "admin";
    document.title = (zustand === "admin" ? "Verwaltung" : "Kein Zugriff") + " (Demo-Shop)";
  }

  /* ---------- Produkte ---------- */
  function produktZeile(p) {
    var tr = document.createElement("tr");
    var th = el("th", p.name); th.scope = "row";
    tr.appendChild(th);
    tr.appendChild(el("td", ART[p.fulfillment_type] || p.fulfillment_type));

    var idPreis = "preis-" + p.id, idAktiv = "aktiv-" + p.id;
    var tdPreis = document.createElement("td");
    var lp = el("label", "Preis " + p.name + " in Euro", "unsichtbar"); lp.htmlFor = idPreis;
    var preis = document.createElement("input");
    preis.id = idPreis; preis.type = "text"; preis.inputMode = "decimal"; preis.size = 7; preis.autocomplete = "off";
    preis.value = euro.format(p.price_cents / 100);
    tdPreis.appendChild(lp); tdPreis.appendChild(preis);
    tr.appendChild(tdPreis);

    var tdAktiv = document.createElement("td");
    var la = el("label", "", "wahl-zeile"); la.htmlFor = idAktiv;
    var aktiv = document.createElement("input");
    aktiv.id = idAktiv; aktiv.type = "checkbox"; aktiv.checked = p.active;
    la.appendChild(aktiv); la.appendChild(el("span", "im Shop"));
    la.appendChild(el("span", " " + p.name, "unsichtbar"));
    tdAktiv.appendChild(la);
    tr.appendChild(tdAktiv);

    var tdKnopf = document.createElement("td");
    var knopf = el("button", "Speichern", "button"); knopf.type = "button";
    knopf.setAttribute("aria-label", p.name + " speichern");
    tdKnopf.appendChild(knopf);
    tr.appendChild(tdKnopf);

    knopf.addEventListener("click", function () {
      var cent = zuCent(preis.value);
      preis.removeAttribute("aria-invalid");
      if (cent === null) {
        preis.setAttribute("aria-invalid", "true");
        meldung(p.name + ": Der Preis passt nicht. Schreib ihn so: 5,90");
        preis.focus();
        return;
      }
      knopf.disabled = true;
      db.from("products").update({ price_cents: cent, active: aktiv.checked }).eq("id", p.id).select("id, price_cents, active")
        .then(function (r) {
          knopf.disabled = false;
          if (r.error) { meldung(p.name + ": nicht gespeichert (" + (r.error.code === "42501" ? "keine Berechtigung" : "Fehler der Datenbank") + ")."); return; }
          if (!r.data || r.data.length !== 1) { meldung(p.name + ": nicht gespeichert. Die Datenbank hat keine Zeile geändert – bist du noch als Admin angemeldet?"); return; }
          var neu = r.data[0];
          preis.value = euro.format(neu.price_cents / 100);
          aktiv.checked = neu.active;
          meldung(p.name + " gespeichert: " + preis.value + " €, " + (neu.active ? "im Shop." : "nicht im Shop."));
        });
    });
    return tr;
  }

  function ladeProdukte() {
    return db.from("products").select("id, name, fulfillment_type, price_cents, active").order("fulfillment_type").order("price_cents")
      .then(function (r) {
        if (r.error) throw r.error;
        var tb = $("produkt-zeilen");
        tb.textContent = "";
        r.data.forEach(function (p) { tb.appendChild(produktZeile(p)); });
      });
  }

  /* ---------- Kundenkonten (nur lesen) ---------- */
  function ladeKunden() {
    return db.from("profiles").select("first_name, last_name, city, role, created_at").order("created_at")
      .then(function (r) {
        if (r.error) throw r.error;
        var tb = $("kunden-zeilen");
        tb.textContent = "";
        if (!r.data.length) { var tr0 = document.createElement("tr"); var td0 = el("td", "Noch keine Konten."); td0.colSpan = 4; tr0.appendChild(td0); tb.appendChild(tr0); return; }
        r.data.forEach(function (k) {
          var tr = document.createElement("tr");
          var th = el("th", [k.first_name, k.last_name].filter(Boolean).join(" ") || "(ohne Namen)"); th.scope = "row";
          tr.appendChild(th);
          tr.appendChild(el("td", k.city || "–"));
          tr.appendChild(el("td", ROLLE[k.role] || k.role));
          tr.appendChild(el("td", datum.format(new Date(k.created_at))));
          tb.appendChild(tr);
        });
      });
  }

  /* ---------- Start ---------- */
  var geladenFuer = null;
  function pruefe(sitzung) {
    if (!sitzung) { geladenFuer = null; zeige("kein"); return; }
    if (geladenFuer === sitzung.user.id) return;
    geladenFuer = sitzung.user.id;
    db.rpc("is_admin").then(function (r) {
      if (r.error || r.data !== true) { zeige("kein"); return; }
      return Promise.all([ladeProdukte(), ladeKunden()]).then(function () { zeige("admin"); });
    }).catch(function () {
      $("admin-laden").hidden = false;
      $("admin-laden").textContent = "Die Daten laden gerade nicht. Bitte lade die Seite neu.";
    });
  }

  function start() {
    if (!db) { $("admin-laden").textContent = "Die Verwaltung lädt gerade nicht. Bitte versuch es gleich noch einmal."; return; }
    db.auth.onAuthStateChange(function (_, sitzung) {
      // Supabase empfiehlt: im Rückruf keine weiteren Supabase-Aufrufe direkt abwarten
      setTimeout(function () { pruefe(sitzung); }, 0);
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
