/*
 * Sending the PDF.
 * A website cannot send e-mail by itself. We therefore:
 *  1) open the iPhone share sheet with the real PDF file (→ choose Gmail), or
 *  2) download the PDF + open a Gmail compose window with recipient/subject prefilled.
 */
(function () {
  "use strict";

  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(navigator.userAgent);

  function canShareFile(file) {
    try {
      return !!(navigator.canShare && navigator.share && navigator.canShare({ files: [file] }));
    } catch (_) { return false; }
  }

  /** Must be called directly inside a tap handler (user gesture). */
  async function shareFile(file, title) {
    // Only the file (+ title). Adding text can create an extra .txt attachment in some apps.
    await navigator.share({ files: [file], title });
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.rel = "noopener";
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  function openBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const w = window.open(url, "_blank");
    if (!w) downloadBlob(blob, filename);
    setTimeout(() => URL.revokeObjectURL(url), 120000);
  }

  function gmailUrls(to, subject, body) {
    const q = (o) => Object.entries(o).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
    return {
      app: `googlegmail:///co?${q({ to, subject, body })}`,
      web: `https://mail.google.com/mail/?view=cm&fs=1&${q({ to, su: subject, body })}`
    };
  }

  /** Opens Gmail with recipient/subject/body prefilled (app on iPhone, web elsewhere). */
  function openGmail(to, subject, body) {
    const u = gmailUrls(to, subject, body);
    if (isIOS) {
      let left = false;
      const onHide = () => { if (document.hidden) left = true; };
      document.addEventListener("visibilitychange", onHide);
      window.location.href = u.app;
      setTimeout(() => {
        document.removeEventListener("visibilitychange", onHide);
        // Gmail app not installed → open Gmail in the browser instead
        if (!left && !document.hidden) window.location.href = u.web;
      }, 1800);
    } else if (isAndroid) {
      window.location.href = u.web;
    } else {
      const w = window.open(u.web, "_blank", "noopener");
      if (!w) window.location.href = u.web;
    }
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (_) {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      let ok = false;
      try { ok = document.execCommand("copy"); } catch (_) { ok = false; }
      ta.remove();
      return ok;
    }
  }

  window.Sharer = { isIOS, canShareFile, shareFile, downloadBlob, openBlob, openGmail, gmailUrls, copyText };
})();
