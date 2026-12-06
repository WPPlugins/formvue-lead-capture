import { render } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { renderSVG } from "uqr";

import { isDesktop } from "../shared/detect.js";
import { formatPhoneInput, validatePhoneNumber } from "../shared/validation.js";
import { ContactForm } from "../contact/contact-form.js";
import type { ContactConfig, FormLinkPayload, VisualizerConfig } from "../shared/types.js";
import css from "../styles/tailwind.css?inline";
import {
  DEFAULT_VISUALIZER_ORIGIN,
  FALLBACK_TEXT,
  VisualizerApiError,
  brandConfig,
  clearSession,
  createHandoff,
  fetchMediaBlob,
  freeLook,
  getProject,
  grantFromLink,
  hasPhoto,
  milestones,
  sendSms,
  sessionKey,
  startVisualizer,
  studioPageLink,
  studioUrl,
  type FallbackReason,
  type HandoffLink,
  type Milestones,
  type StartResult,
  type StorySlide,
  type StudioConfig,
  type ValuePropIcon,
  type VisualizerContext,
  type VisualizerProject,
} from "./api.js";
import { createProjectPoller, createQrController, createVisibleTimer, visualizerTiming } from "./controllers.js";

const BRAND_NAMES: Record<string, string> = { rekast: "ReKast" };

/** Brief poll failures retry silently. After this many in a row, the visitor sees an error. */
const MAX_POLL_FAILURES = 5;
/** Handoff grants live 10 minutes. An older grant is replaced before it opens the studio page. */
const GRANT_MAX_AGE_MS = 8 * 60_000;

const DIALOG_CSS = `
dialog[data-fv-visualizer]{width:min(1200px,calc(100vw - 32px));height:fit-content;max-height:min(90dvh,900px);max-width:none;margin:auto;padding:0;border:0;border-radius:16px;overflow:hidden;background:var(--fv-theme-background,#fff);color:var(--fv-theme-foreground,#0f172a)}
dialog[data-fv-visualizer][open]{display:flex;flex-direction:column}
dialog[data-fv-visualizer]::backdrop{background:rgba(15,23,42,.55)}
@media (max-width:767px){dialog[data-fv-visualizer]{width:100vw;height:100dvh;max-height:none;border-radius:0}}
`;

type ViewState =
  | { kind: "loading" }
  | { kind: "preview" }
  | { kind: "intake"; ctx: VisualizerContext }
  | { kind: "studio"; ctx: VisualizerContext; startCapture: boolean }
  | { kind: "progress"; ctx: VisualizerContext; pageUrl: string; project: VisualizerProject; live: boolean }
  | { kind: "fallback"; reason: FallbackReason };

const SYSTEM_FONT = "system-ui, -apple-system, sans-serif";
const quote = (name: string) => `"${name.replace(/["\\]/g, "")}"`;

/**
 * The integrator's colours and fonts as `--fv-*` properties on the shadow host, as the modal mode does.
 * Tailwind resolves its theme tokens at the host (`:root, :host`), so the values must be set there.
 */
function applyAppearance(host: HTMLElement, config: VisualizerConfig) {
  const c = config.trigger.colors;
  const body = config.fontFamily ? `${quote(config.fontFamily)}, ${SYSTEM_FONT}` : undefined;
  const values: Record<string, string | undefined> = {
    "--fv-button-bg": c.button,
    "--fv-button-text": c.buttonText,
    "--fv-theme-primary": c.button,
    "--fv-theme-primary-foreground": c.buttonText,
    "--fv-theme-background": c.background,
    "--fv-theme-foreground": c.foreground,
    // The phone input sits on the card colour: it follows the dialog colours, so typed text stays readable.
    "--fv-theme-card": c.background,
    "--fv-theme-card-foreground": c.foreground,
    "--fv-theme-brand": c.accent,
    "--fv-theme-ring": c.accent,
    "--fv-theme-muted": c.muted,
    "--fv-theme-muted-foreground": c.mutedForeground,
    "--fv-theme-border": c.border,
    "--fv-theme-input": c.border,
    "--fv-theme-font": body,
    "--fv-display-font": config.displayFontFamily ? `${quote(config.displayFontFamily)}, ${body ?? SYSTEM_FONT}` : body,
  };
  for (const [name, value] of Object.entries(values)) if (value) host.style.setProperty(name, value);
}

function isExpired(error: unknown): boolean {
  return error instanceof VisualizerApiError && error.status === 404;
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof VisualizerApiError ? error.message : fallback;
}

function Spinner({ label, fill }: { label: string; fill?: boolean }) {
  return (
    <div role="status" class={`flex flex-col items-center justify-center gap-3 p-8 text-sm text-theme-muted-fg font-theme${fill ? " min-h-[360px] flex-1" : ""}`}>
      <div class="h-6 w-6 rounded-full border-2 border-theme-border border-t-theme-primary animate-[fv-spin_0.7s_linear_infinite]" />
      <span>{label}</span>
    </div>
  );
}

interface PreviewIntake {
  /** Shown in place of a handoff link. It carries no grant. */
  placeholderUrl: string;
  onSubmit: (phone: string) => void;
}

interface IntakeProps {
  /** Null in preview: the card makes no requests. */
  ctx: VisualizerContext | null;
  brand?: string;
  preview?: PreviewIntake;
  onPhoto: (project: VisualizerProject) => void;
  onExpired: () => void;
}

function Check({ size = 10 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 12 12" fill="none" aria-hidden="true">
      <path d="M2.5 6.2 5 8.5l4.5-5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  );
}

function Arrow() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  );
}

function Mark({ done, active }: { done: boolean; active?: boolean }) {
  if (done) {
    return (
      <span class="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-theme-brand text-theme-primary-fg">
        <Check />
      </span>
    );
  }
  return (
    <span class="relative inline-flex h-4 w-4 shrink-0 items-center justify-center">
      {active && <span class="absolute h-2 w-2 rounded-full bg-theme-brand motion-safe:animate-[fv-pulse_1.6s_ease-out_infinite]" />}
      <span class={`h-2 w-2 rounded-full ${active ? "bg-theme-brand" : "border border-theme-muted-fg"}`} />
    </span>
  );
}

function Intake({ ctx, brand, preview, onPhoto, onExpired }: IntakeProps) {
  const [link, setLink] = useState<HandoffLink | null>(
    preview ? { url: preview.placeholderUrl, expiresAt: Number.POSITIVE_INFINITY } : null,
  );
  const [qrError, setQrError] = useState("");
  const [pollFailed, setPollFailed] = useState(false);
  const [pollAttempt, setPollAttempt] = useState(0);
  const [steps, setSteps] = useState<Milestones>({ link: false, camera: false, photo: false });
  const [phone, setPhone] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [smsError, setSmsError] = useState("");
  const qrRef = useRef<ReturnType<typeof createQrController> | null>(null);
  const brandName = BRAND_NAMES[ctx?.brand ?? brand ?? ""];

  useEffect(() => {
    if (!ctx) return;
    const qr = createQrController({
      fetchLink: () => createHandoff(ctx),
      onLink: (next) => { setQrError(""); setLink(next); },
      onError: (error) => {
        if (isExpired(error)) onExpired();
        else setQrError(errorMessage(error, "The QR code could not load. Select Refresh code."));
      },
    });
    qrRef.current = qr;
    void qr.start();
    return () => qr.stop();
  }, [ctx?.session]);

  useEffect(() => {
    if (!ctx) return;
    const poller = createProjectPoller({
      fetchProject: () => getProject(ctx),
      onProject: (project) => setSteps(milestones(project)),
      onMatch: onPhoto,
      onError: (error, failures) => {
        if (isExpired(error)) {
          onExpired();
        } else if (failures >= MAX_POLL_FAILURES) {
          poller.stop();
          setPollFailed(true);
        }
      },
    });
    poller.start();
    return () => poller.stop();
  }, [ctx?.session, pollAttempt]);

  const svg = useMemo(() => (link ? renderSVG(link.url, { border: 1 }) : ""), [link?.url]);

  function submit(e: Event) {
    e.preventDefault();
    if (sending) return;
    const result = validatePhoneNumber(phone);
    if (!result.isValid || !result.formatted) {
      setSmsError("Enter a US or Canadian mobile number.");
      return;
    }
    setSmsError("");
    if (!ctx) {
      preview?.onSubmit(result.formatted);
      setSent(true);
      return;
    }
    setSending(true);
    sendSms(ctx, result.formatted)
      .then(() => setSent(true))
      .catch((error) => setSmsError(errorMessage(error, "The text could not be sent. Scan the QR code instead.")))
      .finally(() => setSending(false));
  }

  return (
    <div class="grid min-h-0 flex-1 overflow-auto font-theme md:grid-cols-[1.2fr_0.8fr]">
      <div class="flex flex-col justify-center px-6 py-10 md:px-14">
        <span class="mb-6 inline-flex h-11 w-11 items-center justify-center rounded-full border border-theme-border text-theme-fg">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true">
            <rect x="6.5" y="2.5" width="11" height="19" rx="2.5" />
            <path d="M11 18h2" />
          </svg>
        </span>
        <h2 id="fv-visualizer-title" tabIndex={-1} class="m-0 font-display text-[40px] font-normal leading-[1.08] tracking-[-0.02em] text-theme-fg outline-none">
          Your kitchen.<br /><span class="text-theme-brand">Your camera.</span>
        </h2>
        <p class="mt-5 mb-7 max-w-[440px] text-sm leading-7 text-theme-muted-fg">
          Let’s move to your phone so you can capture your kitchen. Your design will appear here, too.
        </p>
        {sent ? (
          <div role="status" class="rounded-theme bg-theme-muted p-4 text-sm text-theme-fg">
            <strong class="block">Your link is on its way.</strong>
            <p class="mt-1 mb-0">Open the text on your phone to continue.</p>
          </div>
        ) : (
          <form onSubmit={submit} noValidate class="max-w-[440px]">
            <label for="fv-visualizer-phone" class="mb-2 block text-sm font-medium text-theme-fg">Mobile number</label>
            <div class="flex flex-wrap gap-2.5">
              <input
                id="fv-visualizer-phone"
                name="phone"
                type="tel"
                autoComplete="tel"
                placeholder="(555) 123-4567"
                required
                value={phone}
                aria-invalid={smsError ? "true" : undefined}
                aria-describedby={smsError ? "fv-visualizer-sms-error" : undefined}
                onInput={(e) => setPhone(formatPhoneInput((e.target as HTMLInputElement).value))}
                class="min-h-12 min-w-[150px] flex-1 rounded-theme border border-theme-input bg-theme-card px-3 text-base text-theme-fg outline-none focus:border-theme-ring"
              />
              <button
                type="submit"
                disabled={sending}
                class="inline-flex min-h-12 cursor-pointer items-center gap-3 rounded-theme border-0 bg-theme-primary px-5 text-sm font-medium text-theme-primary-fg disabled:cursor-not-allowed disabled:opacity-70"
              >
                {sending ? "Sending…" : "Text my link"}
                {!sending && <Arrow />}
              </button>
            </div>
            {smsError && (
              <p id="fv-visualizer-sms-error" role="alert" class="mt-2 mb-0 text-sm text-theme-destructive">{smsError}</p>
            )}
            <p class="mt-3 mb-0 text-xs leading-5 text-theme-muted-fg">
              By requesting a link, you agree to one text{brandName ? ` from ${brandName}` : ""} to continue this project. Message and data rates may apply.
            </p>
          </form>
        )}
      </div>
      <div class="flex flex-col items-center justify-center bg-theme-muted px-6 py-10 text-center">
        <span class="mb-4 text-sm font-semibold text-theme-fg">Or simply scan</span>
        {svg ? (
          <div
            role="img"
            aria-label="QR code to open this kitchen project on your phone"
            data-fv-qr={link?.url}
            class="h-[190px] w-[190px] rounded bg-white p-2.5 [&>svg]:block [&>svg]:h-full [&>svg]:w-full"
            dangerouslySetInnerHTML={{ __html: svg }}
          />
        ) : qrError ? null : (
          <Spinner label="Loading QR code" />
        )}
        {qrError && <p role="alert" class="mt-3 mb-0 text-sm text-theme-destructive">{qrError}</p>}
        <p class="mt-4 mb-0 text-xs leading-6 text-theme-muted-fg">
          Point your phone camera at the code.<br />No app to download.
        </p>
        {pollFailed ? (
          <div role="alert" class="mt-5 text-xs text-theme-destructive">
            <p class="m-0">We cannot check for your photo.</p>
            <button
              type="button"
              class="mt-1 cursor-pointer border-0 bg-transparent text-xs text-theme-fg underline"
              onClick={() => { setPollFailed(false); setPollAttempt((n) => n + 1); }}
            >
              Try again
            </button>
          </div>
        ) : (
          <ul class="m-0 mt-5 flex list-none flex-col gap-2 p-0 text-left text-xs text-theme-fg" data-fv-milestones="">
            <li class="flex items-center gap-2" data-fv-milestone="link" data-done={steps.link ? "" : undefined}>
              <Mark done={steps.link} active={!steps.link} />
              {steps.link ? "Link opened on your phone" : "Waiting for your phone"}
            </li>
            {(steps.link || steps.camera) && (
              <li class="flex items-center gap-2" data-fv-milestone="camera" data-done={steps.camera ? "" : undefined}>
                <Mark done={steps.camera} active={!steps.camera} />
                {steps.camera ? "Camera open" : "Waiting for the camera"}
              </li>
            )}
            {steps.camera && (
              <li class="flex items-center gap-2">
                <Mark done={false} active />
                Waiting for your kitchen photo
              </li>
            )}
          </ul>
        )}
        <button
          type="button"
          class="mt-3 cursor-pointer border-0 bg-transparent text-xs text-theme-fg underline"
          onClick={() => void qrRef.current?.refresh()}
        >
          Refresh code
        </button>
      </div>
    </div>
  );
}

interface StudioProps {
  ctx: VisualizerContext;
  startCapture: boolean;
  onClose: () => void;
  onExpired: () => void;
  onUnavailable: () => void;
}

function Studio({ ctx, startCapture, onClose, onExpired, onUnavailable }: StudioProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [src, setSrc] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;
    createHandoff(ctx)
      .then((link) => {
        const grant = grantFromLink(link);
        if (!grant) throw new VisualizerApiError(502, "Something went wrong. Please try again.");
        if (alive) setSrc(studioUrl(ctx, grant, startCapture));
      })
      .catch((error) => {
        if (!alive) return;
        if (isExpired(error)) onExpired();
        else onUnavailable();
      });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      const frame = iframeRef.current;
      if (!frame || event.source !== frame.contentWindow) return;
      if (event.origin !== ctx.origin) return;
      const data = event.data;
      if (!data || typeof data !== "object" || data.source !== "formvue-visualizer") return;
      if (data.type === "formvue:ready") setReady(true);
      if (data.type === "formvue:close") onClose();
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [ctx.origin]);

  // A studio that never says it is ready (blocked frame, failed load) gets the contact fallback.
  useEffect(() => {
    if (!src || ready) return;
    const timer = setTimeout(onUnavailable, visualizerTiming.readyTimeoutMs);
    return () => clearTimeout(timer);
  }, [src, ready]);

  if (!src) return <Spinner label="Opening the visualizer" fill />;

  return (
    <iframe
      ref={iframeRef}
      src={src}
      title="Kitchen visualizer"
      allow="camera"
      referrerpolicy="no-referrer"
      onError={onUnavailable}
      class="block min-h-[min(90dvh,900px)] w-full flex-1 border-0"
    />
  );
}

const ICON_PATHS: Record<ValuePropIcon, string> = {
  house: "M3 10.5 12 3l9 7.5M5 9v11h5v-6h4v6h5V9",
  leaf: "M12 2l2 4 4-1-1 4 3 2-4 2 1 4-4-2-1 5-1-5-4 2 1-4-4-2 3-2-1-4 4 1z M12 15v7",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
  check: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12l3 3 5-6",
};

function ValuePropIconSvg({ icon }: { icon: ValuePropIcon }) {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d={ICON_PATHS[icon]} />
    </svg>
  );
}

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  } catch {
    return false;
  }
}

const STEP_LABELS = ["Link opened", "Camera open", "Photo received", "Creating your look", "Ready"];
type StepState = "done" | "active" | "todo";

function Stepper({ states }: { states: StepState[] }) {
  const active = states.indexOf("active");
  const done = states.filter((s) => s === "done").length;
  const current = active === -1 ? Math.min(done, STEP_LABELS.length) - 1 : active;
  return (
    <div class="border-b border-theme-border px-6 pt-5 pb-4 pr-14 md:px-10 md:pr-16" data-fv-stepper="">
      <ol class="m-0 hidden list-none items-center gap-3 p-0 md:flex">
        {STEP_LABELS.map((label, i) => (
          <li
            key={label}
            class={`flex items-center gap-3 ${i < STEP_LABELS.length - 1 ? "flex-1" : ""}`}
            aria-current={states[i] === "active" ? "step" : undefined}
            data-fv-step={states[i]}
          >
            <span class={`flex items-center gap-2 whitespace-nowrap text-xs ${states[i] === "todo" ? "text-theme-muted-fg" : "font-medium text-theme-fg"}`}>
              <Mark done={states[i] === "done"} active={states[i] === "active"} />
              {label}
            </span>
            {i < STEP_LABELS.length - 1 && (
              <span class={`h-px flex-1 transition-colors duration-500 ${states[i] === "done" ? "bg-theme-brand" : "bg-theme-border"}`} />
            )}
          </li>
        ))}
      </ol>
      <div class="md:hidden">
        <p class="m-0 text-xs font-medium text-theme-fg">
          Step {current + 1} of {STEP_LABELS.length}: {STEP_LABELS[Math.max(0, current)]}
        </p>
        <div class="mt-2 h-1 overflow-hidden rounded-full bg-theme-border">
          <div class="h-full rounded-full bg-theme-brand transition-[width] duration-500" style={{ width: `${(done / STEP_LABELS.length) * 100}%` }} />
        </div>
      </div>
    </div>
  );
}

function useStudioOpener(ctx: VisualizerContext, pageUrl: string, onOpened: () => void, onExpired: () => void, onUnavailable: () => void) {
  const [grant, setGrant] = useState<{ value: string; at: number } | null>(null);
  const [blockedUrl, setBlockedUrl] = useState("");
  const alive = useRef(true);

  function loadGrant() {
    setGrant(null);
    createHandoff(ctx)
      .then((link) => {
        const value = grantFromLink(link);
        if (!value) throw new VisualizerApiError(502, "Something went wrong. Please try again.");
        if (alive.current) setGrant({ value, at: Date.now() });
      })
      .catch((error) => {
        if (!alive.current) return;
        if (isExpired(error)) onExpired();
        else onUnavailable();
      });
  }

  useEffect(() => {
    alive.current = true;
    loadGrant();
    return () => { alive.current = false; };
  }, []);

  const stale = () => !grant || Date.now() - grant.at > GRANT_MAX_AGE_MS;

  function open() {
    if (!grant) return;
    if (stale()) {
      loadGrant();
      return;
    }
    // No await before window.open: a popup blocker allows it only inside the click.
    const url = studioPageLink(pageUrl, grant.value, false);
    const opened = window.open(url, "_blank");
    if (!opened) {
      setBlockedUrl(url);
      return;
    }
    opened.opener = null;
    onOpened();
  }

  function openBlocked(event: Event) {
    // An old link has an expired grant: get a new one and show the button again.
    if (!stale()) return;
    event.preventDefault();
    setBlockedUrl("");
    loadGrant();
  }

  return { ready: !!grant, blockedUrl, open, openBlocked };
}

interface ProgressProps {
  ctx: VisualizerContext;
  pageUrl: string;
  config: StudioConfig | null;
  /** The project when this view opened. */
  initial: VisualizerProject;
  /** True when the photo arrived while the dialog was open: a ready look then still plays the story and the reveal. */
  live: boolean;
  onOpened: () => void;
  onExpired: () => void;
  onUnavailable: () => void;
}

type Phase = "work" | "done" | "exit";

/** Desktop with a studio page: the stepper, the visitor's own photo and the brand story while the first look renders. */
function Progress({ ctx, pageUrl, config, initial, live, onOpened, onExpired, onUnavailable }: ProgressProps) {
  const first = freeLook(initial);
  // A finished look shows even when no new look can render now.
  const [phase, setPhase] = useState<Phase>(
    first.kind === "done" && !live ? "done" : first.kind === "exit" || config?.canRender === false ? "exit" : "work",
  );
  const [steps, setSteps] = useState(() => milestones(initial));
  const [lookUrl, setLookUrl] = useState(first.kind === "done" ? first.url : "");
  const [photo, setPhoto] = useState("");
  const [look, setLook] = useState("");
  const [reduced] = useState(prefersReducedMotion);
  const watched = useRef(phase === "work");
  const mountedAt = useRef(performance.now());
  const pending = useRef("");

  const slides = config?.story ?? [];
  const props = config?.valueProps ?? [];
  const count = slides.length || props.length;
  const slideMs = slides.length ? visualizerTiming.storyMs : visualizerTiming.slideMs;
  // A story from a late /config still gets its time: the release reads the current values.
  const story = useRef({ slides: slides.length, count, slideMs });
  story.current = { slides: slides.length, count, slideMs };

  const finish = (next: Phase, url = "") => {
    if (url) setLookUrl(url);
    setPhase((current) => (current === "work" ? next : current));
  };

  // A ready look waits until the story had time to show, counted from mount; with reduced motion, a fixed time.
  const releaseLook = (url: string) => {
    pending.current = url;
    const wait = () => {
      const s = story.current;
      const min = reduced ? visualizerTiming.reducedMotionMinMs : Math.max(1, s.slides ? Math.min(s.count, 2) : s.count) * s.slideMs;
      const left = mountedAt.current + min - performance.now();
      if (pending.current !== url) return;
      if (left > 0) setTimeout(wait, left);
      else finish("done", url);
    };
    wait();
  };

  useEffect(() => {
    if (phase !== "work") return;
    const poller = createProjectPoller({
      fetchProject: () => getProject(ctx),
      onProject: (project) => setSteps(milestones(project)),
      until: (project) => freeLook(project).kind !== "wait",
      onMatch: (project) => {
        const next = freeLook(project);
        if (next.kind === "done") releaseLook(next.url);
        else finish("exit");
      },
      onError: (error, failures) => {
        if (isExpired(error)) {
          onExpired();
        } else if (failures >= MAX_POLL_FAILURES) {
          poller.stop();
          finish("exit");
        }
      },
    });
    const wait = createVisibleTimer({ ms: visualizerTiming.renderWaitMs, onExpire: () => finish("exit") });
    poller.start();
    return () => { poller.stop(); wait.stop(); pending.current = ""; };
  }, [ctx.session, phase === "work"]);

  useEffect(() => {
    if (config?.canRender === false) finish("exit");
  }, [config]);


  useBlob(ctx, steps.photoUrl, setPhoto);
  useBlob(ctx, phase === "done" ? lookUrl : undefined, setLook);

  const states: StepState[] = [
    "done",
    "done",
    "done",
    phase === "done" ? "done" : phase === "work" ? "active" : "todo",
    phase === "done" ? "done" : "todo",
  ];

  return (
    <div class="flex min-h-0 flex-1 flex-col font-theme" data-fv-rendering={phase === "work" ? "" : undefined} data-fv-phase={phase}>
      <Stepper states={states} />
      <div class="grid min-h-0 flex-1 overflow-auto md:min-h-[520px] md:grid-cols-[1.35fr_1fr]">
        <Stage photo={photo} look={look} scanning={phase === "work" && !reduced} wipe={watched.current && !reduced} />
        <div class="flex flex-col justify-center gap-7 px-6 py-8 md:px-10">
          {phase === "work" ? (
            <>
              <div>
                <h2 id="fv-visualizer-title" tabIndex={-1} class="m-0 font-display text-[28px] font-normal leading-[1.1] tracking-[-0.01em] text-theme-fg outline-none md:text-[32px]">
                  Your first look is on its way.
                </h2>
                <p role="status" class="mt-3 mb-0 flex items-center gap-2 text-sm leading-6 text-theme-muted-fg">
                  <span class={`inline-block h-3.5 w-3.5 shrink-0 rounded-full border-2 border-theme-input border-t-theme-brand ${reduced ? "" : "animate-[fv-spin_0.9s_linear_infinite]"}`} data-fv-spinner="" />
                  We are creating a new design for your kitchen.
                </p>
              </div>
              {slides.length ? (
                <Story slides={slides} origin={ctx.origin} reduced={reduced} slideMs={slideMs} />
              ) : (
                <ValueProps props={props} reduced={reduced} slideMs={slideMs} />
              )}
            </>
          ) : (
            <Result
              ctx={ctx}
              pageUrl={pageUrl}
              done={phase === "done"}
              onOpened={onOpened}
              onExpired={onExpired}
              onUnavailable={onUnavailable}
            />
          )}
        </div>
      </div>
    </div>
  );
}

interface ResultProps {
  ctx: VisualizerContext;
  pageUrl: string;
  done: boolean;
  onOpened: () => void;
  onExpired: () => void;
  onUnavailable: () => void;
}

// Mounts only after the wait, so a failed grant request cannot end a render that is still running.
function Result({ ctx, pageUrl, done, onOpened, onExpired, onUnavailable }: ResultProps) {
  const opener = useStudioOpener(ctx, pageUrl, onOpened, onExpired, onUnavailable);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);
  return (
    <div>
      <h2 id="fv-visualizer-title" ref={heading} tabIndex={-1} class="m-0 font-display text-[28px] font-normal leading-[1.1] text-theme-fg outline-none md:text-[32px]">
        {done ? "Your first look is ready." : "Your photo is saved."}
      </h2>
      <p class="mt-3 mb-6 text-sm leading-6 text-theme-muted-fg">
        {done ? "Your renderings open in a new tab." : "Your first look isn’t ready yet. Open your kitchen to try again."}
      </p>
      {opener.blockedUrl ? (
        <p role="alert" class="m-0 text-sm text-theme-fg">
          Your browser blocked the new tab.{" "}
          <a href={opener.blockedUrl} target="_blank" rel="noopener" onClick={opener.openBlocked} class="text-theme-brand underline">
            Open my kitchen
          </a>
        </p>
      ) : (
        <button
          type="button"
          onClick={opener.open}
          disabled={!opener.ready}
          class="inline-flex min-h-12 cursor-pointer items-center gap-3 rounded-theme border-0 bg-theme-primary px-6 text-sm font-medium text-theme-primary-fg disabled:cursor-not-allowed disabled:opacity-70"
        >
          {opener.ready ? (done ? "View my renderings" : "Open my kitchen") : "Getting your kitchen ready…"}
        </button>
      )}
    </div>
  );
}

function useBlob(ctx: VisualizerContext, url: string | undefined, set: (value: string) => void) {
  useEffect(() => {
    if (!url) return;
    let objectUrl = "";
    let mounted = true;
    fetchMediaBlob(ctx, url)
      .then((blob) => {
        if (mounted) { objectUrl = blob; set(blob); }
        else URL.revokeObjectURL(blob);
      })
      .catch(() => {});
    return () => {
      mounted = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url]);
}

function Stage({ photo, look, scanning, wipe }: { photo: string; look: string; scanning: boolean; wipe: boolean }) {
  return (
    <div class="relative min-h-[240px] overflow-hidden bg-theme-muted md:min-h-0" data-fv-stage="">
      {photo ? (
        <img src={photo} alt="Your kitchen photo" class="absolute inset-0 h-full w-full object-cover" data-fv-photo="" />
      ) : (
        <div class="absolute inset-0 flex items-center justify-center text-sm text-theme-muted-fg">Your kitchen photo</div>
      )}
      {scanning && photo && (
        <div
          aria-hidden="true"
          class="pointer-events-none absolute inset-x-0 top-0 h-1/3 animate-[fv-scan_3.4s_ease-in-out_infinite]"
          style={{ background: "linear-gradient(to bottom, transparent, rgba(255,255,255,.32), transparent)" }}
        />
      )}
      {look && (
        <img
          src={look}
          alt="Your kitchen with a new design"
          class={`absolute inset-0 h-full w-full object-cover${wipe ? " animate-[fv-wipe_1.4s_cubic-bezier(.65,0,.35,1)_both]" : ""}`}
        />
      )}
      {(photo || look) && (
        <span class="absolute bottom-4 left-4 rounded-full bg-theme-bg/90 px-3 py-1 text-xs font-medium text-theme-fg">
          {look ? "Your new look" : "Your kitchen"}
        </span>
      )}
    </div>
  );
}

function useRotation(count: number, slideMs: number, paused: boolean) {
  const [slide, setSlide] = useState(0);
  useEffect(() => {
    if (paused || count < 2) return;
    const timer = setInterval(() => setSlide((n) => (n + 1) % count), slideMs);
    return () => clearInterval(timer);
  }, [count, slideMs, paused]);
  return slide;
}

function Story({ slides, origin, reduced, slideMs }: { slides: StorySlide[]; origin: string; reduced: boolean; slideMs: number }) {
  const [paused, setPaused] = useState(false);
  // A host page whose CSP blocks the visualizer's images still shows the slide text.
  const [broken, setBroken] = useState<Set<string>>(() => new Set());
  const slide = useRotation(slides.length, slideMs, paused || reduced);
  if (reduced) {
    return (
      <ul class="m-0 flex list-none flex-col gap-3 p-0" data-fv-story="static">
        {slides.map((s) => (
          <li key={s.title} class="text-sm text-theme-fg"><strong class="font-display font-normal">{s.title}</strong> {s.body}</li>
        ))}
      </ul>
    );
  }
  const current = slides[slide]!;
  return (
    <div aria-live="off">
      <figure key={slide} class="m-0 animate-[fv-viewIn_0.6s_ease-out]" data-fv-story-slide={slide}>
        {!broken.has(current.image) && (
          <img
            src={`${origin}${current.image}`}
            alt=""
            class="aspect-[16/10] w-full rounded-theme object-cover"
            onError={() => setBroken((set) => new Set(set).add(current.image))}
          />
        )}
        <figcaption class="mt-4">
          <h3 class="m-0 font-display text-xl font-normal text-theme-fg">{current.title}</h3>
          <p class="mt-1.5 mb-0 text-sm leading-6 text-theme-muted-fg">{current.body}</p>
          {current.note && <p class="mt-2 mb-0 text-xs leading-5 text-theme-muted-fg">{current.note}</p>}
        </figcaption>
      </figure>
      <div class="mt-4 flex items-center gap-3">
        <button
          type="button"
          aria-pressed={paused}
          onClick={() => setPaused((p) => !p)}
          class="cursor-pointer border-0 bg-transparent p-0 text-xs text-theme-fg underline"
        >
          {paused ? "Play" : "Pause"}
        </button>
        <span class="flex gap-1.5" aria-hidden="true">
          {slides.map((_, i) => (
            <span key={i} class={`h-1.5 rounded-full transition-all duration-300 ${i === slide ? "w-5 bg-theme-brand" : "w-1.5 bg-theme-border"}`} />
          ))}
        </span>
      </div>
    </div>
  );
}

function ValueProps({ props, reduced, slideMs }: { props: StudioConfig["valueProps"]; reduced: boolean; slideMs: number }) {
  const slide = useRotation(props.length, slideMs, reduced);
  if (reduced) {
    return (
      <ul class="m-0 flex max-w-[480px] list-none flex-col gap-4 p-0 text-left" data-fv-value-props="static">
        {props.map((prop) => (
          <li key={prop.text} class="flex items-center gap-3 text-base text-theme-fg">
            <ValuePropIconSvg icon={prop.icon} />
            <span>{prop.text}</span>
          </li>
        ))}
      </ul>
    );
  }
  const current = props[slide];
  return current ? (
    <div key={slide} data-fv-value-prop={slide} class="flex max-w-[480px] items-center gap-3 text-base text-theme-fg animate-[fv-viewIn_0.5s_ease-out]">
      <ValuePropIconSvg icon={current.icon} />
      <span>{current.text}</span>
    </div>
  ) : null;
}

interface FallbackProps {
  config: VisualizerConfig;
  reason: FallbackReason;
  contactEmbedId?: string;
}

function Fallback({ config, reason, contactEmbedId }: FallbackProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const contactConfig = useMemo<ContactConfig | null>(
    () =>
      contactEmbedId
        ? {
            ...config,
            id: contactEmbedId,
            mobileRedirect: false,
            attribution: {
              ...config.attribution,
              metadata: { ...config.attribution.metadata, visualizerFallback: reason },
            },
          }
        : null,
    [contactEmbedId, reason],
  );

  return (
    <div class="min-h-0 flex-1 overflow-auto px-4 py-12 font-theme">
      <div ref={containerRef} class="mx-auto max-w-[520px]">
        <p
          id="fv-visualizer-title"
          role="alert"
          data-fv-fallback={reason}
          class="m-0 mb-4 rounded-theme border border-theme-warning/30 bg-theme-warning/10 px-4 py-3 text-sm font-medium text-theme-warning"
        >
          {FALLBACK_TEXT}
        </p>
        {contactConfig && (
          <div class="rounded-theme border border-theme-border bg-theme-card">
            <ContactForm config={contactConfig} containerRef={containerRef} />
          </div>
        )}
      </div>
    </div>
  );
}

interface VisualizerDialogProps {
  shortId: string;
  config: VisualizerConfig;
  /** A start that already ran, on a phone before the dialog opened. */
  initial?: StartResult;
  onClose: () => void;
}

function VisualizerDialog({ shortId, config, initial, onClose }: VisualizerDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [state, setState] = useState<ViewState>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [phone] = useState(() => !isDesktop());
  const [studio, setStudio] = useState<StudioConfig | null>(null);
  const contactRef = useRef<string | undefined>(undefined);
  const pageRef = useRef<string | undefined>(undefined);
  // The poller and the QR refresh can both see the same expired session.
  const restartedFor = useRef<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    // Escape fires `cancel`. Close through the same path as the close button.
    const onCancel = (e: Event) => { e.preventDefault(); onClose(); };
    dialog.addEventListener("cancel", onCancel);
    return () => dialog.removeEventListener("cancel", onCancel);
  }, []);

  useEffect(() => {
    if (config.preview) {
      setState({ kind: "preview" });
      return;
    }
    let alive = true;
    setState({ kind: "loading" });
    const start = attempt === 0 && initial ? Promise.resolve(initial) : startVisualizer(config, shortId);
    start.then((result) => {
      if (!alive) return;
      // The story and the render check: the view uses them when they arrive.
      if (result.kind === "ready") void brandConfig(result.ctx, visualizerTiming.configTimeoutMs).then((loaded) => { if (alive) setStudio(loaded); });
      contactRef.current = result.contactEmbedId;
      if (result.kind === "fallback") {
        setState({ kind: "fallback", reason: result.reason });
        return;
      }
      pageRef.current = result.studioPageUrl;
      const photo = hasPhoto(result.project);
      if (result.studioPageUrl) {
        setState(
          photo
            ? { kind: "progress", ctx: result.ctx, pageUrl: result.studioPageUrl, project: result.project, live: false }
            : { kind: "intake", ctx: result.ctx },
        );
        return;
      }
      setState(
        photo || phone
          ? { kind: "studio", ctx: result.ctx, startCapture: !photo }
          : { kind: "intake", ctx: result.ctx },
      );
    });
    return () => { alive = false; };
  }, [attempt]);

  // Each new view takes focus at its heading, so a screen reader hears what changed.
  useEffect(() => {
    if (state.kind === "loading" || state.kind === "studio") return;
    const title = dialogRef.current?.querySelector<HTMLElement>("#fv-visualizer-title");
    title?.focus({ preventScroll: true });
  }, [state.kind]);

  function previewSubmit(phone: string) {
    const payload: FormLinkPayload = {
      formId: config.formId,
      entityId: phone,
      phoneNumber: phone,
      utmSource: config.attribution.utm.source,
      embedId: shortId,
      campaignId: config.attribution.campaignId,
      campaignSlug: config.attribution.campaignSlug,
      utm: config.attribution.utm,
      metadata: { ...config.embed, ...config.attribution.metadata, fvMode: "visualizer" },
    };
    config.onPreviewSubmit?.(payload);
  }

  function restart(ctx: VisualizerContext) {
    if (restartedFor.current === ctx.session) return;
    restartedFor.current = ctx.session;
    clearSession(sessionKey(ctx));
    setAttempt((n) => n + 1);
  }

  return (
    <dialog
      ref={dialogRef}
      data-fv-visualizer=""
      aria-labelledby={state.kind === "loading" || state.kind === "studio" ? undefined : "fv-visualizer-title"}
      aria-label={state.kind === "loading" || state.kind === "studio" ? "Kitchen visualizer" : undefined}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div class="relative flex min-h-0 w-full flex-1 flex-col bg-theme-bg">
        {state.kind === "loading" && <Spinner label="Opening the visualizer" fill />}
        {state.kind === "preview" && (
          <Intake
            ctx={null}
            preview={{ placeholderUrl: DEFAULT_VISUALIZER_ORIGIN, onSubmit: previewSubmit }}
            onPhoto={() => {}}
            onExpired={() => {}}
          />
        )}
        {state.kind === "intake" && (
          <Intake
            ctx={state.ctx}
            onPhoto={(project) =>
              setState(
                pageRef.current
                  ? { kind: "progress", ctx: state.ctx, pageUrl: pageRef.current, project, live: true }
                  : { kind: "studio", ctx: state.ctx, startCapture: false },
              )
            }
            onExpired={() => restart(state.ctx)}
          />
        )}
        {state.kind === "studio" && (
          <Studio
            ctx={state.ctx}
            startCapture={state.startCapture}
            onClose={onClose}
            onExpired={() => restart(state.ctx)}
            onUnavailable={() => setState({ kind: "fallback", reason: "unavailable" })}
          />
        )}
        {state.kind === "progress" && (
          <Progress
            key={milestones(state.project).photoId ?? "photo"}
            ctx={state.ctx}
            pageUrl={state.pageUrl}
            config={studio}
            initial={state.project}
            live={state.live}
            onOpened={onClose}
            onExpired={() => restart(state.ctx)}
            onUnavailable={() => setState({ kind: "fallback", reason: "unavailable" })}
          />
        )}
        {state.kind === "fallback" && (
          <Fallback config={config} reason={state.reason} contactEmbedId={contactRef.current} />
        )}
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          class="absolute top-2 right-2 z-10 inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border-0 bg-theme-bg/90 text-theme-fg shadow-sm hover:bg-theme-bg"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M3.5 3.5L12.5 12.5M12.5 3.5L3.5 12.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
          </svg>
        </button>
      </div>
    </dialog>
  );
}

interface ActiveModal {
  host: HTMLElement;
  root: HTMLElement;
  trigger: HTMLElement | null;
  restoreFocus: Element | null;
  overflow: string;
}

let active: ActiveModal | null = null;

function deepActiveElement(): Element | null {
  let el = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return el;
}

/**
 * The element that gets focus back on close. A React or Astro trigger is a wrapper
 * whose button lives in its shadow root, so follow the focus into shadow roots.
 */
function focusTarget(trigger?: HTMLElement): Element | null {
  const focused = deepActiveElement();
  if (focused && focused !== document.body) return focused;
  return trigger?.shadowRoot?.querySelector("button, a[href], [tabindex]") ?? trigger ?? null;
}

export function isVisualizerOpen(): boolean {
  return active !== null;
}

/** @internal Tests replace `go`. */
export const visualizerNavigation = {
  go(url: string): void {
    window.location.href = url;
  },
};

// The pending phone launch; destroying its owner cancels its later steps.
let launching: { trigger: HTMLElement | null; cancelled: boolean } | null = null;

/**
 * Phone with a studio page: no dialog. Start the session, take a grant and go to
 * the studio page. Any failure opens the dialog with the contact fallback.
 */
async function launchOnPhone(shortId: string, config: VisualizerConfig, trigger?: HTMLElement): Promise<void> {
  if (launching) return;
  const launch = { trigger: trigger ?? null, cancelled: false };
  launching = launch;
  trigger?.setAttribute("aria-busy", "true");
  try {
    // One retry: an expired stored session gets a new one.
    for (let tries = 0; tries < 2; tries++) {
      const result = await startVisualizer(config, shortId);
      if (launch.cancelled) return;
      if (result.kind !== "ready" || !result.studioPageUrl) {
        mountDialog(shortId, config, trigger, result);
        return;
      }
      const fallback: StartResult = {
        kind: "fallback",
        reason: "unavailable",
        contactEmbedId: result.contactEmbedId,
        formId: result.formId,
      };
      try {
        const grant = grantFromLink(await createHandoff(result.ctx));
        if (launch.cancelled) return;
        if (grant) visualizerNavigation.go(studioPageLink(result.studioPageUrl, grant, !hasPhoto(result.project)));
        else mountDialog(shortId, config, trigger, fallback);
        return;
      } catch (error) {
        if (launch.cancelled) return;
        if (!isExpired(error) || tries > 0) {
          mountDialog(shortId, config, trigger, fallback);
          return;
        }
        clearSession(sessionKey(result.ctx));
      }
    }
  } finally {
    if (launching === launch) launching = null;
    trigger?.removeAttribute("aria-busy");
  }
}

export function openVisualizer(shortId: string, config: VisualizerConfig, trigger?: HTMLElement): void {
  if (active || launching) return;
  if (!config.preview && !isDesktop()) {
    void launchOnPhone(shortId, config, trigger);
    return;
  }
  mountDialog(shortId, config, trigger);
}

function mountDialog(shortId: string, config: VisualizerConfig, trigger?: HTMLElement, initial?: StartResult): void {
  if (active) return;

  const restoreFocus = focusTarget(trigger);
  const host = document.createElement("div");
  host.setAttribute("data-formvue-visualizer-host", "");
  document.body.appendChild(host);

  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = css + DIALOG_CSS;
  shadow.appendChild(style);
  const root = document.createElement("div");
  root.style.fontFamily = "system-ui, -apple-system, sans-serif";
  shadow.appendChild(root);

  applyAppearance(host, config);
  active = { host, root, trigger: trigger ?? null, restoreFocus, overflow: document.documentElement.style.overflow };
  document.documentElement.style.overflow = "hidden";

  render(
    <VisualizerDialog shortId={shortId} config={config} initial={initial} onClose={() => closeVisualizer()} />,
    root,
  );
}

export function closeVisualizer(trigger?: HTMLElement): void {
  if (launching && (!trigger || launching.trigger === trigger)) {
    launching.cancelled = true;
    launching = null;
  }
  if (!active) return;
  if (trigger && active.trigger !== trigger) return;

  const { host, root, restoreFocus, overflow } = active;
  active = null;
  render(null, root);
  host.remove();
  document.documentElement.style.overflow = overflow;
  if (restoreFocus instanceof HTMLElement && restoreFocus.isConnected) {
    restoreFocus.focus({ preventScroll: true });
  }
}
