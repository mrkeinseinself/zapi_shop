/* Zapi! – Chatfenster „Frag Zapi!“ (Tag 53, 09.12.2026). Regeln: chatbot/chatbot-regeln.md, Anleitung: chatbot/LIESMICH.md.
   - Knopf unten rechts öffnet das Fenster. Vor der ersten Frage steht der KI-Hinweis (Art. 50 KI-VO, Datenschutz).
   - Fragen gehen an die eigene Supabase-Funktion „chat“ (Frankfurt), die fragt Claude. Kein fremder Server im Browser.
   - Verlauf nur im Speicher dieser Seite: nichts in localStorage, sessionStorage oder Cookies. Neu laden = neues Gespräch.
   - Gesprächs-ID ist eine Zufallszahl je Seitenaufruf. Seitenpfad nur nach Ja zur Statistik.
   - Alle Texte nur per textContent (kein HTML aus Antworten).
   - KI-Antworten tragen data-ai-generated="true" mit Modell und Regelversion (Art. 50 Abs. 2 KI-VO, maschinenlesbar);
     feste Texte (Begrüßung, Fehler) tragen data-ai-generated="false".
   - Nennt eine Antwort Preise, folgt ein Link zur Produktseite als maßgebliche Angabe (Rechtsprüfung 10.12.2026 Nr. 15).
     Die Funktion schickt nur Kennungen (champignon, salami, box, party, alle), die Adressen stehen hier fest.
   - Solange das Einwilligungsbanner offen ist, bleibt der Knopf verborgen (verdeckt nichts).
   - Im Admin ausgeschaltet (rpc chat_status = false): kein Knopf, kein Fenster.
   - Kontaktformular (Kurs Tag 54): erscheint, wenn die Funktion aktion = "kontaktformular" meldet. Nur Anliegen (Pflicht)
     und E-Mail (freiwillig), Demo-Hinweis, Zweck, Löschfrist und Link zur Datenschutzerklärung. Geht direkt an die eigene
     Datenbank (rpc chat_anfrage_senden), nie an Claude.
   - Bedienung: Tab, Enter sendet, Umschalt+Enter neue Zeile, Esc schließt und bringt den Fokus zum Knopf zurück. */
(function () {
  "use strict";

  var MAX = 500;            // Zeichen je Frage (wie in der Funktion)
  var VERLAUF = 8;          // frühere Nachrichten, die mitgehen (4 Fragen + 4 Antworten); plus neue Frage = 9 ≤ 10
  var TEXT = {
    titel: "Frag Zapi!",
    untertitel: "KI-Assistent",
    hinweis: "Du chattest mit einer KI, nicht mit einem Menschen. Antworten können Fehler enthalten; es gelten die Angaben im Shop. " +
      "Zapi! ist ein Demo-Shop: keine echten Bestellungen. Bitte keine Namen, Adressen oder Gesundheitsangaben eingeben. " +
      "Deine Fragen gehen zur Beantwortung an Anthropic (USA). Wir speichern Kennzahlen wie Anzahl und Kosten; den Text nur bei Auffälligkeiten (z. B. Fehler, Missbrauch), ohne persönliche Angaben, 30 Tage lang.",
    hinweisLink: "Mehr dazu in der Datenschutzerklärung.",
    begruessung: "Hunger? Ich bin der KI-Assistent von Zapi! und helf dir bei Fragen zu Zapis, Automaten und Versand.",
    schnell: ["Wo stehen eure Automaten?", "Was kostet der Versand?", "Wie funktioniert Abholen?"],
    zuLang: "Höchstens 500 Zeichen, bitte kürzer fassen.",
    fehler: "Darauf kann ich nicht antworten. Versuch es gleich noch mal.",
    formTitel: "Kontakt zum Zapi!-Team",
    formHinweis: "Demo-Shop: bitte keine echten Daten eingeben. Wir nutzen deine Angaben nur, um dir zu antworten, und löschen sie 30 Tage nach Erledigung, unbearbeitet nach 90 Tagen. Dein Chatverlauf wird nicht mitgeschickt.",
    formAnliegen: "Dein Anliegen (Pflicht)",
    formEmail: "E-Mail für die Antwort (freiwillig)",
    formSenden: "Anfrage senden",
    formDanke: "Danke! Deine Anfrage ist bei uns. Kleiner Hinweis: Zapi! ist ein Demo-Shop, eine Antwort kann dauern.",
    formFehler: "Senden hat nicht geklappt. Prüf deine Angaben oder versuch es später noch mal.",
    formKurz: "Bitte beschreib dein Anliegen in mindestens 5 Zeichen.",
    formMail: "Diese E-Mail-Adresse sieht nicht richtig aus.",
    nichtEingerichtet: "Der Chat ist noch nicht eingerichtet.",
    tippt: "Zapi tippt …",
    quelle: "Maßgeblich sind die Angaben auf der Produktseite: "
  };
  // Produktseiten seit 10.12.2026 aus der Vorlage produkt.html?id=…; neue Produkte kennt der Katalog (ZapiDaten)
  var SEITEN = {
    champignon: ["produkt.html?id=champignon", "Zapi! Champignon"],
    salami: ["produkt.html?id=salami", "Zapi! Salami"],
    box: ["produkt.html?id=box", "Zapi! Box"],
    party: ["produkt.html?id=party", "Zapi! Party"],
    alle: ["index.html#produkte", "Alle Zapis und Preise"]
  };
  function seiteVon(id) {
    if (Object.prototype.hasOwnProperty.call(SEITEN, id)) return SEITEN[id];
    var p = window.ZapiDaten && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(id) && window.ZapiDaten.produkt(id);
    return p ? ["produkt.html?id=" + encodeURIComponent(p.id), p.name] : null;
  }

  var eigenesSkript = document.currentScript && document.currentScript.getAttribute("src");
  var basis = eigenesSkript ? eigenesSkript.replace(/js\/chat-widget\.js(\?.*)?$/, "") : "";

  function h(tag, attrs, kinder) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else e.setAttribute(k, v === true ? "" : String(v));
    });
    (kinder || []).forEach(function (c) { if (c) e.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return e;
  }
  function zufallsId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    var b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    var x = Array.prototype.map.call(b, function (n) { return (n + 256).toString(16).slice(1); }).join("");
    return x.slice(0, 8) + "-" + x.slice(8, 12) + "-" + x.slice(12, 16) + "-" + x.slice(16, 20) + "-" + x.slice(20);
  }

  var gespraech = zufallsId();
  var verlauf = [];          // {rolle, text, sig} – nur bestätigte Paare aus Frage und signierter Antwort
  var wartet = false;
  var knopf, fenster, log, feld, zaehler, senden, schnellReihe, status;

  function adresse() {
    var c = window.ZAPI_SUPABASE;
    if (!c || !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(c.url || "") || !c.publishableKey) return null;
    return { url: c.url + "/functions/v1/chat?forceFunctionRegion=eu-central-1", key: c.publishableKey };
  }
  function seitenpfad() {
    // Nur mit Ja zur Statistik (Entscheidung R1), nur der Pfad ohne Abfrage und Anker
    if (!(window.ZapiEinwilligung && window.ZapiEinwilligung.statistik())) return null;
    var p = location.pathname;
    return /^\/[A-Za-z0-9\/_.-]{0,120}$/.test(p) && p.indexOf("..") < 0 ? p : null;
  }

  function nachricht(rolle, text, ki) {
    var p = h("p", { class: "chat-nachricht chat-" + rolle }, [
      h("span", { class: "unsichtbar", text: rolle === "kunde" ? "Du: " : "Zapi: " }),
      text
    ]);
    if (rolle === "zapi") {
      p.setAttribute("data-ai-generated", ki && ki.ai_generated === true ? "true" : "false");
      if (ki && ki.ai_generated === true) {
        if (typeof ki.modell === "string") p.setAttribute("data-ai-model", ki.modell.slice(0, 60));
        if (typeof ki.regel_version === "string") p.setAttribute("data-ai-rules", ki.regel_version.slice(0, 30));
      }
    }
    log.appendChild(p);
    log.scrollTop = log.scrollHeight;
    return p;
  }

  function quellen(ids) {
    if (!Array.isArray(ids)) return;
    var links = ids.filter(function (id) { return !!seiteVon(id); }).slice(0, 4);
    if (!links.length) return;
    var kinder = [TEXT.quelle];
    links.forEach(function (id, i) {
      if (i) kinder.push(", ");
      var z = seiteVon(id);
      kinder.push(h("a", { href: basis + z[0], text: z[1] }));
    });
    log.appendChild(h("p", { class: "chat-quelle", "data-ai-generated": "false" }, kinder));
    log.scrollTop = log.scrollHeight;
  }

  var formOffen = null;
  function kontaktformular() {
    if (formOffen && formOffen.isConnected) return;   // nur ein Formular; Fokus bleibt, wo er ist (keine überraschende Fokusänderung)
    var c = window.ZAPI_SUPABASE;
    var n = Date.now().toString(36);
    var anliegen = h("textarea", { id: "kf-anliegen-" + n, rows: "3", maxlength: "1000", required: true, autocomplete: "off" });
    var email = h("input", { id: "kf-email-" + n, type: "email", maxlength: "254", autocomplete: "email", inputmode: "email" });
    var meldung = h("p", { class: "chat-kontakt-meldung", role: "status" });
    var knopfSenden = h("button", { type: "submit", class: "button", text: TEXT.formSenden });
    var hinweisId = "kf-hinweis-" + n;
    var f = h("form", { class: "chat-kontakt", "aria-labelledby": "kf-titel-" + n, novalidate: true }, [
      h("h3", { id: "kf-titel-" + n, text: TEXT.formTitel }),
      h("p", { id: hinweisId, class: "chat-kontakt-hinweis", "data-ai-generated": "false" }, [TEXT.formHinweis + " ",
        h("a", { href: basis + "datenschutz.html#chat-kontakt", text: "Datenschutz" })]),
      h("label", { for: anliegen.id, text: TEXT.formAnliegen }), anliegen,
      h("label", { for: email.id, text: TEXT.formEmail }), email,
      knopfSenden, meldung
    ]);
    anliegen.setAttribute("aria-describedby", hinweisId);
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var a = anliegen.value.trim(), m = email.value.trim();
      anliegen.removeAttribute("aria-invalid"); email.removeAttribute("aria-invalid");
      if (a.length < 5) { meldung.textContent = TEXT.formKurz; anliegen.setAttribute("aria-invalid", "true"); anliegen.focus(); return; }
      if (m && !/^[^@\s]+@[^@\s]+\.[A-Za-z]{2,}$/.test(m)) { meldung.textContent = TEXT.formMail; email.setAttribute("aria-invalid", "true"); email.focus(); return; }
      var ziel = adresse();
      if (!ziel) { meldung.textContent = TEXT.formFehler; return; }
      knopfSenden.disabled = true; meldung.textContent = "";
      // Seit 10.12.2026 über die Edge Function chat (Grenze je Anschluss), nicht mehr direkt an die Datenbank
      fetch(ziel.url, {
        method: "POST", headers: { "Content-Type": "application/json", "apikey": ziel.key },
        body: JSON.stringify({ modus: "kontakt", anliegen: a, email: m || null }),
        credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer"
      }).then(function (r) {
        if (r.status === 429) return r.json().catch(function () { return {}; }).then(function (d) {
          meldung.textContent = (d && typeof d.antwort === "string") ? d.antwort : TEXT.formFehler; knopfSenden.disabled = false;
        });
        if (!r.ok) throw new Error("status " + r.status);
        f.replaceChildren(h("p", { class: "chat-kontakt-danke", role: "status", "data-ai-generated": "false", text: TEXT.formDanke }));
        formOffen = null;
      }).catch(function () {
        meldung.textContent = TEXT.formFehler; knopfSenden.disabled = false;
      });
    });
    log.appendChild(f);
    formOffen = f;
    log.scrollTop = log.scrollHeight;
  }

  function zaehle() {
    var n = feld.value.length;
    zaehler.textContent = n + " / " + MAX;
    zaehler.classList.toggle("chat-zaehler-voll", n >= MAX);
  }

  function frage(text) {
    text = String(text || "").trim();
    if (!text || wartet) return;
    if (text.length > MAX) { nachricht("zapi", TEXT.zuLang); return; }
    var ziel = adresse();
    nachricht("kunde", text);
    feld.value = ""; zaehle();
    if (schnellReihe) { schnellReihe.remove(); schnellReihe = null; }
    if (!ziel) { nachricht("zapi", TEXT.nichtEingerichtet); return; }

    var mit = verlauf.slice(-VERLAUF).concat([{ rolle: "user", text: text }]);
    wartet = true; senden.disabled = true; status.textContent = TEXT.tippt;
    fetch(ziel.url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "apikey": ziel.key },
      body: JSON.stringify({ gespraech: gespraech, nachrichten: mit, seite: seitenpfad() }),
      credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer"
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; });
    }).then(function (e) {
      var antwort = e.j && typeof e.j.antwort === "string" && e.j.antwort ? e.j.antwort : TEXT.fehler;
      nachricht("zapi", antwort, e.j);
      quellen(e.j && e.j.produkte);
      if (e.j && e.j.aktion === "kontaktformular") kontaktformular();
      if (e.ok && e.j.code === "ok" && typeof e.j.sig === "string") {
        verlauf.push({ rolle: "user", text: text }, { rolle: "assistant", text: antwort, sig: e.j.sig });
      }
    }).catch(function () {
      nachricht("zapi", TEXT.fehler);
    }).then(function () {
      wartet = false; senden.disabled = false; status.textContent = "";
    });
  }

  function oeffne() {
    fenster.hidden = false;
    knopf.setAttribute("aria-expanded", "true");
    knopf.hidden = true;
    feld.focus();
  }
  function schliesse() {
    fenster.hidden = true;
    knopf.setAttribute("aria-expanded", "false");
    setze(knopf, bannerOffen());
    if (!knopf.hidden) knopf.focus();
  }
  function bannerOffen() {
    var b = document.querySelector("section.einwilligung");
    return !!(b && !b.hidden);
  }
  function setze(el, wert) { if (el.hidden !== wert) el.hidden = wert; } // nur bei Änderung, sonst meldet der Beobachter sich selbst
  function bannerPruefen() {
    var offen = bannerOffen();
    if (offen && !fenster.hidden) { setze(fenster, true); knopf.setAttribute("aria-expanded", "false"); }
    setze(knopf, offen || !fenster.hidden);
  }

  function baue() {
    knopf = h("button", { type: "button", class: "button chat-knopf", "aria-expanded": "false", "aria-controls": "chat-fenster", text: TEXT.titel });
    var titel = h("h2", { id: "chat-titel", text: TEXT.titel });
    var zu = h("button", { type: "button", class: "chat-zu", "aria-label": "Chat schließen", text: "×" });
    var hinweisLink = h("a", { href: basis + "datenschutz.html#chat-assistent", text: TEXT.hinweisLink });
    log = h("div", { class: "chat-log", role: "log", "aria-live": "polite", "aria-relevant": "additions", tabindex: "0", "aria-label": "Gesprächsverlauf" });
    log.appendChild(h("p", { class: "chat-hinweis", id: "chat-hinweis" }, [h("strong", { text: "KI-Hinweis: " }), TEXT.hinweis + " ", hinweisLink]));
    nachricht("zapi", TEXT.begruessung);
    schnellReihe = h("div", { class: "chat-schnell", role: "group", "aria-label": "Beispielfragen" },
      TEXT.schnell.map(function (t) { return h("button", { type: "button", class: "chat-schnell-knopf", text: t }); }));
    schnellReihe.addEventListener("click", function (e) { var b = e.target.closest("button"); if (b) frage(b.textContent); });
    log.appendChild(schnellReihe);

    feld = h("textarea", { id: "chat-feld", rows: "2", maxlength: String(MAX), "aria-describedby": "chat-zaehler chat-hinweis", autocomplete: "off" });
    zaehler = h("span", { id: "chat-zaehler", class: "chat-zaehler" });
    senden = h("button", { type: "submit", class: "button chat-senden", text: "Senden" });
    status = h("p", { class: "chat-status", role: "status" });
    var form = h("form", { class: "chat-form" }, [
      h("label", { for: "chat-feld", text: "Deine Frage" }),
      feld,
      h("div", { class: "chat-form-zeile" }, [zaehler, senden])
    ]);
    form.addEventListener("submit", function (e) { e.preventDefault(); frage(feld.value); });
    feld.addEventListener("input", zaehle);
    feld.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); frage(feld.value); }
    });

    fenster = h("section", { id: "chat-fenster", class: "chat-fenster", role: "dialog", "aria-modal": "false", "aria-labelledby": "chat-titel", "aria-describedby": "chat-hinweis", hidden: true }, [
      h("div", { class: "chat-kopf" }, [h("div", {}, [titel, h("p", { class: "chat-untertitel", text: TEXT.untertitel })]), zu]),
      log, status, form
    ]);
    fenster.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.preventDefault(); schliesse(); } });
    zu.addEventListener("click", schliesse);
    knopf.addEventListener("click", oeffne);
    zaehle();

    document.body.appendChild(fenster);
    document.body.appendChild(knopf);
    document.body.classList.add("hat-chat");

    // Banner offen → Knopf weg; Banner zu → Knopf wieder da
    document.addEventListener("zapi:einwilligung", function () { setTimeout(bannerPruefen, 0); });
    new MutationObserver(bannerPruefen).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["hidden"], childList: true });
    bannerPruefen();
  }

  // Schalter im Admin (Reiter „Chatbot“): Ist der Chat aus, erscheint kein Knopf. Ist die Datenbank nicht erreichbar,
  // erscheint der Knopf trotzdem; die Funktion antwortet dann selbst mit „ausgeschaltet“ oder „nicht verfügbar“.
  function start() {
    var c = window.ZAPI_SUPABASE;
    if (!adresse()) { baue(); return; }
    fetch(c.url + "/rest/v1/rpc/chat_status", {
      method: "POST", headers: { "Content-Type": "application/json", "apikey": c.publishableKey }, body: "{}",
      credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer"
    }).then(function (r) { return r.ok ? r.json() : true; }, function () { return true; })
      .then(function (an) { if (an !== false) baue(); }, function () { baue(); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
