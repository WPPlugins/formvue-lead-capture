import { hasPhoto, type HandoffLink, type VisualizerProject } from "./api.js";

/** Refresh a QR link this long before its grant expires. */
const EXPIRY_MARGIN_MS = 5000;
/** A fast device clock makes every link look expired. Never refresh sooner than this. */
const MIN_REFRESH_MS = 30_000;
const MAX_REFRESH_MS = 600_000;

/** @internal Tests shorten these. */
export const visualizerTiming = {
  pollMs: 2500,
  readyTimeoutMs: 20_000,
  /** Visible time the rendering view waits for the first look. */
  renderWaitMs: 4 * 60_000,
  slideMs: 4500,
  reducedMotionMinMs: 6000,
  configTimeoutMs: 5000,
  storyMs: 6000,
};

interface QrControllerOptions {
  fetchLink: () => Promise<HandoffLink>;
  onLink: (link: HandoffLink) => void;
  onError: (error: unknown) => void;
  doc?: Document;
  now?: () => number;
}

export function createQrController({ fetchLink, onLink, onError, doc = document, now = Date.now }: QrControllerOptions) {
  let stopped = false;
  let loading = false;
  let refreshWhenVisible = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let shortRefreshes = 0;

  function schedule(link: HandoffLink) {
    clearTimeout(timer);
    let delay = link.expiresAt - EXPIRY_MARGIN_MS - now();
    if (delay < MIN_REFRESH_MS) {
      delay = Math.min(MIN_REFRESH_MS * 2 ** shortRefreshes, MAX_REFRESH_MS);
      shortRefreshes++;
    } else {
      shortRefreshes = 0;
    }
    timer = setTimeout(expire, delay);
  }

  function expire() {
    if (stopped) return;
    if (doc.visibilityState === "hidden") {
      refreshWhenVisible = true;
      return;
    }
    void load();
  }

  function onVisibility() {
    if (stopped || doc.visibilityState === "hidden" || !refreshWhenVisible) return;
    refreshWhenVisible = false;
    void load();
  }

  // Each link carries a one-use grant: every load takes a new one.
  async function load() {
    if (stopped || loading) return;
    loading = true;
    try {
      const link = await fetchLink();
      if (stopped) return;
      onLink(link);
      schedule(link);
    } catch (error) {
      if (!stopped) onError(error);
    } finally {
      loading = false;
    }
  }

  doc.addEventListener("visibilitychange", onVisibility);

  return {
    start: load,
    refresh: load,
    stop() {
      stopped = true;
      clearTimeout(timer);
      doc.removeEventListener("visibilitychange", onVisibility);
    },
  };
}

interface PollerOptions {
  fetchProject: () => Promise<VisualizerProject>;
  /** Stops polling when this returns true. Default: the project has a photo. */
  until?: (project: VisualizerProject) => boolean;
  onMatch: (project: VisualizerProject) => void;
  /** Every project the poll reads, before `until` runs. */
  onProject?: (project: VisualizerProject) => void;
  /** `failures` counts consecutive failed polls, this one included. */
  onError: (error: unknown, failures: number) => void;
  intervalMs?: number;
  doc?: Document;
}

/** Polls the project while the page is visible. A slow request never overlaps the next tick. */
export function createProjectPoller({
  fetchProject,
  until = hasPhoto,
  onMatch,
  onProject,
  onError,
  intervalMs = visualizerTiming.pollMs,
  doc = document,
}: PollerOptions) {
  let stopped = false;
  let inFlight = false;
  let failures = 0;
  let timer: ReturnType<typeof setInterval> | undefined;

  function stop() {
    stopped = true;
    clearInterval(timer);
  }

  async function tick() {
    if (stopped || inFlight || doc.visibilityState === "hidden") return;
    inFlight = true;
    try {
      const project = await fetchProject();
      failures = 0;
      if (!stopped) onProject?.(project);
      if (!stopped && until(project)) {
        stop();
        onMatch(project);
      }
    } catch (error) {
      failures++;
      if (!stopped) onError(error, failures);
    } finally {
      inFlight = false;
    }
  }

  return {
    start() {
      if (stopped || timer) return;
      timer = setInterval(tick, intervalMs);
    },
    stop,
  };
}

interface VisibleTimerOptions {
  ms: number;
  onExpire: () => void;
  doc?: Document;
  now?: () => number;
}

/** Fires after `ms` of visible time. The count pauses while the page is hidden. */
export function createVisibleTimer({ ms, onExpire, doc = document, now = () => performance.now() }: VisibleTimerOptions) {
  let remaining = ms;
  let since = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;

  function run() {
    if (stopped || timer !== undefined || doc.visibilityState === "hidden") return;
    since = now();
    timer = setTimeout(() => {
      timer = undefined;
      if (stopped) return;
      stop();
      onExpire();
    }, Math.max(0, remaining));
  }

  function pause() {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
    remaining -= now() - since;
  }

  function onVisibility() {
    if (doc.visibilityState === "hidden") pause();
    else run();
  }

  function stop() {
    stopped = true;
    clearTimeout(timer);
    timer = undefined;
    doc.removeEventListener("visibilitychange", onVisibility);
  }

  doc.addEventListener("visibilitychange", onVisibility);
  run();
  return { stop };
}
