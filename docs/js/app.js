/*
 * Wochen-Rapport – main app logic.
 * PRIVACY: all report data lives only in the JavaScript variables below.
 * Nothing is written to localStorage, sessionStorage, cookies, IndexedDB or a server.
 * Refreshing or closing the page erases everything.
 */
(function () {
  "use strict";

  const DAYS_IT = ["Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato", "Domenica"];
  const DAYS_DE = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  /* ---------------- in-memory state ---------------- */
  let nextId = 1;
  const state = {
    employee: "", from: "", to: "", no: "", remarks: "",
    days: DAYS_IT.map(() => ({ entries: [newEntry()] }))
  };
  const translationCache = new Map(); // Italian text → German text (memory only)
  let germanReport = null;            // last translated report (memory only)
  let pdfCache = null;                // { key, blob, file, filename }

  function newEntry() { return { id: nextId++, place: "", work: "", hours: "" }; }

  /* ---------------- helpers ---------------- */
  function parseHours(raw) {
    const s = String(raw || "").trim().replace(/\s+/g, "").replace(/h$/i, "");
    if (!s) return { ok: true, value: 0, empty: true };
    let v = NaN;
    let m;
    if ((m = s.match(/^(\d{1,2}):(\d{2})$/))) {
      v = Number(m[1]) + Number(m[2]) / 60;           // 7:30 → 7.5
      if (Number(m[2]) >= 60) v = NaN;
    } else if (/^\d{0,2}([.,]\d{1,2})?$/.test(s) && /\d/.test(s)) {
      v = Number(s.replace(",", "."));
    }
    if (!isFinite(v) || v < 0 || v > 24) return { ok: false, value: 0 };
    return { ok: true, value: Math.round(v * 100) / 100 };
  }

  function fmtHours(n) {
    if (!n) return "0";
    return (Math.round(n * 100) / 100).toString(); // 8.5, 42.25
  }

  function pad2(n) { return String(n).padStart(2, "0"); }
  function toISO(d) { return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; }
  function fromISO(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
  }
  function fmtDate(d, withYear = true) {
    return d ? `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${withYear ? d.getFullYear() : ""}` : "";
  }
  function weekdayIdx(d) { return (d.getDay() + 6) % 7; } // Monday = 0

  /** Date of each weekday that lies within the reporting period (or null). */
  function dayDates() {
    const res = new Array(7).fill(null);
    const a = fromISO(state.from), b = fromISO(state.to);
    if (!a) return res;
    for (let i = 0; i < 7; i++) {
      const d = new Date(a.getFullYear(), a.getMonth(), a.getDate() + i);
      if (b && d > b) break;
      res[weekdayIdx(d)] = d;
    }
    return res;
  }

  function totalHours() {
    let t = 0;
    state.days.forEach((d) => d.entries.forEach((e) => {
      const p = parseHours(e.hours);
      if (p.ok) t += p.value;
    }));
    return Math.round(t * 100) / 100;
  }

  function hasAnyData() {
    return !!(state.employee || state.no || state.remarks ||
      state.days.some((d) => d.entries.some((e) => e.place || e.work || e.hours)));
  }

  function autoGrow(ta) {
    ta.style.height = "auto";
    ta.style.height = Math.max(ta.scrollHeight + 3, 52) + "px";
  }

  /* ---------------- rendering: form ---------------- */
  const daysEl = $("#days");
  const tplDay = $("#tpl-day");
  const tplEntry = $("#tpl-entry");

  function renderDays() {
    daysEl.innerHTML = "";
    state.days.forEach((day, di) => {
      const node = tplDay.content.firstElementChild.cloneNode(true);
      node.dataset.day = di;
      $(".day-name", node).textContent = DAYS_IT[di];
      const entriesEl = $(".entries", node);
      day.entries.forEach((e, ei) => entriesEl.appendChild(renderEntry(di, e, ei, day.entries.length)));
      $(".btn-add", node).addEventListener("click", () => addEntry(di));
      daysEl.appendChild(node);
    });
    updateDayDates();
    updateTotals();
    $$("textarea.in-work", daysEl).forEach(autoGrow);
  }

  function renderEntry(di, e, ei, count) {
    const node = tplEntry.content.firstElementChild.cloneNode(true);
    node.dataset.id = e.id;
    const uid = `d${di}e${e.id}`;
    const [lp, lw, lh] = $$("label", node);
    const ip = $(".in-place", node), iw = $(".in-work", node), ih = $(".in-hours", node);
    ip.id = `${uid}-place`; lp.htmlFor = ip.id;
    iw.id = `${uid}-work`; lw.htmlFor = iw.id;
    ih.id = `${uid}-hours`; lh.htmlFor = ih.id;
    ip.value = e.place; iw.value = e.work; ih.value = e.hours;

    $(".entry-no", node).textContent = count > 1 ? `Lavoro ${ei + 1}` : "";
    const rm = $(".btn-remove", node);
    rm.hidden = count <= 1;
    rm.addEventListener("click", () => removeEntry(di, e.id));

    ip.addEventListener("input", () => { e.place = ip.value; ip.classList.remove("invalid"); changed(); });
    ip.addEventListener("change", updatePlacesList);
    iw.addEventListener("input", () => { e.work = iw.value; autoGrow(iw); changed(); });
    ih.addEventListener("input", () => {
      e.hours = ih.value;
      ih.classList.toggle("invalid", !parseHours(ih.value).ok);
      updateTotals(); changed();
    });
    ih.addEventListener("blur", () => {
      const p = parseHours(ih.value);
      if (p.ok && !p.empty) { ih.value = fmtHours(p.value); e.hours = ih.value; }
    });
    return node;
  }

  function addEntry(di) {
    const day = state.days[di];
    const e = newEntry();
    day.entries.push(e);
    const dayNode = daysEl.querySelector(`[data-day="${di}"]`);
    rerenderDayEntries(di, dayNode);
    const ip = dayNode.querySelector(`[data-id="${e.id}"] .in-place`);
    if (ip) { ip.focus({ preventScroll: true }); ip.scrollIntoView({ block: "center", behavior: "auto" }); }
    changed();
  }

  function removeEntry(di, id) {
    const day = state.days[di];
    const e = day.entries.find((x) => x.id === id);
    if (!e) return;
    if ((e.place || e.work || e.hours) && !window.confirm("Rimuovere questo lavoro?")) return;
    day.entries = day.entries.filter((x) => x.id !== id);
    if (!day.entries.length) day.entries.push(newEntry());
    rerenderDayEntries(di, daysEl.querySelector(`[data-day="${di}"]`));
    updateTotals(); changed();
  }

  function rerenderDayEntries(di, dayNode) {
    const entriesEl = $(".entries", dayNode);
    entriesEl.innerHTML = "";
    const day = state.days[di];
    day.entries.forEach((e, ei) => entriesEl.appendChild(renderEntry(di, e, ei, day.entries.length)));
    $$("textarea.in-work", entriesEl).forEach(autoGrow);
  }

  function updateDayDates() {
    const dates = dayDates();
    $$(".day", daysEl).forEach((node, i) => {
      $(".day-date", node).textContent = dates[i] ? fmtDate(dates[i], false) : "";
    });
  }

  function updateTotals() {
    const t = fmtHours(totalHours());
    $("#total-inline").textContent = t;
    $("#total-bar").textContent = t;
    $$(".day", daysEl).forEach((node, i) => {
      let s = 0;
      state.days[i].entries.forEach((e) => { const p = parseHours(e.hours); if (p.ok) s += p.value; });
      $(".day-sum", node).textContent = s ? `${fmtHours(s)} ore` : "";
    });
  }

  function updatePlacesList() {
    const set = new Set();
    state.days.forEach((d) => d.entries.forEach((e) => { if (e.place.trim()) set.add(e.place.trim()); }));
    const dl = $("#places-list");
    dl.innerHTML = "";
    set.forEach((v) => { const o = document.createElement("option"); o.value = v; dl.appendChild(o); });
  }

  function changed() {
    germanReport = null; // any edit invalidates the German version
    pdfCache = null;
    hideError();
  }

  /* ---------------- header fields ---------------- */
  function bindHeader() {
    const emp = $("#employee"), df = $("#date-from"), dt = $("#date-to"), no = $("#report-no"), rem = $("#remarks");
    emp.addEventListener("input", () => { state.employee = emp.value; emp.classList.remove("invalid"); changed(); });
    no.addEventListener("input", () => { state.no = no.value; changed(); });
    rem.addEventListener("input", () => { state.remarks = rem.value; autoGrow(rem); changed(); });
    df.addEventListener("change", () => {
      state.from = df.value;
      const a = fromISO(df.value);
      if (a) {
        const end = new Date(a.getFullYear(), a.getMonth(), a.getDate() + 6);
        state.to = toISO(end); dt.value = state.to;
      }
      df.classList.remove("invalid"); dt.classList.remove("invalid");
      updateDayDates(); changed();
    });
    dt.addEventListener("change", () => {
      state.to = dt.value; dt.classList.remove("invalid"); updateDayDates(); changed();
    });

    // Default: current week, Monday → Sunday
    const today = new Date();
    const mon = new Date(today.getFullYear(), today.getMonth(), today.getDate() - weekdayIdx(today));
    const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
    state.from = toISO(mon); state.to = toISO(sun);
    df.value = state.from; dt.value = state.to;
  }

  /* ---------------- validation ---------------- */
  function showError(html) {
    const el = $("#form-error");
    el.innerHTML = html;
    el.hidden = false;
    el.scrollIntoView({ block: "center" });
  }
  function hideError() { $("#form-error").hidden = true; }

  function validate() {
    const problems = [];
    let firstBad = null;
    const mark = (el) => { el.classList.add("invalid"); if (!firstBad) firstBad = el; };

    if (!state.employee.trim()) { problems.push("Inserisci il <b>nome del lavoratore</b>."); mark($("#employee")); }
    const a = fromISO(state.from), b = fromISO(state.to);
    if (!a) { problems.push("Inserisci la <b>data di inizio</b>."); mark($("#date-from")); }
    if (!b) { problems.push("Inserisci la <b>data di fine</b>."); mark($("#date-to")); }
    if (a && b && b < a) { problems.push("La data di fine è prima della data di inizio."); mark($("#date-to")); }

    let badHours = 0, anyEntry = false;
    state.days.forEach((d, di) => {
      let daySum = 0;
      d.entries.forEach((e) => {
        if (e.place.trim() || e.work.trim() || e.hours.trim()) anyEntry = true;
        const p = parseHours(e.hours);
        if (!p.ok) { badHours++; mark(document.getElementById(`d${di}e${e.id}-hours`)); }
        else daySum += p.value;
      });
      if (daySum > 24) problems.push(`${DAYS_IT[di]}: più di 24 ore in un giorno.`);
    });
    if (badHours) problems.push("Alcune <b>ore</b> non sono valide. Scrivi per es. <b>8</b>, <b>8,5</b> o <b>7:30</b>.");
    if (!anyEntry) problems.push("Inserisci almeno un lavoro.");

    if (problems.length) {
      showError("<b>Controlla per favore:</b><ul>" + problems.map((p) => `<li>${p}</li>`).join("") + "</ul>");
      if (firstBad) setTimeout(() => firstBad.focus({ preventScroll: true }), 50);
      return false;
    }
    return true;
  }

  /* ---------------- translation ---------------- */
  async function onTranslate() {
    $$(".invalid").forEach((el) => el.classList.remove("invalid"));
    hideError();
    if (document.activeElement) document.activeElement.blur();
    if (!validate()) return;

    // Collect only the texts that must be translated (no names, dates, hours)
    const needed = new Set();
    const add = (t) => { const s = t.trim(); if (s && !translationCache.has(s)) needed.add(s); };
    state.days.forEach((d) => d.entries.forEach((e) => { add(e.place); add(e.work); }));
    add(state.remarks);

    setBusy(true);
    try {
      const list = Array.from(needed);
      if (list.length) {
        const out = await window.Translator.translateTexts(list);
        list.forEach((src, i) => translationCache.set(src, out[i]));
      }
      germanReport = buildGermanReport();
      pdfCache = null;
      renderPaper(germanReport);
      showView("preview");
    } catch (err) {
      const msg = (err && err.userMessage) || "La traduzione non è riuscita. Riprova.";
      showError(`<b>Errore di traduzione.</b><br>${escapeHtml(msg)}`);
      if (err && err.detail) console.warn("Translation error:", err.detail);
    } finally {
      setBusy(false);
    }
  }

  function tr(s) { const t = s.trim(); return t ? (translationCache.get(t) || t) : ""; }

  function buildGermanReport() {
    const dates = dayDates();
    const a = fromISO(state.from), b = fromISO(state.to);
    return {
      no: state.no.trim(),
      employee: state.employee.trim(),
      fromStr: fmtDate(a),
      toStr: fmtDate(b),
      totalStr: fmtHours(totalHours()),
      remarks: tr(state.remarks),
      days: state.days.map((d, i) => ({
        name: DAYS_DE[i],
        date: dates[i] ? fmtDate(dates[i]) : "",
        entries: d.entries
          .filter((e) => e.place.trim() || e.work.trim() || e.hours.trim())
          .map((e) => {
            const p = parseHours(e.hours);
            return { place: tr(e.place), work: tr(e.work), hoursStr: p.ok && !p.empty ? fmtHours(p.value) : "" };
          })
      }))
    };
  }

  function setBusy(on) {
    $("#loading").hidden = !on;
    ["#btn-translate", "#btn-translate-bar"].forEach((s) => { $(s).disabled = on; });
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  /* ---------------- German preview ---------------- */
  function renderPaper(rep) {
    const rows = rep.days.map((d) => {
      const entries = d.entries.length ? d.entries : [{ place: "", work: "", hoursStr: "" }];
      return entries.map((e, i) => `
        <tr class="${i === 0 ? "day-start" : ""}">
          ${i === 0 ? `<td class="c-day" rowspan="${entries.length}">${escapeHtml(d.name)}${d.date ? `<br><span class="p-date">${escapeHtml(d.date.slice(0, 6))}</span>` : ""}</td>` : ""}
          <td>${escapeHtml(e.place)}</td>
          <td style="white-space:pre-wrap">${escapeHtml(e.work)}</td>
          <td class="c-h">${escapeHtml(e.hoursStr)}</td>
        </tr>`).join("");
    }).join("");

    $("#paper").innerHTML = `
      <div class="p-top">
        <h1>Wochen-Rapport</h1>
        <div class="p-no">No. <span class="p-val">${escapeHtml(rep.no) || "&nbsp;"}</span></div>
      </div>
      <div class="p-line">
        <span class="p-label">vom</span><span class="p-val">${escapeHtml(rep.fromStr)}</span>
        <span class="p-label">bis</span><span class="p-val">${escapeHtml(rep.toStr)}</span>
      </div>
      <div class="p-line"><span class="p-label">Name des Arbeiters</span><span class="p-val">${escapeHtml(rep.employee)}</span></div>
      <table>
        <colgroup><col class="w-day"><col class="w-place"><col class="w-work"><col class="w-h"></colgroup>
        <thead><tr><th>Tag</th><th>Arbeitsplatz</th><th>Ausgeführte Arbeiten</th><th class="c-h">Stunden</th></tr></thead>
        <tbody>${rows}</tbody>
        <tfoot><tr class="p-total"><td colspan="3" style="text-align:right">Total Stunden</td><td class="c-h">${escapeHtml(rep.totalStr)}</td></tr></tfoot>
      </table>
      <div class="p-remarks"><span class="p-label"><b>Bemerkungen</b></span>
        <span class="p-val">${rep.remarks ? escapeHtml(rep.remarks) : "&nbsp;"}</span></div>`;
  }

  /* ---------------- PDF + sending ---------------- */
  function subjectLine(rep) {
    return `Wochenrapport – ${rep.employee} – ${rep.fromStr} – ${rep.toStr}`;
  }
  function fileName(rep) {
    const clean = (s) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
    return `Wochenrapport_${clean(rep.employee) || "Arbeiter"}_${clean(rep.fromStr)}-${clean(rep.toStr)}.pdf`;
  }

  /** Synchronous so the iPhone share sheet still counts as a direct tap. */
  function getPdf() {
    if (!germanReport) throw new Error("no report");
    if (pdfCache) return pdfCache;
    const doc = window.RapportPdf.build(germanReport);
    const blob = doc.output("blob");
    const filename = fileName(germanReport);
    let file = null;
    try { file = new File([blob], filename, { type: "application/pdf", lastModified: Date.now() }); } catch (_) { file = null; }
    pdfCache = { blob, file, filename };
    return pdfCache;
  }

  function status(msg, kind = "info") {
    const el = $("#send-status");
    el.className = `alert alert-${kind}`;
    el.innerHTML = msg;
    el.hidden = false;
  }

  function mailBody(rep) {
    return `Guten Tag\n\nIm Anhang sende ich den Wochenrapport von ${rep.employee} für die Woche vom ${rep.fromStr} bis ${rep.toStr} (Total ${rep.totalStr} Stunden).\n\nFreundliche Grüsse\n${rep.employee}`;
  }

  function onShare() {
    let pdf;
    try { pdf = getPdf(); } catch (e) { status("Impossibile creare il PDF. Riprova.", "error"); return; }
    const rep = germanReport;
    if (pdf.file && window.Sharer.canShareFile(pdf.file)) {
      window.Sharer.shareFile(pdf.file, subjectLine(rep))
        .then(() => status("✓ PDF condiviso. Se hai scelto Gmail, controlla che il destinatario sia <b>rapport@alne.ch</b> e premi Invia.", "ok"))
        .catch((err) => {
          if (err && err.name === "AbortError") return; // user closed the share sheet
          status("La condivisione non è riuscita. Usa l'alternativa qui sotto (Scarica il PDF + Apri Gmail).", "error");
          $("#alt-box").open = true;
        });
    } else {
      // Fallback (e.g. computer): download + prefilled Gmail
      window.Sharer.downloadBlob(pdf.blob, pdf.filename);
      status("Il PDF è stato scaricato. Ora si apre Gmail con destinatario e oggetto già compilati: <b>allega il PDF scaricato</b> e premi Invia.", "info");
      setTimeout(() => window.Sharer.openGmail(window.APP_CONFIG.RECIPIENT, subjectLine(rep), mailBody(rep)), 600);
    }
  }

  function onDownload() {
    try {
      const pdf = getPdf();
      window.Sharer.downloadBlob(pdf.blob, pdf.filename);
      status(`PDF scaricato: <b>${escapeHtml(pdf.filename)}</b>. Ora tocca «2. Apri Gmail».`, "info");
    } catch (e) { status("Impossibile creare il PDF. Riprova.", "error"); }
  }

  function onGmail() {
    const rep = germanReport;
    if (!rep) return;
    window.Sharer.openGmail(window.APP_CONFIG.RECIPIENT, subjectLine(rep), mailBody(rep));
  }

  function onViewPdf() {
    try { const pdf = getPdf(); window.Sharer.openBlob(pdf.blob, pdf.filename); }
    catch (e) { status("Impossibile creare il PDF. Riprova.", "error"); }
  }

  async function onCopyMail() {
    const ok = await window.Sharer.copyText(window.APP_CONFIG.RECIPIENT);
    status(ok ? "Indirizzo copiato: <b>rapport@alne.ch</b>. In Gmail tieni premuto il campo «A» → Incolla."
              : "Indirizzo: <b>rapport@alne.ch</b>", "info");
  }

  /* ---------------- views ---------------- */
  function showView(name) {
    const preview = name === "preview";
    $("#view-form").hidden = preview;
    $("#view-preview").hidden = !preview;
    document.body.classList.toggle("preview", preview);
    $("#send-status").hidden = true;
    window.scrollTo(0, 0);
  }

  function resetAll() {
    if (hasAnyData() && !window.confirm("Cancellare tutti i dati inseriti?")) return;
    window.removeEventListener("beforeunload", onBeforeUnload);
    window.location.reload();
  }

  function onBeforeUnload(e) {
    if (hasAnyData()) { e.preventDefault(); e.returnValue = ""; }
  }

  /* ---------------- keyboard handling (iPhone) ---------------- */
  function bindKeyboardHiding() {
    const coarse = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    if (!coarse) return;
    const isField = (el) => el && (el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && el.type !== "button"));
    document.addEventListener("focusin", (e) => { if (isField(e.target)) document.body.classList.add("keyboard-open"); });
    document.addEventListener("focusout", () => {
      setTimeout(() => { if (!isField(document.activeElement)) document.body.classList.remove("keyboard-open"); }, 120);
    });
  }

  /* ---------------- init ---------------- */
  function init() {
    bindHeader();
    renderDays();
    bindKeyboardHiding();
    $("#btn-translate").addEventListener("click", onTranslate);
    $("#btn-translate-bar").addEventListener("click", onTranslate);
    $("#btn-reset").addEventListener("click", resetAll);
    $("#btn-back").addEventListener("click", () => showView("form"));
    $("#btn-share").addEventListener("click", onShare);
    $("#btn-download").addEventListener("click", onDownload);
    $("#btn-gmail").addEventListener("click", onGmail);
    $("#btn-view-pdf").addEventListener("click", onViewPdf);
    $("#btn-copy-mail").addEventListener("click", onCopyMail);
    window.addEventListener("beforeunload", onBeforeUnload);

    if ("serviceWorker" in navigator && location.protocol === "https:") {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    }
    // Test hook (read-only access for automated checks; holds no storage)
    window.__rapport = { state, parseHours, totalHours, buildGermanReport: () => buildGermanReport(), getPdf };
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
