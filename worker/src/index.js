/**
 * Wochen-Rapport – translation proxy (Cloudflare Worker)
 *
 * Receives Italian texts from the website and translates them with DeepL.
 * The DeepL API key is stored as a Worker *secret* (DEEPL_API_KEY) and never
 * reaches the browser. No texts are logged or stored.
 *
 * Environment:
 *   DEEPL_API_KEY    (secret, required)  your DeepL key; keys ending in ":fx" use the Free API
 *   ALLOWED_ORIGINS  (variable, required) e.g. "https://your-name.github.io"
 *                    (comma-separated; no path, no trailing slash)
 *   SWISS_SPELLING   (variable, optional) "true" (default) → replace "ß" with "ss" (Swiss German)
 *
 * API:  POST /translate   { "texts": ["...", "..."] }  →  { "translations": ["...", "..."] }
 */

const MAX_TEXTS = 150;
const MAX_TEXT_LEN = 3000;
const MAX_TOTAL_LEN = 25000;
const CONTEXT =
  "Wochenrapport (Arbeitsrapport) eines Handwerkers/Bauarbeiters in der Schweiz: " +
  "Arbeitsplatz/Baustelle und ausgeführte Arbeiten.";

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function json(body, status, origin) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...(origin ? corsHeaders(origin) : {}),
    },
  });
}

function allowedOrigin(request, env) {
  const origin = request.headers.get("Origin") || "";
  const list = String(env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  return list.includes(origin) ? origin : null;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = allowedOrigin(request, env);

    if (request.method === "OPTIONS") {
      return origin ? new Response(null, { status: 204, headers: corsHeaders(origin) }) : new Response(null, { status: 403 });
    }
    if (url.pathname !== "/translate") return json({ error: "not_found" }, 404, origin);
    if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, origin);
    if (!origin) return json({ error: "origin_not_allowed" }, 403, null);
    if (!env.DEEPL_API_KEY) return json({ error: "server_not_configured" }, 500, origin);

    // ---- validate input ----
    const raw = await request.text();
    if (raw.length > MAX_TOTAL_LEN * 2 + 2000) return json({ error: "too_large" }, 413, origin);
    let body;
    try { body = JSON.parse(raw); } catch { return json({ error: "invalid_json" }, 400, origin); }
    const texts = body && body.texts;
    if (!Array.isArray(texts) || texts.length === 0 || !texts.every((t) => typeof t === "string")) {
      return json({ error: "invalid_texts" }, 400, origin);
    }
    if (texts.length > MAX_TEXTS) return json({ error: "too_many_texts" }, 413, origin);
    const total = texts.reduce((s, t) => s + t.length, 0);
    if (total > MAX_TOTAL_LEN || texts.some((t) => t.length > MAX_TEXT_LEN)) {
      return json({ error: "too_large" }, 413, origin);
    }

    // ---- call DeepL ----
    const key = env.DEEPL_API_KEY.trim();
    const endpoint = key.endsWith(":fx")
      ? "https://api-free.deepl.com/v2/translate"
      : "https://api.deepl.com/v2/translate";

    let res;
    try {
      res = await fetch(endpoint, {
        method: "POST",
        headers: {
          Authorization: `DeepL-Auth-Key ${key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          text: texts,
          source_lang: "IT",
          target_lang: "DE",
          context: CONTEXT,          // helps DeepL pick construction vocabulary; not translated, not billed
          preserve_formatting: true,
          split_sentences: "nonewlines",
        }),
      });
    } catch {
      return json({ error: "upstream_unreachable" }, 502, origin);
    }

    if (!res.ok) {
      // 456 = DeepL quota exceeded, 429 = too many requests, 403 = bad key
      const status = [429, 456].includes(res.status) ? res.status : 502;
      return json({ error: "upstream_error", upstream_status: res.status }, status, origin);
    }

    let data;
    try { data = await res.json(); } catch { return json({ error: "upstream_bad_response" }, 502, origin); }
    if (!data || !Array.isArray(data.translations) || data.translations.length !== texts.length) {
      return json({ error: "upstream_bad_response" }, 502, origin);
    }

    const swiss = String(env.SWISS_SPELLING ?? "true").toLowerCase() !== "false";
    const translations = data.translations.map((t) => {
      const s = String(t.text ?? "");
      return swiss ? s.replace(/ß/g, "ss").replace(/ẞ/g, "SS") : s;
    });

    return json({ translations }, 200, origin);
  },
};
