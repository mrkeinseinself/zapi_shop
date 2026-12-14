/* Zapi! – Admin-Reiter „Inhalte“ (CMS, seit 14.12.2026): FAQ und Aktionsbanner anlegen, bearbeiten, veröffentlichen.
   Geschrieben wird nur über cms_speichern; Rechte, Textregeln und Bannerregel (kein Rabatt) prüft die Datenbank. */
(function () {
  "use strict";
  var db = window.ZapiDb, cms = window.ZapiCms;
  var $ = function (id) { return document.getElementById(id); };
  var ART = { faq: "FAQ", banner: "Aktionsbanner" };
  var ZUSTAND = { entwurf: "Entwurf", geplant: "geplant", abgelaufen: "abgelaufen", live: "im Shop" };
  var aktuell = null, geladen = false;

  function el(tag, text, l) { var e = document.createElement(tag); if (text) e.textContent = text; if (l) e.setAttribute("data-l", l); return e; }
  function datum(d) { return d ? d.split("-").reverse().join(".") : ""; }
  function fehlerText(e) {
    var m = (e && e.message) || "";
    if (e && e.code === "42501") return "Keine Berechtigung (nur Admin).";
    if (/cms_banner_no_price/.test(m)) return "Im Banner sind keine Preise, Prozente oder Rabatte erlaubt (Preisangabenrecht).";
    if (/cms_banner_period/.test(m)) return "Ein Banner braucht zum Veröffentlichen „Gültig ab“ und „Gültig bis“.";
    if (/cms_period/.test(m)) return "„Gültig bis“ liegt vor „Gültig ab“.";
    if (/title_check/.test(m)) return "Der Titel braucht 3 bis 120 Zeichen, ohne HTML und Adressen.";
    if (/body_check/.test(m)) return "Der Text braucht 3 bis 1.500 Zeichen, ohne HTML. Links nur auf eigene Seiten, z. B. [Warenkorb](warenkorb.html).";
    return m || "Fehler der Datenbank.";
  }
  function werte() {
    return { id: aktuell ? aktuell.id : null, entry_type: $("ci-art").value, title: $("ci-titel").value, body: $("ci-text").value,
             valid_from: $("ci-von").value, valid_until: $("ci-bis").value, sort_no: parseInt($("ci-sort").value, 10) || 0, ai_generated: $("ci-ki").checked };
  }
  function vorschau() {
    var w = werte(), v = $("ci-vorschau"), e = w.entry_type === "banner" ? cms.banner(w) : cms.faq(w);
    if (w.entry_type === "faq") e.open = true;
    v.textContent = ""; v.appendChild(e);
  }
  function oeffne(e) {
    aktuell = e;
    $("ci-maske-titel").textContent = e ? "Bearbeiten: " + e.title : "Neuer Inhalt";
    $("ci-art").value = e ? e.entry_type : "faq"; $("ci-art").disabled = !!e;
    $("ci-titel").value = e ? e.title : ""; $("ci-text").value = e ? e.body : "";
    $("ci-von").value = (e && e.valid_from) || ""; $("ci-bis").value = (e && e.valid_until) || "";
    $("ci-sort").value = e ? e.sort_no : 10; $("ci-ki").checked = !!(e && e.ai_generated);
    $("ci-live").textContent = e && e.status === "published" ? "Speichern (bleibt veröffentlicht)" : "Veröffentlichen";
    $("ci-entwurf").textContent = e && e.status === "published" ? "Zurück zum Entwurf" : "Als Entwurf speichern";
    $("ci-meldung").textContent = "";
    $("ci-bereich").hidden = false; vorschau(); $("ci-maske-titel").focus();
  }
  function lade() {
    if (!db) return Promise.resolve();
    return db.from("cms_entries").select("id, entry_type, title, body, status, valid_from, valid_until, sort_no, ai_generated")
      .order("entry_type").order("sort_no").order("id").then(function (r) {
        if (r.error) { $("ci-status").textContent = "Inhalte laden nicht: " + fehlerText(r.error); return; }
        geladen = true;
        var tb = $("ci-zeilen"); tb.textContent = "";
        r.data.forEach(function (e) {
          var tr = el("tr"), th = el("th", e.title), td = el("td"), b = el("button", "Bearbeiten");
          th.scope = "row"; b.type = "button"; b.className = "button"; b.setAttribute("aria-label", e.title + " bearbeiten");
          b.addEventListener("click", function () { oeffne(e); });
          tr.appendChild(th); tr.appendChild(el("td", ART[e.entry_type], "Art")); tr.appendChild(el("td", ZUSTAND[cms.zustand(e)], "Status"));
          tr.appendChild(el("td", e.valid_from || e.valid_until ? (datum(e.valid_from) || "sofort") + " – " + (datum(e.valid_until) || "offen") : "unbegrenzt", "Zeitraum"));
          td.appendChild(b); tr.appendChild(td); tb.appendChild(tr);
        });
        $("ci-status").textContent = r.data.length + " Inhalte geladen.";
      });
  }
  function speichere(status) {
    var w = werte(); w.status = status;
    $("ci-live").disabled = $("ci-entwurf").disabled = true;
    db.rpc("cms_speichern", { p: w }).then(function (r) {
      $("ci-live").disabled = $("ci-entwurf").disabled = false;
      if (r.error) { $("ci-meldung").textContent = fehlerText(r.error); return; }
      w.id = r.data; oeffne(w);
      var z = cms.zustand(w);
      $("ci-meldung").textContent = z === "live" ? "Veröffentlicht. Auf der Startseite zu sehen." : z === "entwurf" ? "Als Entwurf gespeichert, nicht im Shop." : "Gespeichert, Status: " + ZUSTAND[z] + ".";
      lade();
    });
  }
  function start() {
    if (!$("panel-inhalte") || !cms) return;
    $("ci-neu").addEventListener("click", function () { oeffne(null); });
    $("ci-maske").addEventListener("input", vorschau);
    $("ci-maske").addEventListener("submit", function (ev) { ev.preventDefault(); speichere("published"); });
    $("ci-entwurf").addEventListener("click", function () { speichere("draft"); });
    ["click", "focus"].forEach(function (a) {
      $("tab-inhalte").addEventListener(a, function () { if (!geladen && $("tab-inhalte").getAttribute("aria-selected") === "true") lade(); });
    });
  }
  document.addEventListener("zapi:admin", function () { if (location.hash === "#inhalte") $("tab-inhalte").click(); });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
