/* Zapi! – Konto-Seite (seit 02.12.2026): Registrieren, Anmelden, Mein Konto mit Supabase Auth.
   Passwörter gehen nur an Supabase Auth; gespeichert wird im Browser nur die Sitzung (supabase-js, localStorage).
   Das Profil legt die Datenbank selbst an (Trigger handle_new_user); die Rolle setzt nur der Betreiber im SQL Editor.
   Ändern darf man nur Name und Adresse – das erzwingt die Datenbank (Spaltenrechte und RLS), nicht diese Datei.
   Alles aus der Datenbank wird nur als Text eingesetzt (textContent). */
(function () {
  "use strict";

  var db = window.ZapiDb;
  var $ = function (id) { return document.getElementById(id); };
  var nutzer = null;

  /* ---------- Fehlermeldungen auf Deutsch ---------- */
  var TEXTE = {
    invalid_credentials: "E-Mail oder Passwort stimmt nicht.",
    user_already_exists: "Mit dieser E-Mail gibt es schon ein Konto. Melde dich links an.",
    email_exists: "Mit dieser E-Mail gibt es schon ein Konto. Melde dich links an.",
    weak_password: "Das Passwort ist zu schwach. Nimm mindestens 8 Zeichen.",
    email_address_invalid: "Diese E-Mail-Adresse nimmt der Shop nicht an. Prüf sie bitte.",
    validation_failed: "Bitte prüf deine Eingaben.",
    over_request_rate_limit: "Zu viele Versuche. Warte kurz und probier es dann noch einmal.",
    over_email_send_rate_limit: "Zu viele Versuche. Warte kurz und probier es dann noch einmal.",
    signup_disabled: "Registrieren ist gerade abgeschaltet.",
    email_not_confirmed: "Bitte bestätige zuerst deine E-Mail-Adresse.",
    session_not_found: "Du bist nicht mehr angemeldet. Melde dich bitte neu an."
  };
  function deutsch(fehler) {
    if (!fehler) return "Das hat nicht geklappt. Bitte versuch es noch einmal.";
    if (fehler.code && TEXTE[fehler.code]) return TEXTE[fehler.code];
    if (fehler.name === "AuthRetryableFetchError" || /fetch|network/i.test(fehler.message || "")) {
      return "Keine Verbindung zum Shop. Prüf dein Internet und versuch es gleich noch einmal.";
    }
    if (fehler.code === "42501") return "Das darfst du nicht ändern.";
    if (fehler.code === "23514") return "Ein Feld passt nicht (z. B. PLZ mit 5 Ziffern, Adresse ganz oder gar nicht).";
    return "Das hat nicht geklappt. Bitte versuch es noch einmal.";
  }

  /* ---------- Formular-Hilfen ---------- */
  function zeigeFehler(form, liste) {
    var box = form.querySelector(".formular-fehler");
    form.querySelectorAll("[aria-invalid]").forEach(function (f) { f.removeAttribute("aria-invalid"); });
    if (!liste.length) { box.hidden = true; box.textContent = ""; return; }
    box.textContent = "";
    var ul = document.createElement("ul");
    liste.forEach(function (e) {
      var li = document.createElement("li");
      li.textContent = e.text;
      ul.appendChild(li);
      if (e.feld) e.feld.setAttribute("aria-invalid", "true");
    });
    box.appendChild(ul);
    box.hidden = false;
    box.focus();
  }
  function beschaeftigt(form, an) {
    var k = form.querySelector('button[type="submit"]');
    if (!k) return;
    k.disabled = an;
    if (an) { k.dataset.text = k.textContent; k.textContent = "Moment …"; }
    else if (k.dataset.text) { k.textContent = k.dataset.text; }
  }
  function wert(form, name) { return (form.elements[name].value || "").trim(); }
  function emailOk(s) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s); }
  function meldung(text) { $("konto-meldung").textContent = text; }

  /* ---------- Anzeige je nach Anmeldung ---------- */
  function zeigeBereich() {
    $("konto-laden").hidden = true;
    $("bereich-gast").hidden = !!nutzer;
    $("bereich-konto").hidden = !nutzer;
    $("konto-titel").textContent = nutzer ? "Mein Konto" : "Dein Konto";
    document.title = (nutzer ? "Mein Konto" : "Anmelden") + " (Demo-Shop)";
  }

  function ladeProfil() {
    var gast = !!nutzer.is_anonymous;
    $("gast-hinweis").hidden = !gast;
    $("konto-formulare").hidden = gast;   // Gäste ändern kein Profil (die Datenbank verbietet es ohnehin)
    if (gast) { $("konto-hallo").textContent = "Hallo Gast! Schön, dass du da bist."; return Promise.resolve(); }
    $("zeige-email").textContent = nutzer.email || "";
    return db.from("profiles").select("first_name, last_name, street, postal_code, city").eq("id", nutzer.id).maybeSingle()
      .then(function (r) {
        if (r.error || !r.data) { meldung("Dein Profil lädt gerade nicht. Bitte lade die Seite neu."); return; }
        var p = r.data;
        var name = [p.first_name, p.last_name].filter(Boolean).join(" ");
        $("zeige-name").textContent = name || "noch nicht eingetragen";
        $("konto-hallo").textContent = p.first_name ? "Hallo " + p.first_name + "! Schön, dass du da bist." : "Hallo! Trag gern noch deinen Namen ein.";
        var fn = $("form-name"), fa = $("form-adresse");
        fn.elements.vorname.value = p.first_name || "";
        fn.elements.nachname.value = p.last_name || "";
        fa.elements.strasse.value = p.street || "";
        fa.elements.plz.value = p.postal_code || "";
        fa.elements.ort.value = p.city || "";
      });
  }

  /* ---------- Meine Bestellungen (RLS: nur eigene) ---------- */
  var STATUS = { received: "Eingegangen", completed: "Abgeschlossen", cancelled: "Storniert" };
  var euro = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
  var zeit = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short" });
  var tag = new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" });
  function ladeBestellungen() {
    var ziel = $("bestell-liste");
    return db.from("orders")
      .select("id, created_at, fulfillment_type, status, total_cents, pickup_location, pickup_at, pickup_code, city, ship_on, order_items(product_name, quantity)")
      .order("created_at", { ascending: false }).limit(20)
      .then(function (r) {
        ziel.textContent = "";
        if (r.error) { ziel.appendChild(el("p", "Deine Bestellungen laden gerade nicht.", "klein")); return; }
        if (!r.data.length) { ziel.appendChild(el("p", "Noch keine Bestellung. Zeit für einen Zapi!", "klein")); return; }
        var ul = el("ul", null, "bestell-liste");
        r.data.forEach(function (b) {
          var li = el("li", null, "konto-box");
          li.appendChild(el("h3", "Nr. " + b.id + " · " + (b.fulfillment_type === "pickup" ? "Abholung" : "Lieferung") + " · " + (STATUS[b.status] || b.status)));
          li.appendChild(el("p", (b.order_items || []).map(function (i) { return i.quantity + " × " + i.product_name; }).join(", ")));
          var info = b.fulfillment_type === "pickup"
            ? b.pickup_location + ", " + zeit.format(new Date(b.pickup_at)) + " Uhr · Demo-PIN " + b.pickup_code
            : "Lieferung nach " + b.city + ", Versand am " + tag.format(new Date(b.ship_on + "T12:00:00"));
          li.appendChild(el("p", info, "klein"));
          li.appendChild(el("p", "Summe " + euro.format(b.total_cents / 100) + " · bestellt am " + zeit.format(new Date(b.created_at)), "klein"));
          ul.appendChild(li);
        });
        ziel.appendChild(ul);
      });
  }
  function el(tagName, text, klasse) {
    var e = document.createElement(tagName);
    if (text !== null && text !== undefined) e.textContent = text;
    if (klasse) e.className = klasse;
    return e;
  }

  // Speichern und prüfen, ob die Datenbank wirklich genau eine Zeile geändert hat
  function speichere(form, aenderung, erfolg) {
    beschaeftigt(form, true);
    return db.from("profiles").update(aenderung).eq("id", nutzer.id).select("id").then(function (r) {
      beschaeftigt(form, false);
      if (r.error) { zeigeFehler(form, [{ text: deutsch(r.error) }]); return; }
      if (!r.data || r.data.length !== 1) { zeigeFehler(form, [{ text: "Nicht gespeichert: Die Datenbank hat keine Zeile geändert. Melde dich bitte neu an." }]); return; }
      zeigeFehler(form, []);
      meldung(erfolg);
      return ladeProfil();
    });
  }

  /* ---------- Formulare ---------- */
  function anmelden(e) {
    e.preventDefault();
    var f = e.target, email = wert(f, "email"), pw = f.elements.passwort.value, fehler = [];
    if (!emailOk(email)) fehler.push({ text: "Gib deine E-Mail-Adresse ein.", feld: f.elements.email });
    if (!pw) fehler.push({ text: "Gib dein Passwort ein.", feld: f.elements.passwort });
    if (fehler.length) { zeigeFehler(f, fehler); return; }
    beschaeftigt(f, true);
    db.auth.signInWithPassword({ email: email, password: pw }).then(function (r) {
      beschaeftigt(f, false);
      if (r.error) { zeigeFehler(f, [{ text: deutsch(r.error) }]); return; }
      f.reset();
      zeigeFehler(f, []);
      // Weiter über onAuthStateChange
    });
  }

  function registrieren(e) {
    e.preventDefault();
    var f = e.target, vn = wert(f, "vorname"), nn = wert(f, "nachname"), email = wert(f, "email"), pw = f.elements.passwort.value, fehler = [];
    if (!vn) fehler.push({ text: "Gib deinen Vornamen ein.", feld: f.elements.vorname });
    if (!nn) fehler.push({ text: "Gib deinen Nachnamen ein.", feld: f.elements.nachname });
    if (!emailOk(email)) fehler.push({ text: "Gib eine gültige E-Mail-Adresse ein.", feld: f.elements.email });
    if (pw.length < 8) fehler.push({ text: "Dein Passwort braucht mindestens 8 Zeichen.", feld: f.elements.passwort });
    if (fehler.length) { zeigeFehler(f, fehler); return; }
    beschaeftigt(f, true);
    // Namen gehen als Registrierungsangaben mit; das Profil legt die Datenbank an. Eine Rolle wird nie mitgeschickt.
    db.auth.signUp({ email: email, password: pw, options: { data: { first_name: vn, last_name: nn } } }).then(function (r) {
      beschaeftigt(f, false);
      if (r.error) { zeigeFehler(f, [{ text: deutsch(r.error) }]); return; }
      // Bei „Confirm email“ an käme keine Sitzung zurück, und bei schon vorhandener Adresse ein Konto ohne Identität
      if (r.data && r.data.user && r.data.user.identities && r.data.user.identities.length === 0) {
        zeigeFehler(f, [{ text: TEXTE.user_already_exists }]); return;
      }
      if (!r.data || !r.data.session) {
        zeigeFehler(f, [{ text: "Fast geschafft: Bestätige deine E-Mail-Adresse und melde dich dann an." }]); return;
      }
      f.reset();
      zeigeFehler(f, []);
      meldung("Willkommen bei Zapi! Dein Konto ist angelegt.");
    });
  }

  function nameSpeichern(e) {
    e.preventDefault();
    var f = e.target, vn = wert(f, "vorname"), nn = wert(f, "nachname"), fehler = [];
    if (!vn) fehler.push({ text: "Gib deinen Vornamen ein.", feld: f.elements.vorname });
    if (!nn) fehler.push({ text: "Gib deinen Nachnamen ein.", feld: f.elements.nachname });
    if (fehler.length) { zeigeFehler(f, fehler); return; }
    speichere(f, { first_name: vn, last_name: nn }, "Dein Name ist gespeichert.");
  }

  function adresseSpeichern(e) {
    e.preventDefault();
    var f = e.target, s = wert(f, "strasse"), plz = wert(f, "plz"), ort = wert(f, "ort"), fehler = [];
    var leer = !s && !plz && !ort;
    if (!leer) {
      if (!s) fehler.push({ text: "Gib Straße und Hausnummer ein.", feld: f.elements.strasse });
      if (!/^[0-9]{5}$/.test(plz)) fehler.push({ text: "Die PLZ hat 5 Ziffern.", feld: f.elements.plz });
      if (!ort) fehler.push({ text: "Gib deinen Ort ein.", feld: f.elements.ort });
    }
    if (fehler.length) { zeigeFehler(f, fehler); return; }
    speichere(f, leer ? { street: null, postal_code: null, city: null } : { street: s, postal_code: plz, city: ort },
      leer ? "Deine Adresse ist gelöscht." : "Deine Adresse ist gespeichert.");
  }

  function abmelden() {
    db.auth.signOut().then(function () { meldung(""); });
  }

  /* ---------- Start ---------- */
  function start() {
    if (!db) {
      $("konto-laden").textContent = "Das Konto lädt gerade nicht. Bitte versuch es gleich noch einmal.";
      return;
    }
    $("form-anmelden").addEventListener("submit", anmelden);
    $("form-registrieren").addEventListener("submit", registrieren);
    $("form-name").addEventListener("submit", nameSpeichern);
    $("form-adresse").addEventListener("submit", adresseSpeichern);
    $("abmelden").addEventListener("click", abmelden);
    db.auth.onAuthStateChange(function (ereignis, sitzung) {
      var vorher = nutzer && nutzer.id;
      nutzer = sitzung ? sitzung.user : null;
      zeigeBereich();
      // Supabase empfiehlt: im Rückruf keine weiteren Supabase-Aufrufe direkt abwarten
      if (nutzer && nutzer.id !== vorher) setTimeout(function () { ladeProfil(); ladeBestellungen(); }, 0);
      if (ereignis === "SIGNED_OUT") $("an-email").focus();
      if (ereignis === "SIGNED_IN" && !vorher) {
        // Vom Warenkorb gekommen? Dann nach dem Anmelden dorthin zurück (nur dieses eine feste Ziel)
        if (new URLSearchParams(location.search).get("zurueck") === "warenkorb") { location.href = "warenkorb.html"; return; }
        $("konto-titel").focus();
      }
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
