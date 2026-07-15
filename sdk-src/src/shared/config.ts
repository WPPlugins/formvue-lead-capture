import { collectContext, collectPageParams } from "./context.js";
import { resolveDynamicSlug } from "./dynamic-campaign-slug.js";

import type { FormVueInlineOptions, FormVueModalOptions, FormVueContactOptions, FormVueContentOptions } from "./schema-types.js";
import { SIZE_PRESETS, DEFAULT_COLORS, DEFAULTS } from "./defaults.js";

import type { BaseConfig, InlineConfig, ModalConfig, ContactConfig, ContentConfig, ResolvedAttribution } from "./types.js";

declare const __FORMVUE_API_URL__: string;
declare const __FORMVUE_SHARE_URL__: string;
const API_URL = __FORMVUE_API_URL__;
const SHARE_URL = __FORMVUE_SHARE_URL__;

const LOCAL_API_URL = "http://localhost:5001";
const LOCAL_SHARE_URL = "http://localhost:3000";

type BaseOptions = FormVueInlineOptions | FormVueModalOptions | FormVueContactOptions | FormVueContentOptions;

/**
 * Resolves the API origins. With `dev` off, the baked beta/prod URLs are used.
 * `dev: true` targets the local web proxy (share) + local backend (logo);
 * a string overrides both with a custom origin. Proxy paths are unchanged.
 */
function resolveOrigins(dev: boolean | string | undefined): { apiUrl: string; shareUrl: string } {
  if (!dev) return { apiUrl: API_URL, shareUrl: SHARE_URL };
  if (typeof dev === "string") return { apiUrl: dev, shareUrl: dev };
  return { apiUrl: LOCAL_API_URL, shareUrl: LOCAL_SHARE_URL };
}

function resolveAttribution(options: BaseOptions): ResolvedAttribution {
  const defaults = { source: "embed-button", medium: "embed-button" };
  const passthrough = options.attribution?.passQueryParams !== false;

  let pageUtm: Record<string, string> = {};
  let metadata: Record<string, string> = {};

  if (passthrough) {
    const page = collectPageParams();
    pageUtm = page.utm;
    metadata = page.metadata;
  }

  const staticUtm = options.attribution?.utm;

  const rawSlug = options.attribution?.campaignSlug;
  const campaignSlug =
    rawSlug === "auto" ? resolveDynamicSlug(window.location.pathname) : rawSlug;

  return {
    campaignId: options.attribution?.campaignId,
    campaignSlug,
    utm: {
      source: staticUtm?.source ?? pageUtm.source ?? defaults.source,
      medium: staticUtm?.medium ?? pageUtm.medium ?? defaults.medium,
      campaign: staticUtm?.campaign ?? pageUtm.campaign,
      content: staticUtm?.content ?? pageUtm.content,
      term: staticUtm?.term ?? pageUtm.term,
    },
    metadata,
  };
}

function buildShareUrl(shareOrigin: string, formId: string, attribution: ResolvedAttribution): string {
  const base = `${shareOrigin}/${formId}`;
  const params = new URLSearchParams();

  const { utm, metadata } = attribution;
  if (utm.source) params.set("utm_source", utm.source);
  if (utm.medium) params.set("utm_medium", utm.medium);
  if (utm.campaign) params.set("utm_campaign", utm.campaign);
  if (utm.content) params.set("utm_content", utm.content);
  if (utm.term) params.set("utm_term", utm.term);

  for (const [key, value] of Object.entries(metadata)) {
    params.set(key, value);
  }

  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

function resolveBase(options: BaseOptions): BaseConfig {
  const colors = { ...DEFAULT_COLORS, ...("colors" in options ? options.colors : {}) };
  const logoFill = colors.logoIcon.replace("#", "");
  const logoParams = new URLSearchParams({ formId: options.formId, fill: logoFill }).toString();
  const attribution = resolveAttribution(options);
  const { apiUrl, shareUrl: shareOrigin } = resolveOrigins(options.dev);

  return {
    formId: options.formId,
    embedApiUrl: shareOrigin,
    shareUrl: buildShareUrl(shareOrigin, options.formId, attribution),
    logoUrl: `${apiUrl}/logo.svg?${logoParams}`,
    locale: options.locale ?? DEFAULTS.locale,
    embed: collectContext(options._platform ?? DEFAULTS.platform),
    attribution,
    mobileNewTab: options.mobileNewTab,
    _formConfig: options._formConfig,
    preview: options.preview,
    onSubmit: options.onSubmit,
    onSuccess: options.onSuccess,
    onError: options.onError,
    onPreviewSubmit: options.onPreviewSubmit,
  };
}

export function resolveInlineConfig(options: FormVueInlineOptions): InlineConfig {
  const base = resolveBase(options);
  const colors = { ...DEFAULT_COLORS, ...options.colors };
  const sizePreset = SIZE_PRESETS[options.size ?? DEFAULTS.size];

  return {
    ...base,
    text: options.text ?? DEFAULTS.text,
    label: options.label ?? DEFAULTS.label,
    glass: options.glass ?? DEFAULTS.glass,
    width: options.width ?? DEFAULTS.width,
    height: options.height ?? sizePreset.height,
    fontSize: options.fontSize ?? sizePreset.fontSize,
    borderRadius: options.borderRadius ?? sizePreset.borderRadius,
    logoSize: sizePreset.logoSize,
    inputBorder: options.inputBorder ?? DEFAULTS.inputBorder,
    buttonBorder: options.buttonBorder ?? DEFAULTS.buttonBorder,
    variant: options.variant ?? DEFAULTS.variant,
    colors,
  };
}

export function resolveModalConfig(options: FormVueModalOptions): ModalConfig {
  const base = resolveBase(options);
  const colors = { ...DEFAULT_COLORS, ...options.colors };
  const sizePreset = SIZE_PRESETS[options.size ?? DEFAULTS.size];

  return {
    ...base,
    id: options.id ?? "",
    trigger: {
      text: options.text ?? DEFAULTS.text,
      label: options.label ?? DEFAULTS.label,
      glass: options.glass ?? DEFAULTS.glass,
      width: options.width ?? DEFAULTS.width,
      height: options.height ?? sizePreset.height,
      fontSize: options.fontSize ?? sizePreset.fontSize,
      borderRadius: options.borderRadius ?? sizePreset.borderRadius,
      logoSize: sizePreset.logoSize,
      buttonBorder: options.buttonBorder ?? DEFAULTS.buttonBorder,
      variant: options.variant ?? DEFAULTS.variant,
      colors,
    },
  };
}

export function resolveContactConfig(options: FormVueContactOptions): ContactConfig {
  const base = resolveBase(options);

  return {
    ...base,
    id: options.id ?? "",
    mobileRedirect: options.mobileRedirect ?? true,
  };
}

export function resolveContentConfig(options: FormVueContentOptions): ContentConfig {
  const base = resolveBase(options);

  return {
    ...base,
    id: options.id ?? "",
    mobileRedirect: options.mobileRedirect ?? true,
  };
}
