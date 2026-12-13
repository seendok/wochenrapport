/*
 * App configuration – the ONLY file you need to edit after deployment.
 *
 * TRANSLATE_URL: the address of YOUR Cloudflare Worker (see README, step 3),
 *   e.g. "https://wochenrapport-translate.YOUR-NAME.workers.dev/translate"
 *   The DeepL API key is NOT stored here – it lives only inside the Worker.
 *
 * RECIPIENT: the address the report is sent to.
 */
window.APP_CONFIG = {
  TRANSLATE_URL: "https://wochenrapport-translate.YOUR-SUBDOMAIN.workers.dev/translate",
  RECIPIENT: "rapport@alne.ch"
};
