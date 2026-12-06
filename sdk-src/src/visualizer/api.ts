import * as v from "valibot";

import { fetchFormEmbed } from "../shared/api.js";
import { isDesktop } from "../shared/detect.js";
import { buildPayload } from "../shared/tracking.js";
import type { VisualizerConfig } from "../shared/types.js";

export const DEFAULT_VISUALIZER_ORIGIN = "https://visualizer.formvue.com";

// The session token goes to this origin, so only FormVue visualizers are accepted.
const VISUALIZER_ORIGINS = new Set([DEFAULT_VISUALIZER_ORIGIN, "https://visualizer-staging.formvue.com"]);

export const FALLBACK_TEXT =
  "Sorry, the visualizer cannot open. Fill in the contact form below and an expert will contact you.";

export type FallbackReason = "bot_check" | "unavailable";

/** Local http origins are accepted only with the `dev` option. */
export function isAllowedOrigin(value: string, allowLocal: boolean): boolean {
  if (VISUALIZER_ORIGINS.has(value)) return true;
  if (!allowLocal) return false;
  try {
    const url = new URL(value);
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    return url.protocol === "http:" && local && url.origin === value;
  } catch {
    return false;
  }
}

// The generated `type` enum is older than `visualizer`, and `config` is untyped jsonb:
// read both defensively.
const embedSchema = v.object({
  type: v.optional(v.unknown()),
  formId: v.pipe(v.string(), v.minLength(1)),
  config: v.optional(v.unknown()),
});

function visualizerEmbedConfigSchema(allowLocal: boolean) {
  return v.object({
    brand: v.pipe(v.string(), v.regex(/^[a-z0-9-]{1,32}$/)),
    contactEmbedId: v.optional(v.pipe(v.string(), v.minLength(1))),
    visualizerOrigin: v.optional(
      v.pipe(v.string(), v.check((origin) => isAllowedOrigin(origin, allowLocal))),
      DEFAULT_VISUALIZER_ORIGIN,
    ),
  });
}

const contactIdSchema = v.object({ contactEmbedId: v.pipe(v.string(), v.minLength(1)) });

/** The host page that shows the studio. https only; local http only with the `dev` option. */
export function isStudioPageUrl(value: string, allowLocal: boolean): boolean {
  try {
    const url = new URL(value);
    if (url.protocol === "https:") return true;
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    return allowLocal && local && url.protocol === "http:";
  } catch {
    return false;
  }
}

// An invalid page URL is ignored: the studio then opens in the dialog.
function studioPageSchema(allowLocal: boolean) {
  return v.object({
    studioPageUrl: v.pipe(v.string(), v.check((url) => isStudioPageUrl(url, allowLocal))),
  });
}

export interface VisualizerProject {
  photo?: unknown;
  [key: string]: unknown;
}

export interface VisualizerContext {
  shortId: string;
  brand: string;
  origin: string;
  apiBase: string;
  session: string;
  sid: string;
}

export interface HandoffLink {
  url: string;
  expiresAt: number;
}

export type StartResult =
  | {
      kind: "ready";
      ctx: VisualizerContext;
      project: VisualizerProject;
      contactEmbedId?: string;
      formId: string;
      studioPageUrl?: string;
    }
  | { kind: "fallback"; reason: FallbackReason; contactEmbedId?: string; formId?: string };

export class VisualizerApiError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
    this.name = "VisualizerApiError";
  }
}

interface StoredSession {
  session: string;
  sid: string;
}

const memorySessions = new Map<string, StoredSession>();

function storageKey(origin: string, brand: string, shortId: string): string {
  return `fv-visualizer:${origin}:${brand}:${shortId}`;
}

export function readSession(key: string): StoredSession | null {
  let raw: string | null = null;
  try {
    raw = window.sessionStorage.getItem(key);
  } catch {
    // Storage can be blocked. The in-memory copy still covers this page view.
  }
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (typeof parsed?.session === "string" && typeof parsed?.sid === "string") return parsed;
    } catch {
      // A corrupt entry is treated as no session.
    }
  }
  return memorySessions.get(key) ?? null;
}

export function writeSession(key: string, value: StoredSession): void {
  memorySessions.set(key, value);
  try {
    window.sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Memory only.
  }
}

export function clearSession(key: string): void {
  memorySessions.delete(key);
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Memory only.
  }
}

export function sessionKey(ctx: Pick<VisualizerContext, "origin" | "brand" | "shortId">): string {
  return storageKey(ctx.origin, ctx.brand, ctx.shortId);
}

async function readJson(response: Response): Promise<any> {
  return response.json().catch(() => ({}));
}

async function request(
  ctx: Pick<VisualizerContext, "apiBase" | "brand"> & { session?: string },
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<{ data: any; response: Response }> {
  const headers: Record<string, string> = { "x-fv-brand": ctx.brand };
  if (ctx.session) headers.Authorization = `Bearer ${ctx.session}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  const response = await fetch(`${ctx.apiBase}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers,
    credentials: "omit",
    cache: "no-store",
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });
  const data = await readJson(response);
  if (!response.ok) {
    throw new VisualizerApiError(
      response.status,
      typeof data?.message === "string" && data.message ? data.message : "Something went wrong. Please try again.",
      typeof data?.error === "string" ? data.error : undefined,
    );
  }
  return { data, response };
}

export async function getProject(ctx: VisualizerContext): Promise<VisualizerProject> {
  const { data } = await request(ctx, "/project");
  if (!data?.project || typeof data.project !== "object") {
    throw new VisualizerApiError(502, "Something went wrong. Please try again.");
  }
  return data.project;
}

const renderSchema = v.object({
  key: v.string(),
  status: v.string(),
  locked: v.nullish(v.boolean()),
  url: v.nullish(v.string()),
  thumbUrl: v.nullish(v.string()),
});
type Render = v.InferOutput<typeof renderSchema>;

// One malformed field or render must not hide the others.
const projectRendersSchema = v.object({
  renders: v.fallback(v.array(v.unknown()), []),
  freeLookKey: v.fallback(v.optional(v.string()), undefined),
  queueBlocked: v.fallback(v.optional(v.boolean()), undefined),
});

export type FreeLook =
  | { kind: "done"; url: string }
  | { kind: "wait" }
  | { kind: "exit" };

const ready = (r: Render): r is Render & { url: string } => r.status === "done" && r.locked !== true && !!r.url;
/** `done` and `failed` are final. Any other status can still finish. */
const terminal = (r: Render) => r.status === "done" || r.status === "failed";

/** Without `freeLookKey` (older server) the first done unlocked render counts; `exit` means no look will come. */
export function freeLook(project: VisualizerProject): FreeLook {
  const parsed = v.safeParse(projectRendersSchema, project);
  if (!parsed.success) return { kind: "exit" };
  const { freeLookKey, queueBlocked } = parsed.output;
  const renders = parsed.output.renders.flatMap((item) => {
    const render = v.safeParse(renderSchema, item);
    return render.success ? [render.output] : [];
  });
  const look = freeLookKey ? renders.find((r) => r.key === freeLookKey) : renders.find(ready);
  if (look && ready(look)) return { kind: "done", url: look.url };
  // A final free look that cannot be shown (failed, locked, no image) will not change.
  if (look && terminal(look)) return { kind: "exit" };
  if (queueBlocked) return { kind: "exit" };
  return renders.some((r) => !terminal(r)) ? { kind: "wait" } : { kind: "exit" };
}

const VALUE_PROP_ICONS = ["house", "leaf", "clock", "check"] as const;
export type ValuePropIcon = (typeof VALUE_PROP_ICONS)[number];

const renderOffSchema = v.object({ capabilities: v.object({ render: v.literal(false) }) });
const valuePropSchema = v.object({ icon: v.picklist(VALUE_PROP_ICONS), text: v.pipe(v.string(), v.minLength(1)) });

// Story image paths become URLs on the visualizer origin: only its own asset paths pass.
const assetPath = v.pipe(v.string(), v.regex(/^\/front-center\/assets\/[a-z0-9._-]+\.(?:webp|jpg)$/));
const storySlideSchema = v.object({
  title: v.pipe(v.string(), v.minLength(1), v.maxLength(80)),
  body: v.pipe(v.string(), v.minLength(1), v.maxLength(240)),
  image: assetPath,
  note: v.optional(v.pipe(v.string(), v.minLength(1), v.maxLength(200))),
});
export type StorySlide = v.InferOutput<typeof storySlideSchema>;

export interface StudioConfig {
  /** False when the visualizer cannot render now. Unknown counts as able. */
  canRender: boolean;
  valueProps: Array<{ icon: ValuePropIcon; text: string }>;
  story: StorySlide[];
}

type ConfigBase = Pick<VisualizerContext, "apiBase" | "brand">;

/** A stalled `/config` must not hold the rendering view. */
export async function getConfig(ctx: ConfigBase, timeoutMs = 5000): Promise<StudioConfig> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const { data } = await request(ctx, "/config", undefined, controller.signal);
    // Read each part alone: a bad value prop must not hide `render: false`.
    const props: unknown = data?.brand?.valueProps;
    const story: unknown = data?.brand?.desktopStory;
    return {
      canRender: !v.is(renderOffSchema, data),
      valueProps: Array.isArray(props) ? props.filter((prop) => v.is(valuePropSchema, prop)) : [],
      story: Array.isArray(story) ? story.filter((slide) => v.is(storySlideSchema, slide)) : [],
    };
  } finally {
    clearTimeout(timer);
  }
}

const brandConfigs = new Map<string, Promise<StudioConfig | null>>();

/** Opens that overlap share one `/config` request. Each later open reads it again: the render check changes over time. */
export function brandConfig(ctx: ConfigBase, timeoutMs = 5000): Promise<StudioConfig | null> {
  const key = `${ctx.apiBase}:${ctx.brand}`;
  let pending = brandConfigs.get(key);
  if (!pending) {
    pending = getConfig(ctx, timeoutMs)
      .catch(() => null)
      .finally(() => brandConfigs.delete(key));
    brandConfigs.set(key, pending);
  }
  return pending;
}

/** @internal Tests start each case without a cached config. */
export function clearBrandConfigs(): void {
  brandConfigs.clear();
}

const isoTime = v.pipe(v.string(), v.minLength(1));
const progressSchema = v.object({
  progress: v.fallback(
    v.optional(v.object({ linkOpenedAt: v.optional(isoTime), cameraOpenedAt: v.optional(isoTime) })),
    undefined,
  ),
  photo: v.fallback(v.optional(v.nullable(v.object({ id: v.string(), url: v.optional(v.string()) }))), undefined),
});

export interface Milestones {
  link: boolean;
  camera: boolean;
  photo: boolean;
  /** The kitchen photo's media URL, when the visualizer sends one. */
  photoUrl?: string;
  photoId?: string;
}

/** A photo implies the earlier steps: older visualizers and photo-library uploads send no milestones. */
export function milestones(project: VisualizerProject): Milestones {
  const parsed = v.safeParse(progressSchema, project);
  const progress = parsed.success ? parsed.output.progress : undefined;
  const photo = parsed.success ? parsed.output.photo : undefined;
  const has = hasPhoto(project);
  return {
    link: has || !!progress?.linkOpenedAt || !!progress?.cameraOpenedAt,
    camera: has || !!progress?.cameraOpenedAt,
    photo: has,
    ...(photo?.url ? { photoUrl: photo.url } : {}),
    ...(photo?.id ? { photoId: photo.id } : {}),
  };
}

/** Private media needs the session header, so it loads as a blob. The caller revokes the URL. */
export async function fetchMediaBlob(ctx: VisualizerContext, url: string): Promise<string> {
  const target = new URL(url, ctx.origin);
  if (target.origin !== ctx.origin || !target.pathname.startsWith("/front-center/api/media/")) {
    throw new VisualizerApiError(400, "Unexpected media URL.");
  }
  const response = await fetch(target.toString(), {
    redirect: "error",
    headers: { Authorization: `Bearer ${ctx.session}`, "x-fv-brand": ctx.brand },
    credentials: "omit",
    cache: "no-store",
  });
  if (!response.ok) throw new VisualizerApiError(response.status, "The image is not available.");
  return URL.createObjectURL(await response.blob());
}

export async function createHandoff(ctx: VisualizerContext): Promise<HandoffLink> {
  const { data } = await request(ctx, "/handoff", {});
  if (typeof data?.url !== "string" || typeof data?.expiresAt !== "number") {
    throw new VisualizerApiError(502, "Something went wrong. Please try again.");
  }
  return { url: data.url, expiresAt: data.expiresAt };
}

export async function sendSms(ctx: VisualizerContext, phone: string): Promise<void> {
  await request(ctx, "/sms", { phone });
}

/** The one-use grant the studio iframe claims, taken from a `/handoff` link. */
export function grantFromLink(link: HandoffLink): string | null {
  try {
    return new URL(link.url).searchParams.get("handoff") || null;
  } catch {
    return null;
  }
}

export function studioUrl(ctx: VisualizerContext, grant: string, startCapture: boolean): string {
  const url = new URL(`/${ctx.brand}/`, ctx.origin);
  url.searchParams.set("fv_mode", "embed");
  url.searchParams.set("handoff", grant);
  if (startCapture) url.searchParams.set("start", "capture");
  return url.toString();
}

/** The grant rides in the fragment, so it is not sent to the host page's server or logs. */
export function studioPageLink(pageUrl: string, grant: string, startCapture: boolean): string {
  const url = new URL(pageUrl);
  url.hash = `handoff=${encodeURIComponent(grant)}${startCapture ? "&start=capture" : ""}`;
  return url.toString();
}

export function hasPhoto(project: VisualizerProject): boolean {
  return !!project.photo;
}

/** Not `trackImpression`: that call is deduplicated, and every new session needs a token. */
async function requestToken(
  config: VisualizerConfig,
  formId: string,
): Promise<{ token: string } | { reason: FallbackReason }> {
  const payload = buildPayload("impression", formId, config.embed, config.attribution);
  let response: Response;
  try {
    response = await fetch(`${config.embedApiUrl}/api/fi`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "omit",
      body: JSON.stringify({ ...payload, metadata: { ...payload.metadata, fvMode: "visualizer" } }),
    });
  } catch {
    return { reason: "unavailable" };
  }
  if (response.status === 403) return { reason: "bot_check" };
  if (!response.ok) return { reason: "unavailable" };
  const data = await readJson(response);
  const token = data?.visualizer?.token;
  return typeof token === "string" && token ? { token } : { reason: "unavailable" };
}

async function createSession(
  base: Pick<VisualizerContext, "apiBase" | "brand">,
  token: string,
): Promise<StoredSession | null> {
  try {
    const { data, response } = await request(base, "/embed-session", { token });
    const session = response.headers.get("X-FV-Session");
    if (!session || typeof data?.sid !== "string") return null;
    return { session, sid: data.sid };
  } catch {
    return null;
  }
}

// One start per embed at a time: a fast close and reopen must not take a second token.
const pendingStarts = new Map<string, Promise<StartResult>>();

export function startVisualizer(config: VisualizerConfig, shortId: string): Promise<StartResult> {
  const key = `${config.embedApiUrl}:${shortId}`;
  const pending = pendingStarts.get(key);
  if (pending) return pending;
  const start = runStart(config, shortId).finally(() => pendingStarts.delete(key));
  pendingStarts.set(key, start);
  return start;
}

async function runStart(config: VisualizerConfig, shortId: string): Promise<StartResult> {
  // Preview sends nothing. The modal shows a preview intake card and never calls this.
  if (config.preview) return { kind: "fallback", reason: "unavailable" };
  let raw: unknown;
  try {
    raw = await fetchFormEmbed(config.embedApiUrl, shortId);
  } catch {
    return { kind: "fallback", reason: "unavailable" };
  }

  const embed = v.safeParse(embedSchema, raw);
  if (!embed.success) return { kind: "fallback", reason: "unavailable" };
  const formId = embed.output.formId;
  const contact = v.safeParse(contactIdSchema, embed.output.config);
  const contactEmbedId = contact.success ? contact.output.contactEmbedId : undefined;

  const parsed = v.safeParse(visualizerEmbedConfigSchema(config.allowLocalOrigin), embed.output.config);
  if (embed.output.type !== "visualizer" || !parsed.success) {
    return { kind: "fallback", reason: "unavailable", contactEmbedId, formId };
  }

  const { brand, visualizerOrigin: origin } = parsed.output;
  const page = v.safeParse(studioPageSchema(config.allowLocalOrigin), embed.output.config);
  const studioPageUrl = page.success ? page.output.studioPageUrl : undefined;
  const base = { shortId, brand, origin, apiBase: `${origin}/front-center/api` };
  // A phone goes straight to the studio page and never shows the theme.
  if (isDesktop()) void brandConfig(base);
  const key = storageKey(origin, brand, shortId);

  const stored = readSession(key);
  if (stored) {
    const ctx = { ...base, ...stored };
    try {
      return { kind: "ready", ctx, project: await getProject(ctx), contactEmbedId, formId, studioPageUrl };
    } catch (err) {
      if (!(err instanceof VisualizerApiError && err.status === 404)) {
        return { kind: "fallback", reason: "unavailable", contactEmbedId, formId };
      }
      clearSession(key);
    }
  }

  const token = await requestToken(config, formId);
  if ("reason" in token) return { kind: "fallback", reason: token.reason, contactEmbedId, formId };

  const created = await createSession(base, token.token);
  if (!created) return { kind: "fallback", reason: "unavailable", contactEmbedId, formId };
  writeSession(key, created);

  return { kind: "ready", ctx: { ...base, ...created }, project: {}, contactEmbedId, formId, studioPageUrl };
}
