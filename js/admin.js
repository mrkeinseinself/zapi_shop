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

  // Handy: Zellen bekommen die Spaltenüberschrift als data-l (CSS zeigt sie dann als Beschriftung je Karte)
  function beschrifte(tb) {
    var kopf = Array.prototype.map.call(tb.parentNode.querySelectorAll("thead th"), function (th) { return th.querySelector(".unsichtbar") ? "" : th.textContent.trim(); });
    Array.prototype.forEach.call(tb.rows, function (tr) {
      Array.prototype.forEach.call(tr.cells, function (c, i) { if (kopf[i] && c.colSpan === 1 && (c.tagName === "TD" || kopf[i] === "Nr.")) c.setAttribute("data-l", kopf[i]); });
    });
  }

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
    if (zustand === "admin") document.dispatchEvent(new CustomEvent("zapi:admin")); // Tab „Statistik“ (js/admin-statistik.js)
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
        beschrifte(tb);
      });
  }

  /* ---------- Bestellungen: Status ändern (Spaltenrecht nur auf status) ---------- */
  var STATUS = { received: "Eingegangen", completed: "Abgeschlossen", cancelled: "Storniert" };
  var geld = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
  var zeitpunkt = new Intl.DateTimeFormat("de-DE", { dateStyle: "short", timeStyle: "short" });
  function bestellZeile(b) {
    var tr = document.createElement("tr");
    var th = el("th", String(b.id)); th.scope = "row";
    tr.appendChild(th);
    tr.appendChild(el("td", zeitpunkt.format(new Date(b.created_at))));
    tr.appendChild(el("td", b.fulfillment_type === "pickup" ? "Abholung " + (b.pickup_location || "") : "Lieferung " + (b.city || "")));
    tr.appendChild(el("td", (b.order_items || []).map(function (i) { return i.quantity + " × " + i.product_name; }).join(", ")));
    tr.appendChild(el("td", geld.format(b.total_cents / 100)));
    var tdS = document.createElement("td");
    var ls = el("label", "Status Bestellung " + b.id, "unsichtbar"); ls.htmlFor = "status-" + b.id;
    var sel = document.createElement("select"); sel.id = "status-" + b.id;
    Object.keys(STATUS).forEach(function (k) { var o = el("option", STATUS[k]); o.value = k; if (k === b.status) o.selected = true; sel.appendChild(o); });
    tdS.appendChild(ls); tdS.appendChild(sel);
    tr.appendChild(tdS);
    var tdK = document.createElement("td");
    var knopf = el("button", "Speichern", "button"); knopf.type = "button";
    knopf.setAttribute("aria-label", "Bestellung " + b.id + " speichern");
    tdK.appendChild(knopf);
    tr.appendChild(tdK);
    knopf.addEventListener("click", function () {
      knopf.disabled = true;
      db.from("orders").update({ status: sel.value }).eq("id", b.id).select("id, status").then(function (r) {
        knopf.disabled = false;
        if (r.error) { meldung("Bestellung " + b.id + ": nicht gespeichert (" + (r.error.code === "42501" ? "keine Berechtigung" : "Fehler der Datenbank") + ")."); return; }
        if (!r.data || r.data.length !== 1) { meldung("Bestellung " + b.id + ": nicht gespeichert. Die Datenbank hat keine Zeile geändert."); return; }
        meldung("Bestellung " + b.id + ": Status „" + STATUS[r.data[0].status] + "“ gespeichert.");
      });
    });
    return tr;
  }
  function ladeBestellungen() {
    return db.from("orders").select("id, created_at, fulfillment_type, status, total_cents, pickup_location, city, order_items(product_name, quantity)")
      .order("created_at", { ascending: false }).limit(50)
      .then(function (r) {
        if (r.error) throw r.error;
        var tb = $("bestell-zeilen");
        tb.textContent = "";
        if (!r.data.length) { var tr0 = document.createElement("tr"); var td0 = el("td", "Noch keine Bestellungen."); td0.colSpan = 7; tr0.appendChild(td0); tb.appendChild(tr0); return; }
        r.data.forEach(function (b) { tb.appendChild(bestellZeile(b)); });
        beschrifte(tb);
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
        beschrifte(tb);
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
      return Promise.all([ladeProdukte(), ladeBestellungen(), ladeKunden()]).then(function () { zeige("admin"); });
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
