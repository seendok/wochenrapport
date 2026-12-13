/*
 * PDF generation – recreates the paper "Wochen-Rapport" on A4 portrait.
 * Uses jsPDF only (vendor/jspdf.umd.min.js). Row heights grow with the text,
 * the font shrinks slightly for very full weeks, and only if a week still
 * doesn't fit does the table continue on a second page (header repeated).
 *
 * Input (German report):
 * { no, employee, fromStr, toStr, totalStr, remarks,
 *   days: [{ name, date, entries: [{ place, work, hoursStr }] }] }
 */
(function () {
  "use strict";

  const MM_PER_PT = 25.4 / 72;
  const PAGE_W = 210, PAGE_H = 297;
  const M_L = 16, M_R = 14, M_T = 14, M_B = 13;
  const X0 = M_L, X_END = PAGE_W - M_R;               // 16 .. 196 → 180 mm
  const COLS = [29, 44, 87, 20];                       // Tag | Arbeitsplatz | Arbeiten | Stunden
  const XS = [X0];
  COLS.forEach((w, i) => XS.push(XS[i] + w));          // x borders
  const PAD_X = 1.8, PAD_Y = 1.6;
  const LINE_THIN = 0.2, LINE_THICK = 0.45;

  /* ---- WinAnsi-safe text (standard PDF fonts can't show other glyphs) ---- */
  const CP1252_EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
  function safe(str) {
    if (str == null) return "";
    let out = "";
    for (const ch of String(str).replace(/\r\n?/g, "\n").replace(/\t/g, " ")) {
      const c = ch.codePointAt(0);
      if (ch === "\n" || (c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff) || CP1252_EXTRA.includes(ch)) {
        out += ch;
      } else {
        const base = ch.normalize("NFKD").replace(/[̀-ͯ]/g, "");
        out += /^[\x20-\x7e]+$/.test(base) ? base : "";
      }
    }
    return out;
  }

  function lineH(fs) { return fs * MM_PER_PT * 1.22; }

  function buildRapportPdf(rep) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait", compress: true });
    doc.setProperties({
      title: safe(`Wochen-Rapport – ${rep.employee} – ${rep.fromStr} bis ${rep.toStr}`),
      subject: "Wochen-Rapport",
      author: safe(rep.employee),
      creator: "Wochen-Rapport Web-App"
    });
    doc.setLineHeightFactor(1.22);
    doc.setTextColor(0, 0, 0);
    doc.setDrawColor(0, 0, 0);

    /* ---------------- measurements ---------------- */
    function wrap(text, width, fs, bold) {
      doc.setFont("helvetica", bold ? "bold" : "normal");
      doc.setFontSize(fs);
      const t = safe(text).trim();
      if (!t) return [];
      return doc.splitTextToSize(t, width - 2 * PAD_X);
    }

    function measure(fs) {
      const lh = lineH(fs);
      const rowMin = Math.max(7, lh + 2 * PAD_Y + 1.6);
      const days = rep.days.map((d) => {
        const dayLines = [d.name].concat(d.date ? [d.date] : []);
        const rows = d.entries.map((e) => {
          const place = wrap(e.place, COLS[1], fs);
          const work = wrap(e.work, COLS[2], fs);
          const n = Math.max(place.length, work.length, 1);
          return { place, work, hours: safe(e.hoursStr), h: Math.max(rowMin, n * lh + 2 * PAD_Y), pad: false };
        });
        if (!rows.length) rows.push({ place: [], work: [], hours: "", h: rowMin, pad: true });
        const dayTextH = dayLines.length * lh + 2 * PAD_Y;
        return { name: d.name, date: d.date, dayLines, rows, dayTextH };
      });
      return { fs, lh, rowMin, days };
    }

    function blockH(day) {
      const h = day.rows.reduce((s, r) => s + r.h, 0);
      return Math.max(h, day.dayTextH);
    }
    function tableH(m) { return m.days.reduce((s, d) => s + blockH(d), 0); }

    /* ---------------- header ---------------- */
    function drawHeader() {
      let y = M_T + 8;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(21);
      doc.text("Wochen-Rapport", X0, y);

      // No.
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10.5);
      const noLabelX = X_END - 48;
      doc.text("No.", noLabelX, y);
      doc.setLineWidth(LINE_THIN);
      doc.line(noLabelX + 8, y + 1, X_END, y + 1);
      if (rep.no) {
        doc.setFont("helvetica", "bold");
        doc.text(safe(rep.no), noLabelX + 10, y);
      }

      // vom / bis
      y += 12;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10.5);
      const vomX = X0, bisX = X0 + 92;
      doc.text("vom", vomX, y);
      doc.line(vomX + 9, y + 1, bisX - 6, y + 1);
      doc.text("bis", bisX, y);
      doc.line(bisX + 7, y + 1, X_END, y + 1);
      doc.setFont("helvetica", "bold");
      doc.text(safe(rep.fromStr), vomX + 11, y);
      doc.text(safe(rep.toStr), bisX + 9, y);

      // Name des Arbeiters
      y += 10;
      doc.setFont("helvetica", "normal");
      doc.text("Name des Arbeiters", X0, y);
      doc.line(X0 + 36, y + 1, X_END, y + 1);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      const nameLines = doc.splitTextToSize(safe(rep.employee), X_END - X0 - 40);
      doc.text(nameLines[0] || "", X0 + 38, y);
      return y + 5;
    }

    function drawContinuationHeader(pageNo) {
      const y = M_T + 6;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(12);
      doc.text("Wochen-Rapport (Fortsetzung)", X0, y);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9.5);
      doc.text(safe(`${rep.employee} · ${rep.fromStr} – ${rep.toStr}`), X_END, y, { align: "right" });
      return y + 5;
    }

    const HEAD_ROW_H = 8.5;
    function drawTableHead(y) {
      const labels = ["Tag", "Arbeitsplatz", "Ausgeführte Arbeiten", "Stunden"];
      doc.setLineWidth(LINE_THICK);
      doc.rect(X0, y, X_END - X0, HEAD_ROW_H);
      doc.setLineWidth(LINE_THIN);
      for (let i = 1; i < XS.length - 1; i++) doc.line(XS[i], y, XS[i], y + HEAD_ROW_H);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      labels.forEach((l, i) => {
        if (i === 3) doc.text(l, XS[4] - PAD_X, y + 5.6, { align: "right" });
        else doc.text(safe(l), XS[i] + PAD_X, y + 5.6);
      });
      return y + HEAD_ROW_H;
    }

    /* ---------------- footer (total + remarks) ---------------- */
    function remarksLayout(fs) {
      const lines = wrap(rep.remarks, X_END - X0 - 28 + 2 * PAD_X, fs);
      const lh = Math.max(lineH(fs) + 1.6, 6.2);
      const n = Math.max(lines.length, 2);
      return { lines, lh, n, h: 9 /*total row*/ + 5 + n * lh + 2 };
    }

    function drawTotal(y) {
      const h = 9;
      // Stunden box with double underline like the paper form
      doc.setLineWidth(LINE_THICK);
      doc.rect(XS[3], y, COLS[3], h);
      doc.setLineWidth(LINE_THIN);
      doc.line(XS[3], y + h + 0.9, X_END, y + h + 0.9);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10.5);
      doc.text("Total Stunden", XS[3] - 3, y + 6, { align: "right" });
      doc.setFontSize(11);
      doc.text(safe(rep.totalStr), XS[4] - PAD_X, y + 6, { align: "right" });
      return y + h;
    }

    function drawRemarks(y, fs, lay) {
      y += 6;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10.5);
      doc.text("Bemerkungen", X0, y);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(fs);
      const tx = X0 + 26;
      doc.setLineWidth(LINE_THIN);
      for (let i = 0; i < lay.n; i++) {
        const base = y + i * lay.lh;
        if (lay.lines[i]) doc.text(lay.lines[i], tx, base);
        doc.line(i === 0 ? tx - 1 : X0, base + 1.2, X_END, base + 1.2);
      }
      return y + lay.n * lay.lh;
    }

    /* ---------------- rows ---------------- */
    function drawDayCell(day, yTop, yBot, m, cont) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(m.fs);
      let ty = yTop + PAD_Y + m.lh * 0.78;
      doc.text(safe(day.name) + (cont ? " (Forts.)" : ""), XS[0] + PAD_X, ty);
      if (day.date) {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(m.fs - 0.5);
        doc.text(safe(day.date), XS[0] + PAD_X, ty + m.lh);
      }
      doc.setLineWidth(LINE_THIN);
      doc.line(XS[0], yTop, XS[0], yBot);
      doc.line(XS[1], yTop, XS[1], yBot);
    }

    function drawRow(r, y, m) {
      const h = r.h;
      doc.setLineWidth(LINE_THIN);
      doc.line(XS[1], y + h, X_END, y + h);          // bottom line of the row (cols 2–4)
      for (let i = 2; i < XS.length; i++) doc.line(XS[i], y, XS[i], y + h);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(m.fs);
      const ty = y + PAD_Y + m.lh * 0.78;
      if (r.place.length) doc.text(r.place, XS[1] + PAD_X, ty);
      if (r.work.length) doc.text(r.work, XS[2] + PAD_X, ty);
      if (r.hours) {
        doc.setFont("helvetica", "bold");
        doc.text(r.hours, XS[4] - PAD_X, ty, { align: "right" });
      }
    }

    function drawDayBorder(y, thick) {
      doc.setLineWidth(thick ? LINE_THICK : LINE_THIN);
      doc.line(X0, y, X_END, y);
    }

    /* ---------------- choose layout ---------------- */
    const firstTop = M_T + 8 + 12 + 10 + 5 + HEAD_ROW_H; // after header + table head
    const pageBottom = PAGE_H - M_B;

    let m = null, lay = null, fits = false;
    for (const fs of [10, 9.5, 9, 8.5, 8]) {
      m = measure(fs);
      lay = remarksLayout(fs);
      if (firstTop + tableH(m) + lay.h <= pageBottom) { fits = true; break; }
    }

    if (fits) {
      // Pad days with empty ruled lines (like the paper form) as space allows.
      const avail = pageBottom - firstTop - lay.h;
      for (const target of [4, 3, 2]) {
        const trial = m.days.map((d) => Math.max(0, target - d.rows.length));
        const extra = trial.reduce((s, n) => s + n * m.rowMin, 0);
        if (tableH(m) + extra <= avail) {
          m.days.forEach((d, i) => {
            for (let k = 0; k < trial[i]; k++) d.rows.push({ place: [], work: [], hours: "", h: m.rowMin, pad: true });
          });
          break;
        }
      }
      // Stretch only the empty padding rows a little to fill the page (max 10 mm each).
      const padRows = m.days.flatMap((d) => d.rows.filter((r) => r.pad));
      const left = avail - tableH(m);
      if (padRows.length && left > 0) {
        const add = Math.min(left / padRows.length, 10 - m.rowMin);
        if (add > 0) padRows.forEach((r) => { r.h += add; });
      }
    } else {
      m = measure(8.5);
      lay = remarksLayout(8.5);
    }

    /* ---------------- draw ---------------- */
    let page = 1;
    let y = drawHeader();
    y = drawTableHead(y);

    for (const day of m.days) {
      // Ensure the day cell text fits: last row of the block stretches if needed
      const rowsH = day.rows.reduce((s, r) => s + r.h, 0);
      if (rowsH < day.dayTextH) day.rows[day.rows.length - 1].h += day.dayTextH - rowsH;

      // Never leave a day name alone at the bottom of a page
      if (y + Math.max(day.rows[0].h, day.dayTextH) > pageBottom) {
        drawDayBorder(y, true);
        doc.addPage();
        page++;
        y = drawTableHead(drawContinuationHeader(page));
      }
      let segTop = y, cont = false;
      drawDayBorder(y, true);
      for (let i = 0; i < day.rows.length; i++) {
        const r = day.rows[i];
        // Space needed: this row (+ for the very last row of the week, keep the total with it)
        if (y + r.h > pageBottom) {
          drawDayCell(day, segTop, y, m, cont);
          drawDayBorder(y, true);
          doc.addPage();
          page++;
          y = drawTableHead(drawContinuationHeader(page));
          segTop = y;
          cont = true;
          drawDayBorder(y, true);
        }
        drawRow(r, y, m);
        y += r.h;
      }
      drawDayCell(day, segTop, y, m, cont);
    }
    drawDayBorder(y, true);
    // outer frame thick verticals
    doc.setLineWidth(LINE_THICK);

    if (y + lay.h > pageBottom) {
      doc.addPage();
      page++;
      y = drawContinuationHeader(page) + 4;
    }
    y = drawTotal(y);
    drawRemarks(y, m.fs, lay);

    // Page numbers only if more than one page
    const pages = doc.getNumberOfPages();
    if (pages > 1) {
      for (let p = 1; p <= pages; p++) {
        doc.setPage(p);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8.5);
        doc.text(`Seite ${p} / ${pages}`, X_END, PAGE_H - 6, { align: "right" });
      }
    }
    return doc;
  }

  window.RapportPdf = { build: buildRapportPdf, safeText: safe };
})();
