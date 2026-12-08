/* Zapi! – Kombi-Diagramm ohne fremde Bibliothek (Entwurf Tag 51, 07.12.2026).
   Balken = absolute Zahlen (linke y-Achse), Linien = Quoten (rechte y-Achse). Beide Achsen beginnen bei 0.
   Unter jeder x-Beschriftung ein kleines Delta (z. B. B − A oder zum Vortag).
   Mouseover und Tastatur (Tab auf das Diagramm, dann Pfeiltasten) zeigen alle Werte eines x-Punkts.
   Alles per createElementNS/textContent, kein innerHTML. */
(function () {
  "use strict";
  var NS = "http://www.w3.org/2000/svg";
  function s(tag, attrs, text) {
    var e = document.createElementNS(NS, tag);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function h(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  // „schöne“ Obergrenze und Schritte für eine Achse ab 0
  function skala(max, schritte) {
    if (!(max > 0)) max = 1;
    var roh = max / schritte, p = Math.pow(10, Math.floor(Math.log10(roh))), f = roh / p;
    var schritt = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
    return { max: schritt * Math.ceil(max / schritt), schritt: schritt };
  }

  /* cfg: { titel, beschreibung, x: [Beschriftung], xKurz: [kurz], delta: [Text], deltaTitel,
            balken: [{name, farbe, werte}], linien: [{name, farbe, werte, gestrichelt}],
            links: {titel, format}, rechts: {titel, format}, tipp: function(i) -> [[Name, Wert, farbe?]] }
     Seit 08.12.2026 (Dashboard Tag 52): gestapelt: true (Balken übereinander), baender: [{name, farbe, unten, oben}] (Fläche, rechte Achse),
     referenz: [{name, wert}] (gestrichelte Linie, rechte Achse), heute: Index des letzten gemessenen Punkts (danach grau „noch n Tage“). */
  function kombi(ziel, cfg) {
    ziel.textContent = "";
    var rahmen = h("figure", "dg");
    var kopf = h("figcaption", "dg-kopf");
    kopf.appendChild(h("span", "dg-titel", cfg.titel));
    if (cfg.beschreibung) kopf.appendChild(h("span", "dg-text", cfg.beschreibung));
    rahmen.appendChild(kopf);

    // Legende (immer bei >= 2 Reihen; Form zeigt Balken oder Linie)
    var leg = h("ul", "dg-legende");
    cfg.baender = cfg.baender || []; cfg.referenz = cfg.referenz || [];
    cfg.balken.concat(cfg.linien).forEach(function (r) {
      var li = h("li");
      var m = h("span", r.werte && cfg.balken.indexOf(r) >= 0 ? "dg-l-balken" : (r.gestrichelt ? "dg-l-linie gestrichelt" : "dg-l-linie"));
      m.style.setProperty("--f", r.farbe);
      li.appendChild(m); li.appendChild(document.createTextNode(r.name + (!cfg.balken.length ? "" : cfg.balken.indexOf(r) >= 0 ? " (links)" : " (rechts)")));
      leg.appendChild(li);
    });
    cfg.baender.forEach(function (b) { var li = h("li"), m = h("span", "dg-l-band"); m.style.setProperty("--f", b.farbe); li.appendChild(m); li.appendChild(document.createTextNode(b.name)); leg.appendChild(li); });
    cfg.referenz.forEach(function (b) { var li = h("li"), m = h("span", "dg-l-linie gestrichelt"); m.style.setProperty("--f", "#5E574E"); li.appendChild(m); li.appendChild(document.createTextNode(b.name)); leg.appendChild(li); });
    rahmen.appendChild(leg);

    var buehne = h("div", "dg-buehne");
    var tipp = h("div", "dg-tipp"); tipp.hidden = true; tipp.setAttribute("role", "status");
    buehne.appendChild(tipp);
    rahmen.appendChild(buehne);
    ziel.appendChild(rahmen);

    var n = cfg.x.length, aktiv = -1, svg, geo;
    function zeichne() {
      var B = Math.max(buehne.clientWidth, 260), H = cfg.hoehe ? cfg.hoehe(B) : (B < 520 ? 260 : 300);
      var schmal = B < 520;
      var R = { l: 52, r: 56, o: 30, u: cfg.delta ? 50 : 34 };
      var w = B - R.l - R.r, hh = H - R.o - R.u;
      var ohneL = !cfg.balken.length;
      if (ohneL) R.l = 12;
      var maxL = ohneL ? 1 : cfg.gestapelt
        ? Math.max.apply(null, cfg.x.map(function (_, i) { return cfg.balken.reduce(function (a, b) { return a + (b.werte[i] || 0); }, 0); }))
        : Math.max.apply(null, cfg.balken.map(function (b) { return Math.max.apply(null, b.werte); }));
      var rechtsWerte = [];
      cfg.linien.forEach(function (l) { rechtsWerte = rechtsWerte.concat(l.werte); });
      cfg.baender.forEach(function (b) { rechtsWerte = rechtsWerte.concat(b.oben); });
      cfg.referenz.forEach(function (b) { rechtsWerte.push(b.wert); });
      var maxR = Math.max.apply(null, rechtsWerte.filter(function (v) { return v !== null && v !== undefined; }).concat([0]));
      w = B - R.l - R.r;
      var sL = skala(maxL, 4), sR = skala(maxR, 4);
      var band = w / n, yL = function (v) { return R.o + hh - v / sL.max * hh; }, yR = function (v) { return R.o + hh - v / sR.max * hh; };
      var xm = function (i) { return R.l + band * i + band / 2; };
      geo = { band: band, xm: xm, R: R, B: B };
      if (svg) buehne.removeChild(svg);
      svg = s("svg", { viewBox: "0 0 " + B + " " + H, width: B, height: H, class: "dg-svg", role: "img", "aria-label": cfg.titel + ". Werte: Pfeiltasten." + (cfg.aktion ? " Eingabetaste: " + (cfg.aktionText || "vergrößern") + "." : "") });
      // Raster (nur links ausgerichtet) und Achsen
      for (var t = 0; t <= sL.max + 1e-9; t += sL.schritt) {
        var y = yL(t);
        if (ohneL) break;
        svg.appendChild(s("line", { x1: R.l, x2: R.l + w, y1: y, y2: y, class: t === 0 ? "dg-null" : "dg-raster" }));
        svg.appendChild(s("text", { x: R.l - 8, y: y + 4, class: "dg-achse", "text-anchor": "end" }, cfg.links.format(t)));
      }
      if (ohneL) for (var t2 = 0; t2 <= sR.max + 1e-9; t2 += sR.schritt) svg.appendChild(s("line", { x1: R.l, x2: R.l + w, y1: yR(t2), y2: yR(t2), class: t2 === 0 ? "dg-null" : "dg-raster" }));
      // Rest der Laufzeit (A/B-Test läuft noch): grau ab „heute“
      if (cfg.heute !== undefined && cfg.heute < n - 1) {
        var xh = xm(cfg.heute);
        svg.appendChild(s("rect", { x: xh, y: R.o, width: R.l + w - xh, height: hh, class: "dg-rest" }));
        svg.appendChild(s("line", { x1: xh, x2: xh, y1: R.o, y2: R.o + hh, class: "dg-heute" }));
        svg.appendChild(s("text", { x: xh - 4, y: R.o + hh - 6, class: "dg-achse", "text-anchor": "end" }, "heute"));
        svg.appendChild(s("text", { x: (xh + R.l + w) / 2, y: R.o + 16, class: "dg-achse", "text-anchor": "middle" }, "noch " + (n - 1 - cfg.heute) + " Tage"));
      }
      // Bänder (z. B. 95-%-Intervall) und Bezugslinien (z. B. Ziel) auf der rechten Achse
      cfg.baender.forEach(function (b) {
        var oben = [], unten = [];
        b.oben.forEach(function (v, i) { if (v !== null && b.unten[i] !== null) { oben.push(xm(i) + "," + yR(Math.min(v, sR.max))); unten.unshift(xm(i) + "," + yR(Math.max(b.unten[i], 0))); } });
        if (oben.length > 1) svg.appendChild(s("polygon", { points: oben.concat(unten).join(" "), fill: b.farbe, "fill-opacity": 0.16, stroke: "none" }));
      });
      cfg.referenz.forEach(function (b) {
        svg.appendChild(s("line", { x1: R.l, x2: R.l + w, y1: yR(b.wert), y2: yR(b.wert), class: "dg-referenz" }));
        svg.appendChild(s("text", { x: R.l + w - 4, y: yR(b.wert) - 6, class: "dg-achse", "text-anchor": "end" }, b.name));
      });
      for (var u = 0; u <= sR.max + 1e-9; u += sR.schritt) {
        svg.appendChild(s("text", { x: R.l + w + 8, y: yR(u) + 4, class: "dg-achse" }, cfg.rechts.format(u)));
      }
      if (!ohneL) svg.appendChild(s("text", { x: 4, y: 11, class: "dg-achse dg-achstitel" }, cfg.links.titel));
      svg.appendChild(s("text", { x: B - 4, y: 11, class: "dg-achse dg-achstitel", "text-anchor": "end" }, cfg.rechts.titel));
      // Balken: je x-Punkt nebeneinander, 2 px Lücke, oben gerundet, unten auf der Nulllinie
      var nb = cfg.gestapelt ? 1 : cfg.balken.length, innen = Math.min(band * 0.7, 56), bw = Math.max((innen - (nb - 1) * 2) / nb, 3);
      var sockel = cfg.x.map(function () { return 0; });
      cfg.balken.forEach(function (b, k) {
        b.werte.forEach(function (v, i) {
          if (cfg.gestapelt) {   // übereinander, 2 px Lücke in Grundfarbe, nur das oberste Stück oben gerundet
            if (!v) return;
            var xs = xm(i) - innen / 2, yo = yL(sockel[i] + v), yu = yL(sockel[i]) - (sockel[i] ? 1 : 0);
            sockel[i] += v;
            svg.appendChild(s("rect", { x: xs, y: yo, width: innen, height: Math.max(0, yu - yo - 1), fill: b.farbe, class: "dg-balken" }));
            return;
          }
          var x0 = xm(i) - innen / 2 + k * (bw + 2), y0 = yL(v), hv = R.o + hh - y0, r = Math.min(4, bw / 2, hv);
          var d = "M" + x0 + "," + (R.o + hh) + "V" + (y0 + r) + "Q" + x0 + "," + y0 + " " + (x0 + r) + "," + y0 + "H" + (x0 + bw - r) +
            "Q" + (x0 + bw) + "," + y0 + " " + (x0 + bw) + "," + (y0 + r) + "V" + (R.o + hh) + "Z";
          svg.appendChild(s("path", { d: d, fill: b.farbe, class: "dg-balken" }));
        });
      });
      // Linien mit Punkten (Punkte mit hellem Ring)
      cfg.linien.forEach(function (l) {
        // fehlende Werte (null, z. B. zu kleiner Nenner) unterbrechen die Linie statt sie zu überbrücken
        var pkt = [], stuecke = [[]];
        l.werte.forEach(function (v, i) {
          if (v === null) { if (stuecke[stuecke.length - 1].length) stuecke.push([]); return; }
          pkt.push([xm(i), yR(v)]); stuecke[stuecke.length - 1].push([xm(i), yR(v)]);
        });
        stuecke.forEach(function (st) {
          if (st.length < 2) return;
          svg.appendChild(s("polyline", { points: st.map(function (p) { return p.join(","); }).join(" "), fill: "none", stroke: l.farbe, "stroke-width": 2.5,
            "stroke-dasharray": l.gestrichelt ? "6 4" : "none", "stroke-linejoin": "round", "stroke-linecap": "round" }));
        });
        pkt.forEach(function (p) { svg.appendChild(s("circle", { cx: p[0], cy: p[1], r: n > 20 ? 3 : 4, fill: l.farbe, stroke: "#FFFFFF", "stroke-width": 2 })); });
      });
      // x-Beschriftung und kleines Delta darunter (bei vielen Punkten nur jede zweite Beschriftung)
      var jede = Math.max(1, Math.ceil((schmal ? 46 : 62) / band));   // Beschriftungen dürfen sich nicht überlappen
      for (var i = 0; i < n; i++) {
        if (i % jede) continue;
        svg.appendChild(s("text", { x: xm(i), y: R.o + hh + 17, class: "dg-achse", "text-anchor": "middle" }, schmal && cfg.xKurz ? cfg.xKurz[i] : cfg.x[i]));
        if (cfg.delta && cfg.delta[i]) svg.appendChild(s("text", { x: xm(i), y: R.o + hh + 33, class: "dg-delta", "text-anchor": "middle" }, schmal ? cfg.delta[i].replace(" Pp.", "") : cfg.delta[i]));
      }
      if (cfg.delta && cfg.deltaTitel) svg.appendChild(s("text", { x: 4, y: R.o + hh + 33, class: "dg-delta" }, "Δ"));
      // Fadenkreuz
      var faden = s("line", { x1: 0, x2: 0, y1: R.o, y2: R.o + hh, class: "dg-faden", visibility: "hidden" });
      svg.appendChild(faden); geo.faden = faden;
      // Trefferflächen (größer als die Marken)
      var treffer = s("rect", { x: R.l, y: R.o, width: w, height: hh + R.u, fill: "transparent", class: "dg-treffer" });
      treffer.addEventListener("mousemove", function (e) {
        var r = svg.getBoundingClientRect(), x = (e.clientX - r.left) * (B / r.width);
        zeige(Math.max(0, Math.min(n - 1, Math.floor((x - R.l) / band))));
      });
      if (cfg.aktion) { treffer.style.cursor = "zoom-in"; treffer.addEventListener("click", function () { cfg.aktion(); }); }
      treffer.addEventListener("mouseleave", function () { if (document.activeElement !== svg) verstecke(); });
      svg.appendChild(treffer);
      svg.setAttribute("tabindex", "0");
      svg.addEventListener("focus", function () { zeige(aktiv < 0 ? n - 1 : aktiv); });
      svg.addEventListener("blur", verstecke);
      svg.addEventListener("keydown", function (e) {
        var neu = { ArrowRight: aktiv + 1, ArrowLeft: aktiv - 1, Home: 0, End: n - 1 }[e.key];
        if (neu === undefined) { if (e.key === "Escape") verstecke(); else if ((e.key === "Enter" || e.key === " ") && cfg.aktion) { e.preventDefault(); cfg.aktion(); } return; }
        e.preventDefault(); zeige(Math.max(0, Math.min(n - 1, neu)));
      });
      buehne.appendChild(svg);
      if (aktiv >= 0) zeige(aktiv);
    }
    function zeige(i) {
      aktiv = i;
      var x = geo.xm(i);
      geo.faden.setAttribute("x1", x); geo.faden.setAttribute("x2", x); geo.faden.setAttribute("visibility", "visible");
      tipp.textContent = "";
      tipp.appendChild(h("strong", null, cfg.x[i]));
      var tab = h("table");
      cfg.tipp(i).forEach(function (z) {
        var tr = h("tr"), th = h("th"), td = h("td", null, z[1]);
        if (z[2]) { var m = h("span", "dg-punkt"); m.style.setProperty("--f", z[2]); th.appendChild(m); }
        th.appendChild(document.createTextNode(z[0]));
        tr.appendChild(th); tr.appendChild(td); tab.appendChild(tr);
      });
      tipp.appendChild(tab);
      tipp.hidden = false;
      var r = svg.getBoundingClientRect(), sk = r.width / geo.B, links = x * sk + 14;
      if (links + tipp.offsetWidth > buehne.clientWidth) links = x * sk - tipp.offsetWidth - 14;
      tipp.style.left = Math.max(0, links) + "px";
      tipp.style.top = "8px";
    }
    function verstecke() { aktiv = -1; tipp.hidden = true; if (geo && geo.faden) geo.faden.setAttribute("visibility", "hidden"); }
    zeichne();
    if (window.ResizeObserver) { var alt = buehne.clientWidth; new ResizeObserver(function () { if (Math.abs(buehne.clientWidth - alt) > 4) { alt = buehne.clientWidth; zeichne(); } }).observe(buehne); }
    return { zeichne: zeichne, zeige: zeige };
  }

  window.ZapiDiagramm = { kombi: kombi };
})();
