/**
 * Sends the checkout embed events to the PostHog project of the workspace. It
 * uses `fetch`, not posthog-js. It also builds the journey that goes with the
 * checkout request (`/api/sc`) and the SMS link request (`/api/fl`). A journey
 * ID identifies one visitor across devices. Revenue stores it.
 *
 * If `GET /api/so` gives no `analytics` settings, this module does nothing.
 *
 * Consent. The page's consent manager (TCF, else Google Consent Mode), Global
 * Privacy Control (ads only) and the page's PostHog opt-out come before the
 * workspace default. A denial wins. If a TCF manager is on the page but does
 * not answer, both purposes are denied. Without analytics consent, the embed
 * sends no event and stores nothing. The journey still carries the consent
 * decisions to Revenue. Click IDs go only with ads consent.
 *
 * First touch. The embed keeps the first landing page and its UTM values for
 * the browser session, so the first ad gets the credit after the visitor goes
 * to another page.
 *
 * Analytics never stops checkout. Nothing here throws.
 */

export const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_id", "utm_term", "utm_content"] as const;
export type UtmKey = (typeof UTM_KEYS)[number];
export const UTM_MAX_LENGTH = 200;
export const TOKEN_PREFIXES = ["wc_order_", "phc_"] as const;

/** The events that this embed sends. Revenue sends `checkout_submitted` and the order events. */
export type EmbedEventName = "checkout_started" | "checkout_redirected";
export type Surface = "embed_checkout";

const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const PHONE_SHAPE = /^\+?[\d\s().-]+$/;

function isPhone(value: string): boolean {
  // A string of only digits is an ID, such as a Meta campaign ID.
  if (/^\d+$/.test(value) || ISO_DATE.test(value) || !PHONE_SHAPE.test(value)) return false;
  const digits = value.match(/\d/g)?.length ?? 0;
  return digits >= 7 && digits <= 15;
}

/** True when a value looks like an email address or a phone number. */
export function looksLikePii(value: string): boolean {
  const v = value.trim();
  return EMAIL.test(v) || isPhone(v);
}

function looksLikeUrl(value: string): boolean {
  const v = value.trim().toLowerCase();
  return v.includes("://") || v.startsWith("www.");
}

/** True for a known token prefix, or for 16 or more characters with letters and digits. */
export function isTokenLikeSegment(segment: string): boolean {
  if (TOKEN_PREFIXES.some((prefix) => segment.startsWith(prefix))) return true;
  return segment.length >= 16 && /[A-Za-z]/.test(segment) && /\d/.test(segment);
}

/** A `key=` or `tid=` query pair: the shop's order key or a form link ID. */
const CAPABILITY_PAIR = /(?:^|[?&;#\s])(?:key|tid)=/i;
const UUID_ANYWHERE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/**
 * True when a value can contain a link capability: a known token prefix, a
 * `key=` or `tid=` pair, a UUID, or a part of 20 or more characters with
 * letters and digits (split on spaces, `_`, `.` and `-`). This is the same rule
 * as Revenue's `looksLikeCapability`. Path segments use `isTokenLikeSegment`.
 */
export function looksLikeCapability(value: string): boolean {
  const v = value.trim();
  return (
    TOKEN_PREFIXES.some((prefix) => v.includes(prefix)) ||
    CAPABILITY_PAIR.test(v) ||
    UUID_ANYWHERE.test(v) ||
    v.split(/[\s_.\-]+/).some((part) => part.length >= 20 && /[A-Za-z]/.test(part) && /\d/.test(part))
  );
}

/** The contract UTM keys, without values that are too long or look like PII, a URL or a capability. */
export function sanitizeUtm(input: Record<string, unknown>): Partial<Record<UtmKey, string>> {
  const out: Partial<Record<UtmKey, string>> = {};
  for (const key of UTM_KEYS) {
    const value = input[key];
    if (typeof value !== "string") continue;
    const trimmed = value.trim();
    if (
      !trimmed ||
      trimmed.length > UTM_MAX_LENGTH ||
      looksLikePii(trimmed) ||
      looksLikeUrl(trimmed) ||
      looksLikeCapability(trimmed)
    )
      continue;
    out[key] = trimmed;
  }
  return out;
}

/** The path with each token-like segment replaced by `:token`. */
export function pathTemplate(pathname: string): string {
  return pathname
    .split("/")
    .map((segment) => {
      if (segment === "") return segment;
      const decoded = safe(() => decodeURIComponent(segment), segment);
      return isTokenLikeSegment(segment) || looksLikePii(decoded) || looksLikeCapability(decoded)
        ? ":token"
        : segment;
    })
    .join("/");
}

// ---------------------------------------------------------------------------
// The target, from GET offers.

export interface CustomerAnalyticsConfig {
  projectToken: string;
  /** The workspace's ingestion host, without a trailing slash. */
  host: string;
  /** Applied when the page has no consent manager. */
  consentDefault: { analytics: boolean; ads: boolean };
  /** The public ID of the workspace. Without it, the embed sends no events. It still sends the journey. */
  workspace?: string;
}

const PROJECT_TOKEN = /^[A-Za-z0-9_-]{1,200}$/;

/** The `analytics` settings from GET offers. Null when they are missing or not valid. Analytics is then off. */
export function readCustomerAnalytics(value: unknown): CustomerAnalyticsConfig | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.projectToken !== "string" || !PROJECT_TOKEN.test(raw.projectToken)) return null;
  if (typeof raw.host !== "string") return null;
  let host: URL;
  try {
    host = new URL(raw.host);
  } catch {
    return null;
  }
  const local = host.protocol === "http:" && (host.hostname === "localhost" || host.hostname === "127.0.0.1");
  if (host.protocol !== "https:" && !local) return null;
  const defaults = (raw.consentDefault ?? {}) as Record<string, unknown>;
  const config: CustomerAnalyticsConfig = {
    projectToken: raw.projectToken,
    host: `${host.origin}${host.pathname.replace(/\/+$/, "")}`,
    // Without a default, both purposes are denied, as in Revenue.
    consentDefault: { analytics: defaults.analytics === true, ads: defaults.ads === true },
  };
  if (typeof raw.workspace === "string" && raw.workspace.trim() && raw.workspace.length <= 80) {
    config.workspace = raw.workspace.trim();
  }
  return config;
}

// ---------------------------------------------------------------------------
// Consent.

export type ConsentSource = "cmp" | "gpc" | "posthog_opt_out" | "workspace_default";
export interface ConsentDecision {
  state: "granted" | "denied";
  source: ConsentSource;
}
export interface JourneyConsent {
  analytics: ConsentDecision;
  ads: ConsentDecision;
}

type Purposes = { analytics?: boolean; ads?: boolean };
type AnyWindow = Window & Record<string, any>;

/** How long a TCF consent manager can take to answer. After this time, both purposes are denied. */
export const CMP_TIMEOUT_MS = 500;

/**
 * A TCF manager that did not answer in time, or failed. Nothing is sent, and
 * the journey carries it as a workspace-default denial, never as the
 * manager's own: Revenue keeps that as a default-class denial (never on the
 * contact) until the manager answers.
 */
const UNANSWERED: Purposes & { unanswered: true } = { analytics: false, ads: false, unanswered: true };

/**
 * TCF v2. Analytics needs purposes 1 and 8. Ads needs purposes 1, 4 and 7.
 * Null when the page has no TCF manager or GDPR does not apply. A manager that
 * does not answer in time, or fails, denies both purposes (`UNANSWERED`).
 */
function tcfPurposes(win: AnyWindow): Promise<(Purposes & { unanswered?: true }) | null> {
  const api = win.__tcfapi;
  if (typeof api !== "function") return Promise.resolve(null);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(UNANSWERED), CMP_TIMEOUT_MS);
    const done = (value: (Purposes & { unanswered?: true }) | null) => {
      clearTimeout(timer);
      resolve(value);
    };
    try {
      api("getTCData", 2, (data: any, success: boolean) => {
        try {
          if (success && data?.gdprApplies === false) return done(null);
          // No answer yet: a failure, the banner still open, or no consents.
          if (!success || !data || data.eventStatus === "cmpuishown" || !data.purpose?.consents) {
            return done(UNANSWERED);
          }
          const c = data.purpose.consents as Record<string, boolean>;
          done({ analytics: !!(c[1] && c[8]), ads: !!(c[1] && c[4] && c[7]) });
        } catch {
          done(UNANSWERED);
        }
      });
    } catch {
      done(UNANSWERED);
    }
  });
}

/**
 * Google Consent Mode: gtag's own state (a GTM consent template updates only
 * this), else the last `consent` commands in `dataLayer`.
 */
function consentModePurposes(win: AnyWindow): Purposes | null {
  const keys = ["analytics_storage", "ad_storage", "ad_user_data"];
  const state: Record<string, string> = {};
  for (const item of Array.isArray(win.dataLayer) ? win.dataLayer : []) {
    if (!item || item[0] !== "consent" || (item[1] !== "default" && item[1] !== "update")) continue;
    const values = item[2];
    if (!values || typeof values !== "object") continue;
    for (const key of keys) {
      if (values[key] === "granted" || values[key] === "denied") state[key] = values[key];
    }
  }
  // gtag's own state wins for each key it has.
  const entries = win.google_tag_data?.ics?.entries;
  if (entries && typeof entries === "object") {
    for (const key of keys) {
      const entry = entries[key];
      const granted = entry?.update ?? entry?.default;
      if (typeof granted === "boolean") state[key] = granted ? "granted" : "denied";
    }
  }
  const out: Purposes = {};
  if (state.analytics_storage) out.analytics = state.analytics_storage === "granted";
  if (state.ad_storage) out.ads = state.ad_storage === "granted" && state.ad_user_data !== "denied";
  return out.analytics === undefined && out.ads === undefined ? null : out;
}

function globalPrivacyControl(win: AnyWindow): boolean {
  return (win.navigator as Navigator & { globalPrivacyControl?: boolean } | undefined)?.globalPrivacyControl === true;
}

/** The page's PostHog opt-out: the instance's own answer, or posthog-js's stored flag for this token. */
function postHogOptedOut(win: AnyWindow, token: string): boolean {
  try {
    if (win.posthog?.has_opted_out_capturing?.() === true) return true;
  } catch {
    // An unreadable instance is no signal.
  }
  const key = `__ph_opt_in_out_${token}`;
  if (readCookie(win, key) === "0") return true;
  try {
    return win.localStorage?.getItem(key) === "0";
  } catch {
    return false;
  }
}

/** The decisions for this visit. Explicit signals beat the default; a denial beats a grant. */
export async function resolveConsent(config: CustomerAnalyticsConfig, win: AnyWindow = window): Promise<JourneyConsent> {
  return (await resolveConsentWithSource(config, win)).consent;
}

/** The decisions, and whether a TCF manager made them (else Consent Mode or nothing did). */
async function resolveConsentWithSource(
  config: CustomerAnalyticsConfig,
  win: AnyWindow,
): Promise<{ consent: JourneyConsent; byTcf: boolean }> {
  let cmp: (Purposes & { unanswered?: true }) | null = null;
  let byTcf = false;
  try {
    cmp = await tcfPurposes(win);
    byTcf = cmp !== null;
    if (cmp === null) cmp = consentModePurposes(win);
  } catch {
    cmp = null;
  }
  const gpc = safe(() => globalPrivacyControl(win), false);
  const optedOut = safe(() => postHogOptedOut(win, config.projectToken), false);

  const decide = (purpose: "analytics" | "ads"): ConsentDecision => {
    const fromCmp = cmp?.[purpose];
    if (cmp?.unanswered) {
      // Revenue keeps a claimed default denial as default-class: never on the
      // contact, replaced by any later explicit answer or default claim.
      if (purpose === "ads" && gpc) return { state: "denied", source: "gpc" };
      if (optedOut) return { state: "denied", source: "posthog_opt_out" };
      return { state: "denied", source: "workspace_default" };
    }
    if (fromCmp === false) return { state: "denied", source: "cmp" };
    if (purpose === "ads" && gpc) return { state: "denied", source: "gpc" };
    if (optedOut) return { state: "denied", source: "posthog_opt_out" };
    if (fromCmp === true) return { state: "granted", source: "cmp" };
    return { state: config.consentDefault[purpose] ? "granted" : "denied", source: "workspace_default" };
  };
  return { consent: { analytics: decide("analytics"), ads: decide("ads") }, byTcf };
}

// ---------------------------------------------------------------------------
// Ids.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** What Revenue accepts as an anonymous id. */
const ANONYMOUS_ID = /^[A-Za-z0-9_.:-]{1,128}$/;
const CLICK_ID = /^[A-Za-z0-9_.:-]{1,500}$/;

export function newUuid(): string {
  try {
    const uuid = globalThis.crypto?.randomUUID?.();
    if (uuid) return uuid;
  } catch {
    // Fall back below.
  }
  const bytes = new Uint8Array(16);
  try {
    globalThis.crypto.getRandomValues(bytes);
  } catch {
    for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function readCookie(win: AnyWindow, name: string): string | undefined {
  const cookies = String(win.document?.cookie ?? "");
  for (const part of cookies.split(";")) {
    const index = part.indexOf("=");
    if (index < 0 || part.slice(0, index).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(index + 1).trim());
    } catch {
      return part.slice(index + 1).trim();
    }
  }
  return undefined;
}

function safe<T>(read: () => T, fallback: T): T {
  try {
    return read();
  } catch {
    return fallback;
  }
}

const validAnonymousId = (value: unknown): value is string =>
  typeof value === "string" && ANONYMOUS_ID.test(value);

/** A first-party random ID. Call this only with analytics consent. */
export function resolveAnonymousId(token: string, win: AnyWindow = window, memory: { id?: string } = {}): string {
  if (memory.id) return memory.id;
  const key = `fv_aid_${token}`;
  const stored = safe(() => win.localStorage?.getItem(key), null);
  if (validAnonymousId(stored)) return (memory.id = stored);
  const id = newUuid();
  memory.id = id;
  safe(() => win.localStorage?.setItem(key, id), undefined);
  return id;
}

// ---------------------------------------------------------------------------
// The journey and the capture.

export interface ClickIds {
  fbclid?: string;
  fbc?: string;
  fbp?: string;
}

/** The journey as the `/api/sc` body carries it (the edge adds the IP and the user agent). */
export interface CheckoutJourney {
  journeyId: string;
  anonymousId?: string;
  consent: JourneyConsent;
  utm?: Partial<Record<UtmKey, string>>;
  clickIds?: ClickIds;
  /** `origin + route template`: no query, no fragment, no token. */
  landingPage?: string;
}

export interface CustomerCapture {
  /** The journey for the order request. Undefined only when it could not be built. Never rejects. */
  journey(): Promise<CheckoutJourney | undefined>;
  /** Sends one event when the visitor gave analytics consent. Never rejects. */
  capture(event: EmbedEventName, props?: { offer_key?: string }): Promise<void>;
}

/** Waits for `promise` for `ms` or less. Undefined on a timeout or a failure. */
export function within<T>(promise: Promise<T>, ms: number): Promise<T | undefined> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(undefined), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(undefined);
      },
    );
  });
}

interface Landing {
  host: string;
  origin: string;
  path: string;
  params: Record<string, string>;
}

/** The query keys that the first landing page keeps: the UTM keys and the Meta click ID. */
const LANDING_KEYS = new Set<string>([...UTM_KEYS, "fbclid"]);

export function createCustomerCapture(
  config: CustomerAnalyticsConfig,
  options: { surface: Surface; win?: AnyWindow },
): CustomerCapture {
  const win = options.win ?? (window as AnyWindow);
  const memory: { id?: string } = {};
  let journeyId: string | undefined;
  const journeyKey = `fv_journey_${config.projectToken}`;
  const landingKey = `fv_landing_${config.projectToken}`;
  let firstLanding: Landing | undefined;
  /** The last consent answer. An event uses it, so a slow consent manager never makes the redirect wait. */
  let latestConsent: JourneyConsent | undefined;

  /** Whether a TCF manager made the last decision (Consent Mode then has no say). */
  let latestByTcf = false;

  async function freshConsent(): Promise<JourneyConsent> {
    const { consent, byTcf } = await resolveConsentWithSource(config, win);
    latestConsent = consent;
    latestByTcf = byTcf;
    return consent;
  }

  function currentLanding(): Landing {
    const location = win.location;
    const params: Record<string, string> = {};
    for (const [key, value] of new URLSearchParams(location.search)) {
      if (LANDING_KEYS.has(key)) params[key] = value;
    }
    return {
      host: location.host as string,
      origin: location.origin as string,
      path: pathTemplate(location.pathname || "/"),
      params,
    };
  }

  // Read the page now, before an async consent answer or a client-side
  // navigation can change it.
  const pageAtLoad = safe(currentLanding, undefined);

  /**
   * The first landing page of the browser session. A page stored by an earlier
   * load comes first, else the page loaded with this embed. The embed writes it
   * to sessionStorage only with analytics consent, else it keeps it in memory.
   * The stored copy keeps the clean UTM values only, and the Meta click ID only
   * with ads consent.
   */
  function landing(consent: { analytics: boolean; ads: boolean }): Landing {
    if (!firstLanding) {
      const stored = safe(() => win.sessionStorage?.getItem(landingKey), null);
      const parsed = safe(() => (stored ? (JSON.parse(stored) as Partial<Landing>) : undefined), undefined);
      const origin = safe(() => win.location.origin as string, undefined);
      if (
        origin !== undefined &&
        parsed?.origin === origin &&
        typeof parsed.path === "string" &&
        parsed.params &&
        typeof parsed.params === "object"
      ) {
        // Stored by another build or another script: only this origin, only a
        // path (no query or fragment), cleaned again. The host is the page's.
        const host = safe(() => win.location.host as string, undefined);
        const path = (parsed.path as string).split(/[?#]/)[0] ?? "";
        const params = parsed.params as Record<string, unknown>;
        const fbclid = typeof params.fbclid === "string" ? params.fbclid.trim() : undefined;
        if (host && path.startsWith("/")) {
          firstLanding = {
            origin,
            host,
            path: pathTemplate(path),
            params: {
              ...sanitizeUtm(params),
              ...(fbclid && CLICK_ID.test(fbclid) ? { fbclid } : {}),
            } as Record<string, string>,
          };
        }
      }
    }
    firstLanding ??= pageAtLoad ?? currentLanding();
    if (consent.analytics) {
      const page = firstLanding;
      const fbclid = page.params.fbclid?.trim();
      const keepClickId = consent.ads && fbclid !== undefined && CLICK_ID.test(fbclid);
      const params = { ...sanitizeUtm(page.params), ...(keepClickId ? { fbclid } : {}) };
      safe(() => win.sessionStorage?.setItem(landingKey, JSON.stringify({ ...page, params })), undefined);
    }
    return firstLanding;
  }

  /** One ID for each visit. Kept in sessionStorage only with analytics consent, else in memory. */
  function currentJourneyId(analytics: boolean): string {
    if (!journeyId && analytics) {
      const stored = safe(() => win.sessionStorage?.getItem(journeyKey), null);
      if (stored && UUID.test(stored)) journeyId = stored.toLowerCase();
    }
    journeyId ??= newUuid();
    if (analytics) safe(() => win.sessionStorage?.setItem(journeyKey, journeyId!), undefined);
    return journeyId;
  }

  function clickIds(params: Record<string, string>): ClickIds | undefined {
    const out: ClickIds = {};
    const fbclid = params.fbclid?.trim();
    if (fbclid && CLICK_ID.test(fbclid)) out.fbclid = fbclid;
    const fbc = readCookie(win, "_fbc");
    if (fbc && CLICK_ID.test(fbc)) out.fbc = fbc;
    const fbp = readCookie(win, "_fbp");
    if (fbp && CLICK_ID.test(fbp)) out.fbp = fbp;
    return Object.keys(out).length > 0 ? out : undefined;
  }

  // Keep the landing page of this load before the visitor goes to another page.
  void freshConsent()
    .then((consent) =>
      landing({ analytics: consent.analytics.state === "granted", ads: consent.ads.state === "granted" }),
    )
    .catch(() => undefined);

  async function journey(): Promise<CheckoutJourney | undefined> {
    try {
      const consent = await freshConsent();
      const analytics = consent.analytics.state === "granted";
      const page = landing({ analytics, ads: consent.ads.state === "granted" });
      const out: CheckoutJourney = { journeyId: currentJourneyId(analytics), consent };
      if (analytics) out.anonymousId = resolveAnonymousId(config.projectToken, win, memory);
      const utm = sanitizeUtm(page.params);
      if (Object.keys(utm).length > 0) out.utm = utm;
      if (consent.ads.state === "granted") {
        const ids = clickIds(page.params);
        if (ids) out.clickIds = ids;
      }
      if (/^https?:\/\//.test(page.origin)) out.landingPage = `${page.origin}${page.path}`;
      return out;
    } catch {
      return undefined;
    }
  }

  async function capture(event: EmbedEventName, props: { offer_key?: string } = {}): Promise<void> {
    try {
      // `checkout_redirected` uses the grant of the order request, which asked
      // just before the redirect, so a slow consent manager cannot lose it. The
      // signals that answer at once are read again. Every other event asks now.
      const cached =
        event === "checkout_redirected" && latestConsent?.analytics.state === "granted"
          ? latestConsent
          : undefined;
      if (
        cached &&
        (safe(() => postHogOptedOut(win, config.projectToken), false) ||
          // Consent Mode is read again unless a TCF manager made the decision, as in resolveConsent.
          (!latestByTcf && safe(() => consentModePurposes(win)?.analytics === false, false)))
      )
        return;
      const consent = cached ?? (await freshConsent());
      if (consent.analytics.state !== "granted" || !config.workspace) return;
      const page = landing({ analytics: true, ads: consent.ads.state === "granted" });
      const utm = sanitizeUtm(page.params);
      const query = new URLSearchParams(utm as Record<string, string>).toString();
      const body = JSON.stringify({
        api_key: config.projectToken,
        event,
        distinct_id: resolveAnonymousId(config.projectToken, win, memory),
        properties: {
          ...(props.offer_key ? { offer_key: props.offer_key } : {}),
          ...utm,
          workspace: config.workspace,
          surface: options.surface,
          journey_id: currentJourneyId(true),
          landing_host: page.host,
          landing_path: page.path,
          $current_url: `${page.origin}${page.path}${query ? `?${query}` : ""}`,
          $pathname: page.path,
          $host: page.host,
        },
        timestamp: new Date().toISOString(),
        uuid: newUuid(),
      });
      // A string body without a Content-Type header is a simple request, so the
      // browser sends no CORS preflight. keepalive lets it finish after the
      // redirect to the shop.
      await fetch(`${config.host}/i/v0/e/`, { method: "POST", keepalive: true, body }).catch(() => undefined);
    } catch {
      // A lost event never shows to the visitor and never stops checkout.
    }
  }

  return { journey, capture };
}
