/* Zapi! – Verwaltung, Reiter „Chatbot“ (seit 09.12.2026, Tag 53; Wunsch Projektinhaber: Schalter an/aus plus Bot-Statistik).
   Schalten nur über die Datenbankfunktion chat_schalten (nur Admin), Kennzahlen nur über chat_statistik (nur Admin, ohne Texte).
   Migration 20261209110000_chat_admin.sql. Fragen und Antworten zeigt die Seite nie (Aufgabe: Protokoll nur im Dashboard).
   Hauptschalter chat_settings.locked (nur SQL Editor) sperrt übergeordnet; dann zeigt der Reiter „vom Betreiber gesperrt“ ohne Knopf.
   Ausschalten wirkt sofort: Die Funktion chat antwortet „ausgeschaltet“, neu geladene Shopseiten zeigen keinen Chat-Knopf.
   Tag 54 (10.12.2026): Kosten heute/Monat mit Hochrechnung und Budget, je Gespräch, Cache-Tokens, teuerste Gespräche (ohne
   Nummer), Kosten je Regelfassung, Kontaktanfragen (chat_anfragen_liste/chat_anfrage_erledigt, nur Admin) mit
   „Antwort vorschlagen“ (Funktion chat, Modus vorschlag; nur wenn chat_settings.ki_vorschlag an ist) und „Per E-Mail
   antworten“ (öffnet das eigene Mailprogramm, kein Versanddienst). Gesendet wird nie automatisch.
   Alles per textContent, kein innerHTML. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var zahl = new Intl.NumberFormat("de-DE");
  var dollar = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 4, maximumFractionDigits: 4 });
  var datum = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium" });
  var zeit = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short" });
  var tage = 30, aktiv = null, bereit = false, laedt = false, nurOffen = true, kiVorschlag = false;

  function h(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function usd(x) { return dollar.format(Number(x) || 0) + " $"; }
  function ms(x) { return x === null || x === undefined ? "–" : zahl.format(Math.round(x / 100) / 10) + " s"; }
  function kpi(name, wert, grund) {
    var li = h("li", "db-kpi");
    li.appendChild(h("p", "db-kpi-name", name));
    li.appendChild(h("p", "db-kpi-wert", wert));
    if (grund) li.appendChild(h("p", "db-kpi-grund", grund));
    return li;
  }
  function zeile(zellen) {
    var tr = document.createElement("tr");
    zellen.forEach(function (z, i) {
      var c = h(i === 0 ? "th" : "td", "", z);
      if (i === 0) c.scope = "row";
      tr.appendChild(c);
    });
    return tr;
  }
  function beschrifte(tb) {
    var kopf = Array.prototype.map.call(tb.parentNode.querySelectorAll("thead th"), function (th) { return th.textContent.trim(); });
    Array.prototype.forEach.call(tb.rows, function (tr) { Array.prototype.forEach.call(tr.cells, function (c, i) { if (c.tagName === "TD") c.setAttribute("data-l", kopf[i]); }); });
  }

  function zeigeSchalter(an, seit, gesperrt) {
    aktiv = an;
    if (gesperrt) {
      $("chat-admin-zustand").textContent = "Der Chat ist vom Betreiber gesperrt (Hauptschalter in der Datenbank). Aufheben nur im SQL Editor: update public.chat_settings set locked = false;";
      $("chat-admin-knopf").hidden = true;
      return;
    }
    $("chat-admin-zustand").textContent = (an ? "Der Chat ist an." : "Der Chat ist aus: Im Shop erscheint kein Chat-Knopf.") +
      (seit ? " Zuletzt geändert: " + zeit.format(new Date(seit)) + "." : "");
    var k = $("chat-admin-knopf");
    k.hidden = false;
    k.textContent = an ? "Chat ausschalten" : "Chat einschalten";
    k.setAttribute("aria-describedby", "chat-admin-zustand");
  }

  function zeige(s) {
    zeigeSchalter(!!s.aktiv, s.geaendert_am, !!s.gesperrt);
    var st = s.status || {};
    var liste = $("chat-admin-kpis");
    liste.textContent = "";
    var fragen = Number(s.fragen) || 0;
    var budget = Number(s.budget_usd) || 0, monat = Number(s.kosten_monat_usd) || 0, hoch = Number(s.hochrechnung_monat_usd) || 0;
    var anteil = budget ? Math.round(hoch / budget * 100) : 0;
    [
      kpi("Fragen", zahl.format(fragen), zahl.format(s.gespraeche || 0) + " Gespräche"),
      kpi("Kosten", usd(s.kosten_usd), fragen ? "je Frage " + usd(Number(s.kosten_usd) / fragen) + ", je Gespräch " + usd(s.je_gespraech_usd) : "noch keine Fragen"),
      kpi("Kosten heute", usd(s.kosten_heute_usd), "Monat bisher " + usd(monat)),
      kpi("Hochrechnung Monat", usd(hoch), budget ? (anteil >= 80 ? "Achtung: " : "") + anteil + " % vom Budget " + usd(budget) : "kein Budget gesetzt"),
      kpi("Tokens", zahl.format((Number(s.tokens_ein) || 0) + (Number(s.tokens_aus) || 0)), zahl.format(s.tokens_ein || 0) + " ein, " + zahl.format(s.tokens_aus || 0) + " aus, " + zahl.format(s.tokens_cache_lesen || 0) + " aus dem Cache"),
      kpi("Antwortzeit", ms(s.latenz_mittel_ms), "Mittel; 95 % schneller als " + ms(s.latenz_p95_ms)),
      kpi("Beantwortet", zahl.format(st.ok || 0), zahl.format(st.abgeschnitten || 0) + " gekürzt, " + zahl.format(s.preisfehler || 0) + " Preis ersetzt"),
      kpi("Abgelehnt / Fehler", zahl.format((st.refusal || 0) + (st.fehler || 0)), zahl.format(st.refusal || 0) + " abgelehnt, " + zahl.format(st.fehler || 0) + " Fehler"),
      kpi("Verdacht", zahl.format(s.verdacht || 0), "mögliche Angriffsversuche (nur markiert)"),
      kpi("Heute", zahl.format(s.heute || 0), "Drossel: " + zahl.format(s.drossel_heute || 0) + " von 1.000; nicht eingelassen: " + zahl.format(s.abgelehnt_heute || 0)),
      kpi("Kontakt", zahl.format(s.anfragen_offen || 0), "offene Anfragen; Formular " + zahl.format(s.kontaktformular || 0) + "× angeboten")
    ].forEach(function (li) { liste.appendChild(li); });

    var tb = $("chat-admin-tage"); tb.textContent = "";
    (s.pro_tag || []).slice().reverse().forEach(function (t) {
      tb.appendChild(zeile([datum.format(new Date(t.tag + "T12:00:00")), zahl.format(t.fragen), usd(t.kosten_usd), zahl.format(t.tokens), zahl.format(t.probleme), zahl.format(t.verdacht)]));
    });
    if (!tb.rows.length) { var leer = zeile(["Keine Fragen in diesem Zeitraum."]); leer.cells[0].colSpan = 6; tb.appendChild(leer); }
    beschrifte(tb);
    var tv = $("chat-admin-versionen"); tv.textContent = "";
    (s.regelversionen || []).forEach(function (v) { tv.appendChild(zeile([v.version, v.model, zahl.format(v.fragen), usd(v.kosten_usd), usd(v.je_frage_usd)])); });
    if (!tv.rows.length) { var l2 = zeile(["–"]); l2.cells[0].colSpan = 5; tv.appendChild(l2); }
    beschrifte(tv);
    var tt = $("chat-admin-teuer"); tt.textContent = "";
    (s.teuerste_gespraeche || []).forEach(function (g) { tt.appendChild(zeile([datum.format(new Date(g.tag + "T12:00:00")), zahl.format(g.fragen), usd(g.kosten_usd)])); });
    if (!tt.rows.length) { var l3 = zeile(["–"]); l3.cells[0].colSpan = 3; tt.appendChild(l3); }
    beschrifte(tt);
    kiVorschlag = s.ki_vorschlag === true;
    $("chat-admin-vorschlag-info").textContent = kiVorschlag
      ? "KI-Antwortvorschlag ist an. Bis zum eigenen AV-Vertrag nur mit erfundenen Anfragen nutzen (Test). Der Entwurf geht maskiert an Anthropic (USA)."
      : "KI-Antwortvorschlag ist aus (Standard). Einschalten nur im SQL Editor.";
    $("chat-admin-einstellungen").textContent = "Einstellungen: Budget " + (budget ? usd(budget) : "–") + " je Monat; Chat erlaubt von " +
      (Array.isArray(s.herkunft) && s.herkunft.length ? s.herkunft.join(", ") : "–") + "; KI-Vorschlag " + (kiVorschlag ? "an" : "aus") + ".";
    ladeAnfragen();

    $("chat-admin-status").textContent = "Stand " + zeit.format(new Date()) + ", Zeitraum ab " + datum.format(new Date(s.von)) + ".";
  }

  // ---------- Kontaktanfragen (Tag 54) ----------
  function mailto(adresse, text) {
    return "mailto:" + encodeURIComponent(adresse) + "?subject=" + encodeURIComponent("Deine Anfrage bei Zapi! (Demo-Shop)") + "&body=" + encodeURIComponent(text || "");
  }
  function vorschlagHolen(id, feld, knopf, meldung) {
    var c = window.ZAPI_SUPABASE;
    knopf.disabled = true; meldung.textContent = "Entwurf wird erstellt …";
    window.ZapiDb.auth.getSession().then(function (r) {
      var token = r && r.data && r.data.session && r.data.session.access_token;
      if (!token || !c) throw new Error("login");
      return fetch(c.url + "/functions/v1/chat?forceFunctionRegion=eu-central-1", {
        method: "POST",
        headers: { "Content-Type": "application/json", "apikey": c.publishableKey, "Authorization": "Bearer " + token },
        body: JSON.stringify({ modus: "vorschlag", anfrage: id }),
        credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer"
      });
    }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); }).then(function (e) {
      knopf.disabled = false;
      if (e.ok && e.j.code === "ok" && typeof e.j.entwurf === "string") {
        feld.value = e.j.entwurf;
        feld.setAttribute("data-ai-generated", "true");
        meldung.textContent = "KI-Entwurf eingefügt. Bitte Fakten, Zusagen und Ton prüfen und bearbeiten, bevor du sendest.";
        feld.focus();
      } else {
        meldung.textContent = e.j && e.j.hinweis ? e.j.hinweis : "Kein Entwurf (KI-Vorschlag aus, Budget erreicht oder keine Verbindung).";
      }
    }).catch(function () { knopf.disabled = false; meldung.textContent = "Kein Entwurf (nicht angemeldet oder keine Verbindung)."; });
  }
  function anfrageEintrag(a) {
    var li = h("li", "chat-admin-anfrage");
    li.appendChild(h("p", "klein", zeit.format(new Date(a.eingang)) + " · " + (a.status === "erledigt" ? "erledigt" : "offen") + (a.email ? " · " + a.email : " · ohne E-Mail")));
    li.appendChild(h("p", "chat-admin-anliegen", a.anliegen));
    if (a.status !== "erledigt") {
      var n = String(a.id).slice(0, 8);
      var lab = h("label", "", "Antwort (Entwurf, wird nicht automatisch gesendet)");
      var feld = document.createElement("textarea");
      feld.id = "chat-antwort-" + n; lab.htmlFor = feld.id; feld.rows = 4; feld.maxLength = 2000;
      feld.addEventListener("input", function () { feld.removeAttribute("data-ai-generated"); });
      var meldung = h("p", "klein"); meldung.setAttribute("role", "status");
      var leiste = h("div", "chat-admin-anfrage-knoepfe");
      var kv = h("button", "button", "Antwort vorschlagen"); kv.type = "button"; kv.hidden = !kiVorschlag;
      kv.addEventListener("click", function () { vorschlagHolen(a.id, feld, kv, meldung); });
      leiste.appendChild(kv);
      if (a.email) {
        var km = h("a", "button", "Per E-Mail antworten");
        km.href = mailto(a.email, "");
        km.addEventListener("click", function () { km.href = mailto(a.email, feld.value); });
        feld.addEventListener("input", function () { km.href = mailto(a.email, feld.value); });
        leiste.appendChild(km);
      }
      var ke = h("button", "button", "Erledigt"); ke.type = "button";
      ke.addEventListener("click", function () {
        ke.disabled = true;
        window.ZapiDb.rpc("chat_anfrage_erledigt", { p_id: a.id }).then(function (r) {
          if (r.error) { ke.disabled = false; meldung.textContent = "Nicht gespeichert: " + (r.error.message || "Fehler"); return; }
          ladeAnfragen();
        }, function () { ke.disabled = false; meldung.textContent = "Nicht gespeichert (keine Verbindung)."; });
      });
      leiste.appendChild(ke);
      li.appendChild(lab); li.appendChild(feld); li.appendChild(leiste); li.appendChild(meldung);
    }
    return li;
  }
  function ladeAnfragen() {
    if (!bereit || !window.ZapiDb) return;
    var st = $("chat-admin-anfragen-status"), ul = $("chat-admin-anfragen");
    st.textContent = "Lade Anfragen …";
    window.ZapiDb.rpc("chat_anfragen_liste", { p_nur_offen: nurOffen }).then(function (r) {
      if (r.error) { st.textContent = "Anfragen nicht geladen: " + (r.error.message || "Fehler"); return; }
      ul.textContent = "";
      (r.data || []).forEach(function (a) { ul.appendChild(anfrageEintrag(a)); });
      st.textContent = (r.data || []).length ? zahl.format(r.data.length) + (nurOffen ? " offene Anfragen." : " Anfragen.") : (nurOffen ? "Keine offenen Anfragen." : "Keine Anfragen.");
    }, function () { st.textContent = "Anfragen nicht geladen (keine Verbindung)."; });
  }

  function lade() {
    if (!bereit || laedt || !window.ZapiDb) return;
    laedt = true;
    $("chat-admin-status").textContent = "Lade Kennzahlen …";
    window.ZapiDb.rpc("chat_statistik", { p_tage: tage }).then(function (r) {
      laedt = false;
      if (r.error) {
        $("chat-admin-status").textContent = /chat_statistik/.test(r.error.message || "") || r.error.code === "PGRST202"
          ? "Die Kennzahlen fehlen noch: Migrationen 20261209110000_chat_admin.sql und 20261210110000_chat_schaerfen.sql im SQL Editor ausführen."
          : "Kennzahlen nicht geladen: " + (r.error.message || "Fehler");
        return;
      }
      zeige(r.data || {});
    }, function () { laedt = false; $("chat-admin-status").textContent = "Kennzahlen nicht geladen (keine Verbindung)."; });
  }

  function schalte() {
    if (aktiv === null) return;
    var neu = !aktiv, k = $("chat-admin-knopf");
    k.disabled = true;
    window.ZapiDb.rpc("chat_schalten", { p_aktiv: neu }).then(function (r) {
      k.disabled = false;
      if (r.error) { $("chat-admin-zustand").textContent = "Schalten ging nicht: " + (r.error.message || "Fehler"); lade(); return; }
      zeigeSchalter(r.data === true, new Date().toISOString());
      lade();
    }, function () { k.disabled = false; $("chat-admin-zustand").textContent = "Schalten ging nicht (keine Verbindung)."; });
  }

  function start() {
    if (!$("panel-chat")) return;
    $("chat-admin-knopf").addEventListener("click", schalte);
    $("chat-admin-neu").addEventListener("click", lade);
    $("chat-admin-nur-offen").addEventListener("click", function () {
      nurOffen = !nurOffen; this.setAttribute("aria-pressed", nurOffen ? "true" : "false"); ladeAnfragen();
    });
    $("chat-admin-zeit").addEventListener("click", function (e) {
      var b = e.target.closest("[data-tage]"); if (!b) return;
      tage = Number(b.getAttribute("data-tage"));
      Array.prototype.forEach.call($("chat-admin-zeit").querySelectorAll("[data-tage]"), function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
      lade();
    });
    $("tab-chat").addEventListener("click", lade);
    $("tab-chat").addEventListener("focus", function () { if ($("tab-chat").getAttribute("aria-selected") === "true") lade(); });
  }
  document.addEventListener("zapi:admin", function () {
    bereit = true;
    if (location.hash === "#chat") $("tab-chat").click();
    else if ($("tab-chat") && $("tab-chat").getAttribute("aria-selected") === "true") lade();
  });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
