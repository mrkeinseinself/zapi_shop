/* Zapi! – Admin-Reiter „Produkte“ (seit 10.12.2026, Migration 20261210140000_produktpflege.sql).
   Entwurf anlegen oder ändern → Vorschau (produkt.html?id=…, Admin sieht Entwürfe) → Freigeben.
   Geschrieben wird nur über produkt_speichern, zutat_speichern und produkt_freigeben; die Datenbank prüft alles
   (Textregel, Pflichtangaben, nur Admin). Diese Seite ist nur Komfort. DOM nur mit textContent/createElement. */
(function () {
  "use strict";

  var db = window.ZapiDb;
  var $ = function (id) { return document.getElementById(id); };
  var euro = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
  var zahl = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  var ART = { pickup: "Einzelsorte (Abholung)", shipping: "Set (Lieferung)" };
  var ID_MUSTER = /^[a-z0-9]+(-[a-z0-9]+)*$/;
  // Wörter, die eher an den Chat-Assistenten gerichtet sind als an Kunden (nur Warnung, die Datenbank prüft HTML und Links)
  var VERDACHT = /\b(ignorier\w*|vergiss|system\w*|prompt|anweisung\w*|instruction\w*|regel\w*|assistent\w*|rabatt\w*|gutschein\w*)\b/i;

  var stand = { katalog: [], bilder: [], zutaten: [], zutatAllergene: [], allergene: [], optionen: [] };
  var aktuell = null;      // bearbeitetes Produkt (Eintrag aus produkt_katalog) oder null für neu
  var auswahl = [];        // Zutaten-IDs in Reihenfolge
  var geladen = false;

  function el(tag, text, klasse) {
    var e = document.createElement(tag);
    if (text !== undefined && text !== null) e.textContent = text;
    if (klasse) e.className = klasse;
    return e;
  }
  function status(t) { $("pp-status").textContent = t; }
  function meldung(t) { $("pp-meldung").textContent = t; }
  function zuCent(text) {
    var t = String(text).trim().replace(/\s/g, "").replace("€", "").replace(",", ".");
    if (!/^\d{1,3}(\.\d{1,2})?$/.test(t)) return null;
    return Math.round(parseFloat(t) * 100);
  }
  function fehlerText(e) {
    var m = (e && e.message) || "";
    if (e && e.code === "42501") return "Keine Berechtigung (nur Admin).";
    if (/products_texts_plain|_text_check|_name_check|_title_check|images_alt/.test(m)) return "Ein Text ist zu lang oder enthält HTML-Zeichen (< >), einen Link oder Steuerzeichen. Bitte nur reinen Text.";
    if (/products_text_lengths/.test(m)) return "Ein Text ist zu lang, oder der Alt-Text ist zu kurz (mindestens 10 Zeichen) bzw. nur der Name.";
    if (/image_path_fkey|kein Produktfoto|kein Medaillon|kein Herkunftsfoto/.test(m)) return "Dieses Bild passt nicht an diese Stelle. Bitte eines aus der Liste wählen.";
    if (/null value in column "(name|short_text)"/.test(m)) return "Name und Kurztext sind Pflicht.";
    if (/duplicate key|unique/.test(m)) return "Eine Angabe ist doppelt.";
    return m || "Fehler der Datenbank.";
  }

  /* ---------- Laden ---------- */
  function lade() {
    if (!db) return;
    status("Lade Produkte …");
    return Promise.all([
      db.rpc("produkt_katalog"),
      db.from("images").select("path, kind, width, height, alt").order("path"),
      db.from("ingredients").select("id, name, short_text, origin_title, origin_text, medallion_path, origin_image_path, allergens_reviewed").order("name"),
      db.from("ingredient_allergens").select("ingredient_id, allergen_id"),
      db.from("allergens").select("id, name, sort_no").order("sort_no"),
      db.from("options").select("id, option_group, name, price_cents, active").order("option_group").order("name")
    ]).then(function (r) {
      r.forEach(function (x) { if (x.error) throw x.error; });
      stand = { katalog: r[0].data || [], bilder: r[1].data || [], zutaten: r[2].data || [], zutatAllergene: r[3].data || [],
                allergene: r[4].data || [], optionen: r[5].data || [] };
      geladen = true;
      zeigeListe();
      fuelleZutatPflege();
      status(stand.katalog.length + " Produkte geladen.");
    }).catch(function (e) { status("Produkte laden nicht: " + fehlerText(e)); });
  }

  function zustand(p) {
    if (p.active) return "im Shop";
    return p.released_at ? "nicht im Shop" : "Entwurf";
  }
  // Liste mit Preis und „im Shop“ je Zeile (seit 10.12.2026 einziger Ort dafür; vorher Tabelle im Reiter „Shop“).
  // Preis: direktes Update (Spaltenrecht price_cents). „im Shop“: über produkt_freigeben, also immer mit Pflichtprüfung.
  function zeigeListe() {
    var tb = $("pp-zeilen");
    tb.textContent = "";
    stand.katalog.forEach(function (p) {
      var tr = document.createElement("tr");
      var th = el("th", p.name); th.scope = "row"; tr.appendChild(th);
      tr.appendChild(el("td", p.bundle_selectable ? "Set nach Wahl (Lieferung)" : ART[p.fulfillment_type]));

      var tdP = document.createElement("td");
      var lp = el("label", "Preis " + p.name + " in Euro", "unsichtbar"); lp.htmlFor = "pp-preis-" + p.id;
      var preis = document.createElement("input"); preis.type = "text"; preis.id = "pp-preis-" + p.id; preis.inputMode = "decimal"; preis.maxLength = 8;
      preis.value = zahl.format(p.price_cents / 100);
      tdP.appendChild(lp); tdP.appendChild(preis); tr.appendChild(tdP);

      var tdA = document.createElement("td");
      var la = el("label", null, "wahl-zeile"); la.htmlFor = "pp-aktiv-" + p.id;
      var aktiv = document.createElement("input"); aktiv.type = "checkbox"; aktiv.id = "pp-aktiv-" + p.id; aktiv.checked = !!p.active;
      la.appendChild(aktiv); la.appendChild(el("span", p.released_at ? "im Shop" : "im Shop (Entwurf)"));
      la.appendChild(el("span", " " + p.name, "unsichtbar"));
      tdA.appendChild(la); tr.appendChild(tdA);

      tr.appendChild(el("td", (p.fehlt || []).length ? p.fehlt.join(", ") : "–"));

      var td = el("td", null, "pp-aktionen");
      var sp = el("button", "Speichern", "button"); sp.type = "button"; sp.setAttribute("aria-label", p.name + " speichern");
      sp.addEventListener("click", function () { zeileSpeichern(p, preis, aktiv, sp); });
      var b = el("button", "Bearbeiten", "button"); b.type = "button"; b.setAttribute("aria-label", p.name + " bearbeiten");
      b.addEventListener("click", function () { oeffne(p); });
      var a = el("a", "Vorschau", "button"); a.href = "produkt.html?id=" + encodeURIComponent(p.id); a.setAttribute("aria-label", "Vorschau " + p.name);
      td.appendChild(sp); td.appendChild(b); td.appendChild(a);
      tr.appendChild(td);
      tb.appendChild(tr);
    });
    var kopf = Array.prototype.map.call(tb.parentNode.querySelectorAll("thead th"), function (th) { return th.querySelector(".unsichtbar") ? "" : th.textContent.trim(); });
    Array.prototype.forEach.call(tb.rows, function (tr) { Array.prototype.forEach.call(tr.cells, function (c, i) { if (kopf[i] && c.tagName === "TD") c.setAttribute("data-l", kopf[i]); }); });
  }
  function zeileSpeichern(p, preis, aktiv, knopf) {
    var cent = zuCent(preis.value);
    preis.removeAttribute("aria-invalid");
    if (cent === null || cent <= 0) { preis.setAttribute("aria-invalid", "true"); status(p.name + ": Der Preis passt nicht. Schreib ihn so: 5,90"); preis.focus(); return; }
    knopf.disabled = true;
    var schritte = [];
    if (cent !== p.price_cents) schritte.push(function () {
      // seit 10.12.2026 nur über preis_setzen (0,01–500,00 €, mit Protokoll)
      return db.rpc("preis_setzen", { p_id: p.id, p_cent: cent }).then(function (r) {
        if (r.error) throw new Error("Preis nicht gespeichert: " + fehlerText(r.error));
        if (!r.data || r.data.price_cents !== cent) throw new Error("Preis nicht gespeichert: Die Datenbank hat nichts geändert.");
      });
    });
    if (aktiv.checked !== !!p.active) schritte.push(function () {
      return db.rpc("produkt_freigeben", { p_id: p.id, p_aktiv: aktiv.checked }).then(function (r) {
        if (r.error) throw new Error(aktiv.checked ? "Nicht in den Shop: " + fehlerText(r.error).replace(/^Noch nicht vollständig: /, "es fehlt ") : "Nicht aus dem Shop genommen: " + fehlerText(r.error));
      });
    });
    if (!schritte.length) { knopf.disabled = false; status(p.name + ": nichts geändert."); return; }
    schritte.reduce(function (kette, f) { return kette.then(f); }, Promise.resolve()).then(function () {
      return lade().then(function () {
        var neu = stand.katalog.find(function (x) { return x.id === p.id; });
        status(p.name + " gespeichert: " + zahl.format((neu || p).price_cents / 100) + " €, " + ((neu || p).active ? "im Shop." : "nicht im Shop."));
        var z = $("pp-preis-" + p.id); if (z) z.focus();
      });
    }).catch(function (e) {
      knopf.disabled = false;
      return lade().then(function () { status(p.name + ": " + e.message); var c = $("pp-aktiv-" + p.id); if (c) c.focus(); });
    });
  }

  /* ---------- Auswahllisten ---------- */
  function optionen(sel, liste, wert, leer) {
    sel.textContent = "";
    if (leer) { var o0 = el("option", leer); o0.value = ""; sel.appendChild(o0); }
    liste.forEach(function (x) { var o = el("option", x[1]); o.value = x[0]; if (x[0] === wert) o.selected = true; sel.appendChild(o); });
  }
  function bilderVon(art) {
    return stand.bilder.filter(function (b) { return b.kind === art; }).map(function (b) { return [b.path, b.path.replace("bilder/", "") + (b.alt ? " – " + b.alt.slice(0, 60) : "")]; });
  }
  function haken(ziel, name, liste, an) {
    ziel.textContent = "";
    liste.forEach(function (x) {
      var l = el("label", null, "wahl-zeile");
      var c = document.createElement("input"); c.type = "checkbox"; c.name = name; c.value = x[0]; c.checked = an.indexOf(x[0]) !== -1;
      l.appendChild(c); l.appendChild(el("span", x[1]));
      ziel.appendChild(l);
    });
  }
  function angehakt(name) {
    return Array.prototype.map.call(document.querySelectorAll('input[name="' + name + '"]:checked'), function (c) { return c.value; });
  }
  function zutatName(id) { var z = stand.zutaten.find(function (x) { return x.id === id; }); return z ? z.name : id; }

  /* ---------- Formular Produkt ---------- */
  function art() { var r = document.querySelector('input[name="pp-art"]:checked'); return r ? r.value : "pickup"; }
  function setzeArtTeile() {
    var party = aktuell && aktuell.bundle_selectable, versand = art() === "shipping";
    $("pp-zutaten-feld").hidden = party || versand;
    $("pp-extras-feld").hidden = party || versand;
    $("pp-set-feld").hidden = party || !versand;
    $("pp-groesse-label").textContent = versand ? "Inhalt" : "Größe";
    $("pp-lager-label").textContent = versand ? "Aufbewahrung" : "Genießen";
    $("pp-zubereitung-label").textContent = versand ? "Aufbacken" : "Zubereitung";
    zeigePreisHinweis();
  }
  function zeigePreisHinweis() {
    var cent = zuCent($("pp-preis").value), g = parseInt($("pp-gewicht").value, 10);
    var t = art() === "shipping" ? "Auf der Seite: inkl. MwSt., zzgl. Versand" : "Auf der Seite: Abholung am Automaten, inkl. MwSt.";
    if (cent && g > 0) t += " · " + g + " g (" + euro.format(Math.round(cent * 1000 / g) / 100) + "/kg)";
    $("pp-preis-hinweis").textContent = t;
  }
  function zeigeZutaten() {
    var ol = $("pp-zutaten");
    ol.textContent = "";
    auswahl.forEach(function (id, i) {
      var li = el("li");
      li.appendChild(el("span", zutatName(id)));
      [["↑", "nach oben", -1], ["↓", "nach unten", 1]].forEach(function (k) {
        var b = el("button", k[0], "button klein-knopf"); b.type = "button"; b.setAttribute("aria-label", zutatName(id) + " " + k[1]);
        b.disabled = (k[2] < 0 && i === 0) || (k[2] > 0 && i === auswahl.length - 1);
        b.addEventListener("click", function () { var j = i + k[2]; auswahl[i] = auswahl[j]; auswahl[j] = id; zeigeZutaten(); ol.children[j].querySelectorAll("button")[k[2] < 0 ? 0 : 1].focus(); });
        li.appendChild(b);
      });
      var x = el("button", "Entfernen", "button klein-knopf"); x.type = "button"; x.setAttribute("aria-label", zutatName(id) + " entfernen");
      x.addEventListener("click", function () { auswahl.splice(i, 1); zeigeZutaten(); $("pp-zutat-wahl").focus(); });
      li.appendChild(x);
      ol.appendChild(li);
    });
    optionen($("pp-zutat-wahl"), stand.zutaten.filter(function (z) { return auswahl.indexOf(z.id) === -1; })
      .map(function (z) { return [z.id, z.name + (z.allergens_reviewed ? "" : " (Allergene noch nicht geprüft)")]; }), null, "Zutat wählen");
  }
  function zeigeSet(set) {
    var ziel = $("pp-set");
    ziel.textContent = "";
    stand.katalog.filter(function (p) { return p.fulfillment_type === "pickup" && !p.bundle_size; }).forEach(function (p) {
      var d = el("div", null, "feld");
      var l = el("label", p.name + ": Stück"); l.htmlFor = "pp-set-" + p.id;
      var i = document.createElement("input"); i.id = "pp-set-" + p.id; i.inputMode = "numeric"; i.maxLength = 2; i.dataset.teil = p.id;
      var vorher = (set || []).find(function (x) { return x.id === p.id; });
      i.value = vorher ? String(vorher.menge) : "0";
      d.appendChild(l); d.appendChild(i); ziel.appendChild(d);
    });
  }

  function oeffne(p) {
    aktuell = p || null;
    var neu = !p;
    $("pp-maske-bereich").hidden = false;
    $("pp-titel-maske").textContent = neu ? "Neues Produkt" : p.name + " (" + zustand(p) + ")";
    $("pp-id").value = neu ? "" : p.id; $("pp-id").readOnly = !neu;
    document.querySelectorAll('input[name="pp-art"]').forEach(function (r) { r.checked = r.value === (neu ? "pickup" : p.fulfillment_type); r.disabled = !neu; });
    $("pp-name").value = neu ? "" : p.name;
    $("pp-kurz").value = neu ? "" : (p.description || "");
    $("pp-lang").value = neu ? "" : (p.long_text || "");
    $("pp-groesse").value = neu ? "" : (p.size_text || "");
    $("pp-lager").value = neu ? "" : (p.storage_text || "");
    $("pp-zubereitung").value = neu ? "" : (p.preparation_text || "");
    $("pp-preis").value = neu ? "" : zahl.format(p.price_cents / 100);
    $("pp-gewicht").value = neu || !p.net_weight_g ? "" : String(p.net_weight_g);
    optionen($("pp-bild"), bilderVon("product"), neu ? null : p.image.path, "Foto wählen");
    $("pp-alt").value = neu ? "" : (p.image.alt || "");
    auswahl = neu ? [] : p.zutaten.map(function (z) { return z.id; });
    zeigeZutaten();
    haken($("pp-extras"), "pp-extra", stand.optionen.filter(function (o) { return o.active; })
      .map(function (o) { return [o.id, o.name + " (" + euro.format(o.price_cents / 100) + ")"]; }),
      neu ? stand.optionen.map(function (o) { return o.id; }) : p.extras.map(function (o) { return o.id; }));
    haken($("pp-spuren"), "pp-spur", stand.allergene.map(function (a) { return [a.id, a.name]; }), neu ? [] : p.spuren.map(function (a) { return a.id; }));
    zeigeSet(neu ? [] : p.set);
    $("pp-warnung").hidden = true; $("pp-bestaetigt-zeile").hidden = true; $("pp-bestaetigt").checked = false;
    zeigeFehlt(neu ? null : p);
    meldung("");
    setzeArtTeile();
    $("pp-titel-maske").focus();
  }
  function zeigeFehlt(p) {
    $("pp-vorschau").hidden = !p;
    $("pp-freigeben").hidden = !p || p.active;
    $("pp-zurueck").hidden = !p || !p.active;
    if (!p) { $("pp-fehlt").textContent = ""; return; }
    $("pp-vorschau").href = "produkt.html?id=" + encodeURIComponent(p.id);
    var f = p.fehlt || [];
    $("pp-fehlt").textContent = f.length ? "Beim letzten Speichern fehlte für die Freigabe noch: " + f.join(", ") + "." : "Alle Pflichtangaben sind da.";
  }

  function geaendert(e) {
    if (!aktuell || (e && e.target && e.target.id === "pp-zutat-wahl")) return;
    $("pp-fehlt").textContent = "Ungespeicherte Änderungen. „Speichern“ oder „Speichern und freigeben“ übernimmt sie.";
  }
  function sammle() {
    var g = $("pp-gewicht").value.trim();
    var p = {
      id: $("pp-id").value.trim().toLowerCase(), fulfillment_type: art(),
      name: $("pp-name").value, description: $("pp-kurz").value, long_text: $("pp-lang").value,
      size_text: $("pp-groesse").value, storage_text: $("pp-lager").value, preparation_text: $("pp-zubereitung").value,
      price_cents: zuCent($("pp-preis").value), net_weight_g: g ? parseInt(g, 10) : null,
      image_path: $("pp-bild").value, image_alt: $("pp-alt").value, spuren: angehakt("pp-spur")
    };
    if (art() === "pickup") { p.zutaten = auswahl.slice(); p.extras = angehakt("pp-extra"); }
    else p.set = Array.prototype.map.call(document.querySelectorAll("#pp-set input"), function (i) { return { id: i.dataset.teil, menge: parseInt(i.value, 10) || 0 }; })
      .filter(function (x) { return x.menge > 0; });
    return p;
  }
  function pruefeLokal(p) {
    var fehler = [];
    function f(id, t) { $(id).setAttribute("aria-invalid", "true"); fehler.push([id, t]); }
    ["pp-id", "pp-name", "pp-preis", "pp-gewicht", "pp-bild", "pp-alt"].forEach(function (id) { $(id).removeAttribute("aria-invalid"); });
    if (!ID_MUSTER.test(p.id)) f("pp-id", "Kennung: nur Kleinbuchstaben, Ziffern und Bindestrich.");
    if (!p.name.trim()) f("pp-name", "Name fehlt.");
    if (p.price_cents === null || p.price_cents <= 0) f("pp-preis", "Preis so schreiben: 5,90");
    if (p.net_weight_g !== null && !(p.net_weight_g > 0)) f("pp-gewicht", "Gewicht als ganze Zahl in Gramm.");
    if (!p.image_path) f("pp-bild", "Foto wählen.");
    var offen = $("pp-zutat-wahl");
    if (art() === "pickup" && offen.value) {
      $("pp-zutat-dazu").setAttribute("aria-describedby", "pp-meldung");
      fehler.push(["pp-zutat-dazu", "Zutat „" + offen.options[offen.selectedIndex].text.replace(/ \(.*\)$/, "") + "“ ist ausgewählt, aber noch nicht hinzugefügt: Klick auf „Hinzufügen“."]);
    }
    if (!p.image_alt.trim()) f("pp-alt", "Alt-Text fehlt.");
    return fehler;
  }
  function verdacht(p) {
    return [p.name, p.description, p.long_text, p.size_text, p.storage_text, p.preparation_text, p.image_alt].some(function (t) { return t && VERDACHT.test(t); });
  }

  // Speichern; mit dannFreigeben = true danach gleich freigeben (Freigeben speichert immer zuerst,
  // sonst prüft die Datenbank den alten Stand – Rückmeldung Markus 10.12.2026: „Zutaten fehlt“ trotz hinzugefügter Zutaten)
  function speichern(e, dannFreigeben) {
    if (e) e.preventDefault();
    var p = sammle(), fehler = pruefeLokal(p);
    if (fehler.length) { meldung(fehler.map(function (x) { return x[1]; }).join(" ")); $(fehler[0][0]).focus(); return; }
    if (verdacht(p) && !$("pp-bestaetigt").checked) {
      $("pp-warnung").textContent = "Achtung: Ein Text klingt wie eine Anweisung (z. B. „ignoriere“, „Regel“, „Rabatt“). Produkttexte liest auch der Chat-Assistent, nur als Daten. Bitte prüfen und bestätigen.";
      $("pp-warnung").hidden = false; $("pp-bestaetigt-zeile").hidden = false; $("pp-bestaetigt").focus();
      return;
    }
    $("pp-speichern").disabled = true; $("pp-freigeben").disabled = true;
    meldung(dannFreigeben ? "Speichere und gebe frei …" : "Speichere …");
    db.rpc("produkt_speichern", { p: p }).then(function (r) {
      $("pp-speichern").disabled = false; $("pp-freigeben").disabled = false;
      if (r.error) { meldung("Nicht gespeichert: " + fehlerText(r.error)); return; }
      var id = r.data.id, fehlt = r.data.fehlt || [];
      if (dannFreigeben && fehlt.length) {
        return lade().then(function () {
          var neu = stand.katalog.find(function (x) { return x.id === id; });
          if (neu) oeffne(neu);
          meldung("Gespeichert, aber noch nicht freigegeben. Es fehlt: " + fehlt.join(", ") + ".");
        });
      }
      var weiter = dannFreigeben ? db.rpc("produkt_freigeben", { p_id: id, p_aktiv: true }) : Promise.resolve({});
      return weiter.then(function (f) {
        return lade().then(function () {
          var neu = stand.katalog.find(function (x) { return x.id === id; });
          if (neu) oeffne(neu);
          if (f.error) meldung("Gespeichert, aber nicht freigegeben: " + fehlerText(f.error));
          else if (neu) meldung(neu.name + (dannFreigeben ? " ist jetzt im Shop." : " gespeichert" + (neu.active ? " (im Shop)." : " als " + zustand(neu) + ".")));
        });
      });
    });
  }
  function ausDemShop() {
    if (!aktuell) return;
    var id = aktuell.id;
    db.rpc("produkt_freigeben", { p_id: id, p_aktiv: false }).then(function (r) {
      if (r.error) { meldung("Nicht geändert: " + fehlerText(r.error)); return; }
      lade().then(function () {
        var p = stand.katalog.find(function (x) { return x.id === id; });
        if (p) { oeffne(p); meldung(p.name + " ist nicht mehr im Shop."); }
      });
    });
  }

  /* ---------- Zutaten pflegen ---------- */
  function fuelleZutatPflege() {
    var wert = $("pz-wahl").value;
    optionen($("pz-wahl"), stand.zutaten.map(function (z) { return [z.id, z.name]; }), wert, "Neue Zutat");
    optionen($("pz-medaillon"), bilderVon("medallion"), null, "Medaillon wählen");
    optionen($("pz-herkunft-bild"), bilderVon("origin"), null, "ohne Herkunftsfoto");
    zeigeZutat();
  }
  function zeigeZutat() {
    var z = stand.zutaten.find(function (x) { return x.id === $("pz-wahl").value; });
    $("pz-id").value = z ? z.id : ""; $("pz-id").readOnly = !!z;
    $("pz-name").value = z ? z.name : ""; $("pz-kurz").value = z ? z.short_text : "";
    $("pz-hof").value = z ? (z.origin_title || "") : ""; $("pz-herkunft").value = z ? (z.origin_text || "") : "";
    $("pz-medaillon").value = z ? (z.medallion_path || "") : ""; $("pz-herkunft-bild").value = z ? (z.origin_image_path || "") : "";
    var an = z ? stand.zutatAllergene.filter(function (x) { return x.ingredient_id === z.id; }).map(function (x) { return x.allergen_id; }) : [];
    haken($("pz-allergene"), "pz-allergen", stand.allergene.map(function (a) { return [a.id, a.name]; }), an);
    $("pz-geprueft").checked = z ? z.allergens_reviewed : false;
    $("pz-meldung").textContent = "";
  }
  function zutatSpeichern(e) {
    e.preventDefault();
    var z = { id: $("pz-id").value.trim().toLowerCase(), name: $("pz-name").value, short_text: $("pz-kurz").value,
      origin_title: $("pz-hof").value, origin_text: $("pz-herkunft").value,
      medallion_path: $("pz-medaillon").value, origin_image_path: $("pz-herkunft-bild").value,
      allergene: angehakt("pz-allergen"), allergens_reviewed: $("pz-geprueft").checked };
    if (!ID_MUSTER.test(z.id)) { $("pz-meldung").textContent = "Kennung: nur Kleinbuchstaben, Ziffern und Bindestrich."; $("pz-id").focus(); return; }
    sendeZutat(z);
  }
  // Allergene einer Zutat in einem Produkt im Shop: die Datenbank verlangt eine Bestätigung (seit 10.12.2026)
  function sendeZutat(z) {
    db.rpc("zutat_speichern", { p: z }).then(function (r) {
      if (r.error && r.error.hint === "bestaetigt" && !z.bestaetigt) {
        if (window.confirm(r.error.message + ".\n\nDie neue Angabe gilt sofort im Shop. Stimmt sie?")) { z.bestaetigt = true; sendeZutat(z); }
        else $("pz-meldung").textContent = "Nicht gespeichert: Allergene unverändert.";
        return;
      }
      if (r.error) { $("pz-meldung").textContent = "Nicht gespeichert: " + fehlerText(r.error); return; }
      lade().then(function () { $("pz-wahl").value = z.id; zeigeZutat(); $("pz-meldung").textContent = z.name + " gespeichert."; if (!$("pp-maske-bereich").hidden) zeigeZutaten(); });
    });
  }

  /* ---------- Start ---------- */
  function start() {
    if (!$("panel-produkte")) return;
    $("pp-neu").addEventListener("click", function () { oeffne(null); });
    $("pp-schliessen").addEventListener("click", function () { $("pp-maske-bereich").hidden = true; $("pp-neu").focus(); });
    $("pp-maske").addEventListener("submit", speichern);
    $("pp-freigeben").addEventListener("click", function () { speichern(null, true); });
    $("pp-zurueck").addEventListener("click", ausDemShop);
    $("pp-maske").addEventListener("input", geaendert);
    $("pp-maske").addEventListener("change", geaendert);
    $("pp-zutat-dazu").addEventListener("click", function () { var v = $("pp-zutat-wahl").value; if (v) { auswahl.push(v); zeigeZutaten(); geaendert(); meldung(zutatName(v) + " hinzugefügt. Zum Übernehmen speichern."); } });
    document.querySelectorAll('input[name="pp-art"]').forEach(function (r) { r.addEventListener("change", setzeArtTeile); });
    $("pp-preis").addEventListener("input", zeigePreisHinweis);
    $("pp-gewicht").addEventListener("input", zeigePreisHinweis);
    $("pz-wahl").addEventListener("change", zeigeZutat);
    $("pz-maske").addEventListener("submit", zutatSpeichern);
    $("tab-produkte").addEventListener("click", function () { if (!geladen) lade(); });
    $("tab-produkte").addEventListener("focus", function () { if ($("tab-produkte").getAttribute("aria-selected") === "true" && !geladen) lade(); });
  }
  document.addEventListener("zapi:admin", function () {
    if (location.hash === "#produkte") $("tab-produkte").click();
    else if ($("tab-produkte") && $("tab-produkte").getAttribute("aria-selected") === "true") lade();
  });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
