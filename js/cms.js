/* Zapi! – CMS-Inhalte (seit 14.12.2026, Migration 20261214100000_cms.sql): Aktionsbanner und FAQ auf der Startseite.
   Die Datenbank liefert nur Veröffentlichtes im gültigen Zeitraum (für Admins filtert diese Datei nach).
   Kleines Markdown: Absätze, „- “ Listen, **fett**, *kursiv*, [Text](seite.html). Nur textContent/createElement, kein innerHTML. */
(function () {
  "use strict";
  var ZIEL = /^(#[a-z0-9-]+|[a-z0-9-]+\.html(\?[a-z0-9=&-]+)?(#[a-z0-9-]+)?)$/;

  function zeile(text, ziel) {
    var muster = /\*\*([^*]+)\*\*|\*([^*]+)\*|\[([^\][]+)\]\(([^()\s]+)\)/g, pos = 0, m, e;
    while ((m = muster.exec(text))) {
      ziel.appendChild(document.createTextNode(text.slice(pos, m.index)));
      if (m[3] && !ZIEL.test(m[4])) e = document.createTextNode(m[3]);
      else {
        e = document.createElement(m[1] ? "strong" : m[2] ? "em" : "a");
        e.textContent = m[1] || m[2] || m[3];
        if (m[3]) e.setAttribute("href", m[4]);
      }
      ziel.appendChild(e);
      pos = muster.lastIndex;
    }
    ziel.appendChild(document.createTextNode(text.slice(pos)));
  }
  function markdown(text) {
    var f = document.createDocumentFragment(), block = null;
    String(text || "").split(/\r?\n/).forEach(function (z) {
      var punkt = /^\s*[-*]\s+(.*)$/.exec(z), art = punkt ? "UL" : "P";
      if (!z.trim()) { block = null; return; }
      if (!block || block.tagName !== art) { block = document.createElement(art); f.appendChild(block); }
      else if (!punkt) block.appendChild(document.createElement("br"));
      if (punkt) { var li = document.createElement("li"); zeile(punkt[1], li); block.appendChild(li); }
      else zeile(z.trim(), block);
    });
    return f;
  }
  function heute() { return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date()); }
  // entwurf | geplant | abgelaufen | live
  function zustand(e) {
    var h = heute();
    if (e.status !== "published") return "entwurf";
    if (e.valid_from && e.valid_from > h) return "geplant";
    if (e.valid_until && e.valid_until < h) return "abgelaufen";
    return "live";
  }
  function ki(e, ziel) {
    if (!e.ai_generated) return;
    var p = document.createElement("p");
    p.className = "klein cms-ki"; p.textContent = "Text mit KI erstellt";
    ziel.appendChild(p);
  }
  function faqEintrag(e) {
    var d = document.createElement("details"), s = document.createElement("summary"), i = document.createElement("div");
    d.className = "extras-details cms-faq"; s.textContent = e.title; i.className = "cms-text";
    i.appendChild(markdown(e.body)); ki(e, i);
    d.appendChild(s); d.appendChild(i);
    return d;
  }
  function bannerEintrag(e) {
    var b = document.createElement("div"), h = document.createElement("h2");
    b.className = "cms-banner cms-text"; h.textContent = e.title;
    b.appendChild(h); b.appendChild(markdown(e.body)); ki(e, b);
    return b;
  }
  window.ZapiCms = { zustand: zustand, faq: faqEintrag, banner: bannerEintrag };

  function start() {
    var faq = document.getElementById("faq"), banner = document.getElementById("aktuelles"), db = window.ZapiDb;
    if (!faq || !banner || !db) return;
    db.from("cms_entries").select("id, entry_type, title, body, status, valid_from, valid_until, sort_no, ai_generated")
      .order("sort_no").order("id").then(function (r) {
        if (r.error) return;   // ohne Antwort bleibt der Shop, wie er ist
        var live = (r.data || []).filter(function (e) { return zustand(e) === "live"; });
        var fragen = live.filter(function (e) { return e.entry_type === "faq"; });
        var b = live.filter(function (e) { return e.entry_type === "banner"; })[0];   // höchstens ein Banner
        document.getElementById("faq-liste").textContent = "";   // feste Fassung (vorab-html.mjs) durch die aktuelle ersetzen
        faq.hidden = document.getElementById("faq-link").hidden = !fragen.length;
        if (b) { banner.firstElementChild.appendChild(bannerEintrag(b)); banner.hidden = false; }
        if (fragen.length) {
          fragen.forEach(function (e) { document.getElementById("faq-liste").appendChild(faqEintrag(e)); });
          if (location.hash === "#faq") faq.scrollIntoView();
        }
      }, function () {});
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
