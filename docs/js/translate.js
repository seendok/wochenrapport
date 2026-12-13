/*
 * Translation client. Sends ONLY the texts that need translating
 * (workplaces, work descriptions, remarks) to the Cloudflare Worker,
 * which forwards them to DeepL. No names, dates or hours are sent.
 */
(function () {
  "use strict";

  const TIMEOUT_MS = 30000;

  class TranslationError extends Error {
    constructor(userMessage, detail) {
      super(userMessage);
      this.userMessage = userMessage;
      this.detail = detail;
    }
  }

  function isConfigured() {
    const url = (window.APP_CONFIG && window.APP_CONFIG.TRANSLATE_URL) || "";
    return /^https?:\/\//.test(url) && !url.includes("YOUR-SUBDOMAIN");
  }

  /**
   * @param {string[]} texts Italian texts (non-empty)
   * @returns {Promise<string[]>} German texts, same order
   */
  async function translateTexts(texts) {
    if (!texts.length) return [];
    if (!isConfigured()) {
      throw new TranslationError(
        "Il servizio di traduzione non è ancora configurato. " +
        "(Impostare TRANSLATE_URL in js/config.js – vedi README.)",
        "not-configured"
      );
    }
    if (!navigator.onLine) {
      throw new TranslationError("Nessuna connessione Internet. Controlla la rete e riprova.", "offline");
    }

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    let res;
    try {
      res = await fetch(window.APP_CONFIG.TRANSLATE_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texts }),
        signal: ctrl.signal,
        cache: "no-store",
        credentials: "omit",
        referrerPolicy: "no-referrer"
      });
    } catch (err) {
      const msg = err && err.name === "AbortError"
        ? "La traduzione ci mette troppo tempo. Riprova tra poco."
        : "Impossibile contattare il servizio di traduzione. Controlla la connessione e riprova.";
      throw new TranslationError(msg, String(err));
    } finally {
      clearTimeout(timer);
    }

    let data = null;
    try { data = await res.json(); } catch (_) { /* ignore */ }

    if (!res.ok) {
      let msg = "La traduzione non è riuscita. Riprova tra qualche minuto.";
      if (res.status === 413) msg = "Il testo è troppo lungo per la traduzione. Accorcia le descrizioni.";
      if (res.status === 429 || res.status === 456) msg = "Limite di traduzione raggiunto. Riprova più tardi.";
      if (res.status === 403) msg = "Accesso al servizio di traduzione negato (configurazione).";
      throw new TranslationError(msg, `HTTP ${res.status} ${data && data.error ? data.error : ""}`);
    }
    if (!data || !Array.isArray(data.translations) || data.translations.length !== texts.length) {
      throw new TranslationError("Risposta di traduzione non valida. Riprova.", "bad-response");
    }
    return data.translations.map(String);
  }

  window.Translator = { translateTexts, isConfigured, TranslationError };
})();
