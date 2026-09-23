// Shared SDK loading + option helpers for the FormVue blocks.
// Each block is a single mode, but they all load the bundled per-mode SDK from
// the plugin's build/sdk/ directory (base URL injected by PHP as fvlcSdkBase).

// Global defaults from Settings → FormVue (injected by PHP).
export const defaults = window.fvlcDefaults || {};

// Base URL for the bundled SDK scripts; falls back to the plugin path.
const SDK_BASE = (window.fvlcSdkBase || "/wp-content/plugins/formvue-lead-capture/build/sdk").replace(/\/$/, "");

// Mode → bundle file, window global, and init method.
export const MODES = {
  inline: { bundle: "formvue-inline.js", global: "FormVueInline", method: "button" },
  modal: { bundle: "formvue-modal.js", global: "FormVueModal", method: "button" },
  contact: { bundle: "formvue-contact.js", global: "FormVueContact", method: "render" },
  content: { bundle: "formvue-content.js", global: "FormVueContent", method: "render" },
};

// Load a per-mode SDK bundle once. Concurrent calls for the same mode share a
// single in-flight Promise so we never append a duplicate <script> tag.
const loaded = new Set();
const pending = new Map();
export function loadSDK(mode) {
  const cfg = MODES[mode] || MODES.inline;
  if (window[cfg.global] || loaded.has(mode)) {
    loaded.add(mode);
    return Promise.resolve();
  }
  if (pending.has(mode)) {
    return pending.get(mode);
  }
  const promise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `${SDK_BASE}/${cfg.bundle}`;
    script.onload = () => {
      loaded.add(mode);
      pending.delete(mode);
      resolve();
    };
    script.onerror = (err) => {
      pending.delete(mode);
      reject(err);
    };
    document.head.appendChild(script);
  });
  pending.set(mode, promise);
  return promise;
}

// Resolve a tri-state select ("", "yes", "no") to a boolean or undefined.
export function triBool(value, fallback) {
  const raw = value !== "" && value != null ? value : fallback;
  if (raw === "" || raw == null) return undefined;
  return raw === true || ["1", "yes", "true", "on"].includes(String(raw).toLowerCase());
}

// Build the shared base SDK options (formId, embedId, locale, mobileNewTab,
// attribution) from a block's attributes. Button-appearance options are added
// per-block. `isButton` controls whether the placeholder formId is "preview".
// Keys the dedicated UTM fields own; ignored inside the params string.
const RESERVED_PARAM_KEYS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
]);

// Parse a query string ("a=b&c=d", leading "?" optional) into a flat map.
// Must stay in step with FVLC_Shortcode::parse_params(), or the editor preview
// and the front end disagree. Keys stay case-sensitive: they must match the
// form field names they prefill.
export function parseParams(raw) {
  if (typeof raw !== "string" || raw.trim() === "") return {};
  const params = {};
  new URLSearchParams(raw.trim().replace(/^\?/, "")).forEach((value, key) => {
    const name = key.trim();
    if (!/^[A-Za-z0-9_.-]+$/.test(name)) return;
    if (RESERVED_PARAM_KEYS.has(name.toLowerCase())) return;
    params[name] = value;
  });
  return params;
}

export function buildBaseOptions(mode, attributes) {
  const a = attributes;
  const resolvedFormId = a.formId || defaults.form_id || "";
  const options = { formId: resolvedFormId || "preview" };

  if (mode !== "inline") {
    const embedId = a.embedId || defaults.embed_id || "";
    if (embedId) options.id = embedId;
  }

  const locale = a.locale || defaults.locale || "";
  if (locale) options.locale = locale;

  const mnt = triBool(a.mobileNewTab, defaults.mobile_new_tab);
  if (mnt !== undefined) options.mobileNewTab = mnt;

  const attribution = {};
  const cid = a.campaignId || defaults.campaign_id || "";
  const cslug = a.campaignSlug || defaults.campaign_slug || "";
  if (cid) attribution.campaignId = cid;
  if (cslug) attribution.campaignSlug = cslug;
  const utm = {};
  const utmPairs = {
    source: a.utmSource || defaults.utm_source || "",
    medium: a.utmMedium || defaults.utm_medium || "",
    campaign: a.utmCampaign || defaults.utm_campaign || "",
    content: a.utmContent || defaults.utm_content || "",
    term: a.utmTerm || defaults.utm_term || "",
  };
  Object.entries(utmPairs).forEach(([k, v]) => {
    if (v) utm[k] = v;
  });
  if (Object.keys(utm).length) attribution.utm = utm;
  const pqp = triBool(a.passQueryParams, defaults.pass_query_params);
  if (pqp !== undefined) attribution.passQueryParams = pqp;
  const params = { ...parseParams(defaults.params), ...parseParams(a.params) };
  if (Object.keys(params).length) attribution.metadata = params;
  if (Object.keys(attribution).length) options.attribution = attribution;

  return options;
}

// Add inline/modal button-appearance options (text, label, size, colors, …) to
// an options object. `mode` gates inputBorder (inline-only).
export function applyButtonAppearance(mode, attributes, options) {
  const a = attributes;
  const text = a.text || defaults.text || "";
  const label = a.label || defaults.label || "";
  const size = a.size || defaults.size || "md";
  const width = a.width || defaults.width || "auto";
  const glass = a.glass || !!defaults.glass;
  const variant = a.variant || defaults.variant || "default";
  const borderRadius = a.borderRadius !== undefined ? a.borderRadius : 10;
  const buttonBorder = a.buttonBorder || defaults.button_border || "";

  if (text) options.text = text;
  if (label) options.label = label;
  if (size !== "md") options.size = size;
  if (width !== "auto") options.width = width;
  if (glass) options.glass = true;
  if (variant !== "default") options.variant = variant;
  if (borderRadius !== 10) options.borderRadius = borderRadius;
  if (buttonBorder) options.buttonBorder = buttonBorder;

  if (mode === "inline") {
    const inputBorder = a.inputBorder || defaults.input_border || "";
    if (inputBorder) options.inputBorder = inputBorder;
  }

  const colors = {};
  const bc = a.buttonColor || defaults.button_color || "";
  const btc = a.buttonTextColor || defaults.button_text_color || "";
  const lc = a.logoColor || defaults.logo_color || "";
  const lic = a.logoIconColor || defaults.logo_icon_color || "";
  const lac = a.labelColor || defaults.label_color || "";
  if (bc) colors.button = bc;
  if (btc) colors.buttonText = btc;
  if (lc) colors.logo = lc;
  if (lic) colors.logoIcon = lic;
  if (lac) colors.label = lac;
  if (Object.keys(colors).length > 0) options.colors = colors;

  return options;
}
