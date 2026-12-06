/**
 * Shop checkout links — Revenue's sample-door offer on the success screen.
 *
 * Both calls go to formvu-web (`embedApiUrl`), never to Revenue directly: the
 * Worker bot-checks and signs them (`/api/so`, `/api/sc`). Not part of the
 * backend OpenAPI (`v1.d.ts`), like `/api/ga`. The form id is sent as the embed
 * holds it (`<formId>~<embedId>`); the Worker splits it.
 */

import { readCustomerAnalytics, type CheckoutJourney, type CustomerAnalyticsConfig } from "./customer-analytics.js";

export type ShopSurface = "embed_checkout";

/** A plain choice: the visitor picks one option, sent back as that string. */
export interface ShopOfferPlainChoice {
  label: string;
  options: string[];
}

/** A colour a catalog style is made in. Missing images are absent keys. */
export interface ShopOfferColor {
  key: string;
  label: string;
  /** The style in this colour (the product page's large image). */
  imageUrl?: string;
  /** A small sample of the colour (the colour tile). */
  swatchUrl?: string;
}

/** A catalog style (a product family) with the colours it is made in. */
export interface ShopOfferStyle {
  key: string;
  label: string;
  imageUrl?: string;
  /** Never empty: a style with no colour cannot be picked and is dropped. */
  colors: ShopOfferColor[];
}

/**
 * A catalog choice (Revenue's catalog families and their finishes): the
 * product step is a mini product page. Sent back as `{style, color}` keys.
 */
export interface ShopOfferCatalogChoice {
  label: string;
  styles: ShopOfferStyle[];
}

export type ShopOfferChoice = ShopOfferPlainChoice | ShopOfferCatalogChoice;

/** The keys of a catalog pick, as the checkout link request carries them. */
export interface ShopCatalogPick {
  style: string;
  color: string;
}

/** What a request sends for a choice: the option (plain) or the keys (catalog). */
export type ShopChoiceValue = string | ShopCatalogPick;

export function isCatalogChoice(choice: ShopOfferChoice): choice is ShopOfferCatalogChoice {
  return "styles" in choice;
}

/** Revenue's caps: 20 styles, 40 colours per style. */
export const MAX_OFFER_STYLES = 20;
export const MAX_STYLE_COLORS = 40;

/** Terms the visitor must accept before ordering (e.g. Measure Together's). */
export interface ShopOfferTerms {
  label: string;
  /** `https://` only. */
  url: string;
  /** Sent back as `termsAcceptedVersion`. */
  version: string;
}

export interface ShopOffer {
  key: string;
  /** The offer's name (e.g. "Sample door + color swatch"); older Revenue builds may omit it. */
  label?: string;
  ctaLabel: string;
  pitch?: string;
  choice?: ShopOfferChoice;
  /** What the visitor pays for the offer, before tax (a whole number of cents). */
  priceCents?: number;
  /**
   * The price for a visitor who takes the link and completes the form (cents).
   * Its presence marks a conditional offer: "send me the link" or "buy now at
   * full price" (`priceCents`).
   */
  linkPriceCents?: number;
  terms?: ShopOfferTerms;
  /** The offer's shipping line (e.g. Free Shipping at 0); absent when it has none. */
  shipping?: ShopOfferShipping;
}

export interface ShopOfferShipping {
  label: string;
  /** A whole number of cents; 0 = free. */
  priceCents: number;
}

export interface ShopCheckoutBody {
  offer: string;
  formLinkId?: string;
  /** A plain choice's option, or a catalog choice's `{style, color}` keys. */
  choice?: ShopChoiceValue;
  /** The offer's `terms.version` the visitor accepted; only for an offer with terms. */
  termsAcceptedVersion?: string;
  contact: { email: string; name?: string; phone?: string };
  shippingAddress: {
    line1: string;
    line2?: string;
    city: string;
    state: string;
    postalCode: string;
    country: "US";
  };
  utm?: { source?: string; medium?: string; campaign?: string; term?: string; content?: string };
  /** The visit's journey (ad funnel analytics); only when the workspace has analytics. */
  journey?: CheckoutJourney;
}

export type ShopCheckoutResult =
  | { kind: "url"; url: string }
  /** `field`: the request path an `invalid_request` names (`contact.email`, `shippingAddress`, `choice`, …). */
  | { kind: "refused"; code: string; retryAfterMs?: number; field?: string };

const SURFACE: ShopSurface = "embed_checkout";

function readString(value: unknown, max = 200): string | undefined {
  return typeof value === "string" && value.trim() && value.length <= max ? value : undefined;
}

/** An image URL the page may load: `https://` only, else absent. */
function readImageUrl(value: unknown): string | undefined {
  const url = readString(value, 2000);
  return url && /^https:\/\//.test(url) ? url : undefined;
}

function readColor(value: unknown): ShopOfferColor | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const key = readString(raw.key, 80);
  const label = readString(raw.label, 80);
  if (!key || !label) return null;
  const color: ShopOfferColor = { key, label };
  const imageUrl = readImageUrl(raw.imageUrl);
  if (imageUrl) color.imageUrl = imageUrl;
  const swatchUrl = readImageUrl(raw.swatchUrl);
  if (swatchUrl) color.swatchUrl = swatchUrl;
  return color;
}

/** Unique by key, first one wins (a repeated key could not be told apart in the request). */
function uniqueByKey<T extends { key: string }>(items: (T | null)[], max: number): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    if (!item || seen.has(item.key)) continue;
    seen.add(item.key);
    out.push(item);
    if (out.length === max) break;
  }
  return out;
}

function readStyle(value: unknown): ShopOfferStyle | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const key = readString(raw.key, 80);
  const label = readString(raw.label, 80);
  if (!key || !label || !Array.isArray(raw.colors)) return null;
  const colors = uniqueByKey(raw.colors.map(readColor), MAX_STYLE_COLORS);
  // A style with no readable colour cannot be ordered.
  if (colors.length === 0) return null;
  const style: ShopOfferStyle = { key, label, colors };
  const imageUrl = readImageUrl(raw.imageUrl);
  if (imageUrl) style.imageUrl = imageUrl;
  return style;
}

/**
 * The offer's choice, either shape; null when it cannot be shown (the offer
 * is then dropped: it could not be ordered correctly). Malformed styles and
 * colours are dropped, the valid ones kept.
 */
function readChoice(value: Record<string, unknown>): ShopOfferChoice | null {
  const label = readString(value.label, 80);
  if (!label) return null;
  if (Array.isArray(value.styles)) {
    const styles = uniqueByKey(value.styles.map(readStyle), MAX_OFFER_STYLES);
    return styles.length > 0 ? { label, styles } : null;
  }
  const options = Array.isArray(value.options)
    ? value.options.filter((o): o is string => typeof o === "string" && o.trim() !== "")
    : [];
  return options.length > 0 ? { label, options } : null;
}

/** The offer's shipping line; a malformed one is dropped (the offer stays). */
function readShipping(value: unknown): ShopOfferShipping | undefined {
  if (!value || typeof value !== "object") return undefined;
  const raw = value as Record<string, unknown>;
  const label = readString(raw.label, 80);
  if (!label || !Number.isSafeInteger(raw.priceCents) || (raw.priceCents as number) < 0) return undefined;
  return { label, priceCents: raw.priceCents as number };
}

function readOffer(value: unknown): ShopOffer | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const key = readString(raw.key, 40);
  const ctaLabel = readString(raw.ctaLabel, 80);
  if (!key || !ctaLabel) return null;
  const offer: ShopOffer = { key, ctaLabel };
  const label = readString(raw.label, 80);
  if (label) offer.label = label;
  const pitch = readString(raw.pitch, 200);
  if (pitch) offer.pitch = pitch;
  const choice = raw.choice as Record<string, unknown> | undefined;
  if (choice && typeof choice === "object") {
    // An offer whose style list is unreadable cannot be ordered correctly.
    const read = readChoice(choice);
    if (!read) return null;
    offer.choice = read;
  }
  if (Number.isSafeInteger(raw.priceCents) && (raw.priceCents as number) >= 0) {
    offer.priceCents = raw.priceCents as number;
  }
  if (Number.isSafeInteger(raw.linkPriceCents) && (raw.linkPriceCents as number) >= 0) {
    offer.linkPriceCents = raw.linkPriceCents as number;
  }
  const shipping = readShipping(raw.shipping);
  if (shipping) offer.shipping = shipping;
  if (raw.terms !== undefined && raw.terms !== null) {
    const terms = raw.terms as Record<string, unknown>;
    const label = typeof terms === "object" ? readString(terms.label, 120) : undefined;
    const url = typeof terms === "object" ? readString(terms.url, 500) : undefined;
    const version = typeof terms === "object" ? readString(terms.version, 40) : undefined;
    // An offer whose terms are unreadable cannot be accepted, so cannot be ordered.
    if (!label || !url || !/^https:\/\//.test(url) || !version) return null;
    offer.terms = { label, url, version };
  }
  return offer;
}

export interface ShopOffersAnswer {
  offers: ShopOffer[];
  /** The analytics settings of the workspace. Null when it has none. */
  analytics: CustomerAnalyticsConfig | null;
}

/** The offers for this form and the workspace's analytics target; empty / null on any failure. */
export async function fetchShopOffersAnswer(baseUrl: string, formId: string): Promise<ShopOffersAnswer> {
  try {
    const response = await fetch(
      `${baseUrl}/api/so/${encodeURIComponent(formId)}?surface=${SURFACE}`,
      { method: "GET", headers: { Accept: "application/json" } },
    );
    if (!response.ok) return { offers: [], analytics: null };
    const body = (await response.json()) as { offers?: unknown; analytics?: unknown };
    const analytics = readCustomerAnalytics(body?.analytics);
    if (!Array.isArray(body?.offers)) return { offers: [], analytics };
    return { offers: body.offers.map(readOffer).filter((o): o is ShopOffer => o !== null), analytics };
  } catch {
    return { offers: [], analytics: null };
  }
}

/** The offers for this form on the embed's success screen; `[]` on any failure. */
export async function fetchShopOffers(baseUrl: string, formId: string): Promise<ShopOffer[]> {
  return (await fetchShopOffersAnswer(baseUrl, formId)).offers;
}

/** Ask for a checkout link. Never throws: a network failure is `refused` / `network`. */
export async function requestShopCheckout(
  baseUrl: string,
  formId: string,
  body: ShopCheckoutBody,
): Promise<ShopCheckoutResult> {
  let response: Response;
  try {
    response = await fetch(
      `${baseUrl}/api/sc/${encodeURIComponent(formId)}?surface=${SURFACE}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(body),
      },
    );
  } catch {
    return { kind: "refused", code: "network" };
  }
  let payload: Record<string, unknown> = {};
  try {
    payload = ((await response.json()) ?? {}) as Record<string, unknown>;
  } catch {
    // A non-JSON answer is treated as an unknown refusal below.
  }
  if (response.ok && typeof payload.url === "string" && /^https:\/\//.test(payload.url)) {
    return { kind: "url", url: payload.url };
  }
  const code = typeof payload.code === "string" ? payload.code : "unknown";
  const retryAfterMs =
    typeof payload.retryAfterMs === "number" && payload.retryAfterMs >= 0 ? payload.retryAfterMs : undefined;
  const field = typeof payload.field === "string" && payload.field ? payload.field : undefined;
  return {
    kind: "refused",
    code,
    ...(retryAfterMs === undefined ? {} : { retryAfterMs }),
    ...(field === undefined ? {} : { field }),
  };
}
